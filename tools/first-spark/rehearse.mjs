// Private synthetic walk-through. Never connect to a recorder or a provider.
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import {createEngine} from '../workshop/src/engine.ts';
import {prepare} from './session.mjs';
import {makeBridge} from './bridge.mjs';

const directory=mkdtempSync(join(tmpdir(),'rehearsal-'));
const token=randomBytes(32).toString('hex');
const events=[];
let bridge;
try {
  const session=prepare('neutral',{directory});
  const engine=await createEngine({...session,synthetic:true});
  bridge=makeBridge({engine,token,studio:{async post(e){events.push(e.kind)},async recording(){return false}}});
  bridge.server.listen(0,'127.0.0.1');
  await once(bridge.server,'listening');
  const send=async (kind,text,target)=>{
    const res=await fetch('http://127.0.0.1:'+bridge.server.address().port+'/console',{
      method:'POST',headers:{authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({kind,text,target})
    });
    assert.ok(res.ok);
    return res.json();
  };
  assert.equal((await send('status')).enabled,false);
  assert.ok(bridge.resume());
  const target={id:'floor',point:{x:2,y:0,z:1},version:engine.revision};
  const steps=[
    ['Build a trampoline here',target,'change',1],
    ['Make it bounce ten times higher',undefined,'change',10],
    ['Undo that',undefined,'undo',1],
    ['Redo',undefined,'redo',10],
    ['Remove the trampoline',target,'no-change',10]
  ];
  for(const [text,where,kind,bounce] of steps) {
    const res=await send('request',text,where);
    assert.equal(res.kind,kind,res.say);
    assert.equal(res.bounce,bounce);
    assert.deepEqual(res.pad,target.point);
    console.log('Synthetic',res.kind,'bounce',res.bounce);
  }
  const first = await send('request','Build a red cube',{...target,version:engine.revision});
  assert.equal(first.scene.length,1);
  const second = await send('request','Add a green cone');
  assert.equal(second.scene.length,2);
  const edited = await send('request','Make it bigger',{...target,id:'group-1',version:engine.revision});
  assert.ok(edited.scene.find(s=>s.group===1).width > first.scene[0].width);
  assert.deepEqual(edited.scene.find(s=>s.group===2),second.scene.find(s=>s.group===2));
  await send('disconnect');
  assert.equal((await send('status')).enabled,false);
  assert.deepEqual(events,['build','build','undo','redo','build','build','build','stop']);
  await bridge.close(); bridge=null;
  const reopened=await createEngine({...session,synthetic:true});
  assert.equal(reopened.bounce,10);
  assert.deepEqual(reopened.pad,target.point);
  assert.deepEqual(reopened.scene,edited.scene);
  assert.equal((await reopened.turn('undo')).kind,'paused');
  reopened.close();
  console.log('Private synthetic rehearsal passed. No hardware, speech, provider or recording evidence.');
} finally {
  await bridge?.close();
  rmSync(directory,{recursive:true,force:true});
}
