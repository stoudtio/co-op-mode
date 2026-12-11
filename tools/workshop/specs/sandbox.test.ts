import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { cleanEnv, nodeSandboxed } from '../src/sandbox.ts';

// Real sandbox-exec runs: the Workshop is Mac-only, and CI runs this on macOS.
const home = mkdtempSync(join(homedir(), '.workshop-sandbox-test-'));
const game = join(home, 'games/iron-foundry');
mkdirSync(join(game, 'node_modules/.vite'), { recursive: true });
writeFileSync(join(game, 'package.json'), '{"name":"game"}\n');
const secret = join(home, 'secret.txt');
writeFileSync(secret, 'top secret\n');
afterAll(() => rmSync(home, { recursive: true, force: true }));

const attempt = async (code: string) => (await nodeSandboxed(game, code)).stdout.trim();

describe('the test and dev-server sandbox', () => {
  it('lets code read the game and write Vite’s cache', async () => {
    expect(await attempt(`const fs=require('fs');fs.readFileSync(${JSON.stringify(join(game, 'package.json'))});fs.writeFileSync(${JSON.stringify(join(game, 'node_modules/.vite/x'))},'1');console.log('ok')`)).toBe('ok');
  });

  it('stops code reading files elsewhere in the home folder', async () => {
    expect(await attempt(`try{require('fs').readFileSync(${JSON.stringify(secret)});console.log('READ')}catch(e){console.log(e.code)}`)).toBe('EPERM');
  });

  it('stops code rewriting package.json or the configs', async () => {
    expect(await attempt(`try{require('fs').writeFileSync(${JSON.stringify(join(game, 'package.json'))},'{}');console.log('WROTE')}catch(e){console.log(e.code)}`)).toBe('EPERM');
    expect(readFileSync(join(game, 'package.json'), 'utf8')).toContain('game');
  });

  it('has no network', async () => {
    expect(await attempt(`fetch('http://1.1.1.1').then(()=>console.log('ONLINE'),()=>console.log('offline'))`)).toBe('offline');
  });

  it('starts with no keys in the environment', () => {
    process.env['ANTHROPIC_API_KEY'] = 'should-not-leak';
    const env = cleanEnv();
    expect(Object.keys(env).sort()).toEqual(['HOME', 'NODE_ENV', 'PATH']);
  });
});
