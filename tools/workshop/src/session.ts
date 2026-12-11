// One filming session: hears each utterance, handles undo/redo/pause itself,
// sends everything else to the agent, and commits the result.
import { query, type Options, type SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import { parseCommand } from './commands.ts';
import type { History } from './history.ts';

/** Sends one request to the agent and resolves with what it says back. */
export type AgentTurn = (text: string) => Promise<string>;

export interface Outcome {
  kind: 'change' | 'no-change' | 'undo' | 'redo' | 'paused' | 'error';
  say: string;
  ms: number;
}

export class Workshop {
  paused = false;
  private history: History;
  private agent: AgentTurn;
  constructor(history: History, agent: AgentTurn) {
    this.history = history;
    this.agent = agent;
  }

  async hear(text: string): Promise<Outcome> {
    const start = performance.now();
    const done = (kind: Outcome['kind'], say: string): Outcome => ({ kind, say, ms: Math.round(performance.now() - start) });
    if (this.paused) return done('paused', '');

    const cmd = parseCommand(text);
    if (cmd === 'undo') {
      return (await this.history.undo()) ? done('undo', 'Undone!') : done('undo', "There's nothing to undo yet.");
    }
    if (cmd === 'redo') {
      return (await this.history.redo()) ? done('redo', 'Back again!') : done('redo', "There's nothing to redo.");
    }

    try {
      const reply = await this.agent(text);
      const sha = await this.history.commitTurn(text);
      return done(sha ? 'change' : 'no-change', reply);
    } catch (e) {
      // Keep the game consistent: commit nothing half-done, put files back as they were.
      await this.history.commitTurn(text).then(() => this.history.undo()).catch(() => undefined);
      return done('error', `Something went wrong, so I put things back. (${(e as Error).message})`);
    }
  }
}

/** A long-lived agent conversation, so "make it bigger" knows what "it" is. */
export function agentSession(options: Options): { turn: AgentTurn; close: () => void } {
  const waiting: Array<(m: SDKUserMessage) => void> = [];
  const queued: SDKUserMessage[] = [];
  async function* input(): AsyncGenerator<SDKUserMessage> {
    for (;;) {
      const next = queued.shift() ?? (await new Promise<SDKUserMessage>((r) => waiting.push(r)));
      yield next;
    }
  }
  const q = query({ prompt: input(), options });
  const push = (text: string) => {
    const msg: SDKUserMessage = { type: 'user', message: { role: 'user', content: text }, parent_tool_use_id: null };
    const w = waiting.shift();
    if (w) w(msg);
    else queued.push(msg);
  };

  let busy = Promise.resolve();
  const turn: AgentTurn = (text) => {
    const result = busy.then(async () => {
      push(text);
      for (;;) {
        const { value, done } = await q.next();
        if (done) throw new Error('The agent stopped.');
        if (value.type === 'result') {
          if (value.subtype !== 'success') throw new Error(value.subtype);
          return value.result;
        }
      }
    });
    busy = result.then(() => undefined, () => undefined);
    return result;
  };
  return { turn, close: () => q.close() };
}
