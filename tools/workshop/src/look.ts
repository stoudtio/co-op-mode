// Opens a finished build in a browser with no outside network. The Workshop uses it to make
// sure a change runs before anyone gets it. The comparison also measures jumps and takes pictures.
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize } from 'node:path';
import type { Room } from './agent.ts';

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.png': 'image/png', '.json': 'application/json' };
// The same limits as the MacBook app (Game.swift), so a build that breaks there breaks here first.
const POLICY = "default-src 'self' data: blob:; script-src 'self' blob: 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; frame-src 'none'; form-action 'none'";

export async function serve(root: string, port = 0, headers: Record<string, string> = {}) {
  const server = createServer(async (req, res) => {
    try {
      const path = normalize(decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname));
      const file = join(root, path.endsWith('/') ? path + 'index.html' : path);
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store', ...headers }).end(body);
    } catch {
      res.writeHead(404).end();
    }
  }).listen(port, '127.0.0.1');
  await once(server, 'listening');
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, close: () => server.close() };
}

let chromium: any;
/** Start the build in Chromium, wait for one second of play, then hand over the page. */
async function play<T>(build: string, gameDir: string, use: (page: any) => Promise<T>, signal?: AbortSignal, room: Room = 'training'): Promise<{ errors: string[]; seen: T }> {
  // Loaded once, from the first game opened: the accepted one, never a copy being changed. It refuses a second folder.
  chromium ??= createRequire(join(gameDir, 'package.json'))('@playwright/test').chromium;
  const site = await serve(build, 0, { 'content-security-policy': POLICY });
  // A proxy that isn't there, so nothing but this build can be reached, whatever the page tries.
  const browser = await chromium.launch({ chromiumSandbox: true, proxy: { server: 'http://127.0.0.1:9', bypass: '<-loopback>,' + new URL(site.url).host },
    args: ['--use-angle=metal', '--enable-gpu', '--force-webrtc-ip-handling-policy=disable_non_proxied_udp'] });
  const stop = () => void browser.close();
  signal?.addEventListener('abort', stop, { once: true });
  const errors = new Set<string>();
  try {
    signal?.throwIfAborted();
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, serviceWorkers: 'block' });
    const page = await context.newPage();
    context.on('page', (extra: { close(): Promise<void> }) => { errors.add('Tried to open another window'); void extra.close(); });
    await context.route('**/*', (route: { request(): { url(): string }; abort(): unknown; continue(): unknown }) => {
      const url = route.request().url();
      if (url.startsWith(site.url) || url.startsWith('blob:') || url.startsWith('data:')) return route.continue();
      errors.add('Tried to load ' + new URL(url).host);
      return route.abort();
    });
    page.on('pageerror', (e: Error) => errors.add(e.message));
    page.on('console', (m: { type(): string; text(): string }) => { if (m.type() === 'error') errors.add(m.text()); });
    await page.goto(site.url + (room === 'reveal' ? '?workshop' : '?training&workshop'));
    // Polled from here, because the page's own rules forbid the browser's waitForFunction.
    for (const end = Date.now() + 15_000; !(await page.evaluate('window.__game?.state.tick > 60'));) {
      if (errors.size || Date.now() > end) throw new Error([...errors].join(' | ') || 'The game did not start');
      await page.waitForTimeout(50);
    }
    const seen = await use(page);
    return { errors: [...errors], seen };
  } finally {
    signal?.removeEventListener('abort', stop);
    await browser.close();
    site.close();
  }
}

/** Does the build start, run for a second and keep its Workshop controls? Throws if not. */
export async function opens(build: string, gameDir: string, signal?: AbortSignal, room?: Room): Promise<void> {
  const { errors, seen } = await play(build, gameDir, (page) =>
    page.evaluate("!!document.querySelector('canvas') && !!document.querySelector('#undo') && !!document.querySelector('#type')") as Promise<boolean>, signal, room);
  if (errors.length) throw new Error(errors.join(' | '));
  if (!seen) throw new Error('The Workshop controls are missing');
}

/** What to do in the game before each picture. Times are milliseconds from the start of play. */
export interface Plan { stand?: { x: number; z: number; facing?: number }; keys: { code: string; at: number; hold: number }[]; shots: number[] }

/** Play a build by a plan and return its pictures, drawn frames per second and any errors. */
export async function pictures(build: string, gameDir: string, plan: Plan, signal?: AbortSignal, room?: Room): Promise<{ shots: string[]; fps: number; errors: string[] }> {
  const { errors, seen } = await play(build, gameDir, async (page) => {
    if (plan.stand) await page.evaluate(({ x, z, facing }: NonNullable<Plan['stand']>) => {
      const { state } = (globalThis as any).__game;
      Object.assign(state.position, { x, z });
      if (facing !== undefined) state.facing = facing;
    }, plan.stand);
    await page.evaluate('window.__frames = 0; (function tick() { window.__frames++; requestAnimationFrame(tick); })()');
    const begin = Date.now();
    const steps = [
      ...plan.keys.flatMap((k) => [{ at: k.at, run: () => page.keyboard.down(k.code) }, { at: k.at + k.hold, run: () => page.keyboard.up(k.code) }]),
      ...plan.shots.map((at) => ({ at, run: async () => { shots.push((await page.screenshot({ type: 'jpeg', quality: 75 })).toString('base64')); } })),
    ].sort((a, b) => a.at - b.at);
    const shots: string[] = [];
    for (const step of steps) {
      await page.waitForTimeout(Math.max(0, step.at - (Date.now() - begin)));
      await step.run();
    }
    return { shots, fps: Math.round((Number(await page.evaluate('window.__frames')) * 1000) / (Date.now() - begin)) };
  }, signal, room);
  return { ...seen, errors };
}

export interface Look { errors: string[]; jump: number; doubleJump: number; fps: number }

export async function look(build: string, gameDir: string, shots: string): Promise<Look> {
  const { errors, seen } = await play(build, gameDir, async (page) => {
    await page.screenshot({ path: shots + '-1.png' });
    // Drawn frames per second on this Mac, over three seconds.
    const fps: number = await page.evaluate(`new Promise((done) => { let n = 0; const start = performance.now();
      const tick = (t) => t - start < 3000 ? (n++, requestAnimationFrame(tick)) : done(Math.round(n / 3)); requestAnimationFrame(tick); })`);
    await page.screenshot({ path: shots + '-2.png' });
    // Peak height above the starting point, sampled every frame.
    const peak = async (second: boolean): Promise<number> => {
      await page.evaluate(`(() => { const s = window.__game.state; window.__from = s.position.y; window.__peak = 0;
        clearInterval(window.__timer); window.__timer = setInterval(() => { window.__peak = Math.max(window.__peak, s.position.y - window.__from); }, 4); })()`);
      await page.keyboard.press('Space', { delay: 60 });
      if (second) {
        await page.waitForTimeout(250);
        await page.keyboard.press('Space', { delay: 60 });
      }
      await page.waitForTimeout(1800);
      return Math.round((await page.evaluate('window.__peak')) * 100) / 100;
    };
    return { fps, jump: await peak(false), doubleJump: await peak(true) };
  });
  return { errors, ...seen };
}
