/* Edgarville - moteur électoral biproportionnel, sans dépendance réseau. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.EdgarvilleElections=factory();})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const sum=a=>a.reduce((s,v)=>s+v,0);
  function remainder(weights,seats){
    if(!Number.isInteger(seats)||seats<0||weights.some(v=>!Number.isFinite(v)||v<0))throw new Error('Répartition invalide.');
    const total=sum(weights);if(!seats)return weights.map(()=>0);if(!total)throw new Error('Aucune voix à répartir.');
    const q=weights.map(v=>v/total*seats),out=q.map(Math.floor);
    const order=q.map((v,i)=>i).sort((a,b)=>(q[b]-out[b])-(q[a]-out[a])||weights[b]-weights[a]||a-b);
    const remaining=seats-sum(out);for(let k=0;k<remaining;k++)out[order[k]]++;
    return out;
  }
  function dhondt(votes,seats,tieVotes=votes){
    if(!seats)return votes.map(()=>0);if(!sum(votes)){const tied=votes.map(()=>0);tied[winner(votes,tieVotes)]=seats;return tied;}
    const out=votes.map(()=>0);
    for(let s=0;s<seats;s++){
      let best=-1;
      for(let j=0;j<votes.length;j++)if(votes[j]>0){
        const comparison=best<0?1:votes[j]*(out[best]+1)-votes[best]*(out[j]+1);
        if(comparison>0||(comparison===0&&(tieVotes[j]>tieVotes[best]||(tieVotes[j]===tieVotes[best]&&j<best))))best=j;
      }
      out[best]++;
    }
    return out;
  }
  function winner(votes,tieVotes){let best=0;for(let j=1;j<votes.length;j++)if(votes[j]>votes[best]||(votes[j]===votes[best]&&(tieVotes[j]>tieVotes[best]||(tieVotes[j]===tieVotes[best]&&j<best))))best=j;return best;}
  const stableCompare=(a,b)=>a<b?-1:a>b?1:0;
  function accurateSum(values){let total=0,correction=0;for(const value of values){const next=value-correction,t=total+next;correction=(t-total)-next;total=t;}return total;}
  function targetTotals(weights,total){
    if(!Number.isSafeInteger(total)||total<0||weights.some(v=>!Number.isFinite(v)||v<0))throw new Error('Objectifs de voix invalides.');
    const mass=accurateSum(weights);if(!total)return weights.map(()=>0);if(!(mass>0))throw new Error('Aucun poids positif à répartir.');
    const quotas=weights.map(v=>v/mass*total),out=quotas.map(Math.floor),left=total-sum(out);
    const order=weights.map((_,i)=>i).sort((a,b)=>(quotas[b]-out[b])-(quotas[a]-out[a])||a-b);
    if(left<0||left>weights.length)throw new Error('Précision insuffisante pour les objectifs entiers.');
    for(let i=0;i<left;i++)out[order[i]]++;return out;
  }
  function hash32(text){let value=2166136261;for(let i=0;i<text.length;i++)value=Math.imul(value^text.charCodeAt(i),16777619);return value>>>0;}
  function seedValue(value,defaultSeed=123456){
    if(value===undefined)value=defaultSeed;
    if(value===null||value===''){if(typeof crypto!=='undefined'&&crypto.getRandomValues)return crypto.getRandomValues(new Uint32Array(1))[0];return Math.floor(Math.random()*4294967296);}
    const n=Number(value);if(!Number.isInteger(n)||n<0||n>4294967295)throw new Error('La graine doit être un entier de 0 à 4 294 967 295.');return n;
  }
  function geographicVariations(territories,partyIds,seed,settings,frame=null){
    const xs=territories.map(t=>t.position[0]),ys=territories.map(t=>t.position[1]),x0=Math.min(...xs),y0=Math.min(...ys);
    const width=Math.max(...xs)-x0||1,height=Math.max(...ys)-y0||1,cycles=settings.cycles;
    const lengths=frame?.lengths||[width/(2*Math.PI*cycles[0]),height/(2*Math.PI*cycles[1]),(width+height)/(2*Math.PI*cycles[2])];
    const phases=frame?.phases||partyIds.map(id=>[1,2,3].map(n=>hash32(`${seed}|regional|${id}|${n}`)/4294967296*2*Math.PI));
    const origin=frame?.origin||[x0,y0];
    if(lengths.length!==3||lengths.some(v=>!Number.isFinite(v)||v<=0)||origin.length!==2||origin.some(v=>!Number.isFinite(v))||phases.length!==partyIds.length||phases.some(row=>row.length!==3||row.some(v=>!Number.isFinite(v))))throw new Error('Repère de variation géographique invalide.');
    const regional=territories.map(t=>partyIds.map((id,j)=>{
      if(t.no_variation)return 1;
      const x=t.position[0]-origin[0],y=t.position[1]-origin[1],p=phases[j],a=settings.regional_amplitudes;
      return Math.exp(a[0]*Math.sin(x/lengths[0]+p[0])+a[1]*Math.cos(y/lengths[1]+p[1])+a[2]*Math.sin((x+y)/lengths[2]+p[2]));
    }));
    const local=territories.map(t=>partyIds.map(id=>t.no_variation?1:settings.local_min+(settings.local_max-settings.local_min)*hash32(`${seed}|local|${t.id}|${id}`)/4294967295));
    return {regional,local,phases,lengths,origin,settings};
  }
  function* fitMarginsSteps(initial,rowTargets,columnTargets,options={}){
    const m=rowTargets.length,k=columnTargets.length,total=sum(rowTargets);
    if(sum(columnTargets)!==total||initial.length!==m||initial.some(row=>row.length!==k))throw new Error('Marges matricielles incompatibles.');
    const matrix=initial.map((row,i)=>row.map((v,j)=>rowTargets[i]&&columnTargets[j]?v:0));
    if(matrix.some((row,i)=>row.some((v,j)=>!Number.isFinite(v)||v<0||(rowTargets[i]>0&&columnTargets[j]>0&&v===0))))throw new Error('Les poids actifs doivent être finis et strictement positifs.');
    const maxIterations=options.max_iterations??10000,absoluteTolerance=Math.max(options.absolute_tolerance??1e-7,8*Number.EPSILON*total),relativeTolerance=options.relative_tolerance??1e-11;
    if(!Number.isInteger(maxIterations)||maxIterations<1)throw new Error('Limite d’itérations invalide.');
    if(!total)return {matrix,iterations:0,max_absolute_error:0,max_relative_error:0,absolute_tolerance:absoluteTolerance,relative_tolerance:relativeTolerance};
    let maximumAbsolute=Infinity,maximumRelative=Infinity;
    for(let iteration=1;iteration<=maxIterations;iteration++){
      if(iteration>1&&iteration%2===0)yield {phase:"ipf",iteration};
      for(let j=0;j<k;j++)if(columnTargets[j]){let current=0,c=0;for(let i=0;i<m;i++){const y=matrix[i][j]-c,t=current+y;c=(t-current)-y;current=t;}const factor=columnTargets[j]/current;for(let i=0;i<m;i++)matrix[i][j]*=factor;}
      for(let i=0;i<m;i++)if(rowTargets[i]){const factor=rowTargets[i]/accurateSum(matrix[i]);for(let j=0;j<k;j++)matrix[i][j]*=factor;}
      maximumAbsolute=0;maximumRelative=0;
      const error=(value,target)=>{const difference=Math.abs(value-target);maximumAbsolute=Math.max(maximumAbsolute,difference);maximumRelative=Math.max(maximumRelative,difference/Math.max(1,target));};
      for(let i=0;i<m;i++)error(accurateSum(matrix[i]),rowTargets[i]);
      for(let j=0;j<k;j++){let value=0,c=0;for(let i=0;i<m;i++){const y=matrix[i][j]-c,t=value+y;c=(t-value)-y;value=t;}error(value,columnTargets[j]);}
      if(maximumAbsolute<=absoluteTolerance&&maximumRelative<=relativeTolerance)return {matrix,iterations:iteration,max_absolute_error:maximumAbsolute,max_relative_error:maximumRelative,absolute_tolerance:absoluteTolerance,relative_tolerance:relativeTolerance};
    }
    throw new Error(`Absence de convergence de l’ajustement après ${maxIterations} itérations (écart maximal : ${maximumAbsolute}).`);
  }
  function drainSteps(iterator){let step;do{step=iterator.next();}while(!step.done);return step.value;}
  function fitMargins(...args){return drainSteps(fitMarginsSteps(...args));}
  class DistanceHeap{
    constructor(){this.items=[];}
    less(a,b){return a[0]<b[0]||(a[0]===b[0]&&a[1]<b[1]);}
    push(value){const a=this.items;let i=a.length;a.push(value);while(i){const p=(i-1)>>1;if(!this.less(value,a[p]))break;a[i]=a[p];i=p;}a[i]=value;}
    pop(){const a=this.items,first=a[0],last=a.pop();if(a.length){let i=0;while(i*2+1<a.length){let child=i*2+1;if(child+1<a.length&&this.less(a[child+1],a[child]))child++;if(!this.less(a[child],last))break;a[i]=a[child];i=child;}a[i]=last;}return first;}
  }
  function controlledRoundReference(matrix,rowTargets,columnTargets){
    const m=rowTargets.length,k=columnTargets.length,out=matrix.map(row=>row.map(v=>Math.floor(Math.max(0,v))));
    const rowDeficits=rowTargets.map((v,i)=>v-sum(out[i])),columnDeficits=columnTargets.map((v,j)=>v-sum(out.map(row=>row[j])));
    if(rowDeficits.some(v=>!Number.isSafeInteger(v)||v<0||v>k)||columnDeficits.some(v=>!Number.isSafeInteger(v)||v<0||v>m)||sum(rowDeficits)!==sum(columnDeficits))throw new Error('Déficits incompatibles lors de l’arrondi contrôlé.');
    const needed=sum(rowDeficits);if(!needed)return {matrix:out,units_added:0,cost:0,cost_resolution:1e-9};
    const source=m+k,sink=source+1,n=sink+1,graph=Array.from({length:n},()=>[]),cells=[];
    function edge(a,b,capacity,cost){const forward={to:b,capacity,cost,reverse:graph[b].length},back={to:a,capacity:0,cost:-cost,reverse:graph[a].length};graph[a].push(forward);graph[b].push(back);return forward;}
    rowDeficits.forEach((v,i)=>{if(v)edge(source,i,v,0);});
    for(let i=0;i<m;i++)if(rowDeficits[i])for(let j=0;j<k;j++)if(columnDeficits[j]){
      const fraction=matrix[i][j]-Math.floor(matrix[i][j]),cost=Math.round((1-fraction)*1e9);cells.push({i,j,edge:edge(i,m+j,1,cost)});
    }
    columnDeficits.forEach((v,j)=>{if(v)edge(m+j,sink,v,0);});
    const potential=Array(n).fill(0);let sent=0,totalCost=0;
    while(sent<needed){
      const distance=Array(n).fill(Infinity),previousNode=Array(n).fill(-1),previousEdge=Array(n).fill(-1),heap=new DistanceHeap();distance[source]=0;heap.push([0,source]);
      while(heap.items.length){const [d,u]=heap.pop();if(d!==distance[u])continue;for(let e=0;e<graph[u].length;e++){
        const item=graph[u][e];if(!item.capacity)continue;const reduced=item.cost+potential[u]-potential[item.to];
        if(reduced<0)throw new Error('Potentiels de flot incohérents.');
        const next=d+reduced;if(next<distance[item.to]){distance[item.to]=next;previousNode[item.to]=u;previousEdge[item.to]=e;heap.push([next,item.to]);}
      }}
      if(!Number.isFinite(distance[sink]))throw new Error('Arrondi contrôlé impossible : flot incomplet.');
      for(let i=0;i<n;i++)if(Number.isFinite(distance[i]))potential[i]+=distance[i];
      for(let v=sink;v!==source;v=previousNode[v]){const u=previousNode[v],item=graph[u][previousEdge[v]];item.capacity--;graph[v][item.reverse].capacity++;totalCost+=item.cost;}
      sent++;
    }
    for(const cell of cells)if(cell.edge.capacity===0)out[cell.i][cell.j]++;
    if(out.some((row,i)=>sum(row)!==rowTargets[i])||columnTargets.some((target,j)=>sum(out.map(row=>row[j]))!==target))throw new Error('L’arrondi ne respecte pas les deux marges.');
    return {matrix:out,units_added:sent,cost:totalCost/1e9,cost_resolution:1e-9};
  }
  // Flot à coût minimum spécialisé pour peu de partis et beaucoup de lignes.
  // Chaque arc entre partis résume le meilleur échange dans une ligne.
  function* controlledRoundFastSteps(matrix,rowTargets,columnTargets){
    const m=rowTargets.length,k=columnTargets.length;
    if(k>16)return controlledRoundReference(matrix,rowTargets,columnTargets);
    const out=matrix.map(row=>row.map(v=>Math.floor(Math.max(0,v))));
    const remaining=rowTargets.map((v,i)=>v-sum(out[i])),columns=columnTargets.map((v,j)=>v-sum(out.map(row=>row[j])));
    if(remaining.some(v=>!Number.isSafeInteger(v)||v<0||v>k)||columns.some(v=>!Number.isSafeInteger(v)||v<0||v>m)||sum(remaining)!==sum(columns))throw new Error('Déficits incompatibles lors de l’arrondi contrôlé.');
    const needed=sum(remaining);if(!needed)return {matrix:out,units_added:0,cost:0,cost_resolution:1e-9,algorithm:'collapsed_party_graph'};
    const costs=matrix.map(row=>row.map(v=>Math.round((1-(v-Math.floor(v)))*1e9))),masks=new Uint32Array(m);
    class RowHeap{
      constructor(a,b){this.a=a;this.b=b;this.ids=[];this.positions=new Int32Array(m);this.positions.fill(-1);}
      cost(i){return costs[i][this.b]-(this.a<0?0:costs[i][this.a]);}
      less(a,b){return this.cost(a)<this.cost(b)||(this.cost(a)===this.cost(b)&&a<b);}
      up(p){const id=this.ids[p];while(p){const parent=(p-1)>>1;if(!this.less(id,this.ids[parent]))break;this.ids[p]=this.ids[parent];this.positions[this.ids[p]]=p;p=parent;}this.ids[p]=id;this.positions[id]=p;}
      down(p){const id=this.ids[p];while(p*2+1<this.ids.length){let c=p*2+1;if(c+1<this.ids.length&&this.less(this.ids[c+1],this.ids[c]))c++;if(!this.less(this.ids[c],id))break;this.ids[p]=this.ids[c];this.positions[this.ids[p]]=p;p=c;}this.ids[p]=id;this.positions[id]=p;}
      add(id){if(this.positions[id]>=0)return;this.positions[id]=this.ids.length;this.ids.push(id);this.up(this.ids.length-1);}
      remove(id){const p=this.positions[id];if(p<0)return;const last=this.ids.pop();this.positions[id]=-1;if(p<this.ids.length){this.ids[p]=last;this.positions[last]=p;if(p&&this.less(last,this.ids[(p-1)>>1]))this.up(p);else this.down(p);}}
      top(){return this.ids.length?this.ids[0]:-1;}
    }
    const sources=Array.from({length:k},(_,j)=>new RowHeap(-1,j)),exchanges=Array.from({length:k},(_,a)=>Array.from({length:k},(_,b)=>a===b?null:new RowHeap(a,b)));
    for(let i=0;i<m;i++)if(remaining[i])for(let j=0;j<k;j++)if(columns[j])sources[j].add(i);
    const active=columns.map(v=>v>0),potential=Array(k+1).fill(0);let sent=0,totalCost=0;
    while(sent<needed){
      if(sent&&sent%128===0)yield {phase:"rounding",sent,needed};
      const distance=Array(k).fill(Infinity),previous=Array(k).fill(-2),rows=Array(k).fill(-1),seen=Array(k).fill(false);
      for(let j=0;j<k;j++){const i=sources[j].top();if(i>=0){distance[j]=costs[i][j]-potential[j];if(distance[j]<0)throw new Error('Potentiel source incohérent.');previous[j]=-1;rows[j]=i;}}
      for(let step=0;step<k;step++){
        let a=-1;for(let j=0;j<k;j++)if(!seen[j]&&Number.isFinite(distance[j])&&(a<0||distance[j]<distance[a]))a=j;
        if(a<0)break;seen[a]=true;
        for(let b=0;b<k;b++)if(a!==b&&!seen[b]){const i=exchanges[a][b].top();if(i<0)continue;const reduced=costs[i][b]-costs[i][a]+potential[a]-potential[b];if(reduced<0)throw new Error('Potentiel d’échange incohérent.');const next=distance[a]+reduced;if(next<distance[b]){distance[b]=next;previous[b]=a;rows[b]=i;}}
      }
      let target=-1,minimum=Infinity;
      for(let j=0;j<k;j++)if(columns[j]>0&&Number.isFinite(distance[j])){const d=distance[j]+potential[j]-potential[k];if(d<minimum){minimum=d;target=j;}}
      if(target<0)throw new Error('Arrondi contrôlé impossible : flot incomplet.');
      for(let j=0;j<k;j++)if(Number.isFinite(distance[j]))potential[j]+=distance[j];potential[k]+=minimum;
      const updates=new Map();let sourceRow=-1;
      for(let b=target;b>=0;){const a=previous[b],i=rows[b];if(i<0||a===-2)throw new Error('Chemin d’arrondi incomplet.');let mask=updates.get(i)??masks[i];if(mask&(1<<b))throw new Error('Cellule déjà arrondie.');mask|=1<<b;totalCost+=costs[i][b];if(a>=0){if(!(mask&(1<<a)))throw new Error('Échange d’arrondi invalide.');mask&=~(1<<a);totalCost-=costs[i][a];}else sourceRow=i;updates.set(i,mask);b=a;}
      for(const [i,mask] of updates){const old=masks[i],wasRemaining=remaining[i]>0;if(i===sourceRow)remaining[i]--;
        for(let b=0;b<k;b++)if(active[b]){const before=wasRemaining&&!(old&(1<<b)),after=remaining[i]>0&&!(mask&(1<<b));if(before&&!after)sources[b].remove(i);else if(!before&&after)sources[b].add(i);}
        for(let a=0;a<k;a++)if(active[a])for(let b=0;b<k;b++)if(a!==b&&active[b]){const before=(old&(1<<a))&&!(old&(1<<b)),after=(mask&(1<<a))&&!(mask&(1<<b));if(before&&!after)exchanges[a][b].remove(i);else if(!before&&after)exchanges[a][b].add(i);}
        masks[i]=mask;
      }
      columns[target]--;sent++;
    }
    for(let i=0;i<m;i++)for(let j=0;j<k;j++)if(masks[i]&(1<<j))out[i][j]++;
    if(out.some((row,i)=>sum(row)!==rowTargets[i])||columnTargets.some((v,j)=>sum(out.map(row=>row[j]))!==v))throw new Error('L’arrondi ne respecte pas les deux marges.');
    return {matrix:out,units_added:sent,cost:totalCost/1e9,cost_resolution:1e-9,algorithm:'collapsed_party_graph'};
  }
  function controlledRoundFast(...args){return drainSteps(controlledRoundFastSteps(...args));}
  function controlledRound(matrix,rows,columns){return matrix.length>80&&columns.length<=16?controlledRoundFast(matrix,rows,columns):controlledRoundReference(matrix,rows,columns);}

  function* allocateVotesSteps({parties,shares,partyTargets,totalVotes,territories,territoryTotals,affinities,seed=123456,variations={regional_amplitudes:[.20,.16,.09],cycles:[1.5,1.25,1.1],local_min:.94,local_max:1.06},ipf={},regionalFrame=null}){
    const ids=parties.map(p=>typeof p==='string'?p:p.id),k=ids.length;
    if(!k||new Set(ids).size!==k)throw new Error('Les identifiants des partis doivent être uniques.');
    const percentages=partyTargets===undefined?ids.map(id=>Number(shares?.[id]??0)):null;
    if(percentages&&(percentages.some(v=>!Number.isFinite(v)||v<0)||Math.abs(accurateSum(percentages)-100)>1e-8))throw new Error('Les scores nationaux doivent totaliser 100 %.');
    if(partyTargets!==undefined&&(!Array.isArray(partyTargets)||partyTargets.length!==k||partyTargets.some(v=>!Number.isSafeInteger(v)||v<0)||sum(partyTargets)!==totalVotes))throw new Error('Les objectifs entiers des partis doivent totaliser les voix du parent.');
    if(!Number.isSafeInteger(totalVotes)||totalVotes<0)throw new Error('Le nombre de suffrages N doit être un entier positif ou nul représentable exactement.');
    const units=territories.slice().sort((a,b)=>stableCompare(a.id,b.id)),m=units.length;
    if(!m||new Set(units.map(t=>t.id)).size!==m)throw new Error('Les territoires doivent avoir des identifiants uniques.');
    if(units.some(t=>!Number.isFinite(t.population)||t.population<0||!Array.isArray(t.position)||t.position.length!==2||t.position.some(v=>!Number.isFinite(v))))throw new Error('Population ou position territoriale invalide.');
    const population=accurateSum(units.map(t=>t.population));if(!(population>0))throw new Error('La population totale doit être positive.');
    const categories=[...new Set(units.map(t=>t.category_id))],normalized={};
    for(const id of ids){const row=affinities[id];if(!row||categories.some(category=>!(row[category]>0)||!Number.isFinite(row[category]))||Object.values(row).some(v=>!(v>0)||!Number.isFinite(v)))throw new Error(`Affinités strictement positives requises pour ${id}.`);
      const maximum=Math.max(...Object.values(row));normalized[id]=Object.fromEntries(Object.entries(row).map(([category,value])=>[category,Number((value/maximum).toPrecision(14))]));
      if(categories.some(category=>!normalized[id][category]))throw new Error(`L’échelle des coefficients de ${id} dépasse la précision numérique.`);
    }
    const actualSeed=seedValue(seed),targets=partyTargets===undefined?targetTotals(percentages,totalVotes):partyTargets.slice(),reserved=territoryTotals===undefined&&totalVotes>=m?1:0;
    const volumes=territoryTotals===undefined?targetTotals(units.map(t=>t.population),totalVotes-reserved*m).map(v=>v+reserved):units.map(t=>territoryTotals[t.id]);
    if(volumes.some(v=>!Number.isSafeInteger(v)||v<0)||sum(volumes)!==totalVotes)throw new Error('Les volumes entiers des territoires doivent totaliser les voix du parent.');
    const variation=geographicVariations(units,ids,actualSeed,variations,regionalFrame),raw=[],initial=[];
    units.forEach((t,i)=>{raw.push(ids.map((id,j)=>totalVotes?volumes[i]*(targets[j]/totalVotes)*affinities[id][t.category_id]*variation.regional[i][j]*variation.local[i][j]:0));initial.push(ids.map((id,j)=>totalVotes?volumes[i]*(targets[j]/totalVotes)*normalized[id][t.category_id]*variation.regional[i][j]*variation.local[i][j]:0));});
    yield {phase:"weights"};
    const fit=yield*fitMarginsSteps(initial,volumes,targets,ipf);
    const rounded=units.length>80&&ids.length<=16?yield*controlledRoundFastSteps(fit.matrix,volumes,targets):controlledRoundReference(fit.matrix,volumes,targets);
    const rows=units.map((t,i)=>({...t,target_votes:volumes[i],votes:rounded.matrix[i],total_votes:sum(rounded.matrix[i]),percentages:rounded.matrix[i].map(v=>volumes[i]?100*v/volumes[i]:0),winner:ids[winner(rounded.matrix[i],targets)],affinity_coefficients:ids.map(id=>affinities[id][t.category_id]),regional_variation:variation.regional[i],local_variation:variation.local[i],initial_weights:raw[i]}));
    return {party_ids:ids,population,total_votes:totalVotes,targets,territories:rows,parameters:{seed:actualSeed,affinities:JSON.parse(JSON.stringify(affinities)),variations,ipf},adjustment:{method:'biproportional_ipf_min_cost',iterations:fit.iterations,max_absolute_error:fit.max_absolute_error,max_relative_error:fit.max_relative_error,absolute_tolerance:fit.absolute_tolerance,relative_tolerance:fit.relative_tolerance,rounding_units:rounded.units_added,rounding_cost:rounded.cost,rounding_cost_resolution:rounded.cost_resolution,minimum_one_vote:!!reserved,geographic_lengths:variation.lengths,geographic_origin:variation.origin,regional_phases:variation.phases}};
  }
  function allocateVotes(...args){return drainSteps(allocateVotesSteps(...args));}
  function defaults(config){return {shares:Object.fromEntries(config.parties.map(p=>[p.id,p.default_share])),totalVotes:config.default_total_votes,seed:config.default_seed,affinities:JSON.parse(JSON.stringify(config.geographic_model.affinities)),provinceAffinities:JSON.parse(JSON.stringify(config.province_model.affinities))};}
  function provincialSeatCounts(provinces,config){
    const population=p=>p.population??p.properties?.population??0,ordinary=provinces.filter(p=>p.id!=='province-16'),weights=ordinary.map(population);
    const allocation=sum(weights)?remainder(weights,config.blocks?.provincial??149):weights.map(()=>0),counts=new Map(ordinary.map((p,i)=>[p.id,allocation[i]]));counts.set('province-16',config.blocks?.vatican??1);
    for(const transfer of config.provincial_seat_adjustments||[]){if(!counts.has(transfer.from)||!counts.has(transfer.to)||!Number.isInteger(transfer.seats)||transfer.seats<0||counts.get(transfer.from)<transfer.seats)throw new Error('Transfert de sièges provinciaux invalide.');counts.set(transfer.from,counts.get(transfer.from)-transfer.seats);counts.set(transfer.to,counts.get(transfer.to)+transfer.seats);}
    return counts;
  }
  function districtParts(population,assignment,legacyDistrictId){
    const parts=Array.isArray(assignment)?assignment:[[assignment??Number(legacyDistrictId?.slice(-3)),population]];
    if(!parts.length||parts.some(p=>!Array.isArray(p)||p.length!==2||!Number.isInteger(p[0])||p[0]<1||p[0]>150||!Number.isSafeInteger(p[1])||p[1]<0)||new Set(parts.map(p=>p[0])).size!==parts.length||sum(parts.map(p=>p[1]))!==population)throw new Error('Affectation électorale communale invalide.');
    return parts.map(([number,population])=>({district_number:number,district_id:'circonscription-'+String(number).padStart(3,'0'),population}));
  }
  function districtContributions(votes,population,assignment,legacyDistrictId){
    const parts=districtParts(population,assignment,legacyDistrictId),volume=sum(votes);
    if(parts.length===1)return [{...parts[0],votes:votes.slice(),total_votes:volume}];
    const totals=targetTotals(parts.map(p=>p.population),volume),matrix=totals.map(n=>votes.map(v=>volume?n*v/volume:0)),rounded=controlledRound(matrix,totals,votes).matrix;
    return parts.map((p,i)=>({...p,votes:rounded[i],total_votes:totals[i]}));
  }
  function familyVoteVolumes(units,total){
    const ordered=units.slice().sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0),eligible=ordered.filter(u=>u.population>0).length,reserve=total>=eligible?1:0;
    if(ordered.some(u=>!Number.isSafeInteger(u.population)||u.population<0))throw new Error('Inscrits du vote familial invalides.');
    const volumes=targetTotals(ordered.map(u=>u.population-(u.population>0?reserve:0)),total-reserve*eligible).map((v,i)=>v+(ordered[i].population>0?reserve:0));
    if(volumes.some((v,i)=>v>ordered[i].population))throw new Error('Les suffrages dépassent les inscrits du vote familial.');
    return Object.fromEntries(ordered.map((u,i)=>[u.id,volumes[i]]));
  }
  function prepareSimulation(data,config,options={}){
    const input={...defaults(config),...options},model=config.geographic_model,ids=config.parties.map(p=>p.id),seed=seedValue(input.seed);
    if(!Number.isSafeInteger(input.totalVotes)||input.totalVotes<1)throw new Error('N doit être un entier strictement positif.');
    const source=config.municipal_electorate;if(!source||!Number.isSafeInteger(source.commune_count)||source.commune_count<715||source.cantons.length!==715)throw new Error('Le répertoire communal des 715 cantons est requis.');
    const features=layer=>data.features.filter(f=>f.properties?.layer===layer).sort((a,b)=>stableCompare(a.id,b.id));
    const provinces=features('provinces'),districts=features('districts'),cantons=features('cantons'),cantonLookup=new Map(cantons.map(f=>[f.id,f]));
    if(provinces.length!==16||districts.length!==150||cantons.length!==715)throw new Error('Couverture administrative incomplète.');
    const districtLookup=new Map(districts.map(f=>[f.id,f])),districtPopulations=new Map(districts.map(f=>[f.id,0]));
    const profiles=new Map(config.profiles.map(p=>[p.district_id,p])),cantonProfiles=new Map(config.canton_profiles.map(p=>[p.canton_id,p]));
    const jobs=provinces.map(feature=>({id:feature.id,feature,partitions:[],exceptions:[],population:0})),jobLookup=new Map(jobs.map(j=>[j.id,j]));
    let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
    const extend=point=>{x0=Math.min(x0,point[0]);y0=Math.min(y0,point[1]);x1=Math.max(x1,point[0]);y1=Math.max(y1,point[1]);};
    const seen=new Set();
    for(const partition of source.cantons){
      const f=cantonLookup.get(partition.id),n=partition.populations.length;
      if(!f||seen.has(partition.id)||!n||partition.categories.length!==n||partition.positions.length!==n||partition.categories.some(c=>!Number.isInteger(c)||c<0||c>5))throw new Error('Partition communale invalide.');
      if(partition.districts&&partition.districts.length!==n)throw new Error('Affectations communales incomplètes.');
      for(let i=0;i<n;i++)for(const part of districtParts(partition.populations[i],partition.districts?.[i],f.properties.district_id)){
        if(districtLookup.get(part.district_id)?.properties.province_id!==f.properties.province_id)throw new Error('Une affectation électorale traverse une province.');
        districtPopulations.set(part.district_id,districtPopulations.get(part.district_id)+part.population);
      }
      seen.add(partition.id);const job=jobLookup.get(f.properties.province_id);if(!job)throw new Error('Province de canton inconnue.');
      job.partitions.push({partition,feature:f});job.population+=sum(partition.populations);partition.positions.forEach(extend);
      if(sum(partition.populations)!==f.properties.population_estimated)throw new Error('Population du canton différente de la somme de ses communes.');
    }
    if(source.independent_districts)for(const f of districts)if(f.properties.electoral_region_id!=='metropole-edgarville'&&districtPopulations.get(f.id)!==f.properties.population_estimated)throw new Error('Population de circonscription différente de ses sections communales.');
    for(const f of districts)if(f.properties.electoral_region_id==='metropole-edgarville'){
      const profile=profiles.get(f.id),city=config.metropolitan_election?.cities.find(c=>c.district_id===f.id),t={id:f.id,name:f.properties.name,metropolitan_city_id:city?.id,metropolitan_city_name:city?.name,level:'metropolitan_district',district_id:f.id,province_id:f.properties.province_id,number:f.properties.number,population:f.properties.population_estimated,position:f.properties.label_position,category_id:profile.category_id,profile};
      jobLookup.get(t.province_id).exceptions.push(t);jobLookup.get(t.province_id).population+=t.population;extend(t.position);
    }
    const vf=provinces.find(f=>f.id==='province-16'),category=model.categories.find(c=>c.id===model.vatican_category_id);
    const vatican={id:'vatican-votes',name:vf.properties.name,level:'vatican',district_id:null,province_id:vf.id,number:null,population:vf.properties.population,position:vf.properties.label_position,category_id:category.id,profile:{kind:'vatican',profile_label:category.label,category_id:category.id,category_basis:model.vatican_category_basis}};
    jobLookup.get(vf.id).exceptions.push(vatican);jobLookup.get(vf.id).population+=vatican.population;extend(vatican.position);
    if(sum(jobs.map(j=>j.exceptions.length))!==8)throw new Error('La métropole et le Vatican doivent former huit unités d’exception.');
    for(const job of jobs)if(job.population!==job.feature.properties.population)throw new Error('Population provinciale différente de ses unités locales : '+job.id);
    const v=geographicVariations([{position:[x0,y0]},{position:[x1,y1]}],ids,seed,model.variations),frame={origin:v.origin,lengths:v.lengths,phases:v.phases};
    const foreignRegions=config.foreign_electorate?.regions||[],affinities=JSON.parse(JSON.stringify(input.provinceAffinities));
    if(new Set(foreignRegions.map(r=>r.id)).size!==foreignRegions.length)throw new Error('Identifiants étrangers dupliqués.');
    for(const region of foreignRegions){if(!Number.isSafeInteger(region.registered)||region.registered<1||!Number.isInteger(region.seat_count)||region.seat_count<1||ids.some(id=>!(region.affinities[id]>0)||!Number.isFinite(region.affinities[id])))throw new Error('Électorat étranger invalide.');for(const id of ids)affinities[id][region.id]=region.affinities[id];}
    const foreignUnits=foreignRegions.map(r=>({id:r.id,name:r.name,level:'foreign_electorate',province_id:null,district_id:null,feature_id:r.feature_id,registered:r.registered,population:r.registered,position:r.position,category_id:r.id,seat_count:r.seat_count,no_variation:true}));
    const allocation=allocateVotes({parties:ids,shares:input.shares,totalVotes:input.totalVotes,territoryTotals:input.participation?familyVoteVolumes([...jobs.map(j=>({id:j.id,population:j.population})),...foreignUnits],input.totalVotes):undefined,territories:[...jobs.map(j=>({id:j.id,name:j.feature.properties.name,population:j.population,position:j.feature.properties.label_position,category_id:j.id})),...foreignUnits],affinities,seed,variations:model.variations,ipf:{...model.ipf,...input.ipf},regionalFrame:frame});
    const targets=new Map(allocation.territories.map(t=>[t.id,t]));jobs.forEach(j=>{j.target=targets.get(j.id);j.partitions.sort((a,b)=>stableCompare(a.partition.id,b.partition.id));});
    return {input:{...input,seed,seed_mode:input.seed===null||input.seed===''?'random':'fixed'},ids,config,model,frame,provinces,districts,cantons,profiles,cantonProfiles,jobs,allocation,foreignResults:allocation.territories.filter(t=>t.level==='foreign_electorate')};
  }
  function* allocateProvinceSteps(plan,job){
    if(typeof job==='string')job=plan.jobs.find(j=>j.id===job);if(!job)throw new Error('Province inconnue.');
    const units=[];
    for(const {partition,feature} of job.partitions)for(let i=0;i<partition.populations.length;i++)units.push({id:'commune-'+partition.id.slice(7)+'-'+String(i+1).padStart(3,'0'),level:'commune',canton_id:partition.id,municipal_index:i,district_id:feature.properties.district_id,district_assignment:partition.districts?.[i],province_id:job.id,population:partition.populations[i],position:partition.positions[i],category_id:plan.config.municipal_electorate.categories[partition.categories[i]]});
    units.push(...job.exceptions);
    const allocation=yield*allocateVotesSteps({parties:plan.ids,partyTargets:job.target.votes,totalVotes:job.target.total_votes,territories:units,territoryTotals:plan.input.participation?familyVoteVolumes(units,job.target.total_votes):undefined,affinities:plan.input.affinities,seed:plan.input.seed,variations:plan.model.variations,ipf:{...plan.model.ipf,...plan.input.ipf},regionalFrame:plan.frame});
    const compact=new Map(job.partitions.map(({partition,feature})=>[partition.id,{canton_id:partition.id,aggregation_only:true,district_numbers:partition.populations.map((p,i)=>Array.isArray(partition.districts?.[i])?null:partition.districts?.[i]??Number(feature.properties.district_id?.slice(-3))),district_parts:{},party_targets:Array(plan.ids.length).fill(0),total_votes:0,totals:Array(partition.populations.length),votes:Array(partition.populations.length),winners:Array(partition.populations.length)}])),exceptions=[];
    for(const t of allocation.territories)if(t.level==='commune'){
      const c=compact.get(t.canton_id),i=t.municipal_index;c.totals[i]=t.total_votes;c.votes[i]=t.votes;c.winners[i]=t.total_votes?plan.ids.indexOf(t.winner):-1;c.total_votes+=t.total_votes;t.votes.forEach((v,j)=>c.party_targets[j]+=v);if(Array.isArray(t.district_assignment))c.district_parts[i]=districtContributions(t.votes,t.population,t.district_assignment,t.district_id);
    }else exceptions.push(t);
    return {province_id:job.id,party_targets:job.target.votes.slice(),total_votes:job.target.total_votes,municipal_results:[...compact.values()],exceptions,adjustment:allocation.adjustment,unit_count:units.length};
  }
  function allocateProvince(...args){return drainSteps(allocateProvinceSteps(...args));}
  function finishSimulation(plan,packets){
    const {ids,config,input,model,allocation}=plan,k=ids.length,packetsById=new Map(packets.map(p=>[p.province_id,p]));
    if(packetsById.size!==16||packets.length!==16)throw new Error('Les 16 résultats provinciaux sont requis.');
    const municipal=[],exceptions=[];
    for(const job of plan.jobs){const packet=packetsById.get(job.id);if(!packet||packet.municipal_results.length!==job.partitions.length)throw new Error('Résultat provincial incomplet.');
      const votes=Array(k).fill(0);let volume=0;const expected=new Map(job.partitions.map(p=>[p.partition.id,p.partition.populations.length])),seen=new Set(),expectedExceptions=new Set(job.exceptions.map(e=>e.id)),seenExceptions=new Set();
      for(const c of packet.municipal_results){if(seen.has(c.canton_id)||expected.get(c.canton_id)!==c.votes.length||c.votes.length!==c.totals.length||c.votes.some((row,i)=>row.length!==k||row.some(v=>!Number.isSafeInteger(v)||v<0)||sum(row)!==c.totals[i]))throw new Error('Résultat communal incohérent.');seen.add(c.canton_id);const columns=ids.map((_,j)=>sum(c.votes.map(row=>row[j])));if(columns.some((v,j)=>v!==c.party_targets[j])||sum(c.totals)!==c.total_votes)throw new Error('Agrégation cantonale incohérente.');for(const row of c.votes)row.forEach((v,j)=>votes[j]+=v);volume+=sum(c.totals);municipal.push(c);}
      if(packet.exceptions.length!==job.exceptions.length)throw new Error('Unités d’exception incomplètes.');
      for(const e of packet.exceptions){if(!expectedExceptions.has(e.id)||seenExceptions.has(e.id)||e.province_id!==job.id||e.votes.length!==k||e.votes.some(v=>!Number.isSafeInteger(v)||v<0)||sum(e.votes)!==e.total_votes)throw new Error('Unité d’exception incohérente.');seenExceptions.add(e.id);e.votes.forEach((v,j)=>votes[j]+=v);volume+=e.total_votes;exceptions.push(e);}
      if(volume!==job.target.total_votes||votes.some((v,j)=>v!==job.target.votes[j]))throw new Error('L’enveloppe provinciale n’est pas respectée : '+job.id);
    }
    municipal.sort((a,b)=>stableCompare(a.canton_id,b.canton_id));const municipalLookup=new Map(municipal.map(c=>[c.canton_id,c]));
    if(municipalLookup.size!==715||sum(municipal.map(c=>c.votes.length))!==config.municipal_electorate.commune_count||exceptions.length!==8)throw new Error('Couverture communale incomplète.');
    const summarise=(feature,children,profile)=>{const votes=Array(k).fill(0);let volume=0;for(const row of children){row.votes.forEach((v,j)=>votes[j]+=v);volume+=row.target_votes??row.total_votes;}return {id:feature.id,name:feature.properties.name,number:feature.properties.number,metropolitan_city_id:feature.properties.metropolitan_city_id,metropolitan_city_name:feature.properties.metropolitan_city_name,province_id:feature.properties.province_id,population:feature.properties.population_estimated??feature.properties.population,profile,votes,total_votes:sum(votes),target_votes:volume,percentages:votes.map(v=>volume?100*v/volume:0),winner:ids[winner(votes,allocation.targets)]};};
    const cantonResults=plan.cantons.map(f=>{const c=municipalLookup.get(f.id);if(!c)throw new Error('Canton sans communes.');return {...summarise(f,c.votes.map((votes,i)=>({votes,total_votes:c.totals[i]})),plan.cantonProfiles.get(f.id)),level:'canton',district_id:f.properties.district_id,district_ids:f.properties.district_ids??[f.properties.district_id],category_id:null,position:f.properties.label_position,aggregation_only:true,commune_count:c.votes.length};});
    const districtChildren=new Map(plan.districts.map(f=>[f.id,[]]));
    for(const c of municipal)for(let i=0;i<c.votes.length;i++){
      const contributions=c.district_parts[i]??[{district_id:'circonscription-'+String(c.district_numbers[i]).padStart(3,'0'),votes:c.votes[i],total_votes:c.totals[i]}];
      for(const part of contributions)districtChildren.get(part.district_id).push(part);
    }
    for(const t of exceptions)if(t.district_id)districtChildren.get(t.district_id).push(t);
    const territories=[...cantonResults,...exceptions].sort((a,b)=>stableCompare(a.id,b.id)),districtResults=plan.districts.map(f=>({...summarise(f,districtChildren.get(f.id),plan.profiles.get(f.id)),canton_ids:f.properties.canton_ids??plan.cantons.filter(c=>c.properties.district_id===f.id).map(c=>c.id),commune_count:f.properties.commune_count}));
    const vatican=exceptions.find(t=>t.level==='vatican'),provinceResults=plan.provinces.map(f=>({...summarise(f,territories.filter(t=>t.province_id===f.id)),districts:districtResults.filter(d=>d.province_id===f.id).map(d=>d.id),district_seats:Array(k).fill(0),list_seats:Array(k).fill(0),list_seat_count:0}));
    const lookup=new Map(provinceResults.map(p=>[p.id,p])),districtSeats=Array(k).fill(0);
    for(const d of districtResults){const j=ids.indexOf(d.winner);districtSeats[j]++;lookup.get(d.province_id).district_seats[j]++;}
    const provincialCounts=provincialSeatCounts(provinceResults,config);provinceResults.forEach(p=>p.list_seat_count=provincialCounts.get(p.id));
    const provincialSeats=Array(k).fill(0);for(const p of provinceResults){p.list_seats=dhondt(p.votes,p.list_seat_count,allocation.targets);for(let j=0;j<k;j++)provincialSeats[j]+=p.list_seats[j];}
    const foreignResults=(plan.foreignResults||[]).map(t=>{const {initial_weights,regional_variation,local_variation,...r}=t;return {...r,list_seats:dhondt(r.votes,r.seat_count,allocation.targets)};}),foreignSeats=ids.map((_,j)=>sum(foreignResults.map(r=>r.list_seats[j])));
    const nationalVotes=ids.map((_,j)=>sum([...provinceResults,...foreignResults].map(p=>p.votes[j]))),national50=dhondt(nationalVotes,50,nationalVotes),national40=remainder(nationalVotes,40),totalSeats=ids.map((_,j)=>districtSeats[j]+provincialSeats[j]+national50[j]+national40[j]+foreignSeats[j]);
    territories.push(...foreignResults);
    const checks={municipal_targets:municipal.every(c=>c.votes.every((row,i)=>sum(row)===c.totals[i])),municipal_to_canton:cantonResults.every(c=>c.votes.every((v,j)=>v===sum(municipalLookup.get(c.id).votes.map(row=>row[j])))),territorial_targets:territories.every(t=>t.total_votes===t.target_votes),province_targets:provinceResults.every(p=>p.votes.every((v,j)=>v===plan.jobs.find(j=>j.id===p.id).target.votes[j])),national_targets:nationalVotes.every((v,j)=>v===allocation.targets[j]),elementary_to_district:districtResults.every(d=>d.votes.every((v,j)=>v===sum(districtChildren.get(d.id).map(t=>t.votes[j])))),local_to_province:provinceResults.every(p=>p.votes.every((v,j)=>v===sum([...districtResults,vatican].filter(d=>d.province_id===p.id).map(d=>d.votes[j])))),province_to_national:sum(nationalVotes)===input.totalVotes,integer_votes:true,seats:sum(totalSeats)===(config.assembly_size??397)&&sum(foreignSeats)===(config.blocks.foreign??0)&&sum(districtSeats)===150&&sum(provincialSeats)===150&&sum(national50)===50&&sum(national40)===40};
    if(Object.values(checks).some(v=>!v))throw new Error('Incohérence des totaux hiérarchiques.');
    return {parameters:{shares:{...input.shares},totalVotes:input.totalVotes,seed:input.seed,seed_mode:input.participation?.seed_mode??input.seed_mode,...(input.participation?{participation:JSON.parse(JSON.stringify(input.participation))}:{}),affinities:JSON.parse(JSON.stringify(input.affinities)),provinceAffinities:JSON.parse(JSON.stringify(input.provinceAffinities)),ipf:{...model.ipf,...input.ipf}},party_ids:ids,population:allocation.population,registered:allocation.population,total_votes:input.totalVotes,territories,territories_scope:'canton_aggregates_and_exceptions',municipal_results:municipal,cantons:cantonResults,districts:districtResults,vatican,provinces:provinceResults,foreign_results:foreignResults,province_targets:allocation.territories.filter(t=>t.level!=='foreign_electorate'),foreign_targets:allocation.territories.filter(t=>t.level==='foreign_electorate'),national:{votes:nationalVotes,percentages:nationalVotes.map(v=>100*v/input.totalVotes)},seats:{districts:districtSeats,provincial:provincialSeats,national50,national40,foreign:foreignSeats,total:totalSeats,total_count:sum(totalSeats),chamber_size:config.assembly_size??397,majority:config.majority??199},checks,adjustment:{...allocation.adjustment,method:'hierarchical_province_municipal_ipf_min_cost',province_details:packets.slice().sort((a,b)=>stableCompare(a.province_id,b.province_id)).map(p=>({id:p.province_id,unit_count:p.unit_count,...p.adjustment}))},distribution:{method:'hierarchical_province_municipal_ipf_min_cost',hierarchy:['national','provinces','communes','cantons_and_independent_districts'],elementary_scale:'communes',territory_count:config.municipal_electorate.commune_count+8+foreignResults.length,commune_count:config.municipal_electorate.commune_count,exception_count:8+foreignResults.length,province_model:{...config.province_model,affinities:input.provinceAffinities},model:{...model,affinities:input.affinities},variations:model.variations}};
  }
  function simulate(data,config,options={}){const plan=prepareSimulation(data,config,options);return finishSimulation(plan,plan.jobs.map(job=>allocateProvince(plan,job)));}
  return Object.freeze({remainder,dhondt,provincialSeatCounts,targetTotals,geographicVariations,fitMargins,controlledRound,controlledRoundFast,controlledRoundReference,allocateVotes,allocateVotesSteps,districtContributions,prepareSimulation,allocateProvince,allocateProvinceSteps,finishSimulation,simulate,defaults});
});
