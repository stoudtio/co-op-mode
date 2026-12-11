// Code the agent writes runs when tests run and when Vite serves it, so both run inside a
// macOS sandbox (sandbox-exec): no reading under /Users except the game, no writing except
// Vite's caches and temp folders, no network for tests, and only localhost for the dev server.
// The environment is scrubbed too, so no keys are inherited.
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

const q = (p: string) => `"${p.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

export function profile(gameDir: string, opts: { serve?: boolean } = {}): string {
  const g = gameDir;
  return [
    '(version 1)',
    '(allow default)',
    '(deny network*)',
    '(allow network* (remote unix-socket))',
    ...(opts.serve
      ? ['(allow network-bind (local ip "localhost:*"))', '(allow network-inbound (local ip "localhost:*"))']
      : []),
    '(deny file-read-data (subpath "/Users") (subpath "/Volumes"))',
    `(allow file-read-data (subpath ${q(g)}))`,
    '(deny file-write*)',
    `(allow file-write* (subpath ${q(join(g, 'node_modules/.vite'))}) (subpath ${q(join(g, 'node_modules/.vite-temp'))}) (subpath ${q(join(g, 'node_modules/.vitest'))}) (subpath "/private/var/folders") (subpath "/private/tmp") (subpath "/dev"))`,
  ].join('\n');
}

/** A minimal environment: no API keys, no tokens, a throwaway HOME. */
export function cleanEnv(): NodeJS.ProcessEnv {
  return { PATH: '/usr/bin:/bin', HOME: mkdtempSync(join(tmpdir(), 'workshop-home-')), NODE_ENV: 'test' };
}

function sandboxArgs(gameDir: string, script: string[], serve: boolean): string[] {
  return ['-p', profile(gameDir, { serve }), process.execPath, ...script];
}

/** Run the game's unit tests in the sandbox. */
export async function runTestsSandboxed(gameDir: string): Promise<{ ok: boolean; output: string }> {
  const vitest = join(gameDir, 'node_modules/vitest/vitest.mjs');
  try {
    const { stdout, stderr } = await run(
      'sandbox-exec',
      sandboxArgs(gameDir, [vitest, 'run', '--root', gameDir, '--color=false'], false),
      { cwd: gameDir, env: cleanEnv(), timeout: 120_000 },
    );
    return { ok: true, output: `${stdout}\n${stderr}` };
  } catch (e) {
    const err = e as { stdout?: string; stderr?: string; message: string };
    return { ok: false, output: `${err.stdout ?? ''}\n${err.stderr ?? err.message}` };
  }
}

/** Start the Vite dev server in the sandbox, reachable only on localhost. */
export function serveSandboxed(gameDir: string, port = 5173): ChildProcess {
  const vite = join(gameDir, 'node_modules/vite/bin/vite.js');
  return spawn('sandbox-exec', sandboxArgs(gameDir, [vite, gameDir, '--port', String(port), '--strictPort'], true), {
    cwd: gameDir,
    env: cleanEnv(),
    stdio: 'ignore',
  });
}

/** Run a short node script under the test sandbox (used by the sandbox's own tests). */
export function nodeSandboxed(gameDir: string, code: string) {
  return run('sandbox-exec', sandboxArgs(gameDir, ['-e', code], false), { cwd: gameDir, env: cleanEnv() });
}
