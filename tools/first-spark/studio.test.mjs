import test from 'node:test';
import assert from 'node:assert/strict';
import {connectStudio} from './studio.mjs';

test('only post sanitized edits against the active Studio recording',async()=>{
  const state={online:true,pending:false,active:false,sessionId:'fixture'};
  const log=[];
  const api=connectStudio(async(url,init)=>{
    if (url.endsWith('/state')) return Response.json(state);
    log.push([new URL(url).pathname,JSON.parse(init.body)]);
    return new Response(null,{status:204});
  },()=>1001);
  const edit={kind:'build',eventId:'edit1',sessionId:'private',text:'excluded'};
  await api.post(edit);
  assert.deepEqual(log,[]);
  state.active=true;
  await api.heartbeat();
  await api.post(edit);
  assert.deepEqual(log,[['/api/heartbeat',{}],['/api/workshop-events',{kind:'build',eventId:'edit1',sessionId:'fixture',atMs:1001}]]);
  state.pending=true;
  assert.equal(await api.recording(),null);
  await api.post({kind:'stop'});
  assert.deepEqual(log.at(-1),['/api/stop',{}]);
});
