/* Shared weather view v5: evolving atmosphere, local checkpoints and Canvas winds. */
(function(root){
  'use strict';const model=root.EcalyptosWeatherModel;if(!model)return;
  function mount({svg,world,parent,viewport,planet,el,data,project,getCamera,onRefresh}){
    if(!planet)return null;
    const get=id=>document.getElementById(id),panel=get('weather-panel'),clock=get('weather-time'),status=get('weather-status'),flowToggle=get('weather-flow-toggle'),windCanvas=get('weather-wind-canvas');
    const layer=el('g',{id:'weather-layer',display:'none','pointer-events':'none','aria-hidden':'true'},null);world.insertBefore(layer,parent);
    const northFill=el('rect',{x:0,y:planet.navigationNorth,width:planet.width,height:planet.polarMargin},layer),southFill=el('rect',{x:0,y:planet.southPole,width:planet.width,height:planet.polarMargin},layer);
    const defs=el('defs',{},layer),clip=el('clipPath',{id:'weather-temperature-clip',clipPathUnits:'userSpaceOnUse'},defs);el('rect',{x:0,y:planet.northPole,width:planet.width,height:planet.height},clip);
    const imageAttributes={x:0,y:planet.northPole,width:planet.width,height:planet.height,preserveAspectRatio:'none','clip-path':'url(#weather-temperature-clip)'};
    const raster=el('image',{...imageAttributes,id:'weather-temperature-raster',opacity:.93},layer),cloudImage=el('image',{...imageAttributes,id:'weather-cloud-raster',opacity:.55},layer);
    const borders=el('g',{id:'weather-country-borders',fill:'none',stroke:'#273b48','stroke-opacity':.48},layer),isobars=el('path',{id:'weather-isobars',fill:'none',stroke:'#334c69','stroke-opacity':.48,'stroke-width':.7,'vector-effect':'non-scaling-stroke'},layer),frontLayer=el('g',{id:'weather-fronts-layer'},layer),pressureLayer=el('g',{id:'weather-pressure-labels'},layer);
    const prefs={field:'temperature',forecast:0,flows:true,clouds:true,fronts:true,majorOnly:true};
    const cache=new Map(),scratch=new Float64Array(model.stride),auxScratch=new Float64Array(model.stride),rgb=new Uint8ClampedArray(3),timeFormatter=new Intl.DateTimeFormat('fr-FR',{timeZone:'UTC',day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}),reduced=root.matchMedia?.('(prefers-reduced-motion: reduce)');
    let enabled=false,mask=null,elevation=null,biomes=null,lakes=null,estimated=null,surface=null,frames=null,pendingHour=null,worker=null,workerUrl=null,workerTimer=null,fallbackTimer=null,requestId=0,timer=null,animation=null,previous=0,lastPaint=0,lastRaster=0,lastSample=null,camera=null,particles=new Float32Array(0),pixelRatio=1,failedWorker=false,pointerSampleTime=0,checkpoint=null,storageReady=null,computeProgress=0,simulationInfo=null,simulationError='',savePromise=null;
    let heatCanvas=null,heatContext=null,heatPixels=null,cloudCanvas=null,cloudContext=null,cloudPixels=null,precipCanvas=null,precipContext=null,precipPixels=null,windContext=null,maskReady=false;
    const stats={computations:0,workerComputations:0,fallbackComputations:0,lastComputeMs:0,rasterUpdates:0,animationFrames:0,landCells:0,iceCells:0,terrainCells:0,lastAnimationMs:0,simulationSteps:0,storageBackend:'memory',restored:false};
    const baseTime=()=>root.MapCalendar?.dateAt().getTime()??Date.now(),targetTime=()=>baseTime()+prefs.forecast*3600000,targetHour=()=>Math.floor(targetTime()/3600000),fraction=()=>frames?Math.max(0,Math.min(1,targetTime()/3600000-frames.hour)):0;
    function attrs(){const ready=Boolean(frames&&frames.hour===targetHour());layer.setAttribute('data-weather-status',ready?'ready':'loading');panel.setAttribute('data-weather-status',ready?'ready':'loading');panel.setAttribute('aria-busy',String(!ready));raster.setAttribute('opacity',ready?.93:.35);cloudImage.setAttribute('visibility',ready?'visible':'hidden');frontLayer.setAttribute('visibility',ready?'visible':'hidden');pressureLayer.setAttribute('visibility',ready?'visible':'hidden');for(const [k,v]of Object.entries({hour:frames?.hour??'',field:prefs.field,forecast:prefs.forecast,cache:cache.size,version:model.version}))layer.setAttribute('data-weather-'+k,v);}
    function pathFor(geometry){const polygons=geometry.type==='Polygon'?[geometry.coordinates]:geometry.type==='MultiPolygon'?geometry.coordinates:[];return polygons.map(poly=>poly.map(ring=>ring.map((p,i)=>(i?'L':'M')+project(p).join(',')).join('')+'Z').join('')).join('');}
    function segmentDistance(x,y,a,b){const dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy||1)));return (x-a[0]-t*dx)**2+(y-a[1]-t*dy)**2;}
    function prepareLand(){
      if(maskReady)return;maskReady=true;mask=new Uint8Array(model.cells);elevation=new Float32Array(model.cells);
      const landCanvas=document.createElement('canvas');landCanvas.width=model.columns;landCanvas.height=model.rows;const ctx=landCanvas.getContext?.('2d',{willReadFrequently:true});
      const countryPaths=[];
      if(ctx&&typeof root.Path2D==='function')ctx.setTransform(model.columns/planet.width,0,0,model.rows/planet.height,0,-planet.northPole*model.rows/planet.height);
      for(const f of data.features){
        const kind=f.properties.layer;if(!['territory','foreign_countries','polar_ice','lakes','foreign_lakes'].includes(kind))continue;
        let d;if(kind==='polar_ice'){const c=f.properties.coast_world,p=f.properties.pole_world_y;d=c.map((p,i)=>(i?'L':'M')+p.join(',')).join('')+`L${c.at(-1)[0]},${p}L${c[0][0]},${p}Z`;}else d=pathFor(f.geometry);
        if(!d)continue;if(['territory','foreign_countries'].includes(kind))countryPaths.push(d);
        if(ctx&&typeof root.Path2D==='function'&&!['lakes','foreign_lakes'].includes(kind)){ctx.fillStyle=kind==='polar_ice'?'#ff0000':'#0000ff';const path=new root.Path2D(d);for(const shift of [-planet.width,0,planet.width]){ctx.save();ctx.translate(shift,0);ctx.fill(path,'evenodd');ctx.restore();}}
      }
      if(ctx&&typeof root.Path2D==='function'){
        ctx.globalCompositeOperation='destination-out';for(const f of data.features.filter(f=>['lakes','foreign_lakes'].includes(f.properties.layer))){const d=pathFor(f.geometry);if(!d)continue;const path=new root.Path2D(d);for(const shift of [-planet.width,0,planet.width]){ctx.save();ctx.translate(shift,0);ctx.fill(path,'evenodd');ctx.restore();}}
        const p=ctx.getImageData(0,0,model.columns,model.rows).data;for(let i=0;i<model.cells;i++){mask[i]=p[i*4+3]>100?(p[i*4]>p[i*4+2]?2:1):0;if(mask[i])stats.landCells++;if(mask[i]===2)stats.iceCells++;}
      }
      for(const d of countryPaths)el('path',{d,'vector-effect':'non-scaling-stroke','stroke-width':.8},borders);
      const ridges=(root.WeatherTerrainData?.features||[]).map(f=>({points:f.geometry.coordinates.map(project),height:f.properties.elevation_m,width:f.properties.half_width_world}));
      for(let y=0;y<model.rows;y++)for(let x=0;x<model.columns;x++){
        const i=y*model.columns+x;if(!mask[i])continue;const wx=(x+.5)/model.columns*planet.width,wy=planet.northPole+(y+.5)/model.rows*planet.height;
        for(const ridge of ridges){let distance=Infinity;for(let j=1;j<ridge.points.length;j++)for(const shift of [-planet.width,0,planet.width])distance=Math.min(distance,segmentDistance(wx+shift,wy,ridge.points[j-1],ridge.points[j]));if(distance<ridge.width*ridge.width*16)elevation[i]=Math.max(elevation[i],ridge.height*Math.exp(-.5*distance/(ridge.width*ridge.width)));}
        if(elevation[i]>100)stats.terrainCells++;
      }
      biomes=new Uint8Array(model.cells);lakes=new Uint8Array(model.cells);estimated=new Uint8Array(model.cells).fill(1);
      const propertyCanvas=document.createElement('canvas');propertyCanvas.width=model.columns;propertyCanvas.height=model.rows;const propertyContext=propertyCanvas.getContext?.('2d',{willReadFrequently:true});
      if(propertyContext&&typeof root.Path2D==='function')for(const kind of ['lakes','biomes']){
        propertyContext.setTransform(1,0,0,1,0,0);propertyContext.clearRect(0,0,model.columns,model.rows);propertyContext.setTransform(model.columns/planet.width,0,0,model.rows/planet.height,0,-planet.northPole*model.rows/planet.height);
        const features=kind==='lakes'?data.features.filter(f=>['lakes','foreign_lakes'].includes(f.properties.layer)):(root.WeatherSurfaceData?.features||[]);
        for(const f of features){const d=pathFor(f.geometry);if(!d)continue;const code=Number(f.properties.biome);if(kind==='biomes'&&(!Number.isInteger(code)||code<1||code>5))continue;propertyContext.fillStyle=kind==='lakes'?'#ffffff':'#'+code.toString(16).padStart(2,'0')+(f.properties.estimated===false?'00':'01')+'00';const path=new root.Path2D(d);for(const shift of [-planet.width,0,planet.width]){propertyContext.save();propertyContext.translate(shift,0);propertyContext.fill(path,'evenodd');propertyContext.restore();}}
        const pixels=propertyContext.getImageData(0,0,model.columns,model.rows).data;for(let i=0;i<model.cells;i++)if(pixels[i*4+3]>100){if(kind==='lakes'&&!mask[i])lakes[i]=1;else if(kind==='biomes'&&mask[i]===1&&pixels[i*4]>=1&&pixels[i*4]<=5){biomes[i]=pixels[i*4];estimated[i]=pixels[i*4+1]?1:0;}}
      }
      surface=model.prepareSurface(mask,elevation,{biomes,lakes,estimated});let hash=2166136261;for(const value of mask)hash=Math.imul(hash^value,16777619);
      for(const [k,v]of Object.entries({'mask-hash':(hash>>>0).toString(16),'land-cells':stats.landCells,'ice-cells':stats.iceCells,'terrain-cells':stats.terrainCells,'terrain-ridges':ridges.length}))layer.setAttribute('data-weather-'+k,v);
      heatCanvas=document.createElement('canvas');heatCanvas.width=model.columns+2;heatCanvas.height=model.rows;heatContext=heatCanvas.getContext?.('2d');if(heatContext)heatPixels=heatContext.createImageData(heatCanvas.width,heatCanvas.height);
      cloudCanvas=document.createElement('canvas');cloudCanvas.width=model.renderColumns+2;cloudCanvas.height=model.renderRows;cloudContext=cloudCanvas.getContext?.('2d');if(cloudContext)cloudPixels=cloudContext.createImageData(cloudCanvas.width,cloudCanvas.height);
      precipCanvas=document.createElement('canvas');precipCanvas.width=model.renderColumns+2;precipCanvas.height=model.renderRows;precipContext=precipCanvas.getContext?.('2d');if(precipContext)precipPixels=precipContext.createImageData(precipCanvas.width,precipCanvas.height);
      windContext=windCanvas.getContext?.('2d');
    }
    function stopWorker(){if(worker)worker.terminate();worker=null;if(workerUrl)root.URL.revokeObjectURL(workerUrl);workerUrl=null;root.clearTimeout?.(workerTimer);workerTimer=null;root.clearTimeout?.(fallbackTimer);fallbackTimer=null;}
    function remember(entry){cache.delete(entry.hour);cache.set(entry.hour,entry);while(cache.size>3)cache.delete(cache.keys().next().value);}
    function historyText(){
      const node=get('weather-history');if(!node)return;
      if(!simulationInfo){node.textContent='';return;}
      const stored=root.MapWeatherState?.status;
      const text=simulationInfo.initialization==='reservoir-recovery'?'Atmosphère reconstruite, réserves préservées.':simulationInfo.initialization.startsWith('checkpoint')?'Atmosphère reprise.':'Atmosphère initialisée.';
      node.textContent=text+' '+(stored?.persistent?'Sauvegarde locale automatique.':'État conservé pour cette session.');
      if(stored)stats.storageBackend=stored.backend;
    }
    async function request(hour){
      if(pendingHour===hour||frames?.hour===hour)return;stopWorker();requestId++;const id=requestId;
      if(cache.has(hour)){frames=cache.get(hour);remember(frames);pendingHour=null;paintAll();return;}
      pendingHour=hour;computeProgress=0;simulationError='';const start=root.performance?.now()??Date.now();attrs();updateReadings();
      const baseHour=Math.floor(baseTime()/3600000);
      if(!storageReady)storageReady=Promise.resolve(root.MapWeatherState?.load(surface,baseHour)).then(value=>{if(value){checkpoint=value;stats.restored=true;}}).catch(()=>{});
      await storageReady;if(id!==requestId||!enabled||document.hidden)return;
      const options={type:'compute',id,hour,baseHour,checkpoint,mask:mask.buffer.slice(0),elevation:elevation.buffer.slice(0),biomes:surface.biomes.buffer.slice(0),lakes:lakes.buffer.slice(0),estimated:surface.estimated.buffer.slice(0)};
      const accept=(result,kind)=>{
        if(id!==requestId)return;
        frames={hour,a:result.a,b:result.b,auxA:result.auxA,auxB:result.auxB};remember(frames);pendingHour=null;computeProgress=1;simulationInfo=result;simulationError='';stats.restored=result.initialization.startsWith('checkpoint');
        if(!checkpoint||result.checkpoint.hour>=checkpoint.hour){checkpoint=result.checkpoint;savePromise=Promise.resolve(root.MapWeatherState?.save(checkpoint)).catch(()=>false).then(()=>historyText());}
        stats.computations++;stats[kind==='worker'?'workerComputations':'fallbackComputations']++;stats.lastComputeMs=(root.performance?.now()??Date.now())-start;stats.simulationSteps=result.diagnostics.steps;
        layer.setAttribute('data-weather-engine',kind);layer.setAttribute('data-weather-computations',stats.computations);layer.setAttribute('data-weather-compute-ms',stats.lastComputeMs.toFixed(1));layer.setAttribute('data-weather-history-start',result.historyStart);layer.setAttribute('data-weather-water-residual',result.diagnostics.maxWaterResidual);
        stopWorker();historyText();if(enabled&&!document.hidden)paintAll();
      };
      const fail=()=>{if(id!==requestId)return;stopWorker();pendingHour=null;simulationError='Calcul météo indisponible';attrs();updateReadings();};
      const fallback=()=>{
        stopWorker();let job;try{job=model.createJob(options,surface);}catch(_){fail();return;}
        const work=()=>{fallbackTimer=null;if(id!==requestId||!enabled||document.hidden)return;try{const p=job.run(1);computeProgress=p.fraction;if(p.done){accept(job.result(),'main');return;}updateReadings();fallbackTimer=root.setTimeout(work,0);}catch(_){fail();}};
        fallbackTimer=root.setTimeout(work,0);
      };
      if(!failedWorker&&typeof root.Worker==='function'&&root.URL?.createObjectURL&&typeof root.Blob==='function')try{
        const watchdog=()=>{root.clearTimeout(workerTimer);workerTimer=root.setTimeout(()=>{if(id!==requestId)return;failedWorker=true;fallback();},15000);};
        workerUrl=root.URL.createObjectURL(new root.Blob([model.workerSource],{type:'text/javascript'}));worker=new root.Worker(workerUrl);
        worker.onmessage=event=>{if(id!==requestId)return;const d=event.data;if(d.error){failedWorker=true;fallback();}else if(typeof d.progress==='number'){computeProgress=d.progress;updateReadings();watchdog();}else accept(d,'worker');};
        worker.onerror=event=>{event.preventDefault?.();if(id!==requestId)return;failedWorker=true;fallback();};watchdog();worker.postMessage(options);return;
      }catch(_){failedWorker=true;}fallback();
    }
    function sampleWorld(x,y,out=new Float64Array(model.stride)){return frames?model.sampleWeather(frames.a,frames.b,frames.auxA,frames.auxB,fraction(),planet.wrap(x)/planet.width,(y-planet.northPole)/planet.height,targetTime()/3600000,out):null;}
    function sampleAuxWorld(x,y,out=new Float64Array(model.stride)){return frames?.auxA?model.sampleWeatherAux(frames.a,frames.b,frames.auxA,frames.auxB,fraction(),planet.wrap(x)/planet.width,(y-planet.northPole)/planet.height,targetTime()/3600000,out):null;}
    function valueAt(i,f){const a=frames.a,b=frames.b,s=model.stride;if(prefs.field==='wind')return Math.hypot(a[i+2]*(1-f)+b[i+2]*f,a[i+3]*(1-f)+b[i+3]*f);const offset=prefs.field==='pressure'?1:prefs.field==='precipitation'?6:0;return a[i+offset]*(1-f)+b[i+offset]*f+(prefs.field==='precipitation'?a[i+7]*(1-f)+b[i+7]*f:0);}
    function paintRaster(){
      if(!frames||!heatContext||!heatPixels)return;const f=fraction(),p=heatPixels.data,w=model.columns+2,rainMode=prefs.field==='precipitation';
      if(!rainMode){
        for(let y=0;y<model.rows;y++)for(let x=0;x<w;x++){const sx=(x-1+model.columns)%model.columns,i=(y*model.columns+sx)*model.stride,j=(y*w+x)*4;model.colorFor(prefs.field,valueAt(i,f),rgb);p[j]=rgb[0];p[j+1]=rgb[1];p[j+2]=rgb[2];p[j+3]=255;}
        heatContext.putImageData(heatPixels,0,0);raster.setAttribute('href',heatCanvas.toDataURL('image/png'));
      }
      if(rainMode||prefs.clouds)model.rasterizeWeather(frames.a,frames.b,frames.auxA,frames.auxB,f,targetTime()/3600000,rainMode?precipPixels?.data:null,prefs.clouds?cloudPixels?.data:null);
      if(rainMode&&precipContext&&precipPixels){precipContext.putImageData(precipPixels,0,0);raster.setAttribute('href',precipCanvas.toDataURL('image/png'));}
      const heatDx=planet.width/(rainMode?model.renderColumns:model.columns),cloudDx=planet.width/model.renderColumns;raster.setAttribute('x',-heatDx);raster.setAttribute('width',planet.width+2*heatDx);cloudImage.setAttribute('x',-cloudDx);cloudImage.setAttribute('width',planet.width+2*cloudDx);
      if(cloudContext&&cloudPixels&&prefs.clouds){cloudContext.putImageData(cloudPixels,0,0);cloudImage.setAttribute('href',cloudCanvas.toDataURL('image/png'));}
      cloudImage.setAttribute('display',prefs.clouds?'inline':'none');cloudImage.setAttribute('opacity',rainMode?.5:.9);
      for(const [fill,row]of [[northFill,0],[southFill,model.rows-1]]){let t=0;if(!rainMode)for(let x=0;x<model.columns;x++)t+=valueAt((row*model.columns+x)*model.stride,f);model.colorFor(prefs.field,t/model.columns,rgb);fill.setAttribute('fill',`rgb(${rgb.join(',')})`);}
      stats.rasterUpdates++;lastRaster=Date.now();
    }
    function contours(){
      if(prefs.field!=='pressure'||!frames){isobars.setAttribute('d','');return;}
      const f=fraction(),p=new Float32Array(model.cells),commands=[],cases=[[],[[3,0]],[[0,1]],[[3,1]],[[1,2]],[[3,2],[0,1]],[[0,2]],[[3,2]],[[2,3]],[[0,2]],[[0,3],[1,2]],[[1,2]],[[1,3]],[[0,1]],[[0,3]],[]];
      for(let i=0;i<model.cells;i++)p[i]=frames.a[i*model.stride+1]*(1-f)+frames.b[i*model.stride+1]*f;
      for(const level of [980,990,1000,1010,1020,1030,1040])for(let y=0;y<model.rows-1;y++)for(let x=0;x<model.columns;x++){
        const right=(x+1)%model.columns,v=[p[y*model.columns+x],p[y*model.columns+right],p[(y+1)*model.columns+right],p[(y+1)*model.columns+x]],code=v.reduce((n,k,i)=>n+(k>=level?1<<i:0),0);if(!cases[code].length)continue;
        const positions=[[x+.5,y+.5],[x+1.5,y+.5],[x+1.5,y+1.5],[x+.5,y+1.5]],point=e=>{const a=e,b=(e+1)%4,t=(level-v[a])/(v[b]-v[a]||1);return [(positions[a][0]+t*(positions[b][0]-positions[a][0]))/model.columns*planet.width,planet.northPole+(positions[a][1]+t*(positions[b][1]-positions[a][1]))/model.rows*planet.height];};
        for(const pair of cases[code])commands.push('M'+point(pair[0]).map(n=>n.toFixed(2)).join(',')+'L'+point(pair[1]).map(n=>n.toFixed(2)).join(','));
      }isobars.setAttribute('d',commands.join(''));
    }
    function drawSystems(){
      if(!camera||!frames)return;frontLayer.replaceChildren();pressureLayer.replaceChildren();frontLayer.setAttribute('display',prefs.fronts?'inline':'none');
      const field=new Float32Array(model.cells*model.stride),f=fraction();for(let i=0;i<field.length;i++)field[i]=frames.a[i]*(1-f)+frames.b[i]*f;const state=model.analyze(field,surface),s=camera.scale;
      for(const front of state.fronts){
        if(!prefs.fronts)break;const color=front.kind==='cold'?'#2678bd':'#c95b55',points=front.points.map(p=>[planet.wrap(p[0]*planet.width),planet.northPole+p[1]*planet.height]),parts=[];let distance=0;
        for(let i=0;i<points.length;i++){const p=points[i],previous=points[i-1];parts.push((!previous||Math.abs(p[0]-previous[0])>planet.width/2?'M':'L')+p.map(n=>n.toFixed(2)).join(','));}
        const d=parts.join('');el('path',{d,fill:'none',stroke:'#fbfcf1','stroke-opacity':.8,'stroke-width':3,'vector-effect':'non-scaling-stroke'},frontLayer);el('path',{d,fill:'none',stroke:color,'stroke-width':1.4,'vector-effect':'non-scaling-stroke'},frontLayer);
        for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy);if(Math.abs(dx)>planet.width/2)continue;distance+=length*s;if(distance<23)continue;distance=0;const r=3.5/s,ux=dx/length,uy=dy/length,nx=front.hemi*uy,ny=-front.hemi*ux,x=b[0],y=b[1];
          if(front.kind==='cold')el('path',{d:`M${x-ux*r},${y-uy*r}L${x+ux*r},${y+uy*r}L${x+nx*r*1.6},${y+ny*r*1.6}Z`,fill:color},frontLayer);
          else el('path',{d:`M${x-ux*r},${y-uy*r}Q${x+nx*r*2},${y+ny*r*2} ${x+ux*r},${y+uy*r}Z`,fill:color},frontLayer);
        }
      }
      for(const c of state.systems.filter(c=>Math.abs(c.strength)>8).sort((a,b)=>Math.abs(b.strength)-Math.abs(a.strength)).slice(0,14)){
        const x=planet.wrap(c.lon/(2*Math.PI)*planet.width),y=planet.northPole+(90-c.lat)/180*planet.height,text=el('text',{x,y,class:'weather-pressure-label','text-anchor':'middle','font-size':15/s,'stroke-width':2/s,fill:c.strength>0?'#ab5c53':'#416fa3','data-weather-system':c.id},pressureLayer);text.textContent=c.strength>0?'A':'D';
        if(prefs.field==='pressure'){const p=sampleWorld(x,y,scratch),label=el('text',{x,y:y+13/s,class:'weather-pressure-value','text-anchor':'middle','font-size':9/s,'stroke-width':2/s},pressureLayer);label.textContent=Math.round(p[1]);}
      }
      layer.setAttribute('data-weather-fronts',state.fronts.length);layer.setAttribute('data-weather-blocks',state.systems.filter(c=>c.blocking&&c.strength>8).length);contours();
    }
    function legend(){
      const p=model.palettes[prefs.field],min=p[0][0],max=p.at(-1)[0];get('weather-color-scale').style.background='linear-gradient(90deg,'+p.map(a=>`rgb(${a.slice(1).join(',')}) ${(a[0]-min)/(max-min)*100}%`).join(',')+')';
      const names={temperature:['Masses d’air froid','Air chaud'],wind:['Vent faible','Vent fort'],precipitation:['Temps sec','Fortes précipitations'],pressure:['Basses pressions','Hautes pressions']},labels={temperature:[[-50,'−50°'],[-25,'−25°'],[0,'0°'],[20,'+20°'],[45,'+45°']],wind:[[0,'0'],[15,'15'],[35,'35'],[90,'90'],[145,'145 km/h']],precipitation:[[0,'0'],[1,'1'],[3,'3'],[6,'6'],[12,'12 mm/h']],pressure:[[960,'960'],[985,'985'],[1005,'1005'],[1030,'1030'],[1055,'1055 hPa']]};
      get('weather-key-low').textContent=names[prefs.field][0];get('weather-key-high').textContent=names[prefs.field][1];get('weather-scale-labels').replaceChildren();for(const [value,label]of labels[prefs.field]){const n=document.createElement('span');n.textContent=label;n.style.left=(value-min)/(max-min)*100+'%';n.style.transform=value===min?'none':value===max?'translateX(-100%)':'translateX(-50%)';get('weather-scale-labels').append(n);}get('weather-snow-key').hidden=prefs.field!=='precipitation';const note=get('weather-local-note');if(note)note.hidden=prefs.field!=='precipitation';
    }
    function updateReadings(){
      if(!enabled)return;const time=targetTime(),date=new Date(time);clock.textContent=timeFormatter.format(date);clock.setAttribute('datetime',date.toISOString());const ready=frames&&frames.hour===Math.floor(time/3600000);status.textContent=simulationError||(ready?(prefs.forecast?'Prévision +'+prefs.forecast+' h':'En direct'):'Calcul '+Math.floor(computeProgress*100)+' %');
      if(!ready||!camera){for(const id of ['temperature','wind','pressure','humidity','cloud','precipitation'])get('weather-'+id).textContent='—';return;}
      const p=lastSample||[(camera.width/2-camera.tx)/camera.scale,(camera.height/2-camera.ty)/camera.scale],f=Math.max(0,Math.min(1,time/3600000-frames.hour)),v=model.sampleWeather(frames.a,frames.b,frames.auxA,frames.auxB,f,planet.wrap(p[0])/planet.width,(p[1]-planet.northPole)/planet.height,time/3600000,scratch),latitude=Math.max(-90,Math.min(90,90-(p[1]-planet.northPole)/planet.height*180)),longitude=planet.wrap(p[0])/planet.width*360-180;
      get('weather-location').textContent=(lastSample?'Au pointeur':'Au centre')+' · '+Math.abs(latitude).toFixed(1)+'° '+(latitude>=0?'N':'S')+' · '+Math.abs(longitude).toFixed(1)+'° '+(longitude>=0?'E':'O');
      get('weather-temperature').textContent=Math.round(v[0])+'°';const speed=Math.hypot(v[2],v[3]),bearing=(Math.atan2(-v[2],-v[3])*180/Math.PI+360)%360,direction=['N','NE','E','SE','S','SO','O','NO'][Math.round(bearing/45)%8];get('weather-wind').textContent=Math.round(speed)+' km/h · '+direction;get('weather-pressure').textContent=Math.round(v[1])+' hPa';get('weather-humidity').textContent=Math.round(v[4]*100)+' %';get('weather-cloud').textContent=Math.round(v[5]*100)+' %';
      const column=Math.min(model.columns-1,Math.floor(planet.wrap(p[0])/planet.width*model.columns)),row=Math.max(0,Math.min(model.rows-1,Math.floor((p[1]-planet.northPole)/planet.height*model.rows))),cell=row*model.columns+column,code=surface.biomes[cell],aux=sampleAuxWorld(p[0],p[1],auxScratch),surfaceLabel=get('weather-surface'),process=get('weather-process');
      if(surfaceLabel)surfaceLabel.textContent='Surface : '+model.surfaceTypes[code].name+(surface.estimated[cell]?' · estimée':'')+(!mask[cell]&&aux?' · courant '+Math.hypot(aux[3],aux[4]).toLocaleString('fr-FR',{maximumFractionDigits:1})+' km/h':'');
      if(process){process.textContent='';if(aux&&v[6]+v[7]>=.05){const rates=[aux[0],aux[1],aux[2]],index=rates.indexOf(Math.max(...rates)),sum=rates.reduce((a,b)=>a+b,0);process.textContent='Origine des précipitations : '+(rates[index]<sum*.55?'mixte':['averses','pluies étendues','relief'][index]);}}
      const rate=v[6]+v[7];get('weather-precipitation').textContent=rate<.05?'Sec':rate.toLocaleString('fr-FR',{maximumFractionDigits:1})+' mm/h';get('weather-precipitation-kind').textContent=rate<.05?'Précipitations':v[7]>v[6]*2?'Neige · équiv. eau':v[6]>v[7]*2?'Pluie':'Pluie et neige';
      get('weather-regime').textContent=v[1]>1025?'Hautes pressions':v[1]<995?'Dépression marquée':'';
    }
    function resizeWind(){if(!camera||!windContext)return;pixelRatio=Math.min(root.devicePixelRatio||1,1.5,Math.sqrt(1200000/(camera.width*camera.height||1)));const w=Math.max(1,Math.floor(camera.width*pixelRatio)),h=Math.max(1,Math.floor(camera.height*pixelRatio));if(windCanvas.width!==w||windCanvas.height!==h){windCanvas.width=w;windCanvas.height=h;}windContext.setTransform(pixelRatio,0,0,pixelRatio,0,0);windContext.clearRect(0,0,camera.width,camera.height);}
    function respawn(i,spread=false){particles[i]=(Math.random()*camera.width-camera.tx)/camera.scale;particles[i+1]=(Math.random()*camera.height-camera.ty)/camera.scale;particles[i+2]=spread?Math.random()*4:0;particles[i+3]=4+Math.random()*5;}
    function resetParticles(){if(!camera)return;particles=new Float32Array(Math.max(60,Math.min(520,Math.round(camera.width*camera.height/2400)))*4);for(let i=0;i<particles.length;i+=4)respawn(i,true);resizeWind();}
    function stopAnimation(){if(animation!==null)root.cancelAnimationFrame?.(animation);animation=null;previous=0;}
    function animate(timestamp){
      animation=null;if(!enabled||!prefs.flows||document.hidden||reduced?.matches||!frames||!camera||!windContext)return;
      if(timestamp-lastPaint>=1000/(camera.width<640?10:12)){
        const start=root.performance?.now()??Date.now(),dt=previous?Math.min(.2,(timestamp-previous)/1000):1/12;previous=timestamp;lastPaint=timestamp;
        if(viewport.classList.contains('is-zooming')||viewport.classList.contains('is-interacting')){windContext.clearRect(0,0,camera.width,camera.height);previous=0;}
        else{
          windContext.globalCompositeOperation='destination-in';windContext.fillStyle='rgba(0,0,0,.84)';windContext.fillRect(0,0,camera.width,camera.height);windContext.globalCompositeOperation='source-over';windContext.beginPath();const f=fraction(),s=camera.scale;
          for(let i=0;i<particles.length;i+=4){let x=particles[i],y=particles[i+1];particles[i+2]+=dt;const sx=x*s+camera.tx,sy=y*s+camera.ty;if(particles[i+2]>particles[i+3]||sx< -20||sx>camera.width+20||sy< -20||sy>camera.height+20||y<planet.northPole||y>planet.southPole){respawn(i);continue;}
            const v=model.sample(frames.a,frames.b,f,planet.wrap(x)/planet.width,(y-planet.northPole)/planet.height,scratch),speed=Math.hypot(v[2],v[3]),lat=(90-(y-planet.northPole)/planet.height*180)*Math.PI/180,u=v[2]/Math.max(.15,Math.cos(lat)),n=-v[3],length=Math.hypot(u,n);if(length<.1)continue;const visual=12+Math.min(38,speed*.45);x+=u/length*visual*dt/s;y+=n/length*visual*dt/s;particles[i]=x;particles[i+1]=y;windContext.moveTo(sx,sy);windContext.lineTo(x*s+camera.tx,y*s+camera.ty);
          }windContext.strokeStyle='rgba(255,255,255,.82)';windContext.lineWidth=.85;windContext.stroke();stats.animationFrames++;
        }stats.lastAnimationMs=(root.performance?.now()??Date.now())-start;
      }animation=root.requestAnimationFrame(animate);
    }
    function startAnimation(){if(enabled&&prefs.flows&&!document.hidden&&!reduced?.matches&&frames&&windContext&&typeof root.requestAnimationFrame==='function'&&animation===null)animation=root.requestAnimationFrame(animate);}
    function paintAll(){if(!enabled||document.hidden)return;legend();paintRaster();drawSystems();updateReadings();attrs();onRefresh?.();startAnimation();}
    function tick(){if(!enabled||document.hidden)return;const hour=targetHour();if(frames?.hour!==hour)request(hour);if(frames?.hour===hour&&Date.now()-lastRaster>=10000)paintAll();else updateReadings();}
    function view(next){const moved=!camera||Math.abs(camera.scale-next.scale)>.001||Math.abs(camera.tx-next.tx)>20||Math.abs(camera.ty-next.ty)>20||camera.width!==next.width||camera.height!==next.height;camera={...next};if(enabled){if(moved){resetParticles();drawSystems();}updateReadings();}}
    function setEnabled(value){enabled=Boolean(value);panel.hidden=!enabled;layer.setAttribute('display',enabled?'inline':'none');windCanvas.hidden=!enabled||!prefs.flows;root.clearInterval?.(timer);timer=null;stopAnimation();lastSample=null;if(enabled){prepareLand();camera={...getCamera()};resetParticles();legend();tick();timer=root.setInterval(tick,10000);startAnimation();}else{requestId++;pendingHour=null;stopWorker();particles=new Float32Array(0);windContext?.clearRect(0,0,windCanvas.width,windCanvas.height);}}
    function syncControls(){for(const key of ['temperature','wind','precipitation','pressure'])get('weather-layer-'+key).setAttribute('aria-pressed',String(prefs.field===key));for(const h of [0,24,72])get('weather-forecast-'+h).setAttribute('aria-pressed',String(prefs.forecast===h));for(const [key,id]of [['flows','weather-flow-toggle'],['clouds','weather-cloud-toggle'],['fronts','weather-front-toggle'],['majorOnly','weather-major-toggle']])get(id).setAttribute('aria-pressed',String(prefs[key]));get('weather-flow-label').textContent=prefs.flows?'Flux animés':'Flux masqués';windCanvas.hidden=!enabled||!prefs.flows;}
    function setField(field){if(!model.palettes[field])return;prefs.field=field;syncControls();if(enabled)paintAll();}
    function setForecast(hours){hours=Number(hours);if(![0,24,72].includes(hours)||hours===prefs.forecast)return;prefs.forecast=hours;stopWorker();requestId++;pendingHour=null;frames=cache.get(targetHour())||null;syncControls();attrs();if(enabled){stopAnimation();resetParticles();tick();if(frames)paintAll();}}
    function restore(value){if(!value)return;stopWorker();requestId++;pendingHour=null;stopAnimation();if(model.palettes[value.field])prefs.field=value.field;if([0,24,72].includes(value.forecast))prefs.forecast=value.forecast;for(const k of ['flows','clouds','fronts','majorOnly'])if(typeof value[k]==='boolean')prefs[k]=value[k];syncControls();if(enabled){frames=cache.get(targetHour())||null;tick();if(frames)paintAll();}}
    for(const field of Object.keys(model.palettes))get('weather-layer-'+field).addEventListener('click',()=>setField(field));for(const h of [0,24,72])get('weather-forecast-'+h).addEventListener('click',()=>setForecast(h));
    flowToggle.addEventListener('click',()=>{prefs.flows=!prefs.flows;syncControls();if(prefs.flows){resetParticles();startAnimation();}else{stopAnimation();windContext?.clearRect(0,0,windCanvas.width,windCanvas.height);}});
    for(const [key,id]of [['clouds','weather-cloud-toggle'],['fronts','weather-front-toggle'],['majorOnly','weather-major-toggle']])get(id).addEventListener('click',()=>{prefs[key]=!prefs[key];syncControls();if(enabled)paintAll();});
    get('weather-collapse').addEventListener('click',()=>{const compact=panel.classList.toggle('is-compact');get('weather-collapse').setAttribute('aria-expanded',String(!compact));get('weather-collapse').setAttribute('aria-label',compact?'Déplier les relevés météo':'Replier les relevés météo');onRefresh?.();});
    svg.addEventListener('pointermove',event=>{if(!enabled||event.buttons||Date.now()-pointerSampleTime<70)return;pointerSampleTime=Date.now();const r=viewport.getBoundingClientRect();lastSample=[(event.clientX-r.left-camera.tx)/camera.scale,(event.clientY-r.top-camera.ty)/camera.scale];updateReadings();});svg.addEventListener('pointerleave',()=>{lastSample=null;updateReadings();});svg.addEventListener('click',event=>{if(enabled)event.stopImmediatePropagation();},true);
    function suspend(){if(checkpoint)savePromise=Promise.resolve(root.MapWeatherState?.save(checkpoint)).catch(()=>false);stopAnimation();root.clearInterval?.(timer);timer=null;stopWorker();pendingHour=null;requestId++;}function resume(){if(enabled){tick();if(!timer)timer=root.setInterval(tick,10000);startAnimation();}}
    document.addEventListener('visibilitychange',()=>document.hidden?suspend():resume());root.addEventListener?.('pagehide',suspend);root.addEventListener?.('pageshow',resume);reduced?.addEventListener?.('change',()=>{stopAnimation();if(reduced.matches)windContext?.clearRect(0,0,windCanvas.width,windCanvas.height);startAnimation();});
    syncControls();return Object.freeze({setEnabled,view,refresh:tick,sampleWorld,sampleAuxWorld,setField,setForecast,restore,get settings(){return {...prefs};},get active(){return enabled;},get stats(){return {...stats,cells:model.cells,stride:model.stride,columns:model.columns,rows:model.rows,particles:particles.length/4,fieldHour:frames?.hour??null,pendingHour,animated:animation!==null,flows:prefs.flows,seed:model.seed,cachePairs:cache.size,modelVersion:model.version,progress:computeProgress,initialization:simulationInfo?.initialization??null,historyStart:simulationInfo?.historyStart??null,waterResidual:simulationInfo?.diagnostics.maxWaterResidual??null,renderBackend:'canvas',canvasPixels:windCanvas.width*windCanvas.height};}});
  }root.MapWeather=Object.freeze({mount});
})(window);
