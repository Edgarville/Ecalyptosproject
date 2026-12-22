import {firstIndex} from './first-index.mjs';
import {build} from 'esbuild';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
export async function configure(dir,env){
  const mode=env.CODEX_MODE||'demo';
  if(mode==='demo')return;
  if(mode!=='live'||!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(env.SUPABASE_URL||'')||
    !/^sb_publishable_[\w-]+$/.test(env.SUPABASE_PUBLISHABLE_KEY||''))throw Error('Configuration publique du Codex invalide');
  if(env.CONTEXT==='production'){
    const index=await firstIndex(env);
    writeFileSync(resolve(dir,'app/codex-links-v1.json'),JSON.stringify(index));
    console.log('Codex V2 · '+index.scanned+' articles analysés · '+Object.keys(index.records).length+' fiches reliées · '+index.count+' liens');
  }
  const output=resolve(dir,'app/country-codex.js');
  await build({entryPoints:['codex/live.mjs'],bundle:true,minify:true,platform:'browser',outfile:output,
    define:{CODEX_ENDPOINT:JSON.stringify(env.SUPABASE_URL),CODEX_KEY:JSON.stringify(env.SUPABASE_PUBLISHABLE_KEY)}});
  for(const name of ['edgarville','exandria']){
    const file=resolve(dir,name+'.html');
    const page=readFileSync(file,'utf8');
    if(!page.includes('app/country-codex.js?'))throw Error('Codex absent');
    writeFileSync(file,page.replace(/app\/country-codex.js\?v=[\w-]+/,'app/country-codex.js?v=live-16').replace(/app\/country-codex.css\?v=[\w-]+/,'app/country-codex.css?v=live-16'));
  }
}
if(import.meta.url===pathToFileURL(process.argv[1]).href)await configure('dist',process.env);

