import {partyResolver} from './party-links.mjs';
import {applyIndex} from './legacy-links.mjs';
import {autoLinks,cleanLinks} from './relations.mjs';
import {crop,drafts} from './contribute.mjs';
import {encyclopedia,fitGallery} from './encyclopedia.mjs';
import {tally,presets,initial,isWiki,ballotOnly,ballotOptions,partyAt,partyDetails,electionPercent} from './presets.mjs';
import {today,dateLabel,ageAt,pack,unpack} from './model.mjs';
import {institutions,diagram} from './institutions.mjs';
import {createClient} from '@supabase/supabase-js';
import '../app/country-codex.css';
import './live.css';

const client=createClient(CODEX_ENDPOINT,CODEX_KEY,{auth:{persistSession:false,detectSessionInUrl:false}});
const sections={country:'Pays',politics:'Politique',culture:'Culture',history:'Histoire',diplomacy:'Diplomatie',characters:'Personnages',elections:'Élections',governments:'Gouvernements'};
const dialog=document.createElement('dialog');
dialog.id='country-codex';
dialog.className='cx-live';
dialog.setAttribute('aria-label','Codex');
document.body.append(dialog);
const el=(host,tag,label,cls)=>{
  const node=document.createElement(tag);
  if(label!=null)node.textContent=label;
  if(cls)node.className=cls;
  host.append(node);return node;
};
let context,member,section,epoch=0,dirty=false,busy=false,trash=false,offset=0,term='';
const top=el(dialog,'div',null,'cx-top');
const title=el(top,'div');
let opened=null,ageTimer;
const special=k=>['elections','governments'].includes(k);
const dbSection=k=>special(k)?'history':k;
const trail=[];
const countries=()=>new Map(Array.from(document.querySelectorAll('#index-view select option')).filter(o=>o.value).map(o=>[o.value,o.textContent]));
const wiki=encyclopedia({el,button,field,inline,prose,diagram:linkedDiagram,dirty:()=>dirty=true,fail,lookup,photo:signedImage,search:world,countries});
const links=new Map();
const signin=button(top,'Se connecter',()=>{if(!busy)login();});
const logout=button(top,'Déconnexion',async()=>{
  if(!leave())return;
  busy=true;epoch++;area.replaceChildren();tabs.replaceChildren();
  try{await client.auth.signOut({scope:'local'});}finally{
    member=null;trash=false;offset=0;term='';busy=false;browse();
  }
});
button(top,'×',()=>{if(leave())dialog.close();}).ariaLabel='Fermer';
const tabs=el(dialog,'div',null,'cx-tabs');
const status=el(dialog,'div',null,'cx-status');
status.setAttribute('role','status');
const area=el(dialog,'div',null,'cx-work');
function leave(){
 if(busy)return false;
 if(dirty)area.querySelector('form')?.flushDraft?.();
 return !dirty||confirm('Quitter la rédaction sans publier ?');
}
dialog.oncancel=e=>{if(!leave())e.preventDefault();};
dialog.onkeydown=e=>e.stopPropagation();
dialog.onclose=()=>{clearInterval(ageTimer);epoch++;area.replaceChildren();};
function button(host,label,fn){
  const b=el(host,'button',label);b.type='button';b.onclick=fn;return b;
}
function reset(auth=false){
  clearInterval(ageTimer);links.clear();area.replaceChildren();area.scrollTop=0;status.textContent='';dirty=false;
  signin.hidden=!!member||auth;logout.hidden=!member;tabs.replaceChildren();
  if(!auth)for(const [key,name] of Object.entries(sections)){
    const b=button(tabs,name,()=>{if(leave()){section=key;trash=false;term='';offset=0;browse();}});
    b.setAttribute('aria-pressed',String(section===key));
  }
  const active=tabs.querySelector('[aria-pressed=true]');
  if(active)requestAnimationFrame(()=>{if(active.isConnected)tabs.scrollLeft=active.offsetLeft-tabs.offsetLeft-(tabs.clientWidth-active.offsetWidth)/2;});
  return ++epoch;
}
const stateConflict='Une fiche Pays existe déjà pour ce pays. Modifiez la fiche existante ou contactez son auteur si elle est en brouillon.';
function errorMessage(e){
  if(e.code==='23505'&&e.message?.includes('codex_one_state_per_country'))return stateConflict;
  if(e.code==='40001')return 'Cette fiche a changé. Copiez votre texte avant de recharger la dernière version.';
  if(e.code==='42501')return 'Votre compte ne dispose pas de cette autorisation.';
  return e.userMessage||'Opération impossible. Vérifiez la connexion et vos droits.';
}
function fail(userMessage){throw {userMessage};}
function field(form,label,type,value='',max=150){
  const wrap=el(form,'label',label);
  const multiline=type==='multiline';
  if(multiline)type='textarea';
  const input=el(wrap,type==='textarea'?'textarea':'input');
  if(multiline){input.rows=1;input.dataset.singleEnter='1';}
  if(type!=='textarea')input.type=type;
  if(type==='checkbox')input.checked=!!value;
  else if(type!=='file'){input.value=value;input.maxLength=max;}
  if(type==='color')globalThis.EcalyptosHex.bind(input);
  return input;
}
function submit(form,label,fn){
  const save=el(form,'button',label,'cx-primary');
  save.type='submit';
  form.onsubmit=async e=>{
    e.preventDefault();if(busy)return;
    busy=true;save.disabled=true;status.textContent='Enregistrement…';
    try{await fn();}catch(err){status.textContent=errorMessage(err);}
    finally{busy=false;save.disabled=false;}
  };
}
function login(){
  member=null;reset(true);
  button(area,'← Retour au Codex',()=>{if(!busy)opened?read(opened):browse();});
  const form=el(area,'form',null,'cx-login');
  el(form,'h2','Espace des joueurs');
  el(form,'p','Accès réservé aux comptes invités.');
  const email=field(form,'Adresse e-mail','email','',254),pass=field(form,'Mot de passe','password','',512);
  email.autocomplete='username';pass.autocomplete='current-password';email.required=pass.required=true;
  submit(form,'Se connecter',async()=>{
    const auth=await client.auth.signInWithPassword({email:email.value.trim(),password:pass.value});
    pass.value='';
    if(auth.error)fail('Connexion refusée. Vérifiez vos identifiants.');
    const {data,error}=await client.from('codex_members').select('*').maybeSingle();
    if(error||!data){await client.auth.signOut({scope:'local'});fail('Ce compte ne dispose pas d’un accès actif.');}
    member=data;await (opened?read(opened):browse());
  });
}
function canWrite(){
  if(!member)return false;
  if(member.world_editor&&!member.is_admin)return context.countryId!=='edgarville';
  return member.is_admin||section==='characters'||member.countries.includes(context.countryId);
}
async function personBody(title,birth,text,country){
 const wiki=initial(presets.find(p=>p.id==='person'));
 wiki.autoTags=['Personnage',(countries().get(country)||country)+' / Personnage'];
 if(birth)wiki.autoTags.push('Naissances / '+birth.slice(0,4));
 const meta={wiki,birth,linkVersion:1};
 return pack('characters',meta,autoLinks(meta,text,await catalog(),null,country,title));
}
const partyLists=new Map();
window.addEventListener('codex-updated',()=>partyLists.clear());
async function publishedParties(country){
 const entries=[];
 for(let start=0;;start+=50){
  const {data,error}=await client.from('codex_entries').select('id,title,country,section,published,body')
    .eq('country',country).eq('section','politics').eq('published',true).is('deleted_at',null)
    .like('body','@cx:wiki:%"preset":"party"%').order('id').range(start,start+49);
  if(error)throw error;
  entries.push(...data);if(data.length<50)break;
 }
 const list=[];
 for(const item of entries){
  const w=unpack(item.body).meta.wiki;
  if(isWiki(w)&&w.preset==='party')list.push({id:item.id,name:item.title,color:partyDetails(w).color});
 }
 return {resolve:partyResolver(entries,country),list:list.sort((a,b)=>a.name.localeCompare(b.name,'fr'))};
}
function partyData(country){
 let cache=partyLists.get(country);
 if(!cache||cache.until<Date.now()){
  cache={until:Date.now()+60000,lookup:publishedParties(country).catch(e=>{partyLists.delete(country);throw e;})};
  partyLists.set(country,cache);
 }
 return cache.lookup;
}
function partyLinker(country,root){
 const inside=dialog.contains(root),self=inside?opened:null;
 return async (label,group,dots)=>{
  if(root.closest('form'))return;
  let target;
  try{target=(await partyData(country)).resolve(group);}catch{return;}
  if(!target||target===self||!label.isConnected)return;
  const open=()=>{
   if(inside)return follow(target);
   window.openCountryCodex({countryId:country,name:countries().get(country)||country},'assembly');
   read(target);
  };
  const b=button(label,label.textContent,open);
  label.replaceChildren(b);b.className='wiki-link party-link';b.title='Ouvrir la fiche du parti';
  for(const dot of dots){dot.style.cursor='pointer';dot.onclick=open;}
 };
}
function linkedDiagram(root,house,coalition){
 diagram(root,house,coalition,partyLinker(context.countryId,root));
}
const govt=institutions({client,partyData,partyLinker,photo:signedImage,personBody,upload:async file=>{const chosen=await crop(file);if(!chosen)fail('Recadrage annulé.');return upload(chosen);}});
window.codexInstitutions=govt;
function publicPerson(id){section='characters';term='';trash=false;offset=0;read(id);}
function displayGov(host,render){
  const root=el(host,'div');
  render(root).catch(()=>root.textContent='Impossible de charger les institutions.');
}
async function administer(){
  const rev=reset();button(area,'← Retour au Codex',()=>{if(leave())browse();});
  el(area,'h2','Administrer le pays');
  const box=el(area,'div');
  status.textContent='Chargement des institutions…';
  try{
    await govt.manage(box,context.countryId,{
      dirty:v=>dirty=v,busy:v=>busy=v,
      done:()=>{window.dispatchEvent(new Event('codex-updated'));section='politics';term='';trash=false;offset=0;browse();}
    });
    if(epoch===rev)status.textContent='Seules les fiches de personnages publiées sont proposées.';
  }catch(e){if(epoch===rev)status.textContent=errorMessage(e);}
}
async function browse(){
  opened=null;trail.length=0;
  const rev=reset();
  const controls=el(area,'div',null,'cx-actions');
  if(member&&(member.is_admin||(member.world_editor?context.countryId!=='edgarville':member.countries.includes(context.countryId))))
    button(controls,'Administrer le pays',administer);
  if(canWrite()&&!trash){
    button(controls,'+ Créer un article',templates).className='cx-primary';
    button(controls,'Mes brouillons',showDrafts);
  }
  if(canWrite())button(controls,trash?'Fiches actives':'Corbeille',()=>{trash=!trash;offset=0;browse();});
  const search=el(controls,'input');search.type='search';search.placeholder='Rechercher un titre';search.value=term;
  const find=()=>{term=search.value.trim();offset=0;browse();};
  button(controls,'Rechercher',find);button(controls,'Recherche mondiale',()=>world(search.value.trim()));search.onkeydown=e=>{if(e.key==='Enter')find();};
  button(controls,'Catégories',categories);
  const politics=section==='politics'&&!trash;
  let query=client.from('codex_entries').select('id,title,subtitle,published,territory'+(politics?',body':'')).eq('country',context.countryId).eq('section',dbSection(section));
  if(special(section))query=query.like('body','@cx:'+section+':%');
  if(section==='history')query=query.not('body','like','@cx:elections:%').not('body','like','@cx:governments:%');
  query=trash?query.not('deleted_at','is',null):query.is('deleted_at',null);
  if(term)query=query.ilike('title','%'+term+'%');
  status.textContent='Chargement…';
  const data=[];
  for(let start=offset;;start+=50){
    const {data:batch,error}=await query.order('title').order('id').range(start,start+(politics?49:30));
    if(rev!==epoch)return;
    if(error){status.textContent=errorMessage(error);return;}
    data.push(...batch);
    if(!politics||batch.length<50)break;
  }
  if(rev!==epoch)return;
  status.textContent=(member?.display_name??'Lecture publique')+' · '+(trash?'Corbeille · ':'')+sections[section];
  if(!trash&&!term&&!offset){
    const c=context.countryId;
    if(section==='diplomacy')displayGov(area,n=>bilateral(n,c));
    if(section==='governments')displayGov(area,n=>cabinets(n,c));
    if(['country','politics'].includes(section))displayGov(area,n=>govt.show(n,c,section,{open:publicPerson}));

  }
  if(politics){
    const groups=new Map();
    for(const item of data){
      const w=unpack(item.body).meta.wiki;
      const p=isWiki(w)&&presets.find(p=>p.id===w.preset);
      const label=!item.published?'Brouillons':p?.id==='party'?'Partis politiques':p&&p.id!=='free'?p.name:'Autres fiches politiques';
      if(!groups.has(label))groups.set(label,[]);
      groups.get(label).push({item,w});
    }
    const names=['Partis politiques',...[...groups.keys()].filter(k=>k!=='Partis politiques')];
    for(const name of names){
      const items=groups.get(name)||[];
      if(term&&!items.length)continue;
      const panel=el(area,'section',null,'cx-directory');
      el(panel,'h3',name+' · '+items.length);
      if(!items.length)el(panel,'p','Aucune fiche de parti publiée pour ce pays.');
      for(const {item,w} of items){
        const row=button(panel,'',()=>read(item.id));row.className='cx-row';
        if(w?.preset==='party')row.style.borderLeft='5px solid '+partyDetails(w).color;
        el(row,'b',item.title);el(row,'span',item.subtitle||'');
      }
    }
    if(!term)displayGov(area,n=>govt.archive(n,context.countryId,publicPerson));
    else if(!data.length)el(area,'p','Aucun résultat.');
    return;
  }
  if(!data.length)el(area,'p','Aucun article dans cette rubrique.');
  for(const item of data.slice(0,30)){
    const row=button(area,'',()=>read(item.id));row.className='cx-row';
    el(row,'b',item.title);el(row,'span',[item.territory,item.subtitle,item.published?'':'Brouillon'].filter(Boolean).join(' · '));
  }
  if(section==='history'&&!term&&!trash&&!offset)displayGov(area,n=>govt.archive(n,context.countryId,publicPerson));
  if(offset)button(area,'← Précédent',()=>{offset-=30;browse();});
  if(data.length>30)button(area,'Suivant →',()=>{offset+=30;browse();});
}
const storage=client.storage.from('codex-images');
async function signedImage(id){
  const {data,error}=await storage.createSignedUrl(id+'.webp',120);
  if(error)fail('Illustration indisponible.');
  return data.signedUrl;
}
let initialLinks;
async function legacyRecord(r){
 if(!r.published||r.deleted_at)return;
 initialLinks??=fetch('/app/codex-links-v1.json').then(res=>res.ok?res.json():null).then(data=>data?.schema===1&&data.project===CODEX_ENDPOINT?data.records:{}).catch(()=>{initialLinks=null;return {};});
 return (await initialLinks)[r.id];
}
async function read(id){
  opened=id;
  const rev=reset();
  const bar=el(area,'div',null,'cx-actions');
  button(bar,'← Retour',back);
  const {data:r,error}=await client.from('codex_entries').select(member?'*':'id,title,subtitle,territory,body,media_id,version,published').eq('country',context.countryId).eq('section',dbSection(section)).eq('id',id).single();
  if(rev!==epoch)return;
  if(error){status.textContent=errorMessage(error);return;}
  const source=unpack(r.body);
  const {meta}=structuredClone(source);
  const record=meta.linkVersion?null:await legacyRecord(r);
  if(epoch!==rev)return;
  const text=applyIndex(record,r,meta,cleanLinks(meta,source.text,false));
  const w=isWiki(meta.wiki)?meta.wiki:null;
  if(canWrite()&&!r.deleted_at&&w?.preset!=='state')button(bar,'Dupliquer',()=>edit({...r,id:null,version:null,title:('Copie de '+r.title).slice(0,150),published:false,media_id:null},null,true));
  const own=member&&(member.is_admin||r.owner_id===member.user_id);
  if(canWrite()&&(own||(member.world_editor&&r.published&&!r.deleted_at))){
    if(!r.deleted_at&&(!meta.wiki||w)){
      button(bar,'Modifier',()=>edit(r));
      if(!w||w.preset==='free')button(bar,'Appliquer un modèle',()=>{
        reset();button(area,'← Retour',()=>read(r.id));
        el(area,'p','Le titre, le texte, les images, les liens et l’adresse de cette fiche seront conservés. Le modèle sera appliqué à la publication.');
        wiki.choose(area,p=>edit(r,p),p=>p.section===section);
      });
    }
    if(own)button(bar,r.deleted_at?'Restaurer':'Corbeille',async()=>{
      if(busy||(!r.deleted_at&&!confirm('Placer cette fiche dans la corbeille ?')))return;
      busy=true;
      try{
        if(r.deleted_at&&w?.preset==='state'&&await currentState())fail(stateConflict);
        const {error}=await client.rpc('codex_save',{entry:r.id,expected:r.version,payload:{},action:r.deleted_at?'restore':'trash'});
        if(error)throw error;
        offset=0;window.dispatchEvent(new Event('codex-updated'));await browse();
      }catch(err){status.textContent=errorMessage(err);}finally{busy=false;}
    });
  }
  el(area,'small',[r.territory,r.published?'Publié':'Brouillon','Version '+r.version].filter(Boolean).join(' · '));
  el(area,'h2',r.title);el(area,'h3',r.subtitle);
  const img=el(area,'img');img.hidden=true;img.alt=r.title;
  if(section==='characters'&&(meta.birth||w?.death)){
    const age=el(area,'p');
    const tick=()=>{const n=ageAt(meta.birth,w?.death||today());age.textContent=[meta.birth&&'Naissance le '+dateLabel(meta.birth),w?.death&&'Décès le '+dateLabel(w.death)].filter(Boolean).join(' · ')+(n==null?'':' · '+n+(n===1?' an':' ans'));};
    tick();ageTimer=setInterval(tick,1000);
  }
  if(w)wiki.render(area,w,text,img,special(section)?host=>article(meta,'',null,host):null);
  else if(special(section))article(meta,text,img);
  else if(!meta.rich){
    const paragraph=el(area,'p',null,'cx-prose');
    if(text===source.text)paragraph.textContent=text;
    else{
      let pos=0;
      for(const m of text.matchAll(/\[\[([a-f0-9-]{36})\|([^\]\n]+)\]\]/gi)){
        paragraph.append(text.slice(pos,m.index));reference(paragraph,m[1],m[2]);pos=m.index+m[0].length;
      }
      paragraph.append(text.slice(pos));
    }
  }
  else prose(area,text);
  if(section==='characters'&&r.published&&!r.deleted_at)displayGov(area,n=>govt.mandates(n,context.countryId,r.id));
  if(r.media_id){
    try{img.src=await signedImage(r.media_id);img.hidden=false;}
    catch(err){if(epoch===rev)status.textContent=errorMessage(err);}
  }
}
async function upload(file){
  if(file.size>15000000)fail('Choisissez une image de moins de 15 Mo.');
  const image=await createImageBitmap(file);
  const canvas=document.createElement('canvas'),scale=Math.min(1,1600/Math.max(image.width,image.height));
  canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));
  canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);image.close();
  for(const [limit,quality] of [[1600,.83],[1600,.69],[1200,.72],[960,.65],[720,.58],[480,.52]]){
    const target=document.createElement('canvas'),factor=Math.min(1,limit/Math.max(canvas.width,canvas.height));
    target.width=Math.max(1,Math.round(canvas.width*factor));target.height=Math.max(1,Math.round(canvas.height*factor));
    target.getContext('2d').drawImage(canvas,0,0,target.width,target.height);
    const body=await new Promise(resolve=>target.toBlob(resolve,'image/webp',quality));
    if(body?.type!=='image/webp'||body.size>250000)continue;
    const {data:id,error}=await client.rpc('codex_reserve',{size_bytes:body.size});
    if(error)fail('Réservation impossible. Vérifiez le quota et vos droits.');
    const result=await storage.upload(id+'.webp',body,{contentType:'image/webp',upsert:false,cacheControl:'60'});
    if(result.error)fail('Envoi de l’image impossible. Vérifiez votre connexion et vos droits.');
    return id;
  }
  fail('Impossible de réduire cette image sous 250 Ko.');
}
async function currentState(){
  const country=context.countryId;
  for(let start=0;;start+=20){
    const {data,error}=await client.from('codex_entries').select('id,body')
      .eq('country',country).eq('section','country').is('deleted_at',null)
      .like('body','@cx:wiki:%"preset":"state"%').order('id').range(start,start+19);
    if(error)throw error;
    const match=data.find(r=>unpack(r.body).meta.wiki?.preset==='state');
    if(match||data.length<20)return match;
  }
}
function templates(){
  reset();button(area,'← Retour',browse);
  const rev=epoch;
  wiki.choose(area,async p=>{
    if(p.id==='state'){
      try{
        const existing=await currentState();
        if(epoch!==rev)return;
        if(existing){
          section='country';term='';offset=0;
          await read(existing.id);
          if(opened===existing.id)status.textContent='Ce pays possède déjà une fiche. Utilisez Modifier pour la compléter.';
          return;
        }
      }catch(e){if(epoch===rev)status.textContent=errorMessage(e);return;}
    }
    section=p.section||(special(section)?'history':section);
    if(!canWrite())return browse();
    edit({},p);
  });
}
async function catalog(){
 const entries=[];
 for(let start=0;;start+=500){
  const {data,error}=await client.from('codex_entries').select('id,title,country,section').eq('published',true).is('deleted_at',null).order('id').range(start,start+499);
  if(error)throw error;
  entries.push(...data);if(data.length<500)return entries;
 }
}
const draftPrefix=()=> 'cx-draft:'+member.user_id+':'+context.countryId+':';
async function showDrafts(){
 const rev=reset();button(area,'← Retour',browse);el(area,'h2','Mes brouillons · '+context.name);
 const all=new Map(),prefix=draftPrefix();
 try{
  for(const key of Object.keys(localStorage))if(key.startsWith(prefix))all.set(key.slice(prefix.length),JSON.parse(localStorage.getItem(key)));
 }catch{}
 try{
  const {data}=await client.from('codex_drafts').select('slot,content').eq('owner_id',member.user_id).like('slot',context.countryId+':%');
  for(const item of data||[]){
   if(!item.slot.startsWith(context.countryId+':'))continue;
   const key=item.slot.slice(context.countryId.length+1);
   if(!all.has(key)||all.get(key).time<item.content.time)all.set(key,item.content);
  }
 }catch{}
 if(epoch!==rev)return;
 if(!all.size)el(area,'p','Aucun brouillon enregistré pour ce pays.');
 for(const [key,d] of all){
  const row=el(area,'div',null,'cx-actions');
  el(row,'strong',d.title||'Sans titre');if(d.photo)el(row,'small','Photo à resélectionner');el(row,'small',new Date(d.time).toLocaleString('fr-FR'));
  button(row,'Reprendre',async()=>{
   try{
    let original={};
    if(d.id){
     const {data,error}=await client.from('codex_entries').select('*').eq('country',context.countryId).eq('id',d.id).is('deleted_at',null).single();
     if(epoch!==rev)return;
     if(error||!data)fail('Article indisponible.');
     original=data;
    }
    if(d.id&&!(member.is_admin||original.owner_id===member.user_id||member.world_editor&&original.published))fail('Accès refusé.');
    section=d.section;if(!canWrite())fail('Accès refusé.');
    restoreDraft(original,d);
   }catch(e){status.textContent=errorMessage(e);}
  });
  button(row,'Supprimer le brouillon',async()=>{
   if(!confirm('Supprimer ce brouillon privé ?'))return;
   localStorage.removeItem(prefix+key);
   try{await client.from('codex_drafts').delete().eq('owner_id',member.user_id).eq('slot',context.countryId+':'+key);}catch{}
   row.remove();
  });
 }
}
function restoreDraft(r,d){
 if(d.version!==r.version&&d.id){status.textContent='La fiche a changé. Comparez le brouillon à la version publiée avant de reporter vos changements.';const saved=unpack(d.body);const copy=el(area,'section');el(copy,'h2',d.title+' · Brouillon');if(isWiki(saved.meta.wiki))wiki.render(copy,saved.meta.wiki,saved.text,el(copy,'img'),special(section)?host=>article(saved.meta,'',null,host):null);else el(copy,'pre',saved.text);return;}
 edit({...r,draftSlot:d.draftSlot,title:d.title,subtitle:d.subtitle,territory:d.territory,body:d.body},null,false,true);dirty=true;
}
function edit(r={},preset=null,copy=false,resumed=false){
  reset();
  button(area,'← Retour',()=>{if(leave())r.id?read(r.id):browse();});
  const form=el(area,'form');
  form.addEventListener('keydown',e=>{
    if(e.key!=='Enter'||e.isComposing)return;
    // Native multiline fields already insert a newline without submitting.
    if(e.shiftKey){
      if(e.target.tagName==='INPUT')e.preventDefault();
      return;
    }
    if(e.target.matches('textarea[data-single-enter]')){
      e.preventDefault();
      form.requestSubmit();
    }
  });
  form.className='page-editor';
  const actions=el(form,'div',null,'draft-actions');
  el(actions,'strong',r.id?'Modifier la fiche':'Nouvelle fiche');
  const title=field(form,'Titre ou nom','text',r.title),subtitle=field(form,'Sous-titre ou fonction','text',r.subtitle,160);
  title.required=true;title.pattern='.*\\S.*';
  title.parentElement.className='edit-title';subtitle.parentElement.className='edit-subtitle';
  title.placeholder='Titre de la page';subtitle.placeholder='Sous-titre ou fonction';
  const territory=field(form,'Région ou ville','text',r.territory);
  const source=unpack(r.body),meta=source.meta;
  const text=cleanLinks(meta,source.text,true);
  const fallback={characters:'person',governments:'cabinet',elections:'election'}[section]||'free';
  const w=preset?initial(preset):isWiki(meta.wiki)?meta.wiki:initial(presets.find(p=>p.id===fallback));
  if(preset&&isWiki(meta.wiki)){
    w.blocks.push(...meta.wiki.blocks);w.tags=meta.wiki.tags;w.log=meta.wiki.log;
    for(const k of ['flag','arms'])if(meta.wiki[k])w[k]=meta.wiki[k];
  }
  if(copy&&w)w.log=[];
  if(w)el(actions,'small',presets.find(p=>p.id===w.preset).name);
  const layout=el(form,'div',null,'enc-layout draft-layout'+(section==='elections'?' poll-layout':''));
  const nav=el(layout,'nav'),main=el(layout,'article'),side=el(layout,'div',null,'enc-side');
  nav.hidden=true;
  const media=el(side,'div',null,'draft-media'),facts=el(side,'div');
  const body=field(main,w||special(section)?'Introduction':'Article ou biographie','textarea',text,60000);
  body.placeholder='Rédigez le début de votre article…';body.parentElement.className='edit-lead';
  const extra=el(main,'div');
  const collect=editor(extra,meta,r.id,facts);

  const footer=el(form,'div',null,'draft-footer');
  const blocks=w?wiki.build(footer,w,context.countryId,{main,side,nav,extra,media}):null;
  linkPicker(form,body);
  const resize=input=>{
    if(input.tagName!=='TEXTAREA'||input.hidden)return;
    input.style.height='auto';input.style.height=(input.scrollHeight+4)+'px';
  };
  form.addEventListener('resizeText',e=>resize(e.target),true);
  form.addEventListener('input',e=>resize(e.target));
  requestAnimationFrame(()=>form.querySelectorAll('textarea').forEach(resize));
  if(copy)el(form,'small','Copie en brouillon. Choisissez une nouvelle illustration principale.');
  const file=field(media,'Illustration facultative','file');file.accept='image/jpeg,image/png,image/webp';
  const remove=r.media_id&&field(media,'Retirer l’image actuelle','checkbox');
  const portrait=el(media,'img');portrait.hidden=true;media.prepend(portrait);
  let photoRevision=0;
  async function updatePhoto(){
    const token=++photoRevision;portrait.hidden=true;
    try{
      const local=file.files[0];
      if(!local&&(!r.media_id||remove?.checked))return;
      const src=local?URL.createObjectURL(local):await signedImage(r.media_id);
      if(token!==photoRevision)return;
      portrait.onload=portrait.onerror=()=>{if(local)URL.revokeObjectURL(src);};
      portrait.src=src;portrait.hidden=false;
    }catch{}
  }
  file.addEventListener('change',async()=>{
    if(file.files[0]){
     try{
      const selected=await crop(file.files[0]),transfer=new DataTransfer();
      if(selected)transfer.items.add(selected);
      file.files=transfer.files;
     }catch{file.value='';status.textContent='Photo illisible ou trop volumineuse.';}
    }
    updatePhoto();
  });if(remove)remove.addEventListener('change',updatePhoto);updatePhoto();
  if(blocks){
    const preview=el(form,'section');preview.hidden=true;
    button(actions,'Prévisualiser',()=>{
      try{
        const model=blocks(),fields=collect();
        status.textContent='';preview.replaceChildren();preview.hidden=false;
        button(preview,'Fermer l’aperçu',()=>{preview.replaceChildren();preview.hidden=true;});
        el(preview,'h2',title.value||'Sans titre');
        const image=el(preview,'img');image.hidden=true;
        if(file.files[0]){
          const url=URL.createObjectURL(file.files[0]);image.onload=image.onerror=()=>URL.revokeObjectURL(url);
          image.src=url;image.hidden=false;
        }else if(r.media_id&&!remove?.checked)signedImage(r.media_id).then(url=>{image.src=url;image.hidden=false;}).catch(()=>{});
        wiki.render(preview,model,body.value,image,special(section)?host=>article(fields,'',null,host):null);
        for(const b of preview.querySelectorAll('button'))if(!b.closest('nav')&&b.parentElement!==preview)b.disabled=true;
        preview.scrollIntoView();
      }catch(err){status.textContent=errorMessage(err);}
    });
  }
  const key=context.countryId+':'+section+':'+(r.id||r.draftSlot||crypto.randomUUID());
  const kind=!special(section)&&section!=='characters'?'wiki':section;
  const discard=drafts({form,actions,key,uid:member.user_id,client,el,button,resumed,
   restore:d=>restoreDraft(r,d),
   snapshot:()=>({draftSlot:key.split(':').at(-1),title:title.value,subtitle:subtitle.value,territory:territory.value,section,id:r.id,version:r.version,
    photo:!!file.files.length,body:pack(kind,{...collect(true),wiki:blocks(true)},body.value)})
  });
  form.oninput=()=>dirty=true;
  let stored;
  file.onchange=()=>stored=null;
  submit(form,'Publier',async()=>{
    form.inert=true;try{
    if(form.querySelector('input[type=file]:disabled'))fail('Attendez la fin de l’import des images.');
    if(w?.preset==='state'){const current=await currentState();if(current&&current.id!==r.id)fail(stateConflict);}
    const metadata=collect();metadata.linkVersion=1;
    if(blocks){
      const model=blocks();
      const preset=presets.find(p=>p.id===model.preset);
      const automatic=[preset.name,context.name+' / '+preset.name];
      if(metadata.birth)automatic.push('Naissances / '+metadata.birth.slice(0,4));
      for(const block of model.blocks.filter(b=>b.type==='info')){
        for(const row of block.data.split('\n')){
          const match=row.match(/^(Parti|Profession|Nationalité|Idéologie|Langues|Religions)\s*:\s*(.+)$/iu);
          if(!match)continue;
          for(const v of match[2].split(/[,\u2028]/))if(v.trim()&&v.length<100&&!v.includes('[['))automatic.push(match[1]+' / '+v.trim());
        }
      }
      model.autoTags=automatic;
      if(model.death&&metadata.birth&&model.death<metadata.birth)fail('Le décès précède la naissance.');
      model.log=[...model.log,{version:(r.version||0)+1,date:today(),author:member.display_name||'Joueur',note:model.note}];
      delete model.note;
      metadata.wiki=model;
    }
    status.textContent='Recherche des liens entre les fiches…';
    const linked=autoLinks(metadata,body.value,await catalog(),r.id,context.countryId,title.value);
    let content=pack(kind,metadata,linked);
    if(content.length>60000&&metadata.wiki?.blocks.some(b=>b.images?.length)){
      await fitGallery(metadata.wiki,content.length-59000);
      content=pack(kind,metadata,linked);
    }
    if(content.length>60000)fail('La fiche dépasse 60 000 caractères, données comprises.');
    const payload={country:context.countryId,section:dbSection(section),title:title.value,subtitle:subtitle.value,territory:territory.value,body:content,published:true};
      if(file.files.length&&!stored)stored=await upload(file.files[0]);
      payload.media_id=stored||(remove?.checked?null:r.media_id)||null;
      const {data,error}=await client.rpc('codex_save',{payload,entry:r.id||null,expected:r.version||null});
      if(error)throw error;
      discard();dirty=false;window.dispatchEvent(new Event('codex-updated'));await read(data);
    }finally{form.inert=false;}
  });
  actions.append(form.querySelector('button[type=submit]'));
}
window.codexLive=true;
window.openCountryCodex=(data,start)=>{
  context=data;section=({assembly:'politics',heritage:'culture'})[start]||'country';
  title.textContent='Codex · '+data.name;trash=false;offset=0;term='';
  dialog.showModal();browse();
};

function back(){
  const last=trail.pop();
  if(!last)return browse();
  ({section,context,term,offset,trash}=last);
  title.textContent='Codex · '+context.name;
  if(last.world){opened=null;return world(last.world.term,last.world.tag,last.world.page);}
  if(!last.id)return browse();
  read(last.id);
}
async function follow(target,origin){
  if(!leave())return;
  const rev=epoch;
  let q=client.from('codex_entries').select('id,country,section,body').is('deleted_at',null);
  q=/^[a-f0-9-]{36}$/i.test(target)?q.eq('id',target):q.eq('country',context.countryId).eq('title',target);
  const {data,error}=await q.limit(2);
  if(rev!==epoch)return;
  if(!error&&data.length>1)return world(target);
  if(error||data.length!==1){status.textContent=data?.length>1?'Titre ambigu. Utilisez le sélecteur de liens.':'Article indisponible.';return;}
  trail.push({id:opened,section,context,term,offset,trash,world:origin});
  const r=data[0],kind=unpack(r.body).kind;
  if(r.country!==context.countryId)context={countryId:r.country,name:countries().get(r.country)||r.country};
  title.textContent='Codex · '+context.name;
  section=r.section==='history'&&special(kind)?kind:r.section;term='';offset=0;trash=false;
  read(r.id);
}
function inline(host,text,depth=0){
  const source=String(text);
  if(depth>8){host.append(source);return;}
  const token=/\[\[([^|\]\n]+)(?:\|([^\]\n]+))?\]\]|(\*\*|__|\*)([^\n]+?)\3|\{(#[\da-fA-F]{6}|note|citation)\}([^\n]+?)\{\/\}/g;
  let pos=0;
  for(const m of source.matchAll(token)){
    host.append(source.slice(pos,m.index));
    if(m[1])reference(host,m[1].trim(),m[2]||m[1]);
    else{
      const tag=m[3]?({'*':'em','**':'strong','__':'u'})[m[3]]:m[5]==='citation'?'q':m[5]==='note'?'small':'span';
      const node=el(host,tag);
      if(tag==='span')node.style.color=m[5];
      if(tag==='small')node.append(' (');
      inline(node,m[4]||m[6],depth+1);
      if(tag==='small')node.append(')');
    }
    pos=m.index+m[0].length;
  }
  host.append(source.slice(pos));
}

function prose(host,text){
  for(const part of String(text||'').split(/^(?:==[ \t]*)(.+?)[ \t]*==[ \t]*\r?$/gm).entries()){
    const [i,line]=part;
    if(line.trim())inline(el(host,i%2?'h3':'p',null,i%2?'wiki-heading':'cx-prose'),line.trim());
  }
}
async function quickCreate(type,initialName,done){
 const preset=presets.find(p=>p.id===type),country=context.countryId;
 const modal=el(document.body,'dialog',null,'cx-crop');
 modal.addEventListener('close',()=>modal.remove());
 modal.onkeydown=e=>e.stopPropagation();
 el(modal,'h2','Créer · '+preset.name);
 const f=el(modal,'form'),name=field(f,'Nom','text',initialName);name.required=true;
 const birth=type==='person'?field(f,'Date de naissance','date'):null;
 if(birth)birth.max=today();
 const color=type==='party'?field(f,'Couleur','color','#326c64'):null;
 const file=field(f,'Photo facultative','file');file.accept='image/jpeg,image/webp,image/png';
 const message=el(f,'p','La nouvelle fiche sera visible par tous dès sa publication.');
 button(f,'Annuler',()=>modal.close());
 const ok=el(f,'button','Publier et sélectionner');ok.type='submit';
 f.onsubmit=async e=>{
  e.preventDefault();if(!name.value.trim())return;
  f.inert=true;modal.oncancel=e=>e.preventDefault();
  try{
   const list=await catalog();
   if(list.some(x=>x.country===country&&x.title.toLowerCase()===name.value.trim().toLowerCase()))fail('Ce titre existe déjà dans le pays.');
   const model=initial(preset),meta={wiki:model,linkVersion:1};
   if(birth?.value)meta.birth=birth.value;
   if(color)model.partyColor=color.value;
   model.autoTags=[preset.name,context.name+' / '+preset.name];
   if(birth?.value)model.autoTags.push('Naissances / '+birth.value.slice(0,4));
   const photo=file.files.length?await crop(file.files[0]):null;
   if(file.files.length&&!photo)return;
   const media_id=photo?await upload(photo):null;
   const {data,error}=await client.rpc('codex_save',{payload:{title:name.value.trim(),country,section:preset.section,body:pack(birth?'characters':'wiki',meta,''),published:true,media_id}});
   if(error)throw error;
   modal.close();links.clear();window.dispatchEvent(new Event('codex-updated'));
   done({id:data,title:name.value.trim()});
  }catch(err){message.textContent=errorMessage(err);}finally{f.inert=false;modal.oncancel=null;}
 };
 modal.showModal();
}
function toolsForText(form,body){
 const tools=el(form.querySelector('.draft-actions'),'div',null,'cx-writing');
 let active=body,timer,revision=0;
 const rendered=new WeakMap();
 function preview(input){
  if(!input.matches('.edit-lead textarea')||input.closest('.draft-tree,.draft-org,.draft-quote,.draft-refs,.draft-related'))return;
  let view=rendered.get(input);
  if(!view){
   view=el(input.parentElement,'div',null,'cx-written');view.tabIndex=0;
   const enter=()=>{view.hidden=true;input.hidden=false;input.focus();input.dispatchEvent(new Event('resizeText'));};
   view.onclick=enter;view.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();enter();}};
   input.addEventListener('focus',()=>{input.hidden=false;view.hidden=true;});
   rendered.set(input,view);
  }
  view.replaceChildren();prose(view,input.value);
  for(const link of view.querySelectorAll('button'))link.disabled=true;
  view.hidden=!input.value.trim();input.hidden=!view.hidden;
 }
 form.addEventListener('focusout',e=>{
  if(e.target.matches('.edit-lead textarea'))setTimeout(()=>{if(form.isConnected&&document.activeElement!==e.target&&!tools.contains(document.activeElement)&&!form.querySelector('.enc-picker[open]'))preview(e.target);},0);
 });
 for(const input of form.querySelectorAll('.edit-lead textarea'))preview(input);
 const menu=el(form,'div',null,'cx-suggestions');menu.hidden=true;
 const clear=()=>{revision++;clearTimeout(timer);menu.hidden=true;menu.replaceChildren();};
 function replace(text,start=active.selectionStart,end=active.selectionEnd){
  if(!form.contains(active))return clear();
  active.hidden=false;active.setRangeText(text,start,end,'end');
  active.dispatchEvent(new Event('input',{bubbles:true}));active.focus();clear();
 }
 function mention(item,start,end){
  replace('[['+item.id+'|'+item.title.replaceAll(']','')+']]',start,end);
 }
 form.addEventListener('focusin',e=>{
  if(e.target.tagName==='TEXTAREA'){active=e.target;clear();}
  else if(!menu.contains(e.target))clear();
 });
 for(const [label,marks] of [['Gras','**'],['Italique','*'],['Souligner','__']]){
  const b=button(tools,label,()=>{
   const a=active.selectionStart,v=active.value.slice(a,active.selectionEnd)||'Texte';
   replace(marks+v+marks);active.setSelectionRange(a+marks.length,a+marks.length+v.length);
  });
  b.onmousedown=e=>e.preventDefault();
 }
 const format=el(tools,'details',null,'cx-more');el(format,'summary','Plus');
 const color=field(format,'Couleur','color','#145647');
 for(const [label,style] of [['Citation','citation'],['Note','note'],['Appliquer la couleur','']]){
  button(format,label,()=>{
   const value=active.value.slice(active.selectionStart,active.selectionEnd)||'Texte';
   replace('{'+(style||color.value)+'}'+value+'{/}');format.open=false;
  });
 }
 button(tools,'Intertitre',()=>{
  if(active.dataset.singleEnter)return;
  replace('\n== '+(active.value.slice(active.selectionStart,active.selectionEnd)||'Titre')+' ==\n');
 });
 button(tools,'+ Personnage',()=>quickCreate('person','',item=>mention(item,active.selectionStart,active.selectionEnd)));
 body.placeholder='Rédigez votre introduction… Tapez @ pour choisir une fiche.';
 form.addEventListener('keydown',e=>{if(!menu.hidden&&e.key==='Escape'){e.preventDefault();clear();}});
 form.addEventListener('input',e=>{
  clear();
  if(e.target!==active)return;
  const end=active.selectionStart,match=active.value.slice(0,end).match(/(?:^|\s)@([^@\n\[\]]{0,55})$/);
  if(!match)return;
  const start=end-match[1].length-1,n=revision;
  timer=setTimeout(async()=>{
   const query=match[1].trim();
   const {data,error}=await client.from('codex_entries').select('id,title,country,section').eq('published',true).is('deleted_at',null).ilike('title','%'+query+'%').order('title').limit(8);
   if(n!==revision||!active.isConnected||error)return;
   const rect=active.getBoundingClientRect(),base=dialog.getBoundingClientRect();
   dialog.append(menu);menu.hidden=false;
   menu.style.top=Math.max(0,Math.min(base.height-240,rect.bottom-base.top))+'px';
   menu.style.left=Math.max(0,Math.min(base.width-325,rect.left-base.left))+'px';
   for(const item of data)if(item.id!==opened)button(menu,item.title+' · '+item.country,()=>mention(item,start,end));
   button(menu,'+ Créer un personnage',()=>{clear();quickCreate('person',query,item=>mention(item,start,end));});
  },200);
 });
 const observer=new MutationObserver(()=>{if(!form.isConnected){clear();menu.remove();observer.disconnect();}});
 observer.observe(form.parentElement,{childList:true});
}

function linkPicker(form,body){
  toolsForText(form,body);
  const box=el(form.querySelector('.draft-actions'),'details',null,'enc-picker');el(box,'summary','Insérer un lien vers une fiche');
  el(box,'small','Sélectionnez un texte puis choisissez la fiche. Saisie libre possible avec [[Titre|texte]] et == Intertitre == sur une ligne.');
  const search=field(box,'Titre à rechercher dans tous les pays','search');
  const results=el(box,'div');
  let active=body;
  form.addEventListener('focusin',e=>{if(e.target.tagName==='TEXTAREA'||e.target.dataset.linkable){active=e.target;}});
  let serial=0;
  async function find(){
    const n=++serial;
    results.replaceChildren();
    if(!search.value.trim())return;
    const {data,error}=await client.from('codex_entries').select('id,country,title,section').is('deleted_at',null).eq('published',true).ilike('title','%'+search.value.trim()+'%').order('title').limit(20);
    if(n!==serial)return;
    if(error||!data.length){results.textContent=error?'Recherche indisponible.':'Aucune fiche publiée.';return;}
    for(const r of data)button(results,r.title+' · '+r.country+' · '+sections[r.section],()=>{
      if(!form.contains(active))active=body;
      const label=active.value.slice(active.selectionStart,active.selectionEnd)||r.title;
      active.hidden=false;active.setRangeText('[['+r.id+'|'+label.replaceAll(']','')+']]',active.selectionStart,active.selectionEnd,'end');
      dirty=true;box.open=false;active.dispatchEvent(new Event('input',{bubbles:true}));active.focus();
    });
  }
  button(box,'Chercher une fiche',find);
  search.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();if(!e.shiftKey)find();}};
}
async function cabinets(root,country){
  const all=await govt.load(country,true);
  const rows=all.filter((r,i)=>{
    const next=all[i+1]?.config;
    return !next||r.config.government!==next.government||JSON.stringify(r.config.posts)!==JSON.stringify(next.posts);
  });
  if(!rows.length)return;
  el(root,'h3','Compositions publiées');
  const list=el(root,'div'),view=el(root,'div');
  function show(i){
    const r=rows[i];view.replaceChildren();list.hidden=true;
    const bar=el(view,'div',null,'cx-actions');
    button(bar,'Toutes les compositions',()=>{view.replaceChildren();list.hidden=false;});
    if(i+1<rows.length)button(bar,'← Composition précédente',()=>show(i+1));
    if(i)button(bar,'Composition suivante →',()=>show(i-1));
    el(view,'h2',r.config.government||'Gouvernement');
    el(view,'small','Composition du '+dateLabel(r.effective)+' · version '+r.version);
    displayGov(view,n=>govt.show(n,country,'cabinet',{open:publicPerson,version:r,day:i?r.effective:today()}));
  }
  rows.forEach((r,i)=>button(list,(i?'':'En fonction · ')+(r.config.government||'Gouvernement')+' · '+dateLabel(r.effective)+' · v'+r.version,()=>show(i)).className='cx-row');
}
function editor(form,m,id,side){
  if(section==='characters'){
    const birth=field(side,'Date de naissance (RP)','date',m.birth);birth.max=today();
    return ()=>birth.value?{birth:birth.value}:{};
  }
  if(!special(section))return ()=>({});
  const election=section==='elections',fields={};
  const panel=el(side,'aside',null,'poll-summary draft-summary');
  el(panel,'strong',election?'Scrutin':'Gouvernement');
  const info=el(panel,'div',null,'draft-facts');
  for(const [key,label,type] of (election?
    [['date','Date du scrutin','date'],['system','Mode de scrutin'],['registered','Inscrits','number'],['voters','Votants','number'],['seats','Sièges à pourvoir','number'],['before','Avant le scrutin'],['after','Après le scrutin']]:
    [['date','Entrée en fonction','date'],['end','Fin des fonctions','date'],['chief','Chef du gouvernement'],['alliance','Coalition']])){
    const input=fields[key]=field(info,label,type||'multiline',m[key],500);
    if(type==='number')input.min=0;
    if(!type)input.dataset.linkable='1';
  }
  const stats=el(panel,'div');
  const previousBox=el(panel,'details');el(previousBox,'summary',election?'Élection précédente':'Gouvernement précédent');
  const prev=fields.previous=field(previousBox,election?'Élection précédente · titre ou lien':'Gouvernement précédent · titre ou lien','multiline',m.previous,500);
  prev.dataset.linkable='1';
  const pick=el(previousBox,'select');pick.ariaLabel='Choisir la fiche précédente';pick.add(new Option('Choisir parmi les fiches du pays',''));
  pick.onchange=()=>{prev.value=pick.value;dirty=true;};
  client.from('codex_entries').select('id,title').eq('country',context.countryId).eq('section','history').eq('published',true).is('deleted_at',null).like('body','@cx:'+section+':%').order('title').then(({data})=>{
    for(const r of data||[])if(r.id!==id)pick.add(new Option(r.title,'[['+r.id+'|'+r.title+']]'));
  });
  const target=election?panel:form;
  const controls=el(target,'div',null,'cx-actions');
  const help=el(target,'small');
  if(!election)el(form,'h3','Composition','wiki-heading');
  const list=el(target,'div'),summary=el(target,'p');
  if(election)target.append(controls,help);
  const results=el(form,'div',null,'draft-results');
  let frame;
  let parties=[],select,addResult,all,loaded=false;
  const eligible=()=>parties.filter(p=>partyAt(p.wiki,fields.date.value||today()));
  function refresh(){
    if(!election)return;
    const used=new Set(Array.from(list.children,l=>l.partyId));
    const current=select.value;
    select.replaceChildren(new Option('Choisir un parti ou un bulletin',''));
    const available=eligible();
    for(const p of [...available,...ballotOptions]){
      const option=new Option(p.name,p.partyId);option.disabled=used.has(p.partyId);select.add(option);
    }
    select.value=used.has(current)?'':current;
    addResult.disabled=!select.value;
    all.disabled=!available.some(p=>!used.has(p.partyId));
    if(loaded)help.textContent=available.length?
      'Partis publiés et actifs à la date du scrutin. Les votes blancs et nuls sont facultatifs.':
      'Aucun parti actif. Créez et publiez une fiche « Parti politique » dans ce pays. Les votes blancs et nuls restent disponibles.';
    calculate();
  }
  function calculate(){
    const rows=Array.from(list.children,l=>l.values());
    const model={rows,voters:fields.voters.value,registered:fields.registered.value,seats:fields.seats.value};
    const totals=tally(model);
    stats.replaceChildren();participation(stats,model,totals);
    Array.from(list.children).forEach((l,i)=>{
      const r=rows[i];
      if(l.percent){
        l.style.setProperty('--party',r.color);
        l.percent.replaceChildren();
        meter(l.percent,totals.share(r),'Part des exprimés · '+r.name);
      }
    });
    const rest=totals.remaining;
    summary.textContent=model.voters?Math.abs(rest).toLocaleString('fr-FR')+(rest<0?' voix en trop':' voix restantes'):'Les scores sont calculés hors blancs et nuls.';
    summary.className=totals.invalid?'gov-warning':'';
    cancelAnimationFrame(frame);
    frame=requestAnimationFrame(()=>{
      if(!results.isConnected)return;
      results.replaceChildren();
      if(rows.length){article(model,'',null,results,true);for(const b of results.querySelectorAll('button'))b.disabled=true;}
      else el(results,'h3','Résultats','wiki-heading');
    });
  }
  function row(r={},fresh=false){
    const line=el(list,'div',null,election?'poll-card draft-party':'draft-office');
    const inputs={},ballot=election&&ballotOnly(r.partyId);
    line.partyId=r.partyId;line.fresh=fresh;
    if(election)el(line,'strong',r.name);
    const options=election&&!ballot?el(line,'details'):null;
    if(options)el(options,'summary','Couleur et variation');
    const cols=election?
      [...(ballot?[]:[['color','Couleur','color'],['leader','Tête de liste']]),['votes','Voix','number'],...(ballot?[]:[['seats','Sièges','number'],['change','Évolution en sièges','number']])]:
      [['name','Portefeuille'],['leader','Titulaire'],['party','Parti'],['period','Période']];
    for(const [key,label,type] of cols){
      const input=inputs[key]=field(options&&['color','change'].includes(key)?options:line,label,type||'multiline',r[key]??(type==='color'?'#336699':''),500);
      if(!type)input.dataset.linkable='1';
      if(type==='number'&&key!=='change')input.min=0;
      if(key==='votes'){
        if(!ballot)line.percent=el(line,'div',null,'poll-stat');
      }
      if(key==='name')input.required=true;
    }
    if(options)line.append(options);
    line.values=()=>{
      const values=Object.fromEntries(Object.entries(inputs).map(([k,v])=>[k,v.value]));
      if(!election)return values;
      const result={name:r.name,partyId:r.partyId,color:r.color,seats:'',...values};
      if(!fields.voters.value&&r.percent&&!r.partyId)result.percent=r.percent;
      return result;
    };
    button(line,'↑ Monter',()=>{if(line.previousElementSibling){list.insertBefore(line,line.previousElementSibling);dirty=true;}});
    button(line,'Retirer',()=>{line.remove();dirty=true;refresh();});
  }
  (m.rows||[]).forEach(r=>row(r));
  if(!election)button(form,'+ Ajouter un poste',()=>{row();dirty=true;});
  else{
    select=el(controls,'select');select.ariaLabel='Parti ou bulletin';
    select.onchange=()=>addResult.disabled=!select.value;
    addResult=button(controls,'+ Ajouter un résultat',()=>{
      const p=[...eligible(),...ballotOptions].find(p=>p.partyId===select.value);
      if(p){row(p,true);dirty=true;refresh();}
    });
    all=button(controls,'Ajouter tous les partis actifs',()=>{
      const used=new Set(Array.from(list.children,l=>l.partyId));
      for(const p of eligible())if(!used.has(p.partyId))row(p,true);
      dirty=true;refresh();
    });
    const country=context.countryId;
    async function load(){
      retry.disabled=true;loaded=false;help.textContent='Chargement des partis…';
      const next=[];
      try{
        for(let start=0;;start+=50){
          const {data,error}=await client.from('codex_entries').select('id,title,body').eq('country',country).eq('section','politics').eq('published',true).is('deleted_at',null).like('body','@cx:wiki:%').order('title').order('id').range(start,start+49);
          if(error)throw error;
          if(!form.isConnected)return;
          for(const item of data){
            const wiki=unpack(item.body).meta.wiki;
            if(isWiki(wiki)&&wiki.preset==='party')next.push({partyId:item.id,name:item.title,color:partyDetails(wiki).color,wiki});
          }
          if(data.length<50)break;
        }
        parties=next;loaded=true;refresh();
      }catch{help.textContent='Impossible de charger les partis. Réessayez.';}
      finally{retry.disabled=false;}
    }
    const retry=button(controls,'Actualiser les partis',load);
    button(controls,'+ Créer un parti',()=>quickCreate('party','',async item=>{
      await load();select.value=item.id;
      if(select.value){addResult.disabled=false;addResult.click();}
    }));
    list.addEventListener('input',calculate);
    info.addEventListener('input',calculate);fields.date.oninput=refresh;
    refresh();load();
  }
  el(form,'h3',election?'Analyse':'Historique','wiki-heading');
  fields.analysis=field(form,election?'Analyse et conséquences':'Historique et remaniements','textarea',m.analysis,60000);
  fields.analysis.parentElement.className='edit-lead';fields.analysis.placeholder='Rédigez cette section…';
  return (draft=false)=>{
    const values=Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,v.value.trim()]));
    values.rows=Array.from(list.children,x=>x.values());
    if(draft)return values;
    if(election){
      const total=values.rows.reduce((sum,r)=>sum+Number(r.votes||0),0);
      if(values.rows.some(r=>r.votes!==''&&r.votes!=null)&&!values.voters&&(!id||values.rows.some(r=>r.partyId)))fail('Indiquez le nombre de votants pour calculer les pourcentages.');
      if(values.voters&&total>Number(values.voters))fail('La somme des voix dépasse le nombre de votants.');
      for(const line of list.children)if(line.fresh&&!ballotOnly(line.partyId)&&!eligible().some(p=>p.partyId===line.partyId))fail('Un parti ajouté n’est pas actif à la date du scrutin.');
    }
    if(values.end&&values.date>values.end)fail('Vérifiez les dates du gouvernement.');
    if(values.registered&&+values.voters>+values.registered)fail('Plus de votants que d’inscrits.');
    if(values.seats&&values.rows.reduce((s,r)=>s+Number(r.seats||0),0)>+values.seats)fail('Les sièges attribués dépassent le total.');
    return values;
  };
}
function article(m,text,img,host=area,tableOnly=false){
  const election=section==='elections',rows=m.rows||[];
  const page=el(host,'article',null,'wiki-page');
  const number=n=>Number(n).toLocaleString('fr-FR',{maximumFractionDigits:2});
  const totals=tally(m),inconsistent=election&&totals.invalid;
  if(!tableOnly){
  const side=special(section)&&host.closest('.enc-layout')?.querySelector('.enc-side');
  const box=el(side||page,'aside');
  if(election){
    page.classList.add('poll-article');box.className='poll-summary';
    if(side)side.closest('.enc-layout').classList.add('poll-layout');
  }
  el(box,'strong',election?'Scrutin':'Gouvernement');
  if(m.previous){
    const target=String(m.previous).match(/^\[\[([^|\]]+)/)?.[1]||m.previous;
    button(box,election?'← Élection précédente':'← Gouvernement précédent',()=>follow(target)).className='wiki-link';
  }
  if(img)box.append(img);
  const info=el(box,'dl');
  for(const [k,label] of Object.entries({date:election?'Scrutin':'Début',end:'Fin',system:'Mode de scrutin',registered:'Inscrits',voters:'Votants',seats:'Sièges',before:'Avant',after:'Après',chief:'Direction',alliance:'Coalition'})){
    if(!m[k])continue;
    el(info,'dt',label);inline(el(info,'dd'),['date','end'].includes(k)?dateLabel(m[k]):['registered','voters','seats'].includes(k)?number(m[k]):m[k]);
  }
  if(election)participation(box,m,totals);
  if(election&&rows.length)pollSummary(box,info,m,number,inconsistent);
  prose(page,text);
  }
  if(rows.length){
    el(page,'h3',election?'Résultats':'Composition','wiki-heading');
    const wrap=el(page,'div',null,'wiki-scroll'),table=el(wrap,'table');
    const head=el(table,'tr');
    const cols=election?['Liste ou candidat','Tête de liste','Voix','% exprimés','Sièges','+/−']:['Fonction','Titulaire','Parti','Période'];
    const votes=rows.reduce((s,r)=>s+Number(r.votes||0),0),seats=rows.reduce((s,r)=>s+Number(r.seats||0),0);
    const values=rows.map(r=>election?[r.name,r.leader,r.votes&&number(r.votes),shareLabel(totals.share(r)),r.seats,+r.change>0?'+'+r.change:r.change]:[r.name,r.leader,r.party,r.period]);
    const visible=cols.map((_,i)=>values.some(v=>v[i]));
    cols.forEach((c,i)=>{if(visible[i])el(head,'th',c);});
    values.forEach((v,j)=>{
      const tr=el(table,'tr');
      v.forEach((x,i)=>{
        if(!visible[i])return;
        const cell=el(tr,'td');if(!i&&election&&rows[j].partyId&&!ballotOnly(rows[j].partyId))reference(cell,rows[j].partyId,x);else inline(cell,x||'—');
        if(!i&&election&&/^#[a-f0-9]{6}$/i.test(rows[j].color))cell.style.borderLeft='6px solid '+rows[j].color;
        if(election&&i>=2)cell.className='wiki-num';
      });
    });
    if(election&&(votes||seats)){
      const tr=el(table,'tr');
      ['Total','',number(votes),inconsistent?'—':electionPercent(totals.assigned,totals.expressed),number(seats),''].forEach((v,i)=>{if(visible[i])el(tr,'th',v);});
    }
    const size=+m.seats||seats;
    if(election&&seats>0&&size<=5000&&seats<=size){
      const chart=el(page,'div',null,'gov-chart');
      linkedDiagram(chart,{size,name:'Répartition',groups:rows.filter(r=>!ballotOnly(r.partyId)).map(r=>({partyId:r.partyId,name:r.name.replace(/\[\[([^|\]]+)(?:\|([^\]]+))?\]\]/g,(_,a,b)=>b||a),seats:+r.seats,color:r.color}))},'');
      chart.querySelector('.gov-tally')?.remove();
    }
  }
  if(m.analysis){el(page,'h3',election?'Analyse':'Historique','wiki-heading');prose(page,m.analysis);}
}
function lookup(target){
  if(!links.has(target)){
    let q=client.from('codex_entries').select('id,country,title,subtitle,media_id,section').eq('published',true).is('deleted_at',null);
    q=/^[a-f0-9-]{36}$/i.test(target)?q.eq('id',target):q.eq('country',context.countryId).eq('title',target);
    links.set(target,q.limit(2).then(({data,error})=>error?undefined:data.length===1?data[0]:data.length?{multiple:true}:null));
  }
  return links.get(target);
}
function reference(host,target,label){
  const b=button(host,label,()=>follow(target));b.className='wiki-link';
  const tip=el(b,'span',null,'enc-tip');tip.setAttribute('aria-hidden','true');
  const load=()=>lookup(target).then(r=>{
    if(!b.isConnected||r===undefined)return;
    if(!r){
      b.replaceWith(document.createTextNode(label));
    }else if(r.multiple){
      tip.textContent='Plusieurs fiches · Choisir un article';b.onclick=()=>world(target);
    }else tip.textContent=[r.title,r.subtitle,countries().get(r.country)||r.country,sections[r.section]].filter(Boolean).join(' · ');
  });
  b.onfocus=b.onmouseenter=load;
  if(links.size<40&&!host.closest('.page-editor'))load();
}
async function categories(){
 const rev=reset();button(area,'← Retour',browse);el(area,'h2','Catégories du Codex');
 const counts=new Map();
 status.textContent='Chargement des catégories…';
 for(let i=0;;i+=100){
  const {data,error}=await client.from('codex_entries').select('body').eq('published',true).is('deleted_at',null).like('body','@cx:%').order('id').range(i,i+99);
  if(rev!==epoch)return;
  if(error){status.textContent=errorMessage(error);return;}
  for(const entry of data){
   const w=unpack(entry.body).meta.wiki;if(!isWiki(w))continue;
   const keys=new Set();
   for(const name of [...w.tags.split(','),...(Array.isArray(w.autoTags)?w.autoTags:[])]){
    if(typeof name!=='string'||!name.trim())continue;
    const path=name.trim().split(' / ');
    path.forEach((v,j)=>keys.add(path.slice(0,j+1).join(' / ')));
   }
   for(const key of keys)counts.set(key,1+(counts.get(key)||0));
  }
  if(data.length<100)break;
 }
 status.textContent=counts.size+' catégories';
 const grid=el(area,'div',null,'enc-grid'),groups=new Map();
 for(const key of [...counts.keys()].sort((a,b)=>a.localeCompare(b,'fr'))){
   const path=key.split(' / '),root=path[0];
   if(!groups.has(root))groups.set(root,el(grid,'section'));
   const b=button(groups.get(root),path.at(-1)+' ('+counts.get(key)+')',()=>world(key,true));
   b.style.paddingLeft=Math.min(path.length*10,50)+'px';if(path.length>1)b.style.fontWeight='400';
 }
}
async function world(value='',tag=false,page=0){
  if(!leave())return;
  if(opened)trail.push({id:opened,section,context,term,offset,trash});
  opened=null;
  const rev=reset();
  button(area,'← Retour',back);
  el(area,'h2',tag?'Catégorie · '+value:'Recherche mondiale');
  const tools=el(area,'div',null,'cx-actions'),input=el(tools,'input');
  input.type='search';input.value=value;input.placeholder='Titre dans tous les pays';
  button(tools,'Rechercher',()=>world(input.value.trim()));
  input.onkeydown=e=>{if(e.key==='Enter')world(input.value.trim());};
  let query=client.from('codex_entries').select('id,title,country,subtitle,section'+(tag?',body':'')).eq('published',true).is('deleted_at',null);
  if(value)query=query.ilike(tag?'body':'title','%'+value+'%');
  status.textContent='Recherche…';
  let results=[];
  for(let start=tag?0:page*30;;start+=50){
    const {data,error}=await query.order('title').order('id').range(start,start+(tag?49:30));
    if(rev!==epoch)return;
    if(error){status.textContent=errorMessage(error);return;}
    if(!tag){results=data;break;}
    results.push(...data.filter(r=>{
      const w=unpack(r.body).meta.wiki;
      return isWiki(w)&&[...w.tags.split(','),...(Array.isArray(w.autoTags)?w.autoTags:[])].some(t=>typeof t==='string'&&(t.trim()===value||t.trim().startsWith(value+' / ')));
    }));
    if(data.length<50||results.length>page*30+30){results=results.slice(page*30);break;}
  }
  status.textContent=results.length?'Articles publiés':'Aucun résultat';
  const names=countries();
  for(const r of results.slice(0,30)){
    const row=button(area,'',()=>follow(r.id,{term:value,tag,page}));row.className='cx-row';
    el(row,'b',r.title);el(row,'span',[names.get(r.country)||r.country,sections[r.section],r.subtitle].filter(Boolean).join(' · '));
  }
  if(page)button(area,'← Précédent',()=>world(value,tag,page-1));
  if(results.length>30)button(area,'Suivant →',()=>world(value,tag,page+1));
}
async function bilateral(root,country){
  for(let start=0;;start+=40){
    const {data,error}=await client.from('codex_entries').select('id,title,body,country').eq('section','diplomacy').eq('published',true).is('deleted_at',null).like('body','@cx:wiki:%"peer":"'+country+'"%').order('id').range(start,start+39);
    if(error)throw error;
    if(!root.isConnected)return;
    for(const r of data){
      const w=unpack(r.body).meta.wiki;
      if(isWiki(w)&&w.preset==='relations'&&w.peer===country&&country!==r.country)
        button(root,r.title+' · '+(countries().get(r.country)||r.country),()=>follow(r.id)).className='cx-row';
    }
    if(data.length<40)return;
  }
}

const shareLabel=n=>n==null?'':n.toLocaleString('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:2});
function pollDelta(host,n,unit){
  if(!Number.isFinite(n)||Math.abs(n)<0.005)return;
  const delta=el(host,'span',(n>0?'▲ ':'▼ ')+Math.abs(n).toLocaleString('fr-FR',{maximumFractionDigits:2}),n>0?'poll-up':'poll-down');
  delta.title=(n>0?'Gain':'Perte')+' en '+unit;
}
function pollSummary(box,info,m,number,inconsistent){
  const cards=[],totals=tally(m);
  for(const r of m.rows){
    if(ballotOnly(r.partyId)){
      el(info,'dt',r.name);el(info,'dd',r.votes===''?'—':number(r.votes));continue;
    }
    const share=totals.share(r);
    const card=el(box,'section',null,'poll-card');
    const color=globalThis.EcalyptosHex.normalize(r.color)||'#657986';
    card.style.setProperty('--party',color);
    const content=el(card,'div',null,'poll-content');
    const heading=el(content,'div',null,'poll-name'),name=el(heading,'b');
    if(r.partyId)reference(name,r.partyId,r.name);else inline(name,r.name);
    if(r.leader){
      heading.append(' – ');inline(heading,r.leader);
      const target=r.leader.match(/^\[\[([^|\]]+)/)?.[1]||r.leader.trim();
      lookup(target).then(async person=>{
        if(person?.section!=='characters'||!person.media_id||!card.isConnected)return;
        const url=await signedImage(person.media_id);
        if(!card.isConnected)return;
        const photo=el(card,'img',null,'poll-photo');photo.alt=person.title;
        photo.onerror=()=>photo.remove();photo.src=url;card.prepend(photo);
      }).catch(()=>{});
    }
    const votes=el(content,'div',null,'poll-stat');
    el(votes,'span','Voix');el(votes,'span',r.votes==null||r.votes===''?'—':number(r.votes));
    const line=el(content,'div',null,'poll-stat');
    meter(line,share,'Part des exprimés · '+r.name);
    let seats;
    if(r.seats!=null&&r.seats!==''){
      seats=el(content,'div',null,'poll-stat');
      el(seats,'span','Députés élus');el(seats,'span',number(r.seats));
      if(r.change!=='')pollDelta(seats,Number(r.change),'sièges');
    }
    cards.push({r,line,seats,share});
  }
  if(inconsistent)el(box,'small','Le total des voix dépasse les votants. Les pourcentages indiqués proviennent de la fiche d’origine.');
  if(!m.previous||inconsistent)return;
  const target=m.previous.match(/^\[\[([^|\]]+)/)?.[1]||m.previous;
  const country=context.countryId;
  lookup(target).then(async entry=>{
    if(entry?.section!=='history'||entry.country!==country||!box.isConnected)return;
    const {data}=await client.from('codex_entries').select('body').eq('id',entry.id).eq('published',true).is('deleted_at',null).maybeSingle();
    if(!data||!box.isConnected)return;
    const {kind,meta}=unpack(data.body);
    if(kind!=='elections'||!meta.rows)return;
    const prior=tally(meta);
    for(const {r,line,seats,share} of cards){
      const matches=meta.rows.filter(p=>r.partyId&&p.partyId?r.partyId===p.partyId:p.name===r.name);
      if(matches.length!==1)continue;
      const prev=matches[0],old=prior.share(prev);
      if(old!=null&&share!=null)pollDelta(line,share-old,'points de pourcentage');
      if(seats&&!r.change&&prev.seats!=null&&prev.seats!=='')pollDelta(seats,r.seats-prev.seats,'sièges');
    }
  }).catch(()=>{});
}
function meter(host,value,label){
  const bar=el(host,'div',null,'poll-meter');
  if(value!=null&&Number.isFinite(value)){
    bar.setAttribute('role','meter');bar.setAttribute('aria-label',label);
    bar.setAttribute('aria-valuenow',String(value));bar.setAttribute('aria-valuemax','100');
    el(bar,'span',null,'poll-fill').style.width=Math.min(value,100)+'%';
  }
  el(bar,'span',value==null?'—':shareLabel(value)+' %','poll-value');
}
function participation(host,m,t){
  const box=el(host,'div',null,'draft-turnout');
  el(box,'b','Participation');
  meter(box,t.participation,'Participation');
  const line=el(box,'div',null,'poll-stat');
  el(line,'span','Suffrages exprimés');
  el(line,'b',m.voters!==''&&m.voters!=null?t.expressed.toLocaleString('fr-FR'):'—');
}
