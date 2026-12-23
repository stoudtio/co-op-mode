import {createServer} from 'node:http';
import {randomUUID, timingSafeEqual} from 'node:crypto';

const commands = new Set(['status','request','stop','cancel','disconnect']);
const outcomes = new Set(['change','undo','redo','no-change','paused','cancelled','error']);

// This loopback interface belongs to the paired Mac transport. Enable and
// resume are intentionally absent. Only the host operator can grant them.
export function makeBridge({engine, token, studio, room = "training", now = Date.now, sessionId = randomUUID()}) {
  if (!token || token.length < 32) throw Error('Missing private bridge token');
  let enabled = false, epoch = 0, active = false, queued = 0;
  let queue = Promise.resolve();
  let stopping = null;
  let buildStarted = null, lastBuild;
  const started = now();
  const expected = Buffer.from('Bearer '+token);
  engine.pause();

  function event(kind) {
    return {sessionId,eventId:randomUUID(),kind,atMs:Math.max(0,now()-started)};
  }
  function finishBuild(kind) {
    if (buildStarted === null) return;
    lastBuild = {kind,elapsedMs:Math.max(0,now()-buildStarted)};
    buildStarted = null;
  }
  function pause() {
    enabled = false;
    epoch++;
    finishBuild('cancelled');
    engine.pause();
    engine.cancel();
  }
  function resume() {
    if (stopping || active || queued) return false;
    engine.resume();
    enabled = true;
    return true;
  }
  function stop() {
    pause();
    if (!stopping) {
      stopping = Promise.resolve().then(()=>studio.post(event('stop'))).then(
        ()=>studio.recording()
      ).then(state=>state === false).catch(()=>false).finally(()=>{stopping=null});
    }
    return stopping;
  }
  async function status(kind='status',say='') {
    let state;
    try { state = await studio.recording(); } catch { state = null; }
    const build = buildStarted === null ? lastBuild :
      {kind:'building',elapsedMs:Math.max(0,now()-buildStarted)};
    return {kind,say,room,...(build ? {build:{...build}} : {}),...(engine.spending ? {spending:engine.spending} : {}),...(engine.bundle ? {bundle:engine.bundle.id} : {}),pad:engine.pad,bounce:engine.bounce,scene:engine.scene??[],enabled,recording:state===true,recordingKnown:typeof state==='boolean',revision:engine.revision};
  }
  async function dispatch(message) {
    if (!message || !commands.has(message.kind)) throw Error('Unknown command');
    const {kind,text,target} = message;
    if (kind==='stop' || kind==='disconnect') {
      const confirmation=stop();
      if (kind==='disconnect') lastBuild=undefined;
      const confirmed=await confirmation;
      return status(confirmed?'stopped':'unconfirmed',confirmed?'Recording is off.':'Check recording on the host.');
    }
    if (kind==='status') {
      const {spending}=engine;
      const usage=spending ? {spentUsd:spending.spentUsd,limitUsd:spending.limitUsd,synthetic:false} :
        engine.synthetic ? {spentUsd:0,limitUsd:0,synthetic:true} : {};
      studio.heartbeat?.(usage).catch(()=>{});
      return status();
    }
    if (kind==='cancel') {
      epoch++;
      finishBuild('cancelled');
      engine.cancel();
      return status('cancelled','Cancelled.');
    }
    if (!enabled) return status('paused','Ask to start Create.');
    if (typeof text!=='string' || !text.trim() || text.length>2000) throw Error('Invalid request');
    const local=text.trim().toLowerCase().replace(/[.!?]+$/, '');
    if (local==='pause') {
      pause();
      return status('paused','The Workshop is paused.');
    }
    if (local==='cancel' || local==='cancel that') return dispatch({kind:'cancel'});
    if (queued>=3) return status('busy','Let me finish these first.');
    const generation=epoch;
    const version=engine.revision;
    queued++;
    const task=queue.then(async()=>{
      queued--;
      if (!enabled || epoch!==generation) return status('cancelled');
      if (target && version!==engine.revision) return status('no-change','Please point again.');
      active=true;
      buildStarted=now();
      let result;
      try {
        result=await engine.turn(text.trim(),target ? {...target,version:target.version??version} : undefined);
      } catch {
        result={kind:'error',say:'That change did not work.'};
      } finally {active=false}
      if (generation!==epoch) return status('cancelled');
      const outcome=outcomes.has(result?.kind)?result.kind:'error';
      finishBuild(outcome);
      const tag={change:'build',undo:'undo',redo:'redo',error:'failed'}[outcome];
      if (tag) {
        // A slow editor must never block pause or stop. No request, target,
        // model response or source text belongs on the production timeline.
        try { await studio.post(event(tag)); } catch { /* local play still works */ }
      }
      // Only the engine's own error wording is safe to show. It never quotes a provider.
      return status(outcome,outcome===result?.kind?result.say:'That change did not work.');
    });
    queue=task.catch(()=>{});
    return task;
  }

  const server=createServer(async(req,res)=>{
    const send=(code,body={})=>{
      res.writeHead(code,{'content-type':'application/json','cache-control':'no-store'});
      res.end(JSON.stringify(body));
    };
    if (req.method!=='POST'||req.url!=='/console'||req.headers.origin) return send(404);
    const auth=Buffer.from(req.headers.authorization??'');
    if (auth.length!==expected.length || !timingSafeEqual(auth,expected)) return send(403);
    try {
      const parts=[];
      let bytes=0;
      for await (const chunk of req) {
        bytes+=chunk.length;
        if (bytes>8192) return send(413);
        parts.push(chunk);
      }
      const message=JSON.parse(Buffer.concat(parts).toString());
      if (message?.kind==='bundle') {
        // The finished game, by hash. The host app passes it to the console in pieces.
        const {bundle}=engine;
        if (!bundle || bundle.id!==message.id) return send(404);
        res.writeHead(200,{'content-type':'application/octet-stream','cache-control':'no-store'});
        return res.end(bundle.data);
      }
      send(200,await dispatch(message));
    } catch { send(400); }
  });
  server.requestTimeout=10000;
  return {server,dispatch,pause,resume,stop,close:async()=>{
    pause();
    server.close();
    await queue;
    await engine.close();
  }};
}
