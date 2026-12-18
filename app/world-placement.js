/* World layout is independent of the coordinates used by the election model. */
(function(root){
  'use strict';
  const config=Object.freeze({
    "version": 8,
    "id": "terrestrial-world-northern-cities",
    "sourceBounds": [
      -2148,
      444,
      -100,
      1604
    ],
    "translation": [
      7564,
      1163.25
    ],
    "additionalPlacements": [
      {
        "sourceId": "continent-extreme-orient",
        "sourceBounds": [
          3600,
          300,
          5648,
          1700
        ],
        "translation": [
          124.28,
          789.82
        ]
      },
      {
        "sourceId": "continent-austral",
        "sourceBounds": [
          2900,
          1780,
          4538.4,
          2856
        ],
        "translation": [
          517.568,
          -1860.8
        ]
      },
      {
        "sourceId": "continent-boreal",
        "sourceBounds": [
          2176.7,
          -434.5,
          3527.8,
          521.2
        ],
        "translation": [
          370.368,
          2113.024
        ]
      },
      {
        "sourceId": "continent-polaire",
        "sourceBounds": [
          3680,
          -1200,
          5420.8,
          89.45
        ],
        "translation": [
          1553.55,
          623.7521417101282
        ]
      },
      {
        "sourceId": "continent-principal",
        "sourceBounds": [
          0,
          0,
          1600,
          2047
        ],
        "translation": [
          0,
          -307.11704972104144
        ]
      }
    ],
    "alignment": {
      "cityId": "continent-extreme-orient-ville-lambda",
      "equatorWorldY": 1352.3365942389412,
      "equatorSouthOfCityKm": -1309.3295419230158,
      "equatorReference": "terrestrial_pole_midpoint",
      "sourceIds": [
        "continent-extreme-orient",
        "continent-austral",
        "continent-occidental"
      ],
      "layoutPolicy": "rigid_translations"
    },
    "displayBounds": [
      0,
      -500,
      7421.754550502456,
      3204.6731884778824
    ],
    "sourceHeight": 2047,
    "northernAlignment": {
      "manlim": {
        "latitude": 77,
        "cityId": "exandria-city-manlim"
      },
      "hemizdore": {
        "latitude": 82,
        "cityId": "continent-polaire-ville-hemizdore"
      },
      "arcticDistanceKm": 500,
      "layoutPolicy": "rigid_translations"
    }
  });
  const [dx,dy]=config.translation,[left,top,right,bottom]=config.sourceBounds;
  const pathCache=new Map(),prepared=new WeakSet();
  let land=[],additionalLand=[];
  const inSource=(x,y)=>x>=left-1e-6&&x<=right+1e-6&&y>=top-1e-6&&y<=bottom+1e-6;
  const inBounds=(x,y,b)=>x>=b[0]-1e-6&&x<=b[2]+1e-6&&y>=b[1]-1e-6&&y<=b[3]+1e-6;
  const additionalPlacement=(x,y)=>config.additionalPlacements.find(p=>inBounds(x,y,p.sourceBounds));
  // Only the original western drawing and the main Edgarville–Exandria
  // continent have precomputed render/transport caches. Other added lands
  // are already drawn through project().
  const cachedPlacements=[{sourceBounds:config.sourceBounds,translation:config.translation},...config.additionalPlacements.filter(p=>p.sourceId==='continent-principal')];
  const cachedPlacement=(x,y)=>cachedPlacements.find(p=>inBounds(x,y,p.sourceBounds));
  function project(coordinate,height=config.sourceHeight){
    const x=coordinate[0]*100,y=height-coordinate[1]*100;
    if(inSource(x,y))return [x+dx,y+dy];
    const placement=additionalPlacement(x,y);
    return placement?[x+placement.translation[0],y+placement.translation[1]]:[x,y];
  }
  function ringContains(ring,x,y){
    let inside=false;
    for(let i=0,j=ring.length-1;i<ring.length;j=i++){
      const a=ring[j],b=ring[i],vx=b[0]-a[0],vy=b[1]-a[1];
      const cross=(x-a[0])*vy-(y-a[1])*vx;
      if(Math.abs(cross)<=1e-7*Math.max(1,Math.hypot(vx,vy))&&x>=Math.min(a[0],b[0])-1e-7&&x<=Math.max(a[0],b[0])+1e-7&&y>=Math.min(a[1],b[1])-1e-7&&y<=Math.max(a[1],b[1])+1e-7)return true;
      if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])inside=!inside;
    }
    return inside;
  }
  function unproject(point,height=config.sourceHeight){
    let [x,y]=point;
    const contains=(p,a,b)=>a>=p.bounds[0]-1e-7&&a<=p.bounds[2]+1e-7&&b>=p.bounds[1]-1e-7&&b<=p.bounds[3]+1e-7&&ringContains(p.rings[0],a,b)&&!p.rings.slice(1).some(r=>ringContains(r,a,b));
    if(inSource(x-dx,y-dy)){
      const a=x-dx,b=y-dy;
      if(land.some(p=>contains(p,a,b)))return [a/100,(height-b)/100];
    }
    for(const placement of config.additionalPlacements){
      const a=x-placement.translation[0],b=y-placement.translation[1];
      if(inBounds(a,b,placement.sourceBounds)&&additionalLand.some(p=>p.placement===placement&&contains(p,a,b)))return [a/100,(height-b)/100];
    }
    return [x/100,(height-y)/100];
  }
  function translatePath(path){
    if(typeof path!=='string'||!path.startsWith('M'))return path;
    if(pathCache.has(path))return pathCache.get(path);
    let changed=false;
    const number=/[-+]?(?:\d*\.?\d+)(?:[eE][-+]?\d+)?/g;
    const result=path.replace(/M[^M]*/g,subpath=>{
      const start=subpath.match(number);
      if(!start||start.length<2)return subpath;
      const placement=cachedPlacement(Number(start[0]),Number(start[1]));
      if(!placement)return subpath;
      const [dx,dy]=placement.translation;
      changed=true;
      return subpath.replace(/([a-df-zA-DF-Z])([^a-df-zA-DF-Z]*)/g,(block,command,values)=>{
        if(command===command.toLowerCase()||command==='Z')return block;
        const numbers=values.match(number)?.map(Number)||[];
        if(!numbers.length)return block;
        const format=n=>String(Number(n.toFixed(9)));
        if(command==='H')return command+numbers.map(n=>format(n+dx)).join(',');
        if(command==='V')return command+numbers.map(n=>format(n+dy)).join(',');
        if(command==='A')return command+numbers.map((n,i)=>format(n+(i%7===5?dx:i%7===6?dy:0))).join(',');
        return command+numbers.map((n,i)=>format(n+(i%2?dy:dx))).join(',');
      });
    });
    if(changed)pathCache.set(path,result);
    return changed?result:path;
  }
  function translatedBounds(bounds){
    if(!Array.isArray(bounds)||bounds.length!==4||!bounds.every(Number.isFinite))return bounds;
    const [x0,y0,x1,y1]=bounds;
    const contained=cachedPlacements.find(p=>inBounds(x0,y0,p.sourceBounds)&&inBounds(x1,y1,p.sourceBounds));
    if(contained){const [dx,dy]=contained.translation;return [x0+dx,y0+dy,x1+dx,y1+dy];}
    // Keep mixed-country/tile bounds conservative. Exact country bounds are
    // recomputed from their raw geometry after the drawing caches are adapted.
    const result=[...bounds];let changed=false;
    for(const {sourceBounds:b,translation:[dx,dy]} of cachedPlacements){
      const a=Math.max(x0,b[0]),c=Math.max(y0,b[1]),d=Math.min(x1,b[2]),e=Math.min(y1,b[3]);
      if(a>d||c>e)continue;
      changed=true;result[0]=Math.min(result[0],a+dx);result[1]=Math.min(result[1],c+dy);result[2]=Math.max(result[2],d+dx);result[3]=Math.max(result[3],e+dy);
    }
    return changed?result:bounds;
  }
  function walkRender(value){
    if(!value||typeof value!=='object'||prepared.has(value))return;
    prepared.add(value);
    for(const key of Object.keys(value)){
      const child=value[key];
      if(typeof child==='string'&&child.startsWith('M')){
        // Detailed municipal and railway paths are large. Adapt each path on
        // first use, so opening the map need not redraw every zoom level.
        Object.defineProperty(value,key,{enumerable:true,configurable:true,get(){
          const translated=translatePath(child);
          Object.defineProperty(value,key,{value:translated,writable:true,enumerable:true,configurable:true});
          return translated;
        }});
      }
      else if((key==='bounds'||key==='bbox')&&Array.isArray(child))value[key]=translatedBounds(child);
      else if(child&&typeof child==='object')walkRender(child);
    }
  }
  function renderPayload(payload){
    if(!payload||prepared.has(payload))return payload;
    if(Array.isArray(payload.tiles)&&Number.isFinite(payload.tile_size)){
      const size=payload.tile_size;
      for(const row of payload.tiles)if(Array.isArray(row)){
        const placement=cachedPlacement((row[0]+.5)*size,(row[1]+.5)*size);
        if(placement){row[0]+=placement.translation[0]/size;row[1]+=placement.translation[1]/size;}
      }
    }
    if(Array.isArray(payload.cells))for(const cell of payload.cells)cell[2]=translatedBounds(cell[2]);
    walkRender(payload);
    return payload;
  }
  function geometryBounds(geometry){
    let bounds=[Infinity,Infinity,-Infinity,-Infinity];
    function walk(coordinates){
      if(typeof coordinates[0]==='number'){
        const [x,y]=project(coordinates);
        bounds=[Math.min(bounds[0],x),Math.min(bounds[1],y),Math.max(bounds[2],x),Math.max(bounds[3],y)];
      }else for(const item of coordinates)walk(item);
    }
    walk(geometry.coordinates);return bounds;
  }
  function prepareTransport(data){
    // Transport tables are drawing inputs in world units. Stations and routes
    // follow their continent without changing IDs, timetables or lengths.
    const positioned=new WeakSet();
    const shiftPoint=(point,index=0)=>{
      if(Array.isArray(point)&&!positioned.has(point)&&Number.isFinite(point[index])&&Number.isFinite(point[index+1])){
        const placement=cachedPlacement(point[index],point[index+1]);
        if(placement){point[index]+=placement.translation[0];point[index+1]+=placement.translation[1];positioned.add(point);}
      }
    };
    for(const row of data.terServiceData?.stations||[])shiftPoint(row,2);
    for(const tracks of [data.terServiceData?.tracks,data.metroRenderData?.extra_tracks])for(const row of tracks||[])row[5]=translatedBounds(row[5]);
    for(const row of data.terServiceData?.lines||[]){
      row[5]=translatedBounds(row[5]);
      for(const point of row[6]||[])shiftPoint(point);
    }
    const seen=new WeakSet();
    function positions(value){
      if(!value||typeof value!=='object'||seen.has(value))return;seen.add(value);
      for(const key of Object.keys(value)){
        if(Object.getOwnPropertyDescriptor(value,key).get)continue;
        const child=value[key];
        if(['position','start_position','end_position'].includes(key))shiftPoint(child);
        else if(['anchors','portals','halts','stations'].includes(key)&&Array.isArray(child))for(const point of child)shiftPoint(point);
        if(child&&typeof child==='object')positions(child);
      }
    }
    for(const key of ['railwayData','trainServiceData','terServiceData','metroRenderData','terData']){walkRender(data[key]);positions(data[key]);}
  }
  function prepareData(data){
    if(data.__worldPlacement===config.id)return;
    const features=data.geography.features;
    land=[];additionalLand=[];
    for(const feature of features){
      if(!['territory','foreign_countries'].includes(feature.properties.layer))continue;
      const polygons=feature.geometry.type==='Polygon'?[feature.geometry.coordinates]:feature.geometry.coordinates;
      for(const polygon of polygons){
        const first=polygon[0][0];
        const x=first[0]*100,y=config.sourceHeight-first[1]*100;
        const placement=config.additionalPlacements.find(p=>p.sourceId===feature.properties.source_id)||additionalPlacement(x,y),hydra=inSource(x,y);
        if(!hydra&&!placement)continue;
        const rings=polygon.map(r=>r.map(p=>[p[0]*100,config.sourceHeight-p[1]*100]));
        const xs=rings[0].map(p=>p[0]),ys=rings[0].map(p=>p[1]);
        const record={rings,bounds:[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)]};
        if(hydra)land.push(record);else additionalLand.push({...record,placement});
      }
    }
    // These are drawing caches only. In particular, electionConfig, settlement
    // rows, canton geometries and compact municipal data retain their inputs.
    // The added continents have no drawing caches: their country
    // paths and cities use project() directly. The cache adapter handles the
    // original main continent and Hydraïque's western source drawing.
    for(const key of ['mapRenderData','tracedOutlineRenderData','communeMapManifest','exandriaGeographyData','exandriaDistrictRender'])walkRender(data[key]);
    walkRender(data.exandriaSettlementData?.mesh_manifest);
    prepareTransport(data);
    // Annexed islands retain their own source placement. Append their displayed
    // outlines after adapting the existing caches, preserving the old coast.
    for(const annex of data.territorialAnnexations||[]){
      const polygons=annex.geometry.type==='Polygon'?[annex.geometry.coordinates]:annex.geometry.coordinates;
      const path=polygons.map(poly=>poly.map(ring=>ring.map((point,i)=>(i?'L':'M')+project(point).map(n=>+n.toFixed(3)).join(',')).join('')+'Z').join('')).join('');
      const outlines=data.tracedOutlineRenderData?.paths?.neighbors;
      if(outlines&&typeof outlines[annex.country_id]==='string')outlines[annex.country_id]+=path;
      const cached=data.mapRenderData?.features?.[annex.country_id];
      if(cached){
        const points=polygons.reduce((n,poly)=>n+poly.reduce((sum,ring)=>sum+ring.length,0),0);
        cached.paths=cached.paths.map(p=>p+path);
        if(Array.isArray(cached.points))cached.points=cached.points.map(n=>n+points);
        if(Number.isFinite(cached.full_points))cached.full_points+=points;
      }
    }
    const byId=new Map(features.filter(f=>['Polygon','MultiPolygon'].includes(f.geometry.type)).map(f=>[f.id,f]));
    for(const [id,record]of Object.entries(data.mapRenderData.features)){
      const feature=byId.get(id);if(feature)record.bounds=geometryBounds(feature.geometry);
    }
    data.__worldPlacement=config.id;
  }
  const api=Object.freeze({config,project,unproject,translatePath,translatedBounds,renderPayload,prepareData,geometryBounds});
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(root.MapPageData){prepareData(root.MapPageData);root.WorldPlacement=api;}
})(typeof window!=='undefined'?window:globalThis);
