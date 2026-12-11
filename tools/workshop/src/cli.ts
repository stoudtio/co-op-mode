// Text-mode Workshop: type what the Co-designer says (speech comes after #32 picks an engine).
// Usage: WORKSHOP_ANTHROPIC_API_KEY=... npm start -- [--repo <path>] [--quiet]
//   /pause, /resume   Jason's control: while paused, nothing reaches the agent
//   /quit             stop
import { spawn, execFile } from 'node:child_process';
import { resolve, join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { buildOptions } from './agent.ts';
import { GAME_PATH, History, openSession } from './history.ts';
import { Workshop, agentSession } from './session.ts';

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const value = (name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);

const apiKey = process.env['WORKSHOP_ANTHROPIC_API_KEY'];
if (!apiKey) {
  console.error('Set WORKSHOP_ANTHROPIC_API_KEY to the Workshop’s own spend-capped key. It never falls back to another key.');
  process.exit(1);
}

const repo = resolve(value('--repo') ?? join(import.meta.dirname, '..', '..', '..'));
const date = new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD, local time
const dir = await openSession(repo, date);
const gameDir = join(dir, GAME_PATH);
console.log(`Workshop session: ${dir} (branch workshop/${date})`);

const vite = spawn('npm', ['run', 'dev'], { cwd: gameDir, stdio: 'ignore' });
const history = await History.open(dir);
const agent = agentSession(buildOptions({ gameDir, apiKey }));
const workshop = new Workshop(history, agent.turn);

const speak = (text: string) => {
  if (!flag('--quiet') && text) execFile('say', [text], () => undefined); // local macOS voice
};

const rl = createInterface({ input: process.stdin, output: process.stdout });
console.log('Game at http://localhost:5173. Type what the Co-designer says.');
for (;;) {
  const line = (await rl.question(workshop.paused ? '[paused] > ' : '> ')).trim();
  if (!line) continue;
  if (line === '/quit') break;
  if (line === '/pause' || line === '/resume') {
    workshop.paused = line === '/pause';
    console.log(workshop.paused ? 'Paused.' : 'Listening.');
    continue;
  }
  const out = await workshop.hear(line);
  if (out.kind === 'paused') continue;
  console.log(`${out.say}  [${out.kind}, ${(out.ms / 1000).toFixed(1)} s]`);
  speak(out.say);
}
rl.close();
agent.close();
vite.kill();
