import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {createInterface} from 'node:readline';
import {makeBridge} from './bridge.mjs';
import {connectStudio} from './studio.mjs';
import {prepare} from './session.mjs';
import {log,pick,spending} from './live.mjs';
import {createEngine} from '../workshop/src/engine.ts';

const binary=resolve(import.meta.dirname,'../console/.build/Workshop.app/Contents/MacOS/Console');
const [session,mode,room='training']=process.argv.slice(2);
if (!['training','reveal'].includes(room)) throw Error('Choose training or reveal');
if (!session || !['--live','--synthetic'].includes(mode)) throw Error('Specify a session name and --synthetic or --live');
if (!existsSync(binary)) throw Error('Build the host app with tools/console/build.sh --host-only');
const synthetic=mode==='--synthetic';
const key=process.env.WORKSHOP_ANTHROPIC_API_KEY;
delete process.env.WORKSHOP_ANTHROPIC_API_KEY;
if (!synthetic && (!key || process.env.WORKSHOP_APPROVED!=='supervised-no-personal-details'))
  throw Error('Review the live requirements in tools/workshop/README.md first');
const live=synthetic ? {} : {builder:await pick({read:()=>key}),meter:spending(5),log};
const dirs=prepare((synthetic?'demo-':'code-')+room+'-'+session);
const engine=await createEngine({...dirs,room,synthetic,...live});
const token=randomBytes(32).toString('hex');
const bridge=makeBridge({engine,token,room,studio:connectStudio()});
bridge.server.listen(4190,'127.0.0.1');
await once(bridge.server,'listening');
const host=spawn(binary,['--host'],{
  stdio:'ignore',
  env:{PATH:process.env.PATH,HOME:process.env.HOME,TMPDIR:process.env.TMPDIR,LANG:process.env.LANG,WORKSHOP_BRIDGE_TOKEN:token}
});
console.log(room, synthetic?'· synthetic changes, no provider calls.':'· live supervised Workshop.');
console.log('Paused. Host commands: enable, pause, cancel, stop, quit. Stop ends recording and pauses creation.');
const cli=createInterface({input:process.stdin,output:process.stdout});
let closing=false;
async function quit(){
  if (closing) return;
  closing=true;
  cli.close();
  bridge.pause();
  await bridge.close();
  if (host.exitCode===null && !host.signalCode) host.kill();
}
host.on('error',()=>{console.error('Host app failed to start.');process.exitCode=1;void quit()});
host.on('exit',()=>void quit());
cli.on('close',()=>void quit());
process.once('SIGINT',()=>void quit());
process.once('SIGTERM',()=>void quit());
cli.on('line',async line=>{
  switch(line.trim()) {
    case 'enable': console.log(bridge.resume()?'Create enabled.':'Wait for the previous operation.'); break;
    case 'pause': bridge.pause();console.log('AI paused. Recording is independent.'); break;
    case 'cancel': await bridge.dispatch({kind:'cancel'});console.log('Cancelled.');break;
    case 'stop': console.log(await bridge.stop()?'Recording off.':'Stop unconfirmed. Check OBS now.');break;
    case 'quit': await quit();break;
    default: console.log('Use enable, pause, cancel, stop or quit.');
  }
});
