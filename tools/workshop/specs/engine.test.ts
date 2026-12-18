import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { createEngine } from '../src/engine.ts';
import { GAME_PATH, openSession } from '../src/history.ts';
import * as sandbox from '../src/sandbox.ts';
import { makeRepo } from './helpers.ts';

const target = { id: 'floor', point: { x: 1, y: 0, z: 1 } };
const dirs: string[] = [];
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>(done => { resolve = done; });
  return { resolve, promise };
}

async function setup() {
  const root = makeRepo();
  dirs.push(dirname(root));
  const repo = await openSession(root, '2026-12-11');
  const gameDir = join(repo, GAME_PATH);
  const file = join(gameDir, 'src/game/workshop.json');
  const git = (...args: string[]) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' }).trim();
  const modules = join(gameDir, 'node_modules/vitest');
  mkdirSync(modules, { recursive: true });
  writeFileSync(join(gameDir, '.gitignore'), 'node_modules/\n');
  git('add', GAME_PATH);
  git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'fixture');
  const runner = join(modules, 'vitest.mjs');
  writeFileSync(runner, `
    import fs from 'node:fs';
    const { bounce } = JSON.parse(fs.readFileSync('src/game/workshop.json'));
    if (![0,1,10].includes(bounce) || process.env.WORKSHOP_BRIDGE_TOKEN) process.exit(1);
    fs.writeFileSync(process.argv.at(-1), JSON.stringify({success:true,numTotalTests:1,numPassedTests:1,numFailedTestSuites:0}));
  `);
  const opts = { repo, gameDir, synthetic: true };
  const engine = await createEngine(opts);
  return { ...opts, opts, file, git, engine, runner };
}

it('requires host enable, rejects unverified live setup, handles control words locally and closes permanently', async () => {
  const { opts, engine } = await setup();
  const network = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('No network'));
  expect((await engine.turn('resume')).kind).toBe('paused');
  expect((await engine.turn('build a trampoline')).kind).toBe('paused');
  vi.stubEnv('WORKSHOP_ASTRA_VERIFIED', '');
  for (const apiKey of [undefined, 'synthetic']) {
    const live = await createEngine({ ...opts, synthetic: false, apiKey });
    live.resume();
    expect((await live.turn('build a trampoline')).kind).toBe('error');
  }
  engine.resume();
  expect((await engine.turn('pause')).kind).toBe('paused');
  engine.close();
  engine.resume();
  expect((await engine.turn('build a trampoline')).kind).toBe('paused');
  expect(network).not.toHaveBeenCalled();
});

it('orders builds, rechecks targets and recovers both futures and the session boundary across restarts', async () => {
  const { opts, engine, git, file } = await setup();
  vi.stubEnv('WORKSHOP_BRIDGE_TOKEN', 'fixture');
  engine.resume();
  const base = engine.revision;
  const [first, stale, boost] = await Promise.all([
    engine.turn('build a trampoline', { ...target, version: base }),
    engine.turn('make it bounce ten times higher', { ...target, version: base }),
    engine.turn('multiply bounce by ten'),
  ]);
  expect(first).toMatchObject({ kind: 'change', bounce: 1 });
  expect(stale.kind).toBe('no-change');
  expect(boost.bounce).toBe(10);
  expect(git('log', '--format=%s', base + '..HEAD')).toBe('Workshop change\nWorkshop change');
  expect(git('diff', '--name-only', base, 'HEAD')).toBe(GAME_PATH + '/src/game/workshop.json');
  await engine.turn('undo');
  const removed = await engine.turn('remove the trampoline');
  expect(removed).toMatchObject({ kind: 'change', bounce: 0 });
  await engine.turn('undo');
  engine.close();
  const reopened = await createEngine({ ...opts, synthetic: false });
  reopened.resume();
  expect((await reopened.turn('redo')).revision).toBe(removed.revision);
  await reopened.turn('undo');
  expect((await reopened.turn('redo other')).revision).toBe(boost.revision);
  expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ bounce: 10, pad: target.point });
  await reopened.turn('undo');
  await reopened.turn('undo');
  expect((await reopened.turn('undo')).revision).toBe(base);
  expect(existsSync(file)).toBe(false);
  expect(git('status', '--porcelain')).toBe('');
}, 60000);

it('keeps the last success on no-op, failed tests, skipped tests and a partial staging write', async () => {
  const { engine, file, runner, git } = await setup();
  engine.resume();
  const first = await engine.turn('place a trampoline');
  expect(first.kind).toBe('change');
  expect((await engine.turn('place a trampoline')).kind).toBe('no-change');
  for (const code of ['process.exit(1)', "import fs from 'node:fs';fs.writeFileSync(process.argv.at(-1),JSON.stringify({success:true,numTotalTests:2,numPassedTests:1,numFailedTestSuites:0}))"]) {
    writeFileSync(runner, code);
    expect((await engine.turn('bounce 10x')).kind).toBe('error');
  }
  let staged = '';
  vi.spyOn(sandbox, 'runTestsSandboxed').mockImplementationOnce(async dir => {
    staged = dir;
    writeFileSync(join(dir, 'src/game/workshop.json'), '{');
    return { ok: true, output: '' };
  });
  expect((await engine.turn('bounce 10x')).kind).toBe('error');
  expect(staged).toBeTruthy();
  expect(existsSync(staged)).toBe(false);
  expect(git('rev-parse', 'HEAD')).toBe(first.revision);
  expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ bounce: 1 });
});

it.each(['cancel', 'pause', 'close'] as const)('drops active and queued work on %s even if validation succeeds late', async control => {
  const { engine, file } = await setup();
  const started = deferred();
  const finish = deferred();
  vi.spyOn(sandbox, 'runTestsSandboxed').mockImplementationOnce(async () => {
    started.resolve();
    await finish.promise;
    return { ok: true, output: '' };
  });
  engine.resume();
  const active = engine.turn('add a trampoline');
  const waiting = engine.turn('add a trampoline');
  await started.promise;
  expect(existsSync(file)).toBe(false);
  engine[control]();
  engine.resume();
  finish.resolve();
  expect((await active).kind).toBe('cancelled');
  expect((await waiting).kind).toBe('cancelled');
  expect(existsSync(file)).toBe(false);
});

it('reserves before dispatch, charges failures across restarts and leaves local commands available', async () => {
  const { engine, opts } = await setup();
  const tests = vi.spyOn(sandbox, 'runTestsSandboxed').mockResolvedValue({ ok: false, output: '' });
  engine.resume();
  for (let i = 0; i < 10; i++) await engine.turn('make a trampoline');
  expect(tests).toHaveBeenCalledTimes(10);
  engine.close();
  const again = await createEngine(opts);
  again.resume();
  expect((await again.turn('add a trampoline')).say).toContain('limit');
  expect(tests).toHaveBeenCalledTimes(10);
  expect((await again.turn('undo')).kind).toBe('no-change');
}, 15000);

it('rejects outside paths and foreign edits without touching them', async () => {
  const { engine, repo, file, opts } = await setup();
  await expect(createEngine({ ...opts, gameDir: repo })).rejects.toThrow();
  engine.resume();
  const outside = join(repo, 'CONTEXT.md');
  mkdirSync(dirname(file), { recursive: true });
  symlinkSync(outside, file);
  expect((await engine.turn('add a trampoline')).kind).toBe('error');
  expect(readFileSync(outside, 'utf8')).toBe('# outside the game\n');
  rmSync(file);
  writeFileSync(outside, 'unrelated');
  expect((await engine.turn('add a trampoline')).kind).toBe('error');
  expect(readFileSync(outside, 'utf8')).toBe('unrelated');
});

it('uses a synthetic HTTP response and sends only the action and bounce, ignoring provider prose and paths', async () => {
  const { opts, file, git } = await setup();
  vi.stubEnv('WORKSHOP_ASTRA_VERIFIED', 'supervised-game-only-and-cost');
  const reply = (edit: object) => Response.json({ status: 'completed', output: [
    { type: 'message', content: [{ type: 'output_text', text: JSON.stringify(edit) }] },
  ] });
  const network = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(reply({ bounce: 1, path: '../CONTEXT.md' }))
    .mockResolvedValueOnce(reply({ bounce: 1 })).mockRejectedValue(new Error('private-fixture'));
  const host = await createEngine({ ...opts, synthetic: false, apiKey: 'synthetic' });
  host.resume();
  expect((await host.turn('add a trampoline for private-fixture')).kind).toBe('no-change');
  expect((await host.turn('add a trampoline', { ...target, id: 'unknown' })).kind).toBe('no-change');
  expect(network).not.toHaveBeenCalled();
  expect((await host.turn('add a trampoline')).kind).toBe('error');
  expect(existsSync(file)).toBe(false);
  expect((await host.turn('please add a trampoline', { ...target, drawing: 'private-fixture' })).kind).toBe('change');
  const body = JSON.parse(String(network.mock.calls[1]![1]!.body));
  expect(body).toMatchObject({ model: 'gpt-6.3-astra', store: false, input: '{"action":"place","current":0}' });
  expect(JSON.stringify(body)).not.toMatch(/please add|private-fixture/);
  expect(git('log', '-1', '--format=%B')).not.toMatch(/please add|private-fixture/);
  expect((await host.turn('bounce 10x')).say).not.toContain('private-fixture');
});

it('rejects a delayed provider response after pause and never enters staging', async () => {
  const { opts, file } = await setup();
  vi.stubEnv('WORKSHOP_ASTRA_VERIFIED', 'supervised-game-only-and-cost');
  const started = deferred();
  const delayed = deferred();
  let requestSignal: AbortSignal | null | undefined;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (_, init) => {
    requestSignal = init?.signal;
    started.resolve();
    await delayed.promise;
    return Response.json({ status: 'completed', output: [
      { type: 'message', content: [{ type: 'output_text', text: '{"bounce":1}' }] },
    ] });
  });
  const tests = vi.spyOn(sandbox, 'runTestsSandboxed');
  const host = await createEngine({ ...opts, synthetic: false, apiKey: 'synthetic' });
  host.resume();
  const result = host.turn('build a trampoline');
  await started.promise;
  host.pause();
  expect(requestSignal?.aborted).toBe(true);
  delayed.resolve();
  expect((await result).kind).toBe('cancelled');
  expect(tests).not.toHaveBeenCalled();
  expect(existsSync(file)).toBe(false);
});

it('rolls back publication if the branch cannot move and refuses the main checkout', async () => {
  const { git, engine, file } = await setup();
  const root = git('rev-parse', '--path-format=absolute', '--git-common-dir');
  const repo = dirname(root);
  await expect(createEngine({ repo, gameDir: join(repo, GAME_PATH), synthetic: true })).rejects.toThrow();
  const before = engine.revision;
  writeFileSync(join(root, 'refs/heads/workshop/2026-12-11.lock'), '', { flag: 'wx' });
  engine.resume();
  expect((await engine.turn('build a trampoline')).kind).toBe('error');
  expect(existsSync(file)).toBe(false);
  expect(git('rev-parse', 'HEAD')).toBe(before);
  expect(git('status', '--porcelain')).toBe('');
});

it('stages grouped creations with bounce and recovers scene, edits and reservations after restart', async () => {
  const { engine, opts, file, git } = await setup();
  const network = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('No network'));
  expect(engine.synthetic).toBe(true);
  expect(engine.reservations).toBe(0);
  engine.resume();
  const base = engine.revision;
  const created = await engine.turn('build two spinning bouncy red rings', target);
  expect(created.kind).toBe('change');
  expect(created.scene).toHaveLength(2);
  expect(created.scene[0]).toMatchObject({ group: 1, shape: 'torus', x: 1, y: 0.5, z: 1, spin: 2, spring: 12 });
  created.scene.length = 0;
  engine.scene.length = 0;
  expect(engine.scene).toHaveLength(2);
  expect((await engine.turn('make it blue', { ...target, version: base })).kind).toBe('no-change');
  const second = await engine.turn('make a floating cube');
  expect(second.scene[2]).toMatchObject({ group: 2, bob: 0.5, speed: 2 });
  const painted = await engine.turn('paint group one purple');
  expect(painted.scene[0]).toEqual(second.scene[2]);
  expect(painted.scene.slice(1).map(s => s.color)).toEqual(['#9944FF', '#9944FF']);
  expect((await engine.turn('add a trampoline')).scene).toEqual(painted.scene);
  const boosted = await engine.turn('bounce 10x');
  expect(boosted.bounce).toBe(10);
  const removed = await engine.turn('remove group 1');
  expect(removed).toMatchObject({ kind: 'change', bounce: 10, scene: [second.scene[2]] });
  expect(engine.reservations).toBe(5);
  await engine.turn('undo');
  engine.close();
  const again = await createEngine(opts);
  expect(again.reservations).toBe(5);
  expect(again.scene).toEqual(painted.scene);
  again.resume();
  expect((await again.turn('redo')).revision).toBe(removed.revision);
  expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ bounce: 10, scene: removed.scene });
  expect(git('diff', '--name-only', base, 'HEAD')).toBe(GAME_PATH + '/src/game/workshop.json');
  expect(network).not.toHaveBeenCalled();
}, 20000);

it('sends only canonical game fields and rejects invalid structured groups before staging', async () => {
  const { opts, git } = await setup();
  vi.stubEnv('WORKSHOP_ASTRA_VERIFIED', 'supervised-game-only-and-cost');
  const part = { shape: 'cone', color: '#55FF00', x: 0, y: 1, z: 0, width: 1, height: 2, depth: 1,
    spin: 2, bob: 0, speed: 0, spring: 0 };
  const network = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Unexpected dispatch'));
  const respond = (value: unknown) => network.mockResolvedValueOnce(Response.json({ status: 'completed',
    output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(value) }] }] }));
  const tests = vi.spyOn(sandbox, 'runTestsSandboxed');
  const host = await createEngine({ ...opts, synthetic: false, apiKey: 'synthetic' });
  expect(host.synthetic).toBe(false);
  host.resume();
  const base = host.revision;
  for (const speech of ['build a cube for Jamie', 'make a rocket my address is 123', 'make a cube 12345',
    'make a cube @school', 'add a cube user@example.org', 'build a rocket 555-123-4567', 'add a link', 'build a robot and run code', 'make it spin']) {
    expect((await host.turn(speech)).kind).toBe('no-change');
  }
  expect(network).not.toHaveBeenCalled();
  expect(host.reservations).toBe(0);
  const point = { ...target, point: { x: 7.12345, y: 1, z: 4 }, note: 'private-fixture' };
  for (const bad of [{ parts: [part], bounce: 10 }, { parts: Array(9).fill(part) },
    ...[{ script: 'unsafe' }, { group: 2 }, { x: 6 }, { color: 'url()' }, { spin: 7 }, { width: -1 }]
      .map(fields => ({ parts: [{ ...part, ...fields }] }))]) {
    respond(bad);
    expect(await host.turn('add a rocket', point)).toMatchObject({ kind: 'error', revision: base, scene: [] });
  }
  expect(tests).not.toHaveBeenCalled();
  respond({ parts: [part, { ...part, shape: 'cylinder', y: 0.5 }] });
  const built = await host.turn('Please build a spinning rocket here!', point);
  expect(built.scene).toHaveLength(2);
  expect(built.scene[0]).toMatchObject({ group: 1, x: 7.12345, y: 2, z: 4 });
  const body = JSON.parse(String(network.mock.calls.at(-1)![1]!.body));
  expect(JSON.parse(body.input)).toEqual({ action: 'create', design: { object: 'rocket', effects: ['spin'] }, parts: [] });
  expect(body.text.format).toMatchObject({ name: 'creation', strict: true, schema: { additionalProperties: false } });
  respond({ parts: [{ ...part, y: 0 }, { ...part, shape: 'cylinder', y: -0.5 }] });
  expect((await host.turn('make it spin')).kind).toBe('no-change');
  expect(host.reservations).toBe(10);
  expect(tests).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(network.mock.calls)).not.toMatch(/Please build|private-fixture|7\.12345|Jamie/i);
  expect(git('status', '--porcelain')).toBe('');
}, 15000);

it('restores each placement through undo, restart and redo without reusing pointer state', async () => {
  const { engine, opts } = await setup();
  engine.resume();
  const other = { id: 'block', point: { x: 3, y: 1, z: -3 } };
  expect(await engine.turn("build a trampoline", { ...other, point: { ...other.point, x: 13 } })).toMatchObject({ kind: "no-change" });
  expect(engine.reservations).toBe(0);
  expect(await engine.turn('build a trampoline', target)).toMatchObject({ pad: target.point });
  await engine.turn('remove the trampoline');
  expect(await engine.turn('build a trampoline', other)).toMatchObject({ pad: other.point });
  engine.close();
  const again = await createEngine(opts);
  again.resume();
  expect(again.pad).toEqual(other.point);
  expect(await again.turn('undo')).toMatchObject({ bounce: 0 });
  expect(await again.turn('undo')).toMatchObject({ pad: target.point });
  await again.turn('redo');
  expect(await again.turn('redo')).toMatchObject({ pad: other.point });
  again.close();
}, 60000);
