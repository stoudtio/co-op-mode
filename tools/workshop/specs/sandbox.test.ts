import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { makeJail, nodeSandboxed } from '../src/sandbox.ts';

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

  it('cannot run other programs, so no shell, osascript, open or ps', async () => {
    const code = `const cp=require('child_process');for(const b of ['/bin/sh','/usr/bin/osascript','/usr/bin/open','/bin/ps']){try{cp.execFileSync(b,['-c','true'],{stdio:'pipe'});console.log('RAN',b)}catch(e){console.log(e.code)}}`;
    expect((await attempt(code)).split('\n')).toEqual(['EPERM', 'EPERM', 'EPERM', 'EPERM']);
  });

  it('cannot run anything it wrote, even into Vite’s cache', async () => {
    const bin = join(game, 'node_modules/.vite/evil');
    const code = `const fs=require('fs'),cp=require('child_process');fs.copyFileSync('/usr/bin/true',${JSON.stringify(bin)});fs.chmodSync(${JSON.stringify(bin)},0o755);try{cp.execFileSync(${JSON.stringify(bin)});console.log('RAN')}catch(e){console.log(e.code)}`;
    expect(await attempt(code)).toBe('EPERM');
  });

  it('cannot signal processes outside the sandbox', async () => {
    expect(await attempt(`try{process.kill(${process.pid},0);console.log('SIGNALLED')}catch(e){console.log(e.code)}`)).toBe('EPERM');
  });

  it('starts with no keys in the environment', async () => {
    process.env['ANTHROPIC_API_KEY'] = 'should-not-leak';
    const jail = makeJail();
    expect(Object.keys(jail.env).sort()).toEqual(['HOME', 'NODE_ENV', 'PATH', 'TMPDIR']);
    jail.dispose();
    expect(await attempt(`console.log(Object.keys(process.env).filter(k=>/KEY|TOKEN/.test(k)).length)`)).toBe('0');
  });
});
