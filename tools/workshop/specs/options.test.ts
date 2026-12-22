import { symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildOptions, guide } from '../src/agent.ts';
import { codex, opus } from '../src/builders.ts';
import { tmp } from './helpers.ts';

describe('agent lock-down', () => {
  process.env['ANTHROPIC_API_KEY'] = 'jasons-own-key';
  const o = buildOptions({ gameDir: '/tmp/game', apiKey: 'workshop-key' });

  it('has file tools only, and no shell or web', () => {
    expect(o.tools).toEqual(['Read', 'Edit', 'Write', 'Glob', 'Grep']);
    expect(o.allowedTools).not.toContain('Bash');
    expect(o.disallowedTools).toEqual(expect.arrayContaining(['Bash', 'WebFetch', 'WebSearch']));
  });

  it('never prompts, loads no settings files and keeps no transcript', () => {
    expect(o.permissionMode).toBe('dontAsk');
    expect(o.settingSources).toEqual([]);
    expect(o.persistSession).toBe(false);
    expect(o.cwd).toBe('/tmp/game');
  });

  it('blocks the tool call if the guard hook itself fails', () => {
    expect(o.hooks?.PreToolUse?.[0]?.onFailure).toBe('block');
  });

  it("uses the Workshop's own key and a spend cap, never Jason's key", () => {
    expect(o.env?.['ANTHROPIC_API_KEY']).toBe('workshop-key');
    expect(JSON.stringify(o.env)).not.toContain('jasons-own-key');
    expect(o.maxBudgetUsd).toBeGreaterThan(0);
    expect(o.model).toBe('claude-opus-5-6');
  });

  it('gives a showpiece one more tool, to look at the game, and the same locks', () => {
    const s = buildOptions({ gameDir: '/tmp/game', apiKey: 'workshop-key', showpiece: true });
    expect(s.allowedTools).toEqual([...o.allowedTools!, 'mcp__workshop__look']);
    expect([o.effort, s.effort]).toEqual(['low', 'high']);
    for (const same of ['tools', 'disallowedTools', 'permissionMode', 'settingSources', 'persistSession', 'env', 'cwd'] as const) expect(s[same]).toEqual(o[same]);
    expect(s.hooks?.PreToolUse?.[0]?.onFailure).toBe('block');
    const { maxUsd, limitMs, showpiece } = opus('workshop-key');
    expect([maxUsd, limitMs, showpiece!.maxUsd, showpiece!.limitMs]).toEqual([1, undefined, 4, 900_000]);
  });
});

it('tells the builder which room the player is in', () => {
  expect(guide()).toBe(guide('training'));
  expect(guide()).toContain('Everyone plays in the practice room');
  expect(guide('reveal')).toContain('Everyone plays in the foundry');
  for (const showpiece of [false, true]) {
    const prompt = (room?: 'reveal') => buildOptions({ gameDir: '/tmp/game', apiKey: 'workshop-key', showpiece, ...(room ? { room } : {}) }).systemPrompt;
    expect(prompt('reveal')).toContain(guide('reveal'));
    expect(prompt()).toContain(guide());
  }
});

it('keeps the backup out of everything but the game copy and off the network', () => {
  const dir = tmp('codex-');
  writeFileSync(join(dir, 'real'), '');
  symlinkSync('real', join(dir, 'codex'));
  const { program, limits } = codex('/nowhere:' + dir);
  const profile = limits.join(' ');
  expect(limits).toContain('default_permissions="game"');
  for (const p of ['/opt/homebrew', '/usr/local']) for (const d of ['etc', 'var']) expect(profile).toContain(`"${p}/${d}"="deny"`);
  expect(program).toBe(join(dir, 'real'));
  expect(profile).toContain(`"${dir}/real"="read"`);
  expect(profile).toContain('":workspace_roots"={"."="write"}');
  expect(profile.match(/"write"/g)).toHaveLength(1);
  expect(profile).not.toMatch(/Users|":root"|network|danger/);
  expect(() => codex('/nowhere')).toThrow('not installed');
});
