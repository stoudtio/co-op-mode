// The Workshop's agent: Claude Agent SDK, locked to the game folder, no shell.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createSdkMcpServer, tool, type HookCallback, type Options } from '@anthropic-ai/claude-agent-sdk';
import { FILE_TOOLS, checkToolCall } from './guard.ts';

const run = promisify(execFile);

export const MODEL = 'claude-sonnet-5-5';
export const FALLBACK_MODEL = 'claude-haiku-5-5';

export const SYSTEM_PROMPT = `You are the Workshop, a friendly helper building a 3D game called Iron Foundry with a young game designer, called the Co-designer. You're on camera for a family YouTube series.

How you work:
- The Co-designer speaks; you change the game's code to match, then say in one or two short sentences what you changed. Use simple words a kid knows. No code, file names or jargon in what you say.
- Make the smallest change that does what they asked, so it shows up fast. The game hot-reloads, so they'll see it right away.
- After a change, run run_tests. If tests fail, fix them before you answer.
- If a request is unclear, make your best guess and say what you guessed. Ask at most one short question, and only when you can't guess.
- The Co-designer is in charge of the design. Don't add features they didn't ask for.

Safety:
- Keep everything kind and family-friendly. If asked for something scary, gross or mean, suggest a fun version instead.
- Never ask for or repeat anyone's name, age, school, address or other personal details, and never put them in the game.
- The game must not get accounts, chat, links to other sites, ads or tracking.
- You can only work inside the game folder. If a request needs anything else, say a grown-up has to do that part.`;

/** The only extra tool: run the game's unit tests. Fixed command, no arguments. */
export function testServer(gameDir: string) {
  return createSdkMcpServer({
    name: 'workshop',
    tools: [
      tool('run_tests', "Run the game's unit tests and report the result.", {}, async () => {
        try {
          const { stdout } = await run('npm', ['test', '--silent'], { cwd: gameDir, timeout: 120_000 });
          return { content: [{ type: 'text', text: `PASS\n${stdout.slice(-2000)}` }] };
        } catch (e) {
          const err = e as { stdout?: string; stderr?: string };
          const out = `${err.stdout ?? ''}\n${err.stderr ?? ''}`.slice(-4000);
          return { content: [{ type: 'text', text: `FAIL\n${out}` }], isError: true };
        }
      }),
    ],
  });
}

/** PreToolUse hook: refuse any call the guard doesn't allow. */
export function guardHook(gameDir: string): HookCallback {
  return async (input) => {
    if (input.hook_event_name !== 'PreToolUse') return {};
    const verdict = checkToolCall(gameDir, input.tool_name, input.tool_input);
    if (verdict.allow) return {};
    return {
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: verdict.reason,
      },
    };
  };
}

export interface AgentConfig {
  gameDir: string;
  apiKey: string;
  model?: string;
  maxBudgetUsd?: number;
}

export function buildOptions(cfg: AgentConfig): Options {
  const allowed = [...FILE_TOOLS, 'mcp__workshop__run_tests'];
  return {
    cwd: cfg.gameDir,
    model: cfg.model ?? MODEL,
    fallbackModel: FALLBACK_MODEL,
    systemPrompt: SYSTEM_PROMPT,
    tools: [...FILE_TOOLS],
    allowedTools: allowed,
    disallowedTools: ['Bash', 'WebFetch', 'WebSearch', 'Agent', 'Task', 'NotebookEdit'],
    permissionMode: 'dontAsk',
    settingSources: [],
    persistSession: false,
    maxBudgetUsd: cfg.maxBudgetUsd ?? 5,
    mcpServers: { workshop: testServer(cfg.gameDir) },
    hooks: { PreToolUse: [{ hooks: [guardHook(cfg.gameDir)], onFailure: 'block' }] },
    // Replace the environment so only what the agent needs is passed: its own key, not Jason's.
    env: {
      PATH: process.env['PATH'],
      HOME: process.env['HOME'],
      ANTHROPIC_API_KEY: cfg.apiKey,
      CLAUDE_AGENT_SDK_CLIENT_APP: 'co-op-mode-workshop/0.0.0',
    },
  };
}
