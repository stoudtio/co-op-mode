import { outboundScene, rehearsal, schema, type Request } from './scene.ts';
import { z } from 'zod';

export const settings = z.strictObject({ bounce: z.union([z.literal(0), z.literal(1), z.literal(10)]) });
export type Bounce = z.infer<typeof settings>['bounce'];
const trampoline = z.strictObject({
  action: z.enum(['place', 'boost', 'restore', 'remove']),
  current: settings.shape.bounce,
});
type Action = z.infer<typeof trampoline>['action'];

// Only a closed vocabulary crosses the boundary. Never interpolate an utterance,
// target, path, screenshot, test output or provider error into either direction.
export function instruction(text: string): Action | undefined {
  const words = text.toLowerCase().replace(/[.,!?]/g, '').trim().replace(/\s+/g, ' ')
    .replace(/^please /, '').replace(/ please$/, '');
  if (/^(?:(?:add|make|build|put|place) )?(?:a |the |this |that )?trampoline(?: here| there| on (?:this|that|the) (?:spot|floor|surface|platform|block))?$/.test(words)
    || /^(?:make (?:this|that|it)|turn (?:this|that|it) into) a trampoline$/.test(words)) return 'place';
  if (/^(?:make (?:it|the trampoline) )?(?:bounce )?(?:ten|10)(?: ?x| times)(?: higher| stronger| bouncier| as high| the bounce)?$/.test(words)
    || /^(?:multiply (?:the )?bounce by (?:10|ten)|boost (?:the )?bounce)$/.test(words)) return 'boost';
  if (/^(?:normal bounce|reset (?:the )?bounce)$/.test(words)) return 'restore';
  if (/^(?:remove|delete) (?:the |this |that )?trampoline$/.test(words)) return 'remove';
}

export function desired(action: Action, current: Bounce): Bounce {
  if (action === 'place') return current || 1;
  if (action === 'remove') return 0;
  if (!current) return 0;
  return action === 'boost' ? 10 : 1;
}

export const MODEL = 'gpt-6.3-astra';
// Standard tier only. Bound the complete serialized request, including schema.
// Budget one token per UTF-8 byte plus 8K for provider framing and schema overhead.
// At $8/$40 per million this reserves <$0.28 before rounding up to a $0.50 slot.
export function boundedBody(payload: object) {
  const body = JSON.stringify(payload);
  if (Buffer.byteLength(body) > 16_384) throw Error('Request exceeds session allowance');
  return body;
}

export interface ProviderOptions { apiKey?: string; synthetic?: boolean }

export function provider(options: ProviderOptions) {
  if (options.synthetic === true) return async (action: Action | Request, current: Bounce) =>
    typeof action === 'string' ? { bounce: desired(action, current) } : rehearsal(action);
  const key = options.apiKey?.trim();
  // Host operator attestations, never console options. No implicit key fallback.
  if (!key || process.env.WORKSHOP_ASTRA_VERIFIED !== 'supervised-game-only-and-cost') return;
  const approvedUntil = Date.now() + 4 * 60 * 60 * 1000;
  return async (action: Action | Request, current: Bounce, signal: AbortSignal): Promise<unknown> => {
    if (Date.now() >= approvedUntil) throw Error('Recheck session approval');
    const building = typeof action !== 'string';
    const input = building ? outboundScene.parse(action) : trampoline.parse({ action, current });
    const response = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST', redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)]),
      headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
      body: boundedBody({
        model: MODEL, service_tier: 'default', store: false, max_output_tokens: building ? 2048 : 256,
        instructions: building ? `Compose one 3D game object group from up to eight parts.
          Create around (0,0,0) with base on y=0, positive Y up. For edits, coordinates are relative to the
          first part's original center. Return the whole group, preserving unrequested features.
          Use full dimensions, center coordinates, Y spin in radians/sec, vertical bob amplitude and
          speed in radians/sec, spring launch velocity. Zero disables each effect. Forward is negative Z.`
          : 'Set trampoline bounce. Place or restore means 1, boost means 10, remove means 0.',
        input: JSON.stringify(input),
        text: { format: { type: 'json_schema', name: building ? 'creation' : 'trampoline', strict: true,
          schema: building ? schema : { type: 'object', additionalProperties: false, required: ['bounce'],
            properties: { bounce: { type: 'integer', enum: [0, 1, 10] } } } } },
      }),
    });
    if (!response.ok) throw new Error('Unavailable');
    const result = z.object({
      status: z.literal('completed'),
      output: z.array(z.union([
        z.object({ type: z.literal('reasoning') }),
        z.object({ type: z.literal('message'), content: z.tuple([z.object({ type: z.literal('output_text'), text: z.string().max(building ? 8192 : 64) })]) }),
      ])),
    }).parse(await response.json());
    const messages = result.output.filter(item => item.type === 'message');
    if (messages.length !== 1) throw new Error('Missing edit');
    return JSON.parse(messages[0]!.content[0].text);
  };
}
