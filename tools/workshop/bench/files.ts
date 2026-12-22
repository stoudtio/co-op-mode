// Each request gets a fresh copy of the committed game. Only allowed files move from the
// builder's copy to the clean one that is graded, so nothing it did elsewhere counts or runs.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { checkPath } from '../src/guard.ts';
import { GAME_PATH } from '../src/history.ts';

export function freshCopy(repo: string, dest: string): string {
  mkdirSync(dest, { recursive: true });
  const tar = execFileSync('git', ['-C', repo, 'archive', 'HEAD', GAME_PATH], { maxBuffer: 1 << 28 });
  execFileSync('tar', ['-xf', '-', '-C', dest], { input: tar });
  const game = realpathSync(join(dest, GAME_PATH));
  execFileSync('/bin/cp', ['-cR', join(repo, GAME_PATH, 'node_modules'), game]);
  return game;
}

const SKIP = new Set(['node_modules', '.git', 'dist', 'dist-console', 'test-results', 'playwright-report']);
function files(root: string, dir = ''): string[] {
  return readdirSync(join(root, dir), { withFileTypes: true }).flatMap((e) => {
    if (SKIP.has(e.name)) return [];
    const path = join(dir, e.name);
    return e.isDirectory() ? files(root, path) : [path];
  });
}

/** Move allowed changes from `from` to `to`, a clean copy. Returns what moved and what was refused. */
export function transfer(from: string, to: string): { changed: string[]; refused: string[] } {
  const changed: string[] = [];
  const refused: string[] = [];
  for (const path of new Set([...files(from), ...files(to)])) {
    const source = join(from, path);
    const target = join(to, path);
    const here = existsSync(source);
    if (here && existsSync(target) && lstatSync(source).isFile() && readFileSync(source).equals(readFileSync(target))) continue;
    if ((here && !lstatSync(source).isFile()) || !checkPath(to, path, true).allow) {
      refused.push(path);
      continue;
    }
    changed.push(path);
    if (here) {
      mkdirSync(dirname(target), { recursive: true });
      cpSync(source, target);
    } else rmSync(target);
  }
  return { changed, refused };
}
