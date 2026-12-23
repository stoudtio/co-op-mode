// Who writes the game code, and what it cost. Both get the same guide. The host picks one
// when it starts, and neither ever takes over from the other.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { query, type Options } from '@anthropic-ai/claude-agent-sdk';
import { buildOptions, guide, type Room } from './agent.ts';

export interface Work {
  say: string;
  /** Billed to the credit for Opus. For Astra, what the same tokens would cost on the API. */
  usd: number;
  tokens: { input: number; cached: number; output: number };
  models: string[];
}
export interface Builder {
  name: string;
  /** The most one change may cost. Zero means it is not billed per change. */
  maxUsd: number;
  /** How long one change may take. Four minutes unless set. */
  limitMs?: number;
  /** A slower, dearer way to build one change, when the operator asks for it. */
  showpiece?: Builder;
  build: (gameDir: string, text: string, signal: AbortSignal, maxUsd: number, room?: Room) => Promise<Work>;
}

/** The Workshop's own agent, on its own key. */
export const opus = (apiKey: string, effort?: Options['effort']): Builder => ({ ...claude(apiKey, false, effort), showpiece: claude(apiKey, true) });

const claude = (apiKey: string, showpiece: boolean, effort?: Options['effort']): Builder => ({
  name: 'Opus 5.6',
  maxUsd: showpiece ? 4 : 1,
  ...(showpiece ? { limitMs: 15 * 60_000 } : {}),
  async build(gameDir, text, signal, maxUsd, room) {
    signal.throwIfAborted();
    const config = mkdtempSync(join(tmpdir(), 'workshop-claude-'));
    const abortController = new AbortController();
    const abort = () => abortController.abort();
    signal.addEventListener('abort', abort, { once: true });
    try {
      const options = buildOptions({ gameDir, apiKey, effort, showpiece, room, maxBudgetUsd: maxUsd });
      // An empty config folder, so a bad key fails instead of using someone's sign-in.
      options.env = { ...options.env, CLAUDE_CONFIG_DIR: config };
      for await (const m of query({ prompt: text, options: { ...options, abortController } })) {
        if (m.type !== 'result') continue;
        const used = Object.values(m.modelUsage);
        const sum = (pick: (u: (typeof used)[number]) => number) => used.reduce((n, u) => n + pick(u), 0);
        const work: Work = {
          say: m.subtype === 'success' ? m.result : '',
          usd: m.total_cost_usd,
          tokens: { input: sum((u) => u.inputTokens + u.cacheCreationInputTokens), cached: sum((u) => u.cacheReadInputTokens), output: sum((u) => u.outputTokens) },
          models: Object.keys(m.modelUsage),
        };
        if (m.subtype !== 'success' || m.is_error) throw Object.assign(new Error(m.subtype === 'success' ? m.result.slice(0, 200) : m.subtype), { work });
        return work;
      }
      throw new Error('No result');
    } finally {
      signal.removeEventListener('abort', abort);
      rmSync(config, { recursive: true, force: true });
    }
  },
});

const ASTRA = 'gpt-6.3-astra';
/** A Codex permission profile: system files, Node and Codex's own program to read, the game copy to write, nothing else. */
export function codex(path = process.env['PATH'] ?? ''): { program: string; limits: string[] } {
  const link = path.split(':').map((dir) => join(dir, 'codex')).find((file) => existsSync(file));
  if (!link) throw new Error('Codex is not installed');
  // Started by its real path, because Codex starts itself again inside the sandbox.
  const program = realpathSync(link);
  // Homebrew's programs, without the settings and data other services keep there. Node needs one file from them.
  const access = [[program, 'read'], ...['/opt/homebrew', '/usr/local'].flatMap((p) =>
    [[p, 'read'], [p + '/etc', 'deny'], [p + '/var', 'deny'], [p + '/etc/openssl@3/openssl.cnf', 'read']])];
  const rules = access.map(([p, rule]) => `${JSON.stringify(p)}="${rule}"`).join(',');
  return { program, limits: ['-c', 'default_permissions="game"', '-c', `permissions.game.filesystem={":minimal"="read",${rules},":workspace_roots"={"."="write"}}`] };
}
/** Astra through Codex on Jason's own ChatGPT sign-in: his development work, no API key. Its shell gets
 * no network, and can read or write nothing of Jason's except the game copy. */
export const astra: Builder = {
  name: 'Astra 6.3',
  maxUsd: 0,
  build: (gameDir, text, signal, _maxUsd, room) => new Promise((resolve, reject) => {
    const prompt = `${guide(room)}

Work alone and quickly: skip any personal notes about delegating, reviewing or rating. Work only inside this folder, and write only to src, specs, public, index.html and ASSETS.md. Before you finish, run \`npm run typecheck\` and \`npm test\`. If anything fails, fix it.

The request: ${text}`;
    const { program, limits } = codex();
    const child = spawn(program, ['exec', '--json', '--ephemeral', '--ignore-user-config', '--ignore-rules', '--no-subagents', '--skip-git-repo-check',
      '-m', ASTRA, '-c', 'model_reasoning_effort="medium"', ...limits, '-C', gameDir, '-'],
    { stdio: ['pipe', 'pipe', 'pipe'], signal, env: { PATH: process.env['PATH'], HOME: process.env['HOME'], TMPDIR: process.env['TMPDIR'] } });
    const work: Work = { say: '', usd: 0, tokens: { input: 0, cached: 0, output: 0 }, models: [ASTRA] };
    let problem = '';
    child.stderr.on('data', (d) => (problem = (problem + d).slice(-400)));
    createInterface({ input: child.stdout }).on('line', (line) => {
      let e;
      try { e = JSON.parse(line); } catch { return; }
      if (e.type === 'item.completed' && e.item?.type === 'agent_message') work.say = e.item.text;
      if (e.type === 'error' || e.type === 'turn.failed') problem = e.message ?? e.error?.message ?? problem;
      if (e.type !== 'turn.completed') return;
      const cached = e.usage.cached_input_tokens ?? 0;
      work.tokens.cached += cached;
      work.tokens.input += e.usage.input_tokens - cached;
      work.tokens.output += e.usage.output_tokens;
    });
    child.on('error', reject);
    child.on('close', (code) => {
      const { input, cached, output } = work.tokens;
      work.usd = (input * 8 + cached * 0.4 + output * 40) / 1e6;
      if (code === 0) resolve(work);
      else reject(Object.assign(new Error(problem || `codex exited ${code}`), { work }));
    });
    child.stdin.end(prompt);
  }),
};
