/* Exandria: the same single Dirichlet draw and exact-margin allocator as Edgarville. */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./elections.js'),require('./poll-simulation.js'),require('./exandria-districts.js'),require('./exandria-seats.js'),require('./participation.js'));
  else root.ExandriaElections=factory(root.EdgarvilleElections,root.EdgarvillePoll,root.ExandriaDistricts,root.ExandriaSeats,root.ElectionParticipation);
})(typeof globalThis!=='undefined'?globalThis:this,function(engine,poll,districtModel,seatModel,participationModel){
  'use strict';
  const sum=a=>a.reduce((s,v)=>s+v,0),clone=v=>JSON.parse(JSON.stringify(v));
  const flatVariation={regional_amplitudes:[0,0,0],cycles:[1.5,1.25,1.1],local_min:1,local_max:1};
  function leading(votes,ids,ties=votes){if(!sum(votes))return null;let best=0;for(let i=1;i<ids.length;i++)if(votes[i]>votes[best]||votes[i]===votes[best]&&ties[i]>ties[best])best=i;return ids[best];}
  function validateAffinities(value,ids,categories){
    for(const id of ids)for(const category of categories)if(!Number.isFinite(value?.[id]?.[category])||value[id][category]<=0)throw new Error('Coefficient strictement positif requis : '+id+' / '+category+'.');
    return Object.fromEntries(ids.map(id=>[id,Object.fromEntries(categories.map(c=>[c,value[id][c]]))]));
  }
  function registeredVolumes(units,total){
    const ordered=units.slice().sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0),eligible=ordered.filter(u=>u.registered>0).length,reserve=total>=eligible?1:0;
    const weights=ordered.map(u=>u.registered-(u.registered>0?reserve:0)),volumes=engine.targetTotals(weights,total-reserve*eligible).map((v,i)=>v+(ordered[i].registered>0?reserve:0));
    if(volumes.some((v,i)=>v>ordered[i].registered))throw new Error('Un volume de suffrages dépasse les inscrits.');
    return Object.fromEntries(ordered.map((u,i)=>[u.id,volumes[i]]));
  }
  function prepare(config,source,options){
    if(!engine||!poll)throw new Error('Le moteur commun de tirage et de répartition est requis.');
    const ids=config.parties.map(p=>p.id),categories=config.geographic_model.categories.map(c=>c.id);
    if(ids.length<2||new Set(ids).size!==ids.length)throw new Error('Liste de partis invalide.');
    const automatic=options.participation_mode==='random'||(options.totalVotes===undefined||options.totalVotes===null)&&config.default_total_votes===null;
    const participation=automatic?participationModel.draw({country:'exandria',registered:config.total_registered,seed:options.seed}):null;
    const totalVotes=participation?.total_votes??options.totalVotes??config.default_total_votes;
    if(!Number.isSafeInteger(totalVotes)||totalVotes<1)throw new Error('Renseignez un nombre entier positif de suffrages exprimés.');
    const hasRegistered=Number.isSafeInteger(config.total_registered),useRegistered=hasRegistered&&options.electorateRevision!==0;
    if(useRegistered&&totalVotes>config.total_registered)throw new Error('Les suffrages exprimés ne peuvent pas dépasser les '+config.total_registered.toLocaleString('fr-FR')+' inscrits.');
    const scores=options.scores??options.shares??Object.fromEntries(config.parties.map(p=>[p.id,p.default_share??0]));
    const draw=poll.draw({partyIds:ids,scores,sampleSize:options.sampleSize??1000,D:options.D??300,seed:participation?.seed??options.seed??null});
    if(participation)draw.seed_mode=participation.seed_mode;
    const affinities=validateAffinities(options.affinities??config.geographic_model.affinities,ids,categories);
    const regionIds=config.regions.map(r=>r.id),regionAffinities=validateAffinities(options.regionAffinities??config.region_model.affinities,ids,regionIds);
    const regionLookup=new Map(config.regions.map(r=>[r.id,r])),unitsByRegion=new Map(config.regions.map(r=>[r.id,[]])),seen=new Set();
    let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
    const units=source.map(row=>{
      const p=row.properties??row,position=row.geometry?.coordinates??row.position;
      if(seen.has(row.id)||!row.id||!regionLookup.get(p.region_id)?.mapped||!Number.isSafeInteger(p.population)||p.population<0||!categories.includes(p.rurality_category_id)||!Array.isArray(position)||position.length!==2||position.some(v=>!Number.isFinite(v)))throw new Error('Commune électorale invalide : '+row.id+'.');
      seen.add(row.id);x0=Math.min(x0,position[0]);y0=Math.min(y0,position[1]);x1=Math.max(x1,position[0]);y1=Math.max(y1,position[1]);
      const unit={id:row.id,name:p.name,level:'commune',region_id:p.region_id,population:p.population,position:position.slice(),category_id:p.rurality_category_id,rurality_stage:p.rurality_stage};
      if(hasRegistered){if(!Number.isSafeInteger(p.registered)||p.registered<0||p.registered>p.population)throw new Error('Inscrits communaux invalides : '+row.id+'.');unit.registered=p.registered;}
      unitsByRegion.get(unit.region_id).push(unit);return unit;
    });
    if(!units.length||units.length!==config.commune_count)throw new Error('Répertoire communal incomplet.');
    for(const r of config.regions){const list=unitsByRegion.get(r.id);if(r.mapped&&sum(list.map(u=>u.population))!==r.population)throw new Error('Population régionale incohérente : '+r.id+'.');if(!Number.isSafeInteger(r.population)||r.population<1)throw new Error('Population régionale invalide.');}
    if(hasRegistered){for(const r of config.regions)if(!Number.isSafeInteger(r.registered)||r.registered<0||r.registered>r.population||r.mapped&&sum(unitsByRegion.get(r.id).map(u=>u.registered))!==r.registered)throw new Error('Inscrits régionaux incohérents : '+r.id+'.');if(sum(config.regions.map(r=>r.registered))!==config.total_registered)throw new Error('Total national des inscrits incohérent.');}
    const variations=config.geographic_model.variations,frameData=engine.geographicVariations([{id:'frame-min',position:[x0,y0]},{id:'frame-max',position:[x1,y1]}],ids,draw.seed,variations),frame={origin:frameData.origin,lengths:frameData.lengths,phases:frameData.phases};
    const mapped=config.regions.filter(r=>r.mapped),regionalVariation=engine.geographicVariations(mapped,ids,draw.seed,variations,frame),variationById=new Map(mapped.map((r,i)=>[r.id,ids.map((_,j)=>regionalVariation.regional[i][j]*regionalVariation.local[i][j])]));
    // Unmapped regions have no invented coordinates or geographic variation.
    const effective=Object.fromEntries(ids.map((id,j)=>[id,Object.fromEntries(config.regions.map(r=>[r.id,regionAffinities[id][r.id]*(variationById.get(r.id)?.[j]??1)]))]));
    return {config,ids,categories,totalVotes,draw,affinities,regionAffinities,effective,frame,unitsByRegion,units,hasRegistered,useRegistered,participation};
  }
  function* simulateSteps(config,source,options={}){
    const p=prepare(config,source,options),{ids,draw}=p;
    if(p.participation)yield {phase:'participation',participation:p.participation};
    yield {phase:'national_draw',draw_count:1};
    const regional=yield*engine.allocateVotesSteps({parties:ids,shares:draw.percentages,totalVotes:p.totalVotes,
      territoryTotals:p.useRegistered?registeredVolumes(config.regions,p.totalVotes):undefined,
      territories:config.regions.map(r=>({id:r.id,name:r.name,population:r.population,position:r.mapped?r.position:[0,0],category_id:r.id})),
      affinities:p.effective,seed:draw.seed,variations:flatVariation,ipf:config.geographic_model.ipf});
    const targets=new Map(regional.territories.map(r=>[r.id,r])),communes=[],regions=[],exceptions=[],adjustments=[];
    for(let i=0;i<config.regions.length;i++){
      const r=config.regions[i],target=targets.get(r.id);yield {phase:'region',region_id:r.id,completed:i,total:config.regions.length};
      let allocation=null;
      if(r.mapped){allocation=yield*engine.allocateVotesSteps({parties:ids,partyTargets:target.votes,totalVotes:target.total_votes,territories:p.unitsByRegion.get(r.id),territoryTotals:p.useRegistered?registeredVolumes(p.unitsByRegion.get(r.id),target.total_votes):undefined,affinities:p.affinities,seed:draw.seed,variations:config.geographic_model.variations,ipf:config.geographic_model.ipf,regionalFrame:p.frame});
        const registered=new Map(p.unitsByRegion.get(r.id).map(u=>[u.id,u.registered]));
        communes.push(...allocation.territories.map(t=>({id:t.id,name:t.name,level:'commune',region_id:r.id,population:t.population,...(p.hasRegistered?{registered:registered.get(t.id)}:{}),rurality_stage:t.rurality_stage,category_id:t.category_id,votes:t.votes,total_votes:t.total_votes,percentages:t.percentages,winner:t.total_votes?leading(t.votes,ids,regional.targets):null})));adjustments.push({region_id:r.id,...allocation.adjustment});
      }
      const row={id:r.id,name:r.name,level:r.mapped?'region':'unmapped_region',mapped:r.mapped,population:r.population,...(p.hasRegistered?{registered:r.registered}:{}),votes:target.votes.slice(),total_votes:target.total_votes,percentages:target.percentages.slice(),winner:leading(target.votes,ids,regional.targets),commune_count:r.mapped?p.unitsByRegion.get(r.id).length:0};regions.push(row);
      if(!r.mapped)exceptions.push({...row,id:r.id+'-aggregate',region_id:r.id,level:'unmapped_aggregate',rurality_stage:null});
      if(allocation&&allocation.targets.some((v,j)=>v!==target.votes[j]))throw new Error('Enveloppe régionale non conservée.');
    }
    communes.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
    const totals=Array(ids.length).fill(0),regionSums=new Map(regions.map(r=>[r.id,{votes:Array(ids.length).fill(0),total:0}]));
    for(const c of [...communes,...exceptions]){if(c.votes.some(v=>!Number.isSafeInteger(v)||v<0)||sum(c.votes)!==c.total_votes)throw new Error('Voix communales incohérentes.');const parent=regionSums.get(c.region_id);parent.total+=c.total_votes;c.votes.forEach((v,j)=>{totals[j]+=v;parent.votes[j]+=v;});}
    const checks={integer_votes:true,national_targets:totals.every((v,j)=>v===regional.targets[j]),total_votes:sum(totals)===p.totalVotes,regional_targets:regions.every(r=>{const s=regionSums.get(r.id);return s.total===r.total_votes&&s.votes.every((v,j)=>v===r.votes[j]);}),communal_coverage:communes.length===config.commune_count};
    if(p.hasRegistered)checks.registered_total=sum([...communes,...exceptions].map(r=>r.registered))===config.total_registered;
    if(p.useRegistered)checks.votes_within_registered=[...communes,...exceptions,...regions].every(r=>r.total_votes<=r.registered);
    if(Object.values(checks).some(v=>!v))throw new Error('Incohérence de la répartition des voix.');
    const result={country_id:'exandria',party_ids:ids.slice(),total_votes:p.totalVotes,population:sum(config.regions.map(r=>r.population)),...(p.hasRegistered?{registered:config.total_registered}:{}),national:{votes:totals,percentages:totals.map(v=>100*v/p.totalVotes)},regions,communes,exceptions,checks,
      parameters:{seed:draw.seed,seed_mode:draw.seed_mode,poll:poll.publicParameters(draw),affinities:p.affinities,regionAffinities:p.regionAffinities,...(p.participation?{participation:{...p.participation}}:{}),...(p.hasRegistered?{electorate_revision:p.useRegistered?config.electorate_model.revision:0}:{})},
      distribution:{method:'hierarchical_region_municipal_ipf_min_cost',hierarchy:['national','regions','communes'],commune_count:communes.length,unmapped_aggregate_count:exceptions.length,rurality_revision:config.rurality_revision,population_revision:config.municipal_population_revision,affinity_status:options.affinityStatus??config.affinity_status},adjustment:{regions:regional.adjustment,communes:adjustments}};return seatModel.allocate(districtModel.aggregate(result,config),config.seat_model);
  }
  function simulate(config,source,options={}){const iterator=simulateSteps(config,source,options);let step;do{step=iterator.next();}while(!step.done);return step.value;}
  function createNight(final){
    const ids=final.party_ids,k=ids.length,zero=()=>Array(k).fill(0),national=zero(),published=new Map(),buckets=Array.from({length:7},()=>[]);
    const regions=new Map(final.regions.map(r=>[r.id,{id:r.id,name:r.name,level:r.level,mapped:r.mapped,population:r.population,...(r.registered!==undefined?{registered:r.registered}:{}),commune_count:r.commune_count,votes:zero(),total_votes:0,expected_votes:r.total_votes,reported_units:0,expected_units:r.mapped?r.commune_count:1}]));
    const districtCounting=districtModel.createCounting(final,national);
    let state=(final.parameters.seed^0x93ad65f1)>>>0,counted=0,countedVotes=0,batches=0,lastBatch=[],earlyUnlocks=0;
    const random=()=>{state=(state+0x6D2B79F5)>>>0;let t=state;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296;};
    const units=[...final.communes,...final.exceptions],expectedUnits=units.length;
    function publish(unit){districtCounting?.add(unit);published.set(unit.id,unit);counted++;countedVotes+=unit.total_votes;unit.votes.forEach((v,j)=>national[j]+=v);const parent=regions.get(unit.region_id);parent.total_votes+=unit.total_votes;parent.reported_units++;unit.votes.forEach((v,j)=>parent.votes[j]+=v);}
    for(const u of units)if(!u.total_votes)publish(u);else buckets[u.level==='commune'?u.rurality_stage:6].push(u);
    const ordinaryRemaining=()=>sum(buckets.slice(0,6).map(b=>b.length));
    function phase(){const p=countedVotes/final.total_votes,initial=p<.10?5:p<.25?4:p<.50?3:p<.75?2:0;let minimum=initial;while(minimum>0&&!sum(buckets.slice(minimum,6).map(b=>b.length)))minimum--;return {minimum_stage:ordinaryRemaining()?minimum:null,early:minimum<initial,label:!ordinaryRemaining()?'Territoires non cartographiés':minimum===5?'Communes extrêmement rurales':minimum===4?'Communes très rurales et extrêmement rurales':minimum===3?'Communes rurales':minimum===2?'Communes mixtes et rurales':'Communes urbaines et périurbaines'};}
    function status(){return {complete:counted===expectedUnits,counted_units:counted,expected_units:expectedUnits,reported_votes:countedVotes,expected_votes:final.total_votes,counted_percent:100*countedVotes/final.total_votes,batches,phase:phase(),early_unlocks:earlyUnlocks,last_batch:lastBatch.map(u=>({id:u.id,name:u.name,region_id:u.region_id,rurality_stage:u.rurality_stage,total_votes:u.total_votes}))};}
    function step(batchCount=1){if(!Number.isInteger(batchCount)||batchCount<1||batchCount>10000)throw new Error('Nombre de lots invalide.');lastBatch=[];
      for(let b=0;b<batchCount&&counted<expectedUnits;b++){const n=5+Math.floor(random()*6);for(let i=0;i<n&&counted<expectedUnits;i++){
          const rule=phase(),stages=ordinaryRemaining()?Array.from({length:6-rule.minimum_stage},(_,j)=>j+rule.minimum_stage):[6],available=sum(stages.map(s=>buckets[s].length));let pick=Math.floor(random()*available),j=0;while(pick>=buckets[stages[j]].length){pick-=buckets[stages[j]].length;j++;}
          const pool=buckets[stages[j]],unit=pool[pick];pool[pick]=pool.at(-1);pool.pop();if(rule.early)earlyUnlocks++;publish(unit);lastBatch.push(unit);
        }batches++;}
      return status();
    }
    function regionRow(r){return {...r,votes:r.votes.slice(),percentages:r.votes.map(v=>r.total_votes?100*v/r.total_votes:0),winner:leading(r.votes,ids,national),reporting:{complete:r.reported_units===r.expected_units,pending:r.reported_units===0,counted_percent:r.expected_votes?100*r.total_votes/r.expected_votes:100,reported_units:r.reported_units,expected_units:r.expected_units}};}
    function view({includeCommunes=true}={}){const reporting=status(),parameters={seed:final.parameters.seed,seed_mode:final.parameters.seed_mode,poll:clone(final.parameters.poll),affinities:clone(final.parameters.affinities),regionAffinities:clone(final.parameters.regionAffinities),...(final.parameters.participation?{participation:clone(final.parameters.participation)}:{}),...(final.parameters.electorate_revision!==undefined?{electorate_revision:final.parameters.electorate_revision}:{})};const result={country_id:'exandria',party_ids:ids.slice(),population:final.population,...(final.registered!==undefined?{registered:final.registered}:{}),total_votes:countedVotes,expected_votes:final.total_votes,national:{votes:national.slice(),percentages:national.map(v=>countedVotes?100*v/countedVotes:0)},regions:[...regions.values()].map(regionRow),districts:districtCounting?.view()??[],communes:includeCommunes?[...published.values()].filter(u=>u.level==='commune').map(clone):[],exceptions:[...published.values()].filter(u=>u.level==='unmapped_aggregate').map(clone),reporting,parameters,distribution:{...final.distribution},checks:{counted_votes_conserved:sum(national)===countedVotes,regional_aggregations:sum([...regions.values()].map(r=>r.total_votes))===countedVotes,integer_votes:true,...(reporting.complete?final.checks:{})}};return seatModel.allocate(result,final.seat_rules);}
    return Object.freeze({step,status,view,district(id){return seatModel.district(districtCounting?.district(id)??null,{party_ids:ids,national_votes:national,complete:counted===expectedUnits},final.seat_rules);},commune(id){const r=published.get(id);return r?clone(r):null;},region(id){const r=regions.get(id);return r?regionRow(r):null;}});
  }
  return Object.freeze({simulateSteps,simulate,createNight,leading});
});
