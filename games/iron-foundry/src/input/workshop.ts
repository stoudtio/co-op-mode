import { validScene } from '../game/solids';
import type { GameState } from '../game/types';
import type { Aim, View } from '../render/scene';

export function workshop(ui: HTMLElement, state: GameState, view: View, signal: AbortSignal) {
  const helper = document.createElement('article');
  helper.setAttribute('role', 'status');
  helper.innerHTML = '<i></i><span></span>';
  const footer = document.createElement('footer');
  footer.innerHTML = `<nav>
 <button id="target" title="Select a surface or clear the target">World</button>
 <button class="primary" id="talk" aria-pressed="false">Hold V to talk</button>
 <button id="type">Type</button>
 <button id="undo">Undo</button><button id="redo">Redo</button>
 <button id="cancel">Cancel</button></nav>
 <form hidden><input aria-label="Command" placeholder="What would you like to make?" autocomplete="off" required><button class="primary">Send</button></form>`;
  ui.append(helper, footer);
  const button = (id: string) => footer.querySelector<HTMLButtonElement>('#' + id)!;
  const talk = button('talk'),
    form = footer.querySelector('form')!,
    input = form.querySelector('input')!;
  let target: Aim | null = null,
    locked = false,
    held: string | null = null,
    micTarget: Aim | null = null,
    pending: Aim | null = null;
  function status(text: string, busy = false) {
    helper.classList.toggle('busy', busy);
    helper.querySelector('span')!.textContent = text;
  }
  status('Point at a surface or talk about the world.');
  function select(hit: Aim | null) {
    target = hit;
    locked = !!hit;
    button('target').textContent = hit ? '× ' + hit.id : 'World';
    if (!hit) view.clear();
  }
  const canvas = ui.parentElement!.querySelector('canvas')!;
  canvas.addEventListener(
    'pointermove',
    (e) => {
      if (!locked && !held) {
        target = view.point(e.clientX, e.clientY);
        button('target').textContent = target?.id ?? 'World';
      }
    },
    { signal },
  );
  canvas.addEventListener(
    'pointerdown',
    (e) => {
      if (!held) select(view.point(e.clientX, e.clientY));
    },
    { signal },
  );
  canvas.addEventListener(
    'pointerleave',
    () => {
      if (!locked && !held) select(null);
    },
    { signal },
  );
  button('target').onclick = () => select(null);
  function request(text: string, aim: Aim | null) {
    pending = aim;
    status(text === 'cancel' ? 'Cancelling…' : 'Building…', true);
    window.dispatchEvent(new CustomEvent('spark-request', { detail: { text, target: aim } }));
  }
  for (const action of ['undo', 'redo', 'cancel']) button(action).onclick = () => request(action, null);
  button('type').onclick = () => {
    form.hidden = !form.hidden;
    if (!form.hidden) input.focus();
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    form.hidden = true;
    input.blur();
    request(text, target);
  };
  function mic(source: string, down: boolean) {
    if (down ? held !== null : held !== source) return;
    if (down) pending = micTarget = target;
    held = down ? source : null;
    talk.textContent = down ? 'Listening…' : 'Hold V to talk';
    talk.setAttribute('aria-pressed', String(down));
    status(down ? 'Listening…' : 'Working…', true);
    window.dispatchEvent(new CustomEvent('spark-mic', { detail: { held: down, target: micTarget } }));
  }
  talk.onpointerdown = (e) => {
    talk.setPointerCapture(e.pointerId);
    mic(String(e.pointerId), true);
  };
  talk.onpointerup =
    talk.onpointercancel =
    talk.onlostpointercapture =
      (e) => mic(String(e.pointerId), false);
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.code === 'Escape') {
        select(null);
        form.hidden = true;
        input.blur();
      }
      if (e.repeat || e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === 'KeyV') mic('key', true);
    },
    { signal },
  );
  window.addEventListener(
    'keyup',
    (e) => {
      if (e.code === 'KeyV') mic('key', false);
    },
    { signal },
  );
  const release = () => {
    if (held) mic(held, false);
  };
  window.addEventListener('blur', release, { signal });
  window.addEventListener('pagehide', release, { signal });
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) release();
    },
    { signal },
  );
  signal.addEventListener('abort', release);
  window.addEventListener(
    'spark-reply',
    (e) => {
      const { kind, say } = (e as CustomEvent).detail;
      if (['error', 'cancelled', 'no-change', 'paused'].includes(kind)) {
        pending = null;
        select(null);
      }
      status(say || kind, ['listening', 'building', 'cancelling'].includes(kind));
    },
    { signal },
  );
  window.addEventListener('spark-transcript', (e) => status((e as CustomEvent).detail.text, true), {
    signal,
  });
  window.addEventListener(
    'spark-change',
    (e) => {
      const { bounce = state.bounce, scene, pad } = (e as CustomEvent).detail ?? {};
      if (![0, 1, 10].includes(bounce)) return;
      if (pad !== undefined && (!pad || ![pad.x, pad.y, pad.z].every(n => Number.isFinite(n) && Math.abs(n) <= 12))) return;
      if (scene !== undefined) {
        if (!validScene(scene)) return;
        state.scene = structuredClone(scene);
      }
      if (pad) state.pad = { x: pad.x, y: pad.y, z: pad.z };
      else if (!state.bounce && bounce && pending && !pending.id.startsWith('group-'))
        state.pad = { ...pending.point };
      state.bounce = bounce;
      pending = null;
      select(null);
    },
    { signal },
  );
  window.dispatchEvent(new CustomEvent('spark-ready'));
}
