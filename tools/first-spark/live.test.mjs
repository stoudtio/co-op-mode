import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {credential,checkAccess,operate,pick,sessions,startLive} from './live.mjs';

test('only use the concealed field, exact model and no redirect',async()=>{
  assert.throws(()=>credential(()=>JSON.stringify({fields:[{id:'credential',type:'STRING',value:'sk-ant-test'}]})));
  const key=credential((cmd,args)=>{
    assert.equal(cmd,'op');
    assert.ok(args.includes('Private'));
    return JSON.stringify({fields:[{id:'credential',type:'CONCEALED',value:'sk-ant-test'}]});
  });
  assert.equal(key,'sk-ant-test');
  await checkAccess(key,async(url,options)=>{
    assert.equal(url,'https://api.anthropic.com/v1/models/claude-opus-5-6');
    assert.equal(options.redirect,'error');
    assert.equal(options.headers['x-api-key'],key);
    return Response.json({id:'claude-opus-5-6'});
  });
  await assert.rejects(checkAccess(key,async()=>Response.json({id:'different'})));
});

test('no credential access before approval or while practice is running',async t=>{
  const server=createServer().listen(0,'127.0.0.1');
  t.after(()=>server.close());
  await once(server,'listening');
  let opened=false;
  const config={token:'t'.repeat(64),port:server.address().port,open(){opened=true},read(){opened=true}};
  await assert.rejects(startLive(config),/approval/);
  await assert.rejects(startLive({...config,approved:true}),/busy/);
  assert.equal(opened,false);
});

test('failed model lookup stays closed, valid launch starts paused without exposing the key',async t=>{
  const config={approved:true,token:'t'.repeat(64),port:0,open:()=>({}),read:()=>'sk-fixture',
    studio:{recording:async()=>false},check:async()=>{throw Error('sk-fixture')},
    create:async opts=>{
      assert.equal(opts.builder.name,'Opus 5.6');
      assert.equal(opts.meter.limitUsd,5);
      assert.equal(opts.room,'training');
      return {spending:{builder:opts.builder.name,spentUsd:1,limitUsd:5},pause(){},resume(){},cancel(){},close(){}};
    }};
  await assert.rejects(startLive(config),{message:'access'});
  const {bridge,budget,engine}=await startLive({...config,check:async()=>{}});
  t.after(()=>bridge.close());
  const reply=await bridge.dispatch({kind:'status'});
  assert.equal(reply.enabled,false);
  assert.equal(reply.spending.spentUsd,1);
  assert.ok(!JSON.stringify(reply).includes('sk-fixture'));
  await assert.rejects(bridge.dispatch({kind:'enable'}));
  // The MacBook can't raise the limit or ask for a showpiece. Only the host app's own pipe can.
  await assert.rejects(bridge.dispatch({kind:'limit',text:'20'}));
  await assert.rejects(bridge.dispatch({kind:'showpiece',text:'on'}));
  assert.equal(budget.limitUsd,5);
  assert.equal(engine.showpiece,undefined);
  const live={bridge,budget,engine};
  for (const line of ['limit 20','showpiece on','enable']) assert.ok(operate(line,live));
  assert.equal(budget.limitUsd,20);
  assert.equal(engine.showpiece,true);
  assert.equal((await bridge.dispatch({kind:'status'})).enabled,true);
  for (const line of ['limit 50','showpiece off','showpiece maybe','pause']) assert.ok(operate(line,live));
  assert.equal(budget.limitUsd,20);
  assert.equal(engine.showpiece,false);
  assert.equal((await bridge.dispatch({kind:'status'})).enabled,false);
  assert.equal(operate('quit',live),false);
});

test('the backup is chosen by the operator, uses no key and never stands in for Opus',async()=>{
  const never=()=>assert.fail('wrong builder');
  assert.equal((await pick({who:'astra',read:never,check:never,backup(){}})).name,'Astra 6.3');
  await assert.rejects(pick({who:'astra',read:never,check:never,backup(){throw Error('x')}}),{message:'codex'});
  await assert.rejects(pick({read(){throw Error('x')},check:never,backup:never}),{message:'key'});
  await assert.rejects(pick({who:'other',read:never,check:never,backup:never}),{message:'codex'});
  const config={approved:true,token:'t'.repeat(64),port:0,open:never};
  for (const dailyUsd of [0,51,NaN]) await assert.rejects(startLive({...config,dailyUsd}),/approval/);
  for (const room of ['other','toString','']) await assert.rejects(startLive({...config,room}),/approval/);
});

test('the foundry has its own session and tells the MacBook which room it is',async t=>{
  assert.notEqual(sessions.training,sessions.reveal);
  let opened;
  const {bridge}=await startLive({approved:true,token:'t'.repeat(64),port:0,room:'reveal',open:()=>({}),read:()=>'sk-fixture',
    check:async()=>{},studio:{recording:async()=>false},
    create:async opts=>{opened=opts.room;return {pause(){},resume(){},cancel(){},close(){}}}});
  t.after(()=>bridge.close());
  assert.equal(opened,'reveal');
  assert.equal((await bridge.dispatch({kind:'status'})).room,'reveal');
});
