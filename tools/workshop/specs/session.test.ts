import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GAME_PATH, History, openSession } from '../src/history.ts';
import { Workshop } from '../src/session.ts';
import { makeRepo } from './helpers.ts';

async function setup(agent: (dir: string, text: string) => Promise<string>) {
  const dir = await openSession(makeRepo(), '2026-12-11');
  const calls: string[] = [];
  const w = new Workshop(await History.open(dir), async (t) => {
    calls.push(t);
    return agent(dir, t);
  });
  return { dir, w, calls, tuning: () => readFileSync(join(dir, GAME_PATH, 'src/tuning.ts'), 'utf8') };
}

describe('the Workshop', () => {
  it('sends requests to the agent and commits the change', async () => {
    const { w, calls, tuning } = await setup(async (dir) => {
      writeFileSync(join(dir, GAME_PATH, 'src/tuning.ts'), 'export const JUMP = 3;\n');
      return 'Axel jumps higher now!';
    });
    const out = await w.hear('make Axel jump higher');
    expect(out).toMatchObject({ kind: 'change', say: 'Axel jumps higher now!' });
    expect(calls).toEqual(['make Axel jump higher']);
    expect(tuning()).toContain('JUMP = 3');
  });

  it('handles undo itself, without the agent', async () => {
    const { w, calls, tuning } = await setup(async (dir) => {
      writeFileSync(join(dir, GAME_PATH, 'src/tuning.ts'), 'export const JUMP = 3;\n');
      return 'done';
    });
    await w.hear('make Axel jump higher');
    expect((await w.hear('undo that')).kind).toBe('undo');
    expect(calls).toHaveLength(1);
    expect(tuning()).toContain('JUMP = 2');
    expect((await w.hear('redo')).kind).toBe('redo');
    expect(tuning()).toContain('JUMP = 3');
  });

  it('ignores everything while Jason has it paused', async () => {
    const { w, calls } = await setup(async () => 'done');
    w.paused = true;
    expect((await w.hear('make Axel jump higher')).kind).toBe('paused');
    expect((await w.hear('undo that')).kind).toBe('paused');
    expect(calls).toHaveLength(0);
  });

  it('puts files back when the agent fails halfway', async () => {
    const { w, tuning } = await setup(async (dir) => {
      writeFileSync(join(dir, GAME_PATH, 'src/tuning.ts'), 'export const JUMP = ;\n');
      throw new Error('error_max_budget_usd');
    });
    const out = await w.hear('make Axel jump higher');
    expect(out.kind).toBe('error');
    expect(tuning()).toContain('JUMP = 2');
  });
});
