import {groupLabel} from './party-links.mjs';
import {pack,unpack,today,dateLabel,slot,house,group,defaults,totals,valid,slots,serving,career} from './model.mjs';
import './institutions.css';

function add(root,tag,text,cls){
  const n=document.createElement(tag);if(cls)n.className=cls;
  if(text!=null)n.textContent=text;root.append(n);return n;
}
function btn(root,label,fn,cls){
  const b=add(root,'button',label,cls);b.type='button';b.onclick=fn;return b;
}
const fmt=p=>[p.start&&'Du '+dateLabel(p.start),p.end&&'au '+dateLabel(p.end)].filter(Boolean).join(' ');
export function diagram(root,h,coalition,linkParty){
  root.replaceChildren();
  const {assigned,vacant,majority,coalition:total}=totals(h);
  if(!Number.isInteger(h.size)||h.size<1||h.size>5000||h.groups.some(g=>!Number.isInteger(g.seats)||g.seats<0)||vacant<0){
    add(root,'p',vacant<0?'Excédent de '+(-vacant)+' sièges.':'Vérifiez les effectifs (1 à 5 000 sièges).','gov-warning');return;
  }
  const groups=h.groups.filter(g=>g.seats>0);
  if(vacant)groups.push({name:'Vacants',color:'#bec8c6',seats:vacant});
  const {seats,radius}=window.codexArch(h.size);
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 360 185');svg.setAttribute('aria-label',h.name+' · '+h.size+' sièges');svg.setAttribute('role','img');
  function shape(tag,attrs,label){
    const n=document.createElementNS(svg.namespaceURI,tag);
    for(const [key,value] of Object.entries(attrs))n.setAttribute(key,value);
    if(label)n.textContent=label;svg.append(n);return n;
  }
  let pos=0;
  const key=add(root,'div',null,'gov-key');
  for(const g of groups){
    const color=/^#[0-9a-f]{6}$/i.test(g.color)?g.color:'#647774';
    const row=add(key,'div');row.style.borderLeftColor=color;
    const name=add(row,'span'),label=add(name,'span',groupLabel(g.name));
    const dots=[];
    if(g.coalition){row.className='in-power';add(name,'small','Au pouvoir');}
    add(row,'b',g.seats);
    for(let i=0;i<g.seats;i++){
      const s=seats[pos++];const dot=shape('circle',{cx:5+175*s.x,cy:180-175*s.y,r:175*radius,fill:color});
      const t=document.createElementNS(svg.namespaceURI,'title');t.textContent=groupLabel(g.name)+' · '+g.seats;dot.append(t);dots.push(dot);
    }
    if(h.groups.includes(g))linkParty?.(label,g,dots);
  }
  shape('text',{x:180,y:166,'text-anchor':'middle','font-size':28,fill:'#183e39'},String(h.size));
  root.prepend(svg);
  add(root,'p',assigned+' sièges attribués · Majorité absolue à '+majority+' · '+(coalition||'Coalition')+' : '+total+' sièges','gov-tally');
}
export function institutions({client,photo,upload,personBody,partyData,partyLinker}){
  async function load(country,history=false){
    let q=client.from('codex_institutions').select('version,effective,config').eq('country',country).order('version',{ascending:false});
    const rows=[];
    for(let from=0;;from+=50){
      const {data,error}=await q.range(from,history?from+49:0);
      if(error)throw error;
      rows.push(...data);if(!history||data.length<50)break;
    }
    for(const r of rows)if(!valid(r.config))throw Error('Configuration invalide');
    return rows;
  }
  async function persons(country,ids){
    if(ids&&!ids.length)return [];
    const rows=[];
    for(let start=0;;start+=100){
      let q=client.from('codex_entries').select(ids?'id,title,subtitle,body,media_id':'id,title,subtitle,media_id').eq('country',country).eq('section','characters').eq('published',true).is('deleted_at',null).order('title').order('id');
      if(ids)q=q.in('id',ids.slice(start,start+100));else q=q.range(start,start+99);
      const {data,error}=await q;if(error)throw error;rows.push(...data);
      if(ids?start+100>=ids.length:data.length<100)break;
    }
    return rows;
  }
  async function show(root,country,part,{open,hover,version,day=today()}={}){
    const row=version||(await load(country))[0];
    if(!root.isConnected)return;
    if(hover&&part==='politics'){
      const panel=add(root,'div',null,'gov');
      partyData(country).then(({list})=>{
        if(!panel.isConnected||!list.length)return;
        root.append(panel);
        add(panel,'h3','Partis politiques');
        const link=partyLinker(country,panel);
        for(const p of list){
          const line=add(panel,'div',null,'gov-party');line.style.borderColor=p.color;
          link(add(line,'span',p.name),{name:p.name,partyId:p.id},[]);
        }
      }).catch(()=>{});
    }
    if(!row)return;
    const m=row.config;
    const posts=part==='country'?m.posts.filter(p=>p.kind==='state'):slots(m);
    const ids=[...new Set(posts.filter(p=>serving(p,day)).map(p=>p.person))];
    const byId=new Map((await persons(country,ids)).map(p=>[p.id,p]));
    if(!root.isConnected)return;
    root.classList.add('gov');
    function official(p){
      const person=serving(p,day)&&byId.get(p.person);
      if(!person){add(root,'p',p.name+' · '+(serving(p,day)?'Fiche indisponible':'Vacant'),'gov-vacant');return;}
      const role=p.name+' · '+fmt(p);
      if(hover){
        const bio=unpack(person.body);
        const b=hover([person.title,role,bio.meta.wiki||bio.meta.rich?bio.text.replace(/\[\[([^|\]]+)(?:\|([^\]]+))?\]\]/g,(_,a,b)=>b||a):bio.text,''],p.kind==='state'&&part==='country'?'leader':'',root);
        if(person.media_id)photo(person.media_id).then(url=>{const img=new Image();img.src=url;img.alt='';b.prepend(img);b.dataset.photo=url;}).catch(()=>{});
      }else{
        const b=btn(root,'',()=>open(person.id),'gov-person');
        if(person.media_id){const img=add(b,'img');img.alt='';photo(person.media_id).then(url=>img.src=url).catch(()=>img.remove());}
        const span=add(b,'span');add(span,'b',person.title);add(span,'small',role);
      }
    }
    if(part==='country'){
      for(const p of posts)official(p);
      const dl=add(root,'dl');
      for(const f of [{name:'Capitale',value:m.capital},{name:'Régime politique',value:m.regime},{name:'Devise',value:m.motto},{name:'Parlement',value:m.houses.map(h=>h.name+' · '+h.size+' sièges').join(', ')||'Aucune chambre'},...m.fields]){
        if(f.value){add(dl,'dt',f.name);add(dl,'dd',f.value);}
      }
      return;
    }
    if(part==='cabinet'){m.posts.forEach(official);return;}
    const linkParty=partyLinker(country,root);
    for(const h of m.houses){
      add(root,'h3',h.name);
      add(root,'small',[h.type,h.term,h.start&&'Installation le '+dateLabel(h.start),h.years&&'Mandat de '+h.years+' ans'].filter(Boolean).join(' · '));
      diagram(add(root,'div',null,'gov-chart'),h,m.coalition,linkParty);official(h.chair);
    }
    if(!m.houses.length)add(root,'p','Aucune chambre parlementaire.');
    if(m.posts.length)add(root,'h3',m.government||'Gouvernement');
    m.posts.forEach(official);
  }
  async function archive(root,country,open){
    const panel=add(root,'details',null,'gov');
    const label=add(panel,'summary','Archives institutionnelles');
    panel.ontoggle=async()=>{
      if(!panel.open)return;
      panel.ontoggle=null;
      label.textContent='Chargement des archives…';
      try{
        const rows=await load(country,true);
        if(!rows.length){label.textContent='Aucune version archivée';return;}
        label.textContent='Archives institutionnelles · '+rows.length+' versions';
        const select=add(panel,'select');select.ariaLabel='Version des institutions';
        for(const r of rows)select.add(new Option(dateLabel(r.effective)+' · version '+r.version,r.version));
        const area=add(panel,'div');
        select.onchange=()=>{
          area.replaceChildren();const r=rows[select.selectedIndex];
          for(const part of ['country','politics']){
            const box=add(area,'div');
            show(box,country,part,{open,version:r,day:r.effective}).catch(()=>box.textContent='Version indisponible.');
          }
        };
        select.onchange();
      }catch{label.textContent='Archives indisponibles.';}
    };
  }
  async function mandates(root,country,id){
    const rows=await load(country,true);
    const terms=career(rows.reverse(),id,today());
    if(terms.length)add(root,'h3','Mandats et fonctions');
    for(const p of terms)add(root,'p',p.name+' · '+fmt(p)+(p.active?' · En fonction':!p.end?' · À venir':''));
  }
  async function manage(root,country,api){
    const [rows,people,{list:parties}]=await Promise.all([load(country),persons(country),partyData(country)]);
    if(!root.isConnected)return;
    const last=rows[0],m=last?.config||defaults(country),date={value:today()};
    const board=add(root,'form',null,'gov gov-editor');
    let active=0,drag=null;
    const changed=()=>api.dirty(true);
    board.oninput=changed;
    const notice=add(board,'div',null,'gov-warning');notice.setAttribute('role','alert');
    const tools=add(board,'div',null,'gov-tools');
    const nav=add(board,'div',null,'gov-nav');
    const panel=add(board,'div');
    add(board,'small','Les modifications restent locales jusqu’à la publication. La date de composition est celle du calendrier du jeu.');
    btn(board,'Publier les institutions',()=>board.requestSubmit(),'cx-primary');
    function input(host,label,obj,key,type='text',cb=()=>{}){
      const wrap=add(host,'label',label),n=add(wrap,'input');n.type=type;
      if(type==='checkbox')n.checked=obj[key];else n.value=obj[key]??'';
      if(type==='number'){n.min=0;n.max=5000;n.step=1;}
      if(type==='text')n.maxLength=150;
      if(type==='color')globalThis.EcalyptosHex.bind(n);
      n.oninput=()=>{obj[key]=type==='number'?n.valueAsNumber:type==='checkbox'?n.checked:n.value;cb();};
      return n;
    }
    function select(host,label,obj,key,choices,fn){
      const n=add(add(host,'label',label),'select');
      for(const [value,title] of choices)n.add(new Option(title,value));
      n.value=obj[key];n.onchange=()=>{obj[key]=n.value;changed();fn?.();};return n;
    }
    function change(fn){fn();changed();render();}
    function reorder(list,from,to){
      if(to>=0&&to<list.length&&from!==to)change(()=>list.splice(to,0,list.splice(from,1)[0]));
    }
    function item(host,list,obj,kind){
      const box=add(host,'div',null,'gov-card'),bar=add(box,'div',null,'gov-line'),i=list.indexOf(obj);
      const grip=add(bar,'b','⠿ '+kind+' '+(i+1));grip.draggable=true;
      grip.ondragstart=e=>{drag={list,i};e.dataTransfer.setData('text/plain',String(i));};
      grip.ondragend=()=>drag=null;
      box.ondragover=e=>{if(drag?.list===list){e.preventDefault();e.stopPropagation();}};
      box.ondrop=e=>{if(drag?.list===list){e.preventDefault();e.stopPropagation();reorder(list,drag.i,i);drag=null;}};
      btn(bar,'↑',()=>reorder(list,i,i-1)).disabled=!i;
      btn(bar,'↓',()=>reorder(list,i,i+1)).disabled=i===list.length-1;
      btn(bar,'Retirer',()=>{if(confirm('Retirer « '+obj.name+' » de cette composition ?'))change(()=>list.splice(i,1));});
      return box;
    }
    function appointment(host,p){
      const line=add(host,'div',null,'gov-fields');
      input(line,'Intitulé du poste',p,'name');
      if(p.kind!=='chair')select(line,'Fonction',p,'kind',[['state','Chef de l’État'],['head','Chef du gouvernement'],['minister','Ministère'],['other','Autre fonction']]);
      const search=add(add(line,'label','Rechercher un personnage'),'input');search.type='search';search.placeholder='Nom ou fonction';
      const choose=select(line,'Titulaire',p,'person',[],()=>{p.start=p.person?date.value:'';p.end='';render();});
      function choices(){
        choose.replaceChildren(new Option('Poste vacant',''));
        const needle=search.value.toLocaleLowerCase();
        if(p.person&&!people.some(a=>a.id===p.person))choose.add(new Option('Fiche retirée · remplacer',p.person));
        for(const a of people)if(p.person===a.id||(a.title+' '+a.subtitle).toLocaleLowerCase().includes(needle))
          choose.add(new Option([a.title,a.subtitle].filter(Boolean).join(' · '),a.id));
        choose.value=p.person;
      }
      search.oninput=choices;choices();
      if(p.person){
        input(line,'Nomination',p,'start','date');input(line,'Fin facultative',p,'end','date');
        const a=people.find(a=>a.id===p.person);if(a?.media_id){const img=add(line,'img');img.alt=a.title;photo(a.media_id).then(url=>img.src=url).catch(()=>img.remove());}
        btn(host,'Libérer le poste',()=>change(()=>Object.assign(p,{person:'',start:'',end:''})));
      }
      const create=add(host,'details');add(create,'summary','Créer un personnage et le nommer');
      const draft={name:'',bio:''};input(create,'Nom',draft,'name');const bio=add(create,'textarea');bio.placeholder='Biographie';
      const birth=add(create,'input');birth.type='date';birth.max=today();birth.ariaLabel='Date de naissance';birth.before('Date de naissance (RP)');const file=add(create,'input');file.type='file';file.accept='image/png,image/webp,image/jpeg';
      add(create,'small','La fiche sera publique immédiatement. La nomination prendra effet après publication des institutions.');
      btn(create,'Créer et sélectionner',async()=>{
        if(!birth.reportValidity())return;
        if(!draft.name.trim())return warn('Indiquez le nom du personnage.');
        await lock(async()=>{
          const media_id=file.files.length?await upload(file.files[0]):null;
          const {data,error}=await client.rpc('codex_save',{payload:{title:draft.name,body:await personBody(draft.name,birth.value,bio.value,country),section:'characters',country,published:true,media_id}});
          if(error)throw error;
          people.push({id:data,title:draft.name,subtitle:'',media_id});
          change(()=>Object.assign(p,{person:data,start:date.value,end:''}));
        });
      });
    }
    function warn(message){notice.textContent=message;notice.scrollIntoView({block:'nearest'});}
    async function lock(fn){
      api.busy(true);board.inert=true;notice.textContent='';
      try{await fn();}catch(e){warn(e.userMessage||e.message||'Opération impossible.');}
      finally{api.busy(false);board.inert=false;}
    }
    function parliament(h){
      const box=item(panel,m.houses,h,'Chambre');
      const info=add(box,'div',null,'gov-fields');
      for(const [key,label,type] of [['name','Nom'],['type','Type de chambre'],['term','Législature'],['start','Installation','date'],['years','Durée en années','number']])input(info,label,h,key,type);
      input(info,'Nombre de sièges',h,'size','number',()=>draw());
      const preview=add(box,'div',null,'gov-chart');
      const draw=()=>diagram(preview,h,m.coalition);draw();
      if(['edgarville','exandria'].includes(country))btn(box,'Importer la dernière simulation législative',()=>{
        const result=window.codexElection?.(country);
        if(!result)return warn('Terminez d’abord une simulation législative de ce pays dans ce navigateur.');
        if(confirm('Remplacer les groupes et l’effectif par la simulation du '+dateLabel(result.day)+' ?'))change(()=>{
          h.groups=result.groups.map(g=>group(g.name,g.color,g.seats));h.size=result.size;
        });
      });
      for(const g of h.groups){
        const row=item(box,h.groups,g,'Groupe'),fields=add(row,'div',null,'gov-fields');
        input(fields,'Nom',g,'name','text',()=>{delete g.partyId;draw();});input(fields,'Couleur',g,'color','color',draw);
        input(fields,'Sièges',g,'seats','number',draw);input(fields,'Coalition',g,'coalition','checkbox',draw);
      }
      const bar=add(box,'div',null,'gov-line');
      btn(bar,'+ Groupe',()=>change(()=>h.groups.push(group())));
      btn(bar,'+ Indépendants',()=>change(()=>h.groups.push(group('Indépendants','#888888'))));
      if(parties.length)select(bar,'Ajouter un parti',{id:''},'id',[['','Choisir…'],...parties.map(a=>[a.id,a.name])]);
      const pick=bar.querySelector('select');
      if(pick)pick.onchange=()=>{const p=parties.find(a=>a.id===pick.value);if(p)change(()=>h.groups.push({...group(p.name,p.color),partyId:p.id}));};
      add(box,'h3','Présidence');appointment(box,h.chair);
    }
    function render(){
      const old=board.closest('.cx-work').scrollTop;
      panel.replaceChildren();
      [...nav.children].forEach((b,i)=>b.setAttribute('aria-pressed',String(i===active)));
      if(active===0){
        for(const [k,l] of [['regime','Régime politique'],['capital','Capitale'],['motto','Devise'],['government','Nom du gouvernement'],['coalition','Nom de la coalition']])input(panel,l,m,k);
        for(const f of m.fields){const box=item(panel,m.fields,f,'Information');input(box,'Libellé',f,'name');input(box,'Valeur',f,'value');}
        btn(panel,'+ Information personnalisée',()=>change(()=>m.fields.push({name:'',value:''})));
      }else if(active===1){
        add(panel,'p','Choisissez « Poste vacant » pour retirer le titulaire sans supprimer la fonction. Les chefs d’État figurent sur la fiche Pays.');
        for(const p of m.posts)appointment(item(panel,m.posts,p,'Poste'),p);
        btn(panel,'+ Ajouter un poste',()=>change(()=>m.posts.push(slot('Ministre'))));
      }else if(active===2){
        add(panel,'p','Les sièges non attribués restent vacants. Déplacez les groupes avec la poignée ⠿ ou les flèches. Retirez toutes les chambres pour un régime sans parlement.');
        m.houses.forEach(parliament);
        btn(panel,'+ Ajouter une chambre',()=>change(()=>m.houses.push(house())));
      }else{
        add(panel,'p','Créez ou modifiez les fiches Parti politique dans le Codex. Ces fiches alimentent le Parlement et les élections.');
        for(const p of parties){const line=add(panel,'p',p.name,'gov-party');line.style.borderColor=p.color;}
      }
      board.closest('.cx-work').scrollTop=old;
    }
    input(tools,'Date de composition (RP)',date,'value','date');
    add(tools,'small',last?'Version '+last.version+' · '+dateLabel(last.effective):'Première composition');
    for(const [i,name] of ['Pays','Postes et gouvernement','Parlement','Partis'].entries())btn(nav,name,()=>{if(!board.reportValidity())return;active=i;render();board.closest('.cx-work').scrollTop=0;});
    board.onsubmit=e=>{
      e.preventDefault();
      if(!date.value||date.value>today()||date.value<(last?.effective||''))return warn('La date doit se situer entre la dernière version et la date RP actuelle.');
      if(!valid(m)||slots(m).some(p=>p.person&&(p.start>date.value||!people.some(a=>a.id===p.person))))return warn('Vérifiez les intitulés, les titulaires et les sièges. Les nominations doivent précéder ou coïncider avec la date de composition.');
      if(!confirm('Publier cette composition et conserver la précédente dans les archives publiques ?'))return;
      lock(async()=>{
        const {error}=await client.rpc('codex_govern',{nation:country,expected:last?.version||0,day:date.value,model:m});
        if(error)failSave(error);
        api.dirty(false);api.done();
      });
    };
    function failSave(e){throw Error(e.code==='40001'?'Cette composition a changé. Rechargez la version actuelle avant de réessayer.':'Publication impossible. Vérifiez vos droits et les titulaires.');}
    render();
  }
  return {load,show,manage,archive,mandates};
}
