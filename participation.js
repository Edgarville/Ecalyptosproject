/* One uniform turnout draw on the integer hundredth-of-a-percent grid. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.ElectionParticipation=factory();})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const rules=Object.freeze({edgarville:Object.freeze({minimum_percent:85,maximum_percent:97,salt:0x45d9f3b}),exandria:Object.freeze({minimum_percent:70,maximum_percent:95,salt:0x7f4a7c15})});
  function seedValue(value){
    if(value!==null&&value!==undefined&&value!==''){if(!Number.isInteger(value)||value<0||value>4294967295)throw new Error('La graine doit être un entier entre 0 et 4 294 967 295.');return value>>>0;}
    if(globalThis.crypto?.getRandomValues)return globalThis.crypto.getRandomValues(new Uint32Array(1))[0];
    return (Date.now()^Math.floor(Math.random()*4294967296))>>>0;
  }
  function voteTotal(registered,hundredths){
    if(!Number.isSafeInteger(registered)||registered<1||!Number.isInteger(hundredths)||hundredths<0||hundredths>10000)throw new Error('Inscrits ou participation invalides.');
    return Number((BigInt(registered)*BigInt(hundredths)+5000n)/10000n);
  }
  function draw({country,registered,seed=null}){
    const rule=rules[country];if(!rule)throw new Error('Pays de participation inconnu.');
    if(!Number.isSafeInteger(registered)||registered<1)throw new Error('Le nombre d’inscrits doit être un entier strictement positif.');
    const actualSeed=seedValue(seed),minimum=rule.minimum_percent*100,maximum=rule.maximum_percent*100,span=maximum-minimum+1,limit=Math.floor(4294967296/span)*span;
    let state=(actualSeed^rule.salt)>>>0,value;
    do{state=(state+0x6D2B79F5)>>>0;let t=state;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);value=(t^t>>>14)>>>0;}while(value>=limit);
    const hundredths=minimum+value%span;
    return Object.freeze({version:1,method:'single_uniform_hundredth_percent',draw_count:1,country,minimum_percent:rule.minimum_percent,maximum_percent:rule.maximum_percent,hundredths,percent:hundredths/100,registered,total_votes:voteTotal(registered,hundredths),seed:actualSeed,seed_mode:seed===null||seed===undefined||seed===''?'random':'fixed'});
  }
  return Object.freeze({rules,draw,voteTotal});
});
