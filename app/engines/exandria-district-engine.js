/* Municipal votes aggregated into the 173 electoral districts; live seat allocations are recomputed by the seat module. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('./elections.js'));else root.ExandriaDistricts=factory(root.EdgarvilleElections);})(typeof globalThis!=='undefined'?globalThis:this,function(engine){
  'use strict';
  const sum=a=>a.reduce((s,v)=>s+v,0);
  function winner(votes,ids,national){if(!sum(votes))return null;let best=0;for(let j=1;j<ids.length;j++)if(votes[j]>votes[best]||votes[j]===votes[best]&&national[j]>national[best])best=j;return ids[best];}
  function registeredParts(parts,registered,population){
    const den=BigInt(population),rows=parts.map(([number,pop],index)=>{const n=BigInt(pop)*BigInt(registered);return {number,index,value:Number(n/den),remainder:n%den};});
    const left=registered-sum(rows.map(r=>r.value)),order=rows.slice().sort((a,b)=>a.remainder===b.remainder?a.number-b.number:a.remainder>b.remainder?-1:1);for(let i=0;i<left;i++)order[i].value++;return rows.map(r=>r.value);
  }
  function aggregate(result,config){
    const model=config.district_model;if(!model)return result;
    if(model.district_count!==173||model.districts.length!==173)throw new Error('Le découpage d’Exandria doit compter 173 districts.');
    const ids=result.party_ids,zero=()=>ids.map(()=>0),hasRegistered=Number.isSafeInteger(result.registered),lookup=new Map(model.districts.map(r=>[r.number,{...r,level:'district',votes:zero(),total_votes:0,population:0,...(hasRegistered?{registered:0}:{}),expected_units:0}])),assignment=new Map(model.commune_assignments);
    if(assignment.size!==result.communes.length)throw new Error('Couverture communale du découpage incomplète.');
    for(const c of result.communes){const value=assignment.get(c.id),parts=Number.isInteger(value)?[[value,c.population]]:value;if(!Array.isArray(parts)||!parts.length||parts.some(([n,p])=>!lookup.has(n)||!Number.isSafeInteger(p)||p<1)||sum(parts.map(p=>p[1]))!==c.population)throw new Error('Affectation de district invalide : '+c.id);
      const volumes=parts.length===1?[c.total_votes]:engine.targetTotals(parts.map(p=>p[1]),c.total_votes),matrix=parts.length===1?[c.votes]:engine.controlledRound(parts.map((p,i)=>c.votes.map(v=>c.total_votes?v*volumes[i]/c.total_votes:0)),volumes,c.votes).matrix;
      const registrations=hasRegistered?registeredParts(parts,c.registered,c.population):null;
      c.district_parts=parts.map(([number,population],i)=>{const district=lookup.get(number),votes=matrix[i];district.population+=population;if(hasRegistered)district.registered+=registrations[i];district.total_votes+=volumes[i];district.expected_units++;votes.forEach((v,j)=>district.votes[j]+=v);return {district_id:district.id,population,...(hasRegistered?{registered:registrations[i]}:{}),votes,total_votes:volumes[i]};});c.district_id=parts.length===1?lookup.get(parts[0][0]).id:null;
    }
    const districts=[...lookup.values()];for(const d of districts){const reference=model.districts.find(r=>r.id===d.id);if(d.population!==reference.population)throw new Error('Population de district incohérente : '+d.id);if(hasRegistered&&d.registered!==reference.registered)throw new Error('Inscrits de district incohérents : '+d.id);d.percentages=d.votes.map(v=>d.total_votes?100*v/d.total_votes:0);d.winner=winner(d.votes,ids,result.national.votes);}
    const unassigned=result.exceptions.reduce((v,r)=>v.map((n,j)=>n+r.votes[j]),zero()),votes=districts.reduce((v,r)=>v.map((n,j)=>n+r.votes[j]),zero());result.districts=districts;result.checks.districts_exact=ids.every((_,j)=>votes[j]+unassigned[j]===result.national.votes[j]);result.distribution.district_count=173;result.distribution.district_revision=model.version;result.distribution.unmapped_territories_not_assigned=model.unmapped_territories_not_assigned.slice();if(!result.checks.districts_exact)throw new Error('Agrégation des districts incohérente.');return result;
  }
  function createCounting(final,national){
    if(!final.districts)return null;const ids=final.party_ids,lookup=new Map(final.districts.map(d=>[d.id,{...d,votes:ids.map(()=>0),list_seats:ids.map(()=>0),seat_status:"pending",seat_method:"pending",absolute_majority_sweep:false,absolute_majority_winner:null,seats_pending:true,total_votes:0,expected_votes:d.total_votes,reported_units:0}]));
    function add(unit){for(const part of unit.district_parts||[]){const d=lookup.get(part.district_id);if(!d)throw new Error('District de dépouillement inconnu.');d.reported_units++;d.total_votes+=part.total_votes;part.votes.forEach((v,j)=>d.votes[j]+=v);}}
    function row(d){return {...d,votes:d.votes.slice(),percentages:d.votes.map(v=>d.total_votes?100*v/d.total_votes:0),winner:winner(d.votes,ids,national),reporting:{complete:d.reported_units===d.expected_units,pending:d.reported_units===0,counted_percent:d.expected_votes?100*d.total_votes/d.expected_votes:100,reported_units:d.reported_units,expected_units:d.expected_units}};}
    return Object.freeze({add,view(){return [...lookup.values()].map(row);},district(id){const d=lookup.get(id);return d?row(d):null;}});
  }
  return Object.freeze({aggregate,createCounting});
});
