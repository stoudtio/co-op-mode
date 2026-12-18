import { z } from 'zod';

const extent = z.number().min(0.1).max(8);
const horizontal = z.number().min(-12).max(12);
const part = z.strictObject({
  shape: z.enum(['box', 'sphere', 'cylinder', 'cone', 'torus']),
  color: z.string().regex(/^#[0-9A-F]{6}$/),
  x: horizontal, y: z.number().min(0).max(12), z: horizontal,
  width: extent, height: extent, depth: extent,
  spin: z.number().min(-6).max(6), bob: z.number().min(0).max(3),
  speed: z.number().min(0).max(6), spring: z.number().min(0).max(20),
});
const solid = part.extend({ group: z.int().min(1).max(8) });
export const scene = z.array(solid).max(24).refine(items =>
  items.every(item => items.filter(other => other.group === item.group).length <= 8));
export type Scene = z.infer<typeof scene>;
// Relative offsets can span twice the horizontal world radius.
const offset = z.number().min(-24).max(24);
const relativePart = part.extend({ x: offset, y: horizontal, z: offset });
export const proposal = z.strictObject({ parts: z.array(relativePart).min(1).max(8) });
export const schema = z.toJSONSchema(proposal, { target: 'draft-7' });
delete schema.$schema;

const colors = {
  red: '#FF4444', blue: '#4488FF', green: '#33DD77', yellow: '#FFDD33', orange: '#FF8833',
  purple: '#9944FF', pink: '#FF77CC', white: '#FFFFFF', black: '#222222', gold: '#FFBB00',
};
const shapes = {
  box: 'box', cube: 'box', block: 'box', ball: 'sphere', sphere: 'sphere', cylinder: 'cylinder',
  cone: 'cone', ring: 'torus', torus: 'torus', platform: 'box', tower: 'cylinder', bridge: 'box',
  castle: 'box', rocket: 'cylinder', tree: 'cone', flower: 'sphere', robot: 'box', mushroom: 'sphere',
  rainbow: 'torus', cloud: 'sphere', portal: 'torus', stairs: 'box', pyramid: 'cone', snowman: 'sphere',
} as const;
const motion = new Map([
  ['spin', 'spin'], ['spins', 'spin'], ['spinning', 'spin'], ['rotate', 'spin'], ['rotating', 'spin'],
  ['bob', 'bob'], ['bobs', 'bob'], ['floats', 'bob'], ['bobbing', 'bob'], ['float', 'bob'], ['floating', 'bob'], ['oscillate', 'bob'],
  ['spring', 'spring'], ['bounces', 'spring'], ['springy', 'spring'], ['bounce', 'spring'], ['bouncy', 'spring'],
  ['still', 'still'], ['faster', 'faster'], ['slower', 'slower'],
]);
const sizes = new Set(['big', 'giant', 'small', 'tiny', 'tall', 'wide', 'bigger', 'smaller', 'taller', 'wider']);
const directions = new Set(['left', 'right', 'up', 'down', 'forward', 'back']);
const numbers = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];

type Design = {
  object?: keyof typeof shapes;
  color?: keyof typeof colors;
  size?: string;
  direction?: string;
  effects: string[];
  count?: number;
};
type Intent = { action: 'create' | 'edit' | 'remove'; group?: number; design: Design };

// Parse the entire request. Never forward unknown fragments, word sequences or numbers.
export function creation(text: string): Intent | undefined {
  if (text.length > 160 || !/^[a-zA-Z1-8 ,.!?]+$/.test(text)) return;
  const words = text.toLowerCase().replace(/[,.!?]/g, ' ').trim().split(/ +/);
  if (words[0] === 'please') words.shift();
  if (words.at(-1) === 'please') words.pop();
  const verb = words.shift();
  if (!verb || !['make', 'add', 'build', 'place', 'create', 'put', 'move', 'turn', 'paint', 'remove', 'delete'].includes(verb)) return;
  if (['a', 'an', 'the'].includes(words[0] ?? '')) words.shift();
  let group: number | undefined;
  const target = words[0];
  const editing = target === 'group' || target === 'it' || target === 'that';
  if (editing) {
    words.shift();
    if (target === 'group') {
      const index = words.shift() ?? '';
      group = numbers.indexOf(index) + 1 || Number(index);
      if (!/^[1-8]$/.test(String(group))) return;
    }
    if (verb === 'remove' || verb === 'delete') {
      return words.length ? undefined : { action: 'remove', group, design: { effects: [] } };
    }
    if (!['move', 'turn', 'paint', 'make'].includes(verb)) return;
  } else if (!['make', 'add', 'build', 'place', 'create', 'put'].includes(verb)) return;

  const design: Design = { effects: [] };
  if (!editing) {
    const count = numbers.indexOf(words[0] ?? '') + 1 || Number(words[0]);
    if (count >= 1 && count <= 8) {
      design.count = count;
      words.shift();
    }
  }
  for (const word of words) {
    const noun = word.replace(/xes$/, 'x').replace(/s$/, '');
    const effect = motion.get(word);
    if (word === 'and' || word === 'here' || word === 'there' || (word === 'that' && design.object)) continue;
    if (effect && !design.effects.includes(effect)) design.effects.push(effect);
    else if (!design.color && Object.hasOwn(colors, word)) design.color = word as keyof typeof colors;
    else if (!design.size && sizes.has(word)) design.size = word;
    else if (!design.direction && directions.has(word)) design.direction = word;
    else if (!design.object && Object.hasOwn(shapes, word)) design.object = word as keyof typeof shapes;
    else if (!design.object && Object.hasOwn(shapes, noun)) design.object = noun as keyof typeof shapes;
    else return;
  }
  if (editing) {
    if (design.object || !(design.color || design.size || design.direction || design.effects.length)) return;
    return { action: 'edit', group, design };
  }
  if (design.object) return { action: 'create', design };
}

export type Request = { action: 'create' | 'edit'; design: Design; parts: z.infer<typeof proposal>['parts'] };
// This is the final data boundary, independent of the natural-language parser.
// Parse into fresh objects. Do not serialize the caller's objects or their hooks.
const effects = z.array(z.enum([...new Set(motion.values())])).max(6)
  .refine(values => new Set(values).size === values.length);
const attributes = z.strictObject({
  color: z.enum(Object.keys(colors)).optional(),
  direction: z.enum([...directions]).optional(),
  size: z.enum([...sizes]).optional(),
  effects,
});
export const outboundScene = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('create'),
    design: attributes.extend({
      object: z.enum(Object.keys(shapes)),
      count: z.int().min(1).max(8).optional(),
    }),
    parts: z.array(z.never()).max(0),
  }),
  z.strictObject({
    action: z.literal('edit'),
    design: attributes,
    parts: proposal.shape.parts.refine(parts => {
      const first = parts[0];
      return first?.x === 0 && first.y === 0 && first.z === 0;
    }),
  }),
]);

type Point = { x: number; y: number; z: number };

export function plan(intent: Intent, current: Scene, point?: Point) {
  const adding = intent.action === 'create';
  const group = adding ? [1, 2, 3, 4, 5, 6, 7, 8].find(id => !current.some(s => s.group === id))
    : intent.group ?? current.at(-1)?.group;
  if (!group) return;
  const selected = current.filter(s => s.group === group);
  const rest = current.filter(s => s.group !== group);
  if ((!adding && !selected.length) || rest.length >= 24) return;
  if (adding && rest.length + (intent.design.count ?? 1) > 24) return;
  if (intent.action === 'remove') return { removed: rest };

  // Only relative offsets leave the game. Re-anchor the response locally.
  const origin = adding ? point ?? { x: 0, y: 0, z: 0 } : selected[0]!;
  const request: Request = {
    action: intent.action, design: intent.design,
    parts: selected.map(({ group: _group, ...s }) => ({
      ...s, x: s.x - origin.x, y: s.y - origin.y, z: s.z - origin.z,
    })),
  };
  const apply = (raw: unknown) => {
    const { parts } = proposal.parse(raw);
    const next = parts.map(s => ({
      ...s, group, x: s.x + origin.x, y: s.y + origin.y, z: s.z + origin.z,
    }));
    const validated = scene.parse(next);
    if (JSON.stringify(validated) === JSON.stringify(selected)) return current;
    return scene.parse([...rest, ...validated]);
  };
  return { request, apply };
}

// Offline rehearsals use stand-ins for composite nouns. Live composition is Astra's job.
export function rehearsal({ parts, design }: Request) {
  const seeds = parts.length ? parts : Array.from({ length: design.count ?? 1 }, (_, i) => ({
    shape: shapes[design.object!], color: colors.blue, x: i * 1.5, y: 0.5, z: 0,
    width: 1, height: 1, depth: 1, spin: 0, bob: 0, speed: 0, spring: 0,
  }));
  return { parts: seeds.map(seed => {
    const s = { ...seed };
    if (design.color) s.color = colors[design.color];
    if (design.size) {
      const factor = design.size.startsWith('small') || design.size === 'tiny' ? 0.5 : 2;
      if (!design.size.startsWith('tall')) { s.width *= factor; s.depth *= factor; }
      if (!design.size.startsWith('wid')) s.height *= factor;
    }
    switch (design.direction) {
      case 'left': s.x--; break;
      case 'right': s.x++; break;
      case 'up': s.y++; break;
      case 'down': s.y--; break;
      case 'forward': s.z--; break;
      case 'back': s.z++; break;
    }
    for (const effect of design.effects) {
      if (effect === 'spin') s.spin = 2;
      if (effect === 'bob') { s.bob = 0.5; s.speed = 2; }
      if (effect === 'spring') s.spring = 12;
      if (effect === 'still') s.spin = s.speed = s.bob = s.spring = 0;
      if (effect === 'faster') { s.spin *= 2; s.speed *= 2; }
      if (effect === 'slower') { s.spin /= 2; s.speed /= 2; }
    }
    return s;
  }) };
}
