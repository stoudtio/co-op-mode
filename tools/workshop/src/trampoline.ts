// The trampoline is a setting, so placing, boosting and removing it is instant and free.
import { z } from 'zod';

export const settings = z.strictObject({ bounce: z.union([z.literal(0), z.literal(1), z.literal(10)]) });
export type Bounce = z.infer<typeof settings>['bounce'];
type Action = 'place' | 'boost' | 'restore' | 'remove';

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
