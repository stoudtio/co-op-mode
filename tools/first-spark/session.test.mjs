import {execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync,writeFileSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';
import test from 'node:test';
import {prepare} from './session.mjs';

test('reuse a named, remote-free private copy without touching the source',t=>{
  const dir=mkdtempSync(join(tmpdir(),'spark-session-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const git=(...args)=>execFileSync('git',args,{cwd:dir});
  git('init','-q');
  writeFileSync(join(dir,'fixture'),'initial');
  git('add','fixture');
  git('-c','user.name=Test','-c','user.email=test@localhost','commit','-qm','fixture');
  const opts={source:dir,directory:join(dir,'private'),install:false};
  assert.throws(()=>prepare('../escape',opts));
  const {repo}=prepare('demo',opts);
  assert.equal(git('-C',repo,'remote').length,0);
  writeFileSync(join(repo,'fixture'),'changed');
  assert.equal(readFileSync(join(prepare('demo',opts).repo,'fixture'),'utf8'),'changed');
  assert.equal(readFileSync(join(dir,'fixture'),'utf8'),'initial');
});

test('accepts shallow sources but refuses missing or switched live sessions',t=>{
  const root=mkdtempSync(join(tmpdir(),'spark-shallow-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const git=(...args)=>execFileSync('git',args,{cwd:root,stdio:'pipe'});
  git('init','-q');
  for (const text of ['one','two']) {
    writeFileSync(join(root,'fixture'),text);
    git('add','fixture');
    git('-c','user.name=Test','-c','user.email=test@localhost','commit','-qm','test');
  }
  const source=join(root,'source');
  git('clone','--depth=1','file://'+root,source);
  const opts={source,directory:join(root,'sessions'),install:false};
  assert.throws(()=>prepare('live',{...opts,existingOnly:true}));
  const {repo}=prepare('live',opts);
  assert.equal(readFileSync(join(repo,'fixture'),'utf8'),'two');
  git('-C',repo,'checkout','-qb','workshop/other');
  assert.throws(()=>prepare('live',opts));
});
