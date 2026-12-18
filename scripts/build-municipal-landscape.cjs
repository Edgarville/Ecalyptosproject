/* Regenerate only when the permanent municipal candidatures are intentionally revised. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),model=require(path.join(root,'app/engines/municipal-landscape-engine.js'));
const read=p=>JSON.parse(fs.readFileSync(path.join(root,p),'utf8').replace(/^\uFEFF/,''));
const manifest=read('communes/index.json'),cantons=[],metropolitan=[];
const summary={commune_count:0,metropolitan_count:0,contest_count:0,candidature_count:0,uncontested_count:0,no_candidate_count:0,minimum_candidates:2,completed_contest_count:0,additional_divers_count:0,
  divers_count_distribution:[0,0,0,0,0,0],party_presence:Object.fromEntries(model.PARTIES.map(p=>[p.id,0])),population:0};
function record(id,properties){
  const population=properties.population_estimated,stage=properties.rurality_stage??0,{mask,divers}=model.generate(id,population,stage),roster=model.parties(mask,divers);
  const raw=model.generateRaw(id,population,stage),initial=model.parties(raw.mask,raw.divers).length;
  if(roster.length<2)throw new Error('Commune avec moins de deux candidatures : '+id);
  if(initial<2){summary.completed_contest_count++;summary.additional_divers_count+=roster.length-initial;}
  summary.contest_count++;summary.population+=population;summary.candidature_count+=roster.length;
  if(!roster.length)summary.no_candidate_count++;if(roster.length===1)summary.uncontested_count++;
  summary.divers_count_distribution[roster.filter(p=>p.orientation).length]++;
  for(const p of roster)if(p.id in summary.party_presence)summary.party_presence[p.id]++;
  return [properties.name,population,stage,mask,divers];
}
for(const entry of manifest.cantons){
  const features=read(entry.geojson).features;
  if(features.length!==entry.commune_count)throw new Error('Nombre communal incohérent : '+entry.canton_id);
  const rows=features.map((f,i)=>{
    const expected='commune-'+entry.canton_id.slice(7)+'-'+String(i+1).padStart(3,'0');
    if(f.id!==expected)throw new Error('Identifiant communal non contigu : '+f.id);
    summary.commune_count++;return record(f.id,f.properties);
  });cantons.push([entry.canton_id,rows]);
}
for(const city of read('villes.geojson').features.filter(f=>f.properties.metropolitan)){
  summary.metropolitan_count++;metropolitan.push({id:city.id,district_id:city.properties.district_id,row:record(city.id,{...city.properties,rurality_stage:0})});
}
if(summary.commune_count!==manifest.commune_count||summary.metropolitan_count!==7)throw new Error('Couverture municipale incomplète.');
const data={version:1,seed:model.SEED,rules:model.RULES,
  format:{communal_columns:['name','population','rurality_stage','party_mask','divers_base4'],party_mask_order:model.PARTIES.map(p=>p.id),divers_base4_labels:[null,'DVD','DVG','DVC']},
  parties:model.PARTIES,divers_labels:model.DIVERS,summary,cantons,metropolitan};
const content='/* Paysage municipal permanent : données générées une seule fois, sans résultat de scrutin. */\nwindow.EdgarvilleMunicipalLandscapeData='+JSON.stringify(data)+';\n';
const target=path.join(root,'app/municipal-landscape-data.js');fs.writeFileSync(target,content,'utf8');
console.log(JSON.stringify({file:path.relative(root,target),bytes:Buffer.byteLength(content),sha256:crypto.createHash('sha256').update(content).digest('hex'),summary},null,2));
