import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {credential,checkAccess,startLive} from './live.mjs';
import {boundedBody} from '../workshop/src/astra.ts';

test('only use the concealed field, exact model and no redirect',async()=>{
  assert.throws(()=>credential(()=>JSON.stringify({fields:[{id:'credential',type:'STRING',value:'sk-test'}]})));
  const key=credential((cmd,args)=>{
    assert.equal(cmd,'op');
    assert.ok(args.includes('Private'));
    return JSON.stringify({fields:[{id:'credential',type:'CONCEALED',value:'sk-test'}]});
  });
  assert.equal(key,'sk-test');
  await checkAccess(key,async(url,options)=>{
    assert.equal(url,'https://api.openai.com/v1/models/gpt-6.3-astra');
    assert.equal(options.redirect,'error');
    return Response.json({id:'gpt-6.3-astra'});
  });
  await assert.rejects(checkAccess(key,async()=>Response.json({id:'different'})));
  assert.throws(()=>boundedBody({text:'☃'.repeat(6000)}));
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
      assert.equal(opts.apiKey,'sk-fixture');
      assert.equal(opts.synthetic,false);
      return {reservations:4,pause(){},cancel(){},close(){}};
    }};
  await assert.rejects(startLive(config),{message:'access'});
  const {bridge}=await startLive({...config,check:async()=>{}});
  t.after(()=>bridge.close());
  const reply=await bridge.dispatch({kind:'status'});
  assert.equal(reply.enabled,false);
  assert.equal(reply.reservations,4);
  assert.ok(!JSON.stringify(reply).includes('sk-fixture'));
  await assert.rejects(bridge.dispatch({kind:'enable'}));
});

test('provider approval expires without a fallback request',async t=>{
  const {provider}=await import('../workshop/src/astra.ts');
  const previous=process.env.WORKSHOP_ASTRA_VERIFIED;
  t.after(()=>{
    if (previous===undefined) delete process.env.WORKSHOP_ASTRA_VERIFIED;
    else process.env.WORKSHOP_ASTRA_VERIFIED=previous;
  });
  process.env.WORKSHOP_ASTRA_VERIFIED='supervised-game-only-and-cost';
  const propose=provider({apiKey:'sk-fixture'});
  const later=Date.now()+4*60*60*1000;
  t.mock.method(Date,'now',()=>later);
  const network=t.mock.method(globalThis,'fetch',()=>assert.fail('unexpected generation'));
  await assert.rejects(propose('place',0,new AbortController().signal),/approval/);
  assert.equal(network.mock.callCount(),0);
});
