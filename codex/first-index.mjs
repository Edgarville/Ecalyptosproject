import {legacyIndex} from './legacy-links.mjs';
const path='/app/codex-links-v1.json';
export async function firstIndex(env,get=fetch){
 const url=new URL(path,env.URL);
 url.searchParams.set('deploy',env.DEPLOY_ID||Date.now());
 const previous=await get(url,{cache:'no-store'});
 if(previous.ok){
  const index=await previous.json();
  if(index.schema!==1||!index.records||index.project!==env.SUPABASE_URL)throw Error('Index du Codex incompatible');
  return index;
 }
 if(previous.status!==404)throw Error('Index du Codex inaccessible : '+previous.status);
 const pages=[];
 const urlData=new URL('/rest/v1/codex_entries',env.SUPABASE_URL);
 urlData.search=new URLSearchParams({select:'id,title,country,body,version,published',published:'eq.true',deleted_at:'is.null',order:'id.asc',limit:'50'});
 for(;;){
  if(pages.length)urlData.searchParams.set('id','gt.'+pages.at(-1).id);
  const response=await get(urlData,{headers:{apikey:env.SUPABASE_PUBLISHABLE_KEY}});
  if(!response.ok)throw Error('Lecture des articles impossible : '+response.status);
  const batch=await response.json();
  if(!Array.isArray(batch))throw Error('Réponse du Codex invalide');
  if(!batch.length)break;
  pages.push(...batch);
 }
 return {...legacyIndex(pages),project:env.SUPABASE_URL};
}
