/* Two local entry pages; compact deterministic checkpoints travel in the URL.
   This also works when file:// storage is isolated between HTML files. */
(function(root){
  'use strict';
  const country=root.MapPageCountry,prefix='#simulation=',countries=['edgarville','exandria'];
  const storageKeys=['edgarville-election-v2','edgarville-election-parties-v1','edgarville-night-mode','edgarville-night-speed','edgarville-election-type-v1','edgarville-municipal-vote-v1','exandria-election-v1'];
  let transport={version:1,states:{},settings:{}},adapter=null,navigating=false;
  function parse(text){try{const value=JSON.parse(text);return value?.version===1&&value.states&&value.settings?value:null;}catch(_){return null;}}
  const hash=root.location?.hash||'';
  if(hash.startsWith(prefix)){try{transport=parse(decodeURIComponent(hash.slice(prefix.length)))||transport;}catch(_){}}
  else{try{transport=parse(root.sessionStorage?.getItem('map-country-pages-v1'))||transport;}catch(_){}}
  for(const key of storageKeys)if(typeof transport.settings[key]==='string')try{root.localStorage?.setItem(key,transport.settings[key]);}catch(_){}
  function collectSettings(){for(const key of storageKeys)try{const value=root.localStorage?.getItem(key);if(value!==null&&value!==undefined)transport.settings[key]=value;}catch(_){}}
  function fragment(){return prefix+encodeURIComponent(JSON.stringify(transport));}
  function remember(){collectSettings();try{root.sessionStorage?.setItem('map-country-pages-v1',JSON.stringify(transport));}catch(_){}try{root.history?.replaceState(null,'',fragment());}catch(_){}return fragment();}
  async function navigate(id){
    if(!countries.includes(id)||id===country||navigating)return country;
    navigating=true;
    try{
      await adapter?.waitUntilReady?.();
      if(adapter)transport.states[country]=await adapter.capture();
      const suffix=remember();adapter?.pause?.();
      root.location.assign(id+'.html'+suffix);return id;
    }catch(error){navigating=false;adapter?.onError?.(error);throw error;}
  }
  root.MapPageBridge=Object.freeze({
    country,navigate,
    state(){return transport.states[country]||null;},
    register(value){adapter=value;},
    get navigating(){return navigating;},
    checkpoint(){if(adapter)transport.states[country]=adapter.capture();remember();return transport.states[country];}
  });
  root.addEventListener?.('pagehide',()=>{if(adapter&&!navigating){transport.states[country]=adapter.capture();remember();adapter.pause?.();}});
  root.addEventListener?.('pageshow',event=>{if(event.persisted){navigating=false;adapter?.resume?.(transport.states[country]);}});
})(window);
