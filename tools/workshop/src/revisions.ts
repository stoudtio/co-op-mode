import { z } from 'zod';
import { execFile, execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { promisify } from 'node:util';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { checkPath } from './guard.ts';
import { GAME_PATH } from './history.ts';
import { scene, type Scene } from './scene.ts';
import { settings, type Bounce } from './astra.ts';
import { runTestsSandboxed } from './sandbox.ts';

const copyModules = promisify(execFile);
const setting = 'src/game/workshop.json';
const path = GAME_PATH + '/' + setting;
const identity = { GIT_AUTHOR_NAME: 'Workshop', GIT_AUTHOR_EMAIL: 'workshop@localhost',
  GIT_COMMITTER_NAME: 'Workshop', GIT_COMMITTER_EMAIL: 'workshop@localhost' };

function check(ok: unknown): asserts ok {
  if (!ok) throw new Error('Session needs attention');
}

export function revisions(repo: string, gameDir: string) {
  const root = realpathSync(repo);
  const game = realpathSync(gameDir);
  const git = (args: string[], input?: string, index?: string) => execFileSync('git', ['-C', root, ...args], {
    encoding: 'utf8', input, stdio: 'pipe',
    env: { PATH: process.env.PATH, ...identity, GIT_INDEX_FILE: index },
  }).trim();
  check(game === join(root, GAME_PATH) && git(['rev-parse', '--show-toplevel']) === root);
  const branch = git(['symbolic-ref', 'HEAD']);
  check(branch.startsWith('refs/heads/workshop/'));
  const id = createHash('sha256').update(branch).digest('hex');
  const refs = 'refs/workshop/' + id;
  const baseRef = refs + '/base';
  const events = refs + '/events/';
  let head = git(['rev-parse', 'HEAD']);
  const lookup = (ref: string) => git(['for-each-ref', '--format=%(objectname)', ref]);
  const savedBase = lookup(baseRef);
  const base = savedBase || head;
  const accepted = () => lookup(events).split('\n').filter(Boolean);
  check(head === base || accepted().includes(head));

  function clean() {
    check(git(['symbolic-ref', 'HEAD']) === branch && git(['rev-parse', 'HEAD']) === head);
    check(!git(['status', '--porcelain', '--untracked-files=all']));
    check(checkPath(game, setting, true).allow);
    for (const part of ['src', 'src/game', setting]) {
      const stat = lstatSync(join(game, part), { throwIfNoEntry: false });
      check(!stat || (part === setting ? stat.isFile() && stat.nlink === 1 : stat.isDirectory()));
    }
    check(existsSync(join(game, setting)) === Boolean(git(['ls-tree', head, '--', path])));
  }
  clean();
  const axis = z.number().min(-12).max(12);
  const position = z.strictObject({ x: axis, y: axis, z: axis });
  const state = settings.extend({ scene: scene.optional(), pad: position.optional() });
  const pad = () => ({ ...(current.pad ?? { x: 0, y: 0, z: -1.5 }) });
  const read = (sha: string) => git(['ls-tree', sha, '--', path])
    ? state.parse(JSON.parse(git(['show', sha + ':' + path]))) : state.parse({ bounce: 0 });
  let current = read(head);
  if (!savedBase) git(['update-ref', baseRef, base, '']);

  // Ten non-refundable 50-cent reservations per session, including interrupted
  // requests. Exclusive creation also handles two hosts opening the same branch.
  const dir = join(git(['rev-parse', '--path-format=absolute', '--git-common-dir']), 'workshop-budget', id);
  function reservations() {
    let used = 0;
    for (let i = 0; i < 10; i++) if (existsSync(join(dir, String(i)))) used++;
    return used;
  }
  function reserve() {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    for (let i = 0; i < 10; i++) {
      try {
        writeFileSync(join(dir, String(i)), '', { flag: 'wx', mode: 0o600 });
        return true;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      }
    }
    return false;
  }

  // The publication step is synchronous. No pause or cancellation can land
  // between the final check and the Git transaction. Never reset unrelated files.
  function publish(next: string, extra: string) {
    const value = read(next);
    check(git(['diff', '--name-only', head, next]) === path);
    clean();
    git(['read-tree', '-m', '-u', head, next]);
    try {
      git(['update-ref', '--stdin'], `update ${branch} ${next} ${head}\n${extra}\n`);
    } catch (error) {
      git(['read-tree', '-m', '-u', next, head]);
      throw error;
    }
    head = next;
    current = value;
  }

  async function stage(bounce: Bounce, items: Scene, signal: AbortSignal, placement = current.pad) {
    clean();
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'spark-')));
    try {
      const index = join(dir, 'index');
      const copy = join(dir, GAME_PATH);
      const file = join(copy, setting);
      git(['read-tree', head], undefined, index);
      const files = git(['ls-files', '-z', '--', GAME_PATH], undefined, index);
      check(!git(['ls-files', '-s', '--', GAME_PATH], undefined, index).match(/^(120000|160000) /m));
      git(['checkout-index', '--prefix=' + dir + sep, '-z', '--stdin'], files, index);
      mkdirSync(join(copy, 'src/game'), { recursive: true });
      check(checkPath(copy, setting, true).allow);
      const bytes = JSON.stringify(state.parse({ bounce, pad: bounce ? placement : undefined, scene: items.length ? items : undefined })) + '\n';
      writeFileSync(file, bytes);
      const modules = join(game, 'node_modules');
      check(lstatSync(modules).isDirectory());
      await copyModules('/bin/cp', ['-cR', modules, copy], { env: {}, signal });
      signal.throwIfAborted();
      const result = await runTestsSandboxed(copy, signal);
      signal.throwIfAborted();
      check(result.ok && readFileSync(file, 'utf8') === bytes);
      const blob = git(['hash-object', '-w', '--stdin'], bytes);
      git(['update-index', '--add', '--cacheinfo', '100644', blob, path], undefined, index);
      const tree = git(['write-tree'], undefined, index);
      const event = randomUUID();
      const next = git(['commit-tree', tree, '-p', head, '-m', 'Workshop change', '-m', 'Event: ' + event]);
      publish(next, 'create ' + events + event + ' ' + next);
    } finally {
      // Cleanup errors cannot turn a successful publication into a failed reply.
      await rm(dir, { recursive: true, force: true, maxRetries: 2 }).catch(() => undefined);
    }
  }

  function undo() {
    if (head === base) return false;
    const parent = git(['rev-parse', head + '^']);
    check(parent === base || accepted().includes(parent));
    publish(parent, `update ${refs}/preferred/${parent} ${head}`);
    return true;
  }

  function futures() {
    const children = git(['for-each-ref', '--format=%(parent) %(objectname)', events])
      .split('\n').filter(line => line.startsWith(head + ' ')).map(line => line.split(' ')[1]!);
    const preferred = lookup(refs + '/preferred/' + head);
    return [...new Set(children)].sort((a, b) => Number(b === preferred) - Number(a === preferred));
  }

  function redo(index: number) {
    const next = futures()[index];
    if (!next) return false;
    publish(next, `update ${refs}/preferred/${head} ${next}`);
    return true;
  }
  return { get head() { return head; }, get bounce() { return current.bounce; },
    get pad() { return pad(); }, get scene() { return structuredClone(current.scene ?? []); }, get reservations() { return reservations(); },
    clean, reserve, stage, undo, redo, futures };
}
