// Opens a finished build in a browser with no outside network: does it run without errors,
// how does Axel move, and what does it look like?
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize } from 'node:path';

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.png': 'image/png', '.json': 'application/json' };

export async function serve(root: string, port = 0) {
  const server = createServer(async (req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname));
    try {
      const file = join(root, path.endsWith('/') ? path + 'index.html' : path);
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(body);
    } catch {
      res.writeHead(404).end();
    }
  }).listen(port, '127.0.0.1');
  await once(server, 'listening');
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, close: () => server.close() };
}

export interface Look { errors: string[]; jump: number; doubleJump: number; fps: number }

export async function look(build: string, gameDir: string, shots: string): Promise<Look> {
  const { chromium } = createRequire(join(gameDir, 'package.json'))('@playwright/test');
  const site = await serve(build);
  const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu'] });
  const errors: string[] = [];
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await page.route('**/*', (route: { request(): { url(): string }; abort(): unknown; continue(): unknown }) => {
      const url = route.request().url();
      if (url.startsWith(site.url) || url.startsWith('blob:') || url.startsWith('data:')) return route.continue();
      errors.push('Tried to load ' + new URL(url).host);
      return route.abort();
    });
    page.on('pageerror', (e: Error) => errors.push(e.message));
    page.on('console', (m: { type(): string; text(): string }) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(site.url + '?training&workshop');
    await page.waitForFunction('window.__game?.state.tick > 60', undefined, { timeout: 15_000 });
    await page.screenshot({ path: shots + '-1.png' });
    // Drawn frames per second on this Mac, over three seconds.
    const fps = await page.evaluate(`new Promise((done) => { let n = 0; const start = performance.now();
      const tick = (t) => t - start < 3000 ? (n++, requestAnimationFrame(tick)) : done(Math.round(n / 3)); requestAnimationFrame(tick); })`);
    await page.screenshot({ path: shots + '-2.png' });
    // Peak height above the starting point, sampled every frame.
    const peak = async (second: boolean) => {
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
    const jump = await peak(false);
    const doubleJump = await peak(true);
    return { errors: [...new Set(errors)], jump, doubleJump, fps };
  } finally {
    await browser.close();
    site.close();
  }
}
