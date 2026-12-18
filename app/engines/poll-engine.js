/* Mathématiques du sondage, indépendantes de l'interface et du dépouillement. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.EdgarvillePoll=factory();})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const sum=a=>a.reduce((s,v)=>s+v,0);
  function parameters({partyIds,scores,sampleSize,D=300}){
    if(!Array.isArray(partyIds)||partyIds.length<2||new Set(partyIds).size!==partyIds.length)throw new Error('Au moins deux identifiants de partis distincts sont requis.');
    if(!Number.isSafeInteger(sampleSize)||sampleSize<1)throw new Error('La taille du sondage doit être un entier strictement positif.');
    if(!Number.isFinite(D)||D<0)throw new Error('D doit être un nombre fini positif ou nul.');
    const values=partyIds.map(id=>Number(scores?.[id]));
    if(values.some(v=>!Number.isFinite(v)||v<0||v>100)||sum(values)<=0)throw new Error('Les scores du sondage doivent être compris entre 0 et 100, avec un total strictement positif.');
    const total=sum(values),q=values.map(v=>v/total);
    // q_i = p_i / somme(p_j) ; alpha_i = 1 + D*q_i.
    // D règle la concentration. La taille de l'échantillon est enregistrée,
    // mais ne remplace pas D, qui reste entièrement choisi par l'utilisateur.
    return {party_ids:partyIds.slice(),scores:Object.fromEntries(partyIds.map((id,i)=>[id,values[i]])),sampleSize,D,q,alpha:q.map(v=>1+D*v)};
  }
  function seedValue(value){
    if(value!==null&&value!==undefined&&value!==''){
      if(!Number.isInteger(value)||value<0||value>4294967295)throw new Error('La graine doit être un entier entre 0 et 4 294 967 295.');
      return value>>>0;
    }
    if(globalThis.crypto?.getRandomValues)return globalThis.crypto.getRandomValues(new Uint32Array(1))[0];
    return (Date.now()^Math.floor(Math.random()*4294967296))>>>0;
  }
  function draw(options){
    const p=parameters(options),seed=seedValue(options.seed),seed_mode=options.seed===null||options.seed===undefined||options.seed===''?'random':'fixed';
    let state=(seed^0xD171C417)>>>0;
    const uniform=()=>{state=(state+0x6D2B79F5)>>>0;let t=state;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return (((t^t>>>14)>>>0)+.5)/4294967296;};
    const normal=()=>Math.sqrt(-2*Math.log(uniform()))*Math.cos(2*Math.PI*uniform());
    function logGamma(shape){
      // Marsaglia–Tsang : alpha >= 1 grâce au terme +1 de la formule.
      // Les rejets internes produisent UNE variable Gamma, pas plusieurs
      // scénarios électoraux. Un Gamma indépendant par composante suffit
      // à construire exactement UN vecteur Dirichlet, sans moyenne ni sélection.
      const d=shape-1/3,c=1/(3*Math.sqrt(d));
      for(;;){const x=normal(),v0=1+c*x;if(v0<=0)continue;const v=v0*v0*v0,u=uniform();if(u<1-.0331*x*x*x*x||Math.log(u)<.5*x*x+d*(1-v+Math.log(v)))return Math.log(d)+Math.log(v);}
    }
    const logs=p.alpha.map(logGamma),maximum=Math.max(...logs),weights=logs.map(v=>Math.max(Number.MIN_VALUE,Math.exp(v-maximum))),total=sum(weights);
    const values=weights.map(v=>Math.max(Number.MIN_VALUE,100*(v/total))),largest=values.indexOf(Math.max(...values));
    // Correction exclusivement numérique de la somme ; aucun second tirage
    // multinomial n'est effectué, quel que soit le nombre réel de suffrages.
    for(let i=0;i<2;i++)values[largest]+=100-sum(values);
    return {...p,method:'single_dirichlet',draw_count:1,seed,seed_mode,percentages:Object.fromEntries(p.party_ids.map((id,i)=>[id,values[i]]))};
  }
  function publicParameters(p){if(!p)return undefined;return {method:p.method,draw_count:p.draw_count,scores:{...p.scores},sampleSize:p.sampleSize,D:p.D};}
  return Object.freeze({parameters,draw,publicParameters});
});
