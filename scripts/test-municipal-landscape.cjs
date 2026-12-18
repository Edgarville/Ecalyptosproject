'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),model=require(path.join(root,'app/engines/municipal-landscape-engine.js'));
const context={window:{}};vm.runInNewContext(fs.readFileSync(path.join(root,'app/municipal-landscape-data.js'),'utf8'),context);
const data=JSON.parse(JSON.stringify(context.window.EdgarvilleMunicipalLandscapeData)),landscape=model.create(data);
assert.deepEqual(model.probabilities(9999,0),[.2,.2,.05,.05,.05,.05]);
assert.deepEqual(model.probabilities(10000,0),[.7,.7,.2,.2,.2,.2]);
assert.deepEqual(model.probabilities(100000,0),[.7,.7,.2,.2,.2,.2]);
assert.deepEqual(model.probabilities(100001,0),[1,1,.7,.7,.7,.7]);
for(const stage of [3,4,5]){assert.equal(model.probabilities(9999,stage)[3],.35);assert.equal(model.probabilities(10000,stage)[3],.7);}
assert.equal(model.governance(1999).council_members,0);
assert.equal(model.governance(2000).council_members,3);
assert.equal(model.governance(9090).council_members,10);
assert.equal(model.governance(9091).council_members,11);
assert.equal(model.governance(9999).council_members,11);
assert.equal(model.governance(10000).kind,'scrutin_de_listes');
const source=JSON.parse(fs.readFileSync(path.join(root,'electorat_communal.json'),'utf8'));
const sourceByCanton=new Map(source.cantons.map(c=>[c.id,c]));
const buckets=new Map(),diversCounts=[0,0,0,0,0,0],rawDiversCounts=[0,0,0,0,0,0];let total=0,population=0,candidatures=0,empty=0;
const fingerprint=JSON.stringify(data);
for(const [canton,rows] of data.cantons){
  const ref=sourceByCanton.get(canton);assert.equal(rows.length,ref.populations.length);
  rows.forEach((row,i)=>{
    assert.equal(row[1],ref.populations[i]);assert.equal(row[2],ref.categories[i]);
    check('commune-'+canton.slice(7)+'-'+String(i+1).padStart(3,'0'),row);
  });
}
for(const city of data.metropolitan){check(city.id,city.row);assert.equal(city.row[2],0);}
function check(id,row){
  const [name,pop,stage,mask,divers]=row,contest=landscape.get(id),generated=model.generate(id,pop,stage);
  assert.equal(generated.mask,mask);assert.equal(generated.divers,divers);
  assert.equal(contest.name,name);assert.equal(contest.population,pop);assert.equal(contest.rurality_stage,stage);
  assert.equal(contest.winner,null);assert.equal(contest.total_votes,0);assert(contest.votes.every(v=>v===0));assert(contest.percentages.every(v=>v===0));
  assert.equal(contest.parties.length,contest.votes.length);assert.equal(new Set(contest.parties.map(p=>p.id)).size,contest.parties.length);
  assert(contest.parties.length>=2,'Chaque commune doit disposer d’au moins deux candidatures.');
  const raw=model.generateRaw(id,pop,stage),before=model.parties(raw.mask,raw.divers);
  assert.equal(raw.mask,mask,'La règle minimale ne modifie pas la présence des partis.');
  assert.deepEqual(contest.parties.slice(0,before.length),before,'Toutes les candidatures existantes sont conservées.');
  if(before.length>=2)assert.equal(raw.divers,divers,'Une commune déjà concurrentielle est inchangée.');
  else{assert.equal(contest.parties.length,2);assert(contest.parties.slice(before.length).every(p=>p.orientation));}
  rawDiversCounts[before.filter(p=>p.orientation).length]++;
  assert(Object.isFrozen(contest));assert(Object.isFrozen(contest.parties));assert(Object.isFrozen(contest.votes));
  const independent=contest.parties.filter(p=>p.orientation);assert(independent.length<=5);assert(independent.every(p=>['DVD','DVG','DVC'].includes(p.orientation)));
  assert(!contest.parties.some(p=>['lnr','cdu','ap','psd','dci','uihr'].includes(p.id)));
  if(pop>100000){assert(contest.parties.some(p=>p.id==='alliance-croix'));assert(contest.parties.some(p=>p.id==='pciv'));}
  if(!contest.parties.length)empty++;
  diversCounts[independent.length]++;total++;population+=pop;candidatures+=contest.parties.length;
  const key=(pop>100000?'large':pop>=10000?'medium':'small')+'-'+(stage>=3?'rural':'other');
  if(!buckets.has(key))buckets.set(key,{count:0,present:[0,0,0,0,0,0],expected:model.probabilities(pop,stage)});
  const b=buckets.get(key);b.count++;model.PARTIES.forEach((p,j)=>{if(contest.parties.some(x=>x.id===p.id))b.present[j]++;});
}
assert.equal(total,61543);assert.equal(total,data.summary.contest_count);assert.equal(population,2245076016);
assert.equal(candidatures,data.summary.candidature_count);assert.equal(empty,data.summary.no_candidate_count);
assert.equal(empty,0);assert.equal(data.summary.uncontested_count,0);assert.equal(candidatures,238484);
assert.equal(data.summary.completed_contest_count,7030);assert.equal(data.summary.additional_divers_count,9149);
assert.deepEqual(diversCounts,data.summary.divers_count_distribution);
// Test the distribution across the full saved population, including meaningful rare outcomes.
for(const [key,b]of buckets)for(let i=0;i<6;i++){
  const p=b.expected[i],actual=b.present[i]/b.count,tolerance=Math.max(.012,6*Math.sqrt(p*(1-p)/b.count));
  assert(Math.abs(actual-p)<=tolerance,`${key}/${model.PARTIES[i].id}: ${actual} vs ${p}`);
}
for(let i=0;i<6;i++)assert(Math.abs(rawDiversCounts[i]/total-model.RULES.divers_weights[i]/108)<.008);
const invalid=JSON.parse(fingerprint);invalid.cantons[0][1][0][3]=1;invalid.cantons[0][1][0][4]=0;
assert.throws(()=>model.create(invalid),/Au moins deux candidatures/);
assert(landscape.search('sorionne').some(r=>r.name==='Sorionne'));
assert(landscape.search('edgarville').some(r=>r.id==='edgarville'));
assert(landscape.search('theophile').some(r=>/Théophile/.test(r.name)));
assert.equal(landscape.get('province-16'),null);
// A new page instance and an arbitrary unrelated simulation seed cannot change candidatures.
const second=model.create(JSON.parse(fingerprint));for(const q of ['sorionne','edgarville','vigne'])for(const r of landscape.search(q))assert.deepEqual(second.get(r.id),landscape.get(r.id));
assert.equal(JSON.stringify(landscape.snapshot()),fingerprint);
console.log(JSON.stringify({verified_contests:total,candidatures,without_candidates:empty,divers_distribution:diversCounts,
  party_presence_rates:Object.fromEntries([...buckets].map(([key,b])=>[key,{count:b.count,rates:b.present.map(v=>Number((v/b.count).toFixed(4)))}])),checks:'minimum two candidates, existing lists preserved, coverage, population, thresholds, raw probabilities, rural FNP, zero results, persistence, search'},null,2));
