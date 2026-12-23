import { z } from 'zod';
import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { clone } from './files.ts';
import { checkPath } from './guard.ts';
import { GAME_PATH } from './history.ts';
import { scene, type Scene } from './scene.ts';
import { settings, type Bounce } from './trampoline.ts';
import { runTestsSandboxed } from './sandbox.ts';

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

  // The publication step is synchronous. No pause or cancellation can land
  // between the final check and the Git transaction. Never reset unrelated files.
  function publish(next: string, extra: string) {
    const value = read(next);
    const changed = git(['diff', '--name-only', '--no-renames', '-z', head, next]).split('\0').filter(Boolean);
    check(changed.length && changed.every(name => name.startsWith(GAME_PATH + '/') &&
      checkPath(game, name.slice(GAME_PATH.length + 1), true).allow));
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

  // Make a change in a private copy of the current game, check it there, then publish it as
  // one undoable step. `make` returns the game files it changed. `verify` throws to refuse them.
  async function stage(signal: AbortSignal, make: (copy: string, dir: string) => Promise<string[]>, verify: (copy: string) => Promise<void>) {
    clean();
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'spark-')));
    try {
      const index = join(dir, 'index');
      const copy = join(dir, GAME_PATH);
      git(['read-tree', head], undefined, index);
      const files = git(['ls-files', '-z', '--', GAME_PATH], undefined, index);
      check(!git(['ls-files', '-s', '--', GAME_PATH], undefined, index).match(/^(120000|160000) /m));
      git(['checkout-index', '--prefix=' + dir + sep, '-z', '--stdin'], files, index);
      const modules = join(game, 'node_modules');
      check(lstatSync(modules).isDirectory());
      await clone(modules, copy, signal);
      signal.throwIfAborted();
      const changed = await make(copy, dir);
      signal.throwIfAborted();
      if (!changed.length) return false;
      const hash = (name: string) => {
        check(checkPath(copy, name, true).allow);
        const file = join(copy, name);
        return existsSync(file) && git(['hash-object', '-w', '--no-filters', '--', file]);
      };
      const blobs = new Map(changed.map(name => [name, hash(name)]));
      await verify(copy);
      signal.throwIfAborted();
      for (const [name, blob] of blobs) {
        check(hash(name) === blob);
        if (blob) git(['update-index', '--add', '--cacheinfo', '100644', blob, GAME_PATH + '/' + name], undefined, index);
        else git(['update-index', '--force-remove', '--', GAME_PATH + '/' + name], undefined, index);
      }
      const tree = git(['write-tree'], undefined, index);
      const event = randomUUID();
      const next = git(['commit-tree', tree, '-p', head, '-m', 'Workshop change', '-m', 'Event: ' + event]);
      publish(next, 'create ' + events + event + ' ' + next);
      return true;
    } finally {
      // Cleanup errors cannot turn a successful publication into a failed reply.
      await rm(dir, { recursive: true, force: true, maxRetries: 2 }).catch(() => undefined);
    }
  }

  /** Change only the settings file: the trampoline and, in practice, simple shapes. */
  const set = (bounce: Bounce, items: Scene, signal: AbortSignal, placement = current.pad) => stage(signal, async copy => {
    mkdirSync(join(copy, 'src/game'), { recursive: true });
    check(checkPath(copy, setting, true).allow);
    writeFileSync(join(copy, setting), JSON.stringify(state.parse({ bounce, pad: bounce ? placement : undefined, scene: items.length ? items : undefined })) + '\n');
    return [setting];
  }, async copy => check((await runTestsSandboxed(copy, signal)).ok));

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
  // Revisions from the session start to now, oldest first.
  const trail = () => git(['rev-list', '--first-parent', '--reverse', base + '..' + head]).split('\n').filter(Boolean);
  return { get head() { return head; }, get trail() { return trail(); }, get bounce() { return current.bounce; },
    get pad() { return pad(); }, get scene() { return structuredClone(current.scene ?? []); },
    clean, stage, set, undo, redo, futures };
}
