import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomBytes} from 'node:crypto';
import {makeBridge} from './bridge.mjs';

function setup(t,now) {
  const events=[],turns=[];
  const token=randomBytes(32).toString('hex');
  const engine={bounce:0,revision:'one',pause(){},cancel(){},resume(){},close(){},
    async turn(text) {
      turns.push(text);
      this.revision='two';
      this.bounce=1;
      return {kind:'change',say:'Ready!'};
    }};
  const studio={live:false,async recording(){return this.live},async post(e){events.push(e);if(e.kind==='stop')this.live=false}};
  const bridge=makeBridge({token,engine,studio,now});
  t.after(()=>bridge.close());
  return {events,turns,bridge,studio,engine,token};
}

test('authenticated console starts paused, only host enables, events omit request and target',async t=>{
  const {bridge,events,turns,token}=setup(t);
  bridge.server.listen(0,'127.0.0.1');
  await once(bridge.server,'listening');
  const url='http://127.0.0.1:'+bridge.server.address().port+'/console';
  const post=(body,key=token)=>fetch(url,{method:'POST',headers:{authorization:'Bearer '+key},body:JSON.stringify(body)});
  const msg={kind:'request',text:'fixture text',target:{object:'dummy'}};
  assert.equal((await post(msg,'wrong')).status,403);
  assert.equal((await post({kind:'resume'})).status,400);
  assert.equal((await (await post(msg)).json()).kind,'paused');
  assert.deepEqual(turns,[]);
  assert.ok(bridge.resume());
  assert.equal((await (await post(msg)).json()).bounce,1);
  assert.deepEqual(turns,[msg.text]);
  assert.deepEqual(Object.keys(events[0]).sort(),['atMs','eventId','kind','sessionId']);
  assert.equal(events[0].kind,'build');
  assert.equal((await post({...msg,text:'z'.repeat(9000)})).status,413);
});

test('stop bypasses an active turn, invalidates its queue and disables creation',async t=>{
  const {bridge,studio,engine,events}=setup(t);
  studio.live=true;
  const release=Promise.withResolvers();
  engine.turn=()=>release.promise;
  bridge.resume();
  const a=bridge.dispatch({kind:'request',text:'first'});
  const b=bridge.dispatch({kind:'request',text:'second'});
  await Promise.resolve();
  const out=await bridge.dispatch({kind:'stop'});
  assert.equal(out.kind,'stopped');
  assert.equal(out.recording,false);
  assert.equal(out.enabled,false);
  assert.equal(bridge.resume(),false);
  release.resolve({kind:'change',say:'done'});
  assert.equal((await a).kind,'cancelled');
  assert.equal((await b).kind,'cancelled');
  assert.deepEqual(events.map(e=>e.kind),['stop']);
});

test('lost Studio connection cannot confirm a recording stop',async t=>{
  const {bridge,studio}=setup(t);
  studio.recording=async()=>{throw Error('offline')};
  const answer=await bridge.dispatch({kind:'disconnect'});
  assert.equal(answer.kind,'unconfirmed');
  assert.equal(answer.recordingKnown,false);
  assert.equal(answer.enabled,false);
});

test('stale queued targets must be pointed at again',async t=>{
  const {bridge,turns}=setup(t);
  bridge.resume();
  const request={kind:'request',text:'jump',target:{x:1}};
  const results=await Promise.all([bridge.dispatch(request),bridge.dispatch(request)]);
  assert.deepEqual(results.map(r=>r.kind),['change','no-change']);
  assert.deepEqual(turns,['jump']);
});

test('voice pause takes priority over queued builds and only host can re-enable',async t=>{
  const {bridge,engine}=setup(t);
  bridge.resume();
  const wait=Promise.withResolvers();
  engine.turn=()=>wait.promise;
  const a=bridge.dispatch({kind:'request',text:'build'});
  await Promise.resolve();
  const pause=await bridge.dispatch({kind:'request',text:'Pause!'});
  assert.equal(pause.enabled,false);
  wait.resolve({kind:'change',say:'changed'});
  assert.equal((await a).kind,'cancelled');
  assert.equal((await bridge.dispatch({kind:'request',text:'resume'})).enabled,false);
});

test('build timing follows the engine turn and freezes alongside reservations',async t=>{
  let clock=0;
  const {bridge,engine,studio}=setup(t,()=>clock);
  const status=()=>bridge.dispatch({kind:'status'});
  assert.equal('build' in await status(),false);
  const release=Promise.withResolvers();
  engine.turn=()=>release.promise;
  studio.post=async()=>{clock+=100};
  bridge.resume();
  const pending=bridge.dispatch({kind:'request',text:'fixture'});
  await Promise.resolve();
  engine.reservations=2;
  clock=12;
  const running=await status();
  assert.deepEqual(running.build,{kind:'building',elapsedMs:12});
  assert.equal(running.reservations,2);
  clock=30;
  release.resolve({kind:'change',say:'fixture response'});
  const reply=await pending;
  assert.equal(reply.reservations,2);
  assert.deepEqual(reply.build,{kind:'change',elapsedMs:30});
  assert.deepEqual((await status()).build,reply.build);
  await bridge.dispatch({kind:'disconnect'});
  assert.equal('build' in await status(),false);
});

for (const command of ['cancel','disconnect']) {
  test(command+' prevents late engine completion from replacing diagnostics',async t=>{
    let clock=0;
    const {bridge,engine}=setup(t,()=>clock);
    const release=Promise.withResolvers();
    engine.turn=()=>release.promise;
    bridge.resume();
    const pending=bridge.dispatch({kind:'request',text:'fixture'});
    await Promise.resolve();
    clock=20;
    const expected=command==='cancel'?{kind:'cancelled',elapsedMs:20}:undefined;
    assert.deepEqual((await bridge.dispatch({kind:command})).build,expected);
    clock=90;
    release.resolve({kind:'change',say:'late'});
    const reply=await pending;
    assert.equal(reply.kind,'cancelled');
    assert.deepEqual(reply.build,expected);
    assert.deepEqual((await bridge.dispatch({kind:'status'})).build,expected);
  });
}

test('unexpected results and exceptions expose only safe error diagnostics',async t=>{
  const {bridge,engine}=setup(t,()=>10);
  bridge.resume();
  for (const turn of [()=>({kind:'fixture text'}),()=>{throw Error('fixture text')}]) {
    engine.turn=turn;
    const reply=await bridge.dispatch({kind:'request',text:'fixture text'});
    assert.deepEqual(reply.build,{kind:'error',elapsedMs:0});
    assert.doesNotMatch(JSON.stringify(reply),/fixture text/);
  }
});
