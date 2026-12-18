import {execFileSync} from 'node:child_process';
import {existsSync, mkdirSync, realpathSync} from 'node:fs';
import {homedir} from 'node:os';
import {join, resolve} from 'node:path';

const root=resolve(import.meta.dirname,'../..');
const home=join(homedir(),'Library','Application Support','Co-op Mode','sessions');

// Keep unpublished turns off the production checkout. A new session has no
// remote, no dependency on linked worktrees and no inherited provider keys.
export function prepare(name,{source=root,directory=home,install=true,existingOnly=false}={}) {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,47}$/.test(name)) throw Error('Use a short session name');
  const env={HOME:homedir(),PATH:process.env.PATH,LANG:'en_US.UTF-8',GIT_TERMINAL_PROMPT:'0'};
  const run=(cwd,cmd,args)=>execFileSync(cmd,args,{cwd,env,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
  const git=(cwd,...args)=>run(cwd,'git',args);
  mkdirSync(directory,{recursive:true,mode:0o700});
  const repo=join(realpathSync(directory),name);
  if (!existsSync(repo)) {
    if (existingOnly) throw Error('Missing Workshop session');
    const revision=git(source,'rev-parse','HEAD');
    mkdirSync(repo,{mode:0o700});
    git(repo,'init','-q','-b','workshop/'+name);
    git(repo,'fetch','-q','--no-tags','--update-shallow',source,revision);
    git(repo,'checkout','-q','-B','workshop/'+name,revision);
    git(repo,'config','spark.base',revision);
  }
  if (realpathSync(repo)!==repo || git(repo,'rev-parse','--show-toplevel')!==repo ||
      git(repo,'remote') || git(repo,'branch','--show-current')!=='workshop/'+name ||
      !git(repo,'config','--local','--get','spark.base')) throw Error('Expected an isolated Workshop session');
  const gameDir=join(repo,'games','iron-foundry');
  if (install && !existsSync(join(gameDir,'node_modules','vitest','vitest.mjs'))) {
    run(gameDir,'npm',['ci','--ignore-scripts','--no-fund','--no-audit']);
  }
  return {repo,gameDir};
}
