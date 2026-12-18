import type { GameState } from '../game/types';
import './hud.css';

export function hud(container: HTMLElement, state: GameState, practice: boolean) {
  const ui = document.createElement('section');
  ui.className = practice ? 'practice' : '';
  ui.innerHTML = `
 <header><i></i><b>${practice ? 'Practice room' : 'Iron Foundry'}</b></header>
 <aside><kbd>W A S D</kbd> Move <kbd>Space</kbd> Jump</aside>`;
  container.append(ui);
  function update() {
    if (!state.discovered || state.companion || ui.querySelector('form.name')) return;
    const form = document.createElement('form');
    form.className = 'name';
    form.innerHTML =
      '<label for="name">I’m still a work in progress.<strong>What’s my name?</strong></label><div><input id="name" autocomplete="off" maxlength="22" required placeholder="Robot name"><button>Meet</button></div>';
    form.onsubmit = (e) => {
      e.preventDefault();
      const name = form.querySelector('input')!.value.trim();
      if (!name) return;
      state.companion = name;
      form.remove();
      greet();
    };
    ui.append(form);
  }
  function greet() {
    const badge = document.createElement('span');
    badge.className = 'badge';
    badge.textContent = state.companion;
    ui.append(badge);
  }
  if (state.companion) greet();
  return { ui, update };
}
