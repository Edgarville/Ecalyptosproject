import {institutions} from './institutions.mjs';
import {createClient} from '@supabase/supabase-js';
import '../app/country-codex.css';
import './live.css';

const client=createClient(CODEX_ENDPOINT,CODEX_KEY,{auth:{persistSession:false,detectSessionInUrl:false}});
const sections={country:'Pays',politics:'Politique',culture:'Culture',history:'Histoire',diplomacy:'Diplomatie',characters:'Personnages'};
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
let opened=null;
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
dialog.onclose=()=>{epoch++;area.replaceChildren();};
function button(host,label,fn){
  const b=el(host,'button',label);b.type='button';b.onclick=fn;return b;
}
function reset(auth=false){
  area.replaceChildren();area.scrollTop=0;status.textContent='';dirty=false;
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
  opened=null;
  const rev=reset();
  const controls=el(area,'div',null,'cx-actions');
  if(member&&(member.is_admin||(member.world_editor?context.countryId!=='edgarville':member.countries.includes(context.countryId))))
    button(controls,'Administrer le pays',administer);
  if(canWrite()&&!trash)button(controls,'+ Nouvelle fiche',()=>edit()).className='cx-primary';
  if(canWrite())button(controls,trash?'Fiches actives':'Corbeille',()=>{trash=!trash;offset=0;browse();});
  const search=el(controls,'input');search.type='search';search.placeholder='Rechercher un titre';search.value=term;
  const find=()=>{term=search.value.trim();offset=0;browse();};
  button(controls,'Rechercher',find);search.onkeydown=e=>{if(e.key==='Enter')find();};
  let query=client.from('codex_entries').select('id,title,subtitle,published,territory').eq('country',context.countryId).eq('section',section);
  query=trash?query.not('deleted_at','is',null):query.is('deleted_at',null);
  if(term)query=query.ilike('title','%'+term+'%');
  status.textContent='Chargement…';
  const {data,error}=await query.order('title').order('id').range(offset,offset+30);
  if(rev!==epoch)return;
  if(error){status.textContent=errorMessage(error);return;}
  status.textContent=(member?.display_name??'Lecture publique')+' · '+(trash?'Corbeille · ':'')+sections[section];
  if(!trash&&!term&&!offset){
    const c=context.countryId;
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
  button(bar,'← Retour',browse);
  const {data:r,error}=await client.from('codex_entries').select(member?'*':'id,title,subtitle,territory,body,media_id,version,published').eq('country',context.countryId).eq('section',section).eq('id',id).single();
  if(rev!==epoch)return;
  if(error){status.textContent=errorMessage(error);return;}
  const own=member&&(member.is_admin||r.owner_id===member.user_id);
  if(canWrite()&&(own||(member.world_editor&&r.published&&!r.deleted_at))){
    if(!r.deleted_at)button(bar,'Modifier',()=>edit(r));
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
  el(area,'p',r.body,'cx-prose');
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
function edit(r={}){
  reset();
  button(area,'← Retour',()=>{if(leave())r.id?read(r.id):browse();});
  const form=el(area,'form');
  el(form,'h2',r.id?'Modifier la fiche':'Nouvelle fiche');
  const title=field(form,'Titre ou nom','text',r.title),subtitle=field(form,'Sous-titre ou fonction','text',r.subtitle,160);
  title.required=true;title.pattern='.*\\S.*';
  const territory=field(form,'Région ou ville','text',r.territory);
  const body=field(form,'Article ou biographie','textarea',r.body,60000);
  const file=field(form,'Illustration facultative','file');file.accept='image/jpeg,image/png,image/webp';
  const remove=r.media_id&&field(form,'Retirer l’image actuelle','checkbox');
  const published=field(form,'Publier pour tous les visiteurs','checkbox',r.published);
  if(r.id&&!member.is_admin&&r.owner_id!==member.user_id)published.disabled=true;
  form.oninput=()=>dirty=true;
  let stored;
  file.onchange=()=>stored=null;
  submit(form,'Enregistrer',async()=>{
    const payload={country:context.countryId,section,title:title.value,subtitle:subtitle.value,territory:territory.value,body:body.value,published:published.checked};
    form.inert=true;
    try{
      if(file.files.length&&!stored)stored=await upload(file.files[0]);
      payload.media_id=stored||(remove?.checked?null:r.media_id)||null;
      const {data,error}=await client.rpc('codex_save',{payload,entry:r.id||null,expected:r.version||null});
      if(error)throw error;
      dirty=false;window.dispatchEvent(new Event('codex-updated'));await read(data);
    }finally{form.inert=false;}
  });
}
window.codexLive=true;
window.openCountryCodex=(data,start)=>{
  context=data;section=({assembly:'politics',heritage:'culture'})[start]||'country';
  title.textContent='Codex · '+data.name;trash=false;offset=0;term='';
  dialog.showModal();browse();
};
