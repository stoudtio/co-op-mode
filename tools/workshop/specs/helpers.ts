import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const tmp = (prefix = 'workshop-') => realpathSync(mkdtempSync(join(tmpdir(), prefix)));

/** A tiny repo shaped like co-op-mode: games/iron-foundry plus a file outside it. */
export function makeRepo(): string {
  const root = join(tmp(), 'co-op-mode');
  mkdirSync(join(root, 'games/iron-foundry/src'), { recursive: true });
  writeFileSync(join(root, 'games/iron-foundry/src/tuning.ts'), 'export const JUMP = 2;\n');
  writeFileSync(join(root, 'CONTEXT.md'), '# outside the game\n');
  const g = (...a: string[]) => execFileSync('git', ['-C', root, ...a], { stdio: 'pipe' });
  g('init', '-q', '-b', 'main');
  g('add', '-A');
  g('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'init');
  return root;
}
