import { mkdirSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { guardHook } from '../src/agent.ts';
import { checkToolCall } from '../src/guard.ts';
import { tmp } from './helpers.ts';

const outside = tmp('outside-');
const repo = tmp('repo-');
const game = join(repo, 'games/iron-foundry');
mkdirSync(join(game, 'src'), { recursive: true });
mkdirSync(join(game, 'node_modules'), { recursive: true });
symlinkSync(outside, join(game, 'src/escape'));

const ok = (tool: string, input: unknown) => expect(checkToolCall(game, tool, input).allow).toBe(true);
const no = (tool: string, input: unknown) => expect(checkToolCall(game, tool, input).allow).toBe(false);

describe('the path guard', () => {
  it('allows file tools inside the game folder', () => {
    ok('Read', { file_path: join(game, 'src/main.ts') });
    ok('Edit', { file_path: 'src/main.ts' });
    ok('Write', { file_path: join(game, 'src/new/axel.ts') });
    ok('Glob', { pattern: 'src/**/*.ts' });
    ok('Grep', { pattern: 'JUMP', path: 'src', glob: '*.ts' });
    ok('mcp__workshop__run_tests', {});
  });

  it('refuses paths outside the game folder', () => {
    no('Write', { file_path: join(repo, 'CONTEXT.md') });
    no('Write', { file_path: '../../CONTEXT.md' });
    no('Edit', { file_path: join(game, 'src/../../../.github/workflows/x.yml') });
    no('Read', { file_path: '/etc/hosts' });
    no('Read', { file_path: join(process.env['HOME'] ?? '/', '.bash_profile') });
    no('Grep', { pattern: 'KEY', path: '/Users' });
    no('Glob', { pattern: '../**/*' });
    no('Glob', { pattern: '/Users/**' });
    no('Grep', { pattern: 'x', glob: '../../**' });
  });

  it('refuses a symlink that leads outside', () => {
    no('Write', { file_path: join(game, 'src/escape/pwned.txt') });
    no('Read', { file_path: 'src/escape' });
  });

  it('refuses blocked folders inside the game', () => {
    no('Write', { file_path: 'node_modules/three/index.js' });
    no('Edit', { file_path: '.git/config' });
  });

  it('refuses every tool it does not know, Bash first', () => {
    no('Bash', { command: 'ls' });
    no('WebFetch', { url: 'https://example.com' });
    no('Agent', {});
    no('mcp__other__anything', {});
    no('Write', {});
  });

  it('denies a write outside the game folder through the PreToolUse hook', async () => {
    const hook = guardHook(game);
    const input = {
      hook_event_name: 'PreToolUse',
      tool_name: 'Write',
      tool_input: { file_path: join(repo, 'CONTEXT.md'), content: 'x' },
      tool_use_id: 't1',
      session_id: 's',
      transcript_path: '',
      cwd: game,
    } as unknown as Parameters<typeof hook>[0];
    const out = (await hook(input, 't1', { signal: new AbortController().signal })) as {
      hookSpecificOutput?: { permissionDecision?: string };
    };
    expect(out.hookSpecificOutput?.permissionDecision).toBe('deny');
  });
});

describe('the path guard, hardened', () => {
  it('keeps tooling files read-only, so tests and Vite never run agent-written config', () => {
    ok('Read', { file_path: 'package.json' });
    for (const f of ['package.json', 'package-lock.json', 'vite.config.ts', 'vitest.config.ts', 'playwright.config.ts', 'tsconfig.json', '.npmrc', 'e2e/smoke.spec.ts']) {
      no('Write', { file_path: f });
      no('Edit', { file_path: f });
    }
    ok('Write', { file_path: 'specs/gear.test.ts' });
    ok('Write', { file_path: 'public/sounds/clank.json' });
    ok('Edit', { file_path: 'ASSETS.md' });
    ok('Edit', { file_path: 'index.html' });
  });

  it('refuses brace, extglob and tilde globs', () => {
    no('Glob', { pattern: '{..,src}/**' });
    no('Glob', { pattern: '{/Users,src}/**' });
    no('Glob', { pattern: '@(..)/*' });
    no('Glob', { pattern: '~/**' });
    no('Grep', { pattern: 'x', glob: '{../..,src}/**' });
  });

  it('refuses blocked folders whatever their case', () => {
    no('Read', { file_path: 'Node_Modules/three/index.js' });
    no('Write', { file_path: 'src/../.GIT/config' });
  });
});
