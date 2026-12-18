// Live Workshop is a local host. Only its private stdin can enable creation.
import {execFileSync} from 'node:child_process';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import {makeBridge} from './bridge.mjs';
import {prepare} from './session.mjs';
import {connectStudio} from './studio.mjs';
import {createEngine} from '../workshop/src/engine.ts';
import {MODEL} from '../workshop/src/astra.ts';

export const sessionName = 'live-training-first-spark';

export function credential(run=execFileSync) {
  const item=JSON.parse(run('op',['item','get','Workshop – OpenAI API key (First Spark)',
    '--vault','Private','--format','json','--reveal'],
    {encoding:'utf8',timeout:90000,stdio:['ignore','pipe','pipe']}));
  const key=item.fields.find(f=>f.id==='credential' && f.type==='CONCEALED')?.value;
  if (typeof key!=='string' || !/^sk-[A-Za-z0-9_-]+$/.test(key)) throw Error('Invalid credential');
  return key;
}

export async function checkAccess(key,request=fetch) {
  const response=await request('https://api.openai.com/v1/models/'+MODEL,{
    headers:{authorization:'Bearer '+key},redirect:'error',signal:AbortSignal.timeout(15000)
  });
  if (!response.ok || (await response.json()).id!==MODEL) throw Error('Unavailable');
}

export async function startLive({token,approved,read=credential,check=checkAccess,
  open=()=>prepare(sessionName,{existingOnly:true,install:false}),create=createEngine,
  studio=connectStudio(),port=4190}) {
  if (!approved || !token || token.length<32) throw Error('approval');
  // A running Practice host keeps its connection. Never ask for a key in this case.
  if (port) {
    const probe=createServer();
    try {
      probe.listen(port,'127.0.0.1');
      await once(probe,'listening');
    } catch { throw Error('busy'); }
    finally { probe.close(); }
  }
  let failure='session', engine, bridge;
  try {
    const dirs=open();
    failure='key';
    const apiKey=read();
    failure='access';
    await check(apiKey);
    failure='session';
    engine=await create({...dirs,synthetic:false,apiKey});
    bridge=makeBridge({engine,token,room:'training',studio});
    failure='busy';
    bridge.server.listen(port,'127.0.0.1');
    await once(bridge.server,'listening');
    return {bridge,engine};
  } catch {
    if (bridge) await bridge.close();
    else engine?.close();
    throw Error(failure);
  }
}

async function launch() {
  const token=process.env.WORKSHOP_BRIDGE_TOKEN;
  delete process.env.WORKSHOP_BRIDGE_TOKEN;
  const approved=process.env.WORKSHOP_ASTRA_VERIFIED==='supervised-game-only-and-cost';
  const {bridge}=await startLive({token,approved});
  const input=createInterface({input:process.stdin});
  const timer=setTimeout(()=>input.close(),4*60*60*1000);
  process.once('SIGTERM',()=>input.close());
  console.log('ready');
  try {
    for await (const line of input) {
      if (line==='quit') break;
      if (line==='pause') bridge.pause();
      if (line==='enable') bridge.resume();
    }
  } finally {
    clearTimeout(timer);
    bridge.pause();
    await bridge.close();
  }
}
if (import.meta.main) launch().catch(error=>{
  console.log(['key','busy','access','approval'].includes(error.message)?error.message:'session');
  process.exitCode=1;
});
