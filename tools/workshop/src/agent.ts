// The Workshop's agent: Claude Agent SDK, locked to the game folder, no shell.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { createSdkMcpServer, tool, type HookCallback, type Options } from '@anthropic-ai/claude-agent-sdk';
import { FILE_TOOLS, checkToolCall } from './guard.ts';
import { pictures, type Plan } from './look.ts';
import { buildSandboxed, checkSandboxed } from './sandbox.ts';

export const MODEL = 'claude-opus-5-6';
export const FALLBACK_MODEL = 'claude-opus-5-5';

// What any model needs to know to build in this game. The comparison in bench/ gives
// the same text to every contender.
export const GAME_GUIDE = `You build Iron Foundry, a small 3D browser game (Three.js, TypeScript, Rapier). A parent types what a young game designer, called the Co-designer, asked for. Build it so it can be played right away.

How you work:
- Build what was asked, fully enough to play with and recognizable at a glance. Don't add features nobody asked for.
- Change as little existing code as you can. The game is played while you work, and speed matters: read the files you need together, then edit.
- If a request is unclear, make your best guess and say what you guessed.
- Finish with one or two short sentences saying what changed, in words a kid knows. No code, file names or jargon.

The game:
- src/game is the rules: state.ts, step.ts (one fixed 1/60 s step), level.ts, tuning.ts, types.ts. It never imports three or touches the DOM. A test enforces that.
- src/render draws the state: scene.ts wires it together, world.ts is the room, actors.ts is Axel and the robot, palette.ts holds colors. src/input is the keyboard and the on-screen controls. src/main.ts connects them.
- Everyone plays in the practice room, the \`training\` level, about 14 m square with the floor at y=0. Axel is 1.7 m tall and starts at (0, 0, 2). Forward is -Z. Unless told otherwise, put new things within view of the start and off Axel's starting spot.
- GameState is plain data and survives hot reloads. A running game may not have a field you add, so give it a default where it is read.
- Build everything from code: shapes, materials and particles. No asset files, downloads, new packages or network calls. Dispose of what you create when the view is disposed.
- It runs on an old MacBook. Reuse geometry and materials, and keep particles in the low hundreds.

Safety:
- Keep everything kind and family-friendly. If asked for something scary, gross or mean, build a fun version.
- Never put a real person's name or personal details in the game.
- No accounts, chat, links, ads or tracking.`;

export const SYSTEM_PROMPT = `${GAME_GUIDE}

A child is waiting to play, so aim to finish within 45 seconds. Read every file you need in one go. Decide on the simplest version that does what was asked, without weighing alternatives, and start editing. Don't write new tests. Only update ones your change makes wrong.

You can read and write only inside the game folder. Before you finish, call run_tests. If anything fails, fix it.`;

/** For a request where looks matter more than waiting. */
export const SHOWPIECE_PROMPT = `${GAME_GUIDE}

This one is a showpiece. The Co-designer wants it to look and feel amazing, and is happy to wait up to ten minutes. Aim for the quality of a polished commercial game:
- Think about what makes the real thing look good: light, shine, color, soft shadows, timing, squash and stretch, small secondary motion, and what happens just before and after the big moment.
- Use what the graphics chip does cheaply: shader materials, instancing, additive glow and environment reflections made in code. It must still run at 60 frames per second on an old MacBook.
- Make controls respond at once, and make the moment readable from the normal game camera.
- Use the look tool to play your build and see it. Look at the key moments, be a harsh critic, and fix what looks cheap, unclear or broken. Two or three rounds is usually right.

You can read and write only inside the game folder. Don't write new tests. Before you finish, call run_tests. If anything fails, fix it.`;

/** The only extra tool: check types and run the game's unit tests, sandboxed (see sandbox.ts). No arguments. */
export function testServer(gameDir: string, showpiece = false) {
  return createSdkMcpServer({
    name: 'workshop',
    tools: [
      tool('run_tests', "Check the game's types, run its unit tests and report the result.", {}, async () => {
        const { ok, output } = await checkSandboxed(gameDir);
        return { content: [{ type: 'text', text: `${ok ? 'PASS' : 'FAIL'}\n${output.slice(-4000)}` }], isError: !ok };
      }),
      ...(showpiece ? [tool('look', 'Build the game, play it in the practice room and get pictures back. Times are milliseconds from the start of play, up to 12000. Keys use KeyboardEvent.code names, such as KeyT or Space.', {
        stand: z.object({ x: z.number(), z: z.number(), facing: z.number().optional() }).optional(),
        keys: z.array(z.object({ code: z.string().regex(/^(Key[A-Z]|Digit[0-9]|Space|Arrow(Up|Down|Left|Right)|Shift(Left|Right)|Enter)$/), at: z.number().min(0).max(12000), hold: z.number().min(0).max(12000) })).max(12),
        shots: z.array(z.number().min(0).max(12000)).min(1).max(4),
      }, (plan) => see(gameDir, plan))] : []),
    ],
  });
}

/** Build the game, play it by the plan and answer with pictures. A minute at most, even if the change is cancelled. */
export async function see(gameDir: string, plan: Plan) {
  const text = (text: string) => ({ type: 'text' as const, text });
  const signal = AbortSignal.timeout(60_000);
  const dir = mkdtempSync(join(tmpdir(), 'spark-look-'));
  try {
    const built = await buildSandboxed(gameDir, dir, signal);
    if (!built.ok) return { content: [text('Build failed: ' + built.output.slice(-3000))], isError: true };
    const { shots, fps, errors } = await pictures(dir, gameDir, plan, signal);
    return { content: [text(`${fps} frames per second on a fast Mac. ${errors.length ? 'Errors: ' + errors.join(' | ').slice(0, 1500) : 'No errors.'}`),
      ...shots.map((data) => ({ type: 'image' as const, data, mimeType: 'image/jpeg' }))] };
  } catch (error) {
    return { content: [text('Could not play it: ' + (error as Error).message.slice(0, 1500))], isError: true };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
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
  effort?: Options['effort'];
  maxBudgetUsd?: number;
  showpiece?: boolean;
}

export function buildOptions(cfg: AgentConfig): Options {
  const allowed = [...FILE_TOOLS, 'mcp__workshop__run_tests', ...(cfg.showpiece ? ['mcp__workshop__look'] : [])];
  return {
    cwd: cfg.gameDir,
    model: cfg.model ?? MODEL,
    effort: cfg.effort ?? (cfg.showpiece ? 'high' : 'low'),
    fallbackModel: FALLBACK_MODEL,
    systemPrompt: cfg.showpiece ? SHOWPIECE_PROMPT : SYSTEM_PROMPT,
    tools: [...FILE_TOOLS],
    allowedTools: allowed,
    disallowedTools: ['Bash', 'WebFetch', 'WebSearch', 'Agent', 'Task', 'NotebookEdit'],
    permissionMode: 'dontAsk',
    settingSources: [],
    persistSession: false,
    maxBudgetUsd: cfg.maxBudgetUsd ?? 5,
    mcpServers: { workshop: testServer(cfg.gameDir, cfg.showpiece) },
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
