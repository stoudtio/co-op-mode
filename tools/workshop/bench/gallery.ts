// A page for judging by eye. Names stay hidden until every pair has a verdict.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { requests } from './requests.ts';
import type { Result } from './run.ts';

/** A fixed but unguessable order per request, so the left side is not always the same builder. */
export function order(id: string, names: string[]): string[] {
  const flip = createHash('sha256').update('side:' + id).digest()[0]! % 2;
  const sorted = [...names].sort();
  return flip ? sorted.reverse() : sorted;
}

/** Neutral links, so the address bar and image names do not give the builder away. */
function neutral(out: string, r: Result, side: string) {
  const link = (name: string, target: string) => {
    if (!existsSync(join(out, name))) symlinkSync(join('..', target), join(out, name));
    return name;
  };
  mkdirSync(join(out, 'pairs'), { recursive: true });
  return {
    shot: link(`pairs/${r.id}-${side}.png`, `shots/${r.who}-${r.id}-2.png`),
    play: link(`pairs/${r.id}-${side}`, `builds/${r.who}/${r.id}`) + '/index.html?training&workshop',
  };
}

export function gallery(out: string, results: Result[]) {
  const names = [...new Set(results.map((r) => r.who))];
  const pairs = requests.map((q) => ({
    id: q.id, text: q.text, want: q.want,
    sides: order(q.id, names).map((who) => results.find((r) => r.who === who && r.id === q.id))
      .filter((r) => r !== undefined)
      .map((r, i) => ({ who: r.who, ok: r.ok, problem: r.problem, seconds: r.playableIn, usd: r.work?.usd ?? 0, ...(r.look && names.length > 1 ? neutral(out, r, 'ab'[i]!) : { shot: null, play: null }) })),
  })).filter((p) => p.sides.length);
  const data = JSON.stringify(pairs).replaceAll('<', '\\u003c');
  writeFileSync(join(out, 'index.html'), `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Which build is better?</title>
<style>
 :root{color-scheme:light dark} body{font:16px/1.5 system-ui;max-width:1100px;margin:2rem auto;padding:0 1rem}
 section{margin:2.5rem 0} .pair{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:1rem}
 img,.none{width:100%;aspect-ratio:16/9;border-radius:8px;object-fit:cover;background:#8883;display:grid;place-items:center}
 button{font:inherit;padding:.4rem .9rem;margin:.6rem .4rem 0 0;cursor:pointer} button[aria-pressed=true]{outline:3px solid #2b7de9}
 h2{margin-bottom:0} p{margin:.2rem 0 .8rem}
</style>
<h1>Which build is better?</h1><p>Play each one, then choose. Names appear once every pair has a choice.</p><main></main><h2 id="score"></h2>
<script>
const pairs=${data}, key='verdicts:'+location.pathname, main=document.querySelector('main');
const picks=JSON.parse(localStorage.getItem(key)||'{}');
const el=(tag,text,parent)=>{const e=document.createElement(tag);e.textContent=text;parent?.append(e);return e};
function draw(){
  main.replaceChildren();
  const judged=pairs.filter(p=>p.sides.length>1), done=judged.length>0&&judged.every(p=>p.id in picks);
  for(const p of pairs){
    const s=el('section','',main); el('h2','“'+p.text+'”',s); el('p','Look for: '+p.want,s);
    const row=el('div','',s); row.className='pair';
    p.sides.forEach((x,i)=>{
      const c=el('div','',row);
      if(x.play){const a=el('a','',c);a.href=x.play;a.target='_blank';const im=el('img','',a);im.src=x.shot;im.alt='Build '+'AB'[i]+', open to play'}
      else el('div','No playable build',c).className='none';
      el('strong','Build '+'AB'[i]+(done?' · '+x.who+' · '+Math.round(x.seconds)+' s · $'+x.usd.toFixed(2):''),c);
      if(done&&x.problem)el('p',x.problem,c);
    });
    if(p.sides.length>1)for(const [label,v] of [['A is better',0],['B is better',1],['About the same',-1]]){
      const b=el('button',label,s);b.setAttribute('aria-pressed',picks[p.id]===v);
      b.onclick=()=>{picks[p.id]=v;localStorage.setItem(key,JSON.stringify(picks));draw()}}
  }
  const score={};
  if(done)for(const p of judged){const w=p.sides[picks[p.id]]?.who??'same';score[w]=(score[w]||0)+1}
  document.querySelector('#score').textContent=done?'Result: '+Object.entries(score).map(e=>e.join(' ')).join(', '):'';
}
draw();
</script></html>`);
}
