'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),engine=require(path.join(root,'app/engines/municipal-vote-engine.js')),model=require(path.join(root,'app/engines/municipal-landscape-engine.js'));
const read=p=>JSON.parse(fs.readFileSync(path.join(root,p),'utf8')),context={window:{}};vm.runInNewContext(fs.readFileSync(path.join(root,'app/municipal-landscape-data.js'),'utf8'),context);
const landscape=model.create(context.window.EdgarvilleMunicipalLandscapeData),config=read('elections_config.json'),ctx=engine.context(read('edgarville.geojson'),config,landscape),defaults=engine.defaults(config),sum=a=>a.reduce((s,n)=>s+n,0),clone=x=>JSON.parse(JSON.stringify(x));
const original=JSON.stringify(landscape.snapshot());
assert.equal(ctx.units.length,61543);assert.equal(ctx.provinces.length,15);assert.equal(ctx.registered,2245076016);assert.equal(ctx.excluded_population,0);
assert.equal(defaults.affinities.dvd.urbain,1);assert.equal(defaults.provinceAffinities.dvg['province-08'],1);
assert(Math.abs(defaults.affinities['alliance-croix'].urbain-(.2*2+1.3*35+.4*3)/40)<1e-12);
assert.deepEqual(engine.supports([1,3],[5,5],[5,5,0,0,0,0,0,0,0],'test'),[1,2]);
assert.throws(()=>engine.supports([1,2],[5,5],[6,4,0,0,0,0,0,0,0],'test'),/candidatures imposent/);
const pad=a=>[...a,...Array(9-a.length).fill(0)],small=[pad([.5,.5,0]),pad([0,.5,.5]),pad([.5,0,.5])];
let iter=engine.roundSparse(small,[1,1,1],pad([1,1,1]),[3,6,5]),step;do{step=iter.next();}while(!step.done);
step.value.forEach((row,i)=>{assert.equal(sum(row),1);row.forEach((v,j)=>{if(!small[i][j])assert.equal(v,0);});});
const input={...defaults,shares:defaults.scores,totalVotes:Math.round(ctx.registered*.97),seed:42};
console.time('municipal-model-tests');const result=engine.simulate(ctx,config,input);
assert(result.total_votes>2147483647);assert(Object.values(result.checks).every(Boolean));assert.equal(result.provinces.length,15);assert.equal(result.cantons.length,715);assert.equal(result.districts.length,150);assert.equal(result.contests.length,61543);
assert.equal(sum(result.national.votes),input.totalVotes);assert.equal(sum(result.provinces.map(p=>p.total_votes)),input.totalVotes);assert.equal(sum(result.cantons.map(p=>p.total_votes))+sum(result.contests.filter(r=>r.metropolitan).map(r=>r.total_votes)),input.totalVotes);
assert.equal(sum(result.districts.map(p=>p.total_votes)),input.totalVotes);assert(!('seats' in result));
let split=0,localWinnerDiffers=0;
for(const row of result.contests){
  const fixed=landscape.get(row.id);assert.deepEqual(row.parties,fixed.parties);assert.equal(row.population,fixed.population);assert.equal(sum(row.votes),row.total_votes);assert(row.votes.every(Number.isSafeInteger));assert(row.votes.every(v=>v>=0));assert(row.total_votes<=row.population);
  assert(row.parties.length>=2);assert.equal(result.parameters.landscape_revision,2);
  const byNuance=Array(9).fill(0);row.parties.forEach((p,i)=>byNuance[engine.ids.indexOf(engine.nuance(p))]+=row.votes[i]);assert.deepEqual(byNuance,row.nuance_votes);
  if(!row.parties.length){assert.equal(row.total_votes,0);assert.equal(row.winner,null);}
  else if(row.total_votes){const win=row.parties.findIndex(p=>p.id===row.winner);assert.equal(row.votes[win],Math.max(...row.votes));const nwin=engine.ids.indexOf(row.winning_nuance);if(row.nuance_votes[nwin]<Math.max(...row.nuance_votes))localWinnerDiffers++;}
  if(row.parties.filter(p=>p.orientation==='DVD').length>1&&row.nuance_votes[6]>0)split++;
}
assert(split>0);assert(localWinnerDiffers>0);
for(const city of result.contests.filter(r=>r.metropolitan))assert(city.category_id.startsWith('edgarville_'));
const repeated=engine.simulate(ctx,config,input);assert.deepEqual(repeated.contests.map(c=>c.votes),result.contests.map(c=>c.votes));
const changed=clone(input);changed.provinceAffinities.pciv['province-08']*=4;changed.affinities.fnp.extremement_rural*=4;
const adjusted=engine.simulate(ctx,config,changed);assert.deepEqual(adjusted.national.votes,result.national.votes);
assert(adjusted.provinces.find(p=>p.id==='province-08').votes[1]>result.provinces.find(p=>p.id==='province-08').votes[1]);
const ruralFnp=r=>sum(r.contests.filter(c=>c.rurality_stage===5).map(c=>c.nuance_votes[3]));assert(ruralFnp(adjusted)>ruralFnp(result));
assert.throws(()=>engine.simulate(ctx,config,{...input,shares:Object.fromEntries(engine.ids.map(id=>[id,id==='pcn'?100:0]))}),/aucune liste|candidatures imposent/);
assert.equal(JSON.stringify(landscape.snapshot()),original);
console.timeEnd('municipal-model-tests');console.log(JSON.stringify({status:'PASS',contests:result.contests.length,expressed:result.total_votes,registered:result.registered,excluded_population:result.excluded_population,divers_split_communes:split,local_winner_uses_individual_lists:localWinnerDiffers,checks:result.checks,coefficient_effects:true,repeatability:true,impossible_scores_rejected:true}));
