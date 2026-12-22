// Live Workshop is a local host. Only its private stdin can enable creation.
import {execFileSync} from 'node:child_process';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import {makeBridge} from './bridge.mjs';
import {prepare} from './session.mjs';
import {connectStudio} from './studio.mjs';
import {appendFileSync,mkdirSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {createEngine} from '../workshop/src/engine.ts';
import {MODEL} from '../workshop/src/agent.ts';
import {opus,astra} from '../workshop/src/builders.ts';
import {meter} from '../workshop/src/meter.ts';

// Each room keeps its own game and history, so practice never reaches the foundry.
export const sessions={training:'live-training-code',reveal:'live-foundry-code'};
const home=join(homedir(),'Library','Application Support','Co-op Mode');
const ledger=join(home,'spending');

export function credential(run=execFileSync) {
  const item=JSON.parse(run('op',['item','get','Workshop – Claude API key',
    '--vault','Private','--format','json','--reveal'],
    {encoding:'utf8',timeout:90000,stdio:['ignore','pipe','pipe']}));
  const key=item.fields.find(f=>f.id==='credential' && f.type==='CONCEALED')?.value;
  if (typeof key!=='string' || !/^sk-ant-[A-Za-z0-9_-]+$/.test(key)) throw Error('Invalid credential');
  return key;
}

export async function checkAccess(key,request=fetch) {
  const response=await request('https://api.anthropic.com/v1/models/'+MODEL,{
    headers:{'x-api-key':key,'anthropic-version':'2023-06-01'},redirect:'error',signal:AbortSignal.timeout(15000)
  });
  if (!response.ok || (await response.json()).id!==MODEL) throw Error('Unavailable');
}

// The backup uses the Codex sign-in on this Mac and no key. Only the operator picks it, before starting.
export function checkCodex(run=execFileSync) {
  run('codex',['login','status'],{timeout:15000,stdio:'ignore'});
}

/** The one builder for this run. A failure here names what to fix and never tries the other one. */
export async function pick({who='opus',read=credential,check=checkAccess,backup=checkCodex}={}) {
  let failure='key';
  try {
    if (who==='opus') {
      const apiKey=read();
      failure='access';
      await check(apiKey);
      return opus(apiKey);
    }
    failure='codex';
    if (who!=='astra') throw Error();
    backup();
    return astra;
  } catch { throw Error(failure); }
}
// Why changes were refused. It stays on this Mac and never holds a request or a key.
export function log(detail) {
  mkdirSync(home,{recursive:true,mode:0o700});
  appendFileSync(join(home,'workshop.log'),new Date().toISOString()+' '+detail.slice(0,4000)+'\n',{mode:0o600});
}
export const spending=dailyUsd=>meter(ledger,dailyUsd);

export async function startLive({token,approved,who,room='training',dailyUsd=5,read,check,backup,
  open=()=>prepare(sessions[room],{existingOnly:true,install:false}),create=createEngine,
  studio=connectStudio(),port=4190}) {
  if (!approved || !token || token.length<32 || !Object.hasOwn(sessions,room) || !(dailyUsd>0 && dailyUsd<=50)) throw Error('approval');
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
  const budget=spending(dailyUsd);
  try {
    const dirs=open();
    failure='builder';
    const builder=await pick({who,read,check,backup});
    failure='game';
    engine=await create({...dirs,room,builder,meter:budget,log});
    bridge=makeBridge({engine,token,room,studio});
    failure='busy';
    bridge.server.listen(port,'127.0.0.1');
    await once(bridge.server,'listening');
    return {bridge,engine,budget};
  } catch (error) {
    if (bridge) await bridge.close();
    else engine?.close();
    throw Error(failure==='builder' ? error.message : failure);
  }
}

// One line from the host app's private pipe. Nothing the MacBook sends gets here. False means quit.
export function operate(line,{bridge,budget,engine}) {
  if (line==='pause') bridge.pause();
  if (line==='enable') bridge.resume();
  if (/^limit (5|10|20)$/.test(line)) budget.allow(Number(line.slice(6)));
  if (/^showpiece (on|off)$/.test(line)) engine.showpiece=line==='showpiece on';
  return line!=='quit';
}

async function launch() {
  const token=process.env.WORKSHOP_BRIDGE_TOKEN;
  delete process.env.WORKSHOP_BRIDGE_TOKEN;
  const approved=process.env.WORKSHOP_APPROVED==='supervised-no-personal-details';
  const live=await startLive({token,approved,who:process.env.WORKSHOP_BUILDER,room:process.env.WORKSHOP_ROOM,
    dailyUsd:Number(process.env.WORKSHOP_DAILY_USD ?? 5)});
  const input=createInterface({input:process.stdin});
  const timer=setTimeout(()=>input.close(),4*60*60*1000);
  process.once('SIGTERM',()=>input.close());
  console.log('ready');
  try {
    for await (const line of input) {
      if (!operate(line,live)) break;
    }
  } finally {
    clearTimeout(timer);
    live.bridge.pause();
    await live.bridge.close();
  }
}
if (import.meta.main) launch().catch(error=>{
  console.log(['key','busy','access','approval','codex','game'].includes(error.message)?error.message:'session');
  process.exitCode=1;
});
