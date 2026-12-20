import {encyclopedia} from './encyclopedia.mjs';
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
const wiki=encyclopedia({el,button,field,inline,prose,diagram,dirty:()=>dirty=true,fail,lookup,photo:signedImage,search:world,countries});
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
function leave(){return !busy&&(!dirty||confirm('Abandonner les modifications en cours ?'));}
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
  return ++epoch;
}
function errorMessage(e){
  if(e.code==='40001')return 'Cette fiche a changé. Copiez votre texte avant de recharger la dernière version.';
  if(e.code==='42501')return 'Votre compte ne dispose pas de cette autorisation.';
  return e.userMessage||'Opération impossible. Vérifiez la connexion et vos droits.';
}
function fail(userMessage){throw {userMessage};}
function field(form,label,type,value='',max=150){
  const wrap=el(form,'label',label);
  const input=el(wrap,type==='textarea'?'textarea':'input');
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
const govt=institutions({client,photo:signedImage,upload});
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
    button(controls,'+ Nouvelle fiche',()=>edit());
  }
  if(canWrite())button(controls,trash?'Fiches actives':'Corbeille',()=>{trash=!trash;offset=0;browse();});
  const search=el(controls,'input');search.type='search';search.placeholder='Rechercher un titre';search.value=term;
  const find=()=>{term=search.value.trim();offset=0;browse();};
  button(controls,'Rechercher',find);button(controls,'Recherche mondiale',()=>world(search.value.trim()));search.onkeydown=e=>{if(e.key==='Enter')find();};
  let query=client.from('codex_entries').select('id,title,subtitle,published,territory').eq('country',context.countryId).eq('section',dbSection(section));
  if(special(section))query=query.like('body','@cx:'+section+':%');
  if(section==='history')query=query.not('body','like','@cx:elections:%').not('body','like','@cx:governments:%');
  query=trash?query.not('deleted_at','is',null):query.is('deleted_at',null);
  if(term)query=query.ilike('title','%'+term+'%');
  status.textContent='Chargement…';
  const {data,error}=await query.order('title').order('id').range(offset,offset+30);
  if(rev!==epoch)return;
  if(error){status.textContent=errorMessage(error);return;}
  status.textContent=(member?.display_name??'Lecture publique')+' · '+(trash?'Corbeille · ':'')+sections[section];
  if(!trash&&!term&&!offset){
    const c=context.countryId;
    if(section==='diplomacy')displayGov(area,n=>bilateral(n,c));
    if(section==='governments')displayGov(area,n=>cabinets(n,c));
    if(['country','politics'].includes(section))displayGov(area,n=>govt.show(n,c,section,{open:publicPerson}));
    if(['history','politics'].includes(section))displayGov(area,n=>govt.archive(n,c,publicPerson));
  }
  if(!data.length)el(area,'p','Aucun article dans cette rubrique.');
  for(const item of data.slice(0,30)){
    const row=button(area,'',()=>read(item.id));row.className='cx-row';
    el(row,'b',item.title);el(row,'span',[item.territory,item.subtitle,item.published?'':'Brouillon'].filter(Boolean).join(' · '));
  }
  if(offset)button(area,'← Précédent',()=>{offset-=30;browse();});
  if(data.length>30)button(area,'Suivant →',()=>{offset+=30;browse();});
}
const storage=client.storage.from('codex-images');
async function signedImage(id){
  const {data,error}=await storage.createSignedUrl(id+'.webp',120);
  if(error)fail('Illustration indisponible.');
  return data.signedUrl;
}
async function read(id){
  opened=id;
  const rev=reset();
  const bar=el(area,'div',null,'cx-actions');
  button(bar,'← Retour',back);
  const {data:r,error}=await client.from('codex_entries').select(member?'*':'id,title,subtitle,territory,body,media_id,version,published').eq('country',context.countryId).eq('section',dbSection(section)).eq('id',id).single();
  if(rev!==epoch)return;
  if(error){status.textContent=errorMessage(error);return;}
  const {meta,text}=unpack(r.body);
  const w=isWiki(meta.wiki)?meta.wiki:null;
  if(canWrite()&&!r.deleted_at)button(bar,'Dupliquer',()=>edit({...r,id:null,version:null,title:('Copie de '+r.title).slice(0,150),published:false,media_id:null},null,true));
  const own=member&&(member.is_admin||r.owner_id===member.user_id);
  if(canWrite()&&(own||(member.world_editor&&r.published&&!r.deleted_at))){
    if(!r.deleted_at&&(!meta.wiki||w))button(bar,'Modifier',()=>edit(r));
    if(own)button(bar,r.deleted_at?'Restaurer':'Corbeille',async()=>{
      if(busy||(!r.deleted_at&&!confirm('Placer cette fiche dans la corbeille ?')))return;
      busy=true;
      try{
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
  else if(!meta.rich)el(area,'p',text,'cx-prose');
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
function templates(){
  reset();button(area,'← Retour',browse);
  wiki.choose(area,p=>{
    section=p.section||(special(section)?'history':section);
    if(!canWrite())return browse();
    edit({},p);
  });
}
function edit(r={},preset=null,copy=false){
  reset();
  button(area,'← Retour',()=>{if(leave())r.id?read(r.id):browse();});
  const form=el(area,'form');
  form.className='page-editor';
  const actions=el(form,'div',null,'draft-actions');
  el(actions,'strong',r.id?'Modifier la fiche':'Nouvelle fiche');
  const title=field(form,'Titre ou nom','text',r.title),subtitle=field(form,'Sous-titre ou fonction','text',r.subtitle,160);
  title.required=true;title.pattern='.*\\S.*';
  title.parentElement.className='edit-title';subtitle.parentElement.className='edit-subtitle';
  title.placeholder='Titre de la page';subtitle.placeholder='Sous-titre ou fonction';
  const territory=field(form,'Région ou ville','text',r.territory);
  const {meta,text}=unpack(r.body);
  const w=preset?initial(preset):isWiki(meta.wiki)?meta.wiki:null;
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
  const rich=!w&&!special(section)?field(main,'Activer les liens et la mise en forme wiki','checkbox',meta.rich||!r.id):null;
  const footer=el(form,'div',null,'draft-footer');
  const blocks=w?wiki.build(footer,w,context.countryId,{main,side,nav,extra,media}):null;
  linkPicker(form,body,rich);
  const resize=input=>{
    if(input.tagName!=='TEXTAREA')return;
    input.style.height='auto';input.style.height=(input.scrollHeight+4)+'px';
  };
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
  file.addEventListener('change',updatePhoto);if(remove)remove.addEventListener('change',updatePhoto);updatePhoto();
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
  const published=field(actions,'Publier pour tous les visiteurs','checkbox',r.published);
  if(r.id&&!member.is_admin&&r.owner_id!==member.user_id)published.disabled=true;
  form.oninput=()=>dirty=true;
  let stored;
  file.onchange=()=>stored=null;
  submit(form,'Enregistrer',async()=>{
    const metadata=collect();
    if(rich?.checked&&(meta.rich||/\[\[|\*|^==/m.test(body.value)))metadata.rich=true;
    if(blocks){
      const model=blocks();
      if(model.death&&metadata.birth&&model.death<metadata.birth)fail('Le décès précède la naissance.');
      if(published.checked)model.log=[...model.log,{version:(r.version||0)+1,date:today(),author:member.display_name||'Joueur',note:model.note}];
      delete model.note;
      metadata.wiki=model;
    }
    const content=pack(!special(section)&&section!=='characters'?'wiki':section,metadata,body.value);
    if(content.length>60000)fail('La fiche dépasse 60 000 caractères, données comprises.');
    const payload={country:context.countryId,section:dbSection(section),title:title.value,subtitle:subtitle.value,territory:territory.value,body:content,published:published.checked};
    form.inert=true;
    try{
      if(file.files.length&&!stored)stored=await upload(file.files[0]);
      payload.media_id=stored||(remove?.checked?null:r.media_id)||null;
      const {data,error}=await client.rpc('codex_save',{payload,entry:r.id||null,expected:r.version||null});
      if(error)throw error;
      dirty=false;window.dispatchEvent(new Event('codex-updated'));await read(data);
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
function inline(host,text){
  let pos=0;
  for(const m of String(text).matchAll(/\[\[([^|\]\n]+)(?:\|([^\]\n]+))?\]\]/g)){
    styled(host,String(text).slice(pos,m.index));
    reference(host,m[1].trim(),m[2]||m[1]);
    pos=m.index+m[0].length;
  }
  styled(host,String(text).slice(pos));
}
function prose(host,text){
  for(const part of String(text||'').split(/^(?:==[ \t]*)(.+?)[ \t]*==[ \t]*\r?$/gm).entries()){
    const [i,line]=part;
    if(line.trim())inline(el(host,i%2?'h3':'p',null,i%2?'wiki-heading':'cx-prose'),line.trim());
  }
}
function linkPicker(form,body,rich){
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
      active.setRangeText('[['+r.id+'|'+label.replaceAll(']','')+']]',active.selectionStart,active.selectionEnd,'end');
      if(rich)rich.checked=true;dirty=true;box.open=false;active.dispatchEvent(new Event('input',{bubbles:true}));active.focus();
    });
  }
  button(box,'Chercher une fiche',find);
  search.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();find();}};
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
    const input=fields[key]=field(info,label,type||'text',m[key],500);
    if(type==='number')input.min=0;
    if(!type)input.dataset.linkable='1';
  }
  const stats=el(panel,'div');
  const previousBox=el(panel,'details');el(previousBox,'summary',election?'Élection précédente':'Gouvernement précédent');
  const prev=fields.previous=field(previousBox,election?'Élection précédente · titre ou lien':'Gouvernement précédent · titre ou lien','text',m.previous,500);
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
      const input=inputs[key]=field(options&&['color','change'].includes(key)?options:line,label,type||'text',r[key]??(type==='color'?'#336699':''),500);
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
    list.addEventListener('input',calculate);
    info.addEventListener('input',calculate);fields.date.oninput=refresh;
    refresh();load();
  }
  el(form,'h3',election?'Analyse':'Historique','wiki-heading');
  fields.analysis=field(form,election?'Analyse et conséquences':'Historique et remaniements','textarea',m.analysis,60000);
  fields.analysis.parentElement.className='edit-lead';fields.analysis.placeholder='Rédigez cette section…';
  return ()=>{
    const values=Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,v.value.trim()]));
    values.rows=Array.from(list.children,x=>x.values());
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
      diagram(chart,{size,name:'Répartition',groups:rows.filter(r=>!ballotOnly(r.partyId)).map(r=>({name:r.name.replace(/\[\[([^|\]]+)(?:\|([^\]]+))?\]\]/g,(_,a,b)=>b||a),seats:+r.seats,color:r.color}))},'');
      chart.querySelector('.gov-tally')?.remove();
    }
  }
  if(m.analysis){el(page,'h3',election?'Analyse':'Historique','wiki-heading');prose(page,m.analysis);}
}
function styled(host,s){
  for(const piece of s.split(/(\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g)){
    if(piece.startsWith('**')&&piece.endsWith('**')&&piece.length>4)el(host,'strong',piece.slice(2,-2));
    else if(piece.startsWith('*')&&piece.endsWith('*')&&piece.length>2)el(host,'em',piece.slice(1,-1));
    else host.append(piece);
  }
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
      b.classList.add('enc-missing');tip.textContent='Aucune fiche publiée';
    }else if(r.multiple){
      tip.textContent='Plusieurs fiches · Choisir un article';b.onclick=()=>world(target);
    }else tip.textContent=[r.title,r.subtitle,countries().get(r.country)||r.country,sections[r.section]].filter(Boolean).join(' · ');
  });
  b.onfocus=b.onmouseenter=load;
  if(links.size<40)load();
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
      return isWiki(w)&&w.tags.split(',').some(t=>t.trim()===value);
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
