// Compare who builds the Workshop's changes: npm run bench -- --who astra,opus [--only jump,coins] [--out <dir>]
// Then judge the results without knowing who built what: npm run bench -- --view <dir>
// Opus needs WORKSHOP_ANTHROPIC_API_KEY and stops at $5. Astra runs through the local Codex sign-in.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { instruction } from '../src/trampoline.ts';
import { creation } from '../src/scene.ts';
import { buildSandboxed, checkSandboxed } from '../src/sandbox.ts';
import { astra, opus, type Builder, type Work } from '../src/builders.ts';
import { freshCopy, transfer } from '../src/files.ts';
import { gallery } from './gallery.ts';
import { look, serve, type Look } from '../src/look.ts';
import { requests, type Request } from './requests.ts';

export interface Result {
  who: string;
  id: string;
  ok: boolean;
  /** Seconds from the request to a finished answer, then to a checked, playable build. */
  builtIn: number;
  playableIn: number;
  problem?: string;
  work?: Work;
  changed?: string[];
  refused?: string[];
  look?: Look;
}

const TOTAL_USD = 5;
const LIMIT_MS = 5 * 60_000;
const args = process.argv.slice(2);
const value = (name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);

/** Did the finished game do the measurable part of the request? */
export function measured(request: Request, seen: Look): string | undefined {
  if (seen.errors.length) return 'Browser errors: ' + seen.errors.join(' | ').slice(0, 300);
  if (request.probe === 'jump' && (seen.jump < 3.4 || seen.jump > 4.8)) return `Jump reached ${seen.jump} m`;
  if (request.probe === 'double-jump' && seen.doubleJump < seen.jump + 0.4) return `Second jump reached ${seen.doubleJump} m, first ${seen.jump} m`;
  return undefined;
}

async function attempt(repo: string, out: string, who: string, builder: Builder, request: Request, maxUsd: number): Promise<Result> {
  const temp = mkdtempSync(join(tmpdir(), 'workshop-bench-'));
  const start = performance.now();
  const seconds = () => Math.round((performance.now() - start) / 100) / 10;
  const result: Result = { who, id: request.id, ok: false, builtIn: 0, playableIn: 0 };
  try {
    const desk = freshCopy(repo, join(temp, 'desk'));
    const clean = freshCopy(repo, join(temp, 'clean'));
    const setup = performance.now() - start;
    try {
      result.work = await builder.build(desk, request.text, AbortSignal.timeout(LIMIT_MS), maxUsd);
    } catch (e) {
      result.work = (e as { work?: Work }).work;
      throw e;
    } finally {
      result.builtIn = Math.round(performance.now() - start - setup) / 1000;
    }
    Object.assign(result, transfer(desk, clean));
    if (!result.changed?.length) throw new Error('Nothing changed');
    const check = await checkSandboxed(clean);
    if (!check.ok) throw new Error('Checks failed: ' + check.output.trim().slice(-600));
    const site = join(out, 'builds', who, request.id);
    const bundle = await buildSandboxed(clean, site);
    if (!bundle.ok) throw new Error('Build failed: ' + bundle.output.slice(-400));
    result.playableIn = Math.round((performance.now() - start - setup) / 100) / 10;
    result.look = await look(site, join(repo, 'games/iron-foundry'), join(out, 'shots', `${who}-${request.id}`));
    result.problem = measured(request, result.look);
    result.ok = !result.problem;
  } catch (e) {
    result.problem = (e as Error).message;
    result.playableIn ||= seconds();
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
  return result;
}

async function main() {
  const view = value('--view');
  if (view) {
    const site = await serve(resolve(view), 4195);
    console.log(`Judge the builds at ${site.url} (Ctrl-C to stop)`);
    return;
  }
  const repo = resolve(import.meta.dirname, '../../..');
  const key = process.env['WORKSHOP_ANTHROPIC_API_KEY'];
  delete process.env['WORKSHOP_ANTHROPIC_API_KEY'];
  const names = (value('--who') ?? 'astra,opus').split(',');
  const field: Record<string, Builder> = { astra };
  if (key) Object.assign(field, { opus: opus(key), 'opus-medium': opus(key, 'medium') });
  for (const n of names) if (!field[n]) throw new Error(n.startsWith('opus') ? 'Opus needs WORKSHOP_ANTHROPIC_API_KEY' : `Unknown contender ${n}`);
  const only = value('--only')?.split(',');
  const chosen = requests.filter((r) => !only || only.includes(r.id));
  // Outside the repo: builds and screenshots are working files, not source.
  const out = resolve(value('--out') ?? join(homedir(), 'Library/Application Support/Co-op Mode/bench', new Date().toISOString().slice(0, 16).replace(':', '')));
  mkdirSync(join(out, 'shots'), { recursive: true });
  const file = join(out, 'results.json');
  const results: Result[] = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : [];
  console.log(`Results: ${out}`);
  console.log(`Today's word list understands ${chosen.filter((r) => instruction(r.text) || creation(r.text)).length} of ${chosen.length} requests.`);

  // One request at a time per contender, contenders side by side.
  await Promise.all(names.map(async (who) => {
    for (const request of chosen) {
      const spent = results.filter((r) => r.who === who).reduce((n, r) => n + (r.work?.usd ?? 0), 0);
      if (who.startsWith('opus') && spent >= TOTAL_USD) { console.log('Opus reached the $5 limit.'); break; }
      const r = await attempt(repo, out, who, field[who]!, request, Math.min(1, TOTAL_USD - spent));
      const at = results.findIndex((x) => x.who === who && x.id === request.id);
      // Keep what a replaced run cost, so repeats still count toward the limit.
      if (at >= 0) {
        if (r.work) r.work.usd += results[at]!.work?.usd ?? 0;
        results[at] = r;
      } else results.push(r);
      writeFileSync(file, JSON.stringify(results, null, 2));
      gallery(out, results);
      console.log([r.ok ? 'PASS' : 'FAIL', who.padEnd(8), request.id.padEnd(12), `${r.builtIn.toFixed(0)}s built`, `${r.playableIn.toFixed(0)}s playable`, `$${(r.work?.usd ?? 0).toFixed(2)}`, r.problem ?? r.work?.say ?? ''].join('  ').slice(0, 400));
    }
  }));
}
if (import.meta.main) await main();
