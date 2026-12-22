// The live route: someone else writes the code, and only a checked, undoable build comes out.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Builder } from '../src/builders.ts';
import { createEngine } from '../src/engine.ts';
import { GAME_PATH, openSession } from '../src/history.ts';
import * as look from '../src/look.ts';
import { meter } from '../src/meter.ts';
import * as sandbox from '../src/sandbox.ts';
import { makeRepo, tmp } from './helpers.ts';

const dirs: string[] = [];
beforeEach(() => {
  // Stand-ins for the slow, real steps, which sandbox.test.ts and first-spark/rehearse.mjs run.
  vi.spyOn(sandbox, 'checkSandboxed').mockResolvedValue({ ok: true, output: '' });
  vi.spyOn(sandbox, 'runTestsSandboxed').mockResolvedValue({ ok: true, output: '' });
  vi.spyOn(look, 'opens').mockResolvedValue();
  vi.spyOn(sandbox, 'buildSandboxed').mockImplementation(async (game, out) => {
    writeFileSync(join(out, 'index.html'), readFileSync(join(game, 'src/tuning.ts')));
    return { ok: true, output: '' };
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const tokens = { input: 1, cached: 0, output: 1 };
const work = (say = 'Done!', usd = 0.25) => ({ say, usd, tokens, models: ['fixture'] });

async function setup(build: Builder['build'], limit = 5, maxUsd = 1) {
  const root = makeRepo();
  const ledger = tmp('ledger-');
  dirs.push(dirname(root), ledger);
  const repo = await openSession(root, '2026-12-22');
  const gameDir = join(repo, GAME_PATH);
  const git = (...args: string[]) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' }).trim();
  writeFileSync(join(gameDir, '.gitignore'), 'node_modules/\n');
  git('add', GAME_PATH);
  git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'fixture');
  mkdirSync(join(gameDir, 'node_modules'));
  const builder = { name: 'Fixture', maxUsd, build: vi.fn(build) };
  const opts = { repo, gameDir, builder, meter: meter(ledger, limit) };
  const engine = await createEngine(opts);
  engine.resume();
  const page = () => JSON.parse(inflateRawSync(engine.bundle!.data).toString())['index.html'].text;
  return { engine, builder, git, gameDir, opts, page };
}
const jump = (to: number): Builder['build'] => async (dir) => {
  writeFileSync(join(dir, 'src/tuning.ts'), `export const JUMP = ${to};\n`);
  return work();
};

it('publishes real code as one step, packs the matching build and brings both back with undo and redo', async () => {
  const { engine, git, page, builder } = await setup(async (dir, text, signal, max) => {
    writeFileSync(join(dir, 'src/moon.ts'), 'export const moon = 1;\n');
    writeFileSync(join(dir, 'package.json'), '{"scripts":{"test":"true"}}');
    return jump(4)(dir, text, signal, max);
  });
  const base = engine.revision;
  const start = engine.bundle!.id;
  expect(page()).toContain('JUMP = 2');
  const built = await engine.turn('jump twice as high for private-fixture');
  expect(built).toMatchObject({ kind: 'change', say: 'Done!' });
  expect(page()).toContain('JUMP = 4');
  expect(git('diff', '--name-only', base, 'HEAD').split('\n')).toEqual([GAME_PATH + '/src/moon.ts', GAME_PATH + '/src/tuning.ts']);
  expect(git('log', '--format=%B')).not.toContain('private-fixture');
  expect(git('status', '--porcelain')).toBe('');
  expect((await engine.turn('undo')).kind).toBe('undo');
  expect(engine.bundle!.id).toBe(start);
  expect((await engine.turn('redo')).kind).toBe('redo');
  expect(page()).toContain('JUMP = 4');
  expect(engine.spending).toEqual({ builder: 'Fixture', spentUsd: 0.25, limitUsd: 5 });
  expect(builder.build).toHaveBeenCalledOnce();
});

it('builds and checks a change in the room the player is in', async () => {
  const { opts, builder } = await setup(jump(3));
  const engine = await createEngine({ ...opts, room: 'reveal' });
  engine.resume();
  vi.mocked(look.opens).mockClear();
  expect((await engine.turn('higher')).kind).toBe('change');
  expect(vi.mocked(look.opens).mock.calls.map((call) => call[3])).toEqual(['reveal']);
  expect(builder.build.mock.calls[0]![4]).toBe('reveal');
});

it('tells the builder what still stands and where someone is pointing', async () => {
  let n = 2;
  const { engine, builder } = await setup((...args) => jump(++n)(...args));
  await engine.turn('build a slide');
  await engine.turn('build a mistake');
  await engine.turn('undo');
  await engine.turn('make it longer', { id: 'floor', point: { x: 1, y: 0, z: -3 }, version: engine.revision });
  const prompt = builder.build.mock.calls.at(-1)![1];
  expect(prompt).toContain('- build a slide');
  expect(prompt).not.toContain('mistake');
  expect(prompt).toContain('The request: make it longer');
  expect(prompt).toContain('pointing at the floor, at x=1.00, y=0.00, z=-3.00');
  const calls = builder.build.mock.calls.length;
  expect((await engine.turn('and here', { id: 'floor', point: { x: 1, y: 0, z: 0 }, version: 'old' })).kind).toBe('no-change');
  expect(builder.build).toHaveBeenCalledTimes(calls);
});

it('keeps the game when checks, the browser or the build refuse a change, and still counts the cost', async () => {
  const { git, page, opts } = await setup(jump(9));
  const reasons: string[] = [];
  const engine = await createEngine({ ...opts, log: (detail) => reasons.push(detail) });
  engine.resume();
  const before = engine.revision;
  vi.mocked(sandbox.checkSandboxed).mockResolvedValueOnce({ ok: false, output: 'private-fixture' });
  vi.mocked(look.opens).mockResolvedValueOnce().mockRejectedValueOnce(new Error('private-fixture'));
  for (let i = 0; i < 3; i++) {
    if (i === 2) vi.mocked(sandbox.buildSandboxed).mockResolvedValueOnce({ ok: false, output: 'private-fixture' });
    const reply = await engine.turn('break it for somebody');
    expect(reply).toMatchObject({ kind: 'error', revision: before });
    expect(reply.say).toContain('kept the game');
  }
  expect(page()).toContain('JUMP = 2');
  expect(git('status', '--porcelain')).toBe('');
  expect(engine.spending!.spentUsd).toBe(0.75);
  expect(reasons).toHaveLength(3);
  expect(reasons.every((r) => r.includes('private-fixture') && !r.includes('somebody'))).toBe(true);
});

it('stops at the daily limit, survives restarts and leaves undo and the trampoline free', async () => {
  let n = 2;
  const { engine, builder, opts } = await setup(async (...args) => ({ ...await jump(++n)(...args), usd: 0.6 }), 2);
  await engine.turn('one');
  await engine.turn('two');
  engine.close();
  const again = await createEngine(opts);
  again.resume();
  expect(again.spending!.spentUsd).toBe(1.2);
  expect((await again.turn('three')).say).toContain('limit');
  expect(builder.build).toHaveBeenCalledTimes(2);
  expect((await again.turn('build a trampoline')).kind).toBe('change');
  expect((await again.turn('undo')).kind).toBe('undo');
  expect(again.spending!.spentUsd).toBe(1.2);
});

it('counts a cancelled change at its maximum and never publishes it', async () => {
  let begun!: () => void;
  const started = new Promise<void>((done) => { begun = done; });
  const { engine, gameDir } = await setup((_dir, _text, signal) => new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(new Error('aborted')));
    begun();
  }));
  const turn = engine.turn('build a castle');
  await started;
  engine.cancel();
  expect((await turn).kind).toBe('cancelled');
  expect(engine.spending!.spentUsd).toBe(1);
  expect(readFileSync(join(gameDir, 'src/tuning.ts'), 'utf8')).toContain('JUMP = 2');
});

it('passes on an answer when nothing changed, and can remove files', async () => {
  let call = 0;
  const { engine, gameDir } = await setup(async (dir) => {
    if (call++) rmSync(join(dir, 'src/tuning.ts'));
    return work('**Which** one?');
  });
  expect(await engine.turn('make that one red')).toMatchObject({ kind: 'no-change', say: 'Which one?' });
  vi.mocked(sandbox.buildSandboxed).mockImplementation(async (_, out) => { writeFileSync(join(out, 'index.html'), 'x'); return { ok: true, output: '' }; });
  expect((await engine.turn('remove it')).kind).toBe('change');
  expect(existsSync(join(gameDir, 'src/tuning.ts'))).toBe(false);
});

it('lets the operator change the limit while running, and today\'s spending still counts', () => {
  const dir = tmp('ledger-');
  dirs.push(dir);
  const m = meter(dir, 1);
  expect(m.reserve(1)).toBeDefined();
  expect(m.reserve(1)).toBeUndefined();
  m.allow(2);
  expect(m.limitUsd).toBe(2);
  expect(m.reserve(1)).toBeDefined();
  expect(m.reserve(1)).toBeUndefined();
  for (const bad of [0, -1, 51, NaN]) expect(() => m.allow(bad)).toThrow();
  expect(m.limitUsd).toBe(2);
});

it('builds one change as a showpiece when asked, then goes back to the usual way', async () => {
  let n = 2;
  const { opts, builder } = await setup((...args) => jump(++n)(...args), 5);
  const fancy = { name: 'Fancy', maxUsd: 4, build: vi.fn<Builder['build']>(async (...args) => ({ ...await jump(++n)(...args), usd: 1.5 })) };
  const engine = await createEngine({ ...opts, builder: { ...builder, showpiece: fancy } });
  engine.resume();
  expect(engine.spending!.showpiece).toBe(false);
  engine.showpiece = true;
  expect(engine.spending!.showpiece).toBe(true);
  // Undo and the like don't use it up.
  await engine.turn('undo');
  expect((await engine.turn('a splash')).kind).toBe('change');
  expect(fancy.build).toHaveBeenCalledOnce();
  expect(fancy.build.mock.calls[0]![3]).toBe(4);
  expect(engine.spending!.showpiece).toBe(false);
  await engine.turn('higher');
  expect(builder.build).toHaveBeenCalledOnce();
  // $1.75 of $5 is spent: too little left for a $4 showpiece, enough for an ordinary change.
  engine.showpiece = true;
  expect(await engine.turn('a bigger splash')).toMatchObject({ kind: 'no-change', say: expect.stringContaining('needs $4') });
  expect(engine.spending!.showpiece).toBe(true);
  engine.showpiece = false;
  expect((await engine.turn('a small splash')).kind).toBe('change');
  expect(fancy.build).toHaveBeenCalledOnce();
});

it('ignores the showpiece switch for a builder without that mode', async () => {
  const { engine, builder } = await setup(jump(3));
  engine.showpiece = true;
  expect(engine.spending).not.toHaveProperty('showpiece');
  expect((await engine.turn('higher')).kind).toBe('change');
  expect(builder.build).toHaveBeenCalledOnce();
});

it('needs no meter for a builder that is not billed per change, and refuses a billed one without it', async () => {
  const { opts } = await setup(jump(3), 5, 0);
  const engine = await createEngine({ ...opts, meter: undefined });
  engine.resume();
  expect((await engine.turn('higher')).kind).toBe('change');
  expect(engine.spending).toEqual({ builder: 'Fixture', spentUsd: 0, limitUsd: 0 });
  await expect(createEngine({ ...opts, meter: undefined, builder: { ...opts.builder, maxUsd: 1 } })).rejects.toThrow('meter');
});

it('starts a new spending day at local midnight and stops on a damaged record', () => {
  const dir = tmp('ledger-');
  dirs.push(dir);
  let now = new Date(2026, 11, 22, 23, 59);
  const m = meter(dir, 1, () => now);
  m.reserve(1)!.settle(0.9);
  expect(m.reserve(0.2)).toBeUndefined();
  now = new Date(2026, 11, 23, 0, 1);
  expect(m.spentUsd).toBe(0);
  expect(m.reserve(0.2)).toBeDefined();
  writeFileSync(join(dir, '2026-12-23/bad'), '');
  expect(() => m.reserve(0.1)).toThrow();
});
