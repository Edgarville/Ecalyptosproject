/* Dépouillement progressif : aucune donnée de vote non dépouillée dans view(). */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.EdgarvilleElectionNight=factory();})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const sum=a=>a.reduce((s,v)=>s+v,0);
  function seededRandom(seed){let state=seed>>>0;return ()=>{state=(state+0x6D2B79F5)>>>0;let t=state;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296;};}
  function bureauVolumes(total,seed,minimum=4500,maximum=5000){
    if(!Number.isSafeInteger(total)||total<0||!Number.isSafeInteger(minimum)||minimum<1||!Number.isSafeInteger(maximum)||maximum<minimum)throw new Error('Volume de voix ou bornes de bureau invalides.');
    if(!total)return [];
    const random=seededRandom(seed),least=Math.ceil(total/maximum),most=Math.floor(total/minimum),volumes=[];
    let remaining=total;
    if(least>most){
      // Un très petit scénario peut imposer un reliquat inférieur au minimum.
      while(remaining>=minimum){const volume=minimum+Math.floor(random()*(Math.min(maximum,remaining)-minimum+1));volumes.push(volume);remaining-=volume;}
      if(remaining)volumes.push(remaining);
    }else{
      const count=Math.max(least,Math.min(most,Math.floor(total/((minimum+maximum)/2)+random())));
      for(let left=count;left>0;left--){const lo=Math.max(minimum,remaining-(left-1)*maximum),hi=Math.min(maximum,remaining-(left-1)*minimum),volume=lo+Math.floor(random()*(hi-lo+1));volumes.push(volume);remaining-=volume;}
    }
    // Les contraintes sur le solde ne doivent pas influencer l'ordre des bureaux.
    for(let i=volumes.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[volumes[i],volumes[j]]=[volumes[j],volumes[i]];}
    return volumes;
  }
  function create(final,config,engine){
    const ids=final.party_ids,k=ids.length,zero=()=>Array(k).fill(0),metadata=new Map(config.municipal_electorate.cantons.map(c=>[c.id,c])),chamberSize=config.assembly_size??397;
    let randomState=(final.parameters.seed^0x93ad65f1)>>>0;
    function random(){randomState=(randomState+0x6D2B79F5)>>>0;let t=randomState;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296;}
    const blank=row=>({...row,votes:zero(),total_votes:0,target_votes:row.total_votes,expected_votes:row.total_votes,percentages:zero(),winner:null,reported_units:0,expected_units:0,list_seats:row.list_seats?zero():undefined,district_seats:row.district_seats?zero():undefined});
    const cantons=new Map(final.cantons.map(r=>[r.id,blank(r)])),districts=new Map(final.districts.map(r=>[r.id,blank(r)])),provinces=new Map(final.provinces.map(r=>[r.id,blank(r)]));
    const exceptions=new Map(final.territories.filter(r=>r.level!=='canton').map(r=>[r.id,blank(r)])),compact=new Map(),published=new Map(),dirty=new Set(),buckets=Array.from({length:8},()=>[]),national=zero(),publishedBureaus=[];
    const metropolitan=final.territories.filter(t=>t.level==='metropolitan_district'),unlockFraction=config.metropolitan_election?.unlock_fraction??.8,bureauMinimum=config.metropolitan_election?.bureau_votes_min??4500,bureauMaximum=config.metropolitan_election?.bureau_votes_max??5000;
    let metropolitanBureauCount=0;
    const bureauRow=unit=>({id:unit.id,name:unit.name,level:'metropolitan_bureau',metropolitan_city_id:unit.city_id,metropolitan_city_name:unit.city_name,bureau_number:unit.bureau_number,remainder_bureau:unit.volume<bureauMinimum,district_id:unit.district_id,district_ids:unit.district_parts?.map(p=>p.district_id)??(unit.district_id?[unit.district_id]:[]),province_id:unit.province_id,votes:unit.votes.slice(),total_votes:unit.volume,reporting:{pending:false,complete:true}});
    let countedVotes=0,countedUnits=0,expectedUnits=0,zeroUnits=0,countedCommunes=0,batches=0,lastBatch=[],earlyUnlocks=0;
    const register=(unit)=>{
      expectedUnits++;const parents=[unit.canton_id&&cantons.get(unit.canton_id),provinces.get(unit.province_id),exceptions.get(unit.aggregate_id??unit.id)].filter(Boolean);parents.forEach(r=>r.expected_units++);
      const contributions=unit.district_parts??(unit.district_id?[{district_id:unit.district_id,votes:unit.votes,total_votes:unit.volume}]:[]),districtParents=contributions.map(part=>({parent:districts.get(part.district_id),part}));
      for(const {parent} of districtParents){if(!parent)throw new Error('Circonscription de dépouillement inconnue.');parent.expected_units++;}
      if(!unit.volume){countedUnits++;zeroUnits++;if(unit.canton_id){countedCommunes++;compact.get(unit.canton_id).reported[unit.index]=true;}if(unit.kind==='metropolitan_bureau')publishedBureaus.push(bureauRow(unit));parents.forEach(r=>r.reported_units++);districtParents.forEach(({parent})=>parent.reported_units++);
        if(unit.canton_id&&unit.district_parts?.length>1)compact.get(unit.canton_id).district_parts[unit.index]=unit.district_parts.map(p=>({...p,votes:p.votes.slice()}));return;}
      buckets[unit.kind==='commune'?unit.stage:unit.kind==='metropolitan_bureau'?6:7].push({...unit,parents,districtParents});
    };
    for(const c of final.municipal_results){const n=c.votes.length,partial={canton_id:c.canton_id,aggregation_only:true,district_numbers:c.district_numbers?.slice()??Array(n).fill(null),district_parts:{},party_targets:zero(),total_votes:0,totals:Array(n).fill(0),votes:Array(n).fill(null).map(zero),winners:Array(n).fill(-1),reported:Array(n).fill(false)};compact.set(c.canton_id,partial);dirty.add(c.canton_id);
      const meta=metadata.get(c.canton_id),parent=cantons.get(c.canton_id);if(!meta||meta.categories.length!==n)throw new Error('Catégories communales manquantes pour la soirée.');
      for(let i=0;i<n;i++){const contributions=c.district_parts?.[i]??engine.districtContributions(c.votes[i],meta.populations[i],meta.districts?.[i]??c.district_numbers?.[i],parent.district_id);partial.district_numbers[i]=contributions.length===1?contributions[0].district_number:null;register({id:'commune-'+c.canton_id.slice(7)+'-'+String(i+1).padStart(3,'0'),kind:'commune',stage:meta.categories[i],canton_id:c.canton_id,index:i,district_id:contributions.length===1?contributions[0].district_id:null,district_parts:contributions,province_id:parent.province_id,volume:c.totals[i],votes:c.votes[i],winner:c.winners[i]});}
    }
    for(const t of metropolitan){
      const city=config.metropolitan_election?.cities.find(c=>c.district_id===t.id),cityId=t.metropolitan_city_id??city?.id??t.id,cityName=t.metropolitan_city_name??city?.name??t.name;
      let splitSeed=(final.parameters.seed^0x71b8a4c3)>>>0;for(const character of cityId)splitSeed=Math.imul(splitSeed^character.charCodeAt(0),16777619)>>>0;
      const volumes=bureauVolumes(t.total_votes,splitSeed^0x4f1939d2,bureauMinimum,bureauMaximum);metropolitanBureauCount+=volumes.length;if(!volumes.length)continue;
      const units=volumes.map((volume,i)=>({id:`bureau-${cityId}-${String(i+1).padStart(5,'0')}`,bureau_number:i+1,category_id:'bureau',population:volume,position:t.position})),territoryTotals=Object.fromEntries(units.map((unit,i)=>[unit.id,volumes[i]]));
      const allocation=engine.allocateVotes({parties:ids,partyTargets:t.votes,totalVotes:t.total_votes,territoryTotals,territories:units,affinities:Object.fromEntries(ids.map(id=>[id,{bureau:1}])),seed:splitSeed,variations:{regional_amplitudes:[0,0,0],cycles:[1,1,1],local_min:.85,local_max:1.15}});
      for(const b of allocation.territories)register({id:b.id,name:`${cityName} · Bureau ${b.bureau_number}`,kind:'metropolitan_bureau',city_id:cityId,city_name:cityName,bureau_number:b.bureau_number,aggregate_id:t.id,stage:null,district_id:t.district_id,province_id:t.province_id,volume:b.total_votes,votes:b.votes});
    }
    for(const t of final.territories)if(t.level!=='canton'&&t.level!=='metropolitan_district')register({id:t.id,name:t.name,kind:t.level,stage:null,district_id:t.district_id,province_id:t.province_id,volume:t.total_votes,votes:t.votes});
    const ordinaryRemaining=()=>sum(buckets.slice(0,6).map(b=>b.length)),remaining=()=>sum(buckets.map(b=>b.length));
    function phase(){const p=final.total_votes?countedVotes/final.total_votes:1;let minimum=p<.10?5:p<.25?4:p<.50?3:p<.75?2:0;
      const initial=minimum,ordinary=ordinaryRemaining(),metroEligible=p>=unlockFraction||!ordinary&&!buckets[7].length;
      if(!ordinary)return {minimum_stage:null,metropolitan:metroEligible,threshold:80,early:p<unlockFraction&&metroEligible,label:metroEligible?'Bureaux métropolitains, Vatican et Edgarvillois de l’étranger':'Vatican et Edgarvillois de l’étranger'};
      while(minimum>0&&!sum(buckets.slice(minimum,6).map(b=>b.length)))minimum--;
      return {minimum_stage:minimum,metropolitan:metroEligible,early:minimum<initial,threshold:p<.10?10:p<.25?25:p<.50?50:p<.75?75:80,label:metroEligible?'Communes admissibles et bureaux métropolitains':minimum===5?'Extrêmement rurales':minimum===4?'Très rurales et extrêmement rurales':minimum===3?'Rurales, très rurales et extrêmement rurales':minimum===2?'Zones mixtes et rurales':'Urbaines, périurbaines et communes déjà admissibles'};
    }
    function draw(){const rule=phase(),stages=rule.minimum_stage===null?[]:Array.from({length:6-rule.minimum_stage},(_,i)=>rule.minimum_stage+i);if(rule.metropolitan)stages.push(6);if(!ordinaryRemaining())stages.push(7);
      const available=sum(stages.map(stage=>buckets[stage].length));if(!available)return null;
      let pick=Math.floor(random()*available),index=0;
      while(pick>=buckets[stages[index]].length){pick-=buckets[stages[index]].length;index++;}const stage=stages[index];
      const pool=buckets[stage],unit=pool[pick];pool[pick]=pool[pool.length-1];pool.pop();if(rule.early)earlyUnlocks++;
      unit.votes.forEach((v,j)=>national[j]+=v);countedVotes+=unit.volume;countedUnits++;
      for(const parent of unit.parents){parent.total_votes+=unit.volume;parent.reported_units++;unit.votes.forEach((v,j)=>parent.votes[j]+=v);}
      for(const {parent,part} of unit.districtParents){parent.total_votes+=part.total_votes;parent.reported_units++;part.votes.forEach((v,j)=>parent.votes[j]+=v);}
      if(unit.canton_id){const c=compact.get(unit.canton_id);c.totals[unit.index]=unit.volume;c.votes[unit.index]=unit.votes.slice();c.winners[unit.index]=unit.winner;c.reported[unit.index]=true;if(unit.district_parts?.length>1)c.district_parts[unit.index]=unit.district_parts.map(p=>({...p,votes:p.votes.slice()}));c.total_votes+=unit.volume;unit.votes.forEach((v,j)=>c.party_targets[j]+=v);dirty.add(unit.canton_id);countedCommunes++;}
      if(unit.kind==='metropolitan_bureau')publishedBureaus.push(bureauRow(unit));
      return {id:unit.id,name:unit.name,kind:unit.kind,stage:unit.stage,canton_id:unit.canton_id,city_id:unit.city_id,city_name:unit.city_name,bureau_number:unit.bureau_number,district_id:unit.district_id,district_ids:unit.district_parts?.map(p=>p.district_id)??(unit.district_id?[unit.district_id]:[]),province_id:unit.province_id,votes:unit.votes.slice(),total_votes:unit.volume,minimum_stage:rule.minimum_stage,metropolitan:unit.kind==='metropolitan_bureau'};
    }
    function step(){lastBatch=[];if(!remaining())return status();const n=5+Math.floor(random()*6);for(let i=0;i<n&&remaining();i++){const unit=draw();if(unit)lastBatch.push(unit);}batches++;return status();}
    function status(){return {active:remaining()>0,complete:remaining()===0,reported_votes:countedVotes,expected_votes:final.total_votes,counted_percent:final.total_votes?100*countedVotes/final.total_votes:100,counted_units:countedUnits,expected_units:expectedUnits,counted_communes:countedCommunes,zero_vote_units:zeroUnits,batches,last_batch:lastBatch.map(u=>({...u,votes:u.votes.slice()})),phase:phase(),ordinary_remaining:ordinaryRemaining(),metropolitan_remaining:buckets[6].length,metropolitan_bureaus_counted:publishedBureaus.length,metropolitan_bureaus_total:metropolitanBureauCount,metropolitan_unlock_percent:100*unlockFraction,early_unlocks:earlyUnlocks,metropolitan_vote_percent:final.total_votes?100*sum(metropolitan.map(t=>t.total_votes))/final.total_votes:0};}
    function leading(votes){if(!sum(votes))return null;let best=0;for(let j=1;j<k;j++)if(votes[j]>votes[best]||votes[j]===votes[best]&&(national[j]>national[best]||national[j]===national[best]&&j<best))best=j;return ids[best];}
    const snapshotRow=r=>({...r,list_seats:r.list_seats?zero():undefined,district_seats:r.district_seats?zero():undefined,votes:r.votes.slice(),percentages:r.votes.map(v=>r.total_votes?100*v/r.total_votes:0),winner:leading(r.votes),reporting:{pending:!r.reported_units&&r.expected_units>0,complete:r.reported_units===r.expected_units,reported_units:r.reported_units,expected_units:r.expected_units,counted_percent:r.expected_votes?100*r.total_votes/r.expected_votes:100}});
    function view(){
      const reporting=status(),metropolitan_bureaus=publishedBureaus.map(b=>({...b,votes:b.votes.slice()}));
      if(reporting.complete){const withBureaus=row=>row.metropolitan_city_id?{...row,reporting:snapshotRow(districts.get(row.id)).reporting}:row;return {...final,territories:final.territories.map(withBureaus),districts:final.districts.map(withBureaus),metropolitan_bureaus,distribution:{...final.distribution,territory_count:expectedUnits,metropolitan_bureau_count:metropolitanBureauCount,exception_count:1+(final.foreign_results?.length??0)},reporting:{...reporting,unassigned_seats:0}};}
      for(const id of dirty){const c=compact.get(id);published.set(id,{...c,district_parts:Object.fromEntries(Object.entries(c.district_parts).map(([index,parts])=>[index,parts.map(p=>({...p,votes:p.votes.slice()}))])),party_targets:c.party_targets.slice(),totals:c.totals.slice(),votes:c.votes.slice(),winners:c.winners.slice(),reported:c.reported.slice()});}dirty.clear();
      const C=[...cantons.values()].map(snapshotRow),D=[...districts.values()].map(snapshotRow),P=[...provinces.values()].map(snapshotRow),X=[...exceptions.values()].map(snapshotRow),lookup=new Map(P.map(p=>[p.id,p]));
      const districtSeats=zero(),provincialSeats=zero();
      for(const d of D)if(d.winner){const j=ids.indexOf(d.winner);districtSeats[j]++;lookup.get(d.province_id).district_seats[j]++;}
      for(const p of P)if(p.total_votes){p.list_seats=engine.dhondt(p.votes,p.list_seat_count,national);p.list_seats.forEach((v,j)=>provincialSeats[j]+=v);}
      const foreignResults=X.filter(r=>r.level==='foreign_electorate'),foreignSeats=zero();
      for(const r of foreignResults){r.list_seats=r.total_votes?engine.dhondt(r.votes,r.seat_count,national):zero();r.list_seats.forEach((v,j)=>foreignSeats[j]+=v);}
      const national50=countedVotes?engine.dhondt(national,50,national):zero(),national40=countedVotes?engine.remainder(national,40):zero(),total=ids.map((_,j)=>districtSeats[j]+provincialSeats[j]+national50[j]+national40[j]+foreignSeats[j]);reporting.unassigned_seats=chamberSize-sum(total);reporting.provisional_seats=true;
      const parameters={...final.parameters};if(parameters.poll){delete parameters.shares;const p=parameters.poll;parameters.poll={method:p.method,draw_count:p.draw_count,scores:{...p.scores},sampleSize:p.sampleSize,D:p.D};}
      return {parameters,party_ids:ids,population:final.population,registered:final.registered??final.population,total_votes:countedVotes,expected_votes:final.total_votes,territories:[...C,...X],territories_scope:'counted_canton_aggregates_and_exceptions',metropolitan_bureaus,municipal_results:[...published.values()],cantons:C,districts:D,vatican:X.find(r=>r.level==='vatican'),provinces:P,foreign_results:foreignResults,province_targets:[],foreign_targets:[],national:{votes:national.slice(),percentages:national.map(v=>countedVotes?100*v/countedVotes:0)},seats:{districts:districtSeats,provincial:provincialSeats,national50,national40,foreign:foreignSeats,total,total_count:sum(total),chamber_size:chamberSize,majority:config.majority??199},checks:{counted_votes_conserved:sum(national)===countedVotes,partial_aggregations:true,integer_votes:true},adjustment:{method:'progressive_election_night',iterations:0},distribution:{method:final.distribution.method,elementary_scale:'communes',territory_count:expectedUnits,commune_count:config.municipal_electorate.commune_count,metropolitan_bureau_count:metropolitanBureauCount,exception_count:1+foreignResults.length},reporting};
    }
    return Object.freeze({step,status,view});
  }
  return Object.freeze({create,bureauVolumes});
});
