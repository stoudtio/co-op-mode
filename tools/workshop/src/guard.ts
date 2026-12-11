// The Workshop's sandbox wall: every file tool call must stay inside the game folder.
// This runs as a PreToolUse hook (see agent.ts), so it holds even if the model is talked
// into trying something else. Pure and synchronous apart from realpath, so it's easy to test.
import { existsSync, realpathSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';

/** Built-in tools the Workshop may use. Bash is deliberately absent. */
export const FILE_TOOLS = ['Read', 'Edit', 'Write', 'Glob', 'Grep'] as const;

/** Folders inside the game the agent must never touch. */
const BLOCKED_SEGMENTS = new Set(['node_modules', '.git', 'dist', 'test-results', 'playwright-report']);

export type GuardResult = { allow: true } | { allow: false; reason: string };

/** Resolve symlinks for the deepest part of the path that exists, so a link can't escape. */
function realish(p: string): string {
  let cur = p;
  const tail: string[] = [];
  while (!existsSync(cur)) {
    const parent = dirname(cur);
    if (parent === cur) break;
    tail.unshift(cur.slice(parent.length + (parent.endsWith(sep) ? 0 : 1)));
    cur = parent;
  }
  return resolve(realpathSync(cur), ...tail);
}

/** Is `target` (absolute or relative to `root`) inside `root`, and not in a blocked folder? */
export function checkPath(root: string, target: string): GuardResult {
  if (target.includes('\0')) return { allow: false, reason: 'Bad path.' };
  const realRoot = realpathSync(root);
  const abs = realish(isAbsolute(target) ? target : resolve(realRoot, target));
  const rel = relative(realRoot, abs);
  if (rel === '') return { allow: true };
  if (rel.startsWith('..') || isAbsolute(rel)) {
    return { allow: false, reason: 'The Workshop can only work inside the game folder.' };
  }
  if (rel.split(sep).some((s) => BLOCKED_SEGMENTS.has(s))) {
    return { allow: false, reason: 'That folder is off limits.' };
  }
  return { allow: true };
}

/** Which inputs of each tool name a path or glob. */
function pathsOf(toolName: string, input: Record<string, unknown>): string[] | null {
  const s = (k: string) => (typeof input[k] === 'string' ? [input[k] as string] : []);
  switch (toolName) {
    case 'Read':
    case 'Edit':
    case 'Write':
      return s('file_path');
    case 'Glob':
      return [...s('path'), ...s('pattern')];
    case 'Grep':
      return [...s('path'), ...s('glob')];
    default:
      return null;
  }
}

/** Decide one tool call. Anything that isn't a known file tool or our own run_tests is refused. */
export function checkToolCall(root: string, toolName: string, input: unknown): GuardResult {
  if (toolName === 'mcp__workshop__run_tests') return { allow: true };
  const args = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const paths = pathsOf(toolName, args);
  if (paths === null) return { allow: false, reason: `The Workshop doesn't use ${toolName}.` };
  if ((toolName === 'Read' || toolName === 'Edit' || toolName === 'Write') && paths.length === 0) {
    return { allow: false, reason: 'A file path is required.' };
  }
  for (const p of paths) {
    // Globs: a leading "/" or any ".." segment could reach outside the root.
    if ((toolName === 'Glob' && p === args['pattern']) || (toolName === 'Grep' && p === args['glob'])) {
      if (isAbsolute(p) || p.split(/[\\/]/).includes('..')) {
        return { allow: false, reason: 'Patterns must stay inside the game folder.' };
      }
      continue;
    }
    const r = checkPath(root, p);
    if (!r.allow) return r;
  }
  return { allow: true };
}
