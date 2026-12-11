import { describe, expect, it } from 'vitest';
import { buildOptions } from '../src/agent.ts';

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
    expect(o.model).toBe('claude-sonnet-5-5');
  });
});
