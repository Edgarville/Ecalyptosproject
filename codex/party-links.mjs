import {unpack} from './model.mjs';
import {isWiki} from './presets.mjs';

const normalize=s=>s.normalize('NFC').toLowerCase().replace(/[\u2018\u2019\u02bc]/g,"'").replace(/[\u2010-\u2015]/g,'-').replace(/\s+/g,' ').trim();
const manual=s=>s.trim().match(/^\[\[([^|\]]+)(?:\|([^\]]+))?\]\]$/);
export const groupLabel=s=>manual(s)?.[2]||manual(s)?.[1]||s;

export function partyResolver(entries,country){
 const titles=new Map(),aliases=new Map(),ids=new Set();
 function put(map,value,id){
  const key=normalize(value);
  if(key)map.set(key,map.has(key)&&map.get(key)!==id?null:id);
 }
 for(const item of entries){
  if(item.country!==country||!item.published||item.deleted_at||item.section!=='politics')continue;
  const w=unpack(item.body).meta.wiki;
  if(!isWiki(w)||w.preset!=='party')continue;
  ids.add(item.id);put(titles,item.title,item.id);
  const parts=item.title.match(/^(.+?)\s+\(([^()]+)\)$/);
  if(parts){put(aliases,parts[1],item.id);put(aliases,parts[2],item.id);}
  for(const block of w.blocks)if(block.type==='info'){
   for(const line of block.data.split('\n')){
    const match=line.match(/^\s*(?:sigle|abréviation|acronyme|nom complet|nom officiel|alias)\s*:\s*(.+)$/iu);
    if(match)for(const value of match[1].split(/[,\u2028]/))put(aliases,groupLabel(value),item.id);
   }
  }
 }
 return ({name,partyId})=>{
  const ref=manual(name)?.[1];
  const id=partyId||ref;
  if(id&&ids.has(id))return id;
  if(partyId||ref&&/^[a-f0-9-]{36}$/i.test(ref))return null;
  const key=normalize(ref||name);
  return titles.has(key)?titles.get(key):aliases.get(key)||null;
 };
}
