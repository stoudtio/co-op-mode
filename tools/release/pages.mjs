// Keep Pages output narrow. The digest covers names and bytes, independent of
// filesystem order and timestamps. Never copy the whole session or repo.
import {createHash} from 'node:crypto';
import {lstatSync, readFileSync, mkdirSync, readdirSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

export function candidate(dist) {
  const files = new Map();
  function walk(dir, prefix = '') {
    if (!lstatSync(dir).isDirectory()) throw Error('Expected a real build directory');
    for (const entry of readdirSync(dir, {withFileTypes:true})) {
      const name = prefix + entry.name;
      const path = join(dir,entry.name);
      if (entry.isDirectory() && name === 'assets') walk(path,'assets/');
      else if (entry.isFile() && (name === 'index.html' || /^assets\/[\w.-]+\.(js|css|wasm)$/.test(name))) {
        files.set(name,readFileSync(path));
      } else throw Error('Unexpected file in public build');
    }
  }
  walk(dist);
  if (!files.has('index.html') || ![...files.keys()].some(k=>k.endsWith('.js'))) throw Error('Incomplete game');
  const hash = createHash('sha256');
  for (const name of [...files.keys()].sort()) {
    const bytes = files.get(name);
    hash.update(JSON.stringify([name,bytes.length])).update(bytes);
  }
  return {digest:hash.digest('hex'),files};
}

export function stage(dist, site, env) {
  const {digest,files} = candidate(dist);
  if (env.GITHUB_EVENT_NAME !== 'workflow_dispatch' || env.GITHUB_REF !== 'refs/heads/main' ||
      env.GITHUB_RUN_ATTEMPT !== '1' || env.GITHUB_ACTOR !== 'jws208' ||
      !/^[a-f0-9]{40}$/.test(env.RELEASE_SHA ?? '') || digest !== env.APPROVED_DIGEST)
    throw Error('Requires a fresh owner dispatch for an exact commit and matching game digest');
  // A fresh job directory makes a previous release impossible to overwrite locally.
  mkdirSync(site);
  const root = join(site,'games','iron-foundry');
  mkdirSync(join(root,'assets'),{recursive:true});
  for (const [name,bytes] of files) writeFileSync(join(root,name),bytes,{flag:'wx'});
  return digest;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [, , action, dist, site] = process.argv;
  if (action === 'digest') console.log(candidate(dist).digest);
  else if (action === 'stage') console.log(stage(dist,site,process.env));
  else throw Error('Expected digest DIST or stage DIST SITE');
}
