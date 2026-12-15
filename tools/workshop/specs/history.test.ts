import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GAME_PATH, History, openSession } from '../src/history.ts';
import { makeRepo } from './helpers.ts';

const tuning = (dir: string) => join(dir, GAME_PATH, 'src/tuning.ts');

describe('session worktree', () => {
  it('creates workshop/<date> in a sibling worktree and reuses it', async () => {
    const repo = makeRepo();
    const dir = await openSession(repo, '2026-12-11');
    expect(dir.endsWith('co-op-mode-workshop-2026-12-11')).toBe(true);
    const branch = execFileSync('git', ['-C', dir, 'branch', '--show-current']).toString().trim();
    expect(branch).toBe('workshop/2026-12-11');
    expect(await openSession(repo, '2026-12-11')).toBe(dir);
  });
});

describe('turn history', () => {
  it('commits each turn, undoes and redoes', async () => {
    const dir = await openSession(makeRepo(), '2026-12-11');
    const h = await History.open(dir);
    expect(await h.commitTurn('nothing changed')).toBeNull();

    writeFileSync(tuning(dir), 'export const JUMP = 3;\n');
    expect(await h.commitTurn('make Axel jump higher')).not.toBeNull();
    expect(execFileSync('git', ['-C', dir, 'log', '-1', '--format=%B'], { encoding: 'utf8' }).trim()).toBe('Workshop change');
    writeFileSync(join(dir, GAME_PATH, 'src/gear.ts'), 'export const GEAR = 1;\n');
    await h.commitTurn('add a gear');

    expect(await h.undo()).toBe(true);
    expect(existsSync(join(dir, GAME_PATH, 'src/gear.ts'))).toBe(false);
    expect(await h.undo()).toBe(true);
    expect(readFileSync(tuning(dir), 'utf8')).toContain('JUMP = 2');
    expect(await h.undo()).toBe(false); // never past the session start

    expect(await h.redo()).toBe(true);
    expect(readFileSync(tuning(dir), 'utf8')).toContain('JUMP = 3');
    writeFileSync(tuning(dir), 'export const JUMP = 4;\n');
    await h.commitTurn('even higher');
    expect(await h.redo()).toBe(false); // a new change clears redo
  });

  it('only commits changes inside the game folder', async () => {
    const dir = await openSession(makeRepo(), '2026-12-11');
    const h = await History.open(dir);
    writeFileSync(join(dir, 'CONTEXT.md'), 'changed outside\n');
    expect(await h.commitTurn('sneaky')).toBeNull();
  });
});
