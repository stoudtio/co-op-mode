// Code the agent writes runs when tests run and when Vite serves it, so both run inside a
// macOS sandbox (sandbox-exec). Inside it, code can:
//   - run only node and binaries in the game's node_modules (no shell, osascript, open or ps);
//   - send no Apple Events, open no apps and reach no system services except file watching;
//   - see no other process's details, which is where keys live;
//   - read nothing under /Users or /Volumes except the game and its own scratch folder;
//   - write only to Vite's caches and its own scratch folder (HOME and TMPDIR point there),
//     and never run or load anything from those writable places;
//   - use no network, except that the dev server can listen on localhost.
// The environment is replaced, so no keys are inherited.
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { cpSync, readFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

const q = (p: string) => `"${p.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
const NODE = realpathSync(process.execPath);
const NODE_PREFIX = dirname(dirname(NODE));

/** A per-run scratch folder: the sandbox's only writable place besides Vite's caches. */
export interface Jail {
  dir: string;
  env: NodeJS.ProcessEnv;
  dispose: () => void;
}

export function makeJail(): Jail {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'workshop-jail-')));
  mkdirSync(join(dir, 'home'));
  mkdirSync(join(dir, 'tmp'));
  return {
    dir,
    env: { PATH: '/usr/bin:/bin', HOME: join(dir, 'home'), TMPDIR: join(dir, 'tmp'), NODE_ENV: 'test' },
    dispose: () => rmSync(dir, { recursive: true, force: true }),
  };
}

export function profile(gameDir: string, jailDir: string, opts: { serve?: boolean } = {}): string {
  const g = gameDir;
  const mods = join(g, 'node_modules');
  const writable = ['.vite', '.vite-temp', '.vitest'].map((d) => `(subpath ${q(join(mods, d))}) `).join('') + `(subpath ${q(jailDir)}) `;
  return [
    '(version 1)',
    '(allow default)',
    // Programs
    '(deny process-exec*)',
    `(allow process-exec* (literal ${q(NODE)}) (subpath ${q(mods)}))`,
    '(deny file-map-executable)',
    `(allow file-map-executable (subpath "/System") (subpath "/usr/lib") (subpath "/Library/Apple") (subpath "/opt/homebrew") (subpath ${q(NODE_PREFIX)}) (subpath ${q(mods)}))`,
    // Other apps, services and processes
    '(deny appleevent-send)',
    '(deny lsopen)',
    '(deny mach-lookup)',
    ...(opts.serve ? ['(allow mach-lookup (global-name "com.apple.FSEvents"))'] : []),
    '(deny process-info*)',
    '(allow process-info* (target self))',
    '(deny signal)',
    '(allow signal (target same-sandbox))',
    '(deny sysctl-read (sysctl-name-prefix "kern.procargs"))',
    // Network
    '(deny network*)',
    ...(opts.serve
      ? ['(allow network-bind (local ip "localhost:*"))', '(allow network-inbound (local ip "localhost:*"))']
      : []),
    // Files
    '(deny file-read-data (subpath "/Users") (subpath "/Volumes"))',
    `(allow file-read-data (subpath ${q(g)}) (subpath ${q(jailDir)}) (subpath ${q(NODE_PREFIX)}))`,
    '(deny file-write*)',
    `(allow file-write* ${writable}(literal "/dev/null"))`,
    // Writable places are never executable (the last matching rule wins), so nothing written can be run.
    `(deny process-exec* ${writable})`,
    `(deny file-map-executable ${writable})`,
  ].join('\n');
}

function sandboxArgs(gameDir: string, jail: Jail, script: string[], serve: boolean): string[] {
  return ['-p', profile(gameDir, jail.dir, { serve }), NODE, ...script];
}

/** Run the game's unit tests in the sandbox. */
export async function runTestsSandboxed(gameDir: string, signal?: AbortSignal): Promise<{ ok: boolean; output: string }> {
  const vitest = join(gameDir, 'node_modules/vitest/vitest.mjs');
  const jail = makeJail();
  try {
    const { stdout, stderr } = await run(
      'sandbox-exec',
      sandboxArgs(gameDir, jail, [vitest, 'run', '--root', gameDir, '--color=false', ...(signal ? ['--reporter=json', '--outputFile', join(jail.dir, 'report.json')] : [])], false),
      { cwd: gameDir, env: jail.env, timeout: 120_000, signal },
    );
    if (signal) {
      const report = JSON.parse(readFileSync(join(jail.dir, 'report.json'), 'utf8'));
      const ok = report.success === true && report.numTotalTests > 0 &&
        report.numPassedTests === report.numTotalTests && report.numFailedTestSuites === 0;
      return { ok, output: '' };
    }
    return { ok: true, output: `${stdout}\n${stderr}` };
  } catch (e) {
    const err = e as { stdout?: string; stderr?: string; message: string };
    return { ok: false, output: `${signal ? failures(join(jail.dir, 'report.json')) : err.stdout ?? ''}\n${err.stderr ?? err.message}` };
  } finally {
    jail.dispose();
  }
}

/** Which tests failed and why, from Vitest's JSON report. */
function failures(report: string): string {
  try {
    const suites: { name: string; message: string; assertionResults: { status: string; fullName: string; failureMessages: string[] }[] }[] =
      JSON.parse(readFileSync(report, 'utf8')).testResults;
    return suites.flatMap((s) => [s.message, ...s.assertionResults.filter((t) => t.status === 'failed').map((t) => `${t.fullName}: ${t.failureMessages[0] ?? ''}`)])
      .filter(Boolean).join('\n').slice(0, 4000);
  } catch {
    return '';
  }
}

/** Check types, then run the unit tests, both in the sandbox. */
export async function checkSandboxed(gameDir: string, signal?: AbortSignal): Promise<{ ok: boolean; output: string }> {
  const jail = makeJail();
  try {
    await run('sandbox-exec', sandboxArgs(gameDir, jail, [join(gameDir, 'node_modules/typescript/bin/tsc'), '--noEmit', '-p', gameDir], false),
      { cwd: gameDir, env: jail.env, timeout: 60_000, signal });
  } catch (e) {
    const err = e as { stdout?: string; stderr?: string; message: string };
    return { ok: false, output: `Type errors:\n${err.stdout || err.stderr || err.message}` };
  } finally {
    jail.dispose();
  }
  return runTestsSandboxed(gameDir, signal);
}

/** Bundle the console build in the sandbox, then copy it to `outDir`. */
export async function buildSandboxed(gameDir: string, outDir: string, signal?: AbortSignal): Promise<{ ok: boolean; output: string }> {
  const jail = makeJail();
  const out = join(jail.dir, 'out');
  try {
    await run('sandbox-exec', sandboxArgs(gameDir, jail, [join(gameDir, 'node_modules/vite/bin/vite.js'), 'build', gameDir,
      '--mode', 'console', '--outDir', out, '--emptyOutDir', '--logLevel', 'error'], false), { cwd: gameDir, env: jail.env, timeout: 60_000, signal });
    cpSync(out, outDir, { recursive: true });
    return { ok: true, output: '' };
  } catch (e) {
    const err = e as { stdout?: string; stderr?: string; message: string };
    return { ok: false, output: err.stderr || err.stdout || err.message };
  } finally {
    jail.dispose();
  }
}

/** Start the Vite dev server in the sandbox, reachable only on localhost. */
export function serveSandboxed(gameDir: string, port = 5173): ChildProcess {
  const vite = join(gameDir, 'node_modules/vite/bin/vite.js');
  const jail = makeJail();
  const child = spawn('sandbox-exec', sandboxArgs(gameDir, jail, [vite, gameDir, '--port', String(port), '--strictPort'], true), {
    cwd: gameDir,
    env: jail.env,
    stdio: 'ignore',
  });
  child.on('exit', () => jail.dispose());
  return child;
}

/** Run a short node script under the sandbox (used by the sandbox's own tests). */
export async function nodeSandboxed(gameDir: string, code: string, serve = false) {
  const jail = makeJail();
  try {
    return await run('sandbox-exec', sandboxArgs(gameDir, jail, ['-e', code], serve), { cwd: gameDir, env: jail.env });
  } finally {
    jail.dispose();
  }
}
