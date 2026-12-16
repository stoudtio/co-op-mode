import { z } from 'zod';
import { normalise, parseCommand } from './commands.ts';
import { desired, instruction, provider, settings, type ProviderOptions } from './astra.ts';
import { creation, plan } from './scene.ts';
import { revisions } from './revisions.ts';

// A point belongs to the local game. Capture its revision at enqueue time,
// then discard coordinates and any extra fields before contacting the provider.
const coordinate = z.number().min(-12).max(12);
const surface = z.object({
  id: z.string().regex(/^(floor|platform|block|group-[1-8])$/),
  point: z.object({ x: coordinate, y: coordinate, z: coordinate }),
  version: z.string().optional(),
});

export async function createEngine(options: { repo: string; gameDir: string } & ProviderOptions) {
  const history = revisions(options.repo, options.gameDir);
  const propose = provider(options);
  const synthetic = options.synthetic === true;
  let paused = true;
  let closed = false;
  let generation = new AbortController();
  let queue = Promise.resolve();
  const answer = (kind: string, say: string) => ({ kind, say, scene: history.scene, pad: history.pad, bounce: history.bounce, revision: history.head });

  function cancel() {
    generation.abort();
    generation = new AbortController();
  }
  function pause() { paused = true; cancel(); }
  function resume() { if (!closed) paused = false; }
  function close() { closed = true; pause(); }

  function turn(text: string, target?: unknown) {
    const words = normalise(text);
    if (words === 'pause') pause();
    if (paused) return Promise.resolve(answer('paused', 'The Workshop is paused.'));
    if (words === 'cancel' || words === 'cancel that') {
      cancel();
      return Promise.resolve(answer('cancelled', 'Stopped.'));
    }
    const signal = generation.signal;
    const choice = /^redo (alternate|other|[1-9][0-9]*)$/i.exec(text.trim())?.[1];
    const cmd = choice ? 'redo' : parseCommand(text);
    const action = instruction(text);
    const intent = action ? undefined : creation(text);
    const parsed = target == null ? undefined : surface.safeParse(target);
    const version = parsed?.success ? parsed.data.version ?? history.head : undefined;

    const run = queue.then(async () => {
      signal.throwIfAborted();
      history.clean();
      if (cmd === 'undo') {
        if (!history.undo()) return answer('no-change', 'Nothing to undo yet.');
        return answer('undo', history.futures().length > 1 ? 'Undone! Say redo or redo other.' : 'Undone!');
      }
      if (cmd === 'redo') return history.redo(choice ? (Number(choice) || 2) - 1 : 0)
        ? answer('redo', 'Back again!') : answer('no-change', 'Nothing to bring back.');
      if (parsed && !parsed.success) return answer('no-change', 'Point at a floor, platform or block.');
      if (version !== undefined && version !== history.head) return answer('no-change', 'Point again. The game changed.');
      const current = history.bounce;
      const items = history.scene;
      if (!action) {
        const hit = parsed?.data?.id;
        const group = hit?.startsWith('group-') ? Number(hit.slice(6)) : undefined;
        if (group && !items.some(item => item.group === group)) return answer('no-change', 'Please point again.');
        const chosen = intent && intent.action !== 'create' && intent.group === undefined && group
          ? { ...intent, group } : intent;
        const edit = chosen && plan(chosen, items, parsed?.data?.point);
        if (!edit) return answer('no-change', 'Try building a trampoline or a spinning blue cube.');
        if (edit.removed) {
          await history.stage(current, edit.removed, signal);
          return answer('change', 'Group removed!');
        }
        if (!propose) return answer('error', 'A grown-up needs to set up the Workshop.');
        if (!history.reserve()) return answer('error', 'We reached the limit for this session.');
        const raw = await propose(edit.request, current, signal);
        signal.throwIfAborted();
        const next = edit.apply(raw);
        if (next === items) return answer('no-change', 'It is already set.');
        await history.stage(current, next, signal);
        return answer('change', 'Group ' + next.at(-1)!.group + ' ready!');
      }
      const expected = desired(action, current);
      if (current === expected) return answer('no-change', current ? 'It is already set.' : 'Build a trampoline first.');
      if (!propose) return answer('error', 'A grown-up needs to set up the Workshop.');
      if (!history.reserve()) return answer('error', 'We reached the limit for this session.');
      const edit = settings.parse(await propose(action, current, signal));
      signal.throwIfAborted();
      if (edit.bounce !== expected) return answer('no-change', 'Let’s try that again.');
      const placement = action === 'place' && !parsed?.data?.id.startsWith('group-')
        ? parsed?.data?.point : undefined;
      await history.stage(edit.bounce, items, signal, placement);
      return answer('change', expected === 10 ? 'Ten times the bounce!' : expected ? 'Trampoline ready!' : 'Trampoline removed!');
    }).catch(() => signal.aborted ? answer('cancelled', 'Stopped.') : answer('error', 'I couldn’t make that change.'));
    queue = run.then(() => undefined);
    return run;
  }
  return { turn, pause, resume, cancel, close, get synthetic() { return synthetic; },
    get reservations() { return history.reservations; }, get scene() { return history.scene; },
    get pad() { return history.pad; }, get bounce() { return history.bounce; }, get revision() { return history.head; } };
}
