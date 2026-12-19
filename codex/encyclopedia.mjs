import {partyDetails,families,presets,modules,types,lines,cells,groups,elapsed} from './presets.mjs';
import {today,dateLabel} from './model.mjs';
import './encyclopedia.css';
const hints={
 text:'**Gras**, *italique*, [[Titre|libellé]], == Intertitre ==',
 info:'Une ligne par champ, au format Libellé : valeur. Les champs vides seront masqués.',
 table:'Séparez les colonnes par ; et les lignes par un retour. Première ligne = en-têtes.',
 timeline:'Date ; événement, une ligne par date',
 arch:'Groupe ; sièges ; couleur HEX ; oui si au pouvoir. Exemple CDU ; 118 ; #073A76 ; oui',
 succession:'Fonction ; titulaire ; début AAAA-MM-JJ ; fin facultative ; prédécesseur ; successeur',
 org:'Une personne ou un poste par ligne. Ajoutez un > par niveau hiérarchique.',
 tree:'Une personne par ligne. Ajoutez un > par génération, par exemple > [[Marie]].',
 gallery:'Une ligne par illustration de fiche publiée. Insérez un lien, puis ; légende ; crédit.',
 picture:'Lien vers une fiche illustrée ; légende ; crédit',
 quote:'Citation, puis source sur une seconde ligne',refs:'Une référence ou un lien par ligne',related:'Un lien par ligne'
};
export function encyclopedia({el,button,field,inline,prose,diagram,dirty,fail,lookup,photo,search,countries}){
 function choose(root,accept){
  el(root,'h2','Créer un article');
  const grid=el(root,'div',null,'enc-grid');
  families.forEach((family,i)=>{
   const card=el(grid,'section');el(card,'h3',family);
   for(const p of presets.filter(x=>x.family===i)){
    const b=button(card,p.name,()=>accept(p));
    b.title=p.info.split(';').join(' · ');
   }
  });
 }
 function symbolEditor(form,w){
  const featured=['state','region','city','international','family'].includes(w.preset);
  const panel=el(form,'details',null,'enc-symbol-editor');
  panel.open=featured||!!(w.flag||w.arms);
  el(panel,'summary','Drapeau et armoiries');
  el(panel,'small','PNG, JPEG, WebP ou SVG · 15 Mo maximum par fichier. Les images compressées comptent dans la limite de la fiche.');
  const grid=el(panel,'div',null,'enc-symbols'),values={},pending=new Set();
  for(const [key,label] of Object.entries(symbols)){
   const box=el(grid,'div'),picker=field(box,label,'file');
   picker.accept='image/png,image/jpeg,image/webp,image/svg+xml';
   const image=el(box,'img');image.alt=label;
   const note=el(box,'small');note.setAttribute('role','status');
   let revision=0;
   const remove=button(box,'Retirer',()=>{revision++;pending.delete(key);picker.value='';show(null);dirty();});
   function show(src){
    values[key]=validSymbol(src)?src:undefined;
    image.hidden=remove.hidden=!values[key];
    if(values[key])image.src=src;else image.removeAttribute('src');
    note.textContent=values[key]?src.length.toLocaleString('fr-FR')+' caractères':'';
   }
   show(w[key]);
   picker.onchange=async()=>{
    const file=picker.files[0];if(!file)return;
    const token=++revision;pending.add(key);dirty();note.textContent='Compression…';
    try{
     const src=await compressSymbol(file);
     if(token===revision)show(src);
    }catch(error){
     if(token===revision)note.textContent=error.name==='Error'?error.message:'Image illisible. Essayez un autre fichier.';
    }finally{
     if(token===revision){pending.delete(key);picker.value='';}
    }
   };
  }
  return ()=>{
   if(pending.size)fail('Veuillez attendre la fin de la compression des images.');
   return values;
  };
 }
 function build(form,w,country){
  const collectSymbols=symbolEditor(form,w);
  const tags=field(form,'Catégories et sous-catégories (séparées par des virgules)','text',w.tags,500);
  tags.placeholder='Histoire, Politique / Gouvernements';
  const peer=w.preset==='relations'?el(form,'select'):null;
  if(peer){
   peer.ariaLabel='Second pays';peer.add(new Option('Afficher également dans le portail de…',''));
   for(const [id,name] of countries())if(id!==country)peer.add(new Option(name,id));
   peer.value=w.peer||'';
  }
  let partyFields;
  if(w.preset==='party'){
   const p=partyDetails(w),box=el(form,'div',null,'wiki-fields');
   const color=field(box,'Couleur électorale','color',p.color);
   const start=field(box,'Fondation (RP)','date',p.start);
   const end=field(box,'Dissolution (RP, facultative)','date',p.end);
   el(form,'small','Une fois publiée, cette fiche sera proposée aux scrutins du pays de sa fondation à la veille de sa dissolution. Sans dates, elle sera toujours proposée.');
   partyFields=()=>{
    if(start.value&&end.value&&start.value>=end.value)fail('La dissolution doit suivre la fondation.');
    return {partyColor:color.value,partyStart:start.value,partyEnd:end.value};
   };
  }
  const death=w.preset==='person'?field(form,'Décès (RP, facultatif)','date',w.death):null;
  if(death)death.max=today();
  el(form,'h3','Plan de l’article');
  const list=el(form,'div');
  function add(b,opened=true){
   const box=el(list,'details',null,'enc-edit');box.open=opened;
   const head=el(box,'summary'),controls=el(box,'div',null,'cx-actions');
   const name=field(box,'Intitulé','text',b.name);
   const update=()=>head.textContent=types[b.type]+' · '+(name.value||'Sans titre');
   name.oninput=update;update();
   let data;
   if(b.type==='map'){
    data=el(box,'select');data.ariaLabel='Pays sur la carte';
    for(const [id,label] of countries())data.add(new Option(label,id));
    data.value=b.data||country;
   }else{
    data=field(box,hints[b.type],'textarea',b.data,60000);
    data.placeholder=hints[b.type];
   }
   box.collect=()=>({type:b.type,name:name.value.trim(),data:data.value});
   button(controls,'↑ Monter',()=>{if(box.previousElementSibling){list.insertBefore(box,box.previousElementSibling);dirty();}});
   button(controls,'↓ Descendre',()=>{if(box.nextElementSibling){list.insertBefore(box.nextElementSibling,box);dirty();}});
   button(controls,'Dupliquer',()=>{box.after(add(box.collect()));dirty();});
   button(controls,'Retirer',()=>{if(!data.value||confirm('Retirer ce bloc ?')){box.remove();dirty();}});
   return box;
  }
  w.blocks.forEach(b=>add(b,false));
  const tools=el(form,'div',null,'cx-actions');
  const select=el(tools,'select');select.ariaLabel='Type de bloc';
  for(const [k,v] of Object.entries(types))select.add(new Option(v,k));
  if(w.preset==='person')for(const k of Object.keys(modules))select.add(new Option('Profil · '+k,'profile:'+k));
  button(tools,'+ Ajouter un bloc',()=>{
   const [key,profile]=select.value.split(':');
   const box=add(profile?{type:'info',name:profile,data:modules[profile].split(';').map(k=>k+' : ').join('\n')}:{type:key,name:types[key],data:''});
   dirty();box.querySelector('input').focus();
  });
  const note=field(form,'Résumé de la modification (visible avec la fiche)','text','',200);
  return ()=>{
   const blocks=Array.from(list.children,x=>x.collect());
   for(const b of blocks)if(b.type==='arch'&&b.data.trim()&&!groups(b.data))fail('Vérifiez les sièges et les couleurs du bloc « '+b.name+' ».');
   return {...w,...collectSymbols(),...partyFields?.(),blocks,tags:tags.value,peer:peer?.value||'',death:death?.value||'',note:note.value};
  };
 }
 function render(root,w,text,img,extra){
  const layout=el(root,'div',null,'enc-layout'),nav=el(layout,'nav'),main=el(layout,'article'),side=el(layout,'div',null,'enc-side');
  el(nav,'strong','Sommaire');if(Object.keys(symbols).some(k=>validSymbol(w[k]))){
   const grid=el(side,'div',null,'enc-symbols');
   for(const [key,label] of Object.entries(symbols)){
    if(!validSymbol(w[key]))continue;
    const fig=el(grid,'figure'),icon=el(fig,'img');
    icon.src=w[key];icon.alt=label;el(fig,'figcaption',label);
   }
  }
  side.append(img);
  function heading(host,name){
   if(!name)return;
   const h=el(host,'h3',name,'wiki-heading');
   button(nav,name,()=>h.scrollIntoView({block:'start'}));
  }
  prose(main,text);
  if(w.preset==='party'&&w.partyColor){
   const p=partyDetails(w),dl=el(side,'dl');
   el(dl,'dt','Couleur');el(dl,'dd',p.color).style.borderLeft='12px solid '+p.color;
   for(const [label,date] of [['Fondation',p.start],['Dissolution',p.end]])if(date){el(dl,'dt',label);el(dl,'dd',dateLabel(date));}
  }
  function block(b){
   const data=lines(b.data);
   if(!data.length)return;
   if(b.type==='info'){
    const pairs=data.map(l=>[l.slice(0,l.indexOf(':')),l.slice(l.indexOf(':')+1).trim()]).filter((p,i)=>data[i].indexOf(':')>0&&p[1]);
    if(!pairs.length)return;
    el(side,'strong',b.name);
    const dl=el(side,'dl');
    for(const [k,v] of pairs){el(dl,'dt',k);inline(el(dl,'dd'),v);}
    return;
   }
   heading(main,b.name);
   if(b.type==='text')return prose(main,b.data);
   if(b.type==='quote'){const q=el(main,'blockquote');inline(q,data[0]);if(data[1])inline(el(q,'cite'),data.slice(1).join(' '));return;}
   if(b.type==='arch'){
    const h=groups(b.data);if(h)diagram(el(main,'div',null,'gov-chart'),{...h,name:b.name},'');return;
   }
   if(b.type==='map'){
    const picker=document.querySelector('#index-view select');
    const id=b.data;
    const source=Array.from(document.querySelectorAll('#map [data-atlas-country]')).find(n=>n.dataset.atlasCountry===id);
    if(source?.getBBox){
      const bounds=source.getBBox();
      if(bounds.width&&bounds.height){
        const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
        svg.setAttribute('viewBox',[bounds.x,bounds.y,bounds.width,bounds.height].join(' '));
        svg.setAttribute('class','enc-outline');svg.setAttribute('aria-label',countries().get(id)||id);
        for(const path of source.matches('path')?[source]:source.querySelectorAll('path')){
          const shape=document.createElementNS(ns,'path');shape.setAttribute('d',path.getAttribute('d')||'');
          if(path!==source&&path.hasAttribute('transform'))shape.setAttribute('transform',path.getAttribute('transform'));
          svg.append(shape);
        }
        if(svg.childElementCount)main.append(svg);
      }
    }
    const link=button(main,'Localiser · '+(countries().get(id)||id),()=>{
     if(!picker||!countries().has(id))return;
     root.closest('dialog').close();picker.value=id;picker.dispatchEvent(new Event('change'));
    });
    link.className='enc-map';return;
   }
   if(['gallery','picture'].includes(b.type)){
    const gallery=el(main,'div',null,'enc-gallery');
    for(const l of data.slice(0,b.type==='picture'?1:50)){
     const [ref,caption,credit]=cells(l),fig=el(gallery,'figure'),image=el(fig,'img');
     image.hidden=true;image.alt=caption||'';
     inline(el(fig,'figcaption'),caption||ref);if(credit)el(fig,'small',credit);
     const target=ref.match(/^\[\[([^|\]]+)/)?.[1]||ref;
     lookup(target).then(r=>r?.media_id?photo(r.media_id):null).then(url=>{if(url){image.src=url;image.hidden=false;}else el(fig,'small','Illustration indisponible');}).catch(()=>el(fig,'small','Illustration indisponible'));
    }return;
   }
   if(['table','timeline','succession'].includes(b.type)){
    const rows=data.map(cells);
    if(b.type==='timeline')rows.unshift(['Date','Événement']);
    if(b.type==='succession'){
     for(const r of rows){
      const duration=elapsed(r[2],r[3]||today());
      r[6]=duration;
     }
     rows.unshift(['Fonction','Titulaire','Début','Fin','Prédécesseur','Successeur','Durée']);
    }
    const table=el(el(main,'div',null,'wiki-scroll'),'table');
    rows.forEach((r,i)=>{const tr=el(table,'tr');for(const v of r)inline(el(tr,i?'td':'th'),v||'—');});return;
   }
   const list=el(main,b.type==='refs'?'ol':'ul',null,'enc-'+b.type);
   for(const line of data){
    const li=el(list,'li'),level=['org','tree'].includes(b.type)?line.match(/^>*/)[0].length:0;
    li.style.marginLeft=Math.min(level,10)*1.15+'em';inline(li,line.slice(level).trim());
   }
  }
  const split=w.blocks.findIndex(b=>['Conséquences','Fin du gouvernement'].includes(b.name));
  w.blocks.forEach((b,i)=>{if(i===split)extra?.(main);block(b);});
  if(split<0)extra?.(main);
  if(!nav.querySelector('button'))nav.hidden=true;
  const foot=el(main,'div',null,'cx-actions enc-tags');
  for(const tag of w.tags.split(',').map(t=>t.trim()).filter(Boolean))button(foot,tag,()=>search(tag,true));
  const log=el(main,'details');el(log,'summary','Historique éditorial');
  for(const a of [...w.log].reverse())if(a)el(log,'p',['v'+a.version,dateLabel(a.date),a.author,a.note].filter(Boolean).join(' · '));
 }
 return {choose,build,render};
}
const symbols={flag:'Drapeau',arms:'Armoiries'};
const validSymbol=src=>typeof src==='string'&&src.length<=14000&&/^data:image\/webp;base64,[a-zA-Z0-9+/]+=*$/.test(src);
async function compressSymbol(file){
 if(file.size>15000000)throw Error('Choisissez une image de moins de 15 Mo.');
 if(!['image/png','image/jpeg','image/webp','image/svg+xml'].includes(file.type))throw Error('Formats acceptés : PNG, JPEG, WebP et SVG.');
 const url=URL.createObjectURL(file);
 try{
  const image=new Image();image.src=url;
  await image.decode();
  const width=image.naturalWidth,height=image.naturalHeight;
  if(!width||!height)throw Error('Dimensions invalides.');
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  for(const [limit,quality] of [[640,.96],[480,.9],[360,.85],[280,.8],[220,.76],[160,.65],[120,.55]]){
   const scale=Math.min(1,limit/Math.max(width,height));
   canvas.width=Math.max(1,Math.round(width*scale));canvas.height=Math.max(1,Math.round(height*scale));
   ctx.imageSmoothingQuality='high';
   ctx.drawImage(image,0,0,canvas.width,canvas.height);
   const src=canvas.toDataURL('image/webp',quality);
   if(validSymbol(src))return src;
  }
  throw Error('Image trop complexe. Essayez un fichier plus petit.');
 }finally{URL.revokeObjectURL(url);}
}
