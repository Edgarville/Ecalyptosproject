/* Local checkpoints shared by the two maps on the same origin. No network. */
(function(root){
  'use strict';
  const model=root.EcalyptosWeatherModel;if(!model)return;
  const databaseName='ecalyptos-weather',storageKey='ecalyptos-weather-v5',legacyStorageKeys=['ecalyptos-weather-v4','ecalyptos-weather-v3'],databaseKey='world-v5',storeName='checkpoints',maxEncoded=Math.ceil(model.cells*model.stateStride*4/3)*4+4;
  let opening=null,backend='memory',lastError='',memory=[];
  function open(){
    if(opening)return opening;
    opening=new Promise(resolve=>{
      if(!root.indexedDB){resolve(null);return;}
      let settled=false;const finish=db=>{if(settled){db?.close();return;}settled=true;root.clearTimeout(timeout);resolve(db);};
      const timeout=root.setTimeout(()=>finish(null),1500);
      try{const request=root.indexedDB.open(databaseName,1);request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains(storeName))request.result.createObjectStore(storeName);};request.onsuccess=()=>{request.result.onversionchange=()=>request.result.close();finish(request.result);};request.onerror=()=>{lastError='indexeddb';finish(null);};request.onblocked=()=>finish(null);}catch(_){lastError='indexeddb';finish(null);}
    });return opening;
  }
  function decode(record){
    if(!record)return null;try{
      if(record.values instanceof Float32Array)return record;
      if(typeof record.encoded!=='string'||record.encoded.length>maxEncoded)return null;
      const binary=root.atob(record.encoded),bytes=new Uint8Array(binary.length);for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
      if(bytes.length!==model.cells*model.stateStride*4&&bytes.length!==model.cells*24*4&&bytes.length!==model.cells*17*4)return null;
      const {encoded,...meta}=record;return {...meta,values:new Float32Array(bytes.buffer)};
    }catch(_){return null;}
  }
  function encode(record){const bytes=new Uint8Array(record.values.buffer,record.values.byteOffset,record.values.byteLength);let binary='';for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));const {values,...meta}=record;return {...meta,encoded:root.btoa(binary)};}
  function localRead(){const out=[];for(const key of [storageKey,...legacyStorageKeys])try{const raw=root.localStorage?.getItem(key);if(!raw||raw.length>maxEncoded*2+8192)continue;const records=JSON.parse(raw);if(Array.isArray(records))out.push(...records.map(decode).filter(Boolean));}catch(_){lastError='local-storage';}return out;}
  function eligible(record,surface,hour){return model.validCheckpoint(record,surface)&&record.hour<=hour;}
  function restore(records,surface){
    const current=records.filter(r=>r?.version===model.version).map(r=>model.upgradeCheckpoint(r,surface)).filter(Boolean);
    return current.length?current:records.map(r=>model.upgradeCheckpoint(r,surface)).filter(Boolean);
  }
  async function load(surface,hour){
    const db=await open();let records=[];
    if(db)try{const read=key=>new Promise((resolve,reject)=>{const tx=db.transaction(storeName,'readonly'),request=tx.objectStore(storeName).get(key);request.onsuccess=()=>resolve(request.result||[]);request.onerror=()=>reject(request.error);});records=await read(databaseKey);for(const key of ['world-v4','world'])if(!Array.isArray(records)||!records.length)records=await read(key);backend='indexeddb';}catch(_){lastError='indexeddb-read';}
    if(!Array.isArray(records))records=[];
    if(!records.length){records=localRead();if(records.length)backend='localStorage';}
    memory=restore(records,surface);if(!memory.length)memory=restore(localRead(),surface);return memory.filter(r=>eligible(r,surface,hour)).sort((a,b)=>b.hour-a.hour)[0]||null;
  }
  function merge(records,record){
    // Keep at most two checkpoints; a forecast or an older tab cannot replace the present.
    const byHour=new Map();for(const r of Array.isArray(records)?records:[])if(model.validCheckpoint(r,{key:record.surfaceKey})&&!byHour.has(r.hour))byHour.set(r.hour,r);
    if(!byHour.has(record.hour))byHour.set(record.hour,record);
    return [...byHour.values()].sort((a,b)=>b.hour-a.hour).slice(0,2);
  }
  async function save(record){
    if(!record||!model.validCheckpoint(record,{key:record.surfaceKey}))return false;
    const db=await open();
    if(db)try{
      memory=await new Promise((resolve,reject)=>{const tx=db.transaction(storeName,'readwrite'),store=tx.objectStore(storeName),request=store.get(databaseKey);let records;request.onsuccess=()=>{records=merge(request.result||[],record);store.put(records,databaseKey);};tx.oncomplete=()=>resolve(records);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});backend='indexeddb';return true;
    }catch(_){lastError='indexeddb-save';}
    memory=merge([...localRead(),...memory],record);
    try{if(!root.localStorage||typeof root.btoa!=='function')throw new Error('Unavailable storage');root.localStorage.setItem(storageKey,JSON.stringify(memory.map(encode)));for(const key of legacyStorageKeys)root.localStorage.removeItem?.(key);backend='localStorage';return true;}catch(_){lastError='storage-unavailable';backend='memory';return false;}
  }
  root.MapWeatherState=Object.freeze({load,save,get status(){return {backend,persistent:backend!=='memory',lastError};}});
})(window);
