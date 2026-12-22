import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { transfer } from '../bench/files.ts';
import { order } from '../bench/gallery.ts';
import { measured } from '../bench/run.ts';
import { requests } from '../bench/requests.ts';
import { tmp } from './helpers.ts';

function game() {
  const dir = tmp('bench-');
  mkdirSync(join(dir, 'src'));
  writeFileSync(join(dir, 'src/a.ts'), 'one');
  writeFileSync(join(dir, 'src/b.ts'), 'two');
  writeFileSync(join(dir, 'package.json'), '{}');
  return dir;
}

describe('the build comparison', () => {
  it('grades only allowed changes, on a clean copy', () => {
    const desk = game(), clean = game();
    writeFileSync(join(desk, 'src/a.ts'), 'changed');
    writeFileSync(join(desk, 'src/new.ts'), 'new');
    writeFileSync(join(clean, 'src/old.ts'), 'removed by the builder');
    writeFileSync(join(desk, 'package.json'), '{"scripts":{"test":"true"}}');
    symlinkSync('/etc/hosts', join(desk, 'src/link.ts'));
    mkdirSync(join(desk, 'node_modules'));
    writeFileSync(join(desk, 'node_modules/evil.js'), 'x');
    const { changed, refused } = transfer(desk, clean);
    expect(changed.sort()).toEqual(['src/a.ts', 'src/new.ts', 'src/old.ts']);
    expect(refused.sort()).toEqual(['package.json', 'src/link.ts']);
    expect(readFileSync(join(clean, 'src/a.ts'), 'utf8')).toBe('changed');
    expect(readFileSync(join(clean, 'package.json'), 'utf8')).toBe('{}');
    for (const f of ['src/old.ts', 'src/link.ts', 'node_modules']) expect(existsSync(join(clean, f))).toBe(false);
  });

  it('measures jumps instead of trusting the answer', () => {
    const by = (id: string) => requests.find((r) => r.id === id)!;
    const seen = { errors: [], jump: 2, doubleJump: 2, fps: 60 };
    expect(measured(by('jump'), seen)).toContain('2 m');
    expect(measured(by('jump'), { ...seen, jump: 4 })).toBeUndefined();
    expect(measured(by('double-jump'), seen)).toBeDefined();
    expect(measured(by('double-jump'), { ...seen, doubleJump: 3.2 })).toBeUndefined();
    expect(measured(by('coins'), { ...seen, errors: ['boom'] })).toContain('boom');
  });

  it('has ten requests and hides who built which side', () => {
    expect(new Set(requests.map((r) => r.id)).size).toBe(10);
    const left = requests.map((r) => order(r.id, ['opus', 'astra'])[0]);
    expect(new Set(left).size).toBe(2);
  });
});
