import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import type { Room } from './agent.ts';
import type { Builder, Work } from './builders.ts';
import { pack, type Bundle } from './bundle.ts';
import { normalise, parseCommand } from './commands.ts';
import { clone, transfer } from './files.ts';
import { opens } from './look.ts';
import type { Meter } from './meter.ts';
import { revisions } from './revisions.ts';
import { buildSandboxed, checkSandboxed } from './sandbox.ts';
import { creation, plan, rehearsal } from './scene.ts';
import { desired, instruction } from './trampoline.ts';

// A point belongs to the version of the game it was picked in, so it is checked when its turn comes.
const coordinate = z.number().min(-12).max(12);
const surface = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/i),
  point: z.object({ x: coordinate, y: coordinate, z: coordinate }),
  version: z.string().optional(),
});
const LIMIT_MS = 4 * 60_000;

/** A failure with something useful to say. Anything else gets a general answer. */
class Trouble extends Error {}

export interface EngineOptions {
  repo: string;
  gameDir: string;
  /** Where the player is. Each change is opened there before anyone gets it. */
  room?: Room;
  /** Practice: only the word list, no AI. */
  synthetic?: boolean;
  /** Live: who writes the code, and the spending meter for anyone billed per change. */
  builder?: Builder;
  meter?: Meter;
  /** Why a change was refused, for the operator's own log. Holds code and test output, never the request. */
  log?: (detail: string) => void;
}

export async function createEngine(options: EngineOptions) {
  const history = revisions(options.repo, options.gameDir);
  const synthetic = options.synthetic === true;
  const { builder, meter } = synthetic ? {} : options;
  if (builder?.maxUsd && !meter) throw new Error('A spending meter is required');
  let paused = true;
  let closed = false;
  // Asked for by the operator, for one change.
  let showpiece = false;
  let generation = new AbortController();
  let queue = Promise.resolve();
  // What was asked, by revision, so "make it bigger" makes sense. Kept in memory only.
  const asked = new Map<string, string>();
  const bundles = new Map<string, Bundle>();
  let shown: Bundle | undefined;
  const answer = (kind: string, say: string) => ({ kind, say, scene: history.scene, pad: history.pad, bounce: history.bounce, revision: history.head });

  async function bundle(gameDir: string, signal?: AbortSignal, check = false) {
    const dir = mkdtempSync(join(tmpdir(), 'spark-build-'));
    try {
      const built = await buildSandboxed(gameDir, dir, signal);
      if (!built.ok) throw new Error('Build failed: ' + built.output);
      if (check) await opens(dir, options.gameDir, signal, options.room);
      return pack(dir);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  /** Make the finished build match the current revision, after any change, undo or redo. */
  async function show() {
    if (!builder) return;
    const known = bundles.get(history.head) ?? await bundle(options.gameDir);
    bundles.set(history.head, known);
    shown = known;
  }
  if (builder) {
    // Also proves on opening that this Mac can build and check the game.
    bundles.set(history.head, await bundle(options.gameDir, undefined, true));
    await show();
  }

  function cancel() {
    generation.abort();
    generation = new AbortController();
  }
  function pause() { paused = true; cancel(); }
  function resume() { if (!closed) paused = false; }
  function close() { closed = true; pause(); }

  type Spot = z.infer<typeof surface>;
  function brief(text: string, spot?: Spot) {
    const recent = history.trail.map(sha => asked.get(sha)).filter(Boolean).slice(-6);
    return [
      ...(recent.length ? ['Already built today, oldest first:', ...recent.map(line => '- ' + line), ''] : []),
      ...(history.bounce ? [`The game has a trampoline at x=${history.pad.x}, z=${history.pad.z}. Its settings are in src/game/workshop.json.`, ''] : []),
      'The request: ' + text,
      ...(spot ? [`They are pointing at the ${spot.id}, at ${(['x', 'y', 'z'] as const).map(axis => `${axis}=${spot.point[axis].toFixed(2)}`).join(', ')}. "Here", "this" and "that" mean that spot.`] : []),
    ].join('\n');
  }

  async function write(usual: Builder, text: string, signal: AbortSignal, spot?: Spot) {
    const by = (showpiece && usual.showpiece) || usual;
    const receipt = by.maxUsd ? meter!.reserve(by.maxUsd) : undefined;
    if (by.maxUsd && !receipt) return answer('no-change', by === usual ? 'We reached today’s spending limit. Undo and redo still work.'
      : `A showpiece needs $${by.maxUsd} left for today. Raise the limit or switch it off.`);
    showpiece = false;
    const timeout = AbortSignal.timeout(by.limitMs ?? LIMIT_MS);
    let work: Work | undefined;
    let built: Bundle | undefined;
    const changed = await history.stage(signal, async (copy, dir) => {
      const desk = join(dir, 'desk');
      await clone(copy, desk, signal);
      try {
        work = await by.build(desk, brief(text, spot), AbortSignal.any([signal, timeout]), by.maxUsd, options.room);
      } catch (error) {
        work = (error as { work?: Work }).work;
        if (!signal.aborted) options.log?.(by.name + ': ' + (error as Error).message);
        throw timeout.aborted ? new Trouble('That took too long. Try a smaller piece of it.') : error;
      } finally {
        if (work) receipt?.settle(work.usd);
      }
      return transfer(desk, copy).changed;
    }, async copy => {
      try {
        const [checked, bundled] = await Promise.all([checkSandboxed(copy, signal), bundle(copy, signal, true)]);
        if (!checked.ok) throw new Error('Checks failed: ' + checked.output);
        built = bundled;
      } catch (error) {
        if (!signal.aborted) options.log?.((error as Error).message);
        throw new Trouble('That one didn’t pass its checks, so I kept the game as it was.');
      }
    });
    const say = work!.say.replace(/[*_`#]/g, '').replace(/\s+/g, ' ').trim().slice(0, 300);
    if (!changed) return answer('no-change', say || 'Nothing needed to change.');
    asked.set(history.head, text);
    bundles.set(history.head, built!);
    await show();
    return answer('change', say || 'Ready!');
  }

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
        await show();
        return answer('undo', history.futures().length > 1 ? 'Undone! Say redo or redo other.' : 'Undone!');
      }
      if (cmd === 'redo') {
        if (!history.redo(choice ? (Number(choice) || 2) - 1 : 0)) return answer('no-change', 'Nothing to bring back.');
        await show();
        return answer('redo', 'Back again!');
      }
      if (parsed && !parsed.success) return answer('no-change', 'Please point again.');
      if (version !== undefined && version !== history.head) return answer('no-change', 'Point again. The game changed.');
      if (!synthetic && !builder) return answer('error', 'A grown-up needs to set up the Workshop.');
      const current = history.bounce;
      const items = history.scene;
      const expected = action ? desired(action, current) : current;
      if (builder && expected === current) return write(builder, text, signal, parsed?.data);
      if (!action) {
        const hit = parsed?.data?.id;
        const group = hit?.startsWith('group-') ? Number(hit.slice(6)) : undefined;
        if (group && !items.some(item => item.group === group)) return answer('no-change', 'Please point again.');
        const chosen = intent && intent.action !== 'create' && intent.group === undefined && group
          ? { ...intent, group } : intent;
        const edit = chosen && plan(chosen, items, parsed?.data?.point);
        if (!edit) return answer('no-change', 'Try building a trampoline or a spinning blue cube.');
        if (edit.removed) {
          await history.set(current, edit.removed, signal);
          return answer('change', 'Group removed!');
        }
        const next = edit.apply(rehearsal(edit.request));
        if (next === items) return answer('no-change', 'It is already set.');
        await history.set(current, next, signal);
        return answer('change', 'Group ' + next.at(-1)!.group + ' ready!');
      }
      if (current === expected) return answer('no-change', current ? 'It is already set.' : 'Build a trampoline first.');
      const placement = action === 'place' && !parsed?.data?.id.startsWith('group-')
        ? parsed?.data?.point : undefined;
      await history.set(expected, items, signal, placement);
      asked.set(history.head, text);
      await show();
      return answer('change', expected === 10 ? 'Ten times the bounce!' : expected ? 'Trampoline ready!' : 'Trampoline removed!');
    }).catch(error => signal.aborted ? answer('cancelled', 'Stopped.')
      : answer('error', error instanceof Trouble ? error.message : 'I couldn’t make that change.'));
    queue = run.then(() => undefined);
    return run;
  }
  return { turn, pause, resume, cancel, close, get synthetic() { return synthetic; },
    /** The finished game for the console to load. Practice uses the copy inside the console app. */
    get bundle() { return shown; },
    get spending() {
      return builder && { builder: builder.name, spentUsd: builder.maxUsd ? meter!.spentUsd : 0, limitUsd: builder.maxUsd ? meter!.limitUsd : 0,
        ...(builder.showpiece ? { showpiece } : {}) };
    },
    /** Build the next change as a showpiece. Goes back to off once that change starts. */
    set showpiece(on: boolean) { showpiece = on && Boolean(builder?.showpiece); },
    get scene() { return history.scene; },
    get pad() { return history.pad; }, get bounce() { return history.bounce; }, get revision() { return history.head; } };
}
