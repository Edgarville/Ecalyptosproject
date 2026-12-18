/* Reduced two-layer atmosphere for Ecalyptos. SI units internally.
 * This is a coarse circulation model, not an operational forecasting model.
 * Grey radiation, moist convection, currents and surface exchange are reduced physics.
 * Semi-Lagrangian transport uses area-weighted scalar budget corrections.
 */
(function(root,factory){
  'use strict';
  const model=factory();
  model.workerSource='const model=('+factory.toString()+')();self.onmessage=function(event){const d=event.data;if(d.type!=="compute")return;try{const surface=model.prepareSurface(new Uint8Array(d.mask),new Float32Array(d.elevation),{biomes:d.biomes?new Uint8Array(d.biomes):undefined,lakes:d.lakes?new Uint8Array(d.lakes):undefined,estimated:d.estimated?new Uint8Array(d.estimated):undefined}),job=model.createJob(d,surface);function work(){try{const progress=job.run(8);if(!progress.done){self.postMessage({id:d.id,progress:progress.fraction});setTimeout(work,0);return;}const r=job.result();self.postMessage({id:d.id,...r},[r.a.buffer,r.b.buffer,r.auxA.buffer,r.auxB.buffer,r.checkpoint.values.buffer]);}catch(error){self.postMessage({id:d.id,error:String(error.message||error)});}}work();}catch(error){self.postMessage({id:d.id,error:String(error.message||error)});}};';
  if(typeof module!=='undefined'&&module.exports)module.exports=model;
  root.EcalyptosWeatherModel=Object.freeze(model);
})(typeof window!=='undefined'?window:globalThis,function createAtmosphere(options){
  'use strict';
  options=options||{};
  const columns=128,rows=64,cells=columns*rows,stride=8,stateStride=25,version=5,seed=(0xeca17a93^(options.seedOffset||0))>>>0;
  const stepHours=options.stepHours===.5?.5:1,hourMs=3600000,dt=stepHours*3600,epochHour=Date.UTC(2093,0,1)/hourMs;
  const radius=6371000,dy=Math.PI*radius/rows,dlon=2*Math.PI/columns,omega=2*Math.PI/86400;
  const lowerMass=2500,upperMass=3500,soilCapacity=400,latent=2490,cpAir=1004,lv=latent*cpAir,lf=334000,sigma=5.670374419e-8,boundaryHeight=1250,boundaryDrop=boundaryHeight*.0065,configuration=options;
  const F={t:0,upperT:1,q:2,upperQ:3,p:4,phi:5,u:6,v:7,upperU:8,upperV:9,surfaceT:10,soil:11,snow:12,cloud:13,rain:14,snowRate:15,ice:16,upperCloud:17,convectiveRain:18,frontalRain:19,orographicRain:20,oceanU:21,oceanV:22,orographicCloud:23,convectiveActivity:24};
  const surfaceTypes=Object.freeze([
    {name:'Océan',albedo:.07,capacity:102500000,soil:0,drag:48,conductance:1},
    {name:'Prairie',albedo:.20,capacity:1500000,soil:180,drag:22,conductance:.45},
    {name:'Forêt',albedo:.13,capacity:2200000,soil:300,drag:14,conductance:.75},
    {name:'Sol aride',albedo:.32,capacity:1000000,soil:70,drag:30,conductance:.18},
    {name:'Toundra',albedo:.23,capacity:1300000,soil:120,drag:25,conductance:.25},
    {name:'Roche',albedo:.27,capacity:1000000,soil:35,drag:18,conductance:.12},
    {name:'Lac',albedo:.08,capacity:20500000,soil:0,drag:40,conductance:1},
    {name:'Glace',albedo:.65,capacity:1900000,soil:0,drag:32,conductance:.05}
  ]);
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),mod=(v,n)=>((v%n)+n)%n,rad=Math.PI/180;
  const lat=new Float64Array(rows),sin=new Float64Array(rows),cos=new Float64Array(rows),dx=new Float64Array(rows),dynamicDx=new Float64Array(rows),cosNorth=new Float64Array(rows),cosSouth=new Float64Array(rows),weights=new Float64Array(cells),left=new Int32Array(cells),right=new Int32Array(cells),dynamicLeft=new Int32Array(cells),dynamicRight=new Int32Array(cells),north=new Int32Array(cells),south=new Int32Array(cells);
  let totalWeight=0;
  for(let y=0;y<rows;y++){
    lat[y]=(90-(y+.5)*180/rows)*rad;sin[y]=Math.sin(lat[y]);cos[y]=Math.cos(lat[y]);dx[y]=radius*dlon*cos[y];cosNorth[y]=y?Math.cos(lat[y]+Math.PI/(2*rows)):0;cosSouth[y]=y<rows-1?Math.cos(lat[y]-Math.PI/(2*rows)):0;
    const jump=Math.max(1,Math.round(.4/cos[y]));dynamicDx[y]=dx[y]*jump;
    for(let x=0;x<columns;x++){const i=y*columns+x;weights[i]=cos[y];totalWeight+=cos[y];left[i]=y*columns+mod(x-1,columns);right[i]=y*columns+(x+1)%columns;dynamicLeft[i]=y*columns+mod(x-jump,columns);dynamicRight[i]=y*columns+mod(x+jump,columns);north[i]=y?i-columns:(x+columns/2)%columns;south[i]=y<rows-1?i+columns:(rows-1)*columns+(x+columns/2)%columns;}
  }
  function random(a,b=0,c=0){let h=(seed^Math.imul(a|0,0x9e3779b1)^Math.imul(b+17,0x85ebca6b)^Math.imul(c+91,0xc2b2ae35))|0;h=Math.imul(h^(h>>>16),0x7feb352d);h=Math.imul(h^(h>>>15),0x846ca68b);return ((h^(h>>>16))>>>0)/4294967296;}
  function seasonAt(hour){const time=hour*hourMs,year=new Date(time).getUTCFullYear(),start=Date.UTC(year,0,1);return (time-start)/(Date.UTC(year+1,0,1)-start);}
  function saturation(t,p=1000){const e=6.112*Math.exp(17.67*clamp(t,-90,65)/(clamp(t,-90,65)+243.5));return .622*e/Math.max(100,p-.378*e);}
  function areaMean(a){let sum=0;for(let i=0;i<cells;i++)sum+=a[i]*weights[i];return sum/totalWeight;}
  function integral(a){let sum=0;for(let i=0;i<cells;i++)sum+=a[i]*weights[i];return sum;}
  function radiation(t,upperT,skin,q,upperQ,lowCloud,highCloud,sun,albedo){
    const blackbody=c=>{const k=clamp(c+273.15,140,360),k2=k*k;return sigma*k2*k2;};
    const a=clamp((options.greyLower??.86)+.18*(1-Math.exp(-Math.max(0,q)*lowerMass/12))+.035*lowCloud,.70,.995),b=clamp((options.greyUpper??.70)+.17*(1-Math.exp(-Math.max(0,upperQ)*upperMass/4))+.12*highCloud,.40,.90);
    const incoming=1361*Math.max(0,sun),surfaceShortwave=incoming*.78*(1-.55*lowCloud-.20*highCloud)*(1-albedo),lowerShortwave=incoming*.12*(1-.20*highCloud),upperShortwave=incoming*.07;
    const es=blackbody(skin),ea=blackbody(t),eu=blackbody(upperT),down=a*ea+(1-a)*b*eu;
    const surface=surfaceShortwave+down-es,lower=lowerShortwave+a*es+a*b*eu-2*a*ea,upper=upperShortwave+b*(a*ea+(1-a)*es)-2*b*eu;
    const reflected=incoming-surfaceShortwave-lowerShortwave-upperShortwave,outgoing=(1-b)*(a*ea+(1-a)*es)+b*eu;
    return {surface,lower,upper,incoming,reflected,outgoing,residual:surface+lower+upper-(incoming-reflected-outgoing)};
  }
  function convection(t,upperT,q,upperQ,height=0,pressure=1000){
    const vapor=Math.max(.001,q*pressure/(.622+.378*q)),log=Math.log(vapor/6.112),dew=243.5*log/(17.67-log),depth=Math.max(1500,5500-height),lcl=clamp(125*(t-dew),0,depth),k=t+273.15;
    const moistLapse=9.81*(1+lv*q/(287*k))/(cpAir+lv*lv*q*.622/(287*k*k));
    const parcel=t-.0098*lcl-moistLapse*(depth-lcl),buoyancy=(parcel+273.15)*(1+.61*q)-(upperT+273.15)*(1+.61*upperQ),cape=Math.max(0,9.81*depth*buoyancy/(2*Math.max(180,upperT+273.15)));
    return {cape,parcel,lcl,moistLapse};
  }
  function oceanTransport(values,u,v,surface,seconds,ice=null){
    const out=new Float32Array(values),trace=traceWind(u,v,seconds),before=new Float64Array(surface.basinCount),after=new Float64Array(surface.basinCount),mass=new Float64Array(surface.basinCount);
    for(let i=0;i<cells;i++)if(surface.basins[i]>=0&&(!ice||ice[i]<.8)){
      const basin=surface.basins[i],capacity=surface.capacity[i]*weights[i];before[basin]+=values[i]*capacity;
      {const fx=trace.fx[i],fy=trace.fy[i],indices=[trace.a[i],trace.b[i],trace.c[i],trace.d[i]],w=[(1-fx)*(1-fy),fx*(1-fy),(1-fx)*fy,fx*fy];let numerator=0,denominator=0;for(let k=0;k<4;k++)if(surface.basins[indices[k]]===basin&&(!ice||ice[indices[k]]<.8)){numerator+=values[indices[k]]*w[k];denominator+=w[k];}if(denominator>1e-8)out[i]=numerator/denominator;}
      after[basin]+=out[i]*capacity;mass[basin]+=capacity;
    }
    for(let i=0;i<cells;i++)if(surface.basins[i]>=0&&(!ice||ice[i]<.8)){const basin=surface.basins[i];out[i]+=(before[basin]-after[basin])/(mass[basin]||1);}return out;
  }
  function updateOcean(fields,surface,seconds){
    const nextU=new Float32Array(fields[F.oceanU]),nextV=new Float32Array(fields[F.oceanV]),temperature=fields[F.surfaceT];
    for(let y=0;y<rows;y++)for(let x=0;x<columns;x++){
      const i=y*columns+x;if(surface.mask[i]){nextU[i]=nextV[i]=0;continue;}
      const same=j=>surface.basins[j]===surface.basins[i],e=same(right[i])?temperature[right[i]]:temperature[i],w=same(left[i])?temperature[left[i]]:temperature[i],n=same(north[i])?temperature[north[i]]:temperature[i],s=same(south[i])?temperature[south[i]]:temperature[i],gx=(e-w)/(2*dx[y]),gn=(n-s)/(2*dy),hemi=sin[y]>=0?1:-1,windU=fields[F.u][i],windV=fields[F.v][i],f=2*omega*sin[y],denominator=f*f+1/(5*86400)**2;
      const a=-9.81*.0002*25*gx,b=-9.81*.0002*25*gn,friction=1/(5*86400),thermalU=(friction*a+f*b)/denominator,thermalV=(friction*b-f*a)/denominator;
      const targetU=.015*(windU*.866+hemi*windV*.5)+thermalU,targetV=.015*(windV*.866-hemi*windU*.5)+thermalV,adjust=1-Math.exp(-seconds/(7*86400)),lake=surface.biomes[i]===6;
      let u=fields[F.oceanU][i]+(targetU-fields[F.oceanU][i])*adjust,v=fields[F.oceanV][i]+(targetV-fields[F.oceanV][i])*adjust;
      if(!same(left[i])||!same(right[i]))u=0;if(!same(north[i])||!same(south[i]))v=0;const speed=Math.hypot(u,v),limit=lake?.08:.6;if(speed>limit){u*=limit/speed;v*=limit/speed;}nextU[i]=u;nextV[i]=v;
    }
    fields[F.oceanU].set(nextU);fields[F.oceanV].set(nextV);
  }
  function prepareSurface(mask=new Uint8Array(cells),elevation=new Float32Array(cells),properties={}){
    if(mask.length!==cells||elevation.length!==cells)throw new Error('Invalid weather surface');
    const height=new Float32Array(cells),coast=new Float32Array(cells),distance=new Uint16Array(cells).fill(65535),queue=new Int32Array(cells);let head=0,tail=0,hash=2166136261;
    for(let i=0;i<cells;i++){if(mask[i]>2)throw new Error('Invalid land mask');height[i]=mask[i]?clamp(Number(elevation[i])||0,0,7000):0;hash=Math.imul(hash^mask[i],16777619);hash=Math.imul(hash^Math.round(height[i]),16777619);if([left[i],right[i],north[i],south[i]].some(j=>Boolean(mask[j])!==Boolean(mask[i]))){distance[i]=0;queue[tail++]=i;}}
    while(head<tail){const i=queue[head++];for(const j of [left[i],right[i],north[i],south[i]])if(distance[j]>distance[i]+1){distance[j]=distance[i]+1;queue[tail++]=j;}}
    for(let i=0;i<cells;i++)coast[i]=mask[i]?Math.exp(-distance[i]/2.2):1;
    const legacyKey='v3-'+(hash>>>0).toString(16),biomes=new Uint8Array(cells),estimated=new Uint8Array(cells),basins=new Int16Array(cells).fill(-1),capacity=new Float32Array(cells),soilMax=new Float32Array(cells),albedo=new Float32Array(cells),drag=new Float32Array(cells),conductance=new Float32Array(cells);
    for(let y=0;y<rows;y++)for(let x=0;x<columns;x++){
      const i=y*columns+x,a=Math.abs(lat[y]/rad);let code=mask[i]===2?7:!mask[i]?(properties.lakes?.[i]?6:0):height[i]>2200?5:a>65?4:a>19&&a<36&&coast[i]<.3?3:a<18||coast[i]>.7&&a<58?2:1;
      const override=properties.biomes?.[i];estimated[i]=mask[i]===1?1:0;if(mask[i]===1&&Number.isInteger(override)&&override>=1&&override<=5){code=override;estimated[i]=properties.estimated?.[i]===0?0:1;}
      biomes[i]=code;const type=surfaceTypes[code];capacity[i]=type.capacity;soilMax[i]=type.soil;albedo[i]=type.albedo;drag[i]=type.drag;conductance[i]=type.conductance;hash=Math.imul(hash^code,16777619);
    }
    let basinCount=0;for(let i=0;i<cells;i++)if(!mask[i]&&basins[i]<0){let a=0,b=0;queue[b++]=i;basins[i]=basinCount;while(a<b){const j=queue[a++];for(const k of [left[j],right[j],north[j],south[j]])if(!mask[k]&&basins[k]<0&&biomes[k]===biomes[j]){basins[k]=basinCount;queue[b++]=k;}}basinCount++;}
    return {mask:new Uint8Array(mask),height,coast,biomes,estimated,capacity,soilMax,albedo,drag,conductance,basins,basinCount,legacyKey,key:'v5-'+stepHours+'-'+(hash>>>0).toString(16)};
  }
  // Reflect across a pole onto the opposite meridian; never wrap north into south.
  function gridSample(a,gx,gy,vector=false){
    let sign=1;while(gy<-.5||gy>rows-.5){if(gy<-.5)gy=-1-gy;else gy=2*rows-1-gy;gx+=columns/2;sign=-sign;}
    const x0=Math.floor(gx),y0=Math.floor(gy),fx=gx-x0,fy=gy-y0;
    function at(x,y){let s=1;if(y<0){y=0;x+=columns/2;s=-1;}if(y>=rows){y=rows-1;x+=columns/2;s=-1;}return a[y*columns+mod(x,columns)]*(vector?s:1);}
    return ((at(x0,y0)*(1-fx)+at(x0+1,y0)*fx)*(1-fy)+(at(x0,y0+1)*(1-fx)+at(x0+1,y0+1)*fx)*fy)*(vector?sign:1);
  }
  function makeTrace(){return {a:new Int32Array(cells),b:new Int32Array(cells),c:new Int32Array(cells),d:new Int32Array(cells),fx:new Float64Array(cells),fy:new Float64Array(cells),sign:new Int8Array(cells),top:new Int8Array(cells),bottom:new Int8Array(cells)};}
  function traceWind(u,v,seconds,trace=makeTrace()){
    for(let y=0;y<rows;y++)for(let x=0;x<columns;x++){
      const i=y*columns+x;let gx=x-u[i]*seconds/dx[y],gy=y+v[i]*seconds/dy,sign=1;
      while(gy<-.5||gy>rows-.5){gy=gy<-.5?-1-gy:2*rows-1-gy;gx+=columns/2;sign=-sign;}
      const x0=Math.floor(gx),y0=Math.floor(gy),fx=gx-x0,fy=gy-y0,top=y0<0,bottom=y0+1>=rows,ty=clamp(y0,0,rows-1),by=clamp(y0+1,0,rows-1),tx=mod(x0+(top?columns/2:0),columns),bx=mod(x0+(bottom?columns/2:0),columns);
      trace.a[i]=ty*columns+tx;trace.b[i]=ty*columns+(tx+1)%columns;trace.c[i]=by*columns+bx;trace.d[i]=by*columns+(bx+1)%columns;trace.fx[i]=fx;trace.fy[i]=fy;trace.sign[i]=sign;trace.top[i]=top?-1:1;trace.bottom[i]=bottom?-1:1;
    }return trace;
  }
  function transport(source,u,v,seconds,out=new Float32Array(cells),kind='scalar',trace=null){
    trace=trace||traceWind(u,v,seconds);const vector=kind==='vector';
    for(let i=0;i<cells;i++){const fx=trace.fx[i],fy=trace.fy[i],top=vector?trace.top[i]*trace.sign[i]:1,bottom=vector?trace.bottom[i]*trace.sign[i]:1;out[i]=(source[trace.a[i]]*(1-fx)+source[trace.b[i]]*fx)*(1-fy)*top+(source[trace.c[i]]*(1-fx)+source[trace.d[i]]*fx)*fy*bottom;}
    if(kind==='water'){
      const before=integral(source),after=integral(out),factor=after>1e-12?before/after:1;for(let i=0;i<cells;i++)out[i]=Math.max(0,out[i]*factor);
    }else if(kind==='heat'){
      const correction=areaMean(source)-areaMean(out);for(let i=0;i<cells;i++)out[i]+=correction;
    }
    return out;
  }
  function climate(hour,surface){
    const phase=2*Math.PI*(seasonAt(hour)-.47),declination=23.44*rad*Math.cos(phase),sd=Math.sin(declination),cd=Math.cos(declination);
    const sea=new Float32Array(cells),air=new Float32Array(cells),upper=new Float32Array(cells),p=new Float32Array(cells),phi=new Float32Array(cells),solar=new Float32Array(cells),dailySolar=new Float32Array(cells),u=new Float32Array(cells),v=new Float32Array(cells),upperU=new Float32Array(cells);
    for(let y=0;y<rows;y++){
      const a=Math.abs(lat[y]/rad),hemi=sin[y]>=0?1:-1,sunAngle=clamp(-Math.tan(lat[y])*Math.tan(declination),-1,1),dayAngle=Math.acos(sunAngle),daily=Math.max(0,(dayAngle*sin[y]*sd+cos[y]*cd*Math.sin(dayAngle))/Math.PI);
      const summer=sin[y]*Math.cos(phase),base=31-62*Math.pow(a/90,1.6),jet=45+5*hemi*Math.cos(phase),west=Math.exp(-(((a-jet)/12)**2));
      for(let x=0;x<columns;x++){
        const i=y*columns+x,lon=(x+.5)/columns*2*Math.PI-Math.PI,continental=surface.mask[i]?1-.7*surface.coast[i]:0;
        sea[i]=base+7*sin[y]*Math.cos(phase-.35);
        air[i]=base+(7+13*continental)*summer-(surface.mask[i]===2?6:0)-boundaryDrop;
        upper[i]=base-34+5*summer;
        p[i]=-5*Math.cos(6*lat[y]);phi[i]=-24*sin[y]*sin[y];
        const local=2*Math.PI*(mod(hour,24)/24+lon/(2*Math.PI)-.5);solar[i]=Math.max(0,sin[y]*sd+cos[y]*cd*Math.cos(local));dailySolar[i]=daily;
        // Parameterized planetary circulation maintained by differential heating.
        u[i]=(-4*Math.exp(-(((a-16)/20)**2))+12*west-3*Math.exp(-(((a-80)/13)**2)))*cos[y]**.3;
        upperU[i]=(-7*Math.exp(-(((a-12)/17)**2))+38*west)*cos[y]**.3;
        v[i]=-hemi*.7*Math.sin(a/30*Math.PI)*cos[y]*cos[y];
        // Explicit polar day/night changes the radiative equilibrium as well as local heating.
        air[i]+=clamp((daily-.318*cos[y])*.8,-.25,.25)*7;
      }
    }return {air,upper,sea,p,phi,solar,dailySolar,u,v,upperU,sunSin:sd,sunCos:cd};
  }
  function validCheckpoint(checkpoint,surface){
    if(!checkpoint||checkpoint.version!==version||checkpoint.lowerReferenceHeight!==boundaryHeight||checkpoint.surfaceKey!==surface.key||checkpoint.seed!==seed||!Number.isFinite(checkpoint.hour)||!Number.isInteger(checkpoint.hour/stepHours)||!(checkpoint.values instanceof Float32Array)||checkpoint.values.length!==stateStride*cells)return false;
    const ranges=[[-110,85],[-120,75],[0,.25],[0,.25],[-90,90],[-100,100],[-100,100],[-100,100],[-140,140],[-140,140],[-110,85],[0,soilCapacity+.1],[0,10000000],[0,200],[0,200],[0,200],[0,1],[0,200],[0,200],[0,200],[0,200],[-.61,.61],[-.61,.61],[0,200],[0,1]];
    for(let f=0;f<stateStride;f++)for(let i=0;i<cells;i++){const value=checkpoint.values[f*cells+i];if(!Number.isFinite(value)||value<ranges[f][0]||value>ranges[f][1])return false;}return true;
  }
  function upgradeCheckpoint(checkpoint,surface){
    if(validCheckpoint(checkpoint,surface))return checkpoint;
    if(checkpoint?.version===version&&checkpoint.landKey===surface.legacyKey&&validCheckpoint(checkpoint,{key:checkpoint.surfaceKey}))return {...checkpoint,surfaceKey:surface.key,surfaceRebased:true};
    if(checkpoint?.version===4&&checkpoint.landKey===surface.legacyKey&&checkpoint.lowerReferenceHeight===boundaryHeight&&checkpoint.seed===seed&&checkpoint.values instanceof Float32Array&&checkpoint.values.length===24*cells){const values=new Float32Array(stateStride*cells);values.set(checkpoint.values);const migrated={...checkpoint,version,values,surfaceKey:surface.key,migratedFrom:4};return validCheckpoint(migrated,surface)?migrated:null;}
    if(!checkpoint||checkpoint.version!==3||checkpoint.surfaceKey!==surface.legacyKey||checkpoint.seed!==seed||!Number.isSafeInteger(checkpoint.hour)||!(checkpoint.values instanceof Float32Array)||checkpoint.values.length!==17*cells)return null;
    const limits=[[-100,80],[-110,65],[0,.12],[0,.12],[-90,90],[-100,100],[-100,100],[-100,100],[-140,140],[-140,140],[-100,80],[0,180.1],[0,20000],[0,50],[0,100],[0,100],[0,1]];
    for(let f=0;f<17;f++)for(let i=0;i<cells;i++){const value=checkpoint.values[f*cells+i];if(!Number.isFinite(value)||value<limits[f][0]||value>limits[f][1])return null;}
    const values=new Float32Array(cells*stateStride);values.set(checkpoint.values);for(let i=0;i<cells;i++){values[F.t*cells+i]-=boundaryDrop;values[F.upperCloud*cells+i]=values[F.cloud*cells+i]*.3;values[F.cloud*cells+i]*=.7;values[F.frontalRain*cells+i]=values[F.rain*cells+i]+values[F.snowRate*cells+i];}
    return {...checkpoint,version,values,surfaceKey:surface.key,landKey:surface.legacyKey,lowerReferenceHeight:boundaryHeight,migratedFrom:3};
  }
  function createSimulation(surface,options={}){
    const checkpoint=upgradeCheckpoint(options.checkpoint,surface),target=Number.isFinite(options.hour)?options.hour:epochHour;
    let hour,fields,initialization;
    if(validCheckpoint(checkpoint,surface)&&checkpoint.hour<=target){hour=checkpoint.hour;fields=Array.from({length:stateStride},(_,f)=>checkpoint.values.slice(f*cells,(f+1)*cells));initialization=checkpoint.migratedFrom?'checkpoint-migrated':'checkpoint';}
    else {
      hour=Number.isFinite(options.startHour)?options.startHour:Math.floor(target/24)*24-120;
      hour=Math.floor(hour/stepHours)*stepHours;fields=Array.from({length:stateStride},()=>new Float32Array(cells));const c=climate(hour,surface),days=Math.floor((hour-epochHour)/24),waves=[];
      for(let k=0;k<12;k++)waves.push({x:random(days,k,0)*columns,y:(k%2?12:38)+random(days,k,1)*14,r:3+random(days,k,2)*4,amp:(k%3?1:-1)*(10+random(days,k,3)*10)});
      for(let y=0;y<rows;y++)for(let x=0;x<columns;x++){
        const i=y*columns+x,h=surface.height[i];let anomaly=0,warm=0;
        for(const w of waves){const ex=Math.min(Math.abs(x-w.x),columns-Math.abs(x-w.x))*cos[y],ny=y-w.y,e=Math.exp(-(ex*ex+ny*ny)/(2*w.r*w.r));anomaly+=w.amp*e;warm+=Math.sin((x-w.x)/w.r)*e*3;}
        fields[F.t][i]=c.air[i]+warm;fields[F.upperT][i]=c.upper[i]+warm*.7;
        fields[F.q][i]=saturation(c.air[i]+boundaryDrop-h*.0065,1013*Math.exp(-h/8500))*(surface.mask[i]?.65:.8);
        fields[F.upperQ][i]=saturation(c.upper[i],550)*.55;
        fields[F.p][i]=c.p[i]+anomaly;fields[F.phi][i]=c.phi[i]+anomaly*.6;
        fields[F.u][i]=c.u[i];fields[F.v][i]=c.v[i];fields[F.upperU][i]=c.upperU[i];fields[F.upperV][i]=c.v[i];
        fields[F.surfaceT][i]=(surface.mask[i]||surface.biomes[i]===6?c.air[i]+boundaryDrop-h*.0065:c.sea[i]);fields[F.soil][i]=surface.soilMax[i]*.55;
        fields[F.snow][i]=surface.mask[i]&&c.air[i]+boundaryDrop-h*.0065<0?Math.min(400,-(c.air[i]+boundaryDrop-h*.0065)*8):0;
        fields[F.ice][i]=surface.mask[i]===2?1:!surface.mask[i]?clamp((-1.5-c.sea[i])/8,0,1):0;
      }
      // Start disturbances in approximate geostrophic balance, avoiding a spurious shock.
      for(let y=2;y<rows-2;y++)for(let x=0;x<columns;x++){
        const i=y*columns+x,f=2*omega*sin[y];if(Math.abs(f)<.00003)continue;
        for(const [pId,uId,vId,force,reference]of [[F.p,F.u,F.v,80,c.p],[F.phi,F.upperU,F.upperV,120,c.phi]]){
          const a=fields[pId],ge=((a[right[i]]-reference[right[i]])-(a[left[i]]-reference[left[i]]))/(2*dx[y]),gn=((a[north[i]]-reference[north[i]])-(a[south[i]]-reference[south[i]]))/(2*dy);
          fields[uId][i]-=clamp(force/f*gn,-25,25);fields[vId][i]+=clamp(force/f*ge,-25,25);
        }
      }initialization=options.reason||'climate-spinup';
    }
    if(validCheckpoint(options.slowCheckpoint,surface))for(const f of [F.surfaceT,F.soil,F.snow,F.ice,F.oceanU,F.oceanV])fields[f].set(options.slowCheckpoint.values.subarray(f*cells,(f+1)*cells));
    const adv=Array.from({length:stateStride},()=>new Float32Array(cells)),pScratch=new Float32Array(cells),rhs=new Float32Array(cells),starU=new Float32Array(cells),starV=new Float32Array(cells);
    const lowerTrace=makeTrace(),upperTrace=makeTrace(),meanLower=new Float64Array(rows),meanUpper=new Float64Array(rows);let climateCache=null,climateBucket=null;
    const diagnostics={steps:0,slowSteps:0,initialization,startHour:hour,waterResidual:0,maxWaterResidual:0,heatTransportResidual:0,radiationResidual:0,limitedCells:0,temperatureLimits:0,oceanEvaporation:0,oceanPrecipitation:0,runoff:0};
    function water(){let sum=0;for(let i=0;i<cells;i++)sum+=(fields[F.q][i]*lowerMass+fields[F.upperQ][i]*upperMass+fields[F.cloud][i]+fields[F.upperCloud][i]+fields[F.orographicCloud][i]+fields[F.soil][i]+fields[F.snow][i])*weights[i];return sum/totalWeight;}
    function divergence(u,v,i,y){
      const n=north[i],s=south[i],vn=y?(v[i]+v[n])*.5:0,vs=y<rows-1?(v[i]+v[s])*.5:0;
      return (u[dynamicRight[i]]-u[dynamicLeft[i]])/(2*dynamicDx[y])+(vn*cosNorth[y]-vs*cosSouth[y])/(dy*cos[y]);
    }
    function polarFilter(a,vector=false){
      // Reduced longitude resolution in the polar caps (same physical cell size).
      // Interpolated cyclic sector means suppress unresolved gravity-wave noise.
      for(let y=0;y<rows;y++){
        if(cos[y]>.28)continue;const sectors=Math.max(4,Math.round(columns*cos[y]/.4)),width=columns/sectors,means=new Float64Array(sectors),counts=new Uint16Array(sectors);
        for(let x=0;x<columns;x++){const k=Math.min(sectors-1,Math.floor(x/width));means[k]+=a[y*columns+x];counts[k]++;}
        for(let k=0;k<sectors;k++)means[k]/=counts[k]||1;
        const weight=clamp((.28-cos[y])/.18,0,1);for(let x=0;x<columns;x++){const position=(x+.5)/width-.5,k=Math.floor(position),f=position-k,value=means[mod(k,sectors)]*(1-f)+means[mod(k+1,sectors)]*f;a[y*columns+x]=a[y*columns+x]*(1-weight)+value*weight;}
      }
    }
    function circulation(uId,vId,pId,background,c,relaxHours,wave,force){
      const u=adv[uId],v=adv[vId],p=adv[pId],reference=pId===F.p?c.p:c.phi,upper=pId===F.phi;
      for(let y=0;y<rows;y++){const angle=2*omega*sin[y]*dt,co=1/(1+angle*angle),si=angle*co;for(let x=0;x<columns;x++){
        const i=y*columns+x,bu=background[i],bv=c.v[i],drag=upper?dt/(relaxHours*3600):dt/(surface.drag[i]*3600),factor=Math.exp(-drag),du=u[i]-bu,dv=v[i]-bv;
        starU[i]=bu+(co*du+si*dv)*factor;starV[i]=bv+(co*dv-si*du)*factor;
        const heat=fields[F.t][i]-meanLower[y],upperHeat=fields[F.upperT][i]-meanUpper[y];
        // Thermal thickness couples the layers; no prescribed moving cyclones.
        const thermal=upper?fields[F.p][i]-c.p[i]+.85*(heat+upperHeat):-.25*heat;
        const anomaly=p[i]-reference[i],shear=Math.hypot(fields[F.upperU][i]-fields[F.u][i],fields[F.upperV][i]-fields[F.v][i])/5000;
        // Eady-type eddy growth closure: shear supplies energy, saturation limits growth.
        const growth=upper?0:Math.min(1/(24*3600),.31*Math.abs(2*omega*sin[y])/.012*shear)*clamp((Math.abs(lat[y]/rad)-18)/15,0,1);
        rhs[i]=anomaly+dt/(upper?24*3600:180*3600)*(thermal-anomaly)+anomaly*growth*dt*clamp(1-(anomaly/28)**2,-1,1);
        if(!upper)rhs[i]-=4*dt*divergence(fields[F.upperU],fields[F.upperV],i,y);
      }}
      for(let y=0;y<rows;y++)for(let x=0;x<columns;x++){const i=y*columns+x;rhs[i]-=wave*dt*divergence(starU,starV,i,y);p[i]=rhs[i];}
      // Semi-implicit gravity-wave adjustment; small polar cells remain stable.
      let a=p,b=pScratch;const coefficient=dt*dt*wave*force;
      for(let iteration=0;iteration<12;iteration++){
        for(let y=0;y<rows;y++){const rotation=1+(2*omega*sin[y]*dt)**2,ax=coefficient/(dynamicDx[y]*dynamicDx[y]*rotation),an=coefficient*cosNorth[y]/(dy*dy*cos[y]*rotation),as=coefficient*cosSouth[y]/(dy*dy*cos[y]*rotation);for(let x=0;x<columns;x++){
          const i=y*columns+x;
          b[i]=(rhs[i]+ax*(a[dynamicLeft[i]]+a[dynamicRight[i]])+an*a[north[i]]+as*a[south[i]])/(1+2*ax+an+as);
        }}const swap=a;a=b;b=swap;
      }
      if(a!==p)p.set(a);polarFilter(p);const mean=areaMean(p);
      for(let y=0;y<rows;y++)for(let x=0;x<columns;x++){
        const i=y*columns+x,ge=(p[dynamicRight[i]]-p[dynamicLeft[i]])/(2*dynamicDx[y]),gn=(p[north[i]]-p[south[i]])/(2*dy);
        const angle=2*omega*sin[y]*dt,adjust=dt*force/(1+angle*angle);
        u[i]=starU[i]-adjust*(ge+angle*gn);v[i]=starV[i]-adjust*(gn-angle*ge);
        const speed=Math.hypot(u[i],v[i]),limit=upper?100:60;if(speed>limit){u[i]*=limit/speed;v[i]*=limit/speed;diagnostics.limitedCells++;}
      }
      for(let i=0;i<cells;i++)p[i]=clamp(p[i]-mean+reference[i],upper?-85:-70,upper?85:70);
      polarFilter(u,true);polarFilter(v,true);
    }
    function step(){
      const beforeWater=water(),bucket=Math.floor((hour+stepHours)/6);if(bucket!==climateBucket){climateCache=climate(bucket*6,surface);climateBucket=bucket;}const c=climateCache,seasonValue=Math.cos(2*Math.PI*(seasonAt(hour)-.47));let boundaryWater=0,heatError=0;
      const localTime=2*Math.PI*(mod(hour+stepHours,24)/24-.5);for(let y=0;y<rows;y++)for(let x=0;x<columns;x++){const lon=(x+.5)/columns*2*Math.PI-Math.PI;c.solar[y*columns+x]=Math.max(0,sin[y]*c.sunSin+cos[y]*c.sunCos*Math.cos(localTime+lon));}
      if((hour+stepHours)%24===0)updateOcean(fields,surface,86400);
      if((hour+stepHours)%6===0)fields[F.surfaceT].set(oceanTransport(fields[F.surfaceT],fields[F.oceanU],fields[F.oceanV],surface,21600,fields[F.ice]));
      traceWind(fields[F.u],fields[F.v],dt,lowerTrace);traceWind(fields[F.upperU],fields[F.upperV],dt,upperTrace);
      for(const f of [F.t,F.upperT,F.q,F.upperQ,F.p,F.phi,F.u,F.v,F.upperU,F.upperV,F.cloud,F.upperCloud,F.orographicCloud,F.convectiveActivity]){
        const upper=f===F.upperT||f===F.upperQ||f===F.phi||f===F.upperU||f===F.upperV||f===F.upperCloud,u=fields[upper?F.upperU:F.u],v=fields[upper?F.upperV:F.v],kind=f===F.q||f===F.upperQ||f===F.cloud||f===F.upperCloud||f===F.orographicCloud?'water':f===F.t||f===F.upperT?'heat':f===F.u||f===F.v||f===F.upperU||f===F.upperV?'vector':'scalar';
        transport(fields[f],u,v,dt,adv[f],kind,upper?upperTrace:lowerTrace);if(kind==='heat')heatError=Math.max(heatError,Math.abs(areaMean(fields[f])-areaMean(adv[f])));
      }
      for(let y=0;y<rows;y++){let lower=0,upper=0;for(let x=0;x<columns;x++){const i=y*columns+x;lower+=fields[F.t][i];upper+=fields[F.upperT][i];}meanLower[y]=lower/columns;meanUpper[y]=upper/columns;}
      circulation(F.u,F.v,F.p,c.u,c,48,18,80);circulation(F.upperU,F.upperV,F.phi,c.upperU,c,150,12,120);
      let radiationError=0;
      for(let y=0;y<rows;y++)for(let x=0;x<columns;x++){
        const i=y*columns+x,h=surface.height[i],land=surface.mask[i],type=surface.biomes[i],localPressure=(1013+adv[F.p][i])*Math.exp(-h/8500),layerPressure=localPressure*Math.exp(-boundaryHeight/8500),actual=adv[F.t][i]-.0065*h,nearSurface=actual+boundaryDrop;
        let t=adv[F.t][i],tu=adv[F.upperT][i],q=adv[F.q][i],qu=adv[F.upperQ][i],skin=fields[F.surfaceT][i],soil=fields[F.soil][i],snow=fields[F.snow][i],cloud=adv[F.cloud][i],upperCloud=adv[F.upperCloud][i],oroCloud=adv[F.orographicCloud][i],ice=fields[F.ice][i];
        // Grid-mean radiative cloud effect includes fractional support. Retaining cloud water
        // must not turn every coarse cell into an overcast slab.
        const speed=Math.hypot(adv[F.u][i],adv[F.v][i]),wetness=clamp(soil/(surface.soilMax[i]||1),0,1),lowCover=1-Math.exp(-(cloud+oroCloud)*.7),highCover=1-Math.exp(-upperCloud*.56);
        const snowy=land?snow/(snow+8):ice,albedo=surface.albedo[i]*(1-snowy)+.67*snowy,capacity=land?surface.capacity[i]+soil*4180+Math.min(snow,50)*2100:surface.capacity[i]*(1-ice)+1900000*ice;
        const flux=radiation(actual,tu,skin,q,qu,lowCover,highCover,c.solar[i],albedo);radiationError=Math.max(radiationError,Math.abs(flux.residual));
        const unstableMixing=configuration.unstableMixing===false?1:1+clamp((skin-nearSurface)*.35,0,3),conductance=1.2*cpAir*.0012*Math.max(1.5,speed)*unstableMixing,sensible=conductance*(skin-nearSurface)/(1+dt*conductance*(1/capacity+1/(lowerMass*cpAir)));
        const foliage=type===2?.65+.35*clamp(sin[y]*seasonValue,0,1):1;
        const available=saturation(skin,localPressure)-q,evaporationPotential=3600*.0012*1.2*Math.max(1.5,speed)*Math.max(0,available)*(land===2?.05:land?surface.conductance[i]*Math.sqrt(wetness)*foliage:1)*(1-ice*.95)*stepHours;
        const sublimation=land===2?Math.min(snow,Math.max(0,evaporationPotential)*.15):0,evaporation=land===1?Math.min(soil,evaporationPotential):land===2?sublimation:evaporationPotential;
        if(land===1)soil-=evaporation;else if(land===2)snow-=sublimation;else{boundaryWater+=evaporation*weights[i];diagnostics.oceanEvaporation+=evaporation*weights[i]/totalWeight;}
        q+=evaporation/lowerMass;
        skin+=(flux.surface-sensible)*dt/capacity-(evaporation*lv+sublimation*lf)/capacity;
        t+=(flux.lower+sensible)*dt/(lowerMass*cpAir);tu+=flux.upper*dt/(upperMass*cpAir);
        // Weak external closure for unresolved vertical/deep-atmosphere heat exchanges.
        t+=(c.air[i]-t)*(1-Math.exp(-dt/(120*86400)));tu+=(c.upper[i]-tu)*(1-Math.exp(-dt/(90*86400)));
        const slopeE=(surface.height[right[i]]-surface.height[left[i]])/(2*dx[y]),slopeN=(surface.height[north[i]]-surface.height[south[i]])/(2*dy),rise=Math.max(0,adv[F.u][i]*slopeE+adv[F.v][i]*slopeN),convergence=Math.max(0,-divergence(adv[F.u],adv[F.v],i,y));
        const instability=convection(t+boundaryDrop-.0065*h,tu,q,qu,h,localPressure),rh=clamp(q/saturation(t+boundaryDrop-.0065*h,localPressure),0,1.5),upperRh=clamp(qu/saturation(tu,550),0,1.5),lifting=convergence>7e-7||rise>.008||sensible>18||instability.cape>1200;
        const trigger=instability.cape>350&&rh>.55&&upperRh>.25&&lifting,previousActivity=adv[F.convectiveActivity][i],sustained=previousActivity>.2&&instability.cape>200&&rh>.50,active=trigger||sustained;
        const activity=trigger||sustained?previousActivity+(1-previousActivity)*(1-Math.exp(-dt/3600)):previousActivity*Math.exp(-dt/(1.5*3600));
        const overturn=active?activity*(1-Math.exp(-dt/(.8*3600)))*clamp((instability.cape-80)/1100,.20,.9)*clamp((rh-.48)/.35,0,1):0;
        if(overturn>0){const transfer=Math.max(0,q-qu)*lowerMass*overturn;q-=transfer/lowerMass;qu+=transfer/upperMass;const heat=Math.max(0,instability.parcel-tu)*overturn;t-=heat;tu+=heat*lowerMass/upperMass;}
        const convCondensation=overturn>0?Math.max(0,qu-saturation(tu,550))*upperMass*.65:0;qu-=convCondensation/upperMass;upperCloud+=convCondensation;tu+=convCondensation*latent/upperMass;
        const frontCooling=clamp(convergence*dt*6,0,3),oroCooling=clamp(rise*.0065*dt,0,7);
        const frontalCondensation=Math.max(0,q-saturation(t-.0065*h-frontCooling,layerPressure))*lowerMass*.5;q-=frontalCondensation/lowerMass;
        const orographicCondensation=Math.max(0,q-saturation(t-.0065*h-frontCooling-oroCooling,layerPressure))*lowerMass*.5;q-=orographicCondensation/lowerMass;
        const upperFrontal=Math.max(0,qu-saturation(tu-frontCooling*.5,550))*upperMass*.5;qu-=upperFrontal/upperMass;
        cloud+=frontalCondensation+upperFrontal;oroCloud+=orographicCondensation;t+=(frontalCondensation+orographicCondensation)*latent/lowerMass;tu+=upperFrontal*latent/upperMass;
        const lowerTotal=cloud+oroCloud,lowerEvap=Math.min(lowerTotal,Math.max(0,saturation(t-.0065*h,layerPressure)*.88-q)*lowerMass*.15),upperEvap=Math.min(upperCloud,Math.max(0,saturation(tu,550)*.88-qu)*upperMass*.12);
        if(lowerTotal>0){cloud-=lowerEvap*cloud/lowerTotal;oroCloud-=lowerEvap*oroCloud/lowerTotal;}upperCloud-=upperEvap;q+=lowerEvap/lowerMass;qu+=upperEvap/upperMass;t-=lowerEvap*latent/lowerMass;tu-=upperEvap*latent/upperMass;
        // Mature cloud water is retained; conversion accelerates with cloud depth/activity.
        const frontalExcess=Math.max(0,cloud-.12),convectiveExcess=Math.max(0,upperCloud-.18),orographicExcess=Math.max(0,oroCloud-.10);
        let frontal=cloud>1?frontalExcess*(1-Math.exp(-dt/(.5*3600)*clamp(frontalExcess/.4,0,3))):0,convective=upperCloud>(activity>.2?.7:1.2)?convectiveExcess*(1-Math.exp(-dt/(.5*3600)*(.25+1.75*activity))):0,orographic=oroCloud>.7?orographicExcess*(1-Math.exp(-dt/(.5*3600)*clamp(orographicExcess/.4+rise*3,0,3))):0;cloud-=frontal;upperCloud-=convective;oroCloud-=orographic;
        const gross=frontal+convective+orographic,dryCapacity=Math.max(0,saturation(t+boundaryDrop-.0065*h,localPressure)-q)*lowerMass,virga=Math.min(gross*.5*Math.max(0,1-q/saturation(t+boundaryDrop-.0065*h,localPressure)),dryCapacity);
        if(gross>0){const remains=1-virga/gross;frontal*=remains;convective*=remains;orographic*=remains;}q+=virga/lowerMass;t-=virga*latent/lowerMass;
        const precipitation=frontal+convective+orographic,wetBulb=t+boundaryDrop-.0065*h-(1-clamp(q/saturation(t+boundaryDrop-.0065*h,localPressure),0,1))*4,snowFraction=clamp((1.5-wetBulb)/3,0,1),solid=precipitation*snowFraction,liquid=precipitation-solid;t+=solid*lf/(lowerMass*cpAir);
        if(land){snow+=solid;if(land===1)soil+=liquid;else{boundaryWater-=liquid*weights[i];diagnostics.runoff+=liquid*weights[i]/totalWeight;}}
        else{boundaryWater-=precipitation*weights[i];diagnostics.oceanPrecipitation+=precipitation*weights[i]/totalWeight;}
        const melt=Math.min(snow,Math.max(0,skin)*capacity/lf);snow-=melt;skin-=melt*lf/capacity;
        if(land===1)soil+=melt;else{boundaryWater-=melt*weights[i];diagnostics.runoff+=melt*weights[i]/totalWeight;}
        const soilMax=surface.soilMax[i],runoff=Math.max(0,soil-soilMax)+Math.max(0,soil-soilMax*.7)*.001*stepHours;soil-=runoff;boundaryWater-=runoff*weights[i];diagnostics.runoff+=runoff*weights[i]/totalWeight;
        if(!land){const freeze=type===6?0:-1.8;if(skin<freeze&&ice<1){const frozen=Math.min(1-ice,(freeze-skin)*capacity/(lf*300));skin+=frozen*lf*300/capacity;ice+=frozen;}else if(skin>freeze&&ice>0){const melted=Math.min(ice,(skin-freeze)*capacity/(lf*300));skin-=melted*lf*300/capacity;ice-=melted;}}
        else{ice=land===2?1:0;if(land===2)skin=Math.min(0,skin);}
        if(t< -100||t>80||tu< -115||tu>70||skin< -100||skin>80)diagnostics.temperatureLimits++;
        fields[F.t][i]=clamp(t,-100,80);fields[F.upperT][i]=clamp(tu,-115,70);fields[F.q][i]=Math.max(0,q);fields[F.upperQ][i]=Math.max(0,qu);fields[F.surfaceT][i]=clamp(skin,-100,80);fields[F.soil][i]=Math.max(0,soil);fields[F.snow][i]=snow;fields[F.cloud][i]=Math.max(0,cloud);fields[F.upperCloud][i]=Math.max(0,upperCloud);fields[F.orographicCloud][i]=Math.max(0,oroCloud);fields[F.rain][i]=liquid/stepHours;fields[F.snowRate][i]=solid/stepHours;fields[F.ice][i]=clamp(ice,0,1);fields[F.convectiveRain][i]=convective/stepHours;fields[F.frontalRain][i]=frontal/stepHours;fields[F.orographicRain][i]=orographic/stepHours;
        fields[F.convectiveActivity][i]=clamp(activity,0,1);
      }
      for(const f of [F.p,F.phi,F.u,F.v,F.upperU,F.upperV])fields[f].set(adv[f]);
      hour+=stepHours;diagnostics.steps++;diagnostics.waterResidual=water()-beforeWater-boundaryWater/totalWeight;diagnostics.maxWaterResidual=Math.max(diagnostics.maxWaterResidual,Math.abs(diagnostics.waterResidual));diagnostics.heatTransportResidual=Math.max(diagnostics.heatTransportResidual,heatError);diagnostics.radiationResidual=Math.max(diagnostics.radiationResidual,radiationError);
    }
    function advanceSlowTo(targetHour,maxSteps=Infinity){
      let count=0;while(hour<targetHour&&count++<maxSteps){
        const hours=Math.min(targetHour-hour,targetHour-hour>366*24?30*24:24),seconds=hours*3600,c=climate(hour+hours*.5,surface),days=hours/24;
        for(let y=0;y<rows;y++)for(let x=0;x<columns;x++){
          const i=y*columns+x,h=surface.height[i],land=surface.mask[i],actual=c.air[i]-.0065*h,nearSurface=actual+boundaryDrop;let skin=fields[F.surfaceT][i],soil=fields[F.soil][i],snow=fields[F.snow][i],ice=fields[F.ice][i];
          const humidity=land?.60:.78,q=saturation(nearSurface,1013*Math.exp(-h/8500))*humidity,qu=saturation(c.upper[i],550)*.65,low=.40,high=.20,capacity=land?surface.capacity[i]+soil*4180:surface.capacity[i],albedo=surface.albedo[i]*(1-ice)+.67*ice,flux=radiation(actual,c.upper[i],skin,q,qu,low,high,c.dailySolar[i],albedo),transfer=8;
          skin+=(flux.surface-transfer*(skin-nearSurface))*seconds/(capacity+seconds*(transfer+4*sigma*(skin+273.15)**3));
          if(land){const latitude=lat[y]/rad,sun=23.44*Math.cos(2*Math.PI*(seasonAt(hour+hours*.5)-.47)),rainfall=(2.5*Math.exp(-(((latitude-sun*.5)/18)**2))+1.4*Math.exp(-(((Math.abs(latitude)-52)/18)**2)))*(surface.biomes[i]===3?.2:1)*days,solid=rainfall*clamp((1.5-nearSurface)/3,0,1);snow+=solid;soil+=rainfall-solid;const melt=Math.min(snow,Math.max(0,skin)*capacity/lf);snow-=melt;skin-=melt*lf/capacity;if(land===1)soil+=melt;const evaporation=Math.min(soil,.5*days*surface.conductance[i]*Math.max(0,skin+5)/25);soil=clamp(soil-evaporation,0,surface.soilMax[i]);if(land===2)skin=Math.min(0,skin);}
          else{const freeze=surface.biomes[i]===6?0:-1.8;if(skin<freeze&&ice<1){const amount=Math.min(1-ice,(freeze-skin)*capacity/(lf*300));skin+=amount*lf*300/capacity;ice+=amount;}else if(skin>freeze&&ice>0){const amount=Math.min(ice,(skin-freeze)*capacity/(lf*300));skin-=amount*lf*300/capacity;ice-=amount;}}
          fields[F.surfaceT][i]=clamp(skin,-100,80);fields[F.soil][i]=soil;fields[F.snow][i]=snow;fields[F.ice][i]=clamp(ice,0,1);fields[F.u][i]=c.u[i];fields[F.v][i]=c.v[i];
        }
        updateOcean(fields,surface,seconds);fields[F.surfaceT].set(oceanTransport(fields[F.surfaceT],fields[F.oceanU],fields[F.oceanV],surface,seconds,fields[F.ice]));hour+=hours;diagnostics.slowSteps++;
      }return hour>=targetHour;
    }
    // Statistical cloud area, not radiative opacity. Include water precipitated during the hour.
    function frame(){const out=new Float32Array(cells*stride);for(let i=0;i<cells;i++){const j=i*stride,t=fields[F.t][i]+boundaryDrop-.0065*surface.height[i],pressure=1013+fields[F.p][i];out[j]=t;out[j+1]=pressure;out[j+2]=fields[F.u][i]*3.6;out[j+3]=fields[F.v][i]*3.6;out[j+4]=clamp(fields[F.q][i]/saturation(t,pressure*Math.exp(-surface.height[i]/8500)),0,1);out[j+5]=clamp(1-Math.exp(-(fields[F.cloud][i]+fields[F.orographicCloud][i])-fields[F.upperCloud][i]*.8-(fields[F.rain][i]+fields[F.snowRate][i])*stepHours*1.5),0,1);out[j+6]=fields[F.rain][i];out[j+7]=fields[F.snowRate][i];}return out;}
    function snapshot(){const values=new Float32Array(stateStride*cells);for(let f=0;f<stateStride;f++)values.set(fields[f],f*cells);return {version,seed,surfaceKey:surface.key,landKey:surface.legacyKey,lowerReferenceHeight:boundaryHeight,hour,values,initialization};}
    function advanceTo(targetHour,maxSteps=Infinity){if(!Number.isFinite(targetHour)||!Number.isInteger(targetHour/stepHours)||targetHour<hour)throw new Error('Invalid simulation time');let steps=0;while(hour<targetHour&&steps<maxSteps){step();steps++;}return hour>=targetHour;}
    function auxiliaryFrame(){const out=new Float32Array(cells*stride);for(let i=0;i<cells;i++){const j=i*stride;out[j]=fields[F.convectiveRain][i];out[j+1]=fields[F.frontalRain][i];out[j+2]=fields[F.orographicRain][i];out[j+3]=fields[F.oceanU][i]*3.6;out[j+4]=fields[F.oceanV][i]*3.6;out[j+5]=fields[F.surfaceT][i];out[j+6]=fields[F.snow][i];out[j+7]=surface.soilMax[i]?fields[F.soil][i]/surface.soilMax[i]:0;}return out;}
    return {step,advanceTo,advanceSlowTo,frame,auxiliaryFrame,checkpoint:snapshot,get hour(){return hour;},get fields(){return fields;},get diagnostics(){return {...diagnostics,hour,water:water()};}};
  }
  // A dated branch always starts with the same seeded perturbations. A saved
  // state is only an acceleration of that branch, never a new initial condition.
  function universalJob(options,surface){
    const hour=options.hour,period=96,overlap=12;
    const anchor=epochHour+Math.floor((hour-epochHour)/period)*period;
    function branch(origin,cached){
      const start=origin-120;
      const usable=cached?.timeline==='shared-1'&&cached.origin===origin&&cached.hour>=origin&&cached.hour<=hour&&
        !cached.surfaceRebased&&validCheckpoint(cached,surface);
      return createSimulation(surface,{hour,startHour:start,checkpoint:usable?cached:null});
    }
    const current=branch(anchor,options.checkpoint);
    const previous=hour-anchor<overlap?branch(anchor-period,options.checkpoint?.origin===anchor-period?options.checkpoint:options.previous):null;
    const sims=previous?[current,previous]:[current];
    const total=sims.reduce((n,sim)=>n+(hour+1-sim.hour)/stepHours,0);
    let steps=0,index=0,result=null;
    const outputs=[];
    function run(maxSteps=8){
      let budget=Math.max(1,maxSteps);
      while(index<sims.length&&budget-->0){
        const sim=sims[index];
        if(sim.hour===hour)outputs[index]={a:sim.frame(),auxA:sim.auxiliaryFrame(),
          checkpoint:{...sim.checkpoint(),timeline:'shared-1',origin:anchor-index*period}};
        sim.step();steps++;
        if(sim.hour===hour+1){
          outputs[index].b=sim.frame();outputs[index].auxB=sim.auxiliaryFrame();index++;
        }
      }
      if(index===sims.length&&!result){
        const [now,old]=outputs;
        // Blend outputs only, keeping both physical trajectories intact.
        // Thus the second frame of H is always the first frame of H+1.
        if(old)for(const key of ['a','auxA','b','auxB']){
          const t=(hour-anchor+Number(key==='b'||key==='auxB'))/overlap;
          const weight=t*t*(3-2*t),out=now[key],prior=old[key];
          if(t===0)out.set(prior);
          else if(t<1)for(let i=0;i<out.length;i++)out[i]=prior[i]*(1-weight)+out[i]*weight;
        }
        result={...now,previous:old?.checkpoint,historyStart:anchor-120,reservoirHistoryStart:anchor-120,
          initialization:current.diagnostics.initialization,diagnostics:{...current.diagnostics,steps}};
      }
      return {done:!!result,fraction:steps/total};
    }
    return {run,result(){if(!result)throw new Error('Simulation not ready');return result;}};
  }
  function createJob(options,surface){
    const {hour,baseHour=hour}=options;if(!Number.isSafeInteger(hour)||!Number.isSafeInteger(baseHour)||hour<baseHour||hour>baseHour+72)throw new Error('Invalid forecast time');
    if(options.universal)return universalJob(options,surface);
    let checkpoint=upgradeCheckpoint(options.checkpoint,surface);if(checkpoint?.hour>baseHour)checkpoint=null;
    const recovering=Boolean(checkpoint&&baseHour-checkpoint.hour>31*24),warmStart=Math.floor(baseHour/24)*24-120;
    let sim=recovering?createSimulation(surface,{hour:warmStart,startHour:checkpoint.hour,slowCheckpoint:checkpoint,reason:'reservoir-recovery'}):createSimulation(surface,{hour:baseHour,checkpoint});
    const originalStart=sim.hour,weatherStart=recovering?warmStart:sim.hour;let stage=recovering?0:1,current=null,a=null,b=null,auxA=null,auxB=null,result=null,recoverySteps=0;
    function run(maxSteps=8){let remaining=Math.max(1,maxSteps);while(remaining-->0&&!result){
      if(stage===0){if(!sim.advanceSlowTo(warmStart,1))continue;recoverySteps=sim.diagnostics.slowSteps;const slow=sim.checkpoint();sim=createSimulation(surface,{hour:baseHour,startHour:warmStart,slowCheckpoint:slow,reason:'reservoir-recovery'});stage=1;}
      if(stage===1&&sim.hour>=baseHour){current=sim.checkpoint();stage=2;}
      if(stage===2&&sim.hour>=hour){a=sim.frame();auxA=sim.auxiliaryFrame();stage=3;}
      if(stage===3&&sim.hour>=hour+1){b=sim.frame();auxB=sim.auxiliaryFrame();result={a,b,auxA,auxB,checkpoint:current,diagnostics:{...sim.diagnostics,slowSteps:recoverySteps},initialization:sim.diagnostics.initialization,historyStart:weatherStart,reservoirHistoryStart:originalStart};break;}
      sim.step();
    }
    const fraction=stage===0?.35*(sim.hour-originalStart)/(warmStart-originalStart||1):(recovering?.35:0)+(recovering?.65:1)*(sim.hour-weatherStart)/(hour+1-weatherStart||1);
    return {done:Boolean(result),fraction:clamp(fraction,0,1)};}
    return {run,result(){if(!result)throw new Error('Simulation not ready');return result;}};
  }
  // Display diagnostics come from the simulated temperature/pressure/wind fields.
  function analyze(field,surface=null){
    const systems=[],fronts=[];if(!field||field.length!==cells*stride)return {systems,fronts};
    const east=new Float32Array(cells),poleward=new Float32Array(cells),magnitudes=new Float32Array(cells),temperature=i=>field[i*stride]+(surface?surface.height[i]*.0065:0);
    for(let y=1;y<rows-1;y++)for(let x=0;x<columns;x++){const i=y*columns+x;east[i]=(temperature(right[i])-temperature(left[i]))/(2*dx[y]);poleward[i]=(temperature(north[i])-temperature(south[i]))/(2*dy);magnitudes[i]=Math.hypot(east[i],poleward[i]);}
    for(let y=3;y<rows-3;y++)for(let x=0;x<columns;x++){
      const i=y*columns+x,j=i*stride,p=field[j+1],neighbors=[left[i],right[i],north[i],south[i]],high=neighbors.every(n=>p>field[n*stride+1]),low=neighbors.every(n=>p<field[n*stride+1]);
      if((high&&p>1020)||(low&&p<1006)){if(systems.some(c=>Math.hypot(Math.min(Math.abs(c.x-x),columns-Math.abs(c.x-x))*cos[y],c.y-y)<4))continue;systems.push({id:'cell-'+i,x,y,lat:lat[y]/rad,lon:(x+.5)/columns*2*Math.PI,strength:p-1013,pressure:p,radiusDegrees:12,radius:12*rad,cos:cos[y],blocking:false});}
      const gx=east[i],gn=poleward[i],gradient=magnitudes[i];
      if(gradient<.000006||Math.abs(gx)<gradient*.35||p>1015||field[j+4]<.55)continue;
      // One ridge per thermal boundary, instead of many parallel lines across a broad band.
      const ex=gx*dx[y],ny=-gn*dy,gridGradient=Math.hypot(ex,ny),sx=Math.abs(ex)>.382*gridGradient?Math.sign(ex):0,sy=Math.abs(ny)>.382*gridGradient?Math.sign(ny):0;
      if(gradient<magnitudes[(y+sy)*columns+mod(x+sx,columns)]||gradient<magnitudes[(y-sy)*columns+mod(x-sx,columns)])continue;
      const ax=gn/gradient*.6/Math.max(.3,cos[y]),ay=gx/gradient*.6,advection=-(field[j+2]*gx+field[j+3]*gn)/3.6;
      const kind=advection>=0?'warm':'cold',points=[[(x+.5-ax)/columns,(y+.5-ay)/rows],[(x+.5+ax)/columns,(y+.5+ay)/rows]];if(kind==='warm')points.reverse();
      // Symbols face warm air for cold fronts, cold air for warm fronts, in either hemisphere.
      fronts.push({id:'gradient-'+i,kind,hemi:1,intensity:Math.min(1,gradient/.000015),points});
    }
    systems.sort((a,b)=>Math.abs(b.strength)-Math.abs(a.strength));fronts.sort((a,b)=>b.intensity-a.intensity);
    const candidates=fronts.slice(0,400),used=new Set(),chains=[];
    const distance=(a,b)=>Math.hypot((mod(a[0]-b[0]+.5,1)-.5)*columns*Math.max(.3,Math.cos((.5-a[1])*Math.PI)),(a[1]-b[1])*rows);
    for(let n=0;n<candidates.length;n++){
      if(used.has(n))continue;const front=candidates[n],points=front.points.map(p=>p.slice());used.add(n);
      for(const append of [true,false])for(let step=0;step<24;step++){
        const anchor=append?points.at(-1):points[0],prior=append?points.at(-2):points[1],tx=mod(anchor[0]-prior[0]+.5,1)-.5,ty=anchor[1]-prior[1];let best=null,bestDistance=1.5;
        for(let j=0;j<candidates.length;j++){
          const other=candidates[j];if(used.has(j)||other.kind!==front.kind)continue;
          for(let end=0;end<2;end++){
            const p=other.points[end],q=other.points[1-end],vx=mod(q[0]-p[0]+.5,1)-.5,vy=q[1]-p[1],alignment=(tx*vx+ty*vy)/(Math.hypot(tx,ty)*Math.hypot(vx,vy)||1),d=distance(anchor,p);
            if(alignment>.55&&d<bestDistance){best={j,p,q};bestDistance=d;}
          }
        }
        if(!best)break;used.add(best.j);if(append)points.push(best.p.slice(),best.q.slice());else points.unshift(best.q.slice(),best.p.slice());
      }
      // Smooth the joined ridge for display, keeping the diagnosed boundary and its direction.
      const unwrapped=points.map(p=>p.slice());for(let k=1;k<unwrapped.length;k++)unwrapped[k][0]=unwrapped[k-1][0]+mod(unwrapped[k][0]-unwrapped[k-1][0]+.5,1)-.5;
      let smooth=unwrapped;for(let pass=0;pass<2;pass++)smooth=smooth.map((p,k)=>k===0||k===smooth.length-1?p:[(smooth[k-1][0]+2*p[0]+smooth[k+1][0])/4,(smooth[k-1][1]+2*p[1]+smooth[k+1][1])/4]);
      let length=0;for(let k=1;k<smooth.length;k++)length+=distance(smooth[k-1],smooth[k]);if(length>=2.2)chains.push({...front,points:smooth,length});
    }
    chains.sort((a,b)=>b.intensity*Math.sqrt(b.length)-a.intensity*Math.sqrt(a.length));
    return {systems:systems.slice(0,18),fronts:chains.slice(0,24)};
  }
  const palettes={temperature:[[-50,92,77,151],[-25,86,145,194],[0,157,207,214],[15,214,224,177],[30,239,181,111],[45,194,81,91]],wind:[[0,220,235,233],[15,137,190,204],[35,92,168,158],[60,226,207,116],[90,218,122,89],[145,139,62,113]],precipitation:[[0,224,233,230],[.2,159,211,182],[1,73,170,135],[3,226,207,94],[6,233,130,76],[12,170,61,103]],pressure:[[960,108,77,151],[985,106,155,200],[1005,190,219,218],[1015,233,233,203],[1030,229,175,108],[1055,188,100,92]]};
  function component(field,x,y,offset){const gx=mod(x,1)*columns-.5,gy=clamp(y,0,1)*rows-.5,x0=Math.floor(gx),y0=Math.floor(gy),fx=gx-x0,fy=gy-y0,a=mod(x0,columns),b=(a+1)%columns,c=clamp(y0,0,rows-1),d=clamp(y0+1,0,rows-1);return (field[(c*columns+a)*stride+offset]*(1-fx)+field[(c*columns+b)*stride+offset]*fx)*(1-fy)+(field[(d*columns+a)*stride+offset]*(1-fx)+field[(d*columns+b)*stride+offset]*fx)*fy;}
  function sample(a,b,fraction,x,y,out=new Float64Array(stride)){fraction=clamp(fraction,0,1);for(let i=0;i<stride;i++)out[i]=component(a,x,y,i)*(1-fraction)+component(b,x,y,i)*fraction;return out;}
  function colorFor(kind,value,out=new Uint8ClampedArray(3)){const p=palettes[kind]||palettes.temperature;let i=0;while(i<p.length-2&&value>p[i+1][0])i++;const a=p[i],b=p[i+1],f=clamp((value-a[0])/(b[0]-a[0]),0,1);for(let j=0;j<3;j++)out[j]=a[j+1]*(1-f)+b[j+1]*f;return out;}
  // Hourly rain and its matching cloud diagnostic use the same parent cell as the raster.
  // Interpolation into dry neighbors or a dry neighboring hour would create false drizzle.
  const renderColumns=columns,renderRows=rows;
  function sampleWeather(a,b,auxA,auxB,fraction,x,y,hour,out=new Float64Array(stride)){
    fraction=clamp(fraction,0,1);sample(a,b,fraction,x,y,out);const cell=Math.floor(clamp(y,0,1-1e-12)*rows)*columns+Math.floor(mod(x,1)*columns),j=cell*stride;
    for(const f of [5,6,7])out[f]=a[j+f];return out;
  }
  function sampleWeatherAux(a,b,auxA,auxB,fraction,x,y,hour,out=new Float64Array(stride)){
    fraction=clamp(fraction,0,1);sample(auxA,auxB,fraction,x,y,out);const cell=Math.floor(clamp(y,0,1-1e-12)*rows)*columns+Math.floor(mod(x,1)*columns),j=cell*stride;
    for(let f=0;f<3;f++)out[f]=auxA[j+f];return out;
  }
  function rasterizeWeather(a,b,auxA,auxB,fraction,hour,rainPixels,cloudPixels){
    const width=columns+2,rgb=new Uint8ClampedArray(3);fraction=clamp(fraction,0,1);
    for(let y=0;y<rows;y++)for(let x=0;x<width;x++){
      const cell=y*columns+mod(x-1,columns),j=cell*stride,p=(y*width+x)*4,rain=a[j+6],snow=a[j+7],rate=rain+snow;
      if(rainPixels){colorFor('precipitation',rate<.05?0:rate,rgb);if(rate>=.05&&snow>0){const solid=snow/rate;rgb[0]=rgb[0]*(1-solid)+(207-Math.min(100,rate*14))*solid;rgb[1]=rgb[1]*(1-solid)+(224-Math.min(100,rate*12))*solid;rgb[2]=rgb[2]*(1-solid)+244*solid;}rainPixels[p]=rgb[0];rainPixels[p+1]=rgb[1];rainPixels[p+2]=rgb[2];rainPixels[p+3]=255;}
      if(cloudPixels){const cover=a[j+5];cloudPixels[p]=246;cloudPixels[p+1]=249;cloudPixels[p+2]=253;cloudPixels[p+3]=Math.round(235*cover);}
    }
  }
  return {version,seed,columns,rows,cells,stride,stateStride,stepHours,fields:{temperature:0,pressure:1,u:2,v:3,humidity:4,cloud:5,rain:6,snow:7},stateFields:F,planet:{radius,rotationSeconds:86400,obliquity:23.44},palettes,palette:palettes.temperature,prepareSurface,createSimulation,createJob,validCheckpoint,upgradeCheckpoint,radiation,convection,oceanTransport,updateOcean,surfaceTypes,createVariant:config=>createAtmosphere(config),analyze,saturation,transport,areaMean,climate,sample,colorFor,color:(t,out)=>colorFor('temperature',t,out),renderColumns,renderRows,sampleWeather,sampleWeatherAux,rasterizeWeather};
});
