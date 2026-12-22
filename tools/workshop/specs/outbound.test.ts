import { afterEach, expect, it, vi } from 'vitest';
import { provider } from '../src/astra.ts';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const part = { shape: 'cone' as const, color: '#55FF00', x: 0, y: 0, z: 0, width: 1, height: 2,
  depth: 1, spin: 2, bob: 0, speed: 0, spring: 0 };
const create = { action: 'create', design: { object: 'rocket', effects: ['spin'] }, parts: [] };
const edit = { action: 'edit' as const, design: { effects: ['bob'] }, parts: [part] };

it('rejects forged game data before calling the provider even if the local parser was bypassed', async () => {
  vi.stubEnv('WORKSHOP_ASTRA_VERIFIED', 'supervised-game-only-and-cost');
  const network = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('network'));
  const send = provider({apiKey: 'fixture'})!;
  for (const value of [
    'personal text', { ...create, transcript: 'private' }, { ...create, target: { x: 1 } },
    { ...create, toJSON: () => 'private' }, { ...create, parts: [part] },
    ...[{object:'private'}, {color:'private'}, {size:'private'}, {direction:'private'}, {count:123},
      {effects:['private']}, {effects:['spin','spin']}, {name:'private'}]
      .map(fields => ({...create, design:{...create.design,...fields}})),
    ...[{x:1}, {group:1}, {color:'private'}, {name:'private'}, {width:Infinity}]
      .map(fields => ({...edit, parts:[{...part,...fields}]})),
  ]) {
    await expect(send(value as never, 0, new AbortController().signal)).rejects.toThrow();
  }
  await expect(send('place', 'private' as never, new AbortController().signal)).rejects.toThrow();
  expect(network).not.toHaveBeenCalled();
});

it('serializes fresh validated fields without invoking custom serialization', async () => {
  vi.stubEnv('WORKSHOP_ASTRA_VERIFIED', 'supervised-game-only-and-cost');
  const serialize = vi.fn(() => 'private');
  const request = Object.defineProperty({ ...edit }, 'toJSON', { value: serialize });
  const network = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({
    status:'completed', output:[{type:'message',content:[{type:'output_text',text:'{}'}]}],
  }));
  await provider({apiKey:'fixture'})!(request, 0, new AbortController().signal);
  expect(serialize).not.toHaveBeenCalled();
  const body = JSON.parse(String(network.mock.calls[0]![1]!.body));
  expect(JSON.parse(body.input)).toEqual(edit);
  expect(Object.keys(body).sort()).toEqual(['input','instructions','max_output_tokens','model','service_tier','store','text']);
  expect(body).toMatchObject({ model:'gpt-6.3-astra', store:false });
});

it('does not reuse approval for the previous launcher policy', () => {
  vi.stubEnv('WORKSHOP_ASTRA_VERIFIED', 'access-retention-and-cost');
  expect(provider({apiKey:'fixture'})).toBeUndefined();
});
