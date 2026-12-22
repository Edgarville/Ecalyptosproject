export async function crop(file){
 if(!file||file.size>15000000)throw {userMessage:'Image trop grande (15 Mo maximum).'};
 const source=await createImageBitmap(file);
 const d=document.createElement('dialog');d.className='cx-crop';
 d.innerHTML='<h2>Recadrer la photo</h2><canvas></canvas><label>Format <select><option value="0">Original</option><option value="1">Carré</option><option value=".75">Portrait 3:4</option><option value="1.5">Paysage 3:2</option><option value="1.777778">Panorama 16:9</option></select></label><label>Zoom <input type="range" min="1" max="6" step=".01" value="1"></label><label>Horizontal <input type="range"></label><label>Vertical <input type="range"></label><form method="dialog"><button value="cancel">Annuler</button><button value="full">Image entière</button><button value="ok">Appliquer</button></form>';
 document.body.append(d);
 const canvas=d.querySelector('canvas'),ratio=d.querySelector('select'),[z,x,y]=d.querySelectorAll('input');
 const draw=limit=>{
  const a=+ratio.value||source.width/source.height;
  const w=Math.min(source.width,source.height*a)/z.value,h=w/a;
  const scale=Math.min(1,limit/Math.max(w,h));
  canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
  canvas.getContext('2d').drawImage(source,(source.width-w)*x.value/100,(source.height-h)*y.value/100,w,h,0,0,canvas.width,canvas.height);
 };
 d.oninput=()=>draw(600);
 d.onkeydown=e=>e.stopPropagation();
 try{
  draw(600);d.showModal();await new Promise(resolve=>d.onclose=resolve);
  if(d.returnValue==='full')return file;
  if(d.returnValue!=='ok')return null;
  draw(1600);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',.94));
  if(!blob)throw Error('Échec du recadrage');
  return new File([blob],'photo.webp',{type:blob.type});
 }finally{source.close();d.remove();}
}
export function drafts({form,actions,key,snapshot,restore,el,button,client,uid,resumed}){
 const notice=el(actions,'small','Publication publique');
 const local='cx-draft:'+uid+':'+key;
 let last='',timer,done=false,cloud=true,chain=Promise.resolve();
 const table=()=>client.from('codex_drafts');
 function offer(data){
  if(resumed||!form.isConnected||done||!data)return;
  const bar=el(form,'div',null,'draft-recovery');actions.after(bar);
  el(bar,'span','Brouillon du '+new Date(data.time).toLocaleString('fr-FR')+(data.photo?' · photo à resélectionner':''));
  button(bar,'Reprendre',()=>{if(!last||confirm('Remplacer la saisie actuelle par ce brouillon ?')){restore(data);}});
  button(bar,'Ignorer',()=>bar.remove());
 }
 let saved;
 try{saved=JSON.parse(localStorage.getItem(local));}catch{}
 if(saved)offer(saved);
 async function remote(){
  try{
   const {data,error}=await table().select('content').eq('owner_id',uid).eq('slot',key).maybeSingle();
   if(error)cloud=false;
   else if(data?.content&&(!saved||data.content.time>saved.time))offer(data.content);
  }catch{cloud=false;}
 }
 remote();
 function write(){
  if(done||!form.isConnected)return;
  clearTimeout(timer);timer=null;
  try{
   const data=snapshot(),raw=JSON.stringify(data);
   if(last===raw)return;
   data.time=Date.now();
   localStorage.setItem(local,JSON.stringify(data));last=raw;
   notice.textContent='Brouillon local · '+new Date().toLocaleTimeString('fr-FR')+(data.photo?' · photo à resélectionner':'');
   chain=chain.then(async()=>{
    if(!cloud||done)return;
    const {error}=await table().upsert({owner_id:uid,slot:key,content:data});
    if(error)cloud=false;
    else if(last===raw)notice.textContent=notice.textContent.replace('local','synchronisé');
   }).catch(()=>cloud=false);
  }catch{notice.textContent='Brouillon non sauvegardé';}
 }
 const schedule=()=>{clearTimeout(timer);timer=setTimeout(write,1400);};
 form.addEventListener('input',schedule);
 form.addEventListener('change',schedule);
 form.addEventListener('click',e=>{if(e.target.closest('.draft-block button,.draft-office button,.draft-party button,.cx-actions button'))schedule();});
 const hide=()=>{if(timer&&!done)write();};
 window.addEventListener('pagehide',hide);
 const observer=new MutationObserver(()=>{if(!form.isConnected){clearTimeout(timer);window.removeEventListener('pagehide',hide);observer.disconnect();}});
 observer.observe(form.parentElement,{childList:true});
 form.flushDraft=hide;
 return ()=>{
  done=true;clearTimeout(timer);
  try{localStorage.removeItem(local);}catch{}
  chain.then(async()=>{if(cloud)await table().delete().eq('owner_id',uid).eq('slot',key);}).catch(()=>{});
 };
}
