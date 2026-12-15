import { expect, it } from 'vitest';
import { creation, plan, rehearsal, scene, type Scene } from '../src/scene.ts';

function change(text: string, current: Scene = []) {
  const edit = plan(creation(text)!, current);
  if (!edit?.request) throw new Error('Expected a proposal');
  return edit.apply(rehearsal(edit.request));
}

it('bounds groups and the merged scene and still allows edits at capacity', () => {
  const eight = change('build eight cubes');
  const full = change('add eight cones', change('add eight balls', eight));
  expect(full).toHaveLength(24);
  expect(plan(creation('add a cube')!, full)).toBeUndefined();
  expect(scene.safeParse([...full, eight[0]]).success).toBe(false);
  expect(scene.safeParse([...eight, eight[0]]).success).toBe(false);
  expect(change('move group 2 up', full).at(-1)?.y).toBe(1.5);
  const groups = Array.from({ length: 8 }, (_, i) => ({ ...eight[0]!, group: i + 1 }));
  expect(plan(creation('add a cube')!, groups)).toBeUndefined();
  expect(plan(creation('remove group 8')!, eight)).toBeUndefined();
});

it('edits the last group and keeps all solid fields bounded', () => {
  const built = change('make a tall yellow cylinder that spins and floats');
  expect(change('make it faster', built)[0]).toMatchObject({ height: 2, spin: 4, speed: 4 });
  expect(change('move it left', built)[0]?.x).toBe(-1);
  for (const invalid of [{ group: 1.5 }, { group: 9 }, { z: Infinity }, { y: -1 }, { depth: 9 },
    { height: 0 }, { speed: 7 }, { spring: 21 }, { bob: 4 }, { shape: 'mesh' }]) {
    expect(scene.safeParse([{ ...built[0], ...invalid }]).success).toBe(false);
  }
});
