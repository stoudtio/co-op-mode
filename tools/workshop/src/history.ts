// One git commit per Workshop turn, on a dated branch in its own worktree.
// Undo and redo move HEAD between those commits; they can never go past the session start.
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
export const GAME_PATH = 'games/iron-foundry';

async function git(dir: string, ...args: string[]): Promise<string> {
  const { stdout } = await run('git', ['-C', dir, ...args]);
  return stdout.trim();
}

/** Today's session worktree, `../<repo>-workshop-YYYY-MM-DD` on `workshop/YYYY-MM-DD`. */
export async function openSession(repoRoot: string, date: string, base = 'main'): Promise<string> {
  const branch = `workshop/${date}`;
  const dir = join(dirname(repoRoot), `${basename(repoRoot)}-workshop-${date}`);
  if (existsSync(dir)) return dir;
  const exists = await git(repoRoot, 'branch', '--list', branch);
  if (exists) await git(repoRoot, 'worktree', 'add', dir, branch);
  else await git(repoRoot, 'worktree', 'add', '-b', branch, dir, base);
  return dir;
}

export class History {
  private redoStack: string[] = [];
  readonly dir: string;
  readonly base: string;
  private constructor(dir: string, base: string) {
    this.dir = dir;
    this.base = base;
  }

  static async open(dir: string): Promise<History> {
    return new History(dir, await git(dir, 'rev-parse', 'HEAD'));
  }

  head(): Promise<string> {
    return git(this.dir, 'rev-parse', 'HEAD');
  }

  /** Commit whatever the turn changed in the game. Returns null when nothing changed. */
  async commitTurn(message: string): Promise<string | null> {
    await git(this.dir, 'add', '-A', '--', GAME_PATH);
    try {
      await git(this.dir, 'diff', '--cached', '--quiet');
      return null;
    } catch {
      // exit code 1: there are staged changes
    }
    const subject = message.replace(/\s+/g, ' ').trim().slice(0, 72) || 'Workshop change';
    await git(
      this.dir,
      '-c', 'user.name=Workshop',
      '-c', 'user.email=workshop@localhost',
      'commit', '--no-verify', '-q', '-m', `workshop: ${subject}`,
    );
    this.redoStack = [];
    return this.head();
  }

  /** Step back one turn. False when already at the session start. */
  async undo(): Promise<boolean> {
    const head = await this.head();
    if (head === this.base) return false;
    this.redoStack.push(head);
    await this.resetTo('HEAD~1');
    return true;
  }

  /** Re-apply the last undone turn. False when there is nothing to redo. */
  async redo(): Promise<boolean> {
    const sha = this.redoStack.pop();
    if (!sha) return false;
    await this.resetTo(sha);
    return true;
  }

  private async resetTo(ref: string): Promise<void> {
    await git(this.dir, 'reset', '-q', '--hard', ref);
    await git(this.dir, 'clean', '-q', '-fd', '--', GAME_PATH);
  }
}
