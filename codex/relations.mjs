// The generated marker is removed before editing, so republishing recomputes placement.
const key=s=>s.normalize('NFC').replace(/[’‘ʼ]/g,"'").replace(/\s+/g,' ').trim().toLowerCase();
const escape=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
export function transform(meta,text,section){
 text=section(text);
 for(const b of Array.isArray(meta.wiki?.blocks)?meta.wiki.blocks:[]){
  if(typeof b?.data!=='string')continue;
  if(['text','quote','org','tree','refs','related'].includes(b.type))b.data=section(b.data);
  else if(['table','timeline','succession','info','gallery','picture'].includes(b.type)){
   const run=section.group();
   if(Array.isArray(b.images))for(const image of b.images)if(typeof image?.caption==='string')image.caption=run(image.caption);
   b.data=b.data.split('\n').map(l=>{
    if(b.type==='info'){const i=l.indexOf(':')+1;return l.slice(0,i)+run(l.slice(i));}
    return l.split(';').map((v,i)=>((['gallery','picture'].includes(b.type)&&i!==1)||(b.type==='succession'&&[2,3].includes(i))||(b.type==='timeline'&&!i))?v:run(v)).join(';');
   }).join('\n');
  }
 }
 if(meta.analysis)meta.analysis=section(meta.analysis);
 const facts=section.group(),rows=section.group();
 for(const k of ['chief','alliance','before','after','system'])if(meta[k])meta[k]=facts(meta[k]);
 for(const r of meta.rows||[])for(const k of ['leader','party'])if(r[k])r[k]=rows(r[k]);
 return text;
}
export function cleanLinks(meta,text,edit){
 const clean=s=>typeof s!=='string'?s:s.replace(/\[\[!([a-f0-9-]{36})\|([^\]\n]+)\]\]/gi,edit?'$2':'[[$1|$2]]');
 clean.group=()=>clean;
 return transform(meta,text,clean);
}
export function autoLinks(meta,text,items,self,country,title){
 const byName=new Map(),index=new Map();
 // Only include titles present in textual fields, keeping the regexp small on large wikis.
 const fragments=[];
 const scan=value=>{if(typeof value==='string')fragments.push(value);return value;};
 scan.group=()=>scan;
 transform(meta,text,scan);
 const corpus=key(fragments.join(' | '));
 for(const item of items){
  const k=key(item.title);
  if(!k||!corpus.includes(k)||/[\[\]|\n]/.test(item.title))continue;
  if(!byName.has(k))byName.set(k,[]);
  byName.get(k).push(item);
 }
 for(const [k,list] of byName){
  const local=list.filter(x=>x.country===country);
  const target=list.length===1?list[0]:local.length===1?local[0]:null;
  index.set(k,k===key(title)||target?.id===self?null:target?.id);
 }
 if(!index.size)return text;
 const names=[...index.keys()].sort((a,b)=>b.length-a.length).map(k=>escape(k).replaceAll("'", "['’‘ʼ]").replaceAll(' ','[ \\t\\u00a0\\u202f]+'));
 const pattern=new RegExp('(?<![\\p{L}\\p{M}\\p{N}_])(?:'+names.join('|')+')(?![\\p{L}\\p{M}\\p{N}_])','giu');
 const group=()=>{
  const seen=new Set();
  return s=>s.split(/(\[\[[^\]\n]+\]\]|https?:\/\/[^\s]+)/g).map((chunk,i)=>{
   if(i%2){
    if(chunk.startsWith('[[')){const target=chunk.slice(2,-2).split('|')[0];seen.add(index.get(key(target))||target);}
    return chunk;
   }
   return chunk.replace(pattern,label=>{
    const id=index.get(key(label));
    if(!id||seen.has(id))return label;
    seen.add(id);return '[[!'+id+'|'+label+']]';
   });
  }).join('');
 };
 const link=s=>s.split(/(^==[ \t]*.+?[ \t]*==[ \t]*\r?$)/gm).map((v,i)=>i%2?v:group()(v)).join('');
 link.group=group;
 return transform(meta,text,link);
}
