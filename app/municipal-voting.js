/* Saisie municipale indépendante des réglages et résultats législatifs. */
(function(root){
  'use strict';
  function mount({engine,getBaseConfig,run,cancel,getResult,download}){
    const doc=root.document,get=id=>doc.getElementById(id),number=new Intl.NumberFormat('fr-FR'),percent=new Intl.NumberFormat('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:2});
    const scoreInputs=new Map(),localInputs=new Map(),provinceInputs=new Map(),storageKey='edgarville-municipal-vote-v1';
    let base=engine.defaults(getBaseConfig());
    function node(tag,attrs,parent,text){const n=doc.createElement(tag);for(const [k,v]of Object.entries(attrs||{}))n.setAttribute(k,v);if(text!==undefined)n.textContent=text;if(parent)parent.append(n);return n;}
    for(const party of engine.PARTIES){
      const row=node('div',{class:'municipal-score-row'},get('municipal-score-inputs')),label=node('label',{for:'municipal-share-'+party.id,title:party.name},row);
      node('i',{class:'party-color',style:'background:'+party.color},label);node('span',{},label,party.short);
      const input=node('input',{id:'municipal-share-'+party.id,type:'number',min:0,max:100,step:'any',required:true,'aria-label':'Score national de '+party.name},row);scoreInputs.set(party.id,input);
      input.addEventListener('input',update);
    }
    function table(prefix,model,inputs){
      const categories=model.categories.filter(c=>c.id!=='province-16'),head=node('tr',{},get(prefix+'-head'));node('th',{},head,'Liste / nuance');
      for(const c of categories)node('th',{},head,c.label);
      for(const p of engine.PARTIES){const row=node('tr',{},get(prefix+'-body'));node('th',{},row,p.short);const map=new Map();
        for(const c of categories){const cell=node('td',{},row),input=node('input',{id:prefix+'-'+p.id+'-'+c.id,type:'number',min:.000001,step:'any',required:true,'aria-label':p.name+' · '+c.label},cell);map.set(c.id,input);input.addEventListener('input',save);}inputs.set(p.id,map);
      }
    }
    const cfg=getBaseConfig();table('municipal-local-affinity',cfg.geographic_model,localInputs);table('municipal-province-affinity',cfg.province_model,provinceInputs);
    const matrix=inputs=>Object.fromEntries([...inputs].map(([id,row])=>[id,Object.fromEntries([...row].map(([category,input])=>[category,Number(input.value)]))]));
    function read(){const raw=get('municipal-vote-seed').value.trim();return {scores:Object.fromEntries([...scoreInputs].map(([id,input])=>[id,Number(input.value)])),seed:raw===''?null:Number(raw),D:Number(get('municipal-poll-precision').value),sampleSize:Number(get('municipal-poll-sample').value),affinities:matrix(localInputs),provinceAffinities:matrix(provinceInputs),coalition_weights:base.coalition_weights};}
    function save(){try{root.localStorage?.setItem(storageKey,JSON.stringify(read()));}catch(_){} }
    function update(){const total=[...scoreInputs.values()].reduce((s,n)=>s+Number(n.value||0),0);get('municipal-score-total').textContent=percent.format(total)+' %';save();}
    function fill(value=base){
      for(const [id,input]of scoreInputs)input.value=value.scores?.[id]??base.scores[id];
      get('municipal-vote-seed').value=value.seed??'';get('municipal-poll-precision').value=value.D??300;get('municipal-poll-sample').value=value.sampleSize??1000;
      for(const [inputs,key]of [[localInputs,'affinities'],[provinceInputs,'provinceAffinities']])for(const [id,row]of inputs)for(const [category,input]of row)input.value=value[key]?.[id]?.[category]??base[key][id][category];
      if(value.coalition_weights)base.coalition_weights=value.coalition_weights;
      get('municipal-coalition-note').textContent='Alliance de la Croix : coefficients pondérés par les scores législatifs de référence ('+Object.entries(base.coalition_weights).map(([id,w])=>id.toUpperCase()+' : '+percent.format(w*100)+' %').join(' · ')+'). DVD, DVG et DVC : 1 par défaut.';update();
    }
    let saved;try{saved=JSON.parse(root.localStorage?.getItem(storageKey)||'null');}catch(_){}fill(saved||base);
    for(const id of ['municipal-vote-seed','municipal-poll-precision','municipal-poll-sample'])get(id).addEventListener('input',save);
    get('municipal-normalize').addEventListener('click',()=>{const weights=[...scoreInputs.values()].map(n=>Number(n.value));try{const total=weights.reduce((a,b)=>a+b,0);if(!(total>0)||weights.some(n=>!Number.isFinite(n)||n<0))throw new Error('Saisissez au moins un score positif.');let rest=10000;const counts=weights.map(n=>Math.floor(n/total*10000)),order=weights.map((_,i)=>i).sort((a,b)=>(weights[b]/total*10000-counts[b])-(weights[a]/total*10000-counts[a])||a-b);rest-=counts.reduce((a,b)=>a+b,0);for(let i=0;i<rest;i++)counts[order[i]]++;[...scoreInputs.values()].forEach((input,i)=>input.value=(counts[i]/100).toFixed(2));update();error('');}catch(e){error(e.message);}});
    get('municipal-reset-affinities').addEventListener('click',()=>{const draft=read();base=engine.defaults(getBaseConfig());fill({...draft,affinities:base.affinities,provinceAffinities:base.provinceAffinities,coalition_weights:base.coalition_weights});});
    get('municipal-vote-form').addEventListener('submit',event=>{event.preventDefault();run(read());});get('municipal-vote-cancel').addEventListener('click',cancel);
    function error(message){get('municipal-vote-error').textContent=message||'';get('municipal-vote-error').hidden=!message;}
    function busy(value){get('municipal-vote-launch').disabled=value;get('municipal-vote-progress').hidden=!value;get('municipal-vote-cancel').hidden=!value;}
    function progress(value){get('municipal-vote-progress').textContent=value;}
    function render(result){get('municipal-vote-results').hidden=!result;get('municipal-empty-state').hidden=Boolean(result);if(!result)return;
      get('municipal-vote-settings').open=false;get('municipal-vote-total').textContent=number.format(result.total_votes)+' voix · '+number.format(result.contests.length)+' communes et villes · agrégations vérifiées';
      const p=result.parameters.participation;get('municipal-participation').textContent=p?percent.format(p.percent)+' % de participation · '+number.format(result.registered)+' inscrits avec candidature':'Participation : '+percent.format(100*result.total_votes/result.registered)+' %';
    }
    get('export-municipal-votes-json').addEventListener('click',()=>{const result=getResult();if(result)download('resultats_municipaux_edgarville.json',JSON.stringify(result),'application/json;charset=utf-8');});
    get('export-municipal-votes-csv').addEventListener('click',()=>{const r=getResult();if(!r)return;const rows=[['Commune','Identifiant','Canton','Province','Liste','Nuance','Voix','Pourcentage','Suffrages']];for(const c of r.contests)c.parties.forEach((p,i)=>rows.push([c.name,c.id,c.canton_id??'',c.province_id??'',p.name,p.orientation??p.short,c.votes[i],c.percentages[i].toFixed(6),c.total_votes]));download('resultats_municipaux_edgarville.csv','\uFEFF'+rows.map(row=>row.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(';')).join('\r\n'),'text/csv;charset=utf-8');});
    return Object.freeze({read,fill,busy,progress,error,render});
  }
  root.EdgarvilleMunicipalVotingUI=Object.freeze({mount});
})(typeof globalThis!=='undefined'?globalThis:this);
