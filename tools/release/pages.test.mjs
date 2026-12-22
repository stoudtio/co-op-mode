import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, rmSync, writeFileSync, existsSync, symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {stage,candidate} from './pages.mjs';

function fixture(t) {
  const dir=mkdtempSync(join(tmpdir(),'pages-test-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const dist=join(dir,'dist'), site=join(dir,'site');
  mkdirSync(join(dist,'assets'),{recursive:true});
  writeFileSync(join(dist,'index.html'),'<main>Foundry</main>');
  writeFileSync(join(dist,'assets','game.js'),'play()');
  const env={GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_REF:'refs/heads/main',GITHUB_RUN_ATTEMPT:'1',GITHUB_ACTOR:'jws208',RELEASE_SHA:'a'.repeat(40),APPROVED_DIGEST:candidate(dist).digest};
  return {dist,site,env};
}

test('wrong actor, push, PR, rerun, branch, revision or digest cannot stage',t=>{
  const {dist,site,env}=fixture(t);
  for(const override of [{GITHUB_EVENT_NAME:'push'},{GITHUB_EVENT_NAME:'pull_request'},{GITHUB_RUN_ATTEMPT:'2'},{GITHUB_ACTOR:'another'},{GITHUB_REF:'refs/heads/other'},{RELEASE_SHA:'main'},{APPROVED_DIGEST:'wrong'}]){
    assert.throws(()=>stage(dist,site,{...env,...override}),/fresh owner/);
    assert.equal(existsSync(site),false);
  }
});
test('a changed game needs fresh approval, rollback stages the original bytes',t=>{
  const {dist,site,env}=fixture(t);
  assert.equal(stage(dist,site,env),env.APPROVED_DIGEST);
  const live=join(site,'games','iron-foundry');
  const asset=join(dist,'assets','game.js');
  writeFileSync(asset,'newGame()');
  assert.throws(()=>stage(dist,site+'2',env));
  const next={...env,RELEASE_SHA:'b'.repeat(40),APPROVED_DIGEST:candidate(dist).digest};
  stage(dist,site+'2',next);
  assert.equal(candidate(live).digest,env.APPROVED_DIGEST);
  writeFileSync(asset,'play()');
  assert.equal(stage(dist,site+'3',env),candidate(live).digest);
});
test('reject private material and links',t=>{
  const {dist}=fixture(t);
  const file=join(dist,'assets','capture.mp4');
  writeFileSync(file,'synthetic');
  assert.throws(()=>candidate(dist));
  rmSync(file);
  symlinkSync(join(dist,'index.html'),join(dist,'assets','other.js'));
  assert.throws(()=>candidate(dist));
});
