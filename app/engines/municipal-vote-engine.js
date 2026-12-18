/* Répartition nationale → provinces → communes, avec candidatures fixes. */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./election-engine.js'),require('./municipal-landscape-engine.js'));
  else root.EdgarvilleMunicipalVotes=factory(root.EdgarvilleElections,root.EdgarvilleMunicipalLandscape);
})(typeof globalThis!=='undefined'?globalThis:this,function(core,landscapeModel){
  'use strict';
  const sum=a=>a.reduce((s,v)=>s+v,0),clone=x=>JSON.parse(JSON.stringify(x));
  const PARTIES=Object.freeze([...landscapeModel.PARTIES,...landscapeModel.DIVERS.map(p=>Object.freeze({...p,id:p.short.toLowerCase()}))]);
  const ids=PARTIES.map(p=>p.id),k=ids.length,partyIndex=new Map(ids.map((id,i)=>[id,i]));
  const nuance=p=>p.orientation?p.orientation.toLowerCase():p.id;
  function defaults(config){
    const members=['lnr','cdu','ap'],weights=members.map(id=>config.parties.find(p=>p.id===id)?.default_share??1);if(!sum(weights))weights.fill(1);const mass=sum(weights);
    function affinities(model){return Object.fromEntries(ids.map(id=>[id,Object.fromEntries(model.categories.map(c=>[c.id,
      id==='alliance-croix'?sum(members.map((p,i)=>(model.affinities[p]?.[c.id]??1)*weights[i]))/mass:model.affinities[id]?.[c.id]??1]))]));}
    return {scores:{'alliance-croix':30,pciv:22,pcn:4,fnp:8,ensemble:6,harmonie:6,dvd:8,dvg:8,dvc:8},seed:null,D:300,sampleSize:1000,
      affinities:affinities(config.geographic_model),provinceAffinities:affinities(config.province_model),
      coalition_weights:Object.fromEntries(members.map((id,i)=>[id,weights[i]/mass]))};
  }
  function volumes(units,total){
    const reserve=total>=units.filter(u=>u.population>0).length?1:0;
    const counts=core.targetTotals(units.map(u=>u.population-(u.population>0?reserve:0)),total-reserve*units.filter(u=>u.population>0).length);
    return counts.map((n,i)=>n+(units[i].population>0?reserve:0));
  }
  // Hall's conditions on the nine nuances detect impossible targets before iteration.
  // Saturated subsets also remove forced-zero edges, including zero-score nuances.
  function supports(masks,rows,columns,label){
    const active=columns.reduce((m,n,j)=>n?m|(1<<j):m,0),out=masks.map(m=>m&active),size=1<<k;
    for(let pass=0;pass<=k;pass++){
      const byMask=Array(size).fill(0);out.forEach((m,i)=>byMask[m]+=rows[i]);
      if(byMask[0])throw new Error(`${label} : certaines communes ne disposent d’aucune liste parmi les nuances créditées de voix. Ajustez les scores nationaux.`);
      const forced=byMask.slice(),target=Array(size).fill(0);
      for(let j=0;j<k;j++)for(let m=0;m<size;m++)if(m&(1<<j))forced[m]+=forced[m^(1<<j)];
      const occupied=byMask.map((n,m)=>n?m:0).filter(Boolean),remove=Array(size).fill(0);
      for(let m=1;m<size;m++){
        const bit=m&-m,j=31-Math.clz32(bit);target[m]=target[m^bit]+columns[j];
        if(forced[m]>target[m])throw new Error(`${label} : les candidatures imposent au moins ${forced[m].toLocaleString('fr-FR')} voix à ${ids.filter((_,j)=>m&(1<<j)).map(id=>PARTIES[partyIndex.get(id)].short).join(' / ')}, contre ${target[m].toLocaleString('fr-FR')} prévues. Ajustez les scores nationaux.`);
        if(forced[m]===target[m])for(const mask of occupied)if(mask&~m)remove[mask]|=m;
      }
      let changed=false;for(let i=0;i<out.length;i++)if(rows[i]){const next=out[i]&~remove[out[i]];if(next!==out[i]){out[i]=next;changed=true;}}
      if(!changed)return out;
    }
    throw new Error('Simplification des candidatures non convergente.');
  }
  function* fitSparse(initial,rows,columns,masks,ipf,label){
    const allowed=supports(masks,rows,columns,label),matrix=initial.map((row,i)=>row.map((v,j)=>allowed[i]&(1<<j)?v:0));
    const total=sum(rows),absolute=Math.max(ipf.absolute_tolerance??1e-7,8*Number.EPSILON*total),relative=ipf.relative_tolerance??1e-11;
    if(!total)return {matrix,allowed,iterations:0};
    for(let iteration=1;iteration<=(ipf.max_iterations??10000);iteration++){
      if(iteration%2===0)yield {phase:'ipf',iteration,label};
      for(let j=0;j<k;j++)if(columns[j]){let value=0;for(let i=0;i<rows.length;i++)value+=matrix[i][j];if(!(value>0))throw new Error(label+' : nuance sans candidature éligible.');const factor=columns[j]/value;for(let i=0;i<rows.length;i++)matrix[i][j]*=factor;}
      for(let i=0;i<rows.length;i++)if(rows[i]){const factor=rows[i]/sum(matrix[i]);for(let j=0;j<k;j++)matrix[i][j]*=factor;}
      let abs=0,rel=0;const error=(value,target)=>{const d=Math.abs(value-target);abs=Math.max(abs,d);rel=Math.max(rel,d/Math.max(1,target));};
      rows.forEach((n,i)=>error(sum(matrix[i]),n));columns.forEach((n,j)=>{let value=0;for(let i=0;i<rows.length;i++)value+=matrix[i][j];error(value,n);});
      if(abs<=absolute&&rel<=relative)return {matrix,allowed,iterations:iteration};
    }
    throw new Error(label+' : les scores et les candidatures ne permettent pas une répartition stable.');
  }
  // Same collapsed min-cost rounding as the legislative engine, with forbidden arcs removed.
  function* roundSparse(matrix,rows,columns,allowed){
    const m=rows.length,out=matrix.map(row=>row.map(v=>Math.floor(Math.max(0,v)))),remaining=rows.map((n,i)=>n-sum(out[i])),left=columns.map((n,j)=>n-sum(out.map(r=>r[j])));
    if(remaining.some(n=>!Number.isInteger(n)||n<0||n>k)||left.some(n=>!Number.isInteger(n)||n<0)||sum(remaining)!==sum(left))throw new Error('Marges d’arrondi municipal incohérentes.');
    const needed=sum(remaining);if(!needed)return out;
    const costs=matrix.map(row=>row.map(v=>Math.round((1-(v-Math.floor(v)))*1e9))),masks=new Uint32Array(m);
    class Heap{
      constructor(a,b){this.a=a;this.b=b;this.ids=[];this.pos=new Int32Array(m);this.pos.fill(-1);}
      cost(i){return costs[i][this.b]-(this.a<0?0:costs[i][this.a]);}
      less(a,b){return this.cost(a)<this.cost(b)||(this.cost(a)===this.cost(b)&&a<b);}
      up(p){const id=this.ids[p];while(p){const q=(p-1)>>1;if(!this.less(id,this.ids[q]))break;this.ids[p]=this.ids[q];this.pos[this.ids[p]]=p;p=q;}this.ids[p]=id;this.pos[id]=p;}
      down(p){const id=this.ids[p];while(p*2+1<this.ids.length){let q=p*2+1;if(q+1<this.ids.length&&this.less(this.ids[q+1],this.ids[q]))q++;if(!this.less(this.ids[q],id))break;this.ids[p]=this.ids[q];this.pos[this.ids[p]]=p;p=q;}this.ids[p]=id;this.pos[id]=p;}
      add(i){if(this.pos[i]>=0)return;this.pos[i]=this.ids.length;this.ids.push(i);this.up(this.ids.length-1);}
      remove(i){const p=this.pos[i];if(p<0)return;const last=this.ids.pop();this.pos[i]=-1;if(p<this.ids.length){this.ids[p]=last;this.pos[last]=p;if(p&&this.less(last,this.ids[(p-1)>>1]))this.up(p);else this.down(p);}}
      top(){return this.ids.length?this.ids[0]:-1;}
    }
    const sources=ids.map((_,j)=>new Heap(-1,j)),exchanges=ids.map((_,a)=>ids.map((_,b)=>a===b?null:new Heap(a,b))),active=left.map(n=>n>0),potential=Array(k+1).fill(0);
    for(let i=0;i<m;i++)if(remaining[i])for(let j=0;j<k;j++)if(active[j]&&(allowed[i]&(1<<j)))sources[j].add(i);
    for(let sent=0;sent<needed;sent++){
      if(sent&&sent%128===0)yield {phase:'rounding',sent,needed};
      const dist=Array(k).fill(Infinity),prev=Array(k).fill(-2),used=Array(k).fill(-1),seen=Array(k).fill(false);
      for(let j=0;j<k;j++){const i=sources[j].top();if(i>=0){dist[j]=costs[i][j]-potential[j];prev[j]=-1;used[j]=i;}}
      for(let step=0;step<k;step++){
        let a=-1;for(let j=0;j<k;j++)if(!seen[j]&&Number.isFinite(dist[j])&&(a<0||dist[j]<dist[a]))a=j;if(a<0)break;seen[a]=true;
        for(let b=0;b<k;b++)if(a!==b&&!seen[b]){const i=exchanges[a][b].top();if(i<0)continue;const d=dist[a]+costs[i][b]-costs[i][a]+potential[a]-potential[b];if(d<dist[b]){dist[b]=d;prev[b]=a;used[b]=i;}}
      }
      let target=-1,minimum=Infinity;for(let j=0;j<k;j++)if(left[j]>0&&Number.isFinite(dist[j])){const d=dist[j]+potential[j]-potential[k];if(d<minimum){minimum=d;target=j;}}
      if(target<0)throw new Error('Arrondi municipal impossible sans donner de voix à une liste absente.');
      for(let j=0;j<k;j++)if(Number.isFinite(dist[j]))potential[j]+=dist[j];potential[k]+=minimum;
      const updates=new Map();let source=-1;
      for(let b=target;b>=0;){const a=prev[b],i=used[b];if(i<0||a===-2)throw new Error('Chemin d’arrondi municipal incomplet.');let mask=updates.get(i)??masks[i];mask|=1<<b;if(a>=0)mask&=~(1<<a);else source=i;updates.set(i,mask);b=a;}
      for(const [i,mask]of updates){const old=masks[i],was=remaining[i]>0;if(i===source)remaining[i]--;
        for(let b=0;b<k;b++)if(active[b]&&(allowed[i]&(1<<b))){const before=was&&!(old&(1<<b)),after=remaining[i]>0&&!(mask&(1<<b));if(before&&!after)sources[b].remove(i);else if(!before&&after)sources[b].add(i);}
        for(let a=0;a<k;a++)if(active[a])for(let b=0;b<k;b++)if(a!==b&&active[b]&&(allowed[i]&(1<<b))){const before=(old&(1<<a))&&!(old&(1<<b)),after=(mask&(1<<a))&&!(mask&(1<<b));if(before&&!after)exchanges[a][b].remove(i);else if(!before&&after)exchanges[a][b].add(i);}
        masks[i]=mask;
      }left[target]--;
    }
    for(let i=0;i<m;i++)for(let j=0;j<k;j++)if(masks[i]&(1<<j))out[i][j]++;
    if(out.some((r,i)=>sum(r)!==rows[i]||r.some((v,j)=>v&&!(allowed[i]&(1<<j))))||columns.some((n,j)=>sum(out.map(r=>r[j]))!==n))throw new Error('Les totaux municipaux ne sont pas conservés.');
    return out;
  }
  function context(data,config,landscape){
    const features=new Map(data.features.map(f=>[f.id,f])),units=[],byCanton=new Map(config.municipal_electorate.cantons.map(c=>[c.id,c]));
    for(const [canton,rows]of landscape.snapshot().cantons){
      const source=byCanton.get(canton),feature=features.get(canton);if(!source||source.populations.length!==rows.length)throw new Error('Référentiel communal incomplet.');
      rows.forEach((r,i)=>{const id='commune-'+canton.slice(7)+'-'+String(i+1).padStart(3,'0'),roster=landscape.get(id),mask=roster.parties.reduce((m,p)=>m|(1<<partyIndex.get(nuance(p))),0);
        if(r[1]!==source.populations[i]||r[2]!==source.categories[i])throw new Error('Population ou ruralité du paysage municipal périmée.');
        units.push({id,canton_id:canton,municipal_index:i,province_id:feature.properties.province_id,population:r[1],position:source.positions[i],category_id:config.municipal_electorate.categories[r[2]],mask,roster,district_assignment:source.districts?.[i],district_id:feature.properties.district_id});
      });
    }
    for(const city of landscape.snapshot().metropolitan){const roster=landscape.get(city.id),feature=features.get(city.district_id),profile=config.profiles.find(p=>p.district_id===city.district_id);units.push({id:city.id,canton_id:null,province_id:feature.properties.province_id,population:roster.population,position:feature.properties.label_position,category_id:profile.category_id,mask:roster.parties.reduce((m,p)=>m|(1<<partyIndex.get(nuance(p))),0),roster,district_id:city.district_id});}
    const provinces=[...new Set(units.map(u=>u.province_id))].sort().map(id=>({id,name:features.get(id).properties.name,position:features.get(id).properties.label_position,population:sum(units.filter(u=>u.province_id===id&&u.mask).map(u=>u.population))}));
    return {units,landscape_revision:landscape.rules.revision,provinces:provinces.filter(p=>p.population>0),names:Object.fromEntries(data.features.map(f=>[f.id,f.properties.name])),registered:sum(provinces.map(p=>p.population)),excluded_population:sum(units.filter(u=>!u.mask).map(u=>u.population))};
  }
  function normalized(affinities,categories){
    return Object.fromEntries(ids.map(id=>{const values=categories.map(c=>affinities[id]?.[c]);if(values.some(n=>!Number.isFinite(n)||n<=0))throw new Error('Coefficients strictement positifs requis pour '+id+'.');const max=Math.max(...values);return [id,Object.fromEntries(categories.map((c,i)=>[c,values[i]/max]))];}));
  }
  const drain=g=>{let step;do{step=g.next();}while(!step.done);return step.value;};
  function* simulateSteps(ctx,config,input){
    const seed=Number(input.seed);if(!Number.isInteger(seed)||seed<0||seed>4294967295)throw new Error('Graine municipale invalide.');
    const total=input.totalVotes;if(!Number.isSafeInteger(total)||total<1||total>ctx.registered)throw new Error('Le nombre de suffrages doit être positif et inférieur aux inscrits des communes avec candidature.');
    const shares=ids.map(id=>Number(input.shares[id]));if(shares.some(n=>!Number.isFinite(n)||n<0)||Math.abs(sum(shares)-100)>1e-7)throw new Error('Les scores municipaux doivent totaliser 100 %.');
    const targets=core.targetTotals(shares,total),local=normalized(input.affinities,config.geographic_model.categories.map(c=>c.id)),prov=normalized(input.provinceAffinities,ctx.provinces.map(p=>p.id)),ipf={...config.geographic_model.ipf,...input.ipf};
    const eligible=ctx.units.filter(u=>u.mask),positions=eligible.map(u=>u.position),frameVariation=core.geographicVariations([{position:[Math.min(...positions.map(p=>p[0])),Math.min(...positions.map(p=>p[1]))]},{position:[Math.max(...positions.map(p=>p[0])),Math.max(...positions.map(p=>p[1]))]}],ids,seed,config.geographic_model.variations),frame={origin:frameVariation.origin,lengths:frameVariation.lengths,phases:frameVariation.phases};
    const provincialVolumes=volumes(ctx.provinces,total),unitVolumes=new Map(),groups=[];
    ctx.provinces.forEach((p,j)=>{const members=eligible.filter(u=>u.province_id===p.id),counts=volumes(members,provincialVolumes[j]),groupMap=new Map();members.forEach((u,i)=>{unitVolumes.set(u.id,counts[i]);if(!counts[i])return;let group=groupMap.get(u.mask);if(!group){group={province_id:p.id,mask:u.mask,total:0};groupMap.set(u.mask,group);}group.total+=counts[i];});groups.push(...groupMap.values());});
    yield {phase:'provinces',completed:0,total:ctx.provinces.length};
    const variation=core.geographicVariations(ctx.provinces,ids,seed,config.geographic_model.variations,frame),provIndex=new Map(ctx.provinces.map((p,i)=>[p.id,i]));
    const initial=groups.map(g=>ids.map((id,j)=>g.mask&(1<<j)?g.total*shares[j]/100*prov[id][g.province_id]*variation.regional[provIndex.get(g.province_id)][j]*variation.local[provIndex.get(g.province_id)][j]:0));
    const fit=yield*fitSparse(initial,groups.map(g=>g.total),targets,groups.map(g=>g.mask),ipf,'Répartition nationale');
    const first=yield*roundSparse(fit.matrix,groups.map(g=>g.total),targets,fit.allowed),provinceTargets=new Map(ctx.provinces.map(p=>[p.id,Array(k).fill(0)]));
    groups.forEach((g,i)=>first[i].forEach((v,j)=>provinceTargets.get(g.province_id)[j]+=v));
    const nuanceVotes=new Map(),adjustments=[];
    for(let p=0;p<ctx.provinces.length;p++){
      const province=ctx.provinces[p],members=eligible.filter(u=>u.province_id===province.id),rows=members.map(u=>unitVolumes.get(u.id)),columns=provinceTargets.get(province.id),n=sum(rows);
      yield {phase:'communes',province:province.name,completed:p,total:ctx.provinces.length};
      const v=core.geographicVariations(members,ids,seed,config.geographic_model.variations,frame),weights=members.map((u,i)=>ids.map((id,j)=>u.mask&(1<<j)&&n?rows[i]*columns[j]/n*local[id][u.category_id]*v.regional[i][j]*v.local[i][j]:0));
      const fitted=yield*fitSparse(weights,rows,columns,members.map(u=>u.mask),ipf,province.name),matrix=yield*roundSparse(fitted.matrix,rows,columns,fitted.allowed);
      members.forEach((u,i)=>nuanceVotes.set(u.id,matrix[i]));adjustments.push({province_id:province.id,iterations:fitted.iterations});
    }
    const result={version:1,party_ids:ids.slice(),parties:PARTIES,registered:ctx.registered,excluded_population:ctx.excluded_population,total_votes:total,parameters:{...clone(input),landscape_revision:ctx.landscape_revision},national:{votes:targets,percentages:targets.map(v=>100*v/total)},contests:[],cantons:[],districts:[],provinces:[],municipal_results:[],adjustment:{method:'hierarchical_municipal_sparse_ipf_min_cost',province_iterations:fit.iterations,province_details:adjustments}};
    const aggregates={canton:new Map(),district:new Map(),province:new Map()},compact=new Map();
    function add(level,id,votes,population){if(!id)return;let r=aggregates[level].get(id);if(!r){r={id,name:ctx.names[id]||id,level,votes:Array(k).fill(0),population:0,total_votes:0,parties:PARTIES};aggregates[level].set(id,r);}r.population+=population;votes.forEach((v,j)=>r.votes[j]+=v);r.total_votes+=sum(votes);}
    for(const [unitIndex,u] of ctx.units.entries()){
      if(unitIndex&&unitIndex%256===0)yield {phase:'results',completed:unitIndex,total:ctx.units.length};
      const ns=nuanceVotes.get(u.id)||Array(k).fill(0),candidates=u.roster.parties,vs=candidates.map(()=>0);
      for(let j=0;j<k;j++){const indices=candidates.map((p,i)=>nuance(p)===ids[j]?i:-1).filter(i=>i>=0);if(!indices.length){if(ns[j])throw new Error('Voix attribuées à une nuance absente.');continue;}const weights=indices.map(i=>{let h=2166136261;for(const c of `${seed}|${u.id}|${candidates[i].id}`)h=Math.imul(h^c.charCodeAt(0),16777619);return .94+.12*(h>>>0)/4294967296;});core.targetTotals(weights,ns[j]).forEach((n,i)=>vs[indices[i]]=n);}
      const n=sum(vs);let win=-1;vs.forEach((v,i)=>{if(v>0&&(win<0||v>vs[win]))win=i;});
      const row={...u.roster,province_id:u.province_id,category_id:u.category_id,landscape:false,votes:vs,percentages:vs.map(v=>n?100*v/n:0),total_votes:n,winner:win<0?null:candidates[win].id,winning_nuance:win<0?null:nuance(candidates[win]),nuance_votes:ns};result.contests.push(row);
      add('province',u.province_id,ns,u.population);add('canton',u.canton_id,ns,u.population);
      if(u.canton_id){let c=compact.get(u.canton_id);if(!c){c={canton_id:u.canton_id,totals:[],votes:[],winners:[],local_results:[]};compact.set(u.canton_id,c);}c.totals[u.municipal_index]=n;c.votes[u.municipal_index]=ns;c.winners[u.municipal_index]=win<0?-1:partyIndex.get(row.winning_nuance);c.local_results[u.municipal_index]=row;
        for(const part of core.districtContributions(ns,u.population,u.district_assignment,u.district_id))add('district',part.district_id,part.votes,part.population);
      }else add('district',u.district_id,ns,u.population);
    }
    for(const [level,key]of [['province','provinces'],['canton','cantons'],['district','districts']])result[key]=[...aggregates[level].values()].map(r=>{let win=-1;r.votes.forEach((v,i)=>{if(v>0&&(win<0||v>r.votes[win]))win=i;});return {...r,percentages:r.votes.map(v=>r.total_votes?100*v/r.total_votes:0),winner:win<0?null:ids[win]};});
    result.municipal_results=[...compact.values()];
    result.checks={national_targets:ids.every((_,j)=>sum(result.contests.map(r=>r.nuance_votes[j]))===targets[j]),province_targets:result.provinces.every(p=>p.votes.every((v,j)=>v===provinceTargets.get(p.id)[j])),communal_totals:result.contests.every(r=>sum(r.votes)===r.total_votes&&r.total_votes<=(r.population??0)),no_absent_candidates:result.contests.every(r=>r.votes.length===r.parties.length),all_contests:result.contests.length===ctx.units.length,expressed_total:sum(result.contests.map(r=>r.total_votes))===total};
    if(Object.values(result.checks).some(v=>!v))throw new Error('Les contrôles municipaux ont échoué.');
    return result;
  }
  return Object.freeze({PARTIES,ids,nuance,defaults,context,supports,fitSparse,roundSparse,simulateSteps,simulate:(...args)=>drain(simulateSteps(...args))});
});
