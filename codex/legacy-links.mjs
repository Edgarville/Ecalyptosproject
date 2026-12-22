import {unpack} from './model.mjs';
import {autoLinks,transform} from './relations.mjs';

// Enumerate the same textual fragments at build and display time. Never ship
// a second copy of article text or media in the static index.
function visit(meta,text,fn){
 let i=0;
 const run=s=>fn(s,i++);
 run.group=()=>run;
 return transform(meta,text,run);
}
export function legacyIndex(entries){
 const pages=entries.filter(r=>r.published===true&&!r.deleted_at);
 const records={};
 let count=0;
 for(const r of pages){
  const {meta,text}=unpack(r.body);
  if(meta.linkVersion||r.body.includes('[[!'))continue;
  const linked=autoLinks(meta,text,pages,r.id,r.country,r.title);
  const hits=[];
  visit(meta,linked,(s,i)=>{
   let shift=0;
   for(const m of s.matchAll(/\[\[!([a-f0-9-]{36})\|([^\]\n]+)\]\]/gi)){
    hits.push([i,m.index-shift,m[2].length,m[1]]);
    shift+=m[0].length-m[2].length;
   }
   return s;
  });
  if(hits.length)records[r.id]={version:r.version,hits};
  count+=hits.length;
 }
 return {schema:1,scanned:pages.length,count,records};
}
export function applyIndex(record,entry,meta,text){
 if(!record||record.version!==entry.version||!entry.published||entry.deleted_at||meta.linkVersion)return text;
 let cursor=0;
 return visit(meta,text,(s,i)=>{
  let out='',pos=0;
  while(record.hits[cursor]?.[0]===i){
   const [,start,length,target]=record.hits[cursor++];
   out+=s.slice(pos,start)+'[['+target+'|'+s.slice(start,start+length)+']]';
   pos=start+length;
  }
  return pos?out+s.slice(pos):s;
 });
}
