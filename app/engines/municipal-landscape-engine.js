/* Candidatures municipales permanentes, indépendantes des tirages législatifs. */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else root.EdgarvilleMunicipalLandscape=factory();
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const SEED='edgarville-municipales-v1';
  const PARTIES=Object.freeze([
    {id:'alliance-croix',short:'Alliance de la Croix',name:'Alliance de la Croix',color:'#002550',members:['lnr','cdu','ap']},
    {id:'pciv',short:'Plateforme Civique',name:'Plateforme Civique',color:'#F30086'},
    {id:'pcn',short:'PCN',name:'Parti de la Croisade Nationale',color:'#D4AA00'},
    {id:'fnp',short:'FNP',name:'Fédération Nationale Populaire',color:'#0095F1'},
    {id:'ensemble',short:'ENS',name:'Ensemble !',color:'#F1C40F'},
    {id:'harmonie',short:'HE',name:'Harmonie Edgarvilloise',color:'#00FF00'}
  ].map(p=>Object.freeze({...p,...(p.members?{members:Object.freeze(p.members)}:{})})));
  const DIVERS=Object.freeze([
    Object.freeze({short:'DVD',name:'Divers droite',color:'#6B88B5'}),
    Object.freeze({short:'DVG',name:'Divers gauche',color:'#D4778D'}),
    Object.freeze({short:'DVC',name:'Divers centre',color:'#D6AA54'})
  ]);
  const RULES=Object.freeze({
    revision:2,minimum_candidates:2,minimum_policy:'append_divers_preserve_existing',
    seed:SEED,divers_weights:Object.freeze([15,15,25,43,8,2]),divers_weight_total:108,
    divers_orientation:'uniform_DVD_DVG_DVC',rural_stages:Object.freeze([3,4,5]),
    independent_party_draws:true,small_pciv_probability:.2,
    council_rules_implemented:false
  });
  function random(id,key){
    const text=SEED+'|'+id+'|'+key;let h=2166136261;
    for(let i=0;i<text.length;i++)h=Math.imul(h^text.charCodeAt(i),16777619);
    h=Math.imul(h^(h>>>16),0x85ebca6b);h=Math.imul(h^(h>>>13),0xc2b2ae35);
    return ((h^(h>>>16))>>>0)/4294967296;
  }
  function probabilities(population,stage){
    if(!Number.isSafeInteger(population)||population<1||!Number.isInteger(stage)||stage<0||stage>5)throw new Error('Population ou ruralité municipale invalide.');
    const rural=stage>=3;
    if(population>100000)return [1,1,.7,.7,.7,.7];
    if(population>=10000)return [.7,.7,.2,rural?.7:.2,.2,.2];
    return [.2,.2,.05,rural?.35:.05,.05,.05];
  }
  function generateRaw(id,population,stage){
    if(typeof id!=='string'||!id)throw new Error('Identifiant communal requis.');
    let mask=0;probabilities(population,stage).forEach((p,i)=>{if(random(id,'presence:'+PARTIES[i].id)<p)mask|=1<<i;});
    let draw=random(id,'nombre-divers')*RULES.divers_weight_total,count=0;
    for(;count<RULES.divers_weights.length-1;count++){draw-=RULES.divers_weights[count];if(draw<0)break;}
    let divers=0;for(let i=0;i<count;i++)divers+=(1+Math.floor(random(id,'orientation-divers:'+i)*3))*4**i;
    return {mask,divers};
  }
  function candidateCount(mask,divers){let count=0;for(let m=mask;m;m&=m-1)count++;for(let n=divers;n;n=Math.floor(n/4))count++;return count;}
  function ensureMinimum(id,mask,divers){
    let count=parties(mask,divers).length,index=0;for(let n=divers;n;n=Math.floor(n/4))index++;
    while(count<RULES.minimum_candidates){divers+=(1+Math.floor(random(id,'orientation-divers:'+index)*3))*4**index;index++;count++;}
    return {mask,divers};
  }
  function generate(id,population,stage){const raw=generateRaw(id,population,stage);return ensureMinimum(id,raw.mask,raw.divers);}
  function parties(mask,divers){
    if(!Number.isInteger(mask)||mask<0||mask>63||!Number.isInteger(divers)||divers<0||divers>=4**5)throw new Error('Candidatures municipales invalides.');
    const out=PARTIES.filter((_,i)=>mask&(1<<i));
    for(let i=1;divers;i++,divers=Math.floor(divers/4)){
      const code=divers%4;if(!code)throw new Error('Étiquette divers manquante.');
      const p=DIVERS[code-1];out.push(Object.freeze({...p,id:'divers-'+i,short:p.short+' '+i,name:p.name+' · liste '+i,orientation:p.short}));
    }
    return Object.freeze(out);
  }
  function governance(population){
    if(population<2000)return Object.freeze({kind:'bourgmestre_seul',council_members:0,label:'Bourgmestre élu directement · sans conseil municipal'});
    if(population<10000){const n=Math.ceil(population/909);return Object.freeze({kind:'bourgmestre_conseil_designe',council_members:n,label:'Bourgmestre élu directement · conseil désigné de '+n+' membres'});}
    if(population<=100000)return Object.freeze({kind:'scrutin_de_listes',council_members:null,label:'Scrutin de listes · d’Hondt · prime de 50 % · sans seuil'});
    return Object.freeze({kind:'scrutin_de_listes',council_members:null,label:'Scrutin de listes'});
  }
  function create(data){
    if(data?.version!==1||data.seed!==SEED||data.rules?.revision!==RULES.revision)throw new Error('Le paysage municipal permanent est absent ou incompatible. Rechargez la page pour actualiser les candidatures.');
    const index=new Map(),cache=new Map(),searchIndex=[];
    const normalized=text=>String(text).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
    function register(id,row,canton_id,metropolitan=false,district_id=null){
      if(index.has(id))throw new Error('Commune municipale en double : '+id);
      if(candidateCount(row[3],row[4])<RULES.minimum_candidates)throw new Error('Au moins deux candidatures municipales sont requises dans '+id+'.');
      index.set(id,{row,canton_id,metropolitan,district_id});searchIndex.push({id,name:row[0],population:row[1],key:normalized(row[0])});
    }
    for(const [canton,rows] of data.cantons)rows.forEach((row,i)=>register('commune-'+canton.slice(7)+'-'+String(i+1).padStart(3,'0'),row,canton));
    for(const city of data.metropolitan)register(city.id,city.row,null,true,city.district_id);
    if(index.size!==data.summary.contest_count)throw new Error('Le paysage municipal est incomplet.');
    function get(id){
      if(cache.has(id))return cache.get(id);const entry=index.get(id);if(!entry)return null;
      const [name,population,stage,mask,divers]=entry.row,roster=parties(mask,divers),zeros=Object.freeze(roster.map(()=>0));
      const result=Object.freeze({id,name,population,rurality_stage:stage,canton_id:entry.canton_id,metropolitan:entry.metropolitan,district_id:entry.district_id,
        level:'municipal',landscape:true,parties:roster,votes:zeros,percentages:zeros,total_votes:0,winner:null,governance:governance(population)});
      // Only inspected contests are materialized; the saved compact landscape is immutable.
      cache.set(id,result);return result;
    }
    return Object.freeze({get,has:id=>index.has(id),summary:Object.freeze({...data.summary}),rules:RULES,
      search(query,limit=12){const q=normalized(query).trim();if(q.length<2)return [];return searchIndex.filter(r=>r.key.includes(q)).sort((a,b)=>Number(b.key.startsWith(q))-Number(a.key.startsWith(q))||b.population-a.population||a.id.localeCompare(b.id)).slice(0,limit).map(({key,...row})=>row);},
      snapshot:()=>data
    });
  }
  return Object.freeze({SEED,PARTIES,DIVERS,RULES,probabilities,generateRaw,ensureMinimum,generate,parties,governance,create});
});
