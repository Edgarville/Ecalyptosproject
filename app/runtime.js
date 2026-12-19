
  'use strict';
  (() => {
    const DATA=window.MapPageData.geography;
    const PAGE_COUNTRY=window.MapPageCountry||null;let countryPageBooting=true;
    const NS='http://www.w3.org/2000/svg';
    const engineSource=id=>window.MapEngineSources?.[id]||document.getElementById(id)?.textContent||'';
    const viewport=document.getElementById('viewport'),svg=document.getElementById('map'),world=document.getElementById('world');
    const territoryLayer=document.getElementById('territory-layer'),cityLayer=document.getElementById('cities-layer'),subdivisionLayer=document.getElementById('subdivisions-layer'),lakeLayer=document.getElementById('lakes-layer'),provinceLabelsLayer=document.getElementById('province-labels-layer');
    const country=DATA.features.find(f=>f.id==='edgarville');
    const cities=DATA.features.filter(f=>f.geometry.type==='Point'&&f.properties?.layer!=='foreign_cities');
    const neighborCities=DATA.features.filter(f=>f.properties?.layer==='foreign_cities'&&f.properties.country_id!=='exandria');
    const lakes=DATA.features.filter(f=>f.properties?.layer==='lakes');
    const neighbors=DATA.features.filter(f=>['foreign_countries','foreign_lakes'].includes(f.properties?.layer));
    const metropolitanAreas=DATA.features.filter(f=>f.properties?.layer==='metropolis'),metropolitanLabels=[];
    const districts=DATA.features.filter(f=>f.properties?.layer==='districts'),districtLookup=new Map(districts.map(f=>[f.id,f])),districtByCity=new Map(districts.flatMap(f=>(f.properties.city_ids||[]).map(id=>[id,f]))),districtLabels=[];
    const districtsLayer=document.getElementById('districts-layer'),districtLabelsLayer=document.getElementById('district-labels-layer');
    const cantons=DATA.features.filter(f=>f.properties?.layer==='cantons'),cantonLookup=new Map(cantons.map(f=>[f.id,f])),cantonByCity=new Map(cantons.flatMap(f=>(f.properties.city_ids||[]).map(id=>[id,f]))),cantonLabels=[];
    const cantonsLayer=document.getElementById('cantons-layer'),cantonLabelsLayer=document.getElementById('canton-labels-layer');
    let countryMode=true,districtMode=false,cantonMode=false,mapPresentation='political',activeCountry='edgarville';
    let electionType='legislative',municipalPreviousView=null;
    const municipalLandscape=window.EdgarvilleMunicipalLandscapeData&&window.EdgarvilleMunicipalLandscape?.create(window.EdgarvilleMunicipalLandscapeData);
    const municipalVoteEngine=window.EdgarvilleMunicipalVotes;
    let municipalVoteResult=null,municipalVoteUI=null,municipalVoteContext=null,municipalVoteBusy=false,municipalVoteReady=Promise.resolve(null),municipalVoteToken=0,municipalVoteResolve=null,municipalVoteTimer=null;
    let municipalVoteRows=new Map(),municipalVoteTerritories=new Map(),municipalVoteCantons=new Map(),municipalVoteGeneration=0;
    function isMunicipalMode(){return activeCountry==='edgarville'&&electionType==='municipal';}
    let width=0,height=0,scale=1,tx=0,ty=0,fitScale=1,initialized=false;
    let cityNamesVisible=true,weatherView=null;
    const cityNamesToggle=document.getElementById('toggle-city-names');
    cityNamesToggle.addEventListener('click',()=>{
      cityNamesVisible=!cityNamesVisible;
      document.body.setAttribute('data-city-names',cityNamesVisible?'visible':'hidden');
      cityNamesToggle.setAttribute('aria-pressed',String(cityNamesVisible));
      cityNamesToggle.textContent=cityNamesVisible?'Masquer les villes':'Afficher les villes';
      cityNamesToggle.setAttribute('aria-label',(cityNamesVisible?'Masquer':'Afficher')+' les villes et leurs noms');
      if(!cityNamesVisible){renderExandriaCities();updateLocalCapitalMarkers();}
      commitMapView();
    });
    let onMapViewUpdate=()=>{},onCardSelection=()=>{},onTerritorySelection=()=>{},resolveCityTarget=()=>null;
    let onElectionResultsChanged=()=>{},getMunicipalCantonVotes=()=>null,getMunicipalElectionGeneration=()=>0,prioritizeMunicipalView=()=>{};
    let provinceMarkers=[];
    let provinceLookup=new Map(),provinceByCity=new Map(),selectedProvinceId=null;
    const numberFormatter=new Intl.NumberFormat('fr-FR');
    function displayParticipation(country,participation,registered,totalVotes){
      const prefix=country==='edgarville'?'election':'exandria',rate=participation?.percent??(registered>0&&totalVotes>0?100*totalVotes/registered:null);
      if(!Number.isFinite(rate))return;
      const text=(participation?'Participation tirée : ':'Participation : ')+rate.toLocaleString('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:2})+' % · '+numberFormatter.format(registered)+' inscrits';
      for(const suffix of ['-participation-draw','-participation-live']){const node=document.getElementById(prefix+suffix);if(node)node.textContent=text;}
      const field=document.getElementById(country==='edgarville'?'total-votes':'exandria-total-votes');if(field&&Number.isSafeInteger(totalVotes)&&totalVotes>0)field.value=totalVotes;
    }
    const mapScale=document.getElementById('map-scale'),scaleBar=document.getElementById('scale-bar'),scaleLabel=document.getElementById('scale-label');
    const kmPerPixel=DATA.coordinate_reference.scale_reference?.kilometres_per_coordinate_unit/100;
    const isPopulation=value=>Number.isSafeInteger(value)&&value>=0;
    if(DATA.demographics){
      const population=DATA.demographics;document.getElementById('population-overview').hidden=false;
      document.getElementById('known-population').textContent=numberFormatter.format(population.known_total_including_overseas_abroad);
      document.getElementById('overseas-population').textContent=numberFormatter.format(population.overseas_abroad.population);
      const missing=DATA.features.filter(f=>population.missing_province_ids.includes(f.id)).map(f=>f.properties.name);
      document.getElementById('population-note').textContent=population.population_complete?'Outre-mer et étranger inclus.':`Total provisoire · ${missing.join(', ')} à renseigner.`;
    }
    const card=document.getElementById('province-card'),cardMap=document.getElementById('province-card-map');
    const cardName=document.getElementById('province-card-name');
    const sourceHeight=DATA.coordinate_reference.source_size[1];
    const planisphere=window.Planisphere;
    const canonicalX=x=>planisphere?planisphere.wrap(x):x;
    const project=coordinate=>window.WorldPlacement?.project(coordinate,sourceHeight)||[coordinate[0]*100,sourceHeight-coordinate[1]*100];
    const unproject=point=>{const p=[canonicalX(point[0]),point[1]];return window.WorldPlacement?.unproject(p,sourceHeight)||[p[0]/100,(sourceHeight-p[1])/100];};
    function el(name,attrs,parent){const node=document.createElementNS(NS,name);for(const [k,v] of Object.entries(attrs||{}))node.setAttribute(k,v);if(parent)parent.append(node);return node;}
    window.CartographicDesign?.background(svg,world,el);
    const repetition=planisphere?.mount(world,el),worldContent=repetition?.scene||world;
    const municipalRurality=window.MapPageData.municipalRurality;
    const fullPathCache=new WeakMap();
    const tracedOutlineRenderData=window.MapPageData.tracedOutlineRenderData;
    const tracedOutlinePaths=new WeakMap();
    for(const feature of neighbors){const d=tracedOutlineRenderData.paths.neighbors[feature.id]||tracedOutlineRenderData.paths.lakes[feature.id];if(d)tracedOutlinePaths.set(feature.geometry,d);}
    function polygonPath(geometry){
      if(tracedOutlinePaths.has(geometry))return tracedOutlinePaths.get(geometry);
      if(fullPathCache.has(geometry))return fullPathCache.get(geometry);
      const polys=geometry.type==='Polygon'?[geometry.coordinates]:geometry.type==='MultiPolygon'?geometry.coordinates:[];
      const value=polys.map(poly=>poly.map(ring=>ring.map((p,i)=>`${i?'L':'M'}${project(p).map(n=>+n.toFixed(3)).join(',')}`).join('')+'Z').join('')).join('');
      fullPathCache.set(geometry,value);return value;
    }
    const mapRenderData=window.MapPageData.mapRenderData;
    const mapSurface=document.getElementById('map-surface');
    const originalRenderGeometry=new Map(DATA.features.filter(f=>['Polygon','MultiPolygon'].includes(f.geometry.type)).map(f=>[f.id,f.geometry]));
    const boundsCache=new WeakMap(),renderLabels=new WeakMap();let mapRenderables=[],navigationPaths=[];
    const nativeMapFrame=typeof window.requestAnimationFrame==='function'?window.requestAnimationFrame.bind(window):null;
    const cancelMapFrame=typeof window.cancelAnimationFrame==='function'?window.cancelAnimationFrame.bind(window):()=>{};
    const mapStats={commits:0,gestureFrames:0,rebases:0,quickZoomRebases:0,seatNavigationFrames:0,deferredExandriaRefreshes:0,zoomFrames:0,zoomInputs:0,previewActive:false,bitmapFrames:0,previewBuilds:0,previewPixels:0,previewFailures:0,visibleCantons:0,visiblePaths:0,displayedPoints:0,detailLevel:0};
    let mapFrame=null,mapIdleTimer=null,mapInteractionActive=false,mapOverscan=240,mapBaseStyle='',renderedCamera={scale:1,tx:0,ty:0};
    let onMapNavigationStart=()=>{};
    let onMapNavigationEnd=()=>{};
    let onMapCameraUpdate=()=>{};
    let smoothMapZoom=null,mapZoomLastTime=null,coast=null,dragSample=null;
    const reducedMotion=window.matchMedia?.('(prefers-reduced-motion: reduce)');
    // Estimate velocity over recent input, in CSS pixels per millisecond.
    function sampleDrag(e){
      if(!nativeMapFrame||reducedMotion?.matches||!Number.isFinite(e.timeStamp))return;
      const prev=dragSample,dt=prev?e.timeStamp-prev.t:Infinity;
      if(dt<=0)return;
      const a=dt>90?0:Math.exp(-dt/32);
      dragSample={x:e.clientX,y:e.clientY,t:e.timeStamp,
        vx:a?prev.vx*a+(1-a)*(e.clientX-prev.x)/dt:0,
        vy:a?prev.vy*a+(1-a)*(e.clientY-prev.y)/dt:0};
    }
    function startCoast(e){
      const v=dragSample;dragSample=null;
      if(!v||e.type!=='pointerup'||!tapCandidate?.moved||e.timeStamp-v.t>65||reducedMotion?.matches||smoothMapZoom)return;
      const speed=Math.hypot(v.vx,v.vy);
      if(speed<.15)return;
      const k=Math.min(1,2.4/speed);
      coast={vx:v.vx*k,vy:v.vy*k,t:v.t};
      clearTimeout(mapIdleTimer);mapIdleTimer=null;
      scheduleMapNavigation();
    }
    function advanceCoast(now){
      const v=coast,dt=Math.min(64,Math.max(0,now-v.t)),decay=Math.exp(-dt/145);
      tx+=v.vx*145*(1-decay);ty+=v.vy*145*(1-decay);
      v.vx*=decay;v.vy*=decay;v.t=now;
      if(Math.hypot(v.vx,v.vy)<.034||reducedMotion?.matches)coast=null;
    }
    const mapPreview=document.getElementById('map-navigation-preview');
    // The full overscan buffer stays offscreen. Only copy the visible window.
    let mapBitmap=null,previewContext=null,previewScale=1,previewPeriod=0;
    function drawNavigationWindow(ratio,dx,dy){
      if(!mapPreviewReady||!previewContext)return false;
      const w=width+2*mapOverscan,h=height+2*mapOverscan;
      let x=(mapOverscan-dx)/ratio;
      const y=(mapOverscan-dy)/ratio,sw=width/ratio,sh=height/ratio;
      if(y<-.01||y+sh>h+.01)return false;
      if(!previewPeriod&&(x<-.01||x+sw>w+.01))return false;
      const ctx=previewContext,sx=mapBitmap.width/w,sy=mapBitmap.height/h;
      if(previewPeriod){
        const origin=(w-previewPeriod)*.5;
        x=origin+((x-origin)%previewPeriod+previewPeriod)%previewPeriod;
      }
      // Keep adjacent destination edges on the same physical pixel.
      let left=0,used=0;
      while(left<mapPreview.width){
        const length=previewPeriod?Math.min(sw-used,w-x):sw;
        const right=length>=sw-used-.00001?mapPreview.width:Math.round((used+length)*mapPreview.width/sw);
        if(right>left)ctx.drawImage(mapBitmap,x*sx,y*sy,length*sx,sh*sy,left,0,right-left,mapPreview.height);
        if(!previewPeriod||right===mapPreview.width)break;
        used+=length;left=right;x=w-previewPeriod;
      }
      mapStats.bitmapFrames++;
      return true;
    }
    let mapPreviewReady=false,mapPreviewGeneration=0,mapPreviewTimer=null,mapPreviewImage=null,mapPreviewUrl=null;
    function supportsMapPreview(){return mapPresentation!=='weather'&&typeof window.Image==='function'&&typeof window.XMLSerializer==='function'&&typeof mapPreview?.getContext==='function';}
    function hideMapPreview(){if(mapStats.previewActive){previewContext.clearRect(0,0,mapPreview.width,mapPreview.height);mapStats.previewActive=false;}}
    function invalidateMapPreview(){
      mapPreviewGeneration++;mapPreviewReady=false;hideMapPreview();clearTimeout(mapPreviewTimer);mapPreviewTimer=null;
      if(mapPreviewImage){mapPreviewImage.onload=null;mapPreviewImage.onerror=null;mapPreviewImage=null;}
      if(mapPreviewUrl){URL.revokeObjectURL(mapPreviewUrl);mapPreviewUrl=null;}
    }
    function showMapPreview(){if(mapPreviewReady&&!mapStats.previewActive){mapStats.previewActive=true;}}
    function scheduleMapPreview(){
      invalidateMapPreview();if(!supportsMapPreview()||!width||!height)return;
      const generation=mapPreviewGeneration;
      mapPreviewTimer=setTimeout(()=>{
        mapPreviewTimer=null;if(generation!==mapPreviewGeneration||mapInteractionActive)return;
        try{
          const w=width+mapOverscan*2,h=height+mapOverscan*2,clone=svg.cloneNode(false),exandria=activeCountry==='exandria';
          const exandriaLayers=new Set(['exandria-cities-layer','exandria-regions-layer','exandria-communes-layer']);
          for(const node of svg.children){
            if(node===world){const copy=world.cloneNode(false),content=worldContent.cloneNode(false);for(const layer of worldContent.children){const id=layer.getAttribute('id'),included=exandria?(id==='territory-layer'||id==='equator-layer'||id==='polar-ice-layer'||exandriaLayers.has(id)):!exandriaLayers.has(id);if(!included||layer.getAttribute('display')==='none'||layer.classList.contains('country-overview-hidden'))continue;
              // Skip offscreen paths before cloning the dense administrative layers.
              if(layer===cantonsLayer||layer===districtsLayer||layer===subdivisionLayer){
                const group=layer.cloneNode(false);
                for(const child of layer.children)if(child.getAttribute('display')!=='none')group.append(child.cloneNode(true));
                content.append(group);
              }else content.append(layer.cloneNode(true));}copy.append(content);if(repetition)for(const child of world.children)if(child!==worldContent)copy.append(child.cloneNode(true));clone.append(copy);}
            else if(node.getAttribute('display')!=='none')clone.append(node.cloneNode(true));
          }
          clone.setAttribute('width',w);clone.setAttribute('height',h);clone.setAttribute('class',document.body.getAttribute('class')||'');
      for(const name of ['data-active-country','data-map-presentation','data-map-level','data-city-names','data-exandria-level','data-exandria-results','data-exandria-seat-circles']){const value=document.body.getAttribute(name);if(value!==null)clone.setAttribute(name,value);}
          // Keep the shared land clip even when its original layer is hidden.
          if(exandria){clone.querySelector('#exandria-land-outline-clip')?.remove();const clip=svg.querySelector('#exandria-land-outline-clip');if(clip){const defs=document.createElementNS(NS,'defs');defs.append(clip.cloneNode(true));clone.append(defs);}}
          clone.querySelectorAll('[display="none"]').forEach(node=>node.remove());
          const css=document.createElementNS(NS,'style');
          css.textContent=(window.MapPageStyles||document.querySelector('style')?.textContent||'').replace(/(^|[{},])(\s*)body\b/g,'$1$2#map')+`\n#map{width:${w}px;height:${h}px;overflow:hidden}`;
          clone.append(css);
          const text=new window.XMLSerializer().serializeToString(clone),url=URL.createObjectURL(new Blob([text],{type:'image/svg+xml;charset=utf-8'}));
          mapPreviewUrl=url;const image=new window.Image();mapPreviewImage=image;
          image.onload=()=>{
            if(generation!==mapPreviewGeneration)return;mapPreviewImage=null;
            if(mapInteractionActive){URL.revokeObjectURL(url);mapPreviewUrl=null;return;}
            try{
              const ratio=Math.min(window.devicePixelRatio||1,1.5,Math.sqrt(6000000/(w*h)));
              mapBitmap??=document.createElement('canvas');
              mapBitmap.width=Math.max(1,Math.floor(w*ratio));mapBitmap.height=Math.max(1,Math.floor(h*ratio));
              const ctx=mapBitmap.getContext('2d',{alpha:false});if(!ctx)return;
              ctx.drawImage(image,0,0,mapBitmap.width,mapBitmap.height);
              const period=planisphere?.width*renderedCamera.scale;
              previewPeriod=period>0&&period<w-4&&['geography','index'].includes(mapPresentation)&&countryMode?period:0;
              previewScale=Math.min(ratio,Math.sqrt(1250000/(width*height)));
              mapPreview.width=Math.max(1,Math.round(width*previewScale));mapPreview.height=Math.max(1,Math.round(height*previewScale));
              mapPreview.setAttribute('style',`display:block;transform:translateZ(0);will-change:transform;inset:auto;left:${mapOverscan}px;top:${mapOverscan}px;width:${width}px;height:${height}px`);
              previewContext=mapPreview.getContext('2d',{alpha:true});if(!previewContext)return;
              previewContext.imageSmoothingQuality='low';
              previewContext.clearRect(0,0,mapPreview.width,mapPreview.height);
              mapPreviewReady=true;mapStats.previewBuilds++;mapStats.previewPixels=mapBitmap.width*mapBitmap.height;
            }catch(_){mapStats.previewFailures++;}
            finally{URL.revokeObjectURL(url);if(mapPreviewUrl===url)mapPreviewUrl=null;}
          };
          image.onerror=()=>{URL.revokeObjectURL(url);if(mapPreviewUrl===url)mapPreviewUrl=null;if(generation===mapPreviewGeneration){mapPreviewImage=null;mapStats.previewFailures++;}};
          image.src=url;
        }catch(_){mapStats.previewFailures++;}
      },150);
    }

    function setMapAttribute(node,key,value){const text=String(value);if(node.getAttribute(key)!==text)node.setAttribute(key,text);}
    function featureBounds(geometry){
      if(boundsCache.has(geometry))return boundsCache.get(geometry);
      const polys=geometry.type==='Polygon'?[geometry.coordinates]:geometry.coordinates;let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
      for(const poly of polys)for(const ring of poly)for(const xy of ring){const [x,y]=project(xy);x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);}
      const result=[x0,y0,x1,y1];boundsCache.set(geometry,result);return result;
    }
    function displayPolygonPath(feature){if(tracedOutlinePaths.has(feature.geometry))return tracedOutlinePaths.get(feature.geometry);const cached=originalRenderGeometry.get(feature.id)===feature.geometry&&mapRenderData.features[feature.id];return cached?cached.paths[0]:polygonPath(feature.geometry);}
    function registerMapShape(feature,node){
      const cached=!tracedOutlinePaths.has(feature.geometry)&&originalRenderGeometry.get(feature.id)===feature.geometry&&mapRenderData.features[feature.id];
      mapRenderables.push({feature,node,cached,bounds:cached?cached.bounds:featureBounds(feature.geometry),level:cached?0:-1});return node;
    }
    function configureMapSurface(){
      mapOverscan=Math.max(220,Math.min(480,Math.round(Math.min(width,height)*.6)));
      mapBaseStyle=`left:${-mapOverscan}px;top:${-mapOverscan}px;width:${width+mapOverscan*2}px;height:${height+mapOverscan*2}px;`;
      setMapAttribute(mapSurface,'style',mapBaseStyle+'transform:translate3d(0,0,0) scale(1)');
      setMapAttribute(svg,'viewBox',`${-mapOverscan} ${-mapOverscan} ${width+mapOverscan*2} ${height+mapOverscan*2}`);
    }
    const nearestX=x=>planisphere?planisphere.nearest(x,(width/2-tx)/scale):x;
    const screenX=x=>nearestX(x)*scale+tx;
    const horizontalVisible=(a,b,left,right)=>planisphere?planisphere.intersects(a,b,left,right):a<=right&&b>=left;
    const viewIntervals=(a,b)=>planisphere?planisphere.intervals(a,b):[[a,b]];
    function canonicalViewBounds(pad=0){const x0=(-pad-tx)/scale,x1=(width+pad-tx)/scale,ranges=viewIntervals(x0,x1);return [Math.min(...ranges.map(r=>r[0])),(-pad-ty)/scale,Math.max(...ranges.map(r=>r[1])),(height+pad-ty)/scale];}
    function pointInMapFrame(x,y,padding=60){const px=screenX(x),py=y*scale+ty;return px>=-mapOverscan-padding&&px<=width+mapOverscan+padding&&py>=-mapOverscan-padding&&py<=height+mapOverscan+padding;}
    function updateMapLabel(label,enabled,fontSize){
      let info=renderLabels.get(label);if(!info){info={x:Number(label.getAttribute('x')),y:Number(label.getAttribute('y')),minimum:Number(label.dataset.minimumScale||0)};renderLabels.set(label,info);}
      const visible=enabled&&scale>=info.minimum&&pointInMapFrame(info.x,info.y,100);
      setMapAttribute(label,'display',visible?'inline':'none');
      if(visible){setMapAttribute(label,'font-size',fontSize/scale);setMapAttribute(label,'stroke-width',(fontSize===9?2.8:fontSize===10?3:3.5)/scale);}
    }
    function minimumWorldScale(){return planisphere?.minimumScale(height)||fitScale*.65;}
    function constrainMapCamera(){if(planisphere){const next=planisphere.constrainCamera({scale,tx,ty,width,height});scale=next.scale;tx=next.tx;ty=next.ty;}}
    function mapLevel(){return countryMode?'countries':activeCountry==='exandria'?(exandriaDistrictView?'districts':'regions'):cantonMode?'cantons':districtMode?'districts':'provinces';}
    function syncMapLevel(){
      const level=mapLevel();document.body.setAttribute('data-map-level',level);setMapAttribute(svg,'data-map-level',level);
      for(const [id,selected]of [['mode-countries',countryMode],['mode-provinces',!countryMode&&!districtMode],['mode-districts',!countryMode&&districtMode&&!cantonMode],['mode-cantons',!countryMode&&cantonMode],['exandria-level-countries',countryMode],['exandria-level-regions',!countryMode&&level==='regions'],['exandria-level-districts',!countryMode&&level==='districts']])document.getElementById(id)?.setAttribute('aria-pressed',String(selected));
      for(const id of ['subdivisions-layer','districts-layer','cantons-layer','province-labels-layer','district-labels-layer','canton-labels-layer','metropolis-layer','metropolis-labels-layer','communal-party-layer','communal-rurality-layer','communes-global-layer','rurality-outlines-layer','exandria-regions-layer','exandria-communes-layer','province-seats-overlay','exandria-seat-overlay','margin-legend'])document.getElementById(id)?.classList.toggle('country-overview-hidden',countryMode);
    }
    function commitMapView(){
      constrainMapCamera();syncMapLevel();weatherView?.view({scale,tx,ty,width,height});atlasDesign?.beginLabels();
      mapStats.commits++;
      invalidateMapPreview();
      setMapAttribute(mapSurface,'style',mapBaseStyle+'transform:translate3d(0,0,0) scale(1)');
      setMapAttribute(world,'transform',`translate(${tx} ${ty}) scale(${scale})`);
      repetition?.sync((-mapOverscan-tx)/scale,(width+mapOverscan-tx)/scale);
      renderedCamera={scale,tx,ty};
      let level=mapRenderData.levels.findIndex(l=>l.maximum_error*scale<=.7);
      mapStats.detailLevel=level;mapStats.visibleCantons=0;mapStats.visiblePaths=0;mapStats.displayedPoints=0;
      const x0=(-mapOverscan-tx)/scale,y0=(-mapOverscan-ty)/scale,x1=(width+mapOverscan-tx)/scale,y1=(height+mapOverscan-ty)/scale;
      mapRenderables=mapRenderables.filter(r=>r.node.parentElement);
      navigationPaths=[];
      for(const record of mapRenderables){
        const {node,feature,bounds,cached}=record,layer=feature.properties.layer;
        const active=(activeCountry==='edgarville'||feature===country||layer==='foreign_countries'||layer==='polar_ice'||(layer==='foreign_lakes'&&feature.properties.country_id===activeCountry))&&(!countryMode||!['provinces','districts','cantons','metropolis'].includes(layer))&&(layer!=='cantons'||cantonMode)&&(layer!=='districts'||districtMode);
        if(active)navigationPaths.push(record);
        const visible=active&&horizontalVisible(bounds[0],bounds[2],x0,x1)&&bounds[1]<=y1&&bounds[3]>=y0;
        setMapAttribute(node,'display',visible?'inline':'none');
        if(!visible)continue;
        if(record.level!==level){setMapAttribute(node,'d',cached&&level>=0?cached.paths[level]:polygonPath(feature.geometry));record.level=level;}
        mapStats.visiblePaths++;if(layer==='cantons')mapStats.visibleCantons++;
        mapStats.displayedPoints+=cached?(level>=0?cached.points[level]:cached.full_points):0;
      }
      renderEquator();
      atlasDesign?.render({scale,tx,ty,width,height,presentation:mapPresentation,activeCountry});
      renderIceLabels();
      renderNeighborCities();
      if(activeCountry!=='edgarville'){mapScale.hidden=true;renderExandriaRegions();renderExandriaCities();renderExandriaCommuneMesh();renderAtlasPlaces();scheduleMapPreview();return;}
      mapScale.hidden=!Number.isFinite(kmPerPixel);
      if(!mapScale.hidden){const maximumKm=110/scale*kmPerPixel,base=10**Math.floor(Math.log10(maximumKm)),distance=[1,2,5].map(n=>n*base).filter(n=>n<=maximumKm).pop();setMapAttribute(scaleBar,'style',`width:${distance/kmPerPixel*scale}px`);const text=`${numberFormatter.format(distance)} km`;if(scaleLabel.textContent!==text)scaleLabel.textContent=text;setMapAttribute(mapScale,'aria-label',`Échelle : ${numberFormatter.format(distance)} kilomètres`);}
      setMapAttribute(cityLayer,'display',cityNamesVisible?'inline':'none');
      setMapAttribute(cityLayer,'aria-hidden',String(!cityNamesVisible));
      const cityLabelBoxes=neighborLabelBoxes.slice();
      if(cityNamesVisible)for(const marker of [...markers].sort((a,b)=>Number(b.city.id==='edgarville')-Number(a.city.id==='edgarville')||Number(!b.city.properties.name.startsWith('Ville '))-Number(!a.city.properties.name.startsWith('Ville ')))){
        const {group,label,dot,city}=marker,[x,y]=project(city.geometry.coordinates),visible=pointInMapFrame(x,y)&&scale/fitScale>=(city.properties.minimum_marker_scale||0);
        const [dx,dy]=city.properties.label_offset||[10,-10],name=city.properties.short_name||city.properties.name,labelWidth=name.length*5.7,anchor=city.properties.label_anchor||'start';
        const left=screenX(x)+dx*.62-(anchor==='end'?labelWidth:anchor==='middle'?labelWidth/2:0),top=y*scale+ty+dy*.62-11,box={left,right:left+labelWidth,top,bottom:top+14};
        const collision=cityLabelBoxes.some(b=>box.left<b.right+4&&box.right>b.left-4&&box.top<b.bottom+2&&box.bottom>b.top-2),shown=visible&&scale/fitScale>=(city.properties.minimum_label_scale||0)&&!collision;
        setMapAttribute(group,'display',visible?'inline':'none');setMapAttribute(label,'display',shown?'inline':'none');if(shown)cityLabelBoxes.push(box);
        if(!visible||marker.renderScale===scale)continue;marker.renderScale=scale;
        setMapAttribute(label,'font-size',11/scale);setMapAttribute(label,'stroke-width',1.8/scale);setMapAttribute(label,'x',dx*.62/scale);setMapAttribute(label,'y',dy*.62/scale);setMapAttribute(dot,'r',2/scale);
      }
      for(const label of provinceMarkers)updateMapLabel(label,!countryMode&&(!districtMode||(!cantonMode&&label.dataset.provinceId==='province-16')),13.5);
      for(const label of metropolitanLabels)updateMapLabel(label,!countryMode,11.5);
      for(const label of districtLabels)updateMapLabel(label,districtMode&&!cantonMode,10);
      onMapViewUpdate();
      renderAtlasPlaces();
      scheduleMapPreview();
    }
    function rebaseMapZoom(){
      constrainMapCamera();
      invalidateMapPreview();mapStats.quickZoomRebases++;
      setMapAttribute(mapSurface,'style',mapBaseStyle+'transform:translate3d(0,0,0) scale(1)');
      setMapAttribute(world,'transform',`translate(${tx} ${ty}) scale(${scale})`);renderedCamera={scale,tx,ty};
      repetition?.sync((-mapOverscan-tx)/scale,(width+mapOverscan-tx)/scale);
      const x0=(-mapOverscan-tx)/scale,y0=(-mapOverscan-ty)/scale,x1=(width+mapOverscan-tx)/scale,y1=(height+mapOverscan-ty)/scale;
      const level=mapRenderData.levels.findIndex(l=>l.maximum_error*scale<=.7);
      // Only layers enabled at the last full layout can enter the viewport.
      for(const record of navigationPaths){
        const b=record.bounds;
        const visible=horizontalVisible(b[0],b[2],x0,x1)&&b[1]<=y1&&b[3]>=y0;
        const wasVisible=record.node.getAttribute('display')!=='none';setMapAttribute(record.node,'display',visible?'inline':'none');
        if(visible&&!wasVisible&&record.level!==level){setMapAttribute(record.node,'d',record.cached&&level>=0?record.cached.paths[level]:polygonPath(record.feature.geometry));record.level=level;}
      }
    }
    function markMapZooming(){if(!mapPreviewReady)viewport.classList.add('is-zooming');}
    function queueSmoothMapZoom(factor,x=width/2,y=height/2){
      coast=null;
      if(!nativeMapFrame){zoom(factor,x,y);return;}
      if(reducedMotion?.matches){smoothMapZoom=null;mapZoomLastTime=null;zoom(factor,x,y,true);settleMapNavigation();return;}
      const targetScale=smoothMapZoom?.scale||scale,next=Math.min(Math.max(fitScale*512,80),Math.max(minimumWorldScale(),targetScale*factor));
      if(Math.abs(Math.log(next/scale))<1e-12){smoothMapZoom=null;mapZoomLastTime=null;if(mapInteractionActive)settleMapNavigation();return;}
      smoothMapZoom={scale:next,x,y,worldX:(x-tx)/scale,worldY:(y-ty)/scale};mapStats.zoomInputs++;
      markMapZooming();scheduleMapNavigation();settleMapNavigation();
    }
    function advanceMapZoom(timestamp){
      if(!smoothMapZoom)return;
      const time=Number.isFinite(timestamp)?timestamp:Date.now(),dt=mapZoomLastTime===null?16.667:Math.max(1,Math.min(40,time-mapZoomLastTime));mapZoomLastTime=time;
      const target=smoothMapZoom,remaining=Math.log(target.scale/scale),alpha=1-Math.exp(-dt/38);
      if(Math.abs(remaining)*Math.max(width,height)<.08){scale=target.scale;tx=target.x-target.worldX*scale;ty=target.y-target.worldY*scale;smoothMapZoom=null;mapZoomLastTime=null;}
      else{scale*=Math.exp(remaining*alpha);tx=target.x-target.worldX*scale;ty=target.y-target.worldY*scale;}
      mapStats.zoomFrames++;
    }
    function paintMapNavigation(timestamp){
      mapFrame=null;if(!mapInteractionActive)return;mapStats.gestureFrames++;
      if(coast){advanceCoast(timestamp);if(!coast){finishMapNavigation();return;}}
      advanceMapZoom(timestamp);
      constrainMapCamera();
      const ratio=scale/renderedCamera.scale,dx=tx-renderedCamera.tx*ratio+mapOverscan*(1-ratio),dy=ty-renderedCamera.ty*ratio+mapOverscan*(1-ratio);
      const left=-mapOverscan+dx,top=-mapOverscan+dy;
      if(drawNavigationWindow(ratio,dx,dy))showMapPreview();
      else if(mapStats.previewActive||left>-24||top>-24||left+(width+mapOverscan*2)*ratio<width+24||top+(height+mapOverscan*2)*ratio<height+24){mapStats.rebases++;rebaseMapZoom();}
      else{
        const transform=`translate3d(${dx}px,${dy}px,0) scale(${ratio})`;
        if(mapSurface.style)mapSurface.style.transform=transform;
        else setMapAttribute(mapSurface,'style',mapBaseStyle+'transform:'+transform);
      }
      if(mapPresentation==='political'&&!countryMode){if(activeCountry==='edgarville')onMapCameraUpdate();else positionExandriaSeatMarkers();}
      if((coast||smoothMapZoom)&&nativeMapFrame&&mapFrame===null)mapFrame=nativeMapFrame(paintMapNavigation);
    }
    function scheduleMapNavigation(){
      if(!mapInteractionActive){mapInteractionActive=true;if(!mapPreviewReady)viewport.classList.add('is-interacting');onMapNavigationStart();}
      if(!nativeMapFrame){paintMapNavigation();return;}
      if(mapFrame===null)mapFrame=nativeMapFrame(paintMapNavigation);
    }
    function finishMapNavigation(){
      coast=null;dragSample=null;
      constrainMapCamera();atlasDesign?.hoverWorld(null);
      if(planisphere&&width)tx+=Math.floor((width/2-tx)/scale/planisphere.width)*planisphere.width*scale;
      if(mapFrame!==null){cancelMapFrame(mapFrame);mapFrame=null;}
      clearTimeout(mapIdleTimer);mapIdleTimer=null;smoothMapZoom=null;mapZoomLastTime=null;mapInteractionActive=false;if(viewport.classList.contains('is-interacting'))viewport.classList.remove('is-interacting');if(viewport.classList.contains('is-zooming'))viewport.classList.remove('is-zooming');hideMapPreview();onMapNavigationEnd();commitMapView();
    }
    function finishQuietMapZoom(){if(pointers.size||coast)return;if(smoothMapZoom){mapIdleTimer=setTimeout(finishQuietMapZoom,40);return;}finishMapNavigation();}
    function settleMapNavigation(){clearTimeout(mapIdleTimer);mapIdleTimer=setTimeout(finishQuietMapZoom,360);}

    function renderDistrictLinks(ids=[]){
      const container=document.getElementById('territorial-district-links');container.replaceChildren();container.hidden=!ids.length;
      for(const id of ids){const district=districtLookup.get(id);if(!district)continue;const button=document.createElement('button');button.type='button';button.className='enclave-link';button.textContent='Ouvrir '+district.properties.name;button.addEventListener('click',()=>{setDistrictMode(true);showProvince(district);focusRegion(district);});container.append(button);}
    }
    function showProvince(feature,{focus=false}={}){
      if(activeCountry!=='edgarville')return;
      if(!feature)return;
      if(feature.geometry.type==='Point'){showCityProfile(feature,{focus});return;}
      resetCityProfile();
      selectedProvinceId=feature.id;
      for(const path of [...subdivisionLayer.children,...districtsLayer.children,...cantonsLayer.children]){const active=path.dataset.featureId===selectedProvinceId;path.classList.toggle('is-selected',active);path.setAttribute('aria-expanded',String(active));}
      const isDistrict=feature.properties.layer==='districts',isCanton=feature.properties.layer==='cantons',isLocal=isDistrict||isCanton;
      document.getElementById('province-card-number').textContent=isCanton?`Canton ${feature.properties.number}`:`${isDistrict?'Circonscription':'Province'} ${isDistrict?(feature.properties.province_number??feature.properties.number):feature.properties.number}`;
      cardName.textContent=feature.properties.name;
      const population=isLocal?feature.properties.population_estimated:feature.properties.population,known=isPopulation(population);
      const populationElement=document.getElementById('province-card-population');populationElement.textContent=known?numberFormatter.format(population):'À renseigner';populationElement.classList.toggle('is-unknown',!known);
      document.getElementById('province-population-unit').hidden=!known;
      document.getElementById('province-population-unit').textContent=isLocal?'habitants · estimation locale':'habitants';
      const countElement=document.getElementById('card-district-count');
      const region=DATA.electoral_metadata?.regions.find(r=>r.id===feature.id);
      countElement.hidden=isCanton||(!region&&!isDistrict);
      countElement.textContent=isDistrict?(feature.properties.electoral_region_id==='metropole-edgarville'?`Métropole : circonscription conservée sans découpage cantonal.`:`${numberFormatter.format(feature.properties.commune_count)} communes entières ou partielles · ${feature.properties.canton_ids.length} cantons concernés`):region?`${region.district_count} circonscription${region.district_count>1?'s':''}${feature.id==='province-08'?' hors métropole · 7 dans la métropole':''}`:'';
      const metropolitan=feature.properties.metropolitan_area,metropolisElement=document.getElementById('province-metropolis');metropolisElement.hidden=!metropolitan;
      metropolisElement.textContent=metropolitan?`${metropolitan.name} : ${numberFormatter.format(metropolitan.population)} habitants${metropolitan.includes_vatican?' (Vatican compris)':''}` : '';
      const members=cities.filter(c=>(feature.properties.city_ids||[]).includes(c.id));
      document.getElementById('province-card-city-count').textContent=`${members.length} ${members.length===1?'ville':'villes'}`;
      document.getElementById('province-card-cities').textContent=members.map(c=>c.properties.name).join(' · ')||'Aucune ville indiquée sur la carte source.';
      const polygons=feature.geometry.type==='Polygon'?[feature.geometry.coordinates]:feature.geometry.coordinates;
      const points=polygons.flat(2).map(project);
      const x0=Math.min(...points.map(p=>p[0])),x1=Math.max(...points.map(p=>p[0])),y0=Math.min(...points.map(p=>p[1])),y1=Math.max(...points.map(p=>p[1]));
      const pad=Math.max(Math.max(x1-x0,y1-y0)*.11,.08);
      cardMap.setAttribute('viewBox',`${x0-pad} ${y0-pad} ${x1-x0+pad*2} ${y1-y0+pad*2}`);
      cardMap.setAttribute('aria-label',`Carte de ${feature.properties.name}`);
      cardMap.replaceChildren();
      el('title',{},cardMap).textContent=feature.properties.name;
      el('path',{d:polygonPath(country.geometry),fill:'#e0e7df',stroke:'#c4d0c4','stroke-width':.65,'vector-effect':'non-scaling-stroke'},cardMap);
      el('path',{d:polygonPath(feature.geometry),fill:'#d3e5d8',stroke:'#47705a','stroke-width':1.2,'vector-effect':'non-scaling-stroke','fill-rule':'evenodd'},cardMap);
      for(const lake of lakes)el('path',{d:polygonPath(lake.geometry),fill:lake.properties.fill,stroke:'none'},cardMap);
      if(metropolitan){const area=metropolitanAreas.find(a=>a.id===metropolitan.id);if(area)el('path',{d:polygonPath(area.geometry),fill:'none',stroke:area.properties.border_color,'stroke-width':1.15,'stroke-linejoin':'miter','vector-effect':'non-scaling-stroke'},cardMap);}
      const dotRadius=Math.max(x1-x0,y1-y0)/100;
      for(const city of members){const [x,y]=project(city.geometry.coordinates);el('circle',{cx:x,cy:y,r:dotRadius,fill:'#315b48'},cardMap);}
      card.hidden=false;
      document.getElementById('show-metropolis').hidden=!metropolitan?.id;
      const vaticanButton=document.getElementById('show-vatican');vaticanButton.hidden=!feature.properties.tiny_enclave&&!feature.properties.enclave_ids?.length;
      vaticanButton.textContent=feature.properties.tiny_enclave?'Localiser le Vatican sur la carte':'Voir la Principauté du Vatican';
      document.getElementById('show-districts').hidden=isLocal||!region;
      document.getElementById('show-parent-province').hidden=!isLocal;
      document.getElementById('show-parent-district').hidden=true;renderDistrictLinks(isCanton?(feature.properties.district_ids||[feature.properties.district_id].filter(Boolean)):[]);
      document.getElementById('show-cantons').hidden=!isDistrict||feature.properties.electoral_region_id==='metropole-edgarville';
      if(focus)cardName.focus({preventScroll:true});
      onCardSelection(feature);
      onTerritorySelection(feature);
      scheduleMapPreview();
    }
    function closeProvince({restoreFocus=false}={}){
      renderDistrictLinks();onTerritorySelection(null);
      const former=selectedProvinceId;selectedProvinceId=null;card.hidden=true;scheduleMapPreview();
      resetCityProfile();
      for(const path of [...subdivisionLayer.children,...districtsLayer.children,...cantonsLayer.children]){path.classList.remove('is-selected');path.setAttribute('aria-expanded','false');if(restoreFocus&&path.dataset.featureId===former)path.focus({preventScroll:true});}
      if(restoreFocus)focusCityMarker(former);
    }
    function targetProvince(target){if(activeCountry!=='edgarville')return null;const city=resolveCityTarget(target);if(city)return city;if(countryMode)return null;const shape=target.closest?.('[data-feature-id]');if(!shape)return null;const id=shape.dataset.featureId;return (cantonMode&&(cantonLookup.get(id)||cantonByCity.get(id)))||(districtMode&&(districtLookup.get(id)||districtByCity.get(id)))||provinceLookup.get(id)||provinceByCity.get(id)||null;}
    function wrappedTarget(event){
      const target=event.target;
      if(!repetition||target.getAttribute?.('data-world-repeat')===null&&!target.closest?.('[data-world-repeat]'))return target;
      const rect=viewport.getBoundingClientRect(),x=canonicalX((event.clientX-rect.left-tx)/scale),y=(event.clientY-rect.top-ty)/scale;
      const hit=repetition.resolveTarget(target,x,y);if(hit)return hit;
      if(countryMode)return svg;
      // Geometry fallback also supports environments without SVG hit-test APIs.
      const coordinate=unproject([x,y]);
      const collection=activeCountry==='edgarville'?(cantonMode?cantons:districtMode?districts:[...provinceLookup.values()]):(exandriaDistrictView?exandriaDistrictData.features:exandriaRegionData.features);
      for(const feature of collection){
        const b=featureBounds(feature.geometry);
        if(x>=b[0]&&x<=b[2]&&y>=b[1]&&y<=b[3]&&municipalityContains(feature,coordinate)){
          if(activeCountry==='edgarville')return mapRenderables.find(r=>r.feature===feature)?.node||svg;
          return exandriaDistrictView?exandriaDistrictShapes.get(feature.id):exandriaRegionShapes.get(feature.id);
        }
      }
      return svg;
    }
    document.getElementById('close-province-card').addEventListener('click',()=>closeProvince({restoreFocus:true}));
    document.getElementById('show-vatican').addEventListener('click',()=>{const current=provinceLookup.get(selectedProvinceId);const id=current?.properties.tiny_enclave?current.id:current?.properties.enclave_ids?.[0];const feature=provinceLookup.get(id);if(feature){showProvince(feature);focusEnclave(feature);}});
    document.getElementById('show-metropolis').addEventListener('click',()=>{const current=provinceLookup.get(selectedProvinceId);const area=metropolitanAreas.find(a=>a.id===current?.properties.metropolitan_area?.id);if(area)focusMetropolis(area);});
    document.getElementById('show-parent-province').addEventListener('click',()=>{const current=districtLookup.get(selectedProvinceId)||cantonLookup.get(selectedProvinceId);if(current)showProvince(provinceLookup.get(current.properties.province_id));});
    document.getElementById('show-districts').addEventListener('click',()=>{const current=provinceLookup.get(selectedProvinceId);if(current){setDistrictMode(true);focusRegion(current);}});
    document.getElementById('mode-provinces').addEventListener('click',()=>setDistrictMode(false));
    document.getElementById('mode-countries').addEventListener('click',()=>setCountryMode());
    document.getElementById('mode-districts').addEventListener('click',()=>setDistrictMode(true));
    document.getElementById('mode-cantons').addEventListener('click',()=>setCantonMode());
    document.getElementById('show-cantons').addEventListener('click',()=>{const current=districtLookup.get(selectedProvinceId);if(current&&current.properties.electoral_region_id!=='metropole-edgarville'){setCantonMode();focusRegion(current);}});
    document.getElementById('show-parent-district').addEventListener('click',()=>{const current=cantonLookup.get(selectedProvinceId),parent=current&&districtLookup.get(current.properties.district_id);if(parent){setDistrictMode(true);showProvince(parent);focusRegion(parent);}});
    document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!card.hidden&&document.getElementById('communes-dialog').hidden){e.preventDefault();closeProvince({restoreFocus:card.contains(document.activeElement)});}});
    const neighborLayer=el('g',{id:'neighbor-layer','pointer-events':'none','aria-label':'Pays voisins du continent principal'},territoryLayer);
    for(const feature of neighbors){
      const p=feature.properties,isLake=p.layer==='foreign_lakes';
      const path=el('path',{d:polygonPath(feature.geometry),'data-feature-id':feature.id,
        fill:p.fill,stroke:p.stroke,'stroke-width':isLake ? 0.8 : 1.35,
        'stroke-linejoin':'round','vector-effect':'non-scaling-stroke'},neighborLayer);
      if(p.name)el('title',{},path).textContent=p.name;
      registerMapShape(feature,path);
    }
    const neighborCityLayer=el('g',{id:'neighbor-cities-layer','aria-label':'Villes des pays voisins',display:'none','aria-hidden':'true'},neighborLayer);
    let neighborLabelBoxes=[];
    const neighborCityMarkers=neighborCities.map(city=>{
      const [x,y]=project(city.geometry.coordinates),p=city.properties;
      const group=el('g',{'data-foreign-city-id':city.id,'data-country-id':p.country_id},neighborCityLayer);
      if(p.capital){group.setAttribute('data-capital','true');el('circle',{r:4.7,class:'atlas-capital-ring'},group);}
      el('title',{},group).textContent=p.name;
      el('circle',{r:p.capital?3:2.25,fill:'#475c50'},group);
      const [dx,dy]=p.label_offset||[10,-10];
      const label=el('text',{class:'neighbor-city-label',x:dx*.72,y:dy*.72,'text-anchor':p.label_anchor||'start','font-weight':p.capital?650:500},group);
      label.textContent=p.name;
      return {city,group,label,x,y};
    }).sort((a,b)=>Number(Boolean(b.city.properties.capital))-Number(Boolean(a.city.properties.capital))||a.city.id.localeCompare(b.city.id));
    function renderNeighborCities(){
      neighborLabelBoxes=[];
      setMapAttribute(neighborCityLayer,'display',cityNamesVisible?'inline':'none');
      setMapAttribute(neighborCityLayer,'aria-hidden',String(!cityNamesVisible));
      if(!cityNamesVisible)return;
      const occupied=(atlasDesign?.labelBoxes||[]).map(b=>({...b}));
      for(const marker of neighborCityMarkers){
        const {city,group,label,x,y}=marker,visible=pointInMapFrame(x,y,100);
        setMapAttribute(group,'display',visible?'inline':'none');
        if(!visible)continue;
        setMapAttribute(group,'transform',`translate(${x} ${y}) scale(${1/scale})`);
        const p=city.properties,[dx,dy]=p.label_offset||[10,-10],sx=screenX(x)+dx*.72,sy=y*scale+ty+dy*.72;
        const labelWidth=p.name.length*6.2,anchor=p.label_anchor||'start';
        const left=sx-(anchor==='middle'?labelWidth/2:anchor==='end'?labelWidth:0);
        const box={left:left-3,right:left+labelWidth+3,top:sy-12,bottom:sy+3};
        const collision=occupied.some(b=>box.left<b.right&&box.right>b.left&&box.top<b.bottom&&box.bottom>b.top);
        setMapAttribute(label,'display',collision?'none':'inline');
        if(!collision)occupied.push(box);
      }
      neighborLabelBoxes=occupied;
    }
    const territoryPath=registerMapShape(country,el('path',{d:displayPolygonPath(country),class:'territory','fill-rule':'evenodd','data-feature-id':country.id},territoryLayer));
    for(const lake of lakes){
      registerMapShape(lake,el('path',{d:displayPolygonPath(lake),class:'lake',fill:lake.properties.fill||'#87CEEB',stroke:lake.properties.stroke||'#5DAFCB','stroke-width':.8,'vector-effect':'non-scaling-stroke','fill-rule':'evenodd','data-feature-id':lake.id},lakeLayer));
    }
    for(const area of metropolitanAreas){
      const layer=document.getElementById('metropolis-layer');
      registerMapShape(area,el('path',{d:displayPolygonPath(area),class:'metropolitan-boundary',fill:'none',stroke:area.properties.border_color||'#a57639','stroke-width':1.45,'stroke-linejoin':'miter','stroke-linecap':'butt','vector-effect':'non-scaling-stroke','data-metropolis-id':area.id},layer));
      const [x,y]=project(area.properties.label_position);
      const label=el('text',{class:'metropolis-label',x,y,'data-minimum-scale':area.properties.minimum_label_scale||0},document.getElementById('metropolis-labels-layer'));label.textContent=area.properties.name;metropolitanLabels.push(label);
    }
    for(const feature of districts){
      const path=registerMapShape(feature,el('path',{d:displayPolygonPath(feature),class:'district','fill-rule':'evenodd','data-feature-id':feature.id,tabindex:0,role:'button','aria-label':feature.properties.name,'aria-controls':'province-card','aria-expanded':'false'},districtsLayer));
      el('title',{},path).textContent=feature.properties.name;
      path.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();showProvince(feature,{focus:true});}});
      path.addEventListener('click',e=>{if(e.detail===0)showProvince(feature);});
      const [x,y]=project(feature.properties.label_position),label=el('text',{class:'district-label',x,y,'data-is-metropolitan':feature.properties.electoral_region_id==='metropole-edgarville'?'true':'false','data-minimum-scale':feature.properties.minimum_label_scale||.62},districtLabelsLayer);label.textContent=feature.properties.province_number??feature.properties.local_number??feature.properties.number;districtLabels.push(label);
    }
    for(const feature of cantons){
      const path=registerMapShape(feature,el('path',{d:displayPolygonPath(feature),class:'canton','fill-rule':'evenodd','data-feature-id':feature.id,tabindex:0,role:'button','aria-label':`${feature.properties.name}, canton administratif`,'aria-controls':'province-card','aria-expanded':'false'},cantonsLayer));
      el('title',{},path).textContent=`${feature.properties.name} · ${feature.properties.district_name}`;
      path.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();showProvince(feature,{focus:true});}});
      path.addEventListener('click',e=>{if(e.detail===0)showProvince(feature);});
    }
    const markers=cities.map(city=>{
      const [x,y]=project(city.geometry.coordinates);
      const group=el('g',{'data-feature-id':city.id,transform:`translate(${x} ${y})`},cityLayer);
      el('title',{},group).textContent=city.properties.name;
      el('circle',{class:'city-dot',cx:0,cy:0,r:3},group);
      const label=el('text',{class:'city-label'+(city.id==='edgarville'?' capital':''),'text-anchor':city.properties.label_anchor||'start'},group);
      label.textContent=city.properties.short_name||city.properties.name;
      return {group,label,dot:group.querySelector('circle'),city};
    });
    document.getElementById('city-count').textContent=`${cities.length} villes · Contours vectoriels`;
    const iceCaps=DATA.features.filter(f=>f.properties.layer==='polar_ice');
    const iceLayer=el('g',{id:'polar-ice-layer','pointer-events':'none','aria-label':'Continents glaciaires'},worldContent);
    const iceLabels=[];
    if(planisphere)for(const [region,y]of [['north',planisphere.navigationNorth],['south',planisphere.southPole]])el('rect',{x:planisphere.origin,y,width:planisphere.width,height:planisphere.polarMargin,class:'polar-ice polar-ice-extension','data-polar-margin':region,'aria-hidden':'true'},iceLayer);
    for(const cap of iceCaps){
      // Ice coasts are already in display-world coordinates; continental
      // translations must not be applied to their fill or culling bounds.
      const coast=cap.properties.coast_world,pole=cap.properties.pole_world_y;
      const left=coast[0][0],right=coast[coast.length-1][0],ys=coast.map(p=>p[1]);
      fullPathCache.set(cap.geometry,coast.map((p,i)=>(i?'L':'M')+p.join(',')).join('')+`L${right},${pole}L${left},${pole}Z`);
      boundsCache.set(cap.geometry,[left,Math.min(pole,...ys),right,Math.max(pole,...ys)]);
      registerMapShape(cap,el('path',{d:polygonPath(cap.geometry),class:'polar-ice',fill:cap.properties.fill,'data-feature-id':cap.id},iceLayer));
      el('path',{d:cap.properties.coast_world.map((p,i)=>(i?'L':'M')+p.join(',')).join(''),class:'polar-ice-coast','vector-effect':'non-scaling-stroke'},iceLayer);
      const [x,y]=cap.properties.label_world,label=el('text',{x,y,class:'polar-ice-label','text-anchor':'middle'},iceLayer);label.textContent=cap.properties.name;iceLabels.push(label);
    }
    function renderIceLabels(){for(const label of iceLabels){setMapAttribute(label,'font-size',12/scale);setMapAttribute(label,'stroke-width',3/scale);}}
    const landBounds=[country,...neighbors.filter(f=>f.properties.layer==='foreign_countries'),...iceCaps].map(f=>featureBounds(f.geometry));
    const extent={minX:Math.min(...landBounds.map(b=>b[0])),minY:Math.min(...landBounds.map(b=>b[1])),maxX:Math.max(...landBounds.map(b=>b[2])),maxY:Math.max(...landBounds.map(b=>b[3]))};
    // Both country pages use the same pole-based latitude reference.
    // Source/model coordinates and the kilometre scale remain unchanged.
    const geographicReference=DATA.coordinate_reference.planisphere;
    const equatorY=planisphere?.equator??geographicReference?.equator_world_y;
    const equator=Number.isFinite(equatorY)?{
      y:equatorY,
      x0:Math.min(extent.minX,window.WorldPlacement?.config.displayBounds[0]??extent.minX),
      x1:Math.max(extent.maxX,window.WorldPlacement?.config.displayBounds[2]??extent.maxX)
    }:null;
    const equatorLayer=equator?el('g',{id:'equator-layer','pointer-events':'none','aria-label':'Latitudes, longitudes et repères géographiques'},worldContent):null;
    const graticuleLayer=equator?el('g',{id:'graticule-layer','aria-label':'Grille de latitude et de longitude tous les 15 degrés','pointer-events':'none'},equatorLayer):null;
    const graticuleLabels=[];
    const latitudeUnit=planisphere?.latitudeUnit??((geographicReference?.pole_to_pole_world||0)/180);
    const longitudeUnit=equator?(equator.x1-equator.x0)/360:0;
    const northPole=planisphere?.northPole??geographicReference?.north_pole_world_y;
    const southPole=planisphere?.southPole??geographicReference?.south_pole_world_y;
    if(graticuleLayer){
      for(let latitude=-90;latitude<=90;latitude+=15){
        const y=equator.y-latitude*latitudeUnit;
        // The highlighted equator already draws the zero-degree parallel.
        if(latitude!==0)el('line',{class:'graticule-line graticule-parallel',x1:equator.x0,y1:y,x2:equator.x1,y2:y,'data-latitude':latitude,'vector-effect':'non-scaling-stroke'},graticuleLayer);
        const label=el('text',{class:'graticule-label graticule-latitude-label','data-latitude':latitude,'text-anchor':'end'},graticuleLayer);
        label.textContent=latitude===0?'0°':Math.abs(latitude)+'° '+(latitude>0?'N':'S');
        graticuleLabels.push({label,latitude,y});
      }
      for(let longitude=-180;longitude<180;longitude+=15){
        const x=equator.x0+(longitude+180)*longitudeUnit;
        const line=el('line',{class:'graticule-line graticule-meridian'+(longitude===0?' graticule-prime':''),x1:x,y1:northPole,x2:x,y2:southPole,'data-longitude':longitude,'vector-effect':'non-scaling-stroke'},graticuleLayer);
        const label=el('text',{class:'graticule-label graticule-longitude-label','data-longitude':longitude,'text-anchor':'middle'},graticuleLayer);
        label.textContent=longitude===0?'0°':longitude===-180?'180°':Math.abs(longitude)+'° '+(longitude>0?'E':'O');
        el('title',{},line).textContent=longitude===0?'Méridien d’origine · 0°':'Longitude · '+label.textContent;
        graticuleLabels.push({label,longitude,x});
      }
    }
    if(equator){
      el('line',{id:'equator-line',class:'equator-line',x1:equator.x0,y1:equator.y,x2:equator.x1,y2:equator.y,'vector-effect':'non-scaling-stroke'},equatorLayer);
      el('title',{},equatorLayer).textContent='Équateur · à mi-distance du pôle Nord et du pôle Sud';
    }
    const equatorLabel=equator?el('text',{class:'equator-label'},equatorLayer):null;
    if(equatorLabel)equatorLabel.textContent='Équateur';
    // Both axes use the terrestrial display frame, independently of model coordinates.
    const tropicLatitude=23.44,tropicOffset=equator?latitudeUnit*tropicLatitude:0;
    const tropicsLayer=equator?el('g',{id:'tropics-layer','aria-label':'Tropiques','pointer-events':'none'},equatorLayer):null;
    const tropics=equator?[
      {id:'cancer',name:'Tropique du Cancer',latitude:tropicLatitude,y:equator.y-tropicOffset},
      {id:'capricorn',name:'Tropique du Capricorne',latitude:-tropicLatitude,y:equator.y+tropicOffset}
    ].map(tropic=>{
      const line=el('line',{id:'tropic-'+tropic.id+'-line',class:'tropic-line',x1:equator.x0,y1:tropic.y,x2:equator.x1,y2:tropic.y,'data-latitude':tropic.latitude,'vector-effect':'non-scaling-stroke'},tropicsLayer);
      el('title',{},line).textContent=tropic.name+' · '+String(Math.abs(tropic.latitude)).replace('.',',')+'° '+(tropic.latitude>0?'N':'S');
      const label=el('text',{id:'tropic-'+tropic.id+'-label',class:'tropic-label'},tropicsLayer);label.textContent=tropic.name;
      return {...tropic,label};
    }):[];
    const polarCircleLatitude=90-tropicLatitude,polarCircleOffset=equator?latitudeUnit*polarCircleLatitude:0;
    const polarCirclesLayer=equator?el('g',{id:'polar-circles-layer','aria-label':'Cercles polaires','pointer-events':'none'},equatorLayer):null;
    const polarCircles=equator?[
      {id:'arctic',name:'Cercle polaire arctique',latitude:polarCircleLatitude,y:equator.y-polarCircleOffset},
      {id:'antarctic',name:'Cercle polaire antarctique',latitude:-polarCircleLatitude,y:equator.y+polarCircleOffset}
    ].map(circle=>{
      const line=el('line',{id:'polar-circle-'+circle.id+'-line',class:'polar-circle-line',x1:equator.x0,y1:circle.y,x2:equator.x1,y2:circle.y,'data-latitude':circle.latitude,'vector-effect':'non-scaling-stroke'},polarCirclesLayer);
      el('title',{},line).textContent=circle.name+' · '+String(Math.abs(circle.latitude)).replace('.',',')+'° '+(circle.latitude>0?'N':'S');
      const label=el('text',{id:'polar-circle-'+circle.id+'-label',class:'polar-circle-label'},polarCirclesLayer);label.textContent=circle.name;
      return {...circle,label,labelWidth:230};
    }):[];
    function renderEquator(){
      if(!equator)return;
      const x=Math.max(equator.x0+10/scale,Math.min(equator.x1-90/scale,canonicalX((16-tx)/scale)));
      setMapAttribute(equatorLabel,'x',x);setMapAttribute(equatorLabel,'y',equator.y-7/scale);
      setMapAttribute(equatorLabel,'font-size',11/scale);setMapAttribute(equatorLabel,'stroke-width',3/scale);
      for(const {label,y,labelWidth=180}of [...tropics,...polarCircles]){
        const labelX=Math.max(equator.x0+10/scale,Math.min(equator.x1-labelWidth/scale,canonicalX((16-tx)/scale)));
        setMapAttribute(label,'x',labelX);setMapAttribute(label,'y',y-7/scale);
        setMapAttribute(label,'font-size',11/scale);setMapAttribute(label,'stroke-width',3/scale);
      }
      const latitudeLabelX=Math.max(equator.x0+55/scale,Math.min(equator.x1-10/scale,canonicalX((width-80-tx)/scale)));
      const longitudeLabelY=Math.max(northPole+14/scale,Math.min(southPole-8/scale,(18-ty)/scale));
      const longitudeLabelStep=[15,30,45,90,180].find(step=>step*longitudeUnit*scale>=62)||180;
      for(const row of graticuleLabels){
        const {label}=row;
        setMapAttribute(label,'font-size',10/scale);setMapAttribute(label,'stroke-width',3/scale);
        if(row.latitude!==undefined){
          setMapAttribute(label,'x',latitudeLabelX);
          setMapAttribute(label,'y',Math.max(northPole+13/scale,Math.min(southPole-5/scale,row.y-5/scale)));
        }else{
          setMapAttribute(label,'x',row.x);setMapAttribute(label,'y',longitudeLabelY);
          setMapAttribute(label,'display',row.longitude%longitudeLabelStep===0?'inline':'none');
        }
      }
    }
    const atlasDesign=window.CartographicDesign?.mount({svg,parent:equatorLayer||worldContent,el,data:DATA,project,planet:planisphere,viewport,isMoving:()=>mapInteractionActive});
    const loreIndex=window.mountLoreIndex(document.getElementById("index-view"),svg);
    weatherView=window.MapWeather?.mount({svg,world:worldContent,parent:equatorLayer,viewport,planet:planisphere,el,data:DATA,project,getCamera:()=>({scale,tx,ty,width,height}),onRefresh:()=>{if(initialized){atlasDesign?.beginLabels();renderAtlasPlaces();}}})||null;
    window.EdgarvilleWeather=weatherView;
    let getAtlasExtraCities=()=>[];
    function renderAtlasPlaces(){
      if(!atlasDesign)return;
      const extraCities=getAtlasExtraCities();
      atlasDesign.renderPlaces({scale,tx,ty,width,height,cityNamesVisible,extraCities,majorOnly:mapPresentation==='weather'&&weatherView?.settings.majorOnly});
    }
    svg.addEventListener('pointermove',event=>{
      if(!atlasDesign)return;
      if(mapInteractionActive||event.buttons)return;
      const rect=viewport.getBoundingClientRect();atlasDesign.hoverWorld([(event.clientX-rect.left-tx)/scale,(event.clientY-rect.top-ty)/scale]);
    });
    svg.addEventListener('pointerleave',()=>atlasDesign?.hoverWorld(null));
    function update(){finishMapNavigation();}
    function setMapMode(mode){
      if(activeCountry!=='edgarville')return;
      if(!['countries','provinces','districts','cantons'].includes(mode))return;
      countryMode=mode==='countries';cantonMode=mode==='cantons';districtMode=mode==='districts'||cantonMode;
      districtsLayer.setAttribute('display',districtMode?'inline':'none');districtLabelsLayer.setAttribute('display',districtMode?'inline':'none');
      cantonsLayer.setAttribute('display',cantonMode?'inline':'none');cantonLabelsLayer.setAttribute('display','none');
      document.body.classList.toggle('canton-view',cantonMode);
      syncMapLevel();
      const note=document.getElementById('district-note');note.hidden=!districtMode;note.textContent=cantonMode?'Zoomez pour voir les communes et leurs chefs-lieux. Cliquez sur un canton ou sur une ville pour ouvrir sa fiche.':'Circonscriptions compactes et équilibrées en population dans chaque province ; limites indépendantes des cantons.';
      closeProvince();update();
    }
    function setDistrictMode(active){setMapMode(active?'districts':'provinces');}
    function setCantonMode(){setMapMode('cantons');}
    function setCountryMode(){
      if(activeCountry==='edgarville')setMapMode('countries');
      else{countryMode=true;exandriaPendingTap=null;closeExandriaRegion();syncMapLevel();commitMapView();}
      return mapLevel();
    }

    function fit(){
      const extent=selectedCountryExtent();
      const pad=width<640?40:65;
      fitScale=Math.min((width-pad*2)/(extent.maxX-extent.minX),(height-112)/(extent.maxY-extent.minY));
      fitScale=Math.max(.035,minimumWorldScale(),fitScale);scale=fitScale;
      tx=width/2-(extent.minX+extent.maxX)/2*scale;
      ty=height/2+14-(extent.minY+extent.maxY)/2*scale;
      update();
    }
    function zoom(factor,x=width/2,y=height/2,deferred=false){
      const next=Math.min(Math.max(fitScale*512,80),Math.max(minimumWorldScale(),scale*factor));
      tx=x-(x-tx)*next/scale;ty=y-(y-ty)*next/scale;scale=next;if(deferred)scheduleMapNavigation();else update();
    }
    function focusEnclave(feature){const [x,y]=project(feature.properties.label_position);scale=Math.min(Math.max(fitScale*512,80),Math.max(scale,60));tx=width*(width<640?.6:.58)-x*scale;ty=height*(width<640?.2:.48)-y*scale;update();}
    function focusMetropolis(feature){
      const points=feature.geometry.coordinates.flat().map(project);
      const x0=Math.min(...points.map(p=>p[0])),x1=Math.max(...points.map(p=>p[0])),y0=Math.min(...points.map(p=>p[1])),y1=Math.max(...points.map(p=>p[1]));
      const mobile=width<640;if(mobile)closeProvince();
      scale=Math.min((width-(mobile?44:440))/((x1-x0)*1.22),(height-130)/((y1-y0)*1.22));
      scale=Math.max(fitScale,scale);tx=width*(mobile?.5:.64)-(x0+x1)/2*scale;ty=height*.5-(y0+y1)/2*scale;update();
    }
    function focusRegion(feature){
      const geometry=feature.geometry.type==='Polygon'?[feature.geometry.coordinates]:feature.geometry.coordinates;
      const points=geometry.flat(2).map(project),xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
      const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
      scale=Math.max(fitScale,Math.min((width-100)/(x1-x0),(height-120)/(y1-y0))*.84);tx=width*.55-(x0+x1)/2*scale;ty=height*.54-(y0+y1)/2*scale;update();
    }
    new ResizeObserver(()=>{
      const oldW=width,oldH=height; width=viewport.clientWidth;height=viewport.clientHeight;
      configureMapSurface();
      if(!initialized){initialized=true;fit();}else {tx+=(width-oldW)/2;ty+=(height-oldH)/2;update();}
    }).observe(viewport);
    document.getElementById('zoom-in').addEventListener('click',()=>queueSmoothMapZoom(1.4));
    document.getElementById('zoom-out').addEventListener('click',()=>queueSmoothMapZoom(1/1.4));
    document.getElementById('fit').addEventListener('click',fit);
    viewport.addEventListener('wheel',e=>{
      e.preventDefault();coast=null;const unit=e.deltaMode===1?16:e.deltaMode===2?width:1,dx=Number(e.deltaX||0),dy=Number(e.deltaY||0);
      if(e.shiftKey||Math.abs(dx)>Math.abs(dy)*.7){
        smoothMapZoom=null;mapZoomLastTime=null;tx-=(e.shiftKey?(dy||dx):dx)*unit;scheduleMapNavigation();settleMapNavigation();return;
      }
      const r=viewport.getBoundingClientRect(),delta=Math.max(-240,Math.min(240,dy*(e.deltaMode===1?16:e.deltaMode===2?height:1)));
      if(delta)queueSmoothMapZoom(Math.exp(-delta*.0015),e.clientX-r.left,e.clientY-r.top);
    },{passive:false});
    svg.addEventListener('dblclick',e=>{const r=viewport.getBoundingClientRect();queueSmoothMapZoom(1.8,e.clientX-r.left,e.clientY-r.top);});
    const pointers=new Map();let tapCandidate=null;
    function touchState(){const p=[...pointers.values()];return p.length>1?{x:(p[0].x+p[1].x)/2,y:(p[0].y+p[1].y)/2,d:Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y)}:p[0];}
    svg.addEventListener('pointerdown',e=>{if(e.button!==0)return;const wasMoving=viewport.classList.contains('is-zooming')||mapInteractionActive;if(!pointers.size&&wasMoving)finishMapNavigation();dragSample=null;if(!pointers.size)sampleDrag(e);const target=wasMoving?(document.elementFromPoint?.(e.clientX,e.clientY)||e.target):e.target,hit=wrappedTarget({target,clientX:e.clientX,clientY:e.clientY});pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});tapCandidate=pointers.size===1?{id:e.pointerId,x:e.clientX,y:e.clientY,action:hit!==target&&(hit.closest?.('[data-station-id]')||hit.closest?.('.train-line-badge')),province:targetProvince(hit),exandriaRegion:targetExandriaRegion(hit),exandriaCity:targetExandriaCity(hit),exandriaDistrict:targetExandriaDistrict(hit),moved:false}:null;svg.setPointerCapture(e.pointerId);});
    svg.addEventListener('pointermove',e=>{if(!pointers.has(e.pointerId))return;if(pointers.size===1&&tapCandidate)sampleDrag(e);if(tapCandidate&&Math.hypot(e.clientX-tapCandidate.x,e.clientY-tapCandidate.y)>5){tapCandidate.moved=true;viewport.classList.add('dragging');}if(tapCandidate&&!tapCandidate.moved)return;const before=touchState();pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});const after=touchState();if(before.d&&after.d){markMapZooming();tapCandidate=null;const r=viewport.getBoundingClientRect();zoom(after.d/before.d,before.x-r.left,before.y-r.top,true);}tx+=after.x-before.x;ty+=after.y-before.y;scheduleMapNavigation();});
    const release=e=>{if(!pointers.has(e.pointerId))return;if(pointers.size===1)startCoast(e);if(e.type==='pointerup'&&tapCandidate?.id===e.pointerId&&!tapCandidate.moved&&pointers.size===1){if(mapPresentation==='index'){
        const rect=viewport.getBoundingClientRect();
        loreIndex.select(atlasDesign?.countryAt([(e.clientX-rect.left-tx)/scale,(e.clientY-rect.top-ty)/scale]));
      }else if(tapCandidate.action&&typeof window.MouseEvent==='function')tapCandidate.action.dispatchEvent(new window.MouseEvent('click',{bubbles:true,detail:1}));else if(tapCandidate.exandriaCity)showExandriaCity(tapCandidate.exandriaCity);else if(tapCandidate.exandriaDistrict)showExandriaDistrict(tapCandidate.exandriaDistrict);else if(tapCandidate.exandriaRegion){if(!selectExandriaCommuneAt(tapCandidate.exandriaRegion,e.clientX,e.clientY))showExandriaRegion(tapCandidate.exandriaRegion);}else if(tapCandidate.province)handleMapTerritoryTap(tapCandidate.province,e.clientX,e.clientY);else{closeProvince();closeExandriaRegion();}}if(tapCandidate?.id===e.pointerId)tapCandidate=null;pointers.delete(e.pointerId);if(!pointers.size){viewport.classList.remove('dragging');if(mapInteractionActive&&!coast)finishMapNavigation();}};
    svg.addEventListener('pointerup',release);svg.addEventListener('pointercancel',release);svg.addEventListener('lostpointercapture',release);
    let repeatedHoverTarget=null;const repeatedPointerEvents=new WeakSet();
    function relayRepeatedPointer(node,type,event={}){
      if(!node||node===svg||typeof window.PointerEvent!=='function')return;
      const forwarded=new window.PointerEvent(type,{clientX:event.clientX||0,clientY:event.clientY||0,bubbles:true});
      repeatedPointerEvents.add(forwarded);node.dispatchEvent(forwarded);
    }
    function clearRepeatedHover(){const previous=repeatedHoverTarget;repeatedHoverTarget=null;relayRepeatedPointer(previous,'pointerleave');}
    svg.addEventListener('pointermove',event=>{
      if(repeatedPointerEvents.has(event)||pointers.size||mapInteractionActive||typeof window.PointerEvent!=='function')return;
      const copied=event.target.getAttribute?.('data-world-repeat')!==null||event.target.closest?.('[data-world-repeat]');
      const resolved=copied?wrappedTarget(event):null,hit=resolved===svg?null:resolved;
      if(hit!==repeatedHoverTarget){relayRepeatedPointer(repeatedHoverTarget,'pointerleave',event);if(hit)relayRepeatedPointer(hit,'pointerover',event);repeatedHoverTarget=hit;}
      relayRepeatedPointer(hit,'pointermove',event);
    },true);
    svg.addEventListener('pointerleave',event=>{if(!repeatedPointerEvents.has(event))clearRepeatedHover();});svg.addEventListener('pointerdown',clearRepeatedHover);
    viewport.addEventListener('keydown',e=>{let handled=true;switch(e.key){case '+':case '=':zoom(1.4);break;case '-':zoom(1/1.4);break;case '0':fit();break;case 'ArrowLeft':tx+=45;update();break;case 'ArrowRight':tx-=45;update();break;case 'ArrowUp':ty+=45;update();break;case 'ArrowDown':ty-=45;update();break;default:handled=false;}if(handled)e.preventDefault();});
    let toastTimer;
    function download(name,text,type){const blob=new Blob([text],{type});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);const toast=document.getElementById('toast');toast.textContent=`Téléchargement : ${name}`;toast.classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.classList.remove('visible'),2400);}
    let appendRailwayExport=()=>{},railwayExportFeatures=()=>[];
    document.getElementById('export-geojson')?.addEventListener('click',()=>activeCountry==='edgarville'&&download('edgarville.geojson',JSON.stringify({...DATA,features:[...DATA.features,...railwayExportFeatures()]},null,2),'application/geo+json;charset=utf-8'));
    document.getElementById('export-svg')?.addEventListener('click',()=>{
      if(activeCountry!=='edgarville')return;
      finishMapNavigation();
      const exportExtent={...extent};if(mapPresentation==='political'&&!isMunicipalMode())for(const box of positionNationalMapSeats()){exportExtent.minX=Math.min(exportExtent.minX,(box.x-box.w/2-tx)/scale);exportExtent.maxX=Math.max(exportExtent.maxX,(box.x+box.w/2-tx)/scale);exportExtent.minY=Math.min(exportExtent.minY,(box.y-box.h/2-ty)/scale);exportExtent.maxY=Math.max(exportExtent.maxY,(box.y+box.h/2-ty)/scale);}
      const clone=svg.cloneNode(true);clone.querySelectorAll('use').forEach(node=>{if(node.getAttribute('data-world-repeat')!==null)node.remove();});clone.setAttribute('viewBox',`${exportExtent.minX-55} ${exportExtent.minY-55} ${exportExtent.maxX-exportExtent.minX+110} ${exportExtent.maxY-exportExtent.minY+110}`);clone.setAttribute('width',Math.ceil(exportExtent.maxX-exportExtent.minX+110));clone.setAttribute('height',Math.ceil(exportExtent.maxY-exportExtent.minY+110));clone.querySelector('#world').removeAttribute('transform');
      appendRailwayExport(clone);
      if(mapPresentation==='political'&&!countryMode&&!isMunicipalMode()){const seats=el('g',{transform:`translate(${-tx/scale} ${-ty/scale}) scale(${1/scale})`},clone.querySelector('#world'));seats.append(nationalMapSeatLayer.cloneNode(true),provincialSeatLeaderLayer.cloneNode(true),foreignMapSeatLayer.cloneNode(true));if(!districtMode)seats.append(provincialSeatLayer.cloneNode(true));}
      clone.querySelector('#communes-global-layer')?.remove();
      clone.querySelector('#communal-rurality-layer')?.remove();
      clone.querySelector('#communal-party-layer')?.remove();
      clone.querySelector('#rurality-outlines-layer')?.remove();
      clone.querySelector('#canton-capitals-layer')?.remove();
      if(cantonMode){clone.querySelector('#district-labels-layer')?.remove();clone.querySelector('#canton-labels-layer')?.remove();clone.querySelector('#province-labels-layer')?.remove();}
      const exportFeatures=new Map(DATA.features.filter(f=>['Polygon','MultiPolygon'].includes(f.geometry.type)).map(f=>[f.id,f]));clone.querySelectorAll('[data-feature-id]').forEach(node=>{node.removeAttribute('display');const feature=exportFeatures.get(node.dataset.featureId);if(feature&&node.tagName.toLowerCase()==='path')node.setAttribute('d',polygonPath(feature.geometry));});clone.querySelectorAll('text').forEach(node=>node.removeAttribute('display'));
      clone.querySelectorAll('.city-dot').forEach(n=>{n.setAttribute('r',3);n.setAttribute('fill','#263a30');});
      clone.querySelectorAll('.city-label').forEach((n,i)=>{n.setAttribute('font-size',16);n.setAttribute('stroke-width',4);n.setAttribute('x',cities[i].properties.label_offset[0]);n.setAttribute('y',cities[i].properties.label_offset[1]);n.setAttribute('font-family','Arial,sans-serif');n.setAttribute('fill','#263a30');n.setAttribute('stroke','none');n.setAttribute('paint-order','normal');});
      const path=clone.querySelector('.territory');path.setAttribute('fill','#fff');path.setAttribute('stroke','#28382f');path.setAttribute('stroke-width',1.5);
      clone.querySelectorAll('.subdivision').forEach(n=>{n.setAttribute('fill','none');n.setAttribute('stroke','#718899');n.setAttribute('stroke-width',1);n.setAttribute('vector-effect','non-scaling-stroke');});
      clone.querySelectorAll('.province-label').forEach(n=>{n.setAttribute('font-size',21);n.setAttribute('font-family','Arial,sans-serif');n.setAttribute('font-weight',650);n.setAttribute('fill','#54788e');n.setAttribute('stroke','#fff');n.setAttribute('stroke-width',4);n.setAttribute('paint-order','stroke');n.setAttribute('text-anchor','middle');n.setAttribute('dominant-baseline','middle');});
      clone.querySelectorAll('.canton').forEach(n=>{n.setAttribute('fill','none');n.setAttribute('stroke','#8a9b8f');n.setAttribute('stroke-width',.45);n.setAttribute('vector-effect','non-scaling-stroke');});
      clone.querySelectorAll('.canton-label').forEach(n=>{n.setAttribute('font-size',10);n.setAttribute('fill','#5b7766');n.setAttribute('stroke','white');n.setAttribute('stroke-width',2.5);n.setAttribute('paint-order','stroke');n.setAttribute('font-family','Arial,sans-serif');n.setAttribute('text-anchor','middle');});
      clone.querySelectorAll('.lake').forEach(n=>n.setAttribute('stroke-width',.8));
      clone.querySelectorAll('.district').forEach(n=>{n.setAttribute('fill','none');n.setAttribute('stroke','#7b907e');n.setAttribute('stroke-width',.65);n.setAttribute('vector-effect','non-scaling-stroke');});
      clone.querySelectorAll('.district-label').forEach(n=>{n.setAttribute('font-size',13);n.setAttribute('fill','#647c68');n.setAttribute('stroke','white');n.setAttribute('stroke-width',3);n.setAttribute('paint-order','stroke');n.setAttribute('font-family','Arial,sans-serif');n.setAttribute('text-anchor','middle');});
      clone.querySelectorAll('.metropolis-label').forEach(n=>{n.setAttribute('font-size',17);n.setAttribute('font-family','Arial,sans-serif');n.setAttribute('fill','#997039');n.setAttribute('stroke','#fff');n.setAttribute('stroke-width',4);n.setAttribute('paint-order','stroke');n.setAttribute('text-anchor','middle');});
      download('edgarville.svg','<?xml version="1.0" encoding="UTF-8"?>\n'+new XMLSerializer().serializeToString(clone),'image/svg+xml;charset=utf-8');
    });
    const electionConfig=window.MapPageData.electionConfig;
    document.getElementById('total-votes').readOnly=true;document.getElementById('total-votes').setAttribute('max',electionConfig.total_registered??2250000000);
    const electionEngine=EdgarvilleElections;
    const defaultElectionRoster=JSON.parse(JSON.stringify({parties:electionConfig.parties,order:electionConfig.hemicycle_order,local:electionConfig.geographic_model.affinities,provinces:electionConfig.province_model.affinities,foreign:electionConfig.foreign_electorate.regions.map(r=>r.affinities)}));
    function configureElectionParties(parties){
      if(!Array.isArray(parties)||parties.length<2||parties.length>100)throw new Error('Une élection doit compter au moins deux partis.');
      const ids=new Set(),next=parties.map(p=>{
        if(!p||typeof p.id!=='string'||!/^[a-z0-9][a-z0-9_-]{0,80}$/i.test(p.id)||ids.has(p.id))throw new Error('Identifiant de parti invalide.');
        if(typeof p.name!=='string'||!p.name.trim()||p.name.length>90||typeof p.short!=='string'||!p.short.trim()||p.short.length>14||!/^#[0-9a-f]{6}$/i.test(p.color))throw new Error('Renseignez le nom, le sigle et la couleur du parti.');
        ids.add(p.id);return {id:p.id,name:p.name.trim(),short:p.short.trim(),color:p.color,ideology:p.ideology||'',default_share:Number.isFinite(p.default_share)&&p.default_share>=0&&p.default_share<=100?p.default_share:0,affinity_table_label:p.affinity_table_label||p.short.trim()};
      });
      for(const [model,base] of [[electionConfig.geographic_model,defaultElectionRoster.local],[electionConfig.province_model,defaultElectionRoster.provinces]]){
        model.affinities=Object.fromEntries(next.map(p=>[p.id,Object.fromEntries(model.categories.map(category=>[category.id,model.affinities[p.id]?.[category.id]??base[p.id]?.[category.id]??1]))]));
      }
      electionConfig.foreign_electorate.regions.forEach((region,i)=>{region.affinities=Object.fromEntries(next.map(p=>[p.id,region.affinities[p.id]??defaultElectionRoster.foreign[i]?.[p.id]??1]));});
      electionConfig.parties.splice(0,electionConfig.parties.length,...next);
      electionConfig.hemicycle_order=[...defaultElectionRoster.order.filter(id=>ids.has(id)),...next.map(p=>p.id).filter(id=>!defaultElectionRoster.order.includes(id))];
    }
    try{const savedParties=JSON.parse(window.localStorage?.getItem('edgarville-election-parties-v1')||'null');if(savedParties)configureElectionParties(savedParties);}catch(_){}

    const electionParties=electionConfig.parties,partyIndex=new Map(electionParties.map((p,i)=>[p.id,i]));
    const provincialSeatLayer=document.getElementById('province-seats-layer'),provincialSeatLeaderLayer=document.getElementById('province-seat-leaders'),provincialSeatOverlay=document.getElementById('province-seats-overlay'),provincialSeatMarkers=new Map(),provinceSeatAnchors=new WeakMap();
    let provincialSeatLayoutKey='';
    const nationalMapSeatLayer=document.getElementById('national-map-seats'),nationalMapSeatRecords=new Map();
    const foreignMapSeatLayer=document.getElementById('foreign-map-seats');
    function renderNationalMapSeats(result){
      const definitions=[['national50',50,'Liste majoritaire','50 sièges · d’Hondt'],['national40',40,'Liste minoritaire','40 sièges · Plus fort reste']];
      const rest=electionConfig.foreign_electorate?.regions.find(r=>r.id==='foreign-rest-world');if(rest)definitions.push([rest.id,rest.seat_count,'Reste du monde',`${rest.seat_count} sièges · Edgarvillois de l’étranger`]);
      for(const [id,count,label,method] of definitions){
        let record=nationalMapSeatRecords.get(id);
        if(!record){
          const offset=id==='national50'?-125:id==='national40'?-17:91;
          const group=el('g',{id:'map-'+id,'data-seat-block':id,transform:`translate(0 ${offset})`,role:'img'},nationalMapSeatLayer);
          bindProportionalBlockTooltip(group,proportionalBlockFeature(id,label,count,method));
          el('text',{x:0,y:0,'text-anchor':'middle','font-family':'Inter,system-ui,sans-serif','font-size':12,'font-weight':600,fill:'#30483b'},group).textContent=label;
          el('text',{x:0,y:17,'text-anchor':'middle','font-family':'Inter,system-ui,sans-serif','font-size':10,fill:'#65776c'},group).textContent=method;
          const circles=[];
          for(let i=0;i<count;i++){
            const columns=Math.min(10,count-Math.floor(i/10)*10),x=(i%10-(columns-1)/2)*11.5;
            const circle=el('circle',{cx:x,cy:36+Math.floor(i/10)*11.5,r:4.2,stroke:'#202824','stroke-width':.8},group);el('title',{},circle);circles.push(circle);
          }
          record={group,circles};nationalMapSeatRecords.set(id,record);
        }
        const counts=result?.seats[id]??result?.foreign_results?.find(r=>r.id===id)?.list_seats??[],parties=provincialSeatParties({list_seats:counts},count),assigned=counts.reduce((a,b)=>a+b,0);
        record.group.setAttribute('aria-label',`${label} : ${assigned} / ${count} sièges attribués`);
        parties.forEach((party,i)=>{const circle=record.circles[i];setMapAttribute(circle,'fill',party?.color||'#d9dfd8');setMapAttribute(circle,'data-party-id',party?.id||'unassigned');circle.querySelector('title').textContent=party?`${label} · ${party.name}`:`${label} · siège en attente`;});
      }
    }
    function renderExandriaMapSeats(result){
      const region=electionConfig.foreign_electorate?.regions.find(r=>r.id==='foreign-exandria'),feature=neighbors.find(f=>f.id==='exandria');if(!region||!feature)return;
      let record=provincialSeatMarkers.get(region.id);
      if(!record){
        const group=el('g',{id:'map-foreign-exandria','data-province-id':region.id,class:'province-seat-marker',role:'img'},foreignMapSeatLayer),circles=[];
        for(let i=0;i<region.seat_count;i++){const c=el('circle',{cx:(i-(region.seat_count-1)/2)*11.5,cy:0,r:4.2,stroke:'#202824','stroke-width':.8},group);el('title',{},c);circles.push(c);}
        const leader=el('path',{'data-province-id':region.id,fill:'none',stroke:'#59685f','stroke-width':.85},provincialSeatLeaderLayer);
        record={group,circles,leader,count:region.seat_count,foreign:true,anchor:provinceSeatAnchor(feature),boxWidth:(region.seat_count-1)*11.5+9.2,boxHeight:9.2};provincialSeatMarkers.set(region.id,record);provincialSeatLayoutKey='';
      }
      const row=result?.foreign_results?.find(r=>r.id===region.id),parties=provincialSeatParties(row,region.seat_count);
      record.group.setAttribute('aria-label',`${region.name} : ${region.seat_count} sièges`);
      parties.forEach((party,i)=>{const circle=record.circles[i];setMapAttribute(circle,'fill',party?.color||'#d9dfd8');setMapAttribute(circle,'data-party-id',party?.id||'unassigned');circle.querySelector('title').textContent=party?`Exandria · ${party.name}`:'Exandria · siège en attente';});
    }
    function positionNationalMapSeats(){
      // Les deux listes sont placées au sud d'Hydraïque ; l'électorat du
      // reste du monde utilise l'espace maritime situé au-dessus des terres.
      const [x,y]=project([-13.5,1.8]),anchorX=screenX(x),anchorY=y*scale+ty;
      const leftWater=screenX(extent.minX),topWater=extent.minY*scale+ty;
      const side=leftWater>=210&&width>=900,column=side||width<700;
      const baseW=column?182:344,baseH=column?210:106;
      const westernBottom=Math.max(...neighbors.filter(f=>f.properties.source_id==='continent-occidental').map(f=>featureBounds(f.geometry)[3]))*scale+ty;
      const seaTop=side?12:column?extent.maxY*scale+ty+12:westernBottom+12;
      const factor=Math.max(.2,Math.min(1,(width-24)/baseW,(height-55-seaTop-12)/baseH));
      const w=baseW*factor,h=baseH*factor;
      const visible=anchorX>=-w/2&&anchorX<=width+w/2&&anchorY>=-h&&anchorY<=height+h;
      setMapAttribute(nationalMapSeatLayer,'display',visible?'inline':'none');if(!visible)return [];
      const px=side?leftWater/2:Math.max(12+w/2,Math.min(anchorX,width-12-w/2));
      const py=side?height*.5:Math.max(seaTop+h/2,Math.min(anchorY,height-55-h/2));
      const restFactor=Math.max(.2,Math.min(1,(width-24)/200,(topWater-24)/64)),restW=200*restFactor,restH=64*restFactor;
      const restX=Math.max(12+restW/2,Math.min(px,width-12-restW/2)),restY=Math.max(12+restH/2,topWater-12-restH/2);
      for(const [id,record] of nationalMapSeatRecords){
        if(id==='national50'||id==='national40'){
          const first=id==='national50',dx=column?0:first?-86:86,dy=column?(first?-92:16):-38;
          setMapAttribute(record.group,'transform',`translate(${dx} ${dy})`);
        }else setMapAttribute(record.group,'transform',`translate(${(restX-px)/factor} ${(restY-py-18*restFactor)/factor}) scale(${restFactor/factor})`);
      }
      setMapAttribute(nationalMapSeatLayer,'transform',`translate(${px} ${py}) scale(${factor})`);
      setMapAttribute(nationalMapSeatLayer,'data-box-width',w);setMapAttribute(nationalMapSeatLayer,'data-box-height',h);
      setMapAttribute(nationalMapSeatLayer,'data-layout',column?'column':'row');
      return [{x:px,y:py,w,h},{x:restX,y:restY,w:restW,h:restH}];
    }

    function layoutProvincialSeatGroups(items,viewWidth,viewHeight,extraObstacles=[]){
      if(!items.length)return [];
      const padding=Math.min(10,viewWidth/40,viewHeight/40),left=padding,top=padding,right=viewWidth-padding,bottom=viewHeight-Math.min(55,viewHeight*.12),gap=7;
      const ordered=items.slice().sort((a,b)=>b.w*b.h-a.w*a.h||a.id.localeCompare(b.id));
      const overlaps=(a,b)=>Math.abs(a.x-b.x)<(a.w+b.w)/2+gap-.01&&Math.abs(a.y-b.y)<(a.h+b.h)/2+gap-.01;
      const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
      const placed=[];
      // Le bloc des commandes reste libre, même lorsqu'un groupe est déporté en mer.
      const obstacles=[{x:viewWidth-48,y:84,w:54,h:130},...extraObstacles];
      for(const item of ordered){
        const {w,h}=item,x0=left+w/2,x1=right-w/2,y0=top+h/2,y1=bottom-h/2;
        if(x0>x1||y0>y1)break;
        const x=clamp(item.anchorX,x0,x1),y=clamp(item.anchorY,y0,y1),direct={...item,x,y,factor:1};
        const occupied=[...obstacles,...placed];
        if(!occupied.some(other=>overlaps(direct,other))){placed.push(direct);continue;}
        const xs=new Set([x,x0,x1]),ys=new Set([y,y0,y1]);
        for(const other of occupied){
          xs.add(clamp(other.x-(other.w+w)/2-gap,x0,x1));xs.add(clamp(other.x+(other.w+w)/2+gap,x0,x1));
          ys.add(clamp(other.y-(other.h+h)/2-gap,y0,y1));ys.add(clamp(other.y+(other.h+h)/2+gap,y0,y1));
        }
        let best=null,bestScore=Infinity;
        for(const cx of xs)for(const cy of ys){
          const score=(cx-item.anchorX)**2+(cy-item.anchorY)**2;if(score>=bestScore)continue;
          const candidate={...item,x:cx,y:cy,factor:1};
          if(!occupied.some(other=>overlaps(candidate,other))){best=candidate;bestScore=score;}
        }
        if(!best)break;
        placed.push(best);
      }
      if(placed.length===items.length)return placed;
      // Une très petite fenêtre utilise une grille adaptée, toujours sans recouvrement.
      let regions=[{left,top,right,bottom}];
      for(const box of extraObstacles){
        const x0=box.x-box.w/2-gap,x1=box.x+box.w/2+gap,y0=box.y-box.h/2-gap,y1=box.y+box.h/2+gap,next=[];
        for(const r of regions){
          if(x0>=r.right||x1<=r.left||y0>=r.bottom||y1<=r.top){next.push(r);continue;}
          for(const candidate of [{...r,right:Math.min(r.right,x0)},{...r,left:Math.max(r.left,x1)},{...r,bottom:Math.min(r.bottom,y0)},{...r,top:Math.max(r.top,y1)}])if(candidate.right>candidate.left&&candidate.bottom>candidate.top)next.push(candidate);
        }
        if(next.length)regions=next;
      }
      const region=regions.sort((a,b)=>(b.right-b.left)*(b.bottom-b.top)-(a.right-a.left)*(a.bottom-a.top))[0];
      const usableWidth=Math.max(1,region.right-region.left),usableHeight=Math.max(1,region.bottom-region.top),columns=Math.max(1,Math.ceil(Math.sqrt(items.length*usableWidth/usableHeight))),rows=Math.ceil(items.length/columns);
      const cellWidth=usableWidth/columns,cellHeight=usableHeight/rows,maxW=Math.max(...items.map(i=>i.w)),maxH=Math.max(...items.map(i=>i.h));
      const factor=Math.min(1,(cellWidth-3)/maxW,(cellHeight-3)/maxH);
      return items.slice().sort((a,b)=>a.anchorY-b.anchorY||a.anchorX-b.anchorX||a.id.localeCompare(b.id)).map((item,i)=>({...item,x:region.left+(i%columns+.5)*cellWidth,y:region.top+(Math.floor(i/columns)+.5)*cellHeight,factor:Math.max(.1,factor)}));
    }
    let seatCamera=null;
    function positionProvincialSeatMarkers(){
      seatCamera={scale,tx,ty};
      for(const layer of [provincialSeatLayer,provincialSeatLeaderLayer,document.getElementById('foreign-map-seats')])layer?.removeAttribute('transform');
      const nationalObstacles=positionNationalMapSeats();
      const key=[districtMode,scale,tx,ty,width,height,...[...provincialSeatMarkers.values()].map(r=>r.count+':'+r.anchor.join(','))].join('|');
      if(key===provincialSeatLayoutKey)return;provincialSeatLayoutKey=key;
      const items=[];
      for(const [id,record] of provincialSeatMarkers){
        const [x,y]=record.anchor,anchorX=screenX(x),anchorY=y*scale+ty,visible=(!districtMode||record.foreign)&&record.count>0&&anchorX>=-6&&anchorX<=width+6&&anchorY>=-6&&anchorY<=height+6;
        setMapAttribute(record.group,'display',visible?'inline':'none');setMapAttribute(record.leader,'display','none');
        if(visible)items.push({id,anchorX,anchorY,w:record.boxWidth,h:record.boxHeight});
      }
      for(const item of layoutProvincialSeatGroups(items,width,height,nationalObstacles)){
        const record=provincialSeatMarkers.get(item.id),dx=item.x-item.anchorX,dy=item.y-item.anchorY;
        setMapAttribute(record.group,'transform',`translate(${item.x} ${item.y}) scale(${item.factor})`);
        setMapAttribute(record.group,'data-anchor-x',item.anchorX);setMapAttribute(record.group,'data-anchor-y',item.anchorY);
        setMapAttribute(record.group,'data-box-width',item.w*item.factor);setMapAttribute(record.group,'data-box-height',item.h*item.factor);
        // Raccorder au bord du groupe, sans traverser ses cercles.
        const ratio=Math.min(dx?item.w*item.factor/2/Math.abs(dx):Infinity,dy?item.h*item.factor/2/Math.abs(dy):Infinity);
        const displaced=ratio<1&&Math.hypot(dx,dy)>4;
        setMapAttribute(record.leader,'display',displaced?'inline':'none');
        if(displaced)setMapAttribute(record.leader,'d',`M${item.anchorX},${item.anchorY}L${item.x-dx*ratio},${item.y-dy*ratio}`);
      }
    }
    onMapCameraUpdate=()=>{
      if(!seatCamera||isMunicipalMode())return;
      const k=scale/seatCamera.scale;
      const transform=`translate(${tx-seatCamera.tx*k} ${ty-seatCamera.ty*k}) scale(${k})`;
      for(const layer of [provincialSeatLayer,provincialSeatLeaderLayer,document.getElementById('foreign-map-seats')])if(layer)setMapAttribute(layer,'transform',transform);
    };
    function provinceSeatAnchor(feature){
      if(provinceSeatAnchors.has(feature.geometry))return provinceSeatAnchors.get(feature.geometry);
      const polygons=feature.geometry.type==='Polygon'?[feature.geometry.coordinates]:feature.geometry.coordinates;
      const area=ring=>Math.abs(ring.reduce((sum,p,i)=>{const q=ring[(i+1)%ring.length];return sum+p[0]*q[1]-q[0]*p[1];},0));
      const main=polygons.reduce((best,p)=>area(p[0])>area(best[0])?p:best),rings=main.map(r=>r.map(project));
      const outer=rings[0],xs=outer.map(p=>p[0]),ys=outer.map(p=>p[1]),bounds=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
      function distance(x,y){
        let inside=false,minimum=Infinity;
        for(const ring of rings)for(let i=0,j=ring.length-1;i<ring.length;j=i++){
          const a=ring[i],b=ring[j];
          if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])inside=!inside;
          const dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy||1)));
          minimum=Math.min(minimum,(x-a[0]-t*dx)**2+(y-a[1]-t*dy)**2);
        }
        return (inside?1:-1)*Math.sqrt(minimum);
      }
      // Recherche intérieure sur le composant principal, indépendante de la caméra.
      let best={x:outer[0][0],y:outer[0][1],d:0},cells=[];
      const cell=(x,y,h)=>{const d=distance(x,y);return {x,y,h,d,max:d+h*Math.SQRT2};};
      const size=Math.min(bounds[2]-bounds[0],bounds[3]-bounds[1]);
      if(size>0){
        for(let x=bounds[0];x<bounds[2];x+=size)for(let y=bounds[1];y<bounds[3];y+=size)cells.push(cell(x+size/2,y+size/2,size/2));
        const tolerance=Math.max(size/200,.000001);
        while(cells.length){
          cells.sort((a,b)=>a.max-b.max);const current=cells.pop();if(current.d>best.d)best=current;
          if(current.max-best.d<=tolerance)continue;
          const h=current.h/2;for(const dx of [-h,h])for(const dy of [-h,h])cells.push(cell(current.x+dx,current.y+dy,h));
        }
      }
      const anchor=[best.x,best.y];provinceSeatAnchors.set(feature.geometry,anchor);return anchor;
    }
    function provincialSeatParties(row,count){
      const seats=[];
      for(const id of electionConfig.hemicycle_order){const j=partyIndex.get(id);for(let i=0;i<(row?.list_seats?.[j]||0);i++)seats.push(electionParties[j]);}
      while(seats.length<count)seats.push(null);
      return seats;
    }
    function renderProvincialSeatMarkers(){
      if(activeCountry!=='edgarville'||countryMode||isMunicipalMode()){setMapAttribute(provincialSeatOverlay,'display','none');return;}
      renderNationalMapSeats(electionResult);
      renderExandriaMapSeats(electionResult);
      const features=[...provinceLookup.values()],ordinary=features.filter(f=>f.id!=='province-16');
      if(!ordinary.length)return;
      const counts=electionEngine.provincialSeatCounts(features,electionConfig);
      setMapAttribute(provincialSeatLayer,'display',districtMode?'none':'inline');
      setMapAttribute(provincialSeatLeaderLayer,'display','inline');
      setMapAttribute(provincialSeatOverlay,'display',mapPresentation!=='political'?'none':'inline');
      for(const [id,record] of provincialSeatMarkers)if(!record.foreign&&!provinceLookup.has(id)){record.group.remove();record.leader.remove();provincialSeatMarkers.delete(id);provincialSeatLayoutKey='';}
      for(const feature of features){
        const row=provincialResults.get(feature.id),count=row?.list_seat_count??counts.get(feature.id)??0;
        let record=provincialSeatMarkers.get(feature.id);
        if(!record||record.circles.length!==count){
          record?.group.remove();record?.leader.remove();
          const group=el('g',{'data-province-id':feature.id,class:'province-seat-marker',role:'img'},provincialSeatLayer),title=el('title',{},group),circles=[];
          const columns=Math.ceil(Math.sqrt(count)),rows=Math.ceil(count/columns);
          for(let i=0;i<count;i++){
            const remaining=Math.min(columns,count-Math.floor(i/columns)*columns),cx=(i%columns-(remaining-1)/2)*11.5;
            const circle=el('circle',{cx,cy:(Math.floor(i/columns)-(rows-1)/2)*11.5,r:4.2,stroke:'#202824','stroke-width':.8},group);el('title',{},circle);circles.push(circle);
          }
          const leader=el('path',{'data-province-id':feature.id,class:'province-seat-leader',fill:'none',stroke:'#59685f','stroke-width':.85,'stroke-linecap':'round'},provincialSeatLeaderLayer);
          record={group,title,circles,leader,result:undefined,count,anchor:provinceSeatAnchor(feature),boxWidth:count?(columns-1)*11.5+9.2:0,boxHeight:count?(rows-1)*11.5+9.2:0};provincialSeatMarkers.set(feature.id,record);provincialSeatLayoutKey='';
        }
        const anchor=provinceSeatAnchor(feature);if(record.anchor!==anchor){record.anchor=anchor;provincialSeatLayoutKey='';}
        if(record.result!==row||!record.painted){
          const parties=provincialSeatParties(row,count),assigned=parties.filter(Boolean).length;
          const label=`${feature.properties.name} : ${count} siège${count>1?'s':''} de liste, ${assigned} attribué${assigned>1?'s':''}`;
          record.title.textContent=label;record.group.setAttribute('aria-label',label);
          parties.forEach((party,i)=>{const circle=record.circles[i];setMapAttribute(circle,'fill',party?.color||'#d9dfd8');setMapAttribute(circle,'data-party-id',party?.id||'unassigned');circle.querySelector('title').textContent=party?`${party.name} · siège provincial`:'Siège provincial en attente';});
          record.result=row;record.painted=true;
        }
      }
      positionProvincialSeatMarkers();
    }
    function appendProvincialSeats(parent,row){
      if(!row.list_seat_count)return;
      const box=html('div',{class:'card-provincial-seats','aria-label':`${row.list_seat_count} sièges de liste provinciale`},parent);
      for(const party of provincialSeatParties(row,row.list_seat_count))html('i',{'data-party-id':party?.id||'unassigned',style:`background:${party?.color||'#d9dfd8'}`,title:party?.name||'Siège en attente'},box);
    }

    const shareInputs=new Map(),affinityInputs=new Map(),provinceAffinityInputs=new Map();
    for(const region of electionConfig.foreign_electorate?.regions||[])html('p',{},document.getElementById('foreign-electorate-description'),`${region.name} : ${numberFormatter.format(region.registered)} inscrits · ${region.seat_count} sièges d’Hondt.`);
    for(const party of electionParties){const tr=html('tr',{},document.getElementById('foreign-affinity-results'));html('td',{},tr,party.affinity_table_label||party.short);for(const region of electionConfig.foreign_electorate?.regions||[])html('td',{},tr,String(region.affinities[party.id]).replace('.',','));}
    function profileLabel(p){return p.profile_label||(p.kind==='vatican'?'Vatican':electionConfig.rurality_nomenclature.general[p.rurality_stage]);}
    const percentFormat=new Intl.NumberFormat('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:2});
    const panel=document.getElementById('election-panel'),scenario=document.getElementById('election-scenario'),tooltip=document.getElementById('election-tooltip'),mapMode=document.getElementById('election-map-mode');
    let electionResult=null,localResults=new Map(),cantonResults=new Map(),provincialResults=new Map(),paintedResult=null,paintedMode=null,paintedColorMode=null,paintedProvinceCount=-1;
    let electionBusy=false,electionReady=Promise.resolve(null),requestElectionRun=null;
    let prepareElectionPresentation=result=>result,onElectionCalculationStart=()=>{},afterElectionPresentation=()=>{},prepareElectionInput=input=>({input,poll:null});
    let panelOpen=false;
    function html(tag,attrs,parent,text){const n=document.createElement(tag);for(const [key,value] of Object.entries(attrs||{}))n.setAttribute(key,value);if(text!==undefined)n.textContent=text;if(parent)parent.append(n);return n;}
    function colorChip(parent,party){html('i',{class:'party-color',style:`background:${party.color}`,'aria-hidden':'true'},parent);}
    function setPanelOpen(value){panelOpen=activeCountry==='edgarville'&&Boolean(value);document.body.classList.toggle('elections-closed',!panelOpen);document.getElementById('toggle-simulator').setAttribute('aria-expanded',String(panelOpen));}
    setPanelOpen(panelOpen);
    document.getElementById('toggle-simulator').addEventListener('click',()=>{if(!panelOpen){setMapPresentation('political');if(isMunicipalMode())setCantonMode();}setPanelOpen(!panelOpen);});
    function renderPartyInputs(){
      const root=document.getElementById('party-inputs');root.replaceChildren();shareInputs.clear();
      for(const party of electionParties){
        const row=html('div',{class:'party-input-row','data-party-id':party.id},root);
        const label=html('label',{for:`share-${party.id}`,title:party.name},row);colorChip(label,party);
        const copy=html('span',{class:'party-label-copy'},label);html('span',{class:'party-abbr'},copy,party.short);html('span',{class:'party-full-name'},copy,party.name);
        const score=html('div',{class:'party-score'},row);
        const input=html('input',{id:`share-${party.id}`,type:'number',min:0,max:100,step:'any',required:true,'aria-label':`Score de sondage de ${party.name}, en pourcentage`},score);html('span',{'aria-hidden':'true'},score,'%');shareInputs.set(party.id,input);
        input.addEventListener('input',updateScenarioStatus);
        const remove=html('button',{class:'party-remove',type:'button','aria-label':`Supprimer ${party.name}`,title:electionParties.length<=2?'Au moins deux partis sont nécessaires':`Supprimer ${party.short}`},row);
        remove.disabled=electionParties.length<=2;
        const icon=el('svg',{viewBox:'0 0 24 24','aria-hidden':'true'},remove);el('path',{d:'M4 6h16M9 6V4h6v2M6 6l1 14h10l1-14M10 10v6m4-6v6'},icon);
        remove.addEventListener('click',()=>removeElectionParty(party.id));
      }
      document.getElementById('party-count').textContent=electionParties.length+' partis';
    }
    renderPartyInputs();

    const affinityHeader=html('tr',{},document.getElementById('affinity-head'));html('th',{},affinityHeader,'Parti');
    for(const category of electionConfig.geographic_model.categories)html('th',{title:category.label},affinityHeader,category.label);
    for(const party of electionParties){
      const row=html('tr',{},document.getElementById('affinity-inputs'));html('th',{title:party.name},row,party.affinity_table_label||party.short);
      const inputs=new Map();for(const category of electionConfig.geographic_model.categories){const cell=html('td',{},row),input=html('input',{id:`affinity-${party.id}-${category.id}`,type:'number',min:0,step:'any','aria-label':`${party.name}, ${category.label}`},cell);inputs.set(category.id,input);input.addEventListener('input',updateScenarioStatus);}affinityInputs.set(party.id,inputs);
    }
    const provinceHeader=html('tr',{},document.getElementById('province-affinity-head'));html('th',{},provinceHeader,'Parti');
    for(const p of electionConfig.province_model.categories)html('th',{},provinceHeader,p.label);
    for(const party of electionParties){const row=html('tr',{},document.getElementById('province-affinity-inputs'));html('th',{title:party.name},row,party.affinity_table_label||party.short);const inputs=new Map();for(const p of electionConfig.province_model.categories){const cell=html('td',{},row),input=html('input',{id:`province-affinity-${party.id}-${p.id}`,type:'number',min:0,step:'any','aria-label':`${party.name}, ${p.label}`},cell);inputs.set(p.id,input);input.addEventListener('input',updateScenarioStatus);}provinceAffinityInputs.set(party.id,inputs);}
    function fillProvinceAffinities(value){for(const [party,inputs] of provinceAffinityInputs)for(const [province,input] of inputs)input.value=value?.[party]?.[province]??electionConfig.province_model.affinities[party][province];}
    document.getElementById('reset-province-affinities').addEventListener('click',()=>{fillProvinceAffinities(electionConfig.province_model.affinities);updateScenarioStatus();});
    document.getElementById('neutral-affinities-note').textContent=electionConfig.geographic_model.neutral_parties_note;
    function fillAffinities(value){for(const [party,inputs] of affinityInputs)for(const [category,input] of inputs)input.value=value[party]?.[category]??electionConfig.geographic_model.affinities[party][category];}
    document.getElementById('reset-affinities').addEventListener('click',()=>{fillAffinities(electionConfig.geographic_model.affinities);updateScenarioStatus();});
    function readScenario(){const raw=String(document.getElementById('election-seed').value??'').trim();return {participation_mode:'random',shares:Object.fromEntries([...shareInputs].map(([id,n])=>[id,Number(n.value)])),totalVotes:Number(document.getElementById('total-votes').value),seed:raw===''?null:Number(raw),poll:{scores:Object.fromEntries([...shareInputs].map(([id,n])=>[id,Number(n.value)])),sampleSize:Number(document.getElementById('poll-sample-size').value),D:String(document.getElementById('poll-precision').value).trim()===''?NaN:Number(document.getElementById('poll-precision').value)},provinceAffinities:Object.fromEntries([...provinceAffinityInputs].map(([id,inputs])=>[id,Object.fromEntries([...inputs].map(([province,input])=>[province,Number(input.value)]))])),affinities:Object.fromEntries([...affinityInputs].map(([id,inputs])=>[id,Object.fromEntries([...inputs].map(([category,input])=>[category,Number(input.value)]))]))};}
    function fillScenario(value){for(const [id,input] of shareInputs)input.value=(value.poll?.scores||value.shares)[id]??0;document.getElementById('poll-sample-size').value=value.poll?.sampleSize??1000;document.getElementById('poll-precision').value=value.poll?.D??300;document.getElementById('total-votes').value=value.totalVotes??electionConfig.default_total_votes;document.getElementById('election-seed').value=value.seed??'';fillAffinities(value.affinities||electionConfig.geographic_model.affinities);fillProvinceAffinities(value.provinceAffinities);updateScenarioStatus();}
    function updateScenarioStatus(){
      const total=[...shareInputs.values()].reduce((sum,input)=>sum+Number(input.value||0),0),valid=Number.isFinite(total)&&total>0;
      document.getElementById('share-total').textContent=percentFormat.format(total)+' %';document.getElementById('share-total').closest('.share-total').classList.toggle('is-invalid',!valid);
      document.getElementById('scenario-status').textContent='Sondage modifié';
      const composition=document.getElementById('poll-composition');composition.replaceChildren();if(valid)for(const party of electionParties){const score=Number(shareInputs.get(party.id)?.value||0);if(score>0)html('i',{style:'width:'+(score/total*100)+'%;background:'+party.color},composition);}
      document.getElementById('poll-total-note').hidden=valid&&Math.abs(total-100)<.005;
      saveElectionDraft();
    }
    for(const id of ['total-votes','election-seed','poll-sample-size','poll-precision'])document.getElementById(id).addEventListener('input',updateScenarioStatus);
    function showElectionError(message){
      if(message){showSidebarResults(false);setPanelOpen(true);}
      const box=document.getElementById('election-error');
      box.hidden=!message;box.textContent=message||'';
      if(message){
        setPanelOpen(true);scenario.open=true;
        if(!electionResult&&!document.getElementById('sidebar-results').hidden)document.getElementById('sidebar-state').textContent='Calcul interrompu';
      }
    }
    document.getElementById('normalize-shares').addEventListener('click',()=>{try{const values=[...shareInputs.values()].map(n=>Number(n.value));const normalized=electionEngine.targetTotals(values,10000);[...shareInputs.values()].forEach((n,i)=>n.value=(normalized[i]/100).toFixed(2));updateScenarioStatus();showElectionError('');}catch(error){showElectionError(error.message);}});
    document.getElementById('reset-election').addEventListener('click',resetElectionSettings);
    document.getElementById('election-form').addEventListener('submit',e=>{e.preventDefault();if(!isMunicipalMode())runElection();});
    mapMode.value='winner';
    document.getElementById('rurality-max-label').textContent=`${electionConfig.rurality_nomenclature.general[electionConfig.rurality_rules.maximum_stage]} (${electionConfig.rurality_rules.maximum_stage})`;
    document.getElementById('rurality-min-label').textContent=`${electionConfig.rurality_nomenclature.general[0]} (0)`;
    document.getElementById('rurality-color-scale').setAttribute('style',`background:linear-gradient(90deg,${Array.from({length:electionConfig.rurality_rules.maximum_stage+1},(_,i)=>ruralityDisplayColor(i)).join(',')})`);
    mapMode.addEventListener('change',()=>{hideElectionTooltip();tooltipFeature=null;refreshElectionColors();document.getElementById('rurality-legend').hidden=mapMode.value!=='rurality';document.getElementById('rurality-note').hidden=mapMode.value!=='rurality';});
    function ruralColor(r,stage){const colors=[[106,143,175],[223,202,133],[168,189,121],[130,166,99],[98,142,81],[72,114,67],[49,82,59]],s=Number.isFinite(stage)?Math.min(6,Math.max(0,stage)):Math.min(6,Math.max(0,r*6)),lo=Math.floor(s),hi=Math.ceil(s),t=s-lo;return `rgb(${colors[lo].map((v,i)=>Math.round(v*(1-t)+colors[hi][i]*t)).join(',')})`;}
    function ruralityDisplayColor(stage){return `rgb(${ruralColor(0,stage).match(/\d+/g).map(Number).map(v=>Math.round(255*.57+v*.43)).join(',')})`;}
    function municipalOverviewStage(id,fallback){return municipalRurality.summaries[id]?.mean_stage_area??fallback;}
    function electoralTint(votes,total,winningParty,parties=isMunicipalMode()?municipalVoteEngine.PARTIES:electionParties){
      if(!total)return {fill:'#e4e9e4',partyId:'',margin:0};
      let winner=typeof winningParty==='number'?winningParty:parties.findIndex(p=>p.id===winningParty);
      if(!Number.isInteger(winner)||winner<0||winner>=parties.length){winner=0;for(let j=1;j<votes.length;j++)if(votes[j]>votes[winner])winner=j;}
      let runnerUp=0;for(let j=0;j<votes.length;j++)if(j!==winner)runnerUp=Math.max(runnerUp,votes[j]);
      const margin=Math.max(0,(votes[winner]-runnerUp)/total),strength=.24+.76*Math.min(1,margin/.5),color=parties[winner].color;
      const fill='#'+[1,3,5].map(i=>Math.round(255*(1-strength)+parseInt(color.slice(i,i+2),16)*strength).toString(16).padStart(2,'0')).join('');
      return {fill,partyId:parties[winner].id,margin};
    }
    let municipalPaint=null;
    function refreshElectionColors(){
      if(activeCountry!=='edgarville')return;
      renderProvincialSeatMarkers();
      if(isMunicipalMode()){
        const colorMode=mapMode.value,firstProvince=subdivisionLayer.firstElementChild;
        if(municipalPaint&&municipalPaint.result===municipalVoteResult&&municipalPaint.colorMode===colorMode&&municipalPaint.firstProvince===firstProvince)return;
        municipalPaint={result:municipalVoteResult,colorMode,firstProvince};
        for(const layer of [districtsLayer,cantonsLayer,subdivisionLayer])for(const path of layer.children){
          const feature=cantonLookup.get(path.dataset.featureId)||districtLookup.get(path.dataset.featureId)||provinceLookup.get(path.dataset.featureId);
          const row=feature&&municipalContest(feature),color=mapMode.value==='rurality'?ruralityDisplayColor(municipalOverviewStage(feature?.id,feature?.properties.rurality_stage??0)):row?electoralTint(row.votes,row.total_votes,row.winner,row.parties).fill:'#e4e9e4';
          path.setAttribute('style',mapMode.value==='neutral'?'':`fill:${color};fill-opacity:1`);
        }
        document.getElementById('margin-legend').hidden=true;scheduleMapPreview();return;
      }
      municipalPaint=null;
      if(!electionResult)return;
      if(paintedResult===electionResult&&paintedMode===districtMode&&paintedColorMode===mapMode.value&&paintedProvinceCount===subdivisionLayer.children.length)return;
      paintedResult=electionResult;paintedMode=districtMode;paintedColorMode=mapMode.value;paintedProvinceCount=subdivisionLayer.children.length;
      for(const path of districtsLayer.children){const r=localResults.get(path.dataset.featureId);if(!r)continue;const color=mapMode.value==='rurality'?ruralityDisplayColor(municipalOverviewStage(r.id,r.profile.rurality_stage)):electoralTint(r.votes,r.total_votes,r.winner).fill;path.setAttribute('style',mapMode.value==='neutral'?'':`fill:${color};fill-opacity:1`);}
      for(const path of cantonsLayer.children){const r=cantonResults.get(path.dataset.featureId);if(!r)continue;const color=mapMode.value==='rurality'?ruralityDisplayColor(municipalOverviewStage(r.id,r.profile.rurality_stage)):electoralTint(r.votes,r.total_votes,r.winner).fill;path.setAttribute('style',mapMode.value==='neutral'?'':`fill:${color};fill-opacity:1`);}
      for(const path of subdivisionLayer.children){const r=provincialResults.get(path.dataset.featureId);if(!r)continue;const members=electionResult.districts.filter(d=>d.province_id===r.id),total=members.reduce((s,d)=>s+d.population,0)||1,stage=members.reduce((s,d)=>s+d.profile.rurality_stage*d.population,0)/total;const color=mapMode.value==='rurality'?ruralityDisplayColor(municipalOverviewStage(r.id,stage)):electoralTint(r.votes,r.total_votes,r.winner).fill;path.setAttribute('style',districtMode||mapMode.value==='neutral'?'':`fill:${color};fill-opacity:1`);}
      document.getElementById('margin-legend').hidden=mapMode.value!=='winner';
      document.getElementById('rurality-legend').hidden=mapMode.value!=='rurality';
      scheduleMapPreview();
    }
    onMapViewUpdate=refreshElectionColors;
    let proportionalTooltipEvent=null;
    const proportionalBlockRows=new WeakMap();
    function proportionalBoundaryTie(result,counts){
      if(!result.votes)return false;
      for(let i=0;i<counts.length;i++)if(counts[i]>0&&result.votes[i]>0)for(let j=0;j<counts.length;j++)if(i!==j&&result.votes[j]>0&&result.votes[i]*(counts[j]+1)===result.votes[j]*counts[i])return true;
      return false;
    }
    function proportionalSeatInfo(result){
      const counts=result.total_seats??result.proportional_seats??result.list_seats,quota=result.list_seat_count??result.seat_count;if(!Array.isArray(counts)||quota===0)return null;
      const globalReporting=electionResult?.reporting,reporting=result.reporting??globalReporting;
      let definitive=!reporting||reporting.complete===true;
      if(definitive&&globalReporting&&!globalReporting.complete&&proportionalBoundaryTie(result,counts))definitive=false;
      const pending=result.seats_pending===true||result.proportional_pending===true||reporting?.pending===true,status=pending?'pending':definitive?'final':'provisional',proportional=!Array.isArray(result.total_seats),label=proportional?'Sièges proportionnels':'Total des sièges';
      return {counts,status,proportional,label:`${label} ${pending?'en attente':definitive?'définitifs':'provisoires'}`};
    }
    function appendProportionalSeatBadge(parent,info,index){
      if(!info)return;const count=Math.max(0,info.counts[index]||0),noun=`${count===1?'siège':'sièges'}${info.proportional?(count===1?' proportionnel':' proportionnels'):''}`,label=info.status==='pending'?`${noun} en attente`:`${noun} ${info.status==='final'?(count===1?'définitif':'définitifs'):(count===1?'provisoire':'provisoires')}`,title=`${count} ${label}`;
      html('span',{class:'vote-row-seats','data-seat-status':info.status,'data-seat-count':count,title,'aria-label':title},parent,numberFormatter.format(count));
    }
    function nationalTallyVotes(result){
      return {votes:result?.national.votes??electionParties.map(()=>0),total_votes:result?.total_votes??0,reporting:result?.reporting,total_seats:result?.seats.total??electionParties.map(()=>0),seats_pending:!result||Boolean(result.reporting&&!result.reporting.complete&&!result.total_votes)};
    }
    function proportionalBlockFeature(id,label,count,method){
      return {id:'seat-block-'+id,properties:{layer:'proportional_blocks',name:label,seat_block:id,seat_count:count,seat_method:method}};
    }
    function proportionalBlockResult(feature){
      if(!electionResult)return null;const p=feature.properties,id=p.seat_block;if(id.startsWith('foreign-'))return electionResult.foreign_results?.find(r=>r.id===id);
      let blocks=proportionalBlockRows.get(electionResult);if(!blocks){blocks=new Map();proportionalBlockRows.set(electionResult,blocks);}if(!blocks.has(id))blocks.set(id,{id:feature.id,votes:electionResult.national.votes,total_votes:electionResult.total_votes,list_seats:electionResult.seats[id]||electionParties.map(()=>0),list_seat_count:p.seat_count,reporting:electionResult.reporting,proportional_scope:'national'});return blocks.get(id);
    }
    function bindProportionalBlockTooltip(group,feature){
      group.setAttribute('pointer-events','all');group.setAttribute('data-proportional-block',feature.properties.seat_block);group.addEventListener('pointerover',event=>showElectionTooltip(feature,event));group.addEventListener('pointermove',event=>showElectionTooltip(feature,event));group.addEventListener('pointerleave',hideElectionTooltip);group.addEventListener('pointerdown',hideElectionTooltip);
    }
    function refreshProportionalTooltip(){if(!tooltip.hidden&&tooltipFeature&&proportionalTooltipEvent)queueElectionTooltip(tooltipFeature,proportionalTooltipEvent);}

    function appendVotes(parent,result,options={}){
      const parties=options.parties??result.parties??electionParties;
      if(result.level==='municipal'&&!parties.length){html('p',{class:'vote-count-note'},parent,'Aucune candidature déclarée dans cette commune.');}
      if(result.metropolitan_city_id&&result.reporting)html('p',{class:'vote-count-note'},parent,`${result.reporting.reported_units} / ${result.reporting.expected_units} bureaux dépouillés`);
      if(result.reporting?.pending){html('p',{class:'vote-count-note'},parent,'En attente du dépouillement.');return;}
      const seatInfo='seatInfo' in options?options.seatInfo:proportionalSeatInfo(result);if(seatInfo)html('div',{class:'vote-seat-status','data-seat-status':seatInfo.status},parent,seatInfo.label);
      const list=html('div',{class:'vote-list'},parent),order=result.votes.map((_,i)=>i).sort((a,b)=>result.votes[b]-result.votes[a]||a-b);
      for(const i of order){
        const party=parties[i],share=result.total_votes?result.votes[i]/result.total_votes*100:0,row=html('div',{class:'vote-row','data-party-id':party.id,title:`${party.name} : ${numberFormatter.format(result.votes[i])} voix`},list);
        const label=html('div',{class:'vote-row-label',title:party.name},row);colorChip(label,party);html('span',{},label,party.short);
        const totals=html('div',{class:'vote-row-totals'},row);appendProportionalSeatBadge(totals,seatInfo,i);html('span',{class:'vote-row-count','aria-label':`${numberFormatter.format(result.votes[i])} voix`},totals,numberFormatter.format(result.votes[i]));html('span',{class:'vote-row-percent',style:`color:${party.color}`},totals,`${percentFormat.format(share)} %`);
        const track=html('div',{class:'vote-row-track','aria-hidden':'true'},row);html('i',{class:'vote-row-bar',style:`width:${share}%;background:${party.color}`},track);
      }
      html('div',{class:'vote-count-note'},parent,`${numberFormatter.format(result.total_votes)} voix exprimées`);
      if(result.landscape)html('div',{class:'vote-count-note'},parent,'Candidatures permanentes · scrutin en attente');
      if(result.reporting&&!result.reporting.complete)html('div',{class:'vote-count-note'},parent,`${percentFormat.format(result.reporting.counted_percent||0)} % des voix de ce territoire dépouillées · résultats partiels`);
    }
    function appendMiniMap(parent,feature,result){
      const mini=el('svg',{class:'tooltip-map',role:'img','aria-label':feature.properties.name},parent),polys=feature.geometry.type==='Polygon'?[feature.geometry.coordinates]:feature.geometry.coordinates,points=polys.flat(2).map(project),xs=points.map(p=>p[0]),ys=points.map(p=>p[1]),x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys),pad=Math.max(Math.max(x1-x0,y1-y0)*.12,.08);
      mini.setAttribute('viewBox',`${x0-pad} ${y0-pad} ${x1-x0+2*pad} ${y1-y0+2*pad}`);
      el('path',{d:polygonPath(country.geometry),fill:'#e2e9e0',stroke:'#bdcdbd','stroke-width':.6,'vector-effect':'non-scaling-stroke'},mini);
      el('path',{d:polygonPath(feature.geometry),fill:electoralTint(result.votes,result.total_votes,result.winner).fill,'fill-opacity':1,stroke:'#59745c','stroke-width':1,'vector-effect':'non-scaling-stroke','fill-rule':'evenodd'},mini);
      for(const lake of lakes)el('path',{d:polygonPath(lake.geometry),fill:lake.properties.fill,stroke:'none'},mini);
    }
    function municipalContest(feature){
      if(!feature||!municipalLandscape)return null;
      if(feature.properties.layer==='communes'||feature.properties.metropolitan)return municipalVoteRows.get(feature.id)||municipalLandscape.get(feature.id);
      if(feature.properties.metropolitan_city_id)return municipalVoteRows.get(feature.properties.metropolitan_city_id)||municipalLandscape.get(feature.properties.metropolitan_city_id);
      return municipalVoteTerritories.get(feature.id)||null;
    }
    function appendMunicipalContest(parent,result){
      const description=result.level==='municipal'?`${numberFormatter.format(result.population)} habitants · ${municipalRurality.rules.labels[result.rurality_stage]} · ${result.parties.length} candidature${result.parties.length>1?'s':''}`:`${numberFormatter.format(result.population)} habitants · voix municipales agrégées`;
      html('div',{class:'municipal-contest-meta'},parent,description);
      html('div',{class:'municipal-contest-meta'},parent,result.governance?.label||'Somme des voix municipales des communes de ce territoire');appendVotes(parent,result);
    }
    function featureResult(feature){if(isMunicipalMode())return municipalContest(feature);if(feature.properties.layer==='proportional_blocks')return proportionalBlockResult(feature);if(feature.properties.layer==='foreign_countries')return electionResult?.foreign_results?.find(r=>r.feature_id===feature.id);return feature.properties.layer==='communes'?window.EdgarvilleMunicipalElections?.get(feature.id):feature.properties.layer==='cantons'?cantonResults.get(feature.id):feature.properties.layer==='districts'?localResults.get(feature.id):provincialResults.get(feature.id);}
    function profileText(result){
      if(!result.profile)return '';const p=result.profile;
      if(p.profile_scope==='commune_summary')return `Somme des ${p.commune_count} communes entières ou partielles · ${p.profile_label} · stade moyen ${percentFormat.format(p.mean_rurality_stage)}`;
      if(p.profile_scope==='canton_summary')return `Somme des ${p.canton_count} cantons · ${p.profile_label} · stade moyen ${percentFormat.format(p.mean_rurality_stage)}`;
      let text=profileLabel(p);if(Number.isInteger(p.rurality_stage))text+=` · stade ${p.rurality_stage}`;
      if(p.profile_scope==='canton'){
        if(p.urban_pole_hops>0)text+=p.origin_pole_level==='metropolitan_district'?` · ${p.urban_pole_hops} étapes depuis Edgarville centre`:` · ${p.urban_pole_hops} canton${p.urban_pole_hops>1?'s':''} du pôle ${p.origin_pole_name||p.origin_pole_number}`;
        else if(!p.land_connected_to_urban_pole)text+=' · sans liaison terrestre à un pôle urbain';
        else if(p.coastal_urban_exception)text+=' · littoral urbain';
      }else if(p.metro_distance_hops>0)text+=` · ${p.metro_distance_hops} circonscription${p.metro_distance_hops>1?'s':''} du centre`;
      return text;
    }
    let tooltipFrame=null,pendingTooltip=null,tooltipFeature=null,tooltipResult=null,tooltipBox=null;
    let resolveMunicipalityTooltip=()=>false,moveMunicipalityTooltip=()=>false,cancelMunicipalityTooltip=()=>{};
    function hideElectionTooltip(){cancelMunicipalityTooltip();if(!tooltip.hidden)tooltip.hidden=true;tooltipBox=null;pendingTooltip=null;if(tooltipFrame!==null){cancelMapFrame(tooltipFrame);tooltipFrame=null;}}
    function flushElectionTooltip(){
      if(activeCountry!=='edgarville'){hideElectionTooltip();return;}
      tooltipFrame=null;const pending=pendingTooltip;pendingTooltip=null;
      if(mapPresentation!=='political'||!pending||(!isMunicipalMode()&&(!electionResult||electionBusy))||mapInteractionActive||viewport.classList.contains('dragging')||!document.getElementById('communes-dialog').hidden)return;
      const {feature,event}=pending,r=featureResult(feature),isCommune=feature.properties.layer==='communes';if(!r&&!isCommune)return;
      if(tooltipFeature!==feature||(isCommune?tooltipResult?.votes!==r?.votes:tooltipResult!==r)){
        tooltip.replaceChildren();tooltip.setAttribute('data-territory-id',feature.id);tooltip.setAttribute('data-territory-level',feature.properties.layer);
        const p=feature.properties;
        let title=p.name;
        if(p.layer==='districts')title=p.name;
        if(p.layer==='communes'&&!p.is_canton_capital&&!isMunicipalMode())title=`Commune ${p.number}`;
        if(isMunicipalMode()&&r)title=r.name;
        html('h4',{},tooltip,title);
        if(isMunicipalMode()){
          if(r)appendMunicipalContest(tooltip,r);
        }else if(p.layer==='proportional_blocks'){
          html('div',{class:'tooltip-meta'},tooltip,p.seat_method);appendVotes(tooltip,r);
        }else if(p.layer==='foreign_countries'){
          html('div',{class:'tooltip-meta'},tooltip,`${numberFormatter.format(r.registered)} inscrits edgarvillois · ${r.seat_count} sièges à l’étranger`);
          appendVotes(tooltip,r);
          html('div',{class:'vote-count-note'},tooltip,r.list_seats?.map((s,i)=>s?`${electionParties[i].short} : ${s} siège${s>1?'s':''}`:null).filter(Boolean).join(' · ')||'Sièges encore non attribués');
        }else if(isCommune){
          const canton=cantonLookup.get(feature.properties.canton_id);
          html('div',{class:'tooltip-meta'},tooltip,[canton?.properties.name,feature.properties.rurality_label].filter(Boolean).join(' · '));
          if(r)appendVotes(tooltip,r);else html('p',{class:'vote-count-note'},tooltip,'Répartition communale en cours…');
        }else{
          html('div',{class:'tooltip-meta'},tooltip,feature.properties.layer==='cantons'?`${feature.properties.district_name} · ${profileText(r)}`:feature.properties.layer==='districts'?`${feature.properties.electoral_region_name} · ${profileText(r)}`:`${r.list_seat_count} siège${r.list_seat_count>1?'s':''} de liste · ${r.districts.length} circonscription${r.districts.length>1?'s':''}`);appendMiniMap(tooltip,feature,r);appendVotes(tooltip,r);
        }
        tooltipFeature=feature;tooltipResult=r;tooltipBox=null;
        const communalSummary=municipalRurality.summaries[feature.id];
        if(mapMode.value==='rurality'&&communalSummary)html('div',{class:'tooltip-meta'},tooltip,'Communes : '+communalSummary.counts.map((n,i)=>n?`${n} ${municipalRurality.rules.labels[i]}`:null).filter(Boolean).join(' · '));
      }
      tooltip.hidden=false;
      if(!tooltipBox)tooltipBox={rect:viewport.getBoundingClientRect(),w:tooltip.offsetWidth||320,h:tooltip.offsetHeight||510};
      const {rect,w,h}=tooltipBox,x=Math.max(rect.left+8,Math.min(event.clientX+17,rect.left+rect.width-w-8)),y=Math.max(rect.top+8,Math.min(event.clientY+12,rect.top+rect.height-h-8));
      setMapAttribute(tooltip,'style',`left:0;top:0;transform:translate3d(${x}px,${y}px,0)`);
    }
    function queueElectionTooltip(feature,event){
      if(activeCountry!=='edgarville')return;
      if(mapInteractionActive||viewport.classList.contains('dragging'))return;
      proportionalTooltipEvent={clientX:event.clientX,clientY:event.clientY};pendingTooltip={feature,event:{clientX:event.clientX,clientY:event.clientY}};
      if(!nativeMapFrame){flushElectionTooltip();return;}if(tooltipFrame===null)tooltipFrame=nativeMapFrame(flushElectionTooltip);
    }
    function showElectionTooltip(feature,event){if(activeCountry!=='edgarville')return;if(mapPresentation!=='political'||mapInteractionActive||viewport.classList.contains('dragging'))return;if(!resolveMunicipalityTooltip(feature,event))queueElectionTooltip(feature,event);}
    function positionElectionTooltip(event){if(moveMunicipalityTooltip(event))return;const feature=pendingTooltip?.feature||tooltipFeature;if(feature)showElectionTooltip(feature,event);}
    onMapNavigationStart=hideElectionTooltip;
    for(const layer of [districtsLayer,subdivisionLayer,cantonsLayer]){
      // Les provinces sont créées après l'initialisation du module : délégation.
      layer.addEventListener('pointerover',e=>{const node=e.target.closest?.('[data-feature-id]'),feature=node&&(cantonLookup.get(node.dataset.featureId)||districtLookup.get(node.dataset.featureId)||provinceLookup.get(node.dataset.featureId));if(feature)showElectionTooltip(feature,e);});
      layer.addEventListener('pointermove',e=>{if(!tooltip.hidden||pendingTooltip)positionElectionTooltip(e);});layer.addEventListener('pointerleave',hideElectionTooltip);layer.addEventListener('pointerdown',hideElectionTooltip);
    }
    viewport.addEventListener('wheel',hideElectionTooltip);
    for(const path of neighborLayer.children)if(path.dataset.featureId==='exandria'){
      const feature=neighbors.find(f=>f.id==='exandria');path.setAttribute('pointer-events','visiblePainted');
      path.addEventListener('pointerover',event=>showElectionTooltip(feature,event));path.addEventListener('pointermove',event=>showElectionTooltip(feature,event));path.addEventListener('pointerleave',hideElectionTooltip);path.addEventListener('pointerdown',hideElectionTooltip);
    }
    onCardSelection=feature=>{
      if(isMunicipalMode()){
        const box=document.getElementById('card-election-results'),row=municipalContest(feature);box.replaceChildren();box.hidden=!row;
        if(row){html('h3',{},box,row.landscape?'Candidatures municipales':'Résultats municipaux');appendMunicipalContest(box,row);}return;
      }
      const box=document.getElementById('card-election-results'),r=electionBusy?null:featureResult(feature);box.replaceChildren();box.hidden=!r;if(!r)return;
      html('h3',{},box,'Résultat électoral');html('div',{class:'territorial-profile'},box,r.profile?profileText(r):`${r.list_seat_count} siège${r.list_seat_count>1?'s':''} de liste provinciale`);appendVotes(box,r);
      if(!r.profile)appendProvincialSeats(box,r);
      if(!r.profile)html('div',{class:'vote-count-note'},box,r.list_seats.map((s,i)=>s?`${electionParties[i].short} : ${s}`:null).filter(Boolean).join(' · ')||(r.reporting?'Sièges encore non attribués':'Aucun siège de liste provincial'));
    };
    function rememberElection(country,config,parties,seats){
      if(!seats?.total||seats.status==='provisional'||seats.status==='pending')return;
      const groups=config.hemicycle_order.map(id=>{
        const i=parties.findIndex(p=>p.id===id),p=parties[i];
        return p&&{name:p.name||p.short,color:p.color,seats:seats.total[i]};
      }).filter(g=>g&&g.seats>0);
      if(groups.reduce((sum,g)=>sum+g.seats,0)!==config.assembly_size)return;
      const day=window.MapCalendar.dateAt().toISOString().slice(0,10);
      try{localStorage.setItem('ecalyptos-assembly-'+country,JSON.stringify({day,size:config.assembly_size,groups}));}catch{}
    }
    window.codexElection=country=>{
      try{return JSON.parse(localStorage.getItem('ecalyptos-assembly-'+country));}catch{return null;}
    };
    function renderParliament(){
      if(window.codexLive&&electionResult?.reporting?.complete!==false)rememberElection('edgarville',electionConfig,electionParties,electionResult?.seats);
      const chart=document.getElementById('parliament-chart'),geometry=electionConfig.hemicycle;chart.replaceChildren();el('title',{},chart).textContent='Diète edgarvilloise · 397 sièges';el('desc',{},chart).textContent=`Géométrie produite par ${geometry.implementation}. Majorité absolue : 199 sièges.`;
      let index=0;
      for(const id of electionConfig.hemicycle_order){const p=partyIndex.get(id),party=electionParties[p],count=electionResult.seats.total[p];for(let s=0;s<count;s++){const [x,y]=geometry.seats[index++],circle=el('circle',{cx:(geometry.margin+geometry.canvas_size*x).toFixed(2),cy:(geometry.margin+geometry.canvas_size*(1-y)).toFixed(2),r:(geometry.radius*geometry.canvas_size).toFixed(2),fill:party.color,'data-party-id':id},chart);el('title',{},circle).textContent=`${party.name} · ${count} sièges`;}}
      while(index<geometry.seats.length){const [x,y]=geometry.seats[index++],circle=el('circle',{cx:(geometry.margin+geometry.canvas_size*x).toFixed(2),cy:(geometry.margin+geometry.canvas_size*(1-y)).toFixed(2),r:(geometry.radius*geometry.canvas_size).toFixed(2),fill:'#d9dfd8','data-party-id':'unassigned'},chart);el('title',{},circle).textContent='Siège non attribué · en attente des résultats';}
      el('text',{x:180,y:173,'text-anchor':'middle','font-family':'Georgia,serif','font-size':30,fill:'#294934'},chart).textContent=String(electionConfig.assembly_size);
    }
    function renderSquares(id,counts){const root=document.getElementById(id);root.replaceChildren();for(const partyId of electionConfig.hemicycle_order){const i=partyIndex.get(partyId),party=electionParties[i];for(let s=0;s<counts[i];s++)html('i',{class:'seat-square',style:`background:${party.color}`,title:`${party.name} · ${counts[i]} sièges`,'aria-label':party.name},root);}}
    const sumSeats=a=>a.reduce((s,v)=>s+v,0);
    function renderElection(){
      renderParliament();const result=electionResult,seats=result.seats,body=document.getElementById('seat-results');body.replaceChildren();
      const order=electionParties.map((_,i)=>i).sort((a,b)=>seats.total[b]-seats.total[a]||a-b);
      for(const i of order){const p=electionParties[i],row=html('tr',{},body),name=html('td',{title:p.name},row),badge=html('span',{class:'party-table-badge'},name);colorChip(badge,p);html('span',{},badge,p.short);for(const value of [percentFormat.format(result.national.percentages[i]),seats.districts[i],seats.provincial[i],seats.national50[i],seats.national40[i],seats.foreign?.[i]??0,seats.total[i]])html('td',{},row,String(value));}
      document.getElementById('national-vote-total').textContent=`${numberFormatter.format(result.total_votes)} voix`;
      document.getElementById('draw-seed-summary').textContent=`Ajustement : ${result.adjustment.iterations} itérations · Graine : ${result.parameters.seed} · ${result.parameters.seed_mode==='fixed'?'variations reproductibles':'nouvelle graine géographique'}`;
      const leader=order[0],needed=Math.max(0,199-seats.total[leader]);document.getElementById('leading-party').textContent=`${electionParties[leader].name} : ${seats.total[leader]} sièges. ${needed?`Il lui manque ${needed} siège${needed>1?'s':''} pour la majorité absolue.`:'Majorité absolue obtenue.'}`;
      document.getElementById('election-integrity').textContent=result.reporting?.active?'Résultats provisoires':Object.values(result.checks).every(Boolean)?'Agrégations vérifiées':'Vérifier les voix';
      const totals=[sumSeats(seats.districts),sumSeats(seats.provincial),sumSeats(seats.national50),sumSeats(seats.national40),sumSeats(seats.foreign||electionParties.map(()=>0)),seats.total_count];totals.forEach((n,i)=>document.getElementById('seat-footer-'+i).textContent=String(n));document.getElementById('seat-footer-percent').textContent=result.total_votes?'100':'—';
      renderSquares('national-50',seats.national50);renderSquares('national-40',seats.national40);
      const foreignBody=document.getElementById('foreign-seat-results');foreignBody.replaceChildren();for(const r of result.foreign_results||[]){const tr=html('tr',{},foreignBody);for(const value of [r.name,numberFormatter.format(r.registered),numberFormatter.format(r.total_votes),r.seat_count,r.list_seats.map((s,i)=>s?`${electionParties[i].short} ${s}`:null).filter(Boolean).join(' · ')||'En attente'])html('td',{},tr,String(value));}
      const provinceBody=document.getElementById('province-seat-results');provinceBody.replaceChildren();for(const p of result.provinces){const tr=html('tr',{},provinceBody);html('td',{},tr,p.name);html('td',{},tr,String(p.list_seat_count));html('td',{},tr,p.list_seats.map((s,i)=>s?`${electionParties[i].short} ${s}`:null).filter(Boolean).join(' · ')||'—');}
      if(result.reporting?.active){document.getElementById('draw-seed-summary').textContent='Soirée électorale · résultats partiels';document.getElementById('leading-party').textContent=result.total_votes?`${electionParties[leader].name} : ${seats.total[leader]} sièges provisoires. ${result.reporting.unassigned_seats} sièges encore non attribués.`:'En attente des premiers résultats.';}
      DATA.election_simulation={...result,parties:electionParties,rurality_rules:electionConfig.rurality_rules,rurality_nomenclature:electionConfig.rurality_nomenclature,geographic_model:{...electionConfig.geographic_model,affinities:result.parameters.affinities},province_model:{...electionConfig.province_model,affinities:result.parameters.provinceAffinities},hemicycle_source:electionConfig.hemicycle.source};
      refreshElectionColors();if(selectedProvinceId){const feature=cantonLookup.get(selectedProvinceId)||districtLookup.get(selectedProvinceId)||provinceLookup.get(selectedProvinceId);if(feature)onCardSelection(feature);}
      afterElectionPresentation(result);
    }
    function presentElectionResult(next){displayParticipation('edgarville',next.parameters?.participation,next.registered??next.population,next.parameters?.totalVotes??next.expected_votes??next.total_votes);electionResult=next;localResults=new Map(next.districts.map(r=>[r.id,r]));cantonResults=new Map(next.cantons.map(r=>[r.id,r]));provincialResults=new Map(next.provinces.map(r=>[r.id,r]));onElectionResultsChanged(next);renderElection();refreshProportionalTooltip();return next;}
    function applyElectionResult(next,keepOpen=false){showElectionError('');presentElectionResult(next);document.getElementById('scenario-status').textContent='Scénario appliqué · résultats ci-dessous';if(!keepOpen){scenario.open=false;panel.scrollTop=0;}try{const p=next.parameters;window.localStorage?.setItem('edgarville-election-v2',JSON.stringify({...p,shares:p.poll?.scores||p.shares,poll:EdgarvillePoll.publicParameters(p.poll),affinity_revision:electionConfig.geographic_model.affinity_revision,seed:p.seed_mode==='fixed'?p.seed:null}));}catch(_){}return next;}
    function runElection(keepOpen=false,override=null){try{const input=override||readScenario();if(window.EdgarvilleSynchronousElections===true){const prepared=prepareElectionInput(input);onElectionCalculationStart(input);const full=electionEngine.simulate(DATA,electionConfig,prepared.input);if(prepared.poll){full.parameters.poll=prepared.poll;full.parameters.seed_mode=prepared.poll.seed_mode;}return applyElectionResult(prepareElectionPresentation(full),keepOpen);}if(!requestElectionRun)throw new Error('Le moteur de simulation est en cours de préparation.');electionReady=requestElectionRun(input,keepOpen);return electionReady;}catch(error){showElectionError(error.message);return null;}}
    const profileBody=document.getElementById('district-profile-results');
    for(const p of electionConfig.profiles){
      const tr=html('tr',{},profileBody),cell=html('td',{},tr),button=html('button',{type:'button'},cell,districtLookup.get(p.district_id)?.properties.name||String(p.province_number??p.number));
      button.addEventListener('click',()=>{setDistrictMode(true);const feature=districtLookup.get(p.district_id);showProvince(feature);focusRegion(feature);if((window.innerWidth||1280)<801)setPanelOpen(false);});
      html('td',{},tr,profileLabel(p));html('td',{},tr,['canton_summary','commune_summary'].includes(p.profile_scope)?percentFormat.format(p.mean_rurality_stage):String(p.rurality_stage));html('td',{},tr,p.metro_distance_hops===null?'—':String(p.metro_distance_hops));
    }
    const cantonProfileBody=document.getElementById('canton-profile-results');
    for(const p of electionConfig.canton_profiles){
      const tr=html('tr',{},cantonProfileBody),cell=html('td',{},tr),button=html('button',{type:'button'},cell,cantonLookup.get(p.canton_id)?.properties.name||p.canton_name||p.number);
      button.addEventListener('click',()=>{const feature=cantonLookup.get(p.canton_id);setCantonMode();showProvince(feature);focusRegion(feature);if((window.innerWidth||1280)<801)setPanelOpen(false);});
      html('td',{},tr,p.profile_label);html('td',{},tr,String(p.rurality_stage));html('td',{title:p.rule},tr,p.urban_pole_hops===null?'sans liaison terrestre':p.origin_pole_level==='metropolitan_district'?`${p.urban_pole_hops} étapes depuis Edgarville centre`:`${p.urban_pole_hops} canton${p.urban_pole_hops>1?'s':''}`);
    }
    const method=document.getElementById('election-method');for(const note of electionConfig.assumptions)html('p',{},method,note);
    html('p',{},method,'Les affinités du tableau sont multipliées par une variation régionale lissée et une variation locale comprise entre 0,94 et 1,06. Les phases et variations dépendent des identifiants et de la graine. Aucun ancien bonus provincial ni contraste de ruralité supplémentaire n’est appliqué.');
    html('p',{},method,'Le calage alterne les colonnes (objectifs nationaux) et les lignes (volumes territoriaux). Une absence de convergence est signalée. Le flot à coût minimum conserve ensuite simultanément les deux totaux en nombres entiers.');
    html('p',{},method,'Multiplier tous les coefficients d’un parti par une constante positive conserve sa répartition après ajustement. Les coefficients ne sont pas des pourcentages locaux.');
    html('p',{},method,electionConfig.geographic_model.vatican_category_basis);
    html('p',{},method,'Les voix nationales sont d’abord réparties entre les 16 provinces et les deux électorats de l’étranger, Exandria et reste du monde. Chaque province répartit ensuite son enveloppe entre ses communes avec le tableau de ruralité. Les cantons et les circonscriptions sont calculés par addition. La métropole reste dans l’Archiduché avec ses catégories propres ; le Vatican est sa propre province.');
    const credit=html('p',{},method,'Hémicycle : positions calculées avec ParliamentArch 1.1.2, stratégie DEFAULT, paramètres standard. ');html('a',{href:electionConfig.hemicycle.repository,target:'_blank',rel:'noopener noreferrer'},credit,'Code de l’outil Toolforge');
    document.getElementById('export-election-json').addEventListener('click',()=>{if(electionResult)download('resultats_edgarville.json',JSON.stringify({config:electionConfig,...electionResult},null,2),'application/json;charset=utf-8');});
    document.getElementById('export-election-csv').addEventListener('click',()=>{
      if(!electionResult)return;const r=electionResult,records=[['Niveau','Identifiant','Nom du territoire','Province','Circonscription','Parti','Voix','Pourcentage','Suffrages du territoire','Sieges uninominal','Sieges provincial','Sieges national 50','Sieges national 40','Sieges etranger','Total sieges','Profil territorial','Stade ruralite','Graine','Dépouillement']];
      function record(level,row,districtSeats=[],listSeats=[],n50=[],n40=[],totals=[],foreign=[]){electionParties.forEach((party,i)=>records.push([level,row.id,row.name??'',row.province_id??'',row.district_id??row.district_ids?.join(' | ')??'',party.name,row.votes[i],(row.total_votes?row.votes[i]/row.total_votes*100:0).toFixed(6),row.target_votes??row.total_votes,districtSeats[i]??'',listSeats[i]??'',n50[i]??'',n40[i]??'',foreign[i]??'',totals[i]??'',row.profile?profileLabel(row.profile):'',row.profile?.rurality_stage??'',r.parameters.seed,row.reporting?.pending?'En attente':row.reporting&&!row.reporting.complete?'Partiel':'Dépouillé']));}
      for(const t of r.territories)if(t.level==='foreign_electorate')record('Étranger',t,[],[],[],[],t.list_seats,t.list_seats);else record(t.level==='canton'?'Canton':t.level==='vatican'?'Vatican':'Métropole',t);
      for(const bureau of r.metropolitan_bureaus||[])record('Bureau métropolitain',bureau);
      for(const d of r.districts)record('Circonscription',d,electionParties.map(p=>p.id===d.winner?1:0));
      for(const p of r.provinces)record('Province',p,p.district_seats,p.list_seats,[],[],p.list_seats.map((v,i)=>v+p.district_seats[i]));
      record('National',{id:'national',votes:r.national.votes,total_votes:r.total_votes,reporting:r.reporting?{pending:!r.total_votes,complete:r.reporting.complete}:undefined},r.seats.districts,r.seats.provincial,r.seats.national50,r.seats.national40,r.seats.total,r.seats.foreign);
      const csv='\uFEFF'+records.map(row=>row.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(';')).join('\r\n');download('resultats_edgarville.csv',csv,'text/csv;charset=utf-8');
    });
    document.getElementById('export-parliament-svg').addEventListener('click',()=>download('assemblee_edgarville.svg','<?xml version="1.0" encoding="UTF-8"?>\n'+new XMLSerializer().serializeToString(document.getElementById('parliament-chart')),'image/svg+xml;charset=utf-8'));
    function migrateSavedScenario(saved){
      saved={...saved,provinceAffinities:saved.provinceAffinities||electionConfig.province_model.affinities};
      if((saved.affinity_revision??1)<2&&(electionConfig.geographic_model.affinity_revision??1)>=2){
        saved={...saved,affinities:{...electionConfig.geographic_model.affinities,...saved.affinities}};
        for(const id of ['ap','ensemble'])saved.affinities[id]={...electionConfig.geographic_model.affinities[id]};
      }
      return saved;
    }
    let initialScenario={...electionEngine.defaults(electionConfig),seed:null};try{const saved=JSON.parse(window.localStorage?.getItem('edgarville-election-v2')||'null');if(saved&&saved.shares)initialScenario={...migrateSavedScenario(saved),seed:saved.poll?saved.seed:null};}catch(_){}
    fillScenario(initialScenario);if(PAGE_COUNTRY)document.getElementById('total-votes').value='';if(window.EdgarvilleSynchronousElections===true&&window.EdgarvilleInitialResult)applyElectionResult(window.EdgarvilleInitialResult,true);
    window.EdgarvilleSimulator=Object.freeze({config:electionConfig,get result(){return electionResult;},get ready(){return electionReady;},get busy(){return electionBusy;},simulate(value={}){document.getElementById('night-mode').checked=value.mode==='direct'?Boolean(value.nightMode):true;fillScenario({...electionEngine.defaults(electionConfig),seed:value.mode==='direct'?electionConfig.default_seed:null,...value});const input=readScenario();if(Object.prototype.hasOwnProperty.call(value,'totalVotes'))input.participation_mode='manual';if(value.mode==='direct')delete input.poll;return runElection(true,input);},setPanelOpen,addParty:addElectionParty,removeParty:removeElectionParty,resetSettings:resetElectionSettings});

    const communeManifest=window.MapPageData.communeManifest;
    const communeEntries=new Map(communeManifest.cantons.map(c=>[c.canton_id,c]));
    const communeDialog=document.getElementById('communes-dialog'),communeMap=document.getElementById('communes-map'),communeWorld=document.getElementById('communes-world'),communeWrap=document.getElementById('communes-map-wrap');
    const communeCache=new Map(),communeBackground=[document.querySelector('header'),viewport,panel,card,tooltip].filter(Boolean);
    let communePending=null,communeToken=0,communeReady=Promise.resolve(),activeCommuneCanton=null,communeCollection=null,communeSelection=null;
    let onCommuneDialogChange=()=>{};
    let communeScale=1,communeTx=0,communeTy=0,communeFitScale=1,communeExtent=null,communeLabels=[],communeOpener=null,communeInertStates=[];
    function decodeCommunePack(feature,pack){
      const entry=communeEntries.get(feature.id),p=feature.properties;
      if(pack.version!==communeManifest.version||pack.canton_id!==feature.id||pack.source_hash!==entry.source_hash||(pack.district_assignment_revision||0)!==(entry.district_assignment_revision||0)||pack.communes.length!==entry.commune_count)throw new Error('Découpage communal incompatible.');
      function ring(values){const out=[];let x=0,y=0;for(let i=0;i<values.length;i+=2){x+=values[i];y+=values[i+1];out.push([Number((x*pack.scale).toFixed(9)),Number((y*pack.scale).toFixed(9))]);}return out;}
      return {type:'FeatureCollection',name:`Communes du ${p.name}`,coordinate_reference:DATA.coordinate_reference,
        commune_metadata:{version:pack.version,naming_revision:pack.naming_revision||0,population_revision:pack.population_revision||0,district_assignment_revision:pack.district_assignment_revision||0,population_estimated:pack.population_estimated,capital:pack.capital,canton_id:feature.id,canton_number:p.number,canton_name:p.name,commune_count:entry.commune_count,source_hash:entry.source_hash,urban:entry.urban,rurality_stage:entry.rurality_stage,central_commune_id:entry.central_commune_id,central_land_share:entry.central_land_share,electoral_note:'Les voix sont réparties entre les communes dans leur province ; le canton est la somme de ses communes.'},
        features:pack.communes.map((row,i)=>({type:'Feature',id:`commune-${String(p.district_number).padStart(3,'0')}-${String(p.local_number).padStart(2,'0')}-${String(i+1).padStart(3,'0')}`,
          properties:{layer:'communes',number:`${p.number}.${String(i+1).padStart(3,'0')}`,local_number:i+1,name:row[6]||`Commune ${p.number}.${String(i+1).padStart(3,'0')}`,commune_role:row[4],canton_id:feature.id,canton_number:p.number,canton_name:p.name,district_id:p.district_id,province_id:p.province_id,area_km2:row[0],land_area_km2:row[5],label_position:row[1].map(v=>Number((v*pack.scale).toFixed(9))),city_ids:row[2],...(row[7]||{})},geometry:{type:'MultiPolygon',coordinates:row[3].map(poly=>poly.map(ring))}}))};
    }
    function cacheCommuneCollection(id,value){communeCache.delete(id);communeCache.set(id,value);while(communeCache.size>2)communeCache.delete(communeCache.keys().next().value);}
    window.EdgarvilleCommunesLoaded=(id,pack)=>{if(communePending?.id!==id)return;try{const collection=decodeCommunePack(cantonLookup.get(id),pack);cacheCommuneCollection(id,collection);communePending.resolve(collection);}catch(error){communePending.reject(error);}};
    function cancelCommuneLoad(){if(communePending)communePending.reject(new Error('Chargement remplacé.'));}
    function loadCommuneCollection(feature){
      if(communeCache.has(feature.id)){const value=communeCache.get(feature.id);cacheCommuneCollection(feature.id,value);return Promise.resolve(value);}
      if(communePending?.id===feature.id)return communePending.promise;
      cancelCommuneLoad();
      let load;const promise=new Promise((resolve,reject)=>{
        const script=document.createElement('script'),entry=communeEntries.get(feature.id);script.src=entry.script+'?v='+entry.source_hash.slice(0,12)+'.n'+(entry.naming_revision||0)+'.p'+(entry.population_revision||0)+'.r'+(entry.rurality_revision||0)+'.d'+(entry.district_assignment_revision||0);script.async=true;
        let timer;const cleanup=()=>{clearTimeout(timer);script.remove();if(communePending?.script===script)communePending=null;};
        load=communePending={id:feature.id,script,resolve(value){cleanup();resolve(value);},reject(error){cleanup();reject(error);}};
        script.onerror=()=>{if(communePending?.script===script)communePending.reject(new Error('Découpage introuvable.'));};
        script.onload=()=>{if(communePending?.script===script)communePending.reject(new Error('Découpage incomplet.'));};
        timer=setTimeout(()=>{if(communePending?.script===script)communePending.reject(new Error('Délai de chargement dépassé.'));},15000);
        document.body.append(script);
      });load.promise=promise;return promise;
    }
    function updateCommuneView(){
      communeWorld.setAttribute('transform',`translate(${communeTx} ${communeTy}) scale(${communeScale})`);
      const placed=[];
      for(const item of communeLabels){
        const {label,x,y,width}=item;
        const left=x*communeScale-width/2, top=y*communeScale-7;
        const right=left+width, bottom=top+14;
        const overlaps=placed.some(box=>left<box.right&&right>box.left&&top<box.bottom&&bottom>box.top);
        label.setAttribute('display',overlaps?'none':'inline');
        if(!overlaps){
          label.setAttribute('font-size',11/communeScale);
          label.setAttribute('stroke-width',1.6/communeScale);
          placed.push({left,right,top,bottom});
        }
      }
      if(communeExtent){const maximum=95/communeScale*kmPerPixel,base=10**Math.floor(Math.log10(maximum));const distance=[1,2,5].map(n=>n*base).filter(n=>n<=maximum).pop();document.getElementById('communes-scale').textContent=`${numberFormatter.format(distance)} km`;
        document.getElementById('communes-scale').setAttribute('title',`Échelle indicative : ${Math.round(distance/kmPerPixel*communeScale)} pixels pour ${numberFormatter.format(distance)} km`);}
    }
    function fitCommunes(){if(!communeExtent)return;const rect=communeMap.getBoundingClientRect(),w=rect.width||700,h=rect.height||500,e=communeExtent;communeFitScale=Math.max(.001,Math.min((w-66)/(e.x1-e.x0),(h-66)/(e.y1-e.y0)));communeScale=communeFitScale;communeTx=w/2-(e.x0+e.x1)/2*communeScale;communeTy=h/2-(e.y0+e.y1)/2*communeScale;communeMap.setAttribute('viewBox',`0 0 ${w} ${h}`);updateCommuneView();}
    function zoomCommunes(factor,x,y){if(!communeExtent)return;const rect=communeMap.getBoundingClientRect();x??=rect.width/2;y??=rect.height/2;const next=Math.max(communeFitScale*.65,Math.min(communeFitScale*24,communeScale*factor)),ratio=next/communeScale;communeTx=x-(x-communeTx)*ratio;communeTy=y-(y-communeTy)*ratio;communeScale=next;updateCommuneView();}
    function selectCommune(feature){
      communeSelection=feature.id;for(const path of communeWorld.querySelectorAll('.commune-shape')){const selected=path.dataset.communeId===feature.id;path.classList.toggle('is-selected',selected);path.setAttribute('aria-pressed',String(selected));}
      document.getElementById('commune-name').textContent=feature.properties.name;
      document.getElementById('commune-detail').textContent=`${numberFormatter.format(feature.properties.area_km2)} km² · ${activeCommuneCanton.properties.name}`;
      document.getElementById('commune-cities').textContent=feature.properties.city_ids.map(id=>cities.find(c=>c.id===id)?.properties.name).filter(Boolean).join(' · ');
    }
    function renderCommunes(feature,collection){
      communeWorld.replaceChildren();communeLabels=[];communeSelection=null;
      const points=(feature.geometry.type==='Polygon'?[feature.geometry.coordinates]:feature.geometry.coordinates).flat(2).map(project);
      communeExtent={x0:Math.min(...points.map(p=>p[0])),x1:Math.max(...points.map(p=>p[0])),y0:Math.min(...points.map(p=>p[1])),y1:Math.max(...points.map(p=>p[1]))};
      const defs=el('defs',{},communeWorld),clip=el('clipPath',{id:'communes-clip'},defs);el('path',{d:polygonPath(feature.geometry),'clip-rule':'evenodd'},clip);
      const shapes=el('g',{},communeWorld),labels=el('g',{'aria-hidden':'true'},communeWorld);
      for(const commune of collection.features){
        const p=commune.properties,path=el('path',{d:polygonPath(commune.geometry),class:'commune-shape'+(p.commune_role==='centre_urbain'?' commune-centre':''),'fill-rule':'evenodd','data-commune-id':commune.id,tabindex:0,role:'button','aria-label':p.name,'aria-pressed':'false'},shapes);
        el('title',{},path).textContent=`${p.name} · ${numberFormatter.format(p.area_km2)} km²`;
        path.addEventListener('click',()=>selectCommune(commune));path.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();selectCommune(commune);}});
        const [x,y]=project(p.label_position);
        const label=el('text',{x,y,class:'commune-label'},labels);
        label.textContent=p.name;
        label.setAttribute('font-size',11);
        const width=(label.getComputedTextLength?.()||p.name.length*6.5)+8;
        communeLabels.push({label,x,y,width,capital:Boolean(p.is_canton_capital),population:p.population_estimated});
      }
      const water=el('g',{'clip-path':'url(#communes-clip)','pointer-events':'none'},communeWorld);
      for(const lake of lakes)el('path',{d:polygonPath(lake.geometry),fill:lake.properties.fill||'#87CEEB',stroke:lake.properties.stroke||'#5DAFCB','stroke-width':.7,'vector-effect':'non-scaling-stroke'},water);
      el('path',{d:polygonPath(feature.geometry),fill:'none',stroke:'#365d43','stroke-width':1.5,'vector-effect':'non-scaling-stroke','pointer-events':'none'},communeWorld);
      communeLabels.sort((a,b)=>Number(b.capital)-Number(a.capital)||b.population-a.population);
      labels.remove();communeWorld.append(labels);
      document.getElementById('communes-status').hidden=true;document.getElementById('export-communes').disabled=false;fitCommunes();
      const central=collection.features.find(f=>f.properties.commune_role==='centre_urbain');if(central)selectCommune(central);
    }
    function closeCommunes({restoreFocus=true}={}){
      if(communeDialog.hidden)return;communeToken++;cancelCommuneLoad();communeDialog.hidden=true;document.body.classList.remove('communes-open');
      for(const [node,wasInert] of communeInertStates)node.inert=wasInert;communeInertStates=[];
      const former=activeCommuneCanton;activeCommuneCanton=null;communeCollection=null;communeExtent=null;communeWorld.replaceChildren();communeLabels=[];communePointers.clear();communeTap=null;communeWrap.classList.remove('dragging');
      const formerPath=[...cantonsLayer.children].find(n=>n.dataset.featureId===former?.id);formerPath?.setAttribute('aria-expanded','false');
      if(restoreFocus){const target=communeOpener&&communeOpener!==document.body&&communeOpener!==cardName?communeOpener:[...cantonsLayer.children].find(n=>n.dataset.featureId===former?.id);target?.focus({preventScroll:true});}
      onCommuneDialogChange();
    }
    function openCommunes(feature){
      if(!feature||!communeEntries.has(feature.id))return Promise.resolve(null);
      if(activeCommuneCanton?.id===feature.id&&!communeDialog.hidden)return communeReady;
      const token=++communeToken;cancelCommuneLoad();
      if(communeDialog.hidden){communeOpener=document.activeElement;communeInertStates=communeBackground.map(node=>[node,Boolean(node.inert)]);for(const [node] of communeInertStates)node.inert=true;}
      activeCommuneCanton=feature;communeCollection=null;communeExtent=null;communeWorld.replaceChildren();tooltip.hidden=true;communeDialog.hidden=false;document.body.classList.add('communes-open');
      onCommuneDialogChange();
      document.getElementById('communes-title').textContent=feature.properties.name;
      document.getElementById('communes-subtitle').textContent=`${communeEntries.get(feature.id).commune_count} communes · ${(feature.properties.district_ids||[]).length} circonscriptions concernées`;
      document.getElementById('communes-total').textContent=`${communeEntries.get(feature.id).commune_count} communes`;
      document.getElementById('communes-central-key').hidden=!communeEntries.get(feature.id).urban;
      const profile=electionConfig.canton_profiles.find(p=>p.canton_id===feature.id);
      document.getElementById('communes-context').textContent=`${numberFormatter.format(feature.properties.population_estimated)} habitants dans le canton · ${profile.profile_label}`;
      document.getElementById('commune-name').textContent='Explorer la carte';document.getElementById('commune-detail').textContent='Cliquez sur une commune pour afficher son nom et sa superficie.';document.getElementById('commune-cities').textContent='';
      document.getElementById('communes-status').hidden=false;document.getElementById('communes-error').hidden=true;document.getElementById('export-communes').disabled=true;document.getElementById('close-communes').focus({preventScroll:true});
      communeReady=(async()=>{try{const collection=await loadCommuneCollection(feature);if(token!==communeToken||communeDialog.hidden)return null;communeCollection=collection;renderCommunes(feature,collection);return collection;}catch(error){if(token===communeToken&&!communeDialog.hidden){document.getElementById('communes-status').hidden=true;document.getElementById('communes-error').hidden=false;}return null;}})();return communeReady;
    }
    onTerritorySelection=()=>closeCommunes({restoreFocus:false});
    document.getElementById('show-canton-communes').addEventListener('click',()=>openCommunes(cantonLookup.get(selectedProvinceId)));
    document.getElementById('close-communes').addEventListener('click',()=>closeCommunes());document.getElementById('communes-return').addEventListener('click',()=>closeCommunes());
    communeDialog.addEventListener('click',e=>{if(e.target===communeDialog)closeCommunes();});
    document.getElementById('communes-retry').addEventListener('click',()=>{const current=activeCommuneCanton;activeCommuneCanton=null;openCommunes(current);});
    document.getElementById('export-communes').addEventListener('click',()=>{if(communeCollection)download(`communes_${activeCommuneCanton.id}.geojson`,JSON.stringify(communeCollection,null,2),'application/geo+json;charset=utf-8');});
    document.getElementById('communes-zoom-in').addEventListener('click',()=>zoomCommunes(1.5));document.getElementById('communes-zoom-out').addEventListener('click',()=>zoomCommunes(1/1.5));document.getElementById('communes-fit').addEventListener('click',fitCommunes);
    document.addEventListener('keydown',e=>{
      if(communeDialog.hidden)return;
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeCommunes();}
      if(e.key==='Tab'){const items=[document.getElementById('export-communes'),document.getElementById('close-communes'),communeMap,...communeWorld.querySelectorAll('.commune-shape'),...['communes-zoom-in','communes-zoom-out','communes-fit'].map(id=>document.getElementById(id)),...(!document.getElementById('communes-error').hidden?[document.getElementById('communes-retry')]:[]),document.getElementById('communes-return')].filter(node=>!node.disabled&&!node.hidden);const i=items.indexOf(document.activeElement);if(i<0||(!e.shiftKey&&i===items.length-1)||(e.shiftKey&&i===0)){e.preventDefault();(e.shiftKey?items.at(-1):items[0])?.focus();}}
    });
    communeMap.addEventListener('wheel',e=>{e.preventDefault();const r=communeMap.getBoundingClientRect();zoomCommunes(Math.exp(-e.deltaY*.0015),e.clientX-r.left,e.clientY-r.top);},{passive:false});
    communeMap.addEventListener('keydown',e=>{let handled=true;switch(e.key){case '+':case '=':zoomCommunes(1.4);break;case '-':zoomCommunes(1/1.4);break;case '0':fitCommunes();break;case 'ArrowLeft':communeTx+=35;updateCommuneView();break;case 'ArrowRight':communeTx-=35;updateCommuneView();break;case 'ArrowUp':communeTy+=35;updateCommuneView();break;case 'ArrowDown':communeTy-=35;updateCommuneView();break;default:handled=false;}if(handled){e.preventDefault();e.stopPropagation();}});
    const communePointers=new Map();let communeTap=null;
    function communeTouchState(){const p=[...communePointers.values()];return p.length>1?{x:(p[0].x+p[1].x)/2,y:(p[0].y+p[1].y)/2,d:Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y)}:p[0];}
    communeMap.addEventListener('pointerdown',e=>{if(e.button!==0)return;communePointers.set(e.pointerId,{x:e.clientX,y:e.clientY});communeTap=communePointers.size===1?{x:e.clientX,y:e.clientY,id:e.target.closest?.('[data-commune-id]')?.dataset.communeId,moved:false}:null;communeMap.setPointerCapture(e.pointerId);});
    communeMap.addEventListener('pointermove',e=>{if(!communePointers.has(e.pointerId))return;const before=communeTouchState();communePointers.set(e.pointerId,{x:e.clientX,y:e.clientY});const after=communeTouchState();if(communeTap&&Math.hypot(e.clientX-communeTap.x,e.clientY-communeTap.y)>5){communeTap.moved=true;communeWrap.classList.add('dragging');}if(before.d&&after.d){communeTap=null;const r=communeMap.getBoundingClientRect();zoomCommunes(after.d/before.d,before.x-r.left,before.y-r.top);}communeTx+=after.x-before.x;communeTy+=after.y-before.y;updateCommuneView();});
    function releaseCommunePointer(e){if(e.type==='pointerup'&&communeTap&&!communeTap.moved&&communePointers.size===1){const feature=communeCollection?.features.find(f=>f.id===communeTap.id);if(feature)selectCommune(feature);}communeTap=null;communePointers.delete(e.pointerId);if(!communePointers.size)communeWrap.classList.remove('dragging');}
    for(const event of ['pointerup','pointercancel','lostpointercapture'])communeMap.addEventListener(event,releaseCommunePointer);
    new ResizeObserver(()=>{if(!communeDialog.hidden&&communeCollection)fitCommunes();}).observe(communeWrap);
    window.EdgarvilleCommunes=Object.freeze({open(id){const feature=cantonLookup.get(id);if(feature){showProvince(feature);return openCommunes(feature);}return Promise.resolve(null);},close:closeCommunes,fit:fitCommunes,zoom:zoomCommunes,get ready(){return communeReady;},get activeCantonId(){return activeCommuneCanton?.id??null;},get collection(){return communeCollection;},get cachedCantonIds(){return [...communeCache.keys()];},get manifest(){return communeManifest;}});

    // Limites en un tracé par canton ; aplats regroupés par catégorie ou teinte électorale.
    const communeMapManifest=window.MapPageData.communeMapManifest;
    const globalCommuneLayer=document.getElementById('communes-global-layer');
    const communalRuralityLayer=document.getElementById('communal-rurality-layer');
    const communalPartyLayer=document.getElementById('communal-party-layer');
    const ruralityOutlinesLayer=document.getElementById('rurality-outlines-layer');
    const ruralityParentOutlines=el('g',{},ruralityOutlinesLayer),ruralityCantonOutlines=el('g',{},ruralityOutlinesLayer);
    const communalCantonShapes=new Map([...cantonsLayer.children].map(n=>[n.dataset.featureId,n]));
    const globalCommuneRules=Object.freeze({
      maximumCachedCantons:32, maximumCacheBytes:4000000,
      concurrentLoads:2, settleDelay:100, minimumZoom:4
    });
    const globalCommuneEntries=new Map(communeMapManifest.cantons.map(e=>[e.canton_id,e]));
    const globalCommuneCache=new Map(),globalCommuneLoads=new Map(),globalCommuneNodes=new Map(),globalCommuneFailures=new Map();
    let globalCommuneWanted=new Map(),globalCommuneTimer=null,globalCommuneCacheBytes=0;
    let globalCommuneLoadQueue=globalCommuneWanted.entries();
    const globalCommuneStats={requests:0,failures:0,maximumConcurrentLoads:0,reconciliations:0,pathUpdates:0};
    function globalCommuneLevel(){const levels=mapMode.value==='rurality'?communeMapManifest.rurality_levels:communeMapManifest.levels;const level=levels.findIndex(l=>l.maximum_error*scale<=.65);return level<0?levels.length-1:level;}
    function globalCommunesPaused(){return mapInteractionActive||!communeDialog.hidden;}
    function cancelGlobalCommuneRequest(id){const load=globalCommuneLoads.get(id);if(!load)return;globalCommuneLoads.delete(id);clearTimeout(load.timer);load.script.onload=null;load.script.onerror=null;load.script.remove();}
    function clearGlobalCommunes(){
      const hadShapes=globalCommuneNodes.size>0;
      clearTimeout(globalCommuneTimer);globalCommuneTimer=null;globalCommuneWanted.clear();
      for(const id of [...globalCommuneLoads.keys()])cancelGlobalCommuneRequest(id);
      globalCommuneNodes.clear();globalCommuneLayer.replaceChildren();setMapAttribute(globalCommuneLayer,'display','none');
      communalRuralityLayer.replaceChildren();setMapAttribute(communalRuralityLayer,'display','none');
      communalPartyLayer.replaceChildren();setMapAttribute(communalPartyLayer,'display','none');
      ruralityCantonOutlines.replaceChildren();
      if(hadShapes)scheduleMapPreview();
    }
    function installGlobalCommuneMesh(id,payload){
      if(!globalCommuneWanted.has(id)||globalCommunesPaused())return;
      const level=globalCommuneLevel();let record=globalCommuneNodes.get(id);
      if(!record){const node=el('path',{class:'global-commune-boundaries','data-canton-id':id,fill:'none',stroke:'#4e6a5c','stroke-width':.6,'stroke-opacity':.8,'stroke-linejoin':'round','vector-effect':'non-scaling-stroke','pointer-events':'none'},globalCommuneLayer);record={node,level:-1,points:0,ruralityLevel:-1,ruralityNodes:[],partyNodes:[],partyGeneration:-1,partyResult:null,outline:null};globalCommuneNodes.set(id,record);}
      if(record.level!==level){setMapAttribute(record.node,'d',payload.paths[level]);record.level=level;record.points=payload.points[level];globalCommuneStats.pathUpdates++;scheduleMapPreview();}
      if(mapMode.value==='rurality'&&record.ruralityLevel!==level){
        record.ruralityNodes.forEach(node=>node.remove());record.ruralityNodes=[];
        for(const shape of payload.rurality_paths[level]){const node=el('path',{class:'commune-rurality-fill','data-canton-id':id,'data-rurality-stage':shape.stage,d:shape.path,fill:ruralityDisplayColor(shape.stage),stroke:'none','fill-rule':'evenodd','pointer-events':'none'},communalRuralityLayer);record.ruralityNodes.push(node);}
        record.ruralityLevel=level;globalCommuneStats.pathUpdates++;scheduleMapPreview();
      }
      if(mapMode.value==='winner'&&record.partyResult!==getMunicipalCantonVotes(id)){
        record.partyNodes.forEach(node=>node.remove());record.partyNodes=[];record.partyGeneration=-1;record.partyResult=null;
        const result=getMunicipalCantonVotes(id);
        if(result){
          const groups=new Map();payload.commune_paths.forEach((shape,i)=>{const local=result.local_results?.[i],tint=local?electoralTint(local.votes,local.total_votes,local.winner,local.parties):electoralTint(result.votes[i],result.totals[i],result.winners[i]),key=tint.partyId+':'+tint.fill;let group=groups.get(key);if(!group){group={...tint,paths:[]};groups.set(key,group);}group.paths.push(shape[1]);});
          for(const {partyId,fill,paths} of groups.values()){
            record.partyNodes.push(el('path',{class:'commune-party-fill','data-canton-id':id,'data-party-id':partyId,d:paths.join(''),fill,stroke:'none','fill-rule':'evenodd','pointer-events':'none'},communalPartyLayer));
          }
          record.partyGeneration=getMunicipalElectionGeneration();record.partyResult=result;globalCommuneStats.pathUpdates++;scheduleMapPreview();
        }
      }
      if(mapMode.value==='rurality'||mapMode.value==='winner'){
        if(!record.outline)record.outline=el('path',{class:'rurality-canton-outline',fill:'none',stroke:'#526f5a','stroke-width':1,'vector-effect':'non-scaling-stroke','pointer-events':'none'},ruralityCantonOutlines);
        setMapAttribute(record.outline,'d',communalCantonShapes.get(id).getAttribute('d'));
      }
    }
    function retainGlobalCommuneMesh(id,payload){
      const bytes=payload.paths.reduce((sum,p)=>sum+p.length*2,0)+payload.rurality_paths.reduce((sum,level)=>sum+level.reduce((s,p)=>s+p.path.length*2,0),0)+payload.commune_paths.reduce((sum,p)=>sum+p[1].length*2,0),prior=globalCommuneCache.get(id);
      if(prior)globalCommuneCacheBytes-=prior.bytes;globalCommuneCache.delete(id);
      globalCommuneCache.set(id,{payload,bytes});globalCommuneCacheBytes+=bytes;
      while(globalCommuneCache.size>globalCommuneRules.maximumCachedCantons||globalCommuneCacheBytes>globalCommuneRules.maximumCacheBytes){const oldest=globalCommuneCache.keys().next().value,entry=globalCommuneCache.get(oldest);globalCommuneCache.delete(oldest);globalCommuneCacheBytes-=entry.bytes;}
    }
    window.EdgarvilleCommuneMeshLoaded=(id,payload)=>{
      payload=window.WorldPlacement?.renderPayload(payload)||payload;
      const load=globalCommuneLoads.get(id),entry=globalCommuneEntries.get(id);if(!load||!entry)return;
      if(payload.version!==communeMapManifest.version||payload.canton_id!==id||payload.source_hash!==entry.source_hash||payload.rurality_hash!==entry.rurality_hash||!Array.isArray(payload.commune_paths)||payload.commune_paths.length!==entry.commune_count||!payload.commune_paths.every((p,i)=>Array.isArray(p)&&p[0]==='commune-'+id.slice(7)+'-'+String(i+1).padStart(3,'0')&&typeof p[1]==='string')||!Array.isArray(payload.paths)||payload.paths.length!==communeMapManifest.levels.length||!payload.paths.every(p=>typeof p==='string')||!Array.isArray(payload.points)||payload.points.length!==payload.paths.length||!Array.isArray(payload.rurality_paths)||payload.rurality_paths.length!==payload.paths.length||!payload.rurality_paths.every(level=>Array.isArray(level)&&level.every(p=>Number.isInteger(p.stage)&&p.stage>=0&&p.stage<=5&&typeof p.path==='string'))){load.script.onerror();return;}
      cancelGlobalCommuneRequest(id);retainGlobalCommuneMesh(id,payload);installGlobalCommuneMesh(id,payload);pumpGlobalCommuneLoads();
    };
    function pumpGlobalCommuneLoads(){
      if(!cantonMode||globalCommunesPaused())return;
      while(globalCommuneLoads.size<globalCommuneRules.concurrentLoads){
        const next=globalCommuneLoadQueue.next();
        if(next.done)break;
        const [id,entry]=next.value;
        const record=globalCommuneNodes.get(id),level=globalCommuneLevel(),ready=record?.level===level&&(mapMode.value!=='rurality'||record.ruralityLevel===level)&&(mapMode.value!=='winner'||!getMunicipalCantonVotes(id)||record.partyResult===getMunicipalCantonVotes(id));
        if(globalCommuneCache.has(id)||globalCommuneLoads.has(id)||ready||(globalCommuneFailures.get(id)||0)>Date.now())continue;
        const script=document.createElement('script'),load={script,timer:null};script.src=entry.script+'?v='+entry.source_hash.slice(0,12)+'.r'+entry.rurality_hash.slice(0,12)+'.a'+communeMapManifest.display_algorithm_revision;script.async=true;
        const fail=()=>{if(globalCommuneLoads.get(id)!==load)return;cancelGlobalCommuneRequest(id);globalCommuneFailures.set(id,Date.now()+5000);globalCommuneStats.failures++;pumpGlobalCommuneLoads();};
        script.onerror=fail;script.onload=fail;load.timer=setTimeout(fail,15000);globalCommuneLoads.set(id,load);
        globalCommuneStats.requests++;globalCommuneStats.maximumConcurrentLoads=Math.max(globalCommuneStats.maximumConcurrentLoads,globalCommuneLoads.size);
        document.body.append(script);
      }
    }
    function reconcileGlobalCommunes(){
      if(activeCountry!=='edgarville')return;
      globalCommuneTimer=null;if(globalCommunesPaused())return;globalCommuneStats.reconciliations++;
      if(!cantonMode||scale/fitScale<globalCommuneRules.minimumZoom){clearGlobalCommunes();return;}
      const x0=-tx/scale,y0=-ty/scale,x1=(width-tx)/scale,y1=(height-ty)/scale,cx=(x0+x1)/2,cy=(y0+y1)/2;
      const candidates=[];
      for(const entry of globalCommuneEntries.values()){
        const b=entry.bounds;
        if(!horizontalVisible(b[0],b[2],x0,x1)||b[1]>y1||b[3]<y0)continue;
        const distance=Math.hypot(nearestX((b[0]+b[2])/2)-cx,(b[1]+b[3])/2-cy);candidates.push({entry,distance});
      }
      candidates.sort((a,b)=>a.distance-b.distance||a.entry.canton_id.localeCompare(b.entry.canton_id));
      // La distance fixe l'ordre de chargement. Chaque canton dans le cadre doit être dessiné.
      globalCommuneWanted=new Map(candidates.map(c=>[c.entry.canton_id,c.entry]));
      globalCommuneLoadQueue=globalCommuneWanted.entries();
      prioritizeMunicipalView([...globalCommuneWanted.keys()]);
      for(const [id,record] of globalCommuneNodes){
        if(record.partyResult!==getMunicipalCantonVotes(id)){record.partyNodes.forEach(node=>node.remove());record.partyNodes=[];record.partyGeneration=-1;record.partyResult=null;}
        if(!globalCommuneWanted.has(id)){record.node.remove();record.ruralityNodes.forEach(node=>node.remove());record.partyNodes.forEach(node=>node.remove());record.outline?.remove();globalCommuneNodes.delete(id);}
      }
      for(const id of [...globalCommuneLoads.keys()])if(!globalCommuneWanted.has(id))cancelGlobalCommuneRequest(id);
      setMapAttribute(globalCommuneLayer,'display',globalCommuneWanted.size?'inline':'none');
      setMapAttribute(communalRuralityLayer,'display',mapMode.value==='rurality'&&globalCommuneWanted.size?'inline':'none');
      setMapAttribute(communalPartyLayer,'display',mapMode.value==='winner'&&globalCommuneWanted.size?'inline':'none');
      for(const id of globalCommuneWanted.keys()){const cached=globalCommuneCache.get(id);if(cached){globalCommuneCache.delete(id);globalCommuneCache.set(id,cached);installGlobalCommuneMesh(id,cached.payload);}}
      scheduleMapPreview();pumpGlobalCommuneLoads();
    }
    function scheduleGlobalCommunes(){
      clearTimeout(globalCommuneTimer);globalCommuneTimer=null;
      if(!cantonMode){clearGlobalCommunes();return;}
      if(!globalCommunesPaused())globalCommuneTimer=setTimeout(reconcileGlobalCommunes,globalCommuneRules.settleDelay);
    }
    const priorGlobalCommuneView=onMapViewUpdate,priorGlobalCommuneNavigation=onMapNavigationStart;
    function refreshRuralityOutlines(){
      if(mapMode.value!=='rurality'&&!(mapMode.value==='winner'&&cantonMode)){ruralityParentOutlines.replaceChildren();setMapAttribute(ruralityOutlinesLayer,'display','none');return;}
      if(mapInteractionActive)return;
      ruralityParentOutlines.replaceChildren();setMapAttribute(ruralityOutlinesLayer,'display','inline');
      for(const r of mapRenderables){const layer=r.feature.properties.layer;if(!['provinces','districts'].includes(layer)||r.node.getAttribute('display')==='none')continue;
        el('path',{class:'rurality-parent-outline',d:r.node.getAttribute('d'),fill:'none',stroke:layer==='provinces'?'#718899':'#526f5a','stroke-width':layer==='provinces'?1.35:cantonMode?1.05:.65,'vector-effect':'non-scaling-stroke','pointer-events':'none'},ruralityParentOutlines);
      }
    }
    onMapViewUpdate=()=>{priorGlobalCommuneView();scheduleGlobalCommunes();refreshRuralityOutlines();};
    onMapNavigationStart=()=>{priorGlobalCommuneNavigation();clearTimeout(globalCommuneTimer);globalCommuneTimer=null;};
    onCommuneDialogChange=scheduleGlobalCommunes;
    mapMode.addEventListener('change',()=>{for(const record of globalCommuneNodes.values()){record.partyNodes.forEach(node=>node.remove());record.partyNodes=[];record.partyGeneration=-1;record.partyResult=null;}setMapAttribute(communalPartyLayer,'display','none');if(mapMode.value!=='rurality'){for(const record of globalCommuneNodes.values()){record.ruralityNodes.forEach(node=>node.remove());record.ruralityNodes=[];record.ruralityLevel=-1;record.outline?.remove();record.outline=null;}setMapAttribute(communalRuralityLayer,'display','none');}scheduleGlobalCommunes();refreshRuralityOutlines();scheduleMapPreview();});
    window.EdgarvilleCommuneMap=Object.freeze({get rules(){return globalCommuneRules;},get stats(){return {...globalCommuneStats,visibleCantons:globalCommuneNodes.size,visiblePartyPaths:[...globalCommuneNodes.values()].reduce((s,r)=>s+r.partyNodes.length,0),visibleRuralityPaths:[...globalCommuneNodes.values()].reduce((s,r)=>s+r.ruralityNodes.length,0),visiblePoints:[...globalCommuneNodes.values()].reduce((s,r)=>s+r.points,0),wantedCantonIds:[...globalCommuneWanted.keys()],visibleCantonIds:[...globalCommuneNodes.keys()],cachedCantons:globalCommuneCache.size,cacheBytes:globalCommuneCacheBytes,pendingLoads:globalCommuneLoads.size};}});

    const cantonCapitals=window.MapPageData.cantonCapitals;
    const capitalByCanton=new Map(cantonCapitals.features.map(f=>[f.properties.canton_id,f]));
    const capitalByCity=new Map(cantonCapitals.features.map(f=>[f.id,f]));
    const profileCityLookup=new Map([...cities.map(f=>[f.id,f]),...cantonCapitals.features.filter(f=>!f.properties.is_major_city).map(f=>[f.id,f])]);
    const capitalMarkersLayer=document.getElementById('canton-capitals-layer'),localCapitalMarkers=new Map(),majorCityMarkers=new Map(markers.map(m=>[m.city.id,m.group]));
    const localCapitalPoints=cantonCapitals.features.filter(f=>!f.properties.is_major_city).map(city=>({city,point:project(city.geometry.coordinates)}));
    const maximumLocalCapitalMarkers=64;
    let activeCityProfile=null,localCapitalUpdates=0;
    function focusCityMarker(id){const capital=capitalByCity.get(id)||cantonCapitals.features.find(f=>f.properties.commune_id===id);const target=majorCityMarkers.get(id)||localCapitalMarkers.get(id)?.group||(capital&&(majorCityMarkers.get(capital.id)||localCapitalMarkers.get(capital.id)?.group));if(target)target.focus({preventScroll:true});else if(id?.startsWith('commune-'))viewport.focus({preventScroll:true});}
    function resetCityProfile(){
      if(activeCityProfile){(majorCityMarkers.get(activeCityProfile.id)||localCapitalMarkers.get(activeCityProfile.id)?.group)?.setAttribute('aria-expanded','false');}
      activeCityProfile=null;card.classList.remove('is-city-profile');card.classList.remove('is-commune-profile');cardMap.hidden=false;
      document.getElementById('city-profile').hidden=true;document.getElementById('card-population').hidden=false;
      document.getElementById('province-card-city-count').hidden=false;document.getElementById('province-card-cities').hidden=false;
    }
    function cityContext(city){
      const capital=capitalByCity.get(city.id),canton=capital&&cantonLookup.get(capital.properties.canton_id);
      const province=capital?provinceLookup.get(capital.properties.province_id):provinceByCity.get(city.id);
      const district=capital?districtLookup.get(capital.properties.district_id):districtByCity.get(city.id);
      return {capital,canton,province,district};
    }
    function refreshMetropolitanCityProfile(){
      if(!activeCityProfile?.properties.metropolitan)return;
      if(isMunicipalMode()){
        const row=municipalContest(activeCityProfile),box=document.getElementById('card-election-results');box.replaceChildren();box.hidden=!row;
        if(row){html('h3',{},box,row.landscape?'Candidatures municipales':'Résultats municipaux');appendMunicipalContest(box,row);}return;
      }
      const city=activeCityProfile,{district}=cityContext(city),result=localResults.get(district?.id),box=document.getElementById('card-election-results');box.replaceChildren();box.hidden=!result;
      if(result){html('h3',{},box,`Résultat de ${city.properties.name}`);appendVotes(box,result);}
    }
    function showCityProfile(city,{focus=false}={}){
      if(activeCountry!=='edgarville')return;
      if(!city)return;closeProvince();activeCityProfile=city;selectedProvinceId=city.id;
      const {capital,canton,province,district}=cityContext(city),isMajor=city.properties.layer==='cities';
      card.classList.add('is-city-profile');cardName.textContent=city.properties.name;
      document.getElementById('province-card-number').textContent=city.id==='edgarville'?'Capitale impériale':isMajor?'Ville majeure'+(canton?' · Chef-lieu de canton':''):'Chef-lieu de canton';
      document.getElementById('card-population').hidden=true;document.getElementById('card-district-count').hidden=true;
      document.getElementById('province-metropolis').hidden=true;cardMap.hidden=true;cardMap.replaceChildren();
      document.getElementById('province-card-city-count').hidden=true;document.getElementById('province-card-cities').hidden=true;
      document.getElementById('card-election-results').hidden=true;document.getElementById('card-election-results').replaceChildren();
      for(const id of ['show-metropolis','show-vatican','show-districts','show-cantons','show-parent-province','show-parent-district'])document.getElementById(id).hidden=true;
      const details=document.getElementById('city-profile-details');details.replaceChildren();
      const row=(label,value)=>{if(!value)return;const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=label;dd.textContent=value;details.append(dt,dd);};
      row('Statut',city.id==='edgarville'?'Ville majeure · centre de la métropole':isMajor?'Ville majeure existante':'Centre administratif local');
      row('Province',province?.properties.name);row('Circonscription',district?.properties.name);
      row('Canton',canton?.properties.name);row('Commune',capital?.properties.name);
      if(capital){row('Superficie de la commune',numberFormatter.format(capital.properties.commune_area_km2)+' km²');row('Part de la surface terrestre du canton',new Intl.NumberFormat('fr-FR',{style:'percent',maximumFractionDigits:1}).format(capital.properties.canton_land_share));}
      const profile=canton&&electionConfig.canton_profiles.find(p=>p.canton_id===canton.id);row('Cadre territorial',profile?.profile_label|| (city.id==='edgarville'?'Edgarville centre':null));
      document.getElementById('city-profile').hidden=false;document.getElementById('show-city-canton').hidden=!canton;
      document.getElementById('city-profile-population-note').textContent=city.properties.metropolitan?'Population simulée de la circonscription : '+numberFormatter.format(city.properties.population_estimated)+' habitants.':'Population municipale non renseignée.';
      refreshMetropolitanCityProfile();
      document.getElementById('show-city-province').hidden=!province;card.hidden=false;
      (majorCityMarkers.get(city.id)||localCapitalMarkers.get(city.id)?.group)?.setAttribute('aria-expanded','true');
      if(focus)cardName.focus({preventScroll:true});scheduleMapPreview();
    }
    resolveCityTarget=target=>{const marker=target.closest?.('.city-marker');return marker?profileCityLookup.get(marker.dataset.cityId)||null:null;};
    function configureCityMarker(group,city){
      group.classList.add('city-marker');group.setAttribute('data-city-id',city.id);group.setAttribute('tabindex','0');group.setAttribute('role','button');
      group.setAttribute('aria-label',city.properties.name);group.setAttribute('aria-controls','province-card');group.setAttribute('aria-expanded','false');
      group.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();showCityProfile(city,{focus:true});}});
      group.addEventListener('click',e=>{if(e.detail===0)showCityProfile(city);});
    }
    for(const marker of markers)configureCityMarker(marker.group,marker.city);
    function updateLocalCapitalMarkers(){
      if(!cityNamesVisible||activeCountry!=='edgarville'){
        setMapAttribute(capitalMarkersLayer,'display','none');setMapAttribute(capitalMarkersLayer,'aria-hidden','true');
        if(localCapitalMarkers.size){localCapitalMarkers.clear();capitalMarkersLayer.replaceChildren();}
        return;
      }
      setMapAttribute(capitalMarkersLayer,'display','inline');setMapAttribute(capitalMarkersLayer,'aria-hidden','false');
      if(mapInteractionActive)return;
      localCapitalUpdates++;
      if(!cantonMode||scale/fitScale<8){localCapitalMarkers.clear();capitalMarkersLayer.replaceChildren();return;}
      const candidates=localCapitalPoints.filter(({point:[x,y]})=>screenX(x)>=-120&&screenX(x)<=width+120&&y*scale+ty>=-120&&y*scale+ty<=height+120);
      candidates.sort((a,b)=>Math.hypot(screenX(a.point[0])-width/2,a.point[1]*scale+ty-height/2)-Math.hypot(screenX(b.point[0])-width/2,b.point[1]*scale+ty-height/2)||a.city.id.localeCompare(b.city.id));
      const wanted=new Set(candidates.slice(0,maximumLocalCapitalMarkers).map(c=>c.city.id));
      for(const [id,marker] of localCapitalMarkers)if(!wanted.has(id)){marker.group.remove();localCapitalMarkers.delete(id);}
      const occupied=markers.filter(m=>pointInMapFrame(...project(m.city.geometry.coordinates))).map(m=>{const [x,y]=project(m.city.geometry.coordinates),[dx,dy]=m.city.properties.label_offset||[10,-10],w=(m.city.properties.short_name||m.city.properties.name).length*6;return [screenX(x)+(m.city.properties.label_anchor==='end'?-w:0)+dx*.62,y*scale+ty+dy*.62-12,w,15];});
      for(const {city,point:[x,y]} of candidates.slice(0,maximumLocalCapitalMarkers)){
        let marker=localCapitalMarkers.get(city.id);
        if(!marker){const group=el('g',{'data-feature-id':city.id,transform:`translate(${x} ${y})`},capitalMarkersLayer);configureCityMarker(group,city);el('title',{},group).textContent=city.properties.name+' · chef-lieu · '+(cantonLookup.get(city.properties.canton_id)?.properties.name||city.properties.canton_number);const dot=el('circle',{class:'local-capital-dot',cx:0,cy:0},group),label=el('text',{class:'city-label local-capital-label'},group);label.textContent=city.properties.short_name;marker={group,dot,label};localCapitalMarkers.set(city.id,marker);}
        setMapAttribute(marker.dot,'r',2/scale);setMapAttribute(marker.label,'font-size',10/scale);setMapAttribute(marker.label,'stroke-width',3/scale);setMapAttribute(marker.label,'x',6/scale);setMapAttribute(marker.label,'y',-6/scale);
        const box=[screenX(x)+6,y*scale+ty-17,city.properties.short_name.length*5.3,14],collision=occupied.some(b=>box[0]<b[0]+b[2]+4&&box[0]+box[2]+4>b[0]&&box[1]<b[1]+b[3]+3&&box[1]+box[3]+3>b[1]);
        setMapAttribute(marker.label,'display',cityNamesVisible&&!collision?'inline':'none');if(cityNamesVisible&&!collision)occupied.push(box);
      }
    }
    const priorCitiesView=onMapViewUpdate;
    onMapViewUpdate=()=>{priorCitiesView();updateLocalCapitalMarkers();};
    const priorCityTerritorySelection=onTerritorySelection;
    onTerritorySelection=feature=>{priorCityTerritorySelection(feature);const capital=feature&&capitalByCanton.get(feature.id),summary=document.getElementById('canton-capital-summary');summary.hidden=!capital;if(capital){const button=document.getElementById('show-canton-capital');button.textContent=capital.properties.short_name;button.setAttribute('data-city-id',capital.id);}};
    document.getElementById('show-canton-capital').addEventListener('click',()=>showCityProfile(profileCityLookup.get(document.getElementById('show-canton-capital').dataset.cityId)));
    let resolveProfileContext=()=>activeCityProfile?cityContext(activeCityProfile):{};
    document.getElementById('show-city-canton').addEventListener('click',()=>{const {canton}=resolveProfileContext();if(canton){setCantonMode();showProvince(canton);}});
    document.getElementById('show-city-province').addEventListener('click',()=>{const {province}=resolveProfileContext();if(province)showProvince(province);});
    window.EdgarvilleCities=Object.freeze({select:id=>showCityProfile(profileCityLookup.get(id)),get activeCityId(){return activeCityProfile?.id||null;},get capitals(){return cantonCapitals;},get stats(){return {visibleLocalMarkers:localCapitalMarkers.size,maximumLocalMarkers:maximumLocalCapitalMarkers,updates:localCapitalUpdates};}});

    let activeMunicipality=null,municipalityPickToken=0,municipalityPickPending=false,municipalityReady=Promise.resolve(null);
    const municipalBounds=new WeakMap();
    function municipalityContext(f){return {canton:cantonLookup.get(f.properties.canton_id),district:districtLookup.get(f.properties.district_id),districts:(f.properties.district_ids||[f.properties.district_id].filter(Boolean)).map(id=>districtLookup.get(id)).filter(Boolean),province:provinceLookup.get(f.properties.province_id)};}
    function capitalCommuneProfile(capital){const p=capital.properties;return {type:'Feature',id:p.commune_id,properties:{layer:'communes',name:p.name,number:p.commune_number,canton_id:p.canton_id,district_id:p.district_id,district_ids:p.district_ids,district_parts:p.commune_district_parts,province_id:p.province_id,is_canton_capital:true,capital_city_id:capital.id,area_km2:p.commune_area_km2,land_area_km2:p.commune_land_area_km2,population_estimated:p.commune_population_estimated,rurality_stage:p.commune_rurality_stage,rurality_label:p.commune_rurality_label,chief_lieu_hops:0,land_connected_to_capital:true,nearest_capital_city_id:capital.id},geometry:null};}
    function showCommuneProfile(commune,{focus=false,city=null}={}){
      if(!commune)return;closeProvince();activeMunicipality=commune;selectedProvinceId=commune.id;
      const p=commune.properties,{canton,province,districts}=municipalityContext(commune);
      activeCityProfile=city||(p.capital_city_id&&profileCityLookup.get(p.capital_city_id))||null;
      card.classList.add('is-city-profile');card.classList.add('is-commune-profile');cardName.textContent=p.name;
      document.getElementById('province-card-number').textContent=`Commune ${p.number||''}${p.is_canton_capital?' · Chef-lieu':''}`;
      document.getElementById('card-population').hidden=false;const population=document.getElementById('province-card-population');population.textContent=Number.isSafeInteger(p.population_estimated)?numberFormatter.format(p.population_estimated):'À renseigner';population.classList.toggle('is-unknown',!Number.isSafeInteger(p.population_estimated));
      document.getElementById('province-population-unit').hidden=false;document.getElementById('province-population-unit').textContent='habitants · estimation simulée';
      document.getElementById('province-metropolis').hidden=true;document.getElementById('card-district-count').hidden=true;cardMap.hidden=true;cardMap.replaceChildren();
      document.getElementById('province-card-city-count').hidden=true;document.getElementById('province-card-cities').hidden=true;document.getElementById('canton-capital-summary').hidden=true;
      document.getElementById('card-election-results').hidden=true;document.getElementById('card-election-results').replaceChildren();
      for(const id of ['show-metropolis','show-vatican','show-districts','show-cantons','show-parent-province','show-parent-district'])document.getElementById(id).hidden=true;
      const details=document.getElementById('city-profile-details');details.replaceChildren();
      const row=(label,value)=>{if(value===undefined||value===null)return;const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=label;dd.textContent=String(value);details.append(dt,dd);};
      row('Statut',p.is_canton_capital?(capitalByCity.get(p.capital_city_id)?.properties.is_major_city?'Commune d’une ville majeure · chef-lieu':'Commune chef-lieu'):'Commune');
      row('Province',province?.properties.name);row(districts.length>1?'Circonscriptions':'Circonscription',districts.map(d=>d.properties.name).join(' · '));renderDistrictLinks(districts.map(d=>d.id));row('Canton',canton?.properties.name);if(p.district_parts?.length)row('Répartition électorale',p.district_parts.map(([number,population])=>`${districtLookup.get('circonscription-'+String(number).padStart(3,'0'))?.properties.name||'Circonscription '+number} : ${numberFormatter.format(population)} habitants`).join(' · '));
      row('Superficie',numberFormatter.format(p.area_km2)+' km²');
      if(p.land_area_km2>0&&Number.isSafeInteger(p.population_estimated))row('Densité terrestre simulée',numberFormatter.format(p.population_estimated/p.land_area_km2)+' habitants/km²');
      const nearest=capitalByCity.get(p.nearest_capital_city_id);if(nearest)row('Chef-lieu le plus proche par voisinage',nearest.properties.name);
      row('Distance de voisinage',p.chief_lieu_hops===0?'Commune chef-lieu':Number.isInteger(p.chief_lieu_hops)?`${p.chief_lieu_hops} frontière${p.chief_lieu_hops>1?'s':''} communale${p.chief_lieu_hops>1?'s':''}`:'Sans chemin terrestre vers un chef-lieu éligible');
      row('Ruralité de la commune',p.rurality_label);
      if(p.agglomeration_origin_id)row('Agglomération',p.agglomeration_origin_id==='metropole-edgarville'?'Métropole d’Edgarville':capitalByCanton.get(p.agglomeration_origin_id)?.properties.name);
      if(p.metropolitan_border)row('Couronne',"Périurbaine · au contact de la métropole d’Edgarville");
      const profile=canton&&electionConfig.canton_profiles.find(c=>c.canton_id===canton.id);row('Zone de référence du canton',profile?.profile_label);
      document.getElementById('city-profile').hidden=false;document.getElementById('city-profile-population-note').textContent='Population simulée dans l’enveloppe de la province, selon le statut de la commune et sa superficie terrestre.';
      document.getElementById('show-city-canton').hidden=!canton;document.getElementById('show-city-province').hidden=!province;card.hidden=false;
      if(activeCityProfile)(majorCityMarkers.get(activeCityProfile.id)||localCapitalMarkers.get(activeCityProfile.id)?.group)?.setAttribute('aria-expanded','true');
      if(focus)cardName.focus({preventScroll:true});scheduleMapPreview();
    }
    const formerCityProfile=showCityProfile;
    showCityProfile=(city,options={})=>{const capital=city&&capitalByCity.get(city.id);if(capital)showCommuneProfile(capitalCommuneProfile(capital),{...options,city});else formerCityProfile(city,options);};
    const formerProfileContext=resolveProfileContext;
    resolveProfileContext=()=>activeMunicipality?municipalityContext(activeMunicipality):formerProfileContext();
    const formerMunicipalityTerritorySelection=onTerritorySelection;
    onTerritorySelection=feature=>{municipalityPickToken++;municipalityPickPending=false;activeMunicipality=null;formerMunicipalityTerritorySelection(feature);};
    const formerMunicipalityNavigation=onMapNavigationStart;
    onMapNavigationStart=()=>{if(municipalityPickPending)closeProvince();municipalityPickToken++;municipalityPickPending=false;formerMunicipalityNavigation();};
    function municipalityContains(feature,point){
      const polygons=feature.geometry.type==='Polygon'?[feature.geometry.coordinates]:feature.geometry.coordinates;
      let bounds=municipalBounds.get(feature);if(!bounds){const points=polygons.flat(2);bounds=[Math.min(...points.map(p=>p[0])),Math.min(...points.map(p=>p[1])),Math.max(...points.map(p=>p[0])),Math.max(...points.map(p=>p[1]))];municipalBounds.set(feature,bounds);}
      const [x,y]=point;if(x<bounds[0]-1e-9||x>bounds[2]+1e-9||y<bounds[1]-1e-9||y>bounds[3]+1e-9)return false;
      function ringContains(ring){let inside=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){
        const [ax,ay]=ring[j],[bx,by]=ring[i],dx=bx-ax,dy=by-ay,cross=(x-ax)*dy-(y-ay)*dx;
        if(Math.abs(cross)<=1e-10*Math.max(1,Math.abs(dx)+Math.abs(dy))&&x>=Math.min(ax,bx)-1e-10&&x<=Math.max(ax,bx)+1e-10&&y>=Math.min(ay,by)-1e-10&&y<=Math.max(ay,by)+1e-10)return 2;
        if((ay>y)!==(by>y)&&x<(bx-ax)*(y-ay)/(by-ay)+ax)inside=!inside;
      }return inside?1:0;}
      return polygons.some(poly=>{const outer=ringContains(poly[0]);return outer===2||outer===1&&!poly.slice(1).some(r=>ringContains(r)===1);});
    }
    function loadMunicipalitySelection(canton,choose){
      showProvince(canton);cardName.textContent='Commune';cardMap.hidden=true;document.getElementById('card-population').hidden=true;
      document.getElementById('province-card-city-count').textContent='Chargement de la commune…';document.getElementById('province-card-cities').textContent='';
      const token=++municipalityPickToken;municipalityPickPending=true;
      municipalityReady=(async()=>{try{const collection=await loadCommuneCollection(canton);if(token!==municipalityPickToken)return null;
        municipalityPickPending=false;const chosen=choose(collection.features);if(chosen){showCommuneProfile(chosen);return chosen;}showProvince(canton);return null;
      }catch(error){if(token===municipalityPickToken){municipalityPickPending=false;showProvince(canton);document.getElementById('province-card-cities').textContent='Le fichier communal n’a pas pu être chargé.';}return null;}})();return municipalityReady;
    }
    function pickMunicipality(canton,coordinate){return loadMunicipalitySelection(canton,items=>items.filter(f=>municipalityContains(f,coordinate)).sort((a,b)=>a.id.localeCompare(b.id))[0]);}
    function handleMapTerritoryTap(feature,clientX,clientY){
      if(activeCountry!=='edgarville')return;
      if(cantonMode&&feature.properties.layer==='cantons'&&(globalCommuneWanted.has(feature.id)||globalCommuneNodes.has(feature.id))){
        const rect=viewport.getBoundingClientRect(),x=canonicalX((clientX-rect.left-tx)/scale),y=(clientY-rect.top-ty)/scale;
        pickMunicipality(feature,unproject([x,y]));
      }else showProvince(feature);
    }
    window.EdgarvilleMunicipalities=Object.freeze({get activeCommuneId(){return activeMunicipality?.id||null;},get ready(){return municipalityReady;},get loading(){return municipalityPickPending;},select(cantonId,communeId){const canton=cantonLookup.get(cantonId);return canton?loadMunicipalitySelection(canton,items=>items.find(f=>f.id===communeId)):Promise.resolve(null);},pick(cantonId,coordinate){const canton=cantonLookup.get(cantonId);return canton?pickMunicipality(canton,coordinate):Promise.resolve(null);}});

    const municipalHoverRules=Object.freeze({delay:50,maximumGeometryCantons:2});
    let municipalHoverCanton=null,municipalHoverEvent=null,municipalHoverFeature=null,municipalHoverTimer=null,municipalHoverToken=0,municipalHoverLoading=null,municipalHoverMarker=false;
    const municipalHoverStats={picks:0,loads:0};
    function municipalDetailVisible(cantonId){return cantonMode&&globalCommuneWanted.has(cantonId)&&globalCommuneNodes.has(cantonId);}
    function municipalHoverAllowed(){if(activeCountry!=='edgarville')return false;return mapPresentation==='political'&&!mapInteractionActive&&!viewport.classList.contains('dragging')&&communeDialog.hidden;}
    function findMunicipalityAt(collection,point){return collection.features.find(f=>municipalityContains(f,point))||null;}
    function municipalityMapPoint(event){const rect=viewport.getBoundingClientRect();return unproject([(event.clientX-rect.left-tx)/scale,(event.clientY-rect.top-ty)/scale]);}
    function clearMunicipalHover(){
      municipalHoverToken++;clearTimeout(municipalHoverTimer);municipalHoverTimer=null;municipalHoverCanton=null;municipalHoverEvent=null;municipalHoverFeature=null;municipalHoverLoading=null;municipalHoverMarker=false;
    }
    cancelMunicipalityTooltip=clearMunicipalHover;
    function refreshMunicipalityTooltip(){
      if(municipalHoverFeature&&municipalHoverEvent&&municipalHoverAllowed()&&municipalDetailVisible(municipalHoverCanton?.id))queueElectionTooltip(municipalHoverFeature,municipalHoverEvent);
    }
    function pickMunicipalHover(collection,token){
      if(token!==municipalHoverToken||!municipalHoverEvent||!municipalHoverAllowed()||!municipalDetailVisible(municipalHoverCanton?.id))return;
      municipalHoverStats.picks++;municipalHoverFeature=findMunicipalityAt(collection,municipalityMapPoint(municipalHoverEvent));
      if(municipalHoverFeature)refreshMunicipalityTooltip();else{tooltip.hidden=true;pendingTooltip=null;}
    }
    function flushMunicipalHover(){
      municipalHoverTimer=null;if(!municipalHoverCanton||!municipalHoverAllowed()||!municipalDetailVisible(municipalHoverCanton.id)||municipalityPickPending)return;
      const canton=municipalHoverCanton,token=municipalHoverToken,cached=communeCache.get(canton.id);
      if(cached){pickMunicipalHover(cached,token);return;}
      if(municipalHoverLoading===canton.id)return;
      municipalHoverLoading=canton.id;municipalHoverStats.loads++;
      loadCommuneCollection(canton).then(collection=>{if(token!==municipalHoverToken)return;municipalHoverLoading=null;pickMunicipalHover(collection,token);}).catch(()=>{if(token===municipalHoverToken){municipalHoverLoading=null;tooltip.hidden=true;pendingTooltip=null;}});
    }
    function scheduleMunicipalHover(canton,event){
      if(!municipalHoverAllowed())return;
      if(municipalHoverCanton!==canton||municipalHoverMarker){clearMunicipalHover();municipalHoverCanton=canton;tooltip.hidden=true;pendingTooltip=null;prioritizeMunicipalView([canton.id]);}
      municipalHoverEvent={clientX:event.clientX,clientY:event.clientY};
      if(municipalHoverTimer===null)municipalHoverTimer=setTimeout(flushMunicipalHover,municipalHoverRules.delay);
    }
    resolveMunicipalityTooltip=(feature,event)=>{
      if(feature.properties.layer!=='cantons'||!municipalDetailVisible(feature.id)){clearMunicipalHover();return false;}
      scheduleMunicipalHover(feature,event);return true;
    };
    moveMunicipalityTooltip=event=>{if(!municipalHoverCanton||!municipalDetailVisible(municipalHoverCanton.id))return false;scheduleMunicipalHover(municipalHoverCanton,event);return true;};
    // Le survol reste actif pendant un chargement, même si la fiche n'est pas encore visible.
    cantonsLayer.addEventListener('pointermove',event=>{if(municipalHoverCanton&&!municipalHoverMarker&&tooltip.hidden&&!pendingTooltip)moveMunicipalityTooltip(event);});
    const priorMunicipalHoverView=onMapViewUpdate;
    onMapViewUpdate=()=>{priorMunicipalHoverView();if(municipalHoverCanton&&!municipalDetailVisible(municipalHoverCanton.id))hideElectionTooltip();};
    const priorMunicipalHoverSelection=onTerritorySelection;
    onTerritorySelection=feature=>{hideElectionTooltip();priorMunicipalHoverSelection(feature);};
    const priorMunicipalHoverDialog=onCommuneDialogChange;
    onCommuneDialogChange=()=>{hideElectionTooltip();priorMunicipalHoverDialog();};
    for(const layer of [cityLayer,document.getElementById('canton-capitals-layer')]){
      layer.addEventListener('pointerover',event=>{
        const municipalCity=isMunicipalMode()&&resolveCityTarget(event.target);
        if(municipalCity?.properties.metropolitan){queueElectionTooltip(municipalCity,event);return;}
        const city=resolveCityTarget(event.target),capital=city&&capitalByCity.get(city.id);if(!capital||!municipalDetailVisible(capital.properties.canton_id))return;
        clearMunicipalHover();municipalHoverCanton=cantonLookup.get(capital.properties.canton_id);municipalHoverFeature=capitalCommuneProfile(capital);municipalHoverEvent={clientX:event.clientX,clientY:event.clientY};municipalHoverMarker=true;prioritizeMunicipalView([municipalHoverCanton.id]);refreshMunicipalityTooltip();
      });
      layer.addEventListener('pointermove',event=>{const city=isMunicipalMode()&&resolveCityTarget(event.target);if(city?.properties.metropolitan){queueElectionTooltip(city,event);return;}if(municipalHoverMarker){municipalHoverEvent={clientX:event.clientX,clientY:event.clientY};refreshMunicipalityTooltip();}});
      layer.addEventListener('pointerleave',hideElectionTooltip);layer.addEventListener('pointerdown',hideElectionTooltip);
    }
    window.EdgarvilleMunicipalHover=Object.freeze({get rules(){return municipalHoverRules;},get stats(){return {...municipalHoverStats,activeCommuneId:municipalHoverFeature?.id||null,cantonId:municipalHoverCanton?.id||null,loading:Boolean(municipalHoverLoading),cachedGeometryCantons:communeCache.size};}});

    const municipalModel=EdgarvilleMunicipalModel,municipalExpectedHash="4db785a020d3554e5a341c27a948797b8935cc55a0db50355a4ba254d51f3657",municipalWorkerSource="'use strict';\nlet generation=0,data=null,config=null,plan=null,queue=[],packets=[];\nfunction work(token){\n  if(token!==generation)return;\n  const job=queue.shift();\n  if(!job){try{const result=EdgarvilleElections.finishSimulation(plan,packets);plan=null;packets=[];postMessage({type:'complete',generation:token,result});}catch(error){postMessage({type:'error',generation:token,message:error.message});}return;}\n  try{packets.push(EdgarvilleElections.allocateProvince(plan,job));postMessage({type:'progress',generation:token,province_id:job.id,completed:packets.length,total:16});}\n  catch(error){plan=null;queue=[];packets=[];postMessage({type:'error',generation:token,message:error.message});return;}\n  setTimeout(()=>work(token),0);\n}\nonmessage=event=>{const m=event.data;\n  if(m.type==='init'){data=m.data;config=m.config;postMessage({type:'ready'});return;}\n  if(m.type==='start'){generation=m.generation;queue=[];packets=[];try{plan=EdgarvilleElections.prepareSimulation(data,config,m.input);queue=plan.jobs.slice();const token=generation;postMessage({type:'prepared',generation:token});setTimeout(()=>work(token),0);}catch(error){postMessage({type:'error',generation,message:error.message});}return;}\n  if(m.type==='prioritize'&&m.generation===generation){const ids=new Set(m.province_ids);queue=[...queue.filter(j=>ids.has(j.id)),...queue.filter(j=>!ids.has(j.id))];}\n  if(m.type==='cancel'){generation=m.generation;plan=null;queue=[];packets=[];}\n};\n";
    let municipalResults=new Map(),municipalSourceElection=null,municipalGeneration=0,municipalComplete=false,municipalError=null,municipalProvincesDone=0,municipalCooperativeSteps=0;
    let municipalWorker=null,municipalWorkerUrl=null,municipalWorkerFailed=false,municipalFlushTimer=null,municipalFallbackTimer=null,municipalCommitTimer=null;
    let municipalFallbackPlan=null,municipalQueue=[],municipalPackets=[],municipalIterator=null,municipalInput=null,municipalFormInput=null,municipalPollDraw=null,municipalKeepOpen=true,municipalCommitting=false;
    let municipalResolve=null,electionResolve=null,municipalReady=Promise.resolve(null);
    const simulationData={features:DATA.features.filter(f=>['provinces','districts','cantons'].includes(f.properties?.layer)).map(f=>({id:f.id,properties:f.properties}))};
    function municipalRow(id){const location=municipalModel.locate(id);return location?municipalModel.row(municipalResults.get(location.canton_id),location.index,{party_ids:electionParties.map(p=>p.id)}):null;}
    function municipalSnapshot(){return municipalComplete?municipalModel.snapshot(municipalSourceElection,municipalExpectedHash):null;}
    function revokeMunicipalWorkerUrl(){if(municipalWorkerUrl){URL.revokeObjectURL(municipalWorkerUrl);municipalWorkerUrl=null;}}
    function refreshMunicipalProfile(){
      if(activeCityProfile?.properties.metropolitan){refreshMetropolitanCityProfile();return;}
      if(isMunicipalMode()){
        if(!activeMunicipality)return;const box=document.getElementById('card-election-results'),row=municipalContest(activeMunicipality);box.replaceChildren();box.hidden=!row;
        if(row){html('h3',{},box,row.landscape?'Candidatures municipales':'Résultats municipaux');appendMunicipalContest(box,row);}return;
      }
      if(!activeMunicipality)return;const box=document.getElementById('card-election-results');box.replaceChildren();box.hidden=false;html('h3',{},box,'Résultat communal');const row=municipalRow(activeMunicipality.id);
      if(row){appendVotes(box,row);html('div',{class:'vote-count-note'},box,'Voix calculées dans l’enveloppe de la province ; le canton est la somme de ses communes.');}
      else html('p',{class:'vote-count-note'},box,municipalError?'Simulation indisponible.':'Répartition provinciale et communale en cours…');
    }
    const formerCommuneProfile=showCommuneProfile;
    showCommuneProfile=(commune,options)=>{formerCommuneProfile(commune,options);refreshMunicipalProfile();if(commune)prioritizeMunicipalCantons([commune.properties.canton_id]);};
    function updateMunicipalStatus(){
      document.getElementById('municipal-election-status').textContent=municipalError?'Simulation : '+municipalError:electionResult?.reporting?.active?'Soirée électorale · seuls les résultats dépouillés sont affichés':municipalComplete?`16 provinces · ${numberFormatter.format(electionConfig.municipal_electorate.commune_count)} communes · totaux vérifiés`:`Provinces → communes : ${municipalProvincesDone} / 16 provinces`;
      for(const id of ['export-municipal-json','export-municipal-csv'])document.getElementById(id).disabled=!municipalComplete;
    }
    function setElectionBusy(value){
      electionBusy=value;document.querySelector('#election-form .simulate-button').disabled=value;panel.classList.toggle('is-calculating',value);const note=document.getElementById('simulation-progress');note.hidden=!value;note.textContent=electionResult?'Recalcul en cours : la carte montre le dernier résultat validé.':'Calcul des provinces et des communes en cours…';
      document.getElementById('night-mode').disabled=value;
      for(const id of ['export-election-json','export-election-csv','export-parliament-svg'])document.getElementById(id).disabled=value||!electionResult;
      if(value){hideElectionTooltip();document.getElementById('election-integrity').textContent='Calcul en cours';document.getElementById('scenario-status').textContent='Calcul en cours…';}
    }
    function scheduleMunicipalRefresh(){
      if(municipalFlushTimer!==null)return;municipalFlushTimer=setTimeout(()=>{municipalFlushTimer=null;if(mapInteractionActive){scheduleMunicipalRefresh();return;}updateMunicipalStatus();refreshMunicipalProfile();refreshMunicipalityTooltip();if(globalCommuneTimer===null)scheduleGlobalCommunes();},100);
    }
    function clearMunicipalTimers(){clearTimeout(municipalFallbackTimer);clearTimeout(municipalCommitTimer);municipalFallbackTimer=null;municipalCommitTimer=null;municipalIterator=null;municipalFallbackPlan=null;municipalQueue=[];municipalPackets=[];}
    function resolveMunicipalPromises(result){if(electionResolve){electionResolve(result);electionResolve=null;}if(municipalResolve){municipalResolve(result?municipalSnapshot():null);municipalResolve=null;}}
    function failMunicipal(error,token=municipalGeneration){
      if(token!==municipalGeneration)return;clearMunicipalTimers();municipalWorker?.postMessage({type:'cancel',generation:token});municipalError=error.message||String(error);municipalComplete=false;setElectionBusy(false);showElectionError(municipalError);document.getElementById('election-integrity').textContent='Calcul interrompu';for(const id of ['export-election-json','export-election-csv','export-parliament-svg'])document.getElementById(id).disabled=true;resolveMunicipalPromises(null);scheduleMunicipalRefresh();
    }
    function installMunicipalResult(result){municipalResults=new Map(result.municipal_results.map(c=>[c.canton_id,c]));municipalSourceElection=result;municipalComplete=true;municipalProvincesDone=16;municipalError=null;scheduleMunicipalRefresh();}
    function acceptMunicipalComplete(result,token){
      if(token!==municipalGeneration)return;
      if(mapInteractionActive){municipalCommitTimer=setTimeout(()=>acceptMunicipalComplete(result,token),80);return;}
      if(result.distribution?.method!=='hierarchical_province_municipal_ipf_min_cost'||result.municipal_results?.length!==715||Object.values(result.checks).some(v=>!v)){failMunicipal(new Error('Résultat hiérarchique incohérent.'),token);return;}
      if(municipalPollDraw){result.parameters.poll=municipalPollDraw;result.parameters.seed_mode=municipalPollDraw.seed_mode;}
      municipalCommitTimer=null;const edited=JSON.stringify(readScenario())!==JSON.stringify(municipalFormInput);municipalCommitting=true;setElectionBusy(false);const displayed=prepareElectionPresentation(result);applyElectionResult(displayed,municipalKeepOpen||edited);if(edited)updateScenarioStatus();municipalCommitting=false;clearMunicipalTimers();resolveMunicipalPromises(displayed);
    }
    function fallbackMunicipalStep(token){
      municipalFallbackTimer=null;if(token!==municipalGeneration||municipalError)return;
      if(mapInteractionActive){municipalFallbackTimer=setTimeout(()=>fallbackMunicipalStep(token),80);return;}
      try{
        if(!municipalFallbackPlan){municipalFallbackPlan=electionEngine.prepareSimulation(simulationData,electionConfig,municipalInput);municipalQueue=municipalFallbackPlan.jobs.slice();}
        if(!municipalIterator){const job=municipalQueue.shift();if(!job){acceptMunicipalComplete(electionEngine.finishSimulation(municipalFallbackPlan,municipalPackets),token);return;}municipalIterator=electionEngine.allocateProvinceSteps(municipalFallbackPlan,job);}
        municipalCooperativeSteps++;const step=municipalIterator.next();if(step.done){municipalPackets.push(step.value);municipalIterator=null;municipalProvincesDone=municipalPackets.length;scheduleMunicipalRefresh();}
        municipalFallbackTimer=setTimeout(()=>fallbackMunicipalStep(token),10);
      }catch(error){failMunicipal(error,token);}
    }
    function startMunicipalFallback(){
      if(municipalWorker){municipalWorker.terminate();municipalWorker=null;}municipalWorkerFailed=true;revokeMunicipalWorkerUrl();clearMunicipalTimers();municipalProvincesDone=0;const token=municipalGeneration;municipalFallbackTimer=setTimeout(()=>fallbackMunicipalStep(token),10);
    }
    function startMunicipalWorker(){
      if(municipalWorkerFailed||typeof window.Worker!=='function'){startMunicipalFallback();return;}
      try{
        if(!municipalWorker){const source=engineSource('election-engine')+'\n'+municipalWorkerSource;municipalWorkerUrl=URL.createObjectURL(new Blob([source],{type:'application/javascript'}));municipalWorker=new window.Worker(municipalWorkerUrl);
          municipalWorker.onmessage=event=>{const m=event.data;revokeMunicipalWorkerUrl();if(m.generation!==undefined&&m.generation!==municipalGeneration)return;if(m.type==='progress'){municipalProvincesDone=m.completed;scheduleMunicipalRefresh();}else if(m.type==='complete')acceptMunicipalComplete(m.result,m.generation);else if(m.type==='error')failMunicipal(new Error(m.message),m.generation);};
          municipalWorker.onerror=event=>{event.preventDefault?.();startMunicipalFallback();};municipalWorker.postMessage({type:'init',data:simulationData,config:electionConfig});
        }
        municipalWorker.postMessage({type:'start',generation:municipalGeneration,input:municipalInput});
      }catch(_){startMunicipalFallback();}
    }
    function prioritizeMunicipalCantons(ids){
      const provinces=[...new Set(ids.map(id=>cantonLookup.get(id)?.properties.province_id).filter(Boolean))];if(!provinces.length)return;
      if(municipalWorker&&electionBusy)municipalWorker.postMessage({type:'prioritize',generation:municipalGeneration,province_ids:provinces});
      else if(municipalQueue.length){const wanted=new Set(provinces);municipalQueue=[...municipalQueue.filter(j=>wanted.has(j.id)),...municipalQueue.filter(j=>!wanted.has(j.id))];}
    }
    function startMunicipalElection(input=readScenario(),keepOpen=true){
      if(input?.parameters)input={...input.parameters};const prepared=prepareElectionInput(input);resolveMunicipalPromises(null);const token=++municipalGeneration;clearMunicipalTimers();municipalWorker?.postMessage({type:'cancel',generation:token});municipalInput=prepared.input;municipalPollDraw=prepared.poll;municipalFormInput=readScenario();municipalKeepOpen=keepOpen;municipalResults=new Map();municipalSourceElection=null;municipalComplete=false;municipalError=null;municipalProvincesDone=0;municipalCooperativeSteps=0;
      electionReady=new Promise(resolve=>electionResolve=resolve);municipalReady=new Promise(resolve=>municipalResolve=resolve);showElectionError('');onElectionCalculationStart(input);setElectionBusy(true);scheduleMunicipalRefresh();startMunicipalWorker();prioritizeMunicipalCantons([...globalCommuneWanted.keys()]);return electionReady;
    }
    getMunicipalCantonVotes=id=>isMunicipalMode()?municipalVoteCantons.get(id)||null:municipalResults.get(id)||null;getMunicipalElectionGeneration=()=>isMunicipalMode()?municipalVoteGeneration:municipalGeneration;prioritizeMunicipalView=prioritizeMunicipalCantons;requestElectionRun=startMunicipalElection;
    onElectionResultsChanged=result=>{if(!municipalCommitting){resolveMunicipalPromises(null);municipalGeneration++;clearMunicipalTimers();municipalWorker?.postMessage({type:'cancel',generation:municipalGeneration});setElectionBusy(false);}installMunicipalResult(result);};
    document.getElementById('export-municipal-json').addEventListener('click',()=>{if(municipalComplete)download('resultats_communaux.json',JSON.stringify(municipalSnapshot(),null,2),'application/json;charset=utf-8');});
    document.getElementById('export-municipal-csv').addEventListener('click',()=>{if(!municipalComplete)return;const lines=[['Commune','Canton','Circonscriptions','Identifiants des circonscriptions','Population des sections','Suffrages',...electionParties.map(p=>p.name),'Dépouillement']];for(const c of municipalResults.values())c.votes.forEach((votes,i)=>lines.push([municipalModel.communeId(c.canton_id,i),c.canton_id,(c.district_parts?.[i]?.map(p=>p.district_id)??(c.district_numbers?.[i]?['circonscription-'+String(c.district_numbers[i]).padStart(3,'0')]:[])).map(id=>districtLookup.get(id)?.properties.name||id).join(' | '),(c.district_parts?.[i]?.map(p=>p.district_id)??(c.district_numbers?.[i]?['circonscription-'+String(c.district_numbers[i]).padStart(3,'0')]:[])).join(' | '),c.district_parts?.[i]?.map(p=>(districtLookup.get(p.district_id)?.properties.name||p.district_id)+':'+p.population).join(' | ')??'',c.totals[i],...votes,c.reported&&!c.reported[i]?'En attente':'Dépouillée']));download('resultats_communaux.csv','\uFEFF'+lines.map(row=>row.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(';')).join('\r\n'),'text/csv;charset=utf-8');});
    window.EdgarvilleMunicipalElections=Object.freeze({run:startMunicipalElection,get:municipalRow,getCanton:id=>municipalResults.get(id)||null,get ready(){return municipalReady;},get status(){return {generation:municipalGeneration,cooperativeSteps:municipalCooperativeSteps,completedProvinces:municipalProvincesDone,completedCantons:municipalResults.size,complete:municipalComplete,error:municipalError,worker:Boolean(municipalWorker),reporting:municipalSourceElection?.reporting||null};},snapshot:municipalSnapshot});
    if(electionResult){installMunicipalResult(electionResult);electionReady=Promise.resolve(electionResult);municipalReady=Promise.resolve(municipalSnapshot());}
    // À l'ouverture, attendre la saisie du sondage : aucun tirage implicite.

    // Un seul tirage sur le fil principal avant de lancer la répartition.
    // Le Worker et son éventuel repli reçoivent les mêmes scores déjà fixés.
    prepareElectionInput=input=>{
      if(input.pageParameters){const p=input.pageParameters;displayParticipation('edgarville',p.participation,electionConfig.total_registered??2250000000,p.totalVotes);return {input:{...p,poll:undefined},poll:p.poll||null};}
      let prepared={...input};
      if(input.participation_mode==='random'){
        const participation=ElectionParticipation.draw({country:'edgarville',registered:electionConfig.total_registered??2250000000,seed:input.seed});
        prepared={...prepared,totalVotes:participation.total_votes,seed:participation.seed,participation};displayParticipation('edgarville',participation,participation.registered,participation.total_votes);
      }
      if(!prepared.poll)return {input:prepared,poll:null};
      if(!Number.isSafeInteger(prepared.totalVotes)||prepared.totalVotes<1)throw new Error('N doit être un entier strictement positif.');
      const poll=EdgarvillePoll.draw({partyIds:electionParties.map(p=>p.id),scores:prepared.poll.scores,sampleSize:prepared.poll.sampleSize,D:prepared.poll.D,seed:prepared.seed});
      if(prepared.participation)poll.seed_mode=prepared.participation.seed_mode;
      return {input:{...prepared,poll:undefined,shares:poll.percentages,seed:poll.seed},poll};
    };

    let nightSession=null,nightFinal=null,nightRequested=false,nightPaused=false,nightTickTimer=null,nightPaintTimer=null,nightCredit=0;
    const nightCheckbox=document.getElementById('night-mode'),nightPanel=document.getElementById('night-panel'),nightSpeed=document.getElementById('night-speed');try{nightCheckbox.checked=window.localStorage?.getItem('edgarville-night-mode')==='1';}catch(_){nightCheckbox.checked=false;}nightSpeed.value='10';
    const nightCapitalNames=new Map(cantonCapitals.features.map(f=>[f.properties.commune_id,f.properties.name]));
    function showSidebarResults(active){
      document.getElementById('simulation-settings').hidden=active;
      document.getElementById('roster-change-note').hidden=!(electionResult||electionBusy);
      document.getElementById('sidebar-results').hidden=!active;
      document.getElementById(active?'sidebar-parliament':'parliament-home').append(document.getElementById('parliament-chart'));
      document.getElementById('show-simulation-settings').hidden=!active;
      document.getElementById('show-live-results').hidden=active||!(nightRequested||electionResult);
      panel.setAttribute('aria-labelledby',isMunicipalMode()?'municipal-heading':active?'live-assembly-heading':'election-heading');
      document.getElementById('toggle-simulator').textContent=isMunicipalMode()?'Municipales':active?'Résultats':'Simulation';
      panel.scrollTop=0;
      scenario.open=!active;
    }
    document.getElementById('show-simulation-settings').addEventListener('click',()=>showSidebarResults(false));
    document.getElementById('show-live-results').addEventListener('click',()=>showSidebarResults(true));
    document.getElementById('close-election-panel').addEventListener('click',()=>{setPanelOpen(false);document.getElementById('toggle-simulator').focus();});
    function updateSidebarTally(result){
      window.EdgarvilleTvResults?.update({result,parties:electionParties,progressive:nightRequested,paused:nightPaused,capacity:electionConfig.hemicycle.seats.length});
      const reporting=result?.reporting;
      const percent=result&&!reporting||reporting?.complete?100:Math.min(99.99,reporting?.counted_percent??0);
      document.getElementById('sidebar-state').textContent=!result?'Calcul en cours':!reporting||reporting.complete?'Résultat définitif':nightPaused?'En pause':'Résultat provisoire';
      document.getElementById('sidebar-seats').textContent=`${result?.seats.total_count??0} / ${electionConfig.hemicycle.seats.length} sièges`;
      document.getElementById('sidebar-counted').textContent=percentFormat.format(percent)+' % dépouillés';
      const votes=document.getElementById('night-national-votes');
      votes.replaceChildren();
      appendVotes(votes,nationalTallyVotes(result));
    }
    function nightName(unit){if(unit.name)return unit.name;return nightCapitalNames.get(unit.id)||'Commune '+unit.id.slice(8).split('-').map((p,i)=>i===2?p:String(Number(p))).join('.');}
    function cancelNightTimers(){clearTimeout(nightTickTimer);clearTimeout(nightPaintTimer);nightTickTimer=null;nightPaintTimer=null;nightCredit=0;}
    function clearNightScreen(){
      hideElectionTooltip();electionResult=null;localResults=new Map();cantonResults=new Map();provincialResults=new Map();delete DATA.election_simulation;paintedResult=null;
      for(const id of ['seat-results','province-seat-results','national-50','national-40','night-national-votes','night-vote-bar'])document.getElementById(id).replaceChildren();
      document.getElementById('national-vote-total').textContent='0 voix dépouillées';document.getElementById('leading-party').textContent='Résultats masqués jusqu’au dépouillement.';document.getElementById('draw-seed-summary').textContent='';document.getElementById('card-election-results').replaceChildren();
      for(let i=0;i<6;i++)document.getElementById('seat-footer-'+i).textContent='0';document.getElementById('seat-footer-percent').textContent='—';
      const chart=document.getElementById('parliament-chart'),g=electionConfig.hemicycle;chart.replaceChildren();for(const [x,y] of g.seats)el('circle',{cx:(g.margin+g.canvas_size*x).toFixed(2),cy:(g.margin+g.canvas_size*(1-y)).toFixed(2),r:(g.radius*g.canvas_size).toFixed(2),fill:'#d9dfd8','data-party-id':'unassigned'},chart);
      updateSidebarTally(null);renderProvincialSeatMarkers();
      if(mapMode.value!=='rurality')for(const layer of [districtsLayer,cantonsLayer,subdivisionLayer])for(const node of layer.children)node.setAttribute('style','');
      for(const record of globalCommuneNodes.values()){record.partyNodes.forEach(node=>node.remove());record.partyNodes=[];record.partyGeneration=-1;record.partyResult=null;}setMapAttribute(communalPartyLayer,'display','none');scheduleMapPreview();
    }
    function paintNight(result=electionResult){
      updateSidebarTally(result);
      const r=result?.reporting;if(!r)return;nightPanel.hidden=false;
      document.getElementById('night-state').textContent=r.complete?'Terminé':nightPaused?'En pause':'En direct';document.getElementById('night-percent').textContent=percentFormat.format(r.complete?100:Math.min(99.99,r.counted_percent))+' %';
      document.getElementById('night-total').textContent=`${numberFormatter.format(r.reported_votes)} / ${numberFormatter.format(r.expected_votes)} voix`;
      document.getElementById('night-progress').setAttribute('aria-valuenow',String(r.counted_percent));document.getElementById('night-progress-fill').setAttribute('style',`width:${r.counted_percent}%`);
      document.getElementById('night-metropole-share').textContent=percentFormat.format(r.metropolitan_vote_percent)+' %';
      document.getElementById('night-phase').textContent=r.complete?`${numberFormatter.format(r.counted_units)} unités dépouillées · résultats définitifs`:r.phase.label;
      document.getElementById('night-pause').disabled=r.complete;document.getElementById('night-pause').textContent=nightPaused?'Reprendre':'Pause';document.getElementById('night-step').disabled=r.complete;document.getElementById('night-replay').disabled=!nightFinal;
      const units=r.last_batch,volume=units.reduce((s,u)=>s+u.total_votes,0);document.getElementById('night-batch').textContent=units.length?`Dernier lot : ${units.length} unité${units.length>1?'s':''} · +${numberFormatter.format(volume)} voix`:'En attente du premier lot de 5 à 10 communes.';
      const list=document.getElementById('night-last-list');list.replaceChildren();for(const unit of units){const li=html('li',{},list);html('strong',{},li,nightName(unit));html('span',{},li,numberFormatter.format(unit.total_votes)+' voix · '+(unit.kind==='commune'?municipalRurality.rules.labels[unit.stage]:unit.kind==='foreign_electorate'?'Électorat de l’étranger':unit.kind==='metropolitan_bureau'?'Bureau métropolitain':'Vatican'));}
      const bar=document.getElementById('night-vote-bar');bar.replaceChildren();for(let j=0;j<electionParties.length;j++){const n=result.national.votes[j],p=result.total_votes?100*n/result.total_votes:0;if(!n)continue;html('i',{'data-party-id':electionParties[j].id,style:`width:${p}%;background:${electionParties[j].color}`,title:`${electionParties[j].name} : ${numberFormatter.format(n)} voix · ${percentFormat.format(p)} %`},bar);}
    }
    afterElectionPresentation=paintNight;
    function publishNight(){
      nightPaintTimer=null;if(!nightSession)return;if(mapInteractionActive){nightPaintTimer=setTimeout(publishNight,80);return;}
      const result=nightSession.view();municipalGeneration++;municipalCommitting=true;presentElectionResult(result);municipalCommitting=false;
    }
    function scheduleNightPaint(immediate=false){if(immediate){clearTimeout(nightPaintTimer);nightPaintTimer=null;publishNight();}else if(nightPaintTimer===null)nightPaintTimer=setTimeout(publishNight,250);}
    function scheduleNightTick(){
      clearTimeout(nightTickTimer);nightTickTimer=null;if(!nightSession||nightPaused||isMunicipalMode()||nightSession.status().complete)return;
      const speed=Number(nightSpeed.value)||10,delay=Math.max(16,1000/speed);
      nightTickTimer=setTimeout(()=>{nightTickTimer=null;if(!nightSession||nightPaused)return;nightCredit+=speed*delay/1000;let batches=0;while(nightCredit>=1&&batches<64&&!nightSession.status().complete){nightSession.step();nightCredit--;batches++;}const complete=nightSession.status().complete;scheduleNightPaint(complete);if(!complete)scheduleNightTick();},delay);
    }
    function startNight(result){cancelNightTimers();nightFinal=result;nightSession=EdgarvilleElectionNight.create(result,electionConfig,electionEngine);nightPaused=isMunicipalMode();nightPanel.hidden=false;const first=nightSession.view();scheduleNightTick();return first;}
    onElectionCalculationStart=input=>{
      cancelNightTimers();nightSession=null;nightFinal=null;nightRequested=Boolean(input?.poll||nightCheckbox.checked);nightCheckbox.checked=nightRequested;nightPanel.hidden=!nightRequested;
      showSidebarResults(true);setPanelOpen(true);
      if(nightRequested){clearNightScreen();document.getElementById('night-state').textContent='Calcul masqué';document.getElementById('night-percent').textContent='0,00 %';document.getElementById('night-total').textContent='Préparation des résultats…';document.getElementById('night-phase').textContent='Le dépouillement commencera après le calcul.';document.getElementById('night-progress-fill').setAttribute('style','width:0');document.getElementById('night-progress').setAttribute('aria-valuenow','0');for(const id of ['night-pause','night-step','night-replay'])document.getElementById(id).disabled=true;}
    };
    prepareElectionPresentation=result=>nightRequested?startNight(result):result;
    function pauseNight(value){if(!nightSession)return;nightPaused=Boolean(value);clearTimeout(nightTickTimer);nightTickTimer=null;nightCredit=0;scheduleNightPaint(true);if(!nightPaused)scheduleNightTick();}
    function stepNight(count=1){if(!nightSession)return null;nightPaused=true;clearTimeout(nightTickTimer);nightTickTimer=null;nightCredit=0;const n=Math.max(1,Math.min(1000,Math.floor(Number(count)||1)));for(let i=0;i<n&&!nightSession.status().complete;i++)nightSession.step();scheduleNightPaint(true);return nightSession.status();}
    function replayNight(){if(!nightFinal||electionBusy)return null;showSidebarResults(true);setPanelOpen(true);startNight(nightFinal);scheduleNightPaint(true);return nightSession.status();}
    nightCheckbox.addEventListener('change',()=>{try{window.localStorage?.setItem('edgarville-night-mode',nightCheckbox.checked?'1':'0');}catch(_){}});
    document.getElementById('night-pause').addEventListener('click',()=>pauseNight(!nightPaused));document.getElementById('night-step').addEventListener('click',()=>stepNight());document.getElementById('night-replay').addEventListener('click',replayNight);nightSpeed.addEventListener('change',()=>{nightCredit=0;scheduleNightTick();});
    if(!electionResult){clearNightScreen();scenario.open=true;document.getElementById('election-integrity').textContent='En attente du sondage';document.getElementById('scenario-status').textContent='Saisir le sondage avant de lancer';document.getElementById('municipal-election-status').textContent='En attente du sondage et de sa taille d’échantillon.';}
    window.EdgarvilleNight=Object.freeze({start(){nightCheckbox.checked=true;return runElection(true);},pause(){pauseNight(true);},resume(){pauseNight(false);},step:stepNight,replay:replayNight,get status(){return nightSession?{...nightSession.status(),paused:nightPaused,speed:Number(nightSpeed.value)}:{active:false,preparing:nightRequested&&electionBusy};}});
    let electionRosterUndo=null;
    function saveElectionDraft(){
      try{window.localStorage?.setItem('edgarville-election-parties-v1',JSON.stringify(electionParties));window.localStorage?.setItem('edgarville-election-v2',JSON.stringify({...readScenario(),affinity_revision:electionConfig.geographic_model.affinity_revision}));}catch(_){}
    }
    function rebuildPartyAffinityInputs(){
      affinityInputs.clear();provinceAffinityInputs.clear();
      for(const [model,rootId,target,prefix] of [[electionConfig.geographic_model,'affinity-inputs',affinityInputs,'affinity'],[electionConfig.province_model,'province-affinity-inputs',provinceAffinityInputs,'province-affinity']]){
        const root=document.getElementById(rootId);root.replaceChildren();
        for(const party of electionParties){const row=html('tr',{},root);html('th',{title:party.name},row,party.affinity_table_label||party.short);const inputs=new Map();
          for(const category of model.categories){const cell=html('td',{},row),input=html('input',{id:`${prefix}-${party.id}-${category.id}`,type:'number',min:0,step:'any','aria-label':`${party.name}, ${category.label}`},cell);inputs.set(category.id,input);input.addEventListener('input',updateScenarioStatus);}target.set(party.id,inputs);
        }
      }
      const foreign=document.getElementById('foreign-affinity-results');foreign.replaceChildren();
      for(const party of electionParties){const tr=html('tr',{},foreign);html('td',{},tr,party.short);for(const region of electionConfig.foreign_electorate.regions)html('td',{},tr,String(region.affinities[party.id]).replace('.',','));}
    }
    function changeElectionParties(next,scenarioValue=null){
      const previous=readScenario(),previousScroll=panel.scrollTop;
      configureElectionParties(next);partyIndex.clear();electionParties.forEach((party,i)=>partyIndex.set(party.id,i));
      renderPartyInputs();rebuildPartyAffinityInputs();
      const value=typeof scenarioValue==='function'?scenarioValue():scenarioValue||previous;
      const scores=Object.fromEntries(electionParties.map(p=>[p.id,(value.poll?.scores||value.shares)?.[p.id]??p.default_share]));
      fillScenario({...value,shares:scores,poll:{sampleSize:1000,D:300,...value.poll,scores}});
      // Les tableaux de résultats et les Workers utilisent l'ordre des partis.
      // Une nouvelle liste ouvre donc une nouvelle soirée, sans ancien vecteur de voix.
      cancelNightTimers();nightSession=null;nightFinal=null;nightRequested=false;nightPaused=true;nightPanel.hidden=true;
      resolveMunicipalPromises(null);municipalGeneration++;clearMunicipalTimers();municipalWorker?.terminate();municipalWorker=null;revokeMunicipalWorkerUrl();
      municipalResults=new Map();municipalSourceElection=null;municipalComplete=false;municipalError=null;municipalProvincesDone=0;
      electionReady=Promise.resolve(null);municipalReady=Promise.resolve(null);setElectionBusy(false);clearNightScreen();scheduleMunicipalRefresh();showSidebarResults(false);
      showElectionError('');scenario.open=true;panel.scrollTop=previousScroll;saveElectionDraft();
      return electionParties;
    }
    function rosterSnapshot(){return {parties:JSON.parse(JSON.stringify(electionParties)),scenario:readScenario()};}
    function showRosterFeedback(message){document.getElementById('roster-feedback-text').textContent=message;document.getElementById('roster-feedback').hidden=false;}
    function removeElectionParty(id){
      const party=electionParties.find(p=>p.id===id);if(!party)return false;
      if(electionParties.length<=2){showElectionError('Conservez au moins deux partis pour lancer une élection.');return false;}
      const snapshot=rosterSnapshot();changeElectionParties(electionParties.filter(p=>p.id!==id));electionRosterUndo=snapshot;showRosterFeedback(party.short+' supprimé.');
      const next=document.querySelector('.party-remove:not(:disabled)')||document.getElementById('add-election-party');next.focus({preventScroll:true});return true;
    }
    function addElectionParty(value){
      const name=String(value.name||'').trim(),short=String(value.short||'').trim(),color=String(value.color||'#6b88a5'),score=Number(value.score??0);
      if(!name||name.length>90||!short||short.length>14)throw new Error('Renseignez le nom et le sigle du parti.');
      if(!/^#[0-9a-f]{6}$/i.test(color)||!Number.isFinite(score)||score<0||score>100)throw new Error('Le score doit être compris entre 0 et 100 %.');
      if(electionParties.some(p=>p.name.toLocaleLowerCase('fr-FR')===name.toLocaleLowerCase('fr-FR')||p.short.toLocaleLowerCase('fr-FR')===short.toLocaleLowerCase('fr-FR')))throw new Error('Ce nom ou ce sigle est déjà utilisé.');
      const slug=short.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'parti';let id='custom-'+slug,n=2;while(partyIndex.has(id))id='custom-'+slug+'-'+n++;
      const snapshot=rosterSnapshot(),party={id,name,short,color,default_share:score,ideology:'',affinity_table_label:short};
      changeElectionParties([...electionParties,party]);electionRosterUndo=snapshot;showRosterFeedback(short+' ajouté.');setPartyComposerOpen(false);document.getElementById('share-'+id).focus({preventScroll:true});return id;
    }
    function resetElectionSettings(){
      electionConfig.geographic_model.affinities=JSON.parse(JSON.stringify(defaultElectionRoster.local));electionConfig.province_model.affinities=JSON.parse(JSON.stringify(defaultElectionRoster.provinces));
      electionConfig.foreign_electorate.regions.forEach((r,i)=>r.affinities={...defaultElectionRoster.foreign[i]});
      changeElectionParties(defaultElectionRoster.parties,()=>({...electionEngine.defaults(electionConfig),seed:null,poll:{scores:Object.fromEntries(electionParties.map(p=>[p.id,p.default_share])),sampleSize:1000,D:300}}));
      electionRosterUndo=null;document.getElementById('roster-feedback').hidden=true;setPartyComposerOpen(false);nightSpeed.value='10';document.getElementById('settings-night-speed').value='10';panel.scrollTop=0;
      try{window.localStorage?.setItem('edgarville-night-speed','10');}catch(_){}
    }
    function setPartyComposerOpen(open){
      document.getElementById('party-composer').hidden=!open;document.getElementById('add-election-party').hidden=open;document.getElementById('add-election-party').setAttribute('aria-expanded',String(open));
      document.getElementById('party-composer-error').hidden=true;
      if(open)document.getElementById('new-party-name').focus();
      else{for(const id of ['new-party-name','new-party-short'])document.getElementById(id).value='';document.getElementById('new-party-score').value='0';}
    }
    document.getElementById('add-election-party').addEventListener('click',()=>setPartyComposerOpen(true));
    document.getElementById('cancel-election-party').addEventListener('click',()=>{setPartyComposerOpen(false);document.getElementById('add-election-party').focus();});
    function confirmPartyComposer(){if(document.getElementById('new-party-hex')?.reportValidity()===false)return;try{const score=document.getElementById('new-party-score').value;if(score.trim()==='')throw new Error('Renseignez un score, même égal à 0.');addElectionParty({name:document.getElementById('new-party-name').value,short:document.getElementById('new-party-short').value,color:document.getElementById('new-party-color').value,score});}catch(error){const box=document.getElementById('party-composer-error');box.textContent=error.message;box.hidden=false;}}
    document.getElementById('confirm-election-party').addEventListener('click',confirmPartyComposer);
    document.getElementById('party-composer').addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();confirmPartyComposer();}else if(event.key==='Escape'){event.preventDefault();setPartyComposerOpen(false);document.getElementById('add-election-party').focus();}});
    document.getElementById('undo-election-party').addEventListener('click',()=>{if(!electionRosterUndo)return;const value=electionRosterUndo;changeElectionParties(value.parties,value.scenario);electionRosterUndo=null;document.getElementById('roster-feedback').hidden=true;});
    const settingsNightSpeed=document.getElementById('settings-night-speed');
    for(const option of nightSpeed.options)settingsNightSpeed.append(option.cloneNode(true));settingsNightSpeed.value=nightSpeed.value;
    settingsNightSpeed.addEventListener('change',()=>{nightSpeed.value=settingsNightSpeed.value;nightSpeed.dispatchEvent(new Event('change'));try{window.localStorage?.setItem('edgarville-night-speed',nightSpeed.value);}catch(_){}});
    nightSpeed.addEventListener('change',()=>{settingsNightSpeed.value=nightSpeed.value;try{window.localStorage?.setItem('edgarville-night-speed',nightSpeed.value);}catch(_){}});
    try{const savedSpeed=window.localStorage?.getItem('edgarville-night-speed');if(Array.from(nightSpeed.options).some(o=>o.value===savedSpeed)){nightSpeed.value=savedSpeed;settingsNightSpeed.value=savedSpeed;}}catch(_){}
    scenario.open=true;


    // Les courbes sont précompilées. Seuls les tronçons dans le cadre ont des nœuds SVG.
    const railwayData=window.MapPageData.railwayData,railwayLayer=document.getElementById('railways-layer'),railwayLegend=document.getElementById('railway-legend');
    const railwayRules=Object.freeze({lgvMinimumZoom:.65,intercityMinimumZoom:5,stationsMinimumZoom:7,settleDelay:24,maximumRetainedTiles:24});
    const railwayStats={reconciliations:0,pathUpdates:0,stationUpdates:0,maximumVisibleTiles:0};
    let railwaysEnabled=false,railwayTimer=null,railwayModes='';const railwayNodes=new Map(),railwayRetained=new Map();
    const railwayTerLayer=el('g',{'pointer-events':'none',id:'ter-layer',display:'none'},railwayLayer),railwayIntercityLayer=el('g',{'pointer-events':'none'},railwayLayer),railwayLgvLayer=el('g',{'pointer-events':'none'},railwayLayer),railwayTerStationLayer=el('g',{'pointer-events':'none',display:'none'},railwayLayer),railwayStationLayer=el('g',{'pointer-events':'none'},railwayLayer);
    const railwayTunnelLayer=el('g',{id:'submarine-lgv-layer','pointer-events':'none'},railwayLayer),tunnelRecords=[];
    for(const tunnel of railwayData.tunnels){
      const group=el('g',{'data-tunnel-id':tunnel.id},railwayTunnelLayer);
      el('title',{},group).textContent='LGV souterraine '+tunnel.properties.name+' — TGV';
      el('path',{d:tunnel.path,fill:'none',stroke:'#fff','stroke-width':5.4,'stroke-linecap':'round','vector-effect':'non-scaling-stroke'},group);
      el('path',{class:'railway-tunnel',d:tunnel.path,fill:'none',stroke:'#7650a5','stroke-width':3,'stroke-dasharray':'8 5','stroke-linecap':'round','vector-effect':'non-scaling-stroke'},group);
      const ends=[tunnel.geometry.coordinates[0],tunnel.geometry.coordinates.at(-1)].map(project),circles=ends.map(p=>el('circle',{cx:p[0],cy:p[1],r:3,fill:'#fff',stroke:'#7650a5','stroke-width':1.5,'vector-effect':'non-scaling-stroke'},group));
      const portal=tunnel.properties.portals,mid=portal?[(portal[0][0]+portal[1][0])/2,(portal[0][1]+portal[1][1])/2]:[(ends[0][0]+ends[1][0])/2,(ends[0][1]+ends[1][1])/2],labelGroup=el('g',{},group);
      const label=el('text',{x:0,y:-9,'text-anchor':'middle',fill:'#7650a5','font-family':'Inter,system-ui,sans-serif','font-size':11,'font-weight':600,stroke:'#fff','stroke-width':3.5,'paint-order':'stroke','stroke-linejoin':'round'},labelGroup);label.textContent=tunnel.properties.name;
      tunnelRecords.push({group,circles,labelGroup,mid});
    }
    function syncSubmarineLgv(){setMapAttribute(railwayTunnelLayer,'display',railwaysEnabled?'inline':'none');for(const r of tunnelRecords){for(const c of r.circles)setMapAttribute(c,'r',3.3/scale);setMapAttribute(r.labelGroup,'transform','translate('+r.mid[0]+' '+r.mid[1]+') scale('+(1/scale)+')');}}
    function focusRailTunnel(id){const tunnel=railwayData.tunnels.find(t=>t.id===id);if(!tunnel)return false;setMapPresentation('railway');const ps=tunnel.geometry.coordinates.map(project),xs=ps.map(p=>p[0]),ys=ps.map(p=>p[1]),x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);scale=Math.max(fitScale,Math.min((width-130)/Math.max(x1-x0,10),(height-150)/Math.max(y1-y0,10))*.85);tx=width*.56-(x0+x1)/2*scale;ty=height*.48-(y0+y1)/2*scale;update();viewport.focus({preventScroll:true});return true;}
    for(const button of document.querySelectorAll('[data-rail-tunnel]'))button.addEventListener('click',()=>focusRailTunnel(button.dataset.railTunnel));

    // Deux voies accolées pour une LGV ; une voie pour une ligne classique.
    // Les bandes blanches alternent à l'intérieur des deux bords noirs de chaque voie.
    const railwaySymbols={
      lgv:[{stroke:'#fff','stroke-width':7.4},{stroke:'#202020','stroke-width':6.2},{stroke:'#fff','stroke-width':5,'stroke-dasharray':'5.5 5.5','stroke-linecap':'butt'},{stroke:'#202020','stroke-width':3},{stroke:'#fff','stroke-width':1.8}],
      intercity:[{stroke:'#fff','stroke-width':3.6},{stroke:'#202020','stroke-width':2.4},{stroke:'#fff','stroke-width':1.2,'stroke-dasharray':'5.5 5.5','stroke-linecap':'butt'}],
      ter:[{stroke:'#fff','stroke-width':1.9},{stroke:'#202020','stroke-width':1.1},{stroke:'#fff','stroke-width':.45,'stroke-dasharray':'3 3','stroke-linecap':'butt'}]
    };
    function railwayPaths(path,kind,parent){
      const common={d:path,fill:'none','stroke-linecap':'round','stroke-linejoin':'round','vector-effect':'non-scaling-stroke','pointer-events':'none'};
      return railwaySymbols[kind].map((style,i)=>el('path',{...common,...style,class:i===1?'railway-'+kind:'railway-marking'},parent));
    }
    function railwayVisible(bounds,pad=160){return horizontalVisible(bounds[0],bounds[2],(-pad-tx)/scale,(width+pad-tx)/scale)&&bounds[1]*scale+ty<=height+pad&&bounds[3]*scale+ty>=-pad;}
    function detachRailwayTile(id,keep=true){
      const record=railwayNodes.get(id);if(!record)return;
      [...record.lgv,...record.intercity,record.station].filter(Boolean).forEach(n=>n.remove());railwayNodes.delete(id);
      if(keep){railwayRetained.delete(id);railwayRetained.set(id,record);while(railwayRetained.size>railwayRules.maximumRetainedTiles)railwayRetained.delete(railwayRetained.keys().next().value);}
    }
    function railwayStationPath(stations,r,filter=true){let path='';for(const[x,y]of stations){if(filter&&!pointInMapFrame(x,y,18))continue;path+='M'+(x-r)+','+y+'A'+r+','+r+' 0 1 0 '+(x+r)+','+y+'A'+r+','+r+' 0 1 0 '+(x-r)+','+y+'Z';}return path;}
    function reconcileRailways(){
      /* Metro : ne pas dessiner une deuxième fois les voies masquées. */
      if(railwaysEnabled&&window.EdgarvilleRailMetro&&window.EdgarvilleCommercialLines?.enabled){railwayTimer=null;setMapAttribute(railwayLayer,'display','inline');const zoom=scale/fitScale;railwayLegend.hidden=false;document.getElementById('railway-legend-intercity').hidden=zoom<railwayRules.intercityMinimumZoom;return;}

      railwayTimer=null;if(mapInteractionActive||!communeDialog.hidden)return;railwayStats.reconciliations++;
      const zoom=scale/fitScale,lgv=railwaysEnabled&&zoom>=railwayRules.lgvMinimumZoom,intercity=railwaysEnabled&&zoom>=railwayRules.intercityMinimumZoom,stations=railwaysEnabled&&zoom>=railwayRules.stationsMinimumZoom;
      const modes=[lgv,intercity,stations].join(':');let dirty=modes!==railwayModes;railwayModes=modes;
      const wanted=new Map(lgv?railwayData.tiles.filter(t=>railwayVisible(t.bounds)&&(t.paths.lgv||intercity&&t.paths.intercity||stations&&t.stations.length)).map(t=>[t.id,t]):[]);
      for(const id of [...railwayNodes.keys()])if(!wanted.has(id)){detachRailwayTile(id);dirty=true;}
      setMapAttribute(railwayLayer,'display',lgv?'inline':'none');setMapAttribute(railwayLgvLayer,'display',lgv?'inline':'none');setMapAttribute(railwayIntercityLayer,'display',intercity?'inline':'none');setMapAttribute(railwayStationLayer,'display',stations?'inline':'none');
      railwayLegend.hidden=!lgv;document.getElementById('railway-legend-intercity').hidden=!intercity;syncSubmarineLgv();
      for(const [id,tile] of wanted){
        let record=railwayNodes.get(id);
        if(!record){record=railwayRetained.get(id)||{lgv:[],intercity:[],station:null,stationScale:null};railwayRetained.delete(id);railwayNodes.set(id,record);for(const n of record.lgv)railwayLgvLayer.append(n);for(const n of record.intercity)railwayIntercityLayer.append(n);if(record.station)railwayStationLayer.append(record.station);dirty=true;}
        if(!record.lgv.length&&tile.paths.lgv){record.lgv=railwayPaths(tile.paths.lgv,'lgv',railwayLgvLayer);railwayStats.pathUpdates++;}
        if(intercity&&!record.intercity.length&&tile.paths.intercity){record.intercity=railwayPaths(tile.paths.intercity,'intercity',railwayIntercityLayer);railwayStats.pathUpdates++;}
        if(stations&&tile.stations.length){
          if(!record.station)record.station=el('path',{class:'railway-station',fill:'#fff',stroke:'#202020','stroke-width':.85,'vector-effect':'non-scaling-stroke','pointer-events':'none'},railwayStationLayer);
          const path=railwayStationPath(tile.stations,2.8/scale);if(record.station.getAttribute('d')!==path){setMapAttribute(record.station,'d',path);railwayStats.stationUpdates++;dirty=true;}record.stationScale=scale;
        }
      }
      railwayStats.maximumVisibleTiles=Math.max(railwayStats.maximumVisibleTiles,railwayNodes.size);if(dirty)scheduleMapPreview();
    }
    function scheduleRailways(){clearTimeout(railwayTimer);railwayTimer=null;if(!mapInteractionActive)railwayTimer=setTimeout(reconcileRailways,railwayRules.settleDelay);}
    const priorRailwayView=onMapViewUpdate,priorRailwayNavigation=onMapNavigationStart,priorRailwayDialog=onCommuneDialogChange;
    onMapViewUpdate=()=>{priorRailwayView();scheduleRailways();};
    onMapNavigationStart=()=>{priorRailwayNavigation();clearTimeout(railwayTimer);railwayTimer=null;};
    onCommuneDialogChange=()=>{priorRailwayDialog();scheduleRailways();};
    function setRailwaysEnabled(value){railwaysEnabled=activeCountry==='edgarville'&&Boolean(value);if(!railwaysEnabled){for(const id of [...railwayNodes.keys()])detachRailwayTile(id);setMapAttribute(railwayLayer,'display','none');railwayLegend.hidden=true;scheduleMapPreview();}syncSubmarineLgv();scheduleRailways();syncTerRailways();return railwaysEnabled;}
    appendRailwayExport=clone=>{
      const layer=clone.querySelector('#railways-layer');if(!layer)return;layer.replaceChildren();if(!railwaysEnabled){layer.remove();return;}layer.removeAttribute('display');
      appendTerRailwayExport(layer);
      for(const kind of ['intercity','lgv']){const path=railwayData.tiles.map(t=>t.paths[kind]).join('');if(path)railwayPaths(path,kind,layer);}const tunnels=railwayTunnelLayer.cloneNode(true);tunnels.removeAttribute('display');layer.append(tunnels);
      el('path',{d:railwayStationPath(railwayData.tiles.flatMap(t=>t.stations),2.8,false),fill:'#fff',stroke:'#202020','stroke-width':.85,'vector-effect':'non-scaling-stroke'},layer);
    };

    function railwayPathLines(path){const lines=[];let cursor=null,line=null;
      function cubic(a,b,c,d,depth=0){const chord=[d[0]-a[0],d[1]-a[1]],length=Math.hypot(...chord)||1,flat=Math.max(Math.abs(chord[0]*(a[1]-b[1])-chord[1]*(a[0]-b[0])),Math.abs(chord[0]*(a[1]-c[1])-chord[1]*(a[0]-c[0])))/length;if(depth>15||flat<.002){line.push([d[0]/100,(sourceHeight-d[1])/100]);return;}const ab=[(a[0]+b[0])/2,(a[1]+b[1])/2],bc=[(b[0]+c[0])/2,(b[1]+c[1])/2],cd=[(c[0]+d[0])/2,(c[1]+d[1])/2],e=[(ab[0]+bc[0])/2,(ab[1]+bc[1])/2],f=[(bc[0]+cd[0])/2,(bc[1]+cd[1])/2],m=[(e[0]+f[0])/2,(e[1]+f[1])/2];cubic(a,ab,e,m,depth+1);cubic(m,f,cd,d,depth+1);}
      for(const command of path.matchAll(/([MC])([^MC]*)/g)){const v=command[2].match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/g)?.map(Number)||[];if(command[1]==='M'){cursor=v;line=[[v[0]/100,(sourceHeight-v[1])/100]];lines.push(line);}else{cubic(cursor,v.slice(0,2),v.slice(2,4),v.slice(4,6));cursor=v.slice(4,6);}}return lines;}
    railwayExportFeatures=()=>{if(!railwaysEnabled)return [];const features=['lgv','intercity'].map(kind=>({type:'Feature',id:'reseau-'+kind,properties:{layer:'railways',kind,name:kind==='lgv'?'LGV — services express':'Voies Intercités',track_count:kind==='lgv'?2:1},geometry:{type:'MultiLineString',coordinates:railwayData.tiles.flatMap(t=>railwayPathLines(t.paths[kind]))}}));return [...features,...terRailwayExportFeatures(),...railwayData.tunnels.map(({path,...feature})=>feature)];};
    const trainServiceData=window.MapPageData.trainServiceData;
    const terServiceData=window.MapPageData.terServiceData;
    const terLineCache=new Map(),terRuntimeLines=[],terSearchCache={query:null,stations:null};
    function decodeTerLine(line){
      let value=terLineCache.get(line.id);if(value){terLineCache.delete(line.id);terLineCache.set(line.id,value);return value;}
      const record=terServiceData.lines[line.ter_index],refs=record[3],first=terServiceData.tracks[Math.abs(refs[0])-1];
      const nodes=[refs[0]>0?first[1]:first[2]],paths=[],trackIds=[],directions=[];
      for(const ref of refs){const t=terServiceData.tracks[Math.abs(ref)-1];nodes.push(ref>0?t[2]:t[1]);trackIds.push(t[0]);directions.push(ref>0?1:-1);if(ref>0)paths.push(t[4]);else{
        const commands=t[4].match(/[MC][^MC]*/g),curves=[];let current=commands[0].slice(1).match(/-?\d+(?:\.\d+)?/g).map(Number);
        for(const command of commands.slice(1)){const v=command.slice(1).match(/-?\d+(?:\.\d+)?/g).map(Number);curves.push([current,[v[0],v[1]],[v[2],v[3]],[v[4],v[5]]]);current=[v[4],v[5]];}
        const reversed=curves.reverse().map(c=>c.reverse());paths.push('M'+reversed[0][0].join(',')+reversed.map(c=>'C'+c.slice(1).map(p=>p.join(',')).join(' ')).join(''));
      }
      }
      const details=(record[8]||nodes).map(i=>{const s=terServiceData.stations[i];return {id:s[0],name:s[1],position:[s[2],s[3]]};});
      value={path:paths.join(''),stop_details:details,stops:details.map(s=>s.id),path_nodes:nodes.map(i=>terServiceData.stations[i][0]),tracks:trackIds,track_directions:directions};
      terLineCache.set(line.id,value);while(terLineCache.size>12)terLineCache.delete(terLineCache.keys().next().value);return value;
    }
    for(let i=0;i<terServiceData.lines.length;i++){
      const r=terServiceData.lines[i],a=terServiceData.stations[r[0]],b=terServiceData.stations[r[1]],number=i+1;
      const line={id:'ter-line-'+String(number).padStart(5,'0'),kind:'ter',number,code:'TER '+number,name:'TER '+a[1]+' — '+b[1],label:'TER '+number+' '+a[1]+' — '+b[1],from:a[0],to:b[0],from_name:a[1],to_name:b[1],color:r[2],text_color:'#ffffff',ter_index:i,length_km:r[4],bounds:r[5],anchors:r[6],start_position:[a[2],a[3]],end_position:[b[2],b[3]],all_stations_stop:true,bidirectional:true,service_type:'ter_omnibus_intercity_connections',terminus_type:'intercity_connection',stop_count:r[8]?.length??r[3].length+1,indicative_running_minutes:r[7],intercity_connections:{from:terServiceData.connections[r[0]]||[],to:terServiceData.connections[r[1]]||[]}};
      for(const field of ['path','stop_details','stops','path_nodes','tracks','track_directions'])Object.defineProperty(line,field,{enumerable:true,get(){return decodeTerLine(line)[field];}});
      terRuntimeLines.push(line);trainServiceData.lines.push(line);
    }
    trainServiceData.tiles.push(...terServiceData.tiles);trainServiceData.statistics.ter_lines=terRuntimeLines.length;trainServiceData.statistics.ter=terServiceData.statistics;
    function serviceKindVisible(kind,mode){return (serviceKind.value==='all'||kind===serviceKind.value)&&(kind==='tgv'||kind==='ic'&&mode!=='lgv'||kind==='ter'&&mode==='all');}
    function normalizeServiceSearch(text){return text.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('fr-FR');}
    function trainLineMatches(line,query){
      if(!query||normalizeServiceSearch(line.label).includes(query))return true;if(line.kind!=='ter')return false;
      if(terSearchCache.query!==query){terSearchCache.query=query;terSearchCache.stations=new Set();for(let i=0;i<terServiceData.stations.length;i++)if(normalizeServiceSearch(terServiceData.stations[i][1]).includes(query))terSearchCache.stations.add(i);}
      if(!terSearchCache.stations.size)return false;return terServiceData.lines[line.ter_index][3].some(ref=>{const t=terServiceData.tracks[Math.abs(ref)-1];return terSearchCache.stations.has(t[1])||terSearchCache.stations.has(t[2]);});
    }

    const metroRenderData=window.MapPageData.metroRenderData,metroGeometry=EdgarvilleMetroGeometry;
    const metroLineSource=new Map(trainServiceData.lines.map(l=>[l.id,l])),metroLines=metroRenderData.line_ids.map(id=>metroLineSource.get(id)),metroLineIndex=new Map(metroRenderData.line_ids.map((id,i)=>[id,i]));
    const metroTrackSource=i=>{const ref=metroRenderData.tracks[i][0];return ref>=0?terServiceData.tracks[ref]:metroRenderData.extra_tracks[-ref-1];};
    const metroNodeIndex=new Map(metroRenderData.stations.map((r,i)=>[r[0],i])),metroStationIds=new Map(metroRenderData.stations.map((r,i)=>[terServiceData.stations[r[0]][0],i]));
    const metroVisibleLineNodes=new Map(),metroPathNodes=new Map(),metroStationNodes=new Map();
    let metroHoveredId=null,metroHoverTimer=null,metroStationLayer=null,metroStationCount=0,metroVisibleBands=0,metroSelectedStation=null,metroStationCard=null,metroSceneGroup=null,metroLastFrame=null,metroLastLabelKey='',metroFrameId=0,metroWorker=null,metroWorkerBusy=false,metroRunningFrame=null,metroQueuedFrame=null,metroDeferredResult=null,metroMaskKey='',metroVisibility=null,metroFailedWorker=false;
    const metroLocalRenderer=EdgarvilleFrameRenderer(metroGeometry),metroPerf={prepared:0,computed:0,reused:0,main_prepare_ms:0,main_commit_ms:0,worker:false};
    const metroNow=()=>typeof performance!=='undefined'?performance.now():Date.now();
    function metroMode(){const zoom=scale/fitScale;return zoom>=12?'all':zoom>=railwayRules.intercityMinimumZoom?'main':'lgv';}
    function metroContext(mode){const forced=selectedTrainLine&&!serviceKindVisible(selectedTrainLine.kind,mode)?selectedTrainLine.id:'';return scale.toPrecision(11)+'|'+mode+'|'+serviceKind.value+'|'+forced;}
    function metroContains(bounds,pad=32){const box=canonicalViewBounds(pad);return bounds[0]<=box[0]&&bounds[1]<=box[1]&&bounds[2]>=box[2]&&bounds[3]>=box[3];}
    function metroIntersects(a,b){return a[0]<=b[2]&&a[2]>=b[0]&&a[1]<=b[3]&&a[3]>=b[1];}
    function metroPrepareFrame(mode,key){
      const started=metroNow(),maskKey=key.slice(key.indexOf('|')+1);if(maskKey!==metroMaskKey){metroMaskKey=maskKey;metroVisibility=Uint8Array.from(metroLines,l=>serviceKindVisible(l.kind,mode)||selectedTrainLine?.id===l.id?1:0);}
      const margin=220,bounds=canonicalViewBounds(margin),trackSet=new Set(),lineSet=new Set(),nodeSet=new Set();
      for(const tile of metroRenderData.tiles){if(!metroIntersects(tile.bounds,bounds))continue;for(const index of tile.tracks){const t=metroTrackSource(index);if(!metroIntersects(t[5],bounds)||!metroRenderData.tracks[index][1].some(i=>metroVisibility[i]))continue;trackSet.add(index);for(const i of metroRenderData.tracks[index][1])if(metroVisibility[i])lineSet.add(i);nodeSet.add(t[1]);nodeSet.add(t[2]);}for(const index of tile.stations){const r=metroRenderData.stations[index],s=terServiceData.stations[r[0]];if(s[2]>=bounds[0]&&s[2]<=bounds[2]&&s[3]>=bounds[1]&&s[3]<=bounds[3]&&r[5].some(i=>metroVisibility[i]))nodeSet.add(r[0]);}}
      const tracks=[...trackSet].map(index=>{const t=metroTrackSource(index);return {index,a:t[1],b:t[2],path:t[4],tangents:metroRenderData.tangents[index],lines:metroRenderData.tracks[index][1].filter(i=>metroVisibility[i])};}),nodes=[...nodeSet].map(index=>{const r=metroRenderData.stations[metroNodeIndex.get(index)],s=terServiceData.stations[index];return {index,position:[s[2],s[3]],normal:[r[2],r[3]],sign:r[8],lines:r[5],stops:r[1],technical:Boolean(r[6]),junction:Boolean(r[6])||/^gare-(jonction|croisement|aiguilles)-/.test(s[0]),draw:s[2]>=bounds[0]&&s[2]<=bounds[2]&&s[3]>=bounds[1]&&s[3]<=bounds[3]};});
      const lines=[...lineSet].sort((a,b)=>a-b).map(index=>{const refs=[];let gap=false;for(const ref of metroRenderData.routes[index]){if(trackSet.has(Math.abs(ref)-1)){if(gap&&refs.length)refs.push(0);refs.push(ref);gap=false;}else gap=true;}return {index,refs,width:metroLines[index].kind==='tgv'?3.25:metroLines[index].kind==='ic'?2.8:2.35};});
      metroPerf.prepared++;metroPerf.main_prepare_ms=metroNow()-started;return {id:++metroFrameId,key,scale,bounds,zoom:scale/fitScale,stationsMinimumZoom:railwayRules.stationsMinimumZoom,visible:metroVisibility,filtered:mode!=='all'||serviceKind.value!=='all',tracks,nodes,lines};
    }
    function metroRegister(id,node){if(!metroVisibleLineNodes.has(id))metroVisibleLineNodes.set(id,new Set());metroVisibleLineNodes.get(id).add(node);if(id===metroHoveredId)node.classList.add('is-hovered');}
    function metroForgetPath(id,p){const set=metroVisibleLineNodes.get(id);set?.delete(p);if(set&&!set.size)metroVisibleLineNodes.delete(id);}
    function setMetroHovered(id){clearTimeout(metroHoverTimer);metroHoverTimer=null;if(id&&!serviceLineById.has(id))id=null;if(metroHoveredId!==id){for(const node of metroVisibleLineNodes.get(metroHoveredId)||[])node.classList.remove('is-hovered');metroHoveredId=id;for(const node of metroVisibleLineNodes.get(id)||[]){node.classList.add('is-hovered');node.parentElement?.append(node);}}commercialTracks.classList.toggle('has-metro-hover',Boolean(id));commercialHighlight.classList.toggle('is-muted-by-hover',Boolean(id&&selectedTrainLine&&id!==selectedTrainLine.id));setMapAttribute(commercialTracks,'opacity',id?1:(selectedTrainLine ? .16 : 1));}
    function leaveMetroHover(){clearTimeout(metroHoverTimer);metroHoverTimer=setTimeout(()=>setMetroHovered(null),75);}
    function metroSyncNativeLayers(visible){document.body.setAttribute('data-metro-mode',String(visible));if(!visible)document.body.setAttribute('data-metro-stations','false');for(const layer of [railwayLgvLayer,railwayIntercityLayer,railwayStationLayer,railwayTerLayer,railwayTerStationLayer,railwayTunnelLayer])setMapAttribute(layer,'data-metro-suppressed',String(visible));}
    function metroApplySelection(){setMapAttribute(commercialTracks,'opacity',metroHoveredId?1:(selectedTrainLine ? .16 : 1));const key=(metroLastFrame?.id||0)+'|'+(selectedTrainLine?.id||'');if(key===metroLastLabelKey)return;metroLastLabelKey=key;drawSelectedTrainLine(selectedTrainLine);drawServiceBadges(selectedTrainLine?[selectedTrainLine]:(metroLastFrame?.lines||[]).map(r=>metroLines[r.index]));if(metroStationLayer)commercialLayer.append(commercialLabels);}
    function metroApplyFrame(frame){
      if(!railwaysEnabled||!trainLinesEnabled||frame.key!==metroContext(metroMode())||!metroContains(frame.bounds,0))return false;if(mapInteractionActive||!communeDialog.hidden){metroDeferredResult=frame;return false;}const started=metroNow();metroLastFrame=frame;
      if(!metroSceneGroup){metroSceneGroup=el('g',{'data-service-tile':'viewport-scene'},commercialTracks);serviceTileNodes.set('viewport-scene',{node:metroSceneGroup});}if(!metroStationLayer)metroStationLayer=el('g',{id:'metro-stations-layer'},commercialLayer);
      const wanted=new Set(frame.lines.map(r=>r.index));for(const[index,p]of metroPathNodes)if(!wanted.has(index)){metroForgetPath(metroLines[index].id,p);p.remove();metroPathNodes.delete(index);}
      for(const row of frame.lines){const line=metroLines[row.index];let p=metroPathNodes.get(row.index);if(!p){p=trainLinePath('',line.color,metroSceneGroup,row.width,{class:'metro-service-path','data-line-id':line.id,'pointer-events':'stroke'});el('title',{},p).textContent=line.label;p.addEventListener('pointerenter',()=>setMetroHovered(line.id));p.addEventListener('pointerleave',leaveMetroHover);p.addEventListener('click',event=>{event.stopPropagation();selectTrainLine(line.id,false);});metroPathNodes.set(row.index,p);metroRegister(line.id,p);}setMapAttribute(p,'d',row.path);setMapAttribute(p,'stroke-width',row.width);setMapAttribute(p,'style','--metro-width:'+row.width+'px;--metro-hover-width:'+Math.max(3.2,row.width+1.4)+'px');}
      const stationSet=new Set(frame.stations.map(r=>r.index));for(const[index,p]of metroStationNodes)if(!stationSet.has(index)){p.remove();metroStationNodes.delete(index);}
      for(const row of frame.stations){const r=metroRenderData.stations[metroNodeIndex.get(row.index)],s=terServiceData.stations[row.index];let p=metroStationNodes.get(row.index);if(!p){p=el('path',{class:'metro-station-symbol '+(row.interchange?'interchange':'single'),fill:'#fff',stroke:'#18251e','stroke-width':1.35,'vector-effect':'non-scaling-stroke','data-station-id':s[0],tabindex:0,role:'button','aria-label':'Gare '+s[1]+' · '+r[5].length+' lignes','pointer-events':'all'},metroStationLayer);el('title',{},p).textContent=s[1]+' · '+r[5].length+' lignes';p.addEventListener('pointerdown',event=>event.stopPropagation());p.addEventListener('click',event=>{event.stopPropagation();openMetroStation(s[0]);});p.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();event.stopPropagation();openMetroStation(s[0]);}});metroStationNodes.set(row.index,p);}setMapAttribute(p,'d',row.path);}
      metroStationCount=frame.stations.length;metroVisibleBands=frame.lines.length;document.body.setAttribute('data-metro-stations',String(metroStationCount>0));metroPerf.computed++;metroPerf.main_commit_ms=metroNow()-started;metroApplySelection();return true;
    }
    function metroWorkerFailed(){const frame=metroQueuedFrame||metroRunningFrame;metroWorker?.terminate();metroWorker=null;metroWorkerBusy=false;metroRunningFrame=null;metroQueuedFrame=null;metroFailedWorker=true;if(frame)metroSendFrame(frame);}
    function metroEnsureWorker(){if(metroWorker)return true;if(metroFailedWorker||typeof window.Worker!=='function'||window.EdgarvilleSynchronousRendering===true)return false;const geometry=document.getElementById('metro-geometry'),engine=document.getElementById('metro-frame-engine');if(!geometry||!engine)return false;try{const source=engineSource('metro-geometry')+'\n'+engineSource('metro-frame-engine')+'\nconst render=EdgarvilleFrameRenderer(EdgarvilleMetroGeometry);onmessage=e=>{try{postMessage({result:render(e.data)});}catch(error){postMessage({error:String(error),id:e.data.id});}};',url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));metroWorker=new window.Worker(url);URL.revokeObjectURL(url);metroWorker.onmessage=event=>{if(!event.data.result){metroWorkerFailed();return;}metroWorkerBusy=false;metroRunningFrame=null;metroApplyFrame(event.data.result);const queued=metroQueuedFrame;metroQueuedFrame=null;if(queued&&(!metroLastFrame||queued.key!==metroLastFrame.key||!metroContains(metroLastFrame.bounds)))metroSendFrame(queued);};metroWorker.onerror=metroWorkerFailed;metroPerf.worker=true;return true;}catch(error){metroFailedWorker=true;return false;}}
    function metroSendFrame(frame){if(metroEnsureWorker()){if(metroWorkerBusy){metroQueuedFrame=frame;return;}metroWorkerBusy=true;metroRunningFrame=frame;try{metroWorker.postMessage(frame);}catch(error){metroWorkerFailed();}}else{metroPerf.worker=false;metroApplyFrame(metroLocalRenderer(frame));}}
    function metroRequestFrame(mode){const key=metroContext(mode);if(metroDeferredResult){const frame=metroDeferredResult;metroDeferredResult=null;metroApplyFrame(frame);}if(metroLastFrame&&metroLastFrame.key===key&&metroContains(metroLastFrame.bounds)){metroPerf.reused++;metroStationCount=metroLastFrame.stations.length;metroVisibleBands=metroLastFrame.lines.length;metroApplySelection();return;}metroSendFrame(metroPrepareFrame(mode,key));}
    function metroRoute(index){const row=metroLastFrame?.lines.find(r=>r.index===index);return {path:row?.path||'',points:(row?.path?.match(/-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?/g)||[]).map(p=>p.split(',').map(Number)),maximumJoinError:metroLastFrame?.stats.maximumJoinError||0};}

    function metroStationInfo(id){const index=metroStationIds.get(id);if(index===undefined)return null;const r=metroRenderData.stations[index],s=terServiceData.stations[r[0]],stops=new Set(r[1]);return {id,name:s[1],position:[s[2],s[3]],technical:Boolean(r[6]),parent:r[7],lines:r[5].map(i=>({id:metroLines[i].id,code:metroLines[i].code,label:metroLines[i].label,kind:metroLines[i].kind,color:metroLines[i].color,from:metroLines[i].from_name,to:metroLines[i].to_name,stops:stops.has(i)}))};}
    function closeMetroStation(){metroSelectedStation=null;if(metroStationCard)metroStationCard.hidden=true;}
    function openMetroStation(id){if(activeCountry!=='edgarville')return false;const info=metroStationInfo(id);if(!info)return false;setMapPresentation('railway');metroSelectedStation=id;if(!metroStationCard){metroStationCard=document.createElement('section');metroStationCard.setAttribute('id','rail-station-card');metroStationCard.setAttribute('class','rail-station-card');metroStationCard.setAttribute('aria-label','Lignes de la gare');document.getElementById('viewport').append(metroStationCard);metroStationCard.addEventListener('click',event=>event.stopPropagation());metroStationCard.addEventListener('keydown',event=>{if(event.key==='Escape'){event.stopPropagation();closeMetroStation();}});}metroStationCard.replaceChildren();metroStationCard.hidden=false;
      const header=document.createElement('div');header.setAttribute('class','rail-station-header');const title=document.createElement('strong');title.textContent=info.name;const close=document.createElement('button');close.type='button';close.textContent='×';close.setAttribute('aria-label','Fermer la gare');close.addEventListener('click',closeMetroStation);header.append(title,close);metroStationCard.append(header);
      const meta=document.createElement('p'),stopping=info.lines.filter(l=>l.stops).length;meta.setAttribute('class','rail-station-meta');meta.textContent=info.lines.length+' lignes · '+stopping+' avec arrêt · '+(info.lines.length-stopping)+' en passage';metroStationCard.append(meta);const list=document.createElement('div');list.setAttribute('class','rail-station-lines');
      for(const line of info.lines){const button=document.createElement('button');button.type='button';button.setAttribute('class','rail-station-line');button.setAttribute('data-route-id',line.id);const badge=document.createElement('span');badge.setAttribute('class','rail-station-code');badge.style.backgroundColor=line.color;badge.textContent=line.code;const label=document.createElement('span');label.setAttribute('class','rail-station-destination');label.textContent=line.from+' — '+line.to;const stop=document.createElement('small');stop.textContent=line.stops?'Arrêt':'Passage sans arrêt';label.append(stop);button.append(badge,label);button.addEventListener('pointerenter',()=>setMetroHovered(line.id));button.addEventListener('pointerleave',leaveMetroHover);button.addEventListener('focus',()=>setMetroHovered(line.id));button.addEventListener('blur',leaveMetroHover);button.addEventListener('click',()=>selectTrainLine(line.id,false));list.append(button);}metroStationCard.append(list);return true;
    }
    window.EdgarvilleRailMetro=Object.freeze({data:metroRenderData,geometry:metroGeometry,hover:setMetroHovered,redraw:()=>reconcileTrainServices(),station:metroStationInfo,openStation:openMetroStation,closeStation:closeMetroStation,get selectedStation(){return metroSelectedStation;},get stats(){return {...(metroLastFrame?.stats||{}),...metroPerf,visibleStations:metroStationCount,visibleBands:metroVisibleBands,hoveredLine:metroHoveredId,pending:metroWorkerBusy,rendered_path_bytes:metroLastFrame?.lines.reduce((sum,r)=>sum+r.path.length,0)||0};}});

    let trainLinesEnabled=true,selectedTrainLine=null,trainServiceTimer=null;
    const serviceLineById=new Map(trainServiceData.lines.map(line=>[line.id,line])),serviceTileNodes=new Map(),serviceLabelNodes=[];
    const commercialLayer=el('g',{id:'commercial-lines-layer','pointer-events':'none'},railwayLayer),commercialTracks=el('g',{},commercialLayer),commercialHighlight=el('g',{},commercialLayer),commercialLabels=el('g',{},commercialLayer);
    const serviceToggle=document.getElementById('toggle-train-lines'),serviceList=document.getElementById('train-line-list'),serviceSearch=document.getElementById('train-line-search'),serviceKind=document.getElementById('train-line-kind'),serviceDetails=document.getElementById('train-line-detail'),serviceStats={reconciliations:0};
    function serviceVisible(box,pad=90){return horizontalVisible(box[0],box[2],(-pad-tx)/scale,(width+pad-tx)/scale)&&box[1]*scale+ty<=height+pad&&box[3]*scale+ty>=-pad;}
    function trainLinePath(path,color,parent,width=2.8,extra={}){return el('path',{d:path,fill:'none',stroke:color,'stroke-width':width,'stroke-linecap':'round','stroke-linejoin':'round','vector-effect':'non-scaling-stroke',...extra},parent);}
    function drawServiceTile(tile,parent,mode){return el('g',{'data-service-tile':tile.id},parent);}
    function clearServiceLabels(){for(const node of serviceLabelNodes)node.remove();serviceLabelNodes.length=0;}
    function drawServiceBadges(lines){clearServiceLabels();const occupied=[];for(const line of lines){if(serviceLabelNodes.length>=96)break;let placed=0;for(const anchor of line.anchors){const x=screenX(anchor[0]),y=anchor[1]*scale+ty,w=line.code.length*6.4+14;if(x<20||y<20||x>width-20||y>height-20)continue;const box=[x-w/2-5,y-13,x+w/2+5,y+13];if(occupied.some(b=>!(box[2]<b[0]||box[0]>b[2]||box[3]<b[1]||box[1]>b[3])))continue;occupied.push(box);const group=el('g',{transform:'translate('+anchor[0]+' '+anchor[1]+') scale('+(1/scale)+')','pointer-events':'all',class:'train-line-badge',role:'button',tabindex:0,'aria-label':line.label},commercialLabels);el('rect',{x:-w/2,y:-9,width:w,height:18,rx:4,fill:line.color,stroke:'#fff','stroke-width':1.2},group);const text=el('text',{x:0,y:3.5,'text-anchor':'middle',fill:line.text_color,'font-family':'Inter,system-ui,sans-serif','font-size':10,'font-weight':700,'pointer-events':'none'},group);text.textContent=line.code;el('title',{},group).textContent=line.label;group.addEventListener('pointerenter',()=>setMetroHovered(line.id));group.addEventListener('pointerleave',leaveMetroHover);group.addEventListener('click',event=>{event.stopPropagation();selectTrainLine(line.id,false);});group.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();selectTrainLine(line.id,false);}});serviceLabelNodes.push(group);if(++placed>=2)break;}}}
    function drawSelectedTrainLine(line){
      commercialHighlight.replaceChildren();if(!line)return;const row=metroLastFrame?.lines.find(r=>metroLines[r.index].id===line.id);if(row)trainLinePath(row.path,line.color,commercialHighlight,Math.min(3.8,row.width+1),{class:'metro-selected-route','data-line-id':line.id});
      for(const[id,p]of [[line.from,line.start_position],[line.to,line.end_position]]){const group=el('g',{transform:'translate('+p[0]+' '+p[1]+') scale('+(1/scale)+')'},commercialHighlight);const text=el('text',{x:9,y:-11,fill:line.color,stroke:'#fff','stroke-width':3.5,'paint-order':'stroke','font-family':'Inter,system-ui,sans-serif','font-size':11,'font-weight':650},group);text.textContent='Terminus · '+(id===line.from?line.from_name:line.to_name);}
    }
    function reconcileTrainServices(){
      trainServiceTimer=null;if(mapInteractionActive||!communeDialog.hidden)return;serviceStats.reconciliations++;const visible=railwaysEnabled&&trainLinesEnabled;setMapAttribute(commercialLayer,'display',visible?'inline':'none');metroSyncNativeLayers(visible);
      if(!visible){metroStationCount=0;metroVisibleBands=0;metroQueuedFrame=null;setMetroHovered(null);closeMetroStation();return;}metroRequestFrame(metroMode());
    }
    function scheduleTrainServices(){clearTimeout(trainServiceTimer);if(!mapInteractionActive)trainServiceTimer=setTimeout(reconcileTrainServices,48);}
    function updateServiceToggle(){serviceToggle.setAttribute('aria-pressed',String(trainLinesEnabled));serviceToggle.textContent=trainLinesEnabled?'Masquer les lignes':'Afficher les lignes';document.getElementById('train-service-catalogue').hidden=!trainLinesEnabled;}
    function setTrainLinesEnabled(value){trainLinesEnabled=Boolean(value);updateServiceToggle();if(!trainLinesEnabled){setMapAttribute(commercialLayer,'display','none');clearServiceLabels();commercialHighlight.replaceChildren();scheduleMapPreview();}scheduleTrainServices();return trainLinesEnabled;}
    function fillTrainLineDetail(line){
      serviceDetails.replaceChildren();if(!line){serviceDetails.hidden=true;return;}serviceDetails.hidden=false;
      const title=document.createElement('strong');title.textContent=line.label;title.style.color=line.color;serviceDetails.append(title);
      const meta=document.createElement('div');meta.className='train-line-meta';meta.textContent=(line.stop_count??line.stops.length)+' arrêts · '+Math.round(line.length_km).toLocaleString('fr-FR')+' km'+(line.kind==='ter'?' · omnibus':'');serviceDetails.append(meta);
      if(line.kind==='ter'){const links=document.createElement('p');links.className='train-line-connections';links.textContent='Correspondance Intercités : '+[[line.from_name,line.intercity_connections.from],[line.to_name,line.intercity_connections.to]].filter(([name,codes])=>codes.length).map(([name,codes])=>name+' ('+codes.join(', ')+')').join(' · ');serviceDetails.append(links);}
      const stopList=document.createElement('ol');for(const stop of line.stop_details){const li=document.createElement('li');li.textContent=stop.name;stopList.append(li);}serviceDetails.append(stopList);
      const clear=document.createElement('button');clear.type='button';clear.textContent='Voir toutes les lignes';clear.addEventListener('click',()=>selectTrainLine(null,false));serviceDetails.append(clear);
    }
    function focusTrainLine(line){const b=line.bounds,w=Math.max(2,b[2]-b[0]),h=Math.max(2,b[3]-b[1]);scale=Math.max(fitScale,Math.min((width-145)/w,(height-145)/h)*.82);tx=width*.56-(b[0]+b[2])/2*scale;ty=height*.48-(b[1]+b[3])/2*scale;update();viewport.focus({preventScroll:true});}
    function selectTrainLine(id,focus=true){selectedTrainLine=id?serviceLineById.get(id)||null:null;if(id&&!selectedTrainLine)return false;if(selectedTrainLine){setMapPresentation('railway');setTrainLinesEnabled(true);document.getElementById('train-service-catalogue').open=true;}fillTrainLineDetail(selectedTrainLine);if(selectedTrainLine&&focus)focusTrainLine(selectedTrainLine);else scheduleTrainServices();return true;}
    let trainCatalogueLimit=80,trainCatalogueKey='';
    function renderTrainLineList(){
      const query=normalizeServiceSearch(serviceSearch.value.trim()),kind=serviceKind.value,key=kind+'|'+query;if(key!==trainCatalogueKey){trainCatalogueKey=key;trainCatalogueLimit=80;}
      const fragment=document.createDocumentFragment();let count=0;
      for(const line of trainServiceData.lines){if(kind!=='all'&&line.kind!==kind||!trainLineMatches(line,query))continue;count++;if(count>trainCatalogueLimit)continue;
        const button=document.createElement('button');button.type='button';button.className='train-line-row';button.setAttribute('data-route-id',line.id);
        const badge=document.createElement('span');badge.className='train-line-code';badge.style.backgroundColor=line.color;badge.style.color=line.text_color;badge.textContent=line.code;
        const label=document.createElement('span');label.textContent=line.from_name+' — '+line.to_name;button.append(badge,label);button.setAttribute('style','--route-color:'+line.color);button.addEventListener('pointerenter',()=>setMetroHovered(line.id));button.addEventListener('pointerleave',leaveMetroHover);button.addEventListener('focus',()=>setMetroHovered(line.id));button.addEventListener('blur',leaveMetroHover);button.addEventListener('click',()=>selectTrainLine(line.id,true));fragment.append(button);
      }
      if(count>trainCatalogueLimit){const more=document.createElement('button');more.type='button';more.className='train-line-more';more.textContent='Afficher '+Math.min(80,count-trainCatalogueLimit)+' lignes de plus';more.addEventListener('click',()=>{trainCatalogueLimit+=80;renderTrainLineList();});fragment.append(more);}
      serviceList.replaceChildren(fragment);document.getElementById('train-line-count').textContent=count.toLocaleString('fr-FR')+' lignes';
    }
    serviceToggle.addEventListener('click',()=>setTrainLinesEnabled(!trainLinesEnabled));serviceSearch.addEventListener('input',renderTrainLineList);serviceKind.addEventListener('change',()=>{if(selectedTrainLine&&serviceKind.value!=='all'&&selectedTrainLine.kind!==serviceKind.value)selectTrainLine(null,false);renderTrainLineList();scheduleTrainServices();});updateServiceToggle();renderTrainLineList();
    const priorServiceView=onMapViewUpdate,priorServiceNavigation=onMapNavigationStart,priorServiceDialog=onCommuneDialogChange;
    onMapViewUpdate=()=>{priorServiceView();scheduleTrainServices();};onMapNavigationStart=()=>{if(metroHoveredId||metroHoverTimer)setMetroHovered(null);priorServiceNavigation();clearTimeout(trainServiceTimer);trainServiceTimer=null;};onCommuneDialogChange=()=>{priorServiceDialog();scheduleTrainServices();};
    const priorSetServiceRailways=setRailwaysEnabled;setRailwaysEnabled=value=>{const result=priorSetServiceRailways(value);if(!value)setMapAttribute(commercialLayer,'display','none');scheduleTrainServices();return result;};
    const priorServiceSvgExport=appendRailwayExport;appendRailwayExport=clone=>{priorServiceSvgExport(clone);if(!railwaysEnabled||!trainLinesEnabled)return;const layer=clone.querySelector('#railways-layer');if(!layer)return;for(const child of layer.children)child.setAttribute('data-metro-suppressed','true');layer.append(commercialLayer.cloneNode(true));};
    const priorServiceGeoExport=railwayExportFeatures;railwayExportFeatures=()=>{const features=priorServiceGeoExport();if(!railwaysEnabled||!trainLinesEnabled)return features;const lines=selectedTrainLine?[selectedTrainLine]:trainServiceData.lines;return [...features,...lines.map(line=>({type:'Feature',id:line.id,properties:{layer:'commercial-lines',kind:line.kind,number:line.number,code:line.code,name:line.label,color:line.color,from:line.from,to:line.to,stops:line.stops,terminus_type:line.terminus_type||'commercial',all_stations_stop:line.all_stations_stop===true},geometry:{type:'MultiLineString',coordinates:railwayPathLines(line.path)}}))];};
    window.EdgarvilleCommercialLines=Object.freeze({data:trainServiceData,setEnabled:setTrainLinesEnabled,select:selectTrainLine,get enabled(){return trainLinesEnabled;},get selected(){return selectedTrainLine?.id||null;},get stats(){return {...serviceStats,visibleTiles:serviceTileNodes.size,lines:trainServiceData.lines.length};}});

    window.EdgarvilleRailways=Object.freeze({rules:railwayRules,focusTunnel:focusRailTunnel,setEnabled:value=>setMapPresentation(value?'railway':'political')==='railway',get enabled(){return railwaysEnabled;},get data(){return railwayData;},get stats(){return {...railwayStats,visibleTiles:railwayNodes.size,retainedTiles:railwayRetained.size,svgPaths:railwayLayer.querySelectorAll('path').length,totalTiles:railwayData.tiles.length,requests:0,routingCalculations:0,paused:mapInteractionActive};}});

    const terData=window.MapPageData.terData,terRules=Object.freeze({minimumZoom:12,haltsMinimumZoom:12,maximumRetainedTiles:16,settleDelay:24});
    const terNodes=new Map(),terRetained=new Map(),terStats={reconciliations:0,pathUpdates:0,haltUpdates:0,maximumVisibleTiles:0};
    let terTimer=null,terModes='';
    function detachTerTile(id){
      const record=terNodes.get(id);if(!record)return;[...record.paths,record.halts].filter(Boolean).forEach(n=>n.remove());terNodes.delete(id);terRetained.delete(id);terRetained.set(id,record);while(terRetained.size>terRules.maximumRetainedTiles)terRetained.delete(terRetained.keys().next().value);
    }
    function reconcileTerRailways(){
      /* Metro : les voies TER sont rendues par le moteur de la vue. */
      if(railwaysEnabled&&window.EdgarvilleRailMetro&&window.EdgarvilleCommercialLines?.enabled){terTimer=null;document.getElementById('railway-legend-ter').hidden=scale/fitScale<12;return;}

      terTimer=null;if(mapInteractionActive||!communeDialog.hidden)return;terStats.reconciliations++;
      const zoom=scale/fitScale,visible=railwaysEnabled&&zoom>=terRules.minimumZoom,halts=visible&&zoom>=terRules.haltsMinimumZoom,modes=[visible,halts].join(':');let dirty=terModes!==modes;terModes=modes;
      const wanted=new Map(visible?terData.tiles.filter(t=>railwayVisible(t.bounds,100)).map(t=>[t.id,t]):[]);
      for(const id of [...terNodes.keys()])if(!wanted.has(id)){detachTerTile(id);dirty=true;}
      setMapAttribute(railwayTerLayer,'display',visible?'inline':'none');setMapAttribute(railwayTerStationLayer,'display',halts?'inline':'none');document.getElementById('railway-legend-ter').hidden=!visible;
      for(const [id,tile] of wanted){
        let record=terNodes.get(id);
        if(!record){record=terRetained.get(id)||{paths:[],halts:null};terRetained.delete(id);terNodes.set(id,record);for(const node of record.paths)railwayTerLayer.append(node);if(record.halts)railwayTerStationLayer.append(record.halts);dirty=true;}
        if(!record.paths.length&&tile.path){record.paths=railwayPaths(tile.path,'ter',railwayTerLayer);terStats.pathUpdates++;}
        if(halts&&tile.halts.length){
          if(!record.halts)record.halts=el('path',{class:'ter-halt',fill:'#fff',stroke:'#202020','stroke-width':.6,'vector-effect':'non-scaling-stroke','pointer-events':'none'},railwayTerStationLayer);
          const path=railwayStationPath(tile.halts,1.35/scale);if(record.halts.getAttribute('d')!==path){setMapAttribute(record.halts,'d',path);terStats.haltUpdates++;dirty=true;}
        }
      }
      terStats.maximumVisibleTiles=Math.max(terStats.maximumVisibleTiles,terNodes.size);if(dirty)scheduleMapPreview();
    }
    function scheduleTerRailways(){clearTimeout(terTimer);terTimer=null;if(!mapInteractionActive)terTimer=setTimeout(reconcileTerRailways,terRules.settleDelay);}
    function syncTerRailways(){if(!railwaysEnabled){for(const id of [...terNodes.keys()])detachTerTile(id);setMapAttribute(railwayTerLayer,'display','none');setMapAttribute(railwayTerStationLayer,'display','none');document.getElementById('railway-legend-ter').hidden=true;}scheduleTerRailways();}
    const previousTerView=onMapViewUpdate,previousTerNavigation=onMapNavigationStart,previousTerDialog=onCommuneDialogChange;
    onMapViewUpdate=()=>{previousTerView();scheduleTerRailways();};
    onMapNavigationStart=()=>{previousTerNavigation();clearTimeout(terTimer);terTimer=null;};
    onCommuneDialogChange=()=>{previousTerDialog();scheduleTerRailways();};
    function appendTerRailwayExport(layer){const path=terData.tiles.map(t=>t.path).join('');if(path)railwayPaths(path,'ter',layer);el('path',{d:railwayStationPath(terData.tiles.flatMap(t=>t.halts),1.35,false),class:'ter-halt',fill:'#fff',stroke:'#202020','stroke-width':.6,'vector-effect':'non-scaling-stroke'},layer);}
    function terRailwayExportFeatures(){return [{type:'Feature',id:'reseau-ter',properties:{layer:'railways',kind:'ter',name:'TER omnibus',track_count:1},geometry:{type:'MultiLineString',coordinates:terData.tiles.flatMap(t=>railwayPathLines(t.path))}}];}
    window.EdgarvilleTer=Object.freeze({rules:terRules,data:terData,coverage:terData.statistics,get stats(){return {...terStats,visibleTiles:terNodes.size,retainedTiles:terRetained.size,svgPaths:railwayTerLayer.querySelectorAll('path').length+railwayTerStationLayer.querySelectorAll('path').length,totalTiles:terData.tiles.length,routingCalculations:0,requests:0};}});

    let politicalColorMode=mapMode.value;
    function setMapPresentation(mode){
      if(!['political','geography','railway','weather','index'].includes(mode))return mapPresentation;
      if(activeCountry==='exandria'&&mode==='railway')return mapPresentation;
      const indexing=mode==='index';
      document.getElementById('presentation-index').setAttribute('aria-pressed',String(indexing));
      loreIndex.setEnabled(indexing);
      if(indexing&&mapInteractionActive)finishMapNavigation();
      if(['geography','weather','index'].includes(mode)&&mapPresentation!==mode)setCountryMode();
      if(activeCountry==='exandria'){
        if(mapInteractionActive)finishMapNavigation();
        mapPresentation=mode;weatherView?.setEnabled(mode==='weather');
        document.body.setAttribute('data-map-presentation',mode);
        document.getElementById('presentation-political').setAttribute('aria-pressed',String(mode==='political'));
        document.getElementById('presentation-geography').setAttribute('aria-pressed',String(mode==='geography'));
      document.getElementById('presentation-weather').setAttribute('aria-pressed',String(mode==='weather'));
        document.getElementById('presentation-railway').setAttribute('aria-pressed','false');
        exandriaPendingTap=null;renderExandriaGeography();renderExandriaCommuneMesh();renderExandriaCities();renderExandriaProfileResults();commitMapView();return mapPresentation;
      }
      if(mode===mapPresentation)return mapPresentation;
      const neutral=mode!=='political',railway=mode==='railway';
      if(mapPresentation==='political'&&neutral)politicalColorMode=mapMode.value;
      mapPresentation=mode;weatherView?.setEnabled(mode==='weather');
      document.getElementById("rail-coverage").hidden=!railway;
      document.body.setAttribute('data-map-presentation',mode);
      document.getElementById('presentation-political').setAttribute('aria-pressed',String(mode==='political'));
      document.getElementById('presentation-geography').setAttribute('aria-pressed',String(mode==='geography'));
      document.getElementById('presentation-weather').setAttribute('aria-pressed',String(mode==='weather'));
      document.getElementById('presentation-railway').setAttribute('aria-pressed',String(railway));
      hideElectionTooltip();tooltipFeature=null;
      setMapAttribute(provincialSeatOverlay,'display',neutral?'none':'inline');
      mapMode.value=neutral?'neutral':politicalColorMode;
      mapMode.disabled=neutral;
      mapMode.dispatchEvent(new Event('change'));
      setRailwaysEnabled(railway);
      if(!railway)closeMetroStation();
      return mapPresentation;
    }

    function municipalBaseConfig(){
      const draft=readScenario();
      return {...electionConfig,parties:defaultElectionRoster.parties.map(p=>({...p,default_share:draft.shares[p.id]??p.default_share})),
        geographic_model:{...electionConfig.geographic_model,affinities:{...defaultElectionRoster.local,...draft.affinities}},
        province_model:{...electionConfig.province_model,affinities:{...defaultElectionRoster.provinces,...draft.provinceAffinities}}};
    }
    function cancelMunicipalVote(message='Calcul annulé.'){
      municipalVoteToken++;clearTimeout(municipalVoteTimer);municipalVoteTimer=null;municipalVoteBusy=false;
      if(municipalVoteResolve){municipalVoteResolve(null);municipalVoteResolve=null;}
      municipalVoteUI?.busy(false);if(message)municipalVoteUI?.progress(message);
    }
    function presentMunicipalVote(result){
      municipalVoteResult=result;municipalVoteGeneration++;
      municipalVoteRows=new Map(result.contests.map(r=>[r.id,r]));municipalVoteTerritories=new Map([...result.provinces,...result.cantons,...result.districts].map(r=>[r.id,r]));
      municipalVoteCantons=new Map(result.municipal_results.map(c=>[c.canton_id,c]));
      const tally=document.getElementById('municipal-national-votes');tally.replaceChildren();appendVotes(tally,{...result.national,total_votes:result.total_votes,parties:result.parties});
      municipalVoteUI?.render(result);
      if(isMunicipalMode()){
        tooltipFeature=null;tooltipResult=null;refreshElectionColors();refreshMunicipalProfile();refreshMunicipalityTooltip();
        if(selectedProvinceId&&!activeMunicipality&&!activeCityProfile){const f=cantonLookup.get(selectedProvinceId)||districtLookup.get(selectedProvinceId)||provinceLookup.get(selectedProvinceId);if(f)onCardSelection(f);}
        for(const record of globalCommuneNodes.values()){record.partyNodes.forEach(n=>n.remove());record.partyNodes=[];record.partyResult=null;}
        scheduleGlobalCommunes();scheduleMapPreview();
      }
      return result;
    }
    function runMunicipalVote(overrides={}){
      cancelMunicipalVote('');const token=municipalVoteToken;municipalVoteBusy=true;municipalVoteUI?.busy(true);municipalVoteUI?.error('');municipalVoteUI?.progress('Préparation des communes et des candidatures…');
      municipalVoteReady=new Promise(resolve=>municipalVoteResolve=resolve);let iterator=null;
      function fail(error){if(token!==municipalVoteToken)return;municipalVoteBusy=false;municipalVoteUI?.busy(false);municipalVoteUI?.error(error.message||String(error));document.getElementById('municipal-vote-settings').open=true;const resolve=municipalVoteResolve;municipalVoteResolve=null;resolve?.(null);}
      function step(){
        municipalVoteTimer=null;if(token!==municipalVoteToken)return;
        try{
          if(!iterator){
            if(!municipalVoteContext)municipalVoteContext=municipalVoteEngine.context(DATA,electionConfig,municipalLandscape);
            let input;
            if(overrides.pageParameters)input=pageCopy(overrides.pageParameters);
            else{
              const draft={...municipalVoteUI.read(),...overrides},draw=ElectionParticipation.draw({country:'edgarville',registered:municipalVoteContext.registered,seed:draft.seed});
              const n=draft.totalVotes??draw.total_votes,scores=draft.scores??draft.shares;
              let shares,poll=null;
              if(draft.mode==='direct'){
                const values=municipalVoteEngine.ids.map(id=>Number(scores?.[id])),total=values.reduce((a,b)=>a+b,0);
                if(!(total>0)||values.some(v=>!Number.isFinite(v)||v<0))throw new Error('Les scores municipaux doivent être positifs ou nuls, avec un total positif.');
                shares=Object.fromEntries(municipalVoteEngine.ids.map((id,i)=>[id,100*values[i]/total]));
              }else{poll=EdgarvillePoll.draw({partyIds:municipalVoteEngine.ids,scores,sampleSize:draft.sampleSize,D:draft.D,seed:draw.seed});shares=poll.percentages;}
              const participation=draft.totalVotes===undefined?draw:{...draw,total_votes:n,percent:100*n/municipalVoteContext.registered,method:'manual'};
              input={shares,scores,seed:draw.seed,seed_mode:draw.seed_mode,totalVotes:n,affinities:draft.affinities,provinceAffinities:draft.provinceAffinities,D:draft.D,sampleSize:draft.sampleSize,coalition_weights:draft.coalition_weights,participation,poll};
            }
            iterator=municipalVoteEngine.simulateSteps(municipalVoteContext,electionConfig,input);
          }
          const deadline=Date.now()+10;let next;
          do{
            next=iterator.next();if(next.done){
              municipalVoteBusy=false;municipalVoteUI?.busy(false);const result=presentMunicipalVote(next.value),resolve=municipalVoteResolve;municipalVoteResolve=null;resolve?.(result);return;
            }
            const progress=next.value;
            if(progress.phase==='provinces')municipalVoteUI?.progress('Répartition des scores nationaux entre les provinces…');
            else if(progress.phase==='communes')municipalVoteUI?.progress(`${progress.province} · ${progress.completed+1} / ${progress.total} provinces`);
            else if(progress.phase==='results')municipalVoteUI?.progress(`Agrégation des résultats : ${numberFormatter.format(progress.completed)} / ${numberFormatter.format(progress.total)} communes et villes`);
          }while(Date.now()<deadline);
          municipalVoteTimer=setTimeout(step,0);
        }catch(error){fail(error);}
      }
      municipalVoteTimer=setTimeout(step,0);return municipalVoteReady;
    }
    function setElectionType(type,{navigate=true,persist=true}={}){
      if(activeCountry!=='edgarville'||!municipalLandscape||!['legislative','municipal'].includes(type))return electionType;
      const changed=type!==electionType;
      if(changed&&type==='municipal')municipalPreviousView={level:mapLevel(),color:mapMode.value};
      electionType=type;document.body.setAttribute('data-election-type',type);
      document.getElementById('election-type-legislative')?.setAttribute('aria-pressed',String(type==='legislative'));
      document.getElementById('election-type-municipal')?.setAttribute('aria-pressed',String(type==='municipal'));
      document.getElementById('municipal-panel').hidden=type!=='municipal';
      hideElectionTooltip();tooltipFeature=null;tooltipResult=null;paintedResult=null;
      if(type==='municipal'){
        pauseNight(true);window.EdgarvilleTvResults?.update({});
        panel.setAttribute('aria-labelledby','municipal-heading');document.getElementById('toggle-simulator').textContent='Municipales';
        if(navigate&&changed){setMapPresentation('political');setMapMode('cantons');mapMode.value='winner';}
      }else{
        panel.setAttribute('aria-labelledby',document.getElementById('sidebar-results').hidden?'election-heading':'live-assembly-heading');
        document.getElementById('toggle-simulator').textContent=document.getElementById('sidebar-results').hidden?'Simulation':'Résultats';
        if(navigate&&changed&&municipalPreviousView){setMapMode(municipalPreviousView.level);mapMode.value=mapPresentation==='political'?municipalPreviousView.color:'neutral';}
        updateSidebarTally(electionResult);
      }
      mapMode.dispatchEvent(new Event('change'));refreshMunicipalProfile();
      if(selectedProvinceId&&!activeMunicipality&&!activeCityProfile){const f=cantonLookup.get(selectedProvinceId)||districtLookup.get(selectedProvinceId)||provinceLookup.get(selectedProvinceId);if(f)onCardSelection(f);}
      if(navigate&&changed)setPanelOpen(true);
      if(persist)try{window.localStorage?.setItem('edgarville-election-type-v1',type);}catch(_){}
      scheduleMapPreview();return electionType;
    }
    if(municipalLandscape&&document.getElementById('municipal-panel')){
      const summary=municipalLandscape.summary;
      document.getElementById('municipal-contest-count').textContent=numberFormatter.format(summary.contest_count);
      document.getElementById('municipal-candidature-count').textContent=numberFormatter.format(summary.candidature_count);
      document.getElementById('municipal-landscape-status').textContent=`${numberFormatter.format(summary.commune_count)} communes et ${summary.metropolitan_count} villes métropolitaines · au moins deux candidatures par commune`;
      document.getElementById('election-type-legislative').addEventListener('click',()=>setElectionType('legislative'));
      document.getElementById('election-type-municipal').addEventListener('click',()=>setElectionType('municipal'));
      const input=document.getElementById('municipal-search'),results=document.getElementById('municipal-search-results');
      input.addEventListener('input',()=>{
        results.replaceChildren();results.hidden=input.value.trim().length<2;if(results.hidden)return;
        const matches=municipalLandscape.search(input.value);
        if(!matches.length)html('p',{},results,'Aucune commune trouvée.');
        for(const match of matches){
          const button=html('button',{type:'button','data-municipal-id':match.id},results);html('span',{},button,match.name);html('small',{},button,numberFormatter.format(match.population)+' hab.');
          button.addEventListener('click',async()=>{
            input.value=match.name;results.hidden=true;setMapPresentation('political');setCantonMode();
            const row=municipalLandscape.get(match.id);
            if(row.metropolitan){const city=profileCityLookup.get(row.id);showCityProfile(city);const district=districtLookup.get(row.district_id);if(district)focusRegion(district);}
            else{const canton=cantonLookup.get(row.canton_id),feature=await loadMunicipalitySelection(canton,items=>items.find(f=>f.id===row.id));if(feature)focusRegion(feature);}
            if((window.innerWidth||1280)<801)setPanelOpen(false);
          });
        }
      });
      document.getElementById('export-municipal-landscape').addEventListener('click',()=>download('candidatures_municipales_edgarville.json',JSON.stringify(municipalLandscape.snapshot()),'application/json;charset=utf-8'));
      window.EdgarvilleMunicipalMode=Object.freeze({setType:setElectionType,get type(){return electionType;},get:id=>municipalVoteRows.get(id)||municipalLandscape.get(id)||municipalVoteTerritories.get(id)||null,getCanton:id=>municipalVoteCantons.get(id)||null,
        search:municipalLandscape.search,summary:municipalLandscape.summary,snapshot:municipalLandscape.snapshot,simulate:runMunicipalVote,cancel:cancelMunicipalVote,
        get result(){return municipalVoteResult;},get ready(){return municipalVoteReady;},get busy(){return municipalVoteBusy;},get settings(){return municipalVoteUI?.read();}});
      municipalVoteUI=window.EdgarvilleMunicipalVotingUI?.mount({engine:municipalVoteEngine,getBaseConfig:municipalBaseConfig,run:runMunicipalVote,cancel:()=>cancelMunicipalVote(),getResult:()=>municipalVoteResult,download});
    }
    document.getElementById('presentation-political').addEventListener('click',()=>setMapPresentation('political'));
    document.getElementById('presentation-geography').addEventListener('click',()=>setMapPresentation('geography'));
    document.getElementById('presentation-railway').addEventListener('click',()=>setMapPresentation('railway'));
    document.getElementById('presentation-index').addEventListener('click',()=>setMapPresentation('index'));
    document.getElementById('presentation-weather').addEventListener('click',()=>setMapPresentation('weather'));

    const exandriaRegionData=window.MapPageData.exandriaRegionData;
    const exandriaRegionBorders=window.MapPageData.exandriaRegionBorders;
    for(const region of exandriaRegionData.features){const d=tracedOutlineRenderData.paths.regions[region.id];if(d)tracedOutlinePaths.set(region.geometry,d);}
    const exandriaRegionLayer=document.getElementById('exandria-regions-layer');
    const exandriaRegionLookup=new Map(exandriaRegionData.features.map(region=>[region.id,region]));
    const exandriaRegionCityLookup=new Map(exandriaRegionData.features.flatMap(region=>region.properties.city_ids.map(id=>[id,region])));
    const exandriaRegionShapes=new Map();
    const exandriaRegionLabels=[];
    for(const region of exandriaRegionData.features){
      const path=el('path',{d:exandriaDisplayPath(region),class:'exandria-region-shape',fill:'transparent',stroke:'none','pointer-events':'fill',
        'data-exandria-region-id':region.id,role:'button',tabindex:0,'aria-label':region.properties.name,
        'aria-controls':'exandria-region-card','aria-expanded':'false'},exandriaRegionLayer);
      el('title',{},path).textContent=region.properties.name;
      exandriaRegionShapes.set(region.id,path);
      path.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();event.stopPropagation();showExandriaRegion(region,{focus:true});}});
      path.addEventListener('click',event=>{if(event.detail===0)showExandriaRegion(region,{focus:true});});
    }
    function exandriaRegionalLinePath(geometry){
      if(exandriaRegionBorders.features.some(f=>f.geometry===geometry))return tracedOutlineRenderData.paths.regional_borders;
      if(geometry.type==='GeometryCollection')return geometry.geometries.map(exandriaRegionalLinePath).join('');
      const lines=geometry.type==='LineString'?[geometry.coordinates]:geometry.coordinates;
      return lines.map(line=>line.map((point,i)=>{const [x,y]=project(point);return `${i?'L':'M'}${x} ${y}`;}).join('')).join('');
    }
    for(const feature of exandriaRegionBorders.features)el('path',{
      d:exandriaRegionalLinePath(feature.geometry),fill:'none',stroke:'#7c8b80','stroke-width':.95,
      'stroke-linecap':'round','stroke-linejoin':'round','vector-effect':'non-scaling-stroke',
      'pointer-events':'none','data-exandria-region-border':feature.id
    },exandriaRegionLayer);
    for(const region of exandriaRegionData.features){
      const [x,y]=project(region.properties.label_position);
      const label=el('text',{class:'exandria-region-label',x,y,'text-anchor':'middle','dominant-baseline':'central',
        'pointer-events':'none','aria-label':region.properties.name,'data-exandria-region-number':region.properties.region_number},exandriaRegionLayer);
      const lines=[];
      for(const word of region.properties.name.split(/\s+/)){
        const last=lines.length-1;
        if(last>=0&&lines[last].length+word.length+1<=18)lines[last]+=' '+word;else lines.push(word);
      }
      label.textContent=region.properties.region_number;
      exandriaRegionLabels.push({label,x,y,number:region.properties.region_number,lines,mode:'number',spans:[]});
    }
    let exandriaRegionLabelBoxes=[];
    function renderExandriaRegions(){
      exandriaRegionLabelBoxes=[];
      const visible=[];
      for(const record of exandriaRegionLabels){
        const {label,x,y,number}=record;
        const sx=screenX(x),sy=y*scale+ty,shown=activeCountry==='exandria'&&!countryMode&&sx>=8&&sx<=width-8&&sy>=10&&sy<=height-28;
        setMapAttribute(label,'display',shown?'inline':'none');
        if(!shown)continue;
        const w=String(number).length*8+8;
        record.sx=sx;record.sy=sy;record.box={x:sx-w/2,y:sy-10,w,h:20};visible.push(record);
      }
      const overlap=(a,b)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
      for(const record of visible){
        const {label,lines,sx,sy}=record,w=Math.max(...lines.map(line=>line.length))*6.3+10,h=lines.length*13+8;
        const box={x:sx-w/2,y:sy-h/2,w,h};
        const named=scale>=.6&&box.x>=6&&box.y>=6&&box.x+w<=width-6&&box.y+h<=height-28&&!visible.some(other=>other!==record&&overlap(box,other.box));
        const mode=named?'name':'number';
        if(record.mode!==mode){
          label.textContent='';label.replaceChildren();
          record.spans=named?lines.map(line=>{const span=el('tspan',{x:record.x},label);span.textContent=line;return span;}):[];
          if(!named)label.textContent=record.number;
          record.mode=mode;
        }
        setMapAttribute(label,'data-label-mode',mode);
        setMapAttribute(label,'font-size',(named?11:13)/scale);setMapAttribute(label,'stroke-width',3/scale);
        if(named){
          record.box=box;
          for(let i=0;i<record.spans.length;i++)setMapAttribute(record.spans[i],'dy',(i?13:-(lines.length-1)*6.5)/scale);
        }
        exandriaRegionLabelBoxes.push(record.box);
      }
    }

    const exandriaPopulationData=window.MapPageData.exandriaPopulationData;
    const exandriaRegionCard=document.getElementById('exandria-region-card');
    const exandriaRegionCardName=document.getElementById('exandria-region-card-name');
    const exandriaRegionCardMap=document.getElementById('exandria-region-card-map');
    let selectedExandriaRegionId=null;
    let selectedExandriaCityId=null;
    function exandriaDisplayPath(feature){return tracedOutlineRenderData.paths.regions[feature.id]??tracedOutlineRenderData.paths.neighbors[feature.id]??tracedOutlineRenderData.paths.lakes[feature.id]??polygonPath(feature.geometry);}
    function targetExandriaRegion(target){
      if(activeCountry!=='exandria'||countryMode)return null;
      for(let node=target;node&&node!==world;node=node.parentElement){
        const regionId=node.getAttribute?.('data-exandria-region-id');
        if(regionId)return exandriaRegionLookup.get(regionId)||null;
        const cityId=node.getAttribute?.('data-exandria-city-id');
        if(cityId)return exandriaRegionCityLookup.get(cityId)||null;
      }
      return null;
    }
    function renderExandriaRegistered(registered){const node=document.getElementById('exandria-region-card-registered');node.hidden=!Number.isSafeInteger(registered);node.textContent=node.hidden?'':numberFormatter.format(registered)+' inscrits sur les listes électorales';}
    function showExandriaRegion(region,{focus=false}={}){
      if(activeCountry!=='exandria'||!region||!exandriaRegionLookup.has(region.id))return false;
      exandriaPendingTap=null;clearExandriaDistrictSelection();
      selectedExandriaCityId=null;
      selectedExandriaRegionId=region.id;
      for(const [id,path]of exandriaRegionShapes){const selected=id===region.id;path.classList.toggle('is-selected',selected);path.setAttribute('aria-expanded',String(selected));}
      document.getElementById('exandria-region-card-number').textContent=`Empire d’Exandria · Région ${region.properties.region_number}`;
      exandriaRegionCardName.textContent=region.properties.name;
      document.getElementById('exandria-region-card-population').textContent=numberFormatter.format(region.properties.population);
      document.getElementById('exandria-population-unit').textContent='habitants';renderExandriaRegistered(region.properties.registered);
      document.getElementById('exandria-city-parent-region').hidden=true;
      const members=exandriaCitiesByRegion.get(region.id)||[],major=members.filter(city=>city.properties.is_major_city);
      document.getElementById('exandria-region-card-city-count').textContent=`${numberFormatter.format(members.length)} communes · ${major.length} ${major.length===1?'ville majeure':'villes majeures'}`;
      document.getElementById('exandria-region-card-cities').textContent=(major.length?major:members.filter(city=>city.properties.settlement_role==='secondary_center').slice(0,8)).map(city=>city.properties.name).join(' · ');
      const [x0,y0,x1,y1]=featureBounds(region.geometry),span=Math.max(x1-x0,y1-y0),pad=Math.max(span*.11,1);
      exandriaRegionCardMap.setAttribute('viewBox',`${x0-pad} ${y0-pad} ${x1-x0+2*pad} ${y1-y0+2*pad}`);
      exandriaRegionCardMap.setAttribute('aria-label',`Carte de ${region.properties.name}`);
      exandriaRegionCardMap.replaceChildren();el('title',{},exandriaRegionCardMap).textContent=region.properties.name;
      for(const feature of neighbors.filter(f=>f.properties.layer==='foreign_countries'))el('path',{
        d:exandriaDisplayPath(feature),fill:feature.id==='exandria'?'#e0e7df':'#e5e8e4',stroke:'#c4d0c4','stroke-width':.65,'vector-effect':'non-scaling-stroke'
      },exandriaRegionCardMap);
      el('path',{d:exandriaDisplayPath(region),fill:'#d3e5d8',stroke:'#47705a','stroke-width':1.2,'vector-effect':'non-scaling-stroke','fill-rule':'evenodd','data-region-preview':region.id},exandriaRegionCardMap);
      for(const lake of neighbors.filter(f=>f.properties.layer==='foreign_lakes'&&f.properties.country_id==='exandria'))el('path',{
        d:exandriaDisplayPath(lake),fill:lake.properties.fill,stroke:'none'
      },exandriaRegionCardMap);
      for(const city of members.slice(0,180)){const [x,y]=project(city.geometry.coordinates);el('circle',{cx:x,cy:y,r:Math.max(span/(city.properties.is_major_city?100:180),.1),fill:'#315b48'},exandriaRegionCardMap);}
      exandriaRegionCard.hidden=false;
      renderExandriaCities();renderExandriaCommuneMesh();renderExandriaProfileResults();
      if(focus)exandriaRegionCardName.focus({preventScroll:true});
      return true;
    }
    function closeExandriaRegion({restoreFocus=false}={}){
      const formerDistrict=selectedExandriaDistrictId;exandriaPendingTap=null;clearExandriaDistrictSelection();
      const former=selectedExandriaRegionId,formerCity=selectedExandriaCityId;selectedExandriaRegionId=null;selectedExandriaCityId=null;exandriaRegionCard.hidden=true;
      for(const path of exandriaRegionShapes.values()){path.classList.remove('is-selected');path.setAttribute('aria-expanded','false');}
      if(restoreFocus)(exandriaCityMarkerNodes.get(formerCity)?.group||exandriaRegionShapes.get(former)||exandriaDistrictShapes.get(formerDistrict))?.focus({preventScroll:true});
      for(const marker of exandriaCityMarkerNodes.values())setMapAttribute(marker.group,'aria-expanded','false');
      if(exandriaSelectedCommunePath)setMapAttribute(exandriaSelectedCommunePath,'display','none');
      if(exandriaSelectedCommuneBorderPath)setMapAttribute(exandriaSelectedCommuneBorderPath,'display','none');
      renderExandriaSeatMarkers();
    }
    document.getElementById('close-exandria-region-card').addEventListener('click',()=>closeExandriaRegion({restoreFocus:true}));
    document.getElementById('exandria-city-parent-region').addEventListener('click',()=>showExandriaRegion(exandriaRegionLookup.get(selectedExandriaRegionId),{focus:true}));
    document.addEventListener('keydown',event=>{
      if(event.key==='Escape'&&!exandriaRegionCard.hidden){event.preventDefault();closeExandriaRegion({restoreFocus:exandriaRegionCard.contains(document.activeElement)});}
    });

    const exandriaSettlementData=window.MapPageData.exandriaSettlementData;
    const exandriaAgglomerationData=window.MapPageData.exandriaAgglomerationData;
    const exandriaAgglomerations=new Map(exandriaAgglomerationData.agglomerations.map(a=>[a.id,a]));
    const exandriaMajorSource=new Map(exandriaSettlementData.major_cities.map(f=>[f.id,f]));
    const exandriaCityData={type:'FeatureCollection',name:'Villes et communes d’Exandria',generation_metadata:exandriaSettlementData.metadata,
      features:exandriaSettlementData.rows.map(row=>{
        const [id,name,x,y,population,number,stage,role,center,agglomeration,area,distance,hops,originIndex,registered]=row,source=exandriaMajorSource.get(id);
        return {type:'Feature',id,properties:{...(source?.properties||{}),name,layer:'foreign_cities',country_id:'exandria',
          region_id:'exandria-region-'+number,region_number:number,population,population_estimated:population,registered,registered_revision:exandriaSettlementData.metadata.registered_model?.revision,population_basis:'regional_land_area_rurality_center_weight',population_revision:exandriaSettlementData.metadata.population_revision,
          is_major_city:Boolean(source),generated:!source,rurality_stage:stage,rurality_label:exandriaSettlementData.rurality_model.labels[stage],rurality_category_id:exandriaSettlementData.rurality_model.categories[stage],rurality_scope:'commune',rurality_revision:exandriaSettlementData.rurality_model.revision,rurality_basis:'major_city_land_rings',urban_pole_hops:hops,rurality_origin_city_id:exandriaSettlementData.rurality_model.major_city_ids[originIndex]??null,land_connected_to_urban_pole:hops!==null,settlement_role:role===0?'major_city':role===1?'secondary_center':'commune',
          nearest_center_id:center,agglomeration_id:agglomeration,land_area_km2:area,population_density_land_km2:population/area,distance_to_center_km:distance},
          geometry:source?.geometry||{type:'Point',coordinates:[x/100,(sourceHeight-y)/100]}};
      })};
    const exandriaCityLookup=new Map(exandriaCityData.features.map(city=>[city.id,city]));
    const exandriaMajorCities=exandriaCityData.features.filter(city=>city.properties.is_major_city);
    const exandriaCenterCities=exandriaCityData.features.filter(city=>city.properties.settlement_role!=='commune');
    const exandriaCitiesByRegion=new Map(),exandriaCityGrid=new Map(),exandriaCityLayer=document.getElementById('exandria-cities-layer');
    const exandriaCityPositions=new Map(),exandriaCityMarkerNodes=new Map();
    getAtlasExtraCities=()=>activeCountry==='exandria'?Array.from(exandriaCityMarkerNodes.values(),m=>m.city):Array.from(localCapitalMarkers.keys(),id=>capitalByCity.get(id)).filter(Boolean);
    for(const city of exandriaCityData.features){
      const position=project(city.geometry.coordinates);exandriaCityPositions.set(city.id,position);
      if(!exandriaCitiesByRegion.has(city.properties.region_id))exandriaCitiesByRegion.set(city.properties.region_id,[]);
      exandriaCitiesByRegion.get(city.properties.region_id).push(city);
      const key=Math.floor(position[0]/32)+':'+Math.floor(position[1]/32);
      if(!exandriaCityGrid.has(key))exandriaCityGrid.set(key,[]);exandriaCityGrid.get(key).push(city);
    }
    for(const cities of exandriaCitiesByRegion.values())cities.sort((a,b)=>b.properties.population-a.properties.population);
    let exandriaCityStats={total:exandriaCityData.features.length,visible:0,labels:0,mounted:0,majorVisible:0,candidates:0,lod:0};
    function targetExandriaCity(target){
      if(activeCountry!=='exandria')return null;
      for(let node=target;node&&node!==world;node=node.parentElement){const id=node.getAttribute?.('data-exandria-city-id');if(id)return exandriaCityLookup.get(id)||null;}
      return null;
    }
    function exandriaMarker(city){
      let marker=exandriaCityMarkerNodes.get(city.id);if(marker)return marker;
      const [x,y]=exandriaCityPositions.get(city.id),major=city.properties.is_major_city,center=city.properties.settlement_role==='secondary_center';
      const group=el('g',{'data-exandria-city-id':city.id,transform:`translate(${x} ${y})`,role:'button',tabindex:major||center?0:-1,
        'aria-label':city.properties.name,'aria-controls':'exandria-region-card','aria-expanded':'false'},exandriaCityLayer);
      el('title',{},group).textContent=`${city.properties.name} · ${numberFormatter.format(city.properties.population)} habitants`;
      const dot=el('circle',{class:'city-dot exandria-commune-dot',cx:0,cy:0},group),label=el('text',{class:'city-label'+(city.properties.source_capital_symbol?' capital':''),'text-anchor':'middle'},group);
      label.textContent=city.properties.name;
      group.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();event.stopPropagation();showExandriaCity(city,{focus:true});}});
      group.addEventListener('click',event=>{if(event.detail===0)showExandriaCity(city,{focus:true});});
      marker={city,group,dot,label,x,y,major,center};exandriaCityMarkerNodes.set(city.id,marker);return marker;
    }
    function renderExandriaCities(){
      if(!cityNamesVisible||activeCountry!=='exandria'){
        setMapAttribute(exandriaCityLayer,'display','none');setMapAttribute(exandriaCityLayer,'aria-hidden','true');
        if(exandriaCityMarkerNodes.size){exandriaCityLayer.replaceChildren();exandriaCityMarkerNodes.clear();}
        if(exandriaCityStats.visible||exandriaCityStats.labels||exandriaCityStats.mounted||exandriaCityStats.candidates||exandriaCityStats.lod)exandriaCityStats={total:exandriaCityData.features.length,visible:0,labels:0,mounted:0,majorVisible:0,candidates:0,lod:0};
        return;
      }
      setMapAttribute(exandriaCityLayer,'display','inline');setMapAttribute(exandriaCityLayer,'aria-hidden','false');
      const lod=scale<.8?0:scale<1.6?1:scale<3?2:scale<5?3:4;
      let candidates=[];
      if(lod<2)candidates=lod===0?exandriaMajorCities:exandriaCenterCities;
      else{
        const x0=(-20-tx)/scale,y0=(-20-ty)/scale,x1=(width+20-tx)/scale,y1=(height+20-ty)/scale;
        for(const [vx0,vx1]of viewIntervals(x0,x1))for(let x=Math.floor(vx0/32);x<=Math.floor(vx1/32);x++)for(let y=Math.floor(y0/32);y<=Math.floor(y1/32);y++){
          const cities=exandriaCityGrid.get(x+':'+y);if(cities)for(const city of cities)if(lod===4||city.properties.settlement_role!=='commune'||city.properties.population>=(lod===2?120000:30000))candidates.push(city);
        }
      }
      const inFrame=[];
      for(const city of candidates){const [x,y]=exandriaCityPositions.get(city.id),sx=screenX(x),sy=y*scale+ty;if(sx>=-8&&sx<=width+8&&sy>=-8&&sy<=height+8)inFrame.push({city,sx,sy});}
      inFrame.sort((a,b)=>Number(b.city.id===selectedExandriaCityId)-Number(a.city.id===selectedExandriaCityId)||Number(b.city.properties.is_major_city)-Number(a.city.properties.is_major_city)||Number(b.city.properties.settlement_role==='secondary_center')-Number(a.city.properties.settlement_role==='secondary_center')||b.city.properties.population-a.city.properties.population);
      const kept=[],occupiedPoints=new Map(),spacing=lod<2?5:lod===2?4:lod===3?2.6:1.8;
      for(const item of inFrame){
        const gx=Math.floor(item.sx/spacing),gy=Math.floor(item.sy/spacing);let collision=false;
        for(let x=gx-1;x<=gx+1&&!collision;x++)for(let y=gy-1;y<=gy+1&&!collision;y++)for(const p of occupiedPoints.get(x+':'+y)||[])if(Math.hypot(p.sx-item.sx,p.sy-item.sy)<spacing)collision=true;
        if(collision&&!item.city.properties.is_major_city&&item.city.id!==selectedExandriaCityId)continue;
        const key=gx+':'+gy;if(!occupiedPoints.has(key))occupiedPoints.set(key,[]);occupiedPoints.get(key).push(item);kept.push(item);if(kept.length>=3200)break;
      }
      const wanted=new Set(kept.map(item=>item.city.id));
      for(const [id,marker]of exandriaCityMarkerNodes)if(!wanted.has(id)){marker.group.remove();exandriaCityMarkerNodes.delete(id);}
      const dotBins=new Map(),labelBins=new Map(),overlap=(a,b)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
      function putLabel(box){for(let x=Math.floor(box.x/32);x<=Math.floor((box.x+box.w)/32);x++)for(let y=Math.floor(box.y/32);y<=Math.floor((box.y+box.h)/32);y++){const key=x+':'+y;if(!labelBins.has(key))labelBins.set(key,[]);labelBins.get(key).push(box);}}
      for(const box of exandriaRegionLabelBoxes)putLabel(box);
      for(const item of kept){const key=Math.floor(item.sx/16)+':'+Math.floor(item.sy/16);if(!dotBins.has(key))dotBins.set(key,[]);dotBins.get(key).push(item);}
      let labels=0,majorVisible=0;
      for(const item of kept){
        const marker=exandriaMarker(item.city),selected=item.city.id===selectedExandriaCityId;
        setMapAttribute(marker.group,'display','inline');setMapAttribute(marker.group,'aria-expanded',String(selected));setMapAttribute(marker.label,'display','none');
        const radius=marker.city.properties.source_capital_symbol?3.5:marker.major?2.8:marker.center?2.1:1.45;
        setMapAttribute(marker.dot,'r',(selected?Math.max(3,radius):radius)/scale);setMapAttribute(marker.dot,'style','fill:'+(selected?'#164d38':marker.major?'#263a30':marker.center?'#517a62':'#839b8d'));
        setMapAttribute(marker.dot,'stroke',selected?'#fbfcfa':'none');setMapAttribute(marker.dot,'stroke-width',1/scale);
        if(marker.major)majorVisible++;
        if(!cityNamesVisible||labels>=280)continue;
        const font=marker.major?11:marker.center?10.5:10,textWidth=marker.city.properties.name.length*font*.57+8;
        for(const candidate of [{dx:0,dy:-10,anchor:'middle'},{dx:7,dy:4,anchor:'start'},{dx:0,dy:17,anchor:'middle'},{dx:-7,dy:4,anchor:'end'}]){
          const box={x:item.sx+candidate.dx-(candidate.anchor==='middle'?textWidth/2:candidate.anchor==='end'?textWidth:0),y:item.sy+candidate.dy-12,w:textWidth,h:16};
          if(box.x<6||box.y<6||box.x+box.w>width-6||box.y+box.h>height-34)continue;
          let blocked=false;
          for(let x=Math.floor(box.x/32);x<=Math.floor((box.x+box.w)/32)&&!blocked;x++)for(let y=Math.floor(box.y/32);y<=Math.floor((box.y+box.h)/32)&&!blocked;y++)if((labelBins.get(x+':'+y)||[]).some(other=>overlap(box,other)))blocked=true;
          for(let x=Math.floor((box.x-3)/16);x<=Math.floor((box.x+box.w+3)/16)&&!blocked;x++)for(let y=Math.floor((box.y-3)/16);y<=Math.floor((box.y+box.h+3)/16)&&!blocked;y++)if((dotBins.get(x+':'+y)||[]).some(p=>p!==item&&p.sx>=box.x-2&&p.sx<=box.x+box.w+2&&p.sy>=box.y-2&&p.sy<=box.y+box.h+2))blocked=true;
          if(blocked)continue;
          setMapAttribute(marker.label,'display','inline');setMapAttribute(marker.label,'font-size',font/scale);setMapAttribute(marker.label,'stroke-width',3.2/scale);setMapAttribute(marker.label,'x',candidate.dx/scale);setMapAttribute(marker.label,'y',candidate.dy/scale);setMapAttribute(marker.label,'text-anchor',candidate.anchor);
          putLabel(box);labels++;break;
        }
      }
      exandriaCityStats={total:exandriaCityData.features.length,visible:kept.length,labels,mounted:exandriaCityMarkerNodes.size,majorVisible,candidates:inFrame.length,lod};
    }

    const exandriaCommuneLayer=document.getElementById('exandria-communes-layer');
    const exandriaMeshEntries=new Map(exandriaSettlementData.mesh_manifest.map(entry=>[entry.region_id,entry]));
    const exandriaMeshCache=new Map(),exandriaMeshRequests=new Set(),exandriaMeshNodes=new Map();
    let exandriaSelectedCommunePath=null,exandriaSelectedCommuneBorderPath=null;
    const exandriaLandOutlineDefs=el('defs',{},exandriaCommuneLayer);
    const exandriaLandOutlineClip=el('clipPath',{id:'exandria-land-outline-clip',clipPathUnits:'userSpaceOnUse'},exandriaLandOutlineDefs);
    el('path',{d:Object.values(tracedOutlineRenderData.paths.regions).join(''),'fill-rule':'evenodd','clip-rule':'evenodd'},exandriaLandOutlineClip);
    setMapAttribute(exandriaCommuneLayer,'clip-path','url(#exandria-land-outline-clip)');
    const exandriaGeographyData=window.MapPageData.exandriaGeographyData;
    const exandriaGeographyLayer=el('g',{'data-exandria-rurality':'overview','pointer-events':'none',display:'none'},exandriaCommuneLayer);
    el('path',{d:Object.values(tracedOutlineRenderData.paths.regions).join(''),fill:ruralityDisplayColor(5),'fill-rule':'evenodd','data-rurality-stage':5},exandriaGeographyLayer);
    for(let stage=0;stage<5;stage++)el('path',{d:exandriaGeographyData.paths[stage],fill:ruralityDisplayColor(stage),'fill-rule':'evenodd','data-rurality-stage':stage},exandriaGeographyLayer);
    const exandriaRuralityDetailLayer=el('g',{'data-exandria-rurality':'communes','pointer-events':'none'},exandriaCommuneLayer);
    const exandriaRuralityDetailNodes=new Map();
    const exandriaGeographyLegend=document.getElementById('exandria-rurality-legend');
    for(let stage=0;stage<6;stage++){
      const item=document.createElement('span'),swatch=document.createElement('i'),label=document.createElement('span');
      swatch.setAttribute('style','background:'+ruralityDisplayColor(stage));swatch.setAttribute('aria-hidden','true');
      label.textContent=exandriaSettlementData.rurality_model.labels[stage];item.append(swatch,label);exandriaGeographyLegend.append(item);
    }
    let exandriaPendingTap=null;
    function renderExandriaGeography(){
      const geography=mapPresentation==='geography',enabled=activeCountry==='exandria'&&geography&&!countryMode;
      setMapAttribute(exandriaGeographyLayer,'display',enabled?'inline':'none');
      setMapAttribute(exandriaRuralityDetailLayer,'display',enabled?'inline':'none');
      exandriaGeographyLegend.hidden=!enabled;
      if(activeCountry==='exandria'){
        document.getElementById('country-mode-note').textContent='Empire d’Exandria · '+(mapPresentation==='weather'?'Météo':geography?'Géographie':'Politique')+' · '+(countryMode?'Pays':exandriaDistrictView?'173 districts':'14 régions')+' · 32 543 communes';
        document.title='Empire d’Exandria — '+(mapPresentation==='weather'?'Météo':geography?'Géographie':'Politique');
        viewport.setAttribute('aria-label','Carte '+(mapPresentation==='weather'?'météorologique':geography?'géographique':'politique')+' de l’Empire d’Exandria. '+(countryMode?'Aperçu des pays et des villes.':'Cliquez sur '+(geography?'une commune':'une région')+' pour ouvrir sa fiche.'));
      }
      const wanted=new Set();
      if(enabled&&scale>=5){
        const x0=(-12-tx)/scale,y0=(-12-ty)/scale,x1=(width+12-tx)/scale,y1=(height+12-ty)/scale;
        for(const [id,cache]of exandriaMeshCache){
          const entry=exandriaMeshEntries.get(id),[a,b,c,d]=entry.bounds;if(!horizontalVisible(a,c,x0,x1)||b>y1||d<y0)continue;
          const paths=Array.from({length:6},()=>[]),seen=new Set();
          for(const [vx0,vx1]of viewIntervals(x0,x1))for(let x=Math.floor(vx0/40);x<=Math.floor(vx1/40);x++)for(let y=Math.floor(y0/40);y<=Math.floor(y1/40);y++)for(const cell of cache.cellGrid.get(x+':'+y)||[]){
            if(seen.has(cell))continue;seen.add(cell);const [l,t,r,b]=cell[2];if(!horizontalVisible(l,r,x0,x1)||t>y1||b<y0)continue;
            paths[exandriaCityLookup.get(cell[0]).properties.rurality_stage].push(cell[1]);
          }
          for(let stage=0;stage<6;stage++)if(paths[stage].length){
            const key=id+':'+stage;wanted.add(key);let node=exandriaRuralityDetailNodes.get(key);
            if(!node){node=el('path',{fill:ruralityDisplayColor(stage),'fill-rule':'evenodd','data-rurality-stage':stage,'data-region-id':id},exandriaRuralityDetailLayer);exandriaRuralityDetailNodes.set(key,node);}
            setMapAttribute(node,'d',paths[stage].join(''));
          }
        }
      }
      for(const [key,node]of exandriaRuralityDetailNodes)if(!wanted.has(key)){node.remove();exandriaRuralityDetailNodes.delete(key);}
    }
    function exandriaCellContains(cell,x,y){
      // Only the few bounding boxes under the pointer are decoded, on a click.
      const rings=cell[1].match(/M[^Z]+Z/g)||[];let inside=false;
      for(const ring of rings){const p=ring.match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi).map(Number);let hit=false;
        for(let i=0,j=p.length-2;i<p.length;j=i,i+=2){const ax=p[i],ay=p[i+1],bx=p[j],by=p[j+1];if((ay>y)!==(by>y)&&x<(bx-ax)*(y-ay)/(by-ay)+ax)hit=!hit;}
        if(hit)inside=!inside;
      }
      return inside;
    }
    function selectExandriaCommuneAt(region,clientX,clientY){
      if(activeCountry!=='exandria'||(mapPresentation!=='geography'&&!(exandriaHasElection()&&scale>=5)))return false;
      const rect=viewport.getBoundingClientRect(),x=canonicalX((clientX-rect.left-tx)/scale),y=(clientY-rect.top-ty)/scale;
      return selectExandriaCommunePoint(region.id,x,y);
    }
    function selectExandriaCommunePoint(regionId,x,y){
      const cache=exandriaMeshCache.get(regionId);
      if(!cache){exandriaPendingTap={regionId,x,y};requestExandriaMesh(regionId);return true;}
      exandriaPendingTap=null;
      for(const cell of cache.cellGrid.get(Math.floor(x/40)+':'+Math.floor(y/40))||[]){
        const [l,t,r,b]=cell[2];if(x<l||x>r||y<t||y>b||!exandriaCellContains(cell,x,y))continue;
        return showExandriaCity(exandriaCityLookup.get(cell[0]));
      }
      return false;
    }

    function requestExandriaMesh(regionId){
      if(exandriaMeshCache.has(regionId)||exandriaMeshRequests.has(regionId))return;
      const entry=exandriaMeshEntries.get(regionId);if(!entry)return;
      exandriaMeshRequests.add(regionId);
      const script=document.createElement('script');script.src=entry.script+'?v='+(entry.boundary_version||1);
      script.onerror=()=>{script.remove();exandriaMeshRequests.delete(regionId);};script.onload=()=>script.remove();document.body.append(script);
    }
    window.ExandriaCommuneMeshLoaded=(id,payload)=>{
      payload=window.WorldPlacement?.renderPayload(payload)||payload;
      if(!exandriaMeshEntries.has(id)||payload?.region_id!==id)return;
      const tiles=new Map(payload.tiles.map(row=>[row[0]+':'+row[1],row]));
      const shiftedTiles=payload.tiles.filter(row=>!Number.isInteger(row[0])||!Number.isInteger(row[1]));
      const cellGrid=new Map();
      for(const cell of payload.cells){const [l,t,r,b]=cell[2];for(let x=Math.floor(l/40);x<=Math.floor(r/40);x++)for(let y=Math.floor(t/40);y<=Math.floor(b/40);y++){const key=x+':'+y;if(!cellGrid.has(key))cellGrid.set(key,[]);cellGrid.get(key).push(cell);}}
      exandriaMeshCache.set(id,{...payload,tileMap:tiles,shiftedTiles,cellMap:new Map(payload.cells.map(row=>[row[0],row])),cellGrid});
      if(activeCountry==='exandria'&&!mapInteractionActive&&(mapPresentation==='geography'||exandriaHasElection())&&exandriaPendingTap?.regionId===id){const tap=exandriaPendingTap;selectExandriaCommunePoint(id,tap.x,tap.y);}
      if(activeCountry==='exandria'&&!mapInteractionActive){
        renderExandriaCommuneMesh();
        const selected=exandriaCityLookup.get(selectedExandriaCityId);if(selected?.properties.region_id===id)renderExandriaCityMiniMap(selected);
      }
    };
    function renderExandriaCommuneMesh(){
      renderExandriaGeography();renderExandriaElectionMap();
      const visible=new Set(),enabled=activeCountry==='exandria'&&!countryMode&&scale>=5;
      const x0=(-12-tx)/scale,y0=(-12-ty)/scale,x1=(width+12-tx)/scale,y1=(height+12-ty)/scale;
      if(enabled)for(const entry of exandriaMeshEntries.values()){
        const [a,b,c,d]=entry.bounds;if(!horizontalVisible(a,c,x0,x1)||b>y1||d<y0)continue;
        const cache=exandriaMeshCache.get(entry.region_id);if(!cache){requestExandriaMesh(entry.region_id);continue;}
        const visibleTiles=[];
        for(const [vx0,vx1]of viewIntervals(x0,x1))for(let x=Math.floor(vx0/40);x<=Math.floor(vx1/40);x++)for(let y=Math.floor(y0/40);y<=Math.floor(y1/40);y++){
          const row=cache.tileMap.get(x+':'+y);if(row)visibleTiles.push(row);
        }
        // A rigid continent translation can place tiles between grid lines.
        // Keep their exact position while retaining the fast lookup elsewhere.
        const tileSize=cache.tile_size||40;
        for(const row of cache.shiftedTiles)if(horizontalVisible(row[0]*tileSize,(row[0]+1)*tileSize,x0,x1)&&row[1]*tileSize<=y1&&(row[1]+1)*tileSize>=y0)visibleTiles.push(row);
        for(const row of visibleTiles){
          const key=entry.region_id+':'+row[0]+':'+row[1];visible.add(key);
          if(!exandriaMeshNodes.has(key))exandriaMeshNodes.set(key,el('path',{d:row[2],fill:'none',stroke:'#9cac9f','stroke-width':.45,'vector-effect':'non-scaling-stroke','pointer-events':'none'},exandriaCommuneLayer));
        }
      }
      for(const [key,node]of exandriaMeshNodes)if(!visible.has(key)){node.remove();exandriaMeshNodes.delete(key);}
      const city=exandriaCityLookup.get(selectedExandriaCityId),cell=city&&exandriaMeshCache.get(city.properties.region_id)?.cellMap.get(city.id);
      if(enabled&&cell){
        if(!exandriaSelectedCommunePath)exandriaSelectedCommunePath=el('path',{'pointer-events':'none','vector-effect':'non-scaling-stroke',fill:'#bdd6c6','fill-opacity':.6,stroke:'none','fill-rule':'evenodd'},exandriaCommuneLayer);
        setMapAttribute(exandriaSelectedCommunePath,'d',cell[1]);setMapAttribute(exandriaSelectedCommunePath,'display','inline');
        if(!exandriaSelectedCommuneBorderPath)exandriaSelectedCommuneBorderPath=el('path',{'pointer-events':'none','vector-effect':'non-scaling-stroke',fill:'none',stroke:'#315b48','stroke-width':1.4},exandriaCommuneLayer);
        setMapAttribute(exandriaSelectedCommuneBorderPath,'d',cell[3]??cell[1]);setMapAttribute(exandriaSelectedCommuneBorderPath,'display','inline');
      }else {if(exandriaSelectedCommunePath)setMapAttribute(exandriaSelectedCommunePath,'display','none');if(exandriaSelectedCommuneBorderPath)setMapAttribute(exandriaSelectedCommuneBorderPath,'display','none');}
    }

    const exandriaRuralityNames=exandriaSettlementData.rurality_model.labels.map(label=>label.charAt(0).toUpperCase()+label.slice(1));
    function renderExandriaCityMiniMap(city){
      const [x,y]=exandriaCityPositions.get(city.id),cell=exandriaMeshCache.get(city.properties.region_id)?.cellMap.get(city.id);
      const b=cell?.[2]||[x-12,y-12,x+12,y+12],span=Math.max(b[2]-b[0],b[3]-b[1],5),pad=span*.45;
      exandriaRegionCardMap.setAttribute('viewBox',`${b[0]-pad} ${b[1]-pad} ${b[2]-b[0]+2*pad} ${b[3]-b[1]+2*pad}`);
      exandriaRegionCardMap.setAttribute('aria-label',`Carte de la commune de ${city.properties.name}`);exandriaRegionCardMap.replaceChildren();
      el('title',{},exandriaRegionCardMap).textContent=city.properties.name;
      for(const feature of neighbors.filter(f=>f.properties.layer==='foreign_countries'))el('path',{d:exandriaDisplayPath(feature),fill:feature.id==='exandria'?'#e0e7df':'#e5e8e4',stroke:'#c4d0c4','stroke-width':.5,'vector-effect':'non-scaling-stroke'},exandriaRegionCardMap);
      if(cell){el('path',{d:cell[1],fill:ruralityDisplayColor(city.properties.rurality_stage),stroke:'none','fill-rule':'evenodd','data-commune-preview':city.id,'data-rurality-stage':city.properties.rurality_stage,'clip-path':'url(#exandria-land-outline-clip)'},exandriaRegionCardMap);el('path',{d:cell[3]??cell[1],fill:'none',stroke:'#47705a','stroke-width':1.2,'vector-effect':'non-scaling-stroke','clip-path':'url(#exandria-land-outline-clip)'},exandriaRegionCardMap);}
      for(const lake of neighbors.filter(f=>f.properties.layer==='foreign_lakes'&&f.properties.country_id==='exandria'))el('path',{d:exandriaDisplayPath(lake),fill:lake.properties.fill,stroke:'none'},exandriaRegionCardMap);
      el('circle',{cx:x,cy:y,r:span/40,fill:'#164d38'},exandriaRegionCardMap);
    }
    function showExandriaCity(city,{focus=false}={}){
      if(activeCountry!=='exandria'||!city||!exandriaCityLookup.has(city.id))return false;
      exandriaPendingTap=null;clearExandriaDistrictSelection();
      selectedExandriaCityId=city.id;selectedExandriaRegionId=city.properties.region_id;
      const region=exandriaRegionLookup.get(selectedExandriaRegionId);
      for(const [id,path]of exandriaRegionShapes){path.classList.toggle('is-selected',id===region.id);path.setAttribute('aria-expanded',String(id===region.id));}
      document.getElementById('exandria-region-card-number').textContent=`${city.properties.is_major_city?'Ville majeure':'Commune'} · ${region.properties.name}`;
      exandriaRegionCardName.textContent=city.properties.name;
      document.getElementById('exandria-region-card-population').textContent=numberFormatter.format(city.properties.population);
      document.getElementById('exandria-population-unit').textContent='habitants · population simulée';renderExandriaRegistered(city.properties.registered);
      const ruralityPole=exandriaCityLookup.get(city.properties.rurality_origin_city_id),ruralityHops=city.properties.urban_pole_hops;
      document.getElementById('exandria-region-card-city-count').textContent=exandriaRuralityNames[city.properties.rurality_stage]+(ruralityHops>0&&ruralityPole?' · Anneau '+ruralityHops+' de '+ruralityPole.properties.name:ruralityHops===null?' · Sans grande ville reliée':'');
      const agglomeration=exandriaAgglomerations.get(city.properties.agglomeration_id),density=numberFormatter.format(Math.round(city.properties.population_density_land_km2));
      document.getElementById('exandria-region-card-cities').textContent=(agglomeration?`${agglomeration.name} · ${numberFormatter.format(agglomeration.city_ids.length)} communes · ${numberFormatter.format(agglomeration.population)} habitants. `:'')+`${numberFormatter.format(Math.round(city.properties.land_area_km2))} km² · ${density} hab./km².`;
      document.getElementById('exandria-city-parent-region').hidden=false;
      renderExandriaCityMiniMap(city);requestExandriaMesh(city.properties.region_id);
      exandriaRegionCard.hidden=false;renderExandriaCities();renderExandriaCommuneMesh();renderExandriaProfileResults();
      if(focus)exandriaRegionCardName.focus({preventScroll:true});return true;
    }

    const exandriaElectionConfig=window.MapPageData.exandriaElectionConfig;
    const exandriaRegisteredTotal=exandriaElectionConfig.total_registered??1277500000;
    document.getElementById('exandria-registered-total').textContent=numberFormatter.format(exandriaRegisteredTotal)+' inscrits · retrait uniforme de 27,0004505 % de la population';
    document.getElementById('exandria-total-votes').setAttribute('max',exandriaRegisteredTotal);document.getElementById('exandria-total-votes').readOnly=true;
    const exandriaElectionInputs=new Map(),exandriaRegionAffinityInputs=new Map(),exandriaZoneAffinityInputs=new Map();
    const exandriaPendingRegionAffinities=new Set((exandriaElectionConfig.region_model.pending_cells||[]).map(cell=>cell.party_id+'|'+cell.region_id));
    const exandriaPendingZoneAffinities=new Set((exandriaElectionConfig.geographic_model.pending_cells||[]).map(cell=>cell.party_id+'|'+cell.category_id));
    const exandriaDerivedZoneAffinities=new Set((exandriaElectionConfig.geographic_model.derived_cells||[]).map(cell=>cell.party_id+'|'+cell.category_id));
    function exandriaAffinityStatus({regionAffinities,affinities}){
      for(const [values,reference]of [[regionAffinities,exandriaElectionConfig.region_model.affinities],[affinities,exandriaElectionConfig.geographic_model.affinities]])
        for(const [party,row]of Object.entries(values||{}))for(const [category,value]of Object.entries(row||{}))if(Number(value)!==reference[party]?.[category])return 'custom';
      return exandriaElectionConfig.affinity_status;
    }
    const exandriaElectionPanel=document.getElementById('exandria-election-panel'),exandriaElectionToggle=document.getElementById('toggle-exandria-simulator');
    const exandriaElectionTooltip=document.getElementById('exandria-election-tooltip'),exandriaElectionCardResults=document.getElementById('exandria-card-election-results');
    const exandriaElectionOverview=el('g',{'data-exandria-election-map':'regions',display:'none','pointer-events':'none'},exandriaCommuneLayer),exandriaElectionOverviewNodes=new Map();
    for(const region of exandriaRegionData.features)exandriaElectionOverviewNodes.set(region.id,el('path',{d:exandriaDisplayPath(region),fill:'#e4e9e4','fill-rule':'evenodd'},exandriaElectionOverview));
    const exandriaElectionLayer=el('g',{'data-exandria-election-map':'communes',display:'none','pointer-events':'none'},exandriaCommuneLayer),exandriaElectionNodes=new Map();
    let exandriaElectionResult=null,exandriaElectionNight=null,exandriaElectionRegionRows=new Map(),exandriaElectionCityRows=new Map();
    let exandriaElectionOpen=false,exandriaElectionBusy=false,exandriaElectionToken=0,exandriaElectionPaused=true,exandriaElectionTimer=null,exandriaHoverKey=null,exandriaHoverTime=0;
    const exElectionNumber=id=>Number(document.getElementById(id).value);
    const exElectionCopy=value=>JSON.parse(JSON.stringify(value));
    function exandriaVoteRow(id){return exandriaElectionNight?exandriaElectionNight.commune(id):exandriaElectionCityRows.get(id)||null;}
    function exandriaCurrentResult(includeCommunes=false){return exandriaElectionNight?exandriaElectionNight.view({includeCommunes}):exandriaElectionResult;}
    function exandriaHasElection(){return Boolean(exandriaElectionNight||exandriaElectionResult);}
    function exandriaVoteTint(row,quantized=false){
      if(!row?.total_votes)return '#e4e9e4';
      const votes=row.votes,ids=exandriaElectionConfig.parties.map(p=>p.id),winner=ids.indexOf(row.winner);if(winner<0)return '#e4e9e4';
      const runner=Math.max(0,...votes.filter((_,i)=>i!==winner)),margin=(votes[winner]-runner)/row.total_votes;
      let strength=.24+.76*Math.min(1,Math.max(0,margin)/.5);if(quantized)strength=Math.round(strength*16)/16;
      const color=exandriaElectionConfig.parties[winner].color;return '#'+[1,3,5].map(i=>Math.round(255*(1-strength)+parseInt(color.slice(i,i+2),16)*strength).toString(16).padStart(2,'0')).join('');
    }
    function exandriaSimulationInput(){
      return {totalVotes:exElectionNumber('exandria-total-votes'),D:exElectionNumber('exandria-poll-precision'),sampleSize:exElectionNumber('exandria-poll-sample-size'),seed:document.getElementById('exandria-election-seed').value===''?null:exElectionNumber('exandria-election-seed'),scores:Object.fromEntries([...exandriaElectionInputs].map(([id,input])=>[id,Number(input.value)])),
        regionAffinities:Object.fromEntries(exandriaElectionConfig.parties.map(p=>[p.id,Object.fromEntries(exandriaElectionConfig.regions.map(r=>[r.id,Number(exandriaRegionAffinityInputs.get(p.id+'|'+r.id).value)]))])),
        affinities:Object.fromEntries(exandriaElectionConfig.parties.map(p=>[p.id,Object.fromEntries(exandriaElectionConfig.geographic_model.categories.map(c=>[c.id,Number(exandriaZoneAffinityInputs.get(p.id+'|'+c.id).value)]))]))};
    }
    function updateExandriaPoll(){
      const values=[...exandriaElectionInputs.values()].map(input=>Number(input.value)),total=values.reduce((a,b)=>a+b,0),valid=values.every(v=>Number.isFinite(v)&&v>=0&&v<=100)&&Math.abs(total-100)<1e-8;
      const label=document.getElementById('exandria-poll-total');label.textContent='Total : '+numberFormatter.format(Math.round(total*10000)/10000)+' %';label.setAttribute('data-valid',String(valid));
      document.getElementById('exandria-launch-election').disabled=exandriaElectionBusy||!valid;
      const input=exandriaSimulationInput(),custom=exandriaAffinityStatus(input)==='custom';
      const model=exandriaElectionConfig.region_model,zones=exandriaElectionConfig.geographic_model;
      const zoneNote=zones.pending_cell_count?'Ruralité : '+zones.provided_cell_count+' coefficients fournis ; zone mixte à compléter (valeur par défaut : 1).':zones.derived_cell_count?'Ruralité : '+zones.provided_cell_count+' coefficients fournis ; zone mixte calculée par moyenne périurbain / rural.':'Ruralité : '+zones.provided_cell_count+' coefficients fournis.';
      document.getElementById('exandria-affinity-note').textContent='Tableau provincial complet : '+model.provided_cell_count+' coefficients. '+zoneNote+(custom?' Réglages personnalisés.':'');
      try{window.localStorage?.setItem('exandria-election-v1',JSON.stringify({...input,region_affinity_revision:model.affinity_revision,rurality_affinity_revision:zones.affinity_revision,progressive:document.getElementById('exandria-night-mode').checked}));}catch(_){}
      return valid;
    }
    function exandriaAffinityTable(kind,categories,values,lookup){
      const head=document.getElementById('exandria-'+kind+'-affinity-head'),body=document.getElementById('exandria-'+kind+'-affinity-inputs'),header=html('tr',{},head);html('th',{},header,kind==='region'?'Région / territoire':'Zone');
      for(const party of exandriaElectionConfig.parties)html('th',{title:party.name,style:'color:'+party.color},header,party.short);
      for(const category of categories){const row=html('tr',{},body);html('th',{},row,category.name??category.label);for(const party of exandriaElectionConfig.parties){const cell=html('td',{},row),input=html('input',{type:'number',min:'0.000001',step:'any',required:true,'aria-label':party.name+' — '+(category.name??category.label)},cell);input.value=values[party.id][category.id];
        if((kind==='region'?exandriaPendingRegionAffinities:exandriaPendingZoneAffinities).has(party.id+'|'+category.id)){cell.setAttribute('data-affinity-pending','true');input.setAttribute('data-affinity-pending','true');input.setAttribute('title','Coefficient non fourni ; valeur par défaut provisoire : 1.');html('small',{class:'ex-affinity-pending-label'},cell,'À compléter');}
        if(kind==='zone'&&exandriaDerivedZoneAffinities.has(party.id+'|'+category.id)){input.setAttribute('data-affinity-derived','true');input.setAttribute('title','Moyenne des coefficients périurbain et rural.');}
        lookup.set(party.id+'|'+category.id,input);input.addEventListener('input',updateExandriaPoll);}}
    }
    for(const party of exandriaElectionConfig.parties){
      const row=html('div',{class:'ex-party-input-row','data-party-id':party.id},document.getElementById('exandria-party-inputs')),label=html('label',{for:'exandria-share-'+party.id},row);
      html('i',{class:'ex-party-swatch',style:'background:'+party.color,'aria-hidden':'true'},label);const copy=html('span',{},label);html('strong',{},copy,party.short);html('span',{},copy,party.name);
      const input=html('input',{id:'exandria-share-'+party.id,type:'number',min:0,max:100,step:'any',required:true,placeholder:'0','aria-label':'Score de sondage de '+party.name+' en pourcentage'},row);input.value='';html('span',{'aria-hidden':'true'},row,'%');exandriaElectionInputs.set(party.id,input);input.addEventListener('input',updateExandriaPoll);
    }
    exandriaAffinityTable('region',exandriaElectionConfig.regions,exandriaElectionConfig.region_model.affinities,exandriaRegionAffinityInputs);
    exandriaAffinityTable('zone',exandriaElectionConfig.geographic_model.categories,exandriaElectionConfig.geographic_model.affinities,exandriaZoneAffinityInputs);
    document.getElementById('exandria-poll-precision').value=300;document.getElementById('exandria-poll-sample-size').value=1000;document.getElementById('exandria-total-votes').value='';document.getElementById('exandria-election-seed').value='';document.getElementById('exandria-night-mode').checked=true;document.getElementById('exandria-night-speed').value='10';
    try{const saved=JSON.parse(window.localStorage?.getItem('exandria-election-v1')||'null');if(saved){
      for(const [id,input]of exandriaElectionInputs)if(Number.isFinite(saved.scores?.[id])&&saved.scores[id]>=0&&saved.scores[id]<=100)input.value=saved.scores[id];
      for(const [field,key]of [['exandria-total-votes','totalVotes'],['exandria-poll-precision','D'],['exandria-poll-sample-size','sampleSize'],['exandria-election-seed','seed']])if(Number.isFinite(saved[key]))document.getElementById(field).value=saved[key];
      // Apply each newly supplied table once; retain later edits and any still-unsupplied cells.
      for(const [lookup,values,savedRevision,model,pending]of [
        [exandriaRegionAffinityInputs,saved.regionAffinities,saved.region_affinity_revision,exandriaElectionConfig.region_model,exandriaPendingRegionAffinities],
        [exandriaZoneAffinityInputs,saved.affinities,saved.rurality_affinity_revision,exandriaElectionConfig.geographic_model,exandriaPendingZoneAffinities]
      ])for(const [key,input]of lookup){
        if(savedRevision!==model.affinity_revision&&!pending.has(key))continue;
        const [party,category]=key.split('|');if(Number.isFinite(values?.[party]?.[category])&&values[party][category]>0)input.value=values[party][category];
      }
      document.getElementById('exandria-night-mode').checked=saved.progressive!==false;
    }}catch(_){}
    for(const id of ['exandria-total-votes','exandria-poll-precision','exandria-poll-sample-size','exandria-election-seed','exandria-night-mode'])document.getElementById(id).addEventListener('input',updateExandriaPoll);
    updateExandriaPoll();
    function syncExandriaSimulationCountry(){
      const active=activeCountry==='exandria';exandriaElectionToggle.hidden=!active;exandriaElectionPanel.hidden=!(active&&exandriaElectionOpen);
      exandriaElectionToggle.setAttribute('aria-expanded',String(active&&exandriaElectionOpen));document.body.setAttribute('data-exandria-panel',active&&exandriaElectionOpen?'open':'closed');
      if(!active){pauseExandriaElection(true);exandriaElectionTooltip.hidden=true;}
      renderExandriaElectionMap();renderExandriaProfileResults();
    }
    function setExandriaSimulationOpen(open){exandriaElectionOpen=Boolean(open);syncExandriaSimulationCountry();}
    exandriaElectionToggle.addEventListener('click',()=>{if(!exandriaElectionOpen)setMapPresentation('political');setExandriaSimulationOpen(!exandriaElectionOpen);});document.getElementById('close-exandria-election-panel').addEventListener('click',()=>setExandriaSimulationOpen(false));
    function appendExandriaVotes(parent,row,{short=false}={}){
      if(Number.isSafeInteger(row?.registered))html('p',{class:'vote-count-note','data-exandria-registered':row.registered},parent,numberFormatter.format(row.registered)+' inscrits');
      if(!row?.total_votes){html('p',{},parent,row&&(row.reporting?.complete??true)?'Aucun suffrage exprimé.':exandriaHasElection()?'En attente du dépouillement.':'Aucune simulation lancée.');return;}
      if(row.seat_rule==='absolute_majority_else_dhondt'){
        const winner=exandriaElectionConfig.parties.find(p=>p.id===row.absolute_majority_winner),message=row.absolute_majority_sweep?winner.short+' dépasse 50 % : les '+row.list_seat_count+' sièges lui sont '+(row.seat_status==='final'?'attribués.':'provisoirement attribués.'):'Aucune liste au-dessus de 50 % : attribution à d’Hondt.';
        html('p',{class:'vote-count-note','data-district-seat-rule':row.seat_method},parent,message);
      }
      if(parent===exandriaElectionTooltip){appendVotes(parent,row,{parties:exandriaElectionConfig.parties,seatInfo:exandriaTooltipSeatInfo(row)});return;}
      if(Array.isArray(row.total_seats??row.list_seats))html('div',{class:'vote-seat-status','data-seat-status':row.seat_status},parent,(row.total_seats?'Total des sièges':row.seat_rule==='absolute_majority_else_dhondt'?'Sièges du district':'Sièges à la méthode d’Hondt')+' '+(row.seat_status==='final'?'définitifs':row.seat_status==='pending'?'en attente':'provisoires'));
      exandriaElectionConfig.parties.forEach((party,j)=>{const line=html('div',{class:'ex-vote-row','data-party-id':party.id},parent);html('i',{class:'ex-party-swatch',style:'background:'+party.color,'aria-hidden':'true'},line);const name=html('span',{class:'ex-vote-name'},line);html('b',{},name,party.short);if(!short)html('span',{},name,party.name);html('strong',{},line,(100*row.votes[j]/row.total_votes).toLocaleString('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:2})+' %');if(Array.isArray(row.total_seats??row.list_seats)){line.setAttribute('data-has-seats','true');const totals=html('span',{class:'ex-vote-seats-and-voices'},line);appendExandriaSeatBadge(totals,row,j);html('small',{},totals,numberFormatter.format(row.votes[j]));}else html('small',{},line,numberFormatter.format(row.votes[j]));});
    }
    function renderExandriaProfileResults(){
      exandriaElectionCardResults.replaceChildren();const visible=activeCountry==='exandria'&&mapPresentation==='political'&&exandriaHasElection()&&!exandriaRegionCard.hidden;exandriaElectionCardResults.hidden=!visible;if(!visible)return;
      const row=selectedExandriaDistrictId?exandriaDistrictVoteRow(selectedExandriaDistrictId):selectedExandriaCityId?exandriaVoteRow(selectedExandriaCityId):exandriaElectionRegionRows.get(selectedExandriaRegionId);html('h3',{},exandriaElectionCardResults,'Résultats '+(row?.reporting&&!row.reporting.complete?'provisoires':'du scrutin'));
      if(row?.reporting)html('p',{},exandriaElectionCardResults,numberFormatter.format(Math.round(row.reporting.counted_percent*100)/100)+' % des suffrages dépouillés');appendExandriaVotes(exandriaElectionCardResults,row,{short:true});
    }
    function renderExandriaElectionMap(){
      if(activeCountry==='exandria')invalidateMapPreview();
      renderExandriaDistricts();
      const visible=activeCountry==='exandria'&&!countryMode&&mapPresentation==='political'&&exandriaHasElection();document.body.setAttribute('data-exandria-results',String(exandriaHasElection()));setMapAttribute(exandriaElectionLayer,'display',visible?'inline':'none');setMapAttribute(exandriaElectionOverview,'display',visible&&(!exandriaDistrictView||scale>=5)?'inline':'none');
      for(const [id,node]of exandriaElectionOverviewNodes)setMapAttribute(node,'fill',exandriaVoteTint(exandriaElectionRegionRows.get(id)));
      const wanted=new Set();
      if(visible&&scale>=5){const x0=(-12-tx)/scale,y0=(-12-ty)/scale,x1=(width+12-tx)/scale,y1=(height+12-ty)/scale;
        for(const [id,cache]of exandriaMeshCache){const [a,b,c,d]=exandriaMeshEntries.get(id).bounds;if(!horizontalVisible(a,c,x0,x1)||b>y1||d<y0)continue;const groups=new Map(),seen=new Set();
          for(const [vx0,vx1]of viewIntervals(x0,x1))for(let x=Math.floor(vx0/40);x<=Math.floor(vx1/40);x++)for(let y=Math.floor(y0/40);y<=Math.floor(y1/40);y++)for(const cell of cache.cellGrid.get(x+':'+y)||[]){if(seen.has(cell))continue;seen.add(cell);const [l,t,r,b]=cell[2];if(!horizontalVisible(l,r,x0,x1)||t>y1||b<y0)continue;const color=exandriaVoteTint(exandriaVoteRow(cell[0]),true);if(!groups.has(color))groups.set(color,[]);groups.get(color).push(cell[1]);}
          for(const [color,paths]of groups){const key=id+':'+color;wanted.add(key);let node=exandriaElectionNodes.get(key);if(!node){node=el('path',{fill:color,'fill-rule':'evenodd','data-region-id':id},exandriaElectionLayer);exandriaElectionNodes.set(key,node);}setMapAttribute(node,'d',paths.join(''));}
        }
      }
      for(const [key,node]of exandriaElectionNodes)if(!wanted.has(key)){node.remove();exandriaElectionNodes.delete(key);}
      if(!visible){exandriaElectionTooltip.hidden=true;exandriaHoverKey=null;}
    }
    let exandriaNavigationRefreshPending=false;
    function refreshExandriaElection({paintMap=true}={}){
      // Counting continues; only its expensive visual refresh waits for release.
      if(activeCountry==='exandria'&&mapInteractionActive){exandriaNavigationRefreshPending=true;mapStats.deferredExandriaRefreshes++;return;}
      exandriaNavigationRefreshPending=false;
      const result=exandriaCurrentResult(false);if(result)displayParticipation('exandria',result.parameters.participation,result.registered??exandriaRegisteredTotal,result.expected_votes??result.total_votes);updateExandriaDistrictResults(result);renderExandriaSeatSummary(result);const live=document.getElementById('exandria-election-live');live.hidden=!result;
      if(!result){exandriaElectionRegionRows.clear();if(paintMap)renderExandriaElectionMap();renderExandriaProfileResults();return;}
      exandriaElectionRegionRows=new Map(result.regions.map(r=>[r.id,r]));
      const reporting=result.reporting,complete=!reporting||reporting.complete,counted=reporting?.counted_percent??100;
      document.getElementById('exandria-live-status').textContent=complete?'Définitifs':'Provisoires';document.getElementById('exandria-counting-progress').value=counted;
      document.getElementById('exandria-counting-label').textContent=numberFormatter.format(Math.round(counted*100)/100)+' % · '+numberFormatter.format(result.total_votes)+' suffrages'+(reporting?' · '+numberFormatter.format(reporting.counted_units)+' / '+numberFormatter.format(reporting.expected_units)+' territoires':'');
      const root=document.getElementById('exandria-national-results');root.replaceChildren();appendExandriaVotes(root,{...result.national,registered:result.registered,total_votes:result.total_votes});
      const bar=document.getElementById('exandria-national-bar');bar.replaceChildren();if(result.total_votes)exandriaElectionConfig.parties.forEach((p,j)=>html('span',{style:'background:'+p.color+';width:'+result.national.percentages[j]+'%',title:p.name+' · '+result.national.percentages[j].toFixed(2)+' %'},bar));
      document.getElementById('exandria-election-integrity').textContent=(Object.values(result.checks).every(Boolean)?'Totaux cohérents':'Vérification en cours')+' · graine '+result.parameters.seed+' · un seul tirage national';
      document.getElementById('exandria-night-controls').hidden=!exandriaElectionNight||complete;document.getElementById('exandria-night-pause').textContent=exandriaElectionPaused?'Reprendre':'Pause';
      const regionsRoot=document.getElementById('exandria-region-results');regionsRoot.replaceChildren();for(const region of result.regions){const button=html('button',{type:'button',class:'ex-region-result','data-region-id':region.id},regionsRoot),name=html('span',{},button,region.name);if(!region.mapped)html('small',{},name,'Territoire non cartographié');const winner=exandriaElectionConfig.parties.find(p=>p.id===region.winner);html('strong',{},button,winner?winner.short+' · '+Math.max(...region.percentages).toFixed(2)+' %':'En attente');if(region.mapped)button.addEventListener('click',()=>showExandriaRegion(exandriaRegionLookup.get(region.id),{focus:true}));}
      exandriaElectionTooltip.hidden=true;exandriaHoverKey=null;if(paintMap)renderExandriaElectionMap();renderExandriaProfileResults();
    }
    function pauseExandriaElection(paused=true){exandriaElectionPaused=Boolean(paused);if(exandriaElectionTimer!==null){clearTimeout(exandriaElectionTimer);exandriaElectionTimer=null;}document.getElementById('exandria-night-pause').textContent=exandriaElectionPaused?'Reprendre':'Pause';if(!exandriaElectionPaused&&exandriaElectionNight&&!exandriaElectionNight.status().complete)scheduleExandriaElectionTick();return exandriaElectionPaused;}
    function scheduleExandriaElectionTick(){if(exandriaElectionTimer!==null||exandriaElectionPaused||activeCountry!=='exandria'||!exandriaElectionNight||exandriaElectionNight.status().complete)return;exandriaElectionTimer=setTimeout(()=>{exandriaElectionTimer=null;if(exandriaElectionPaused||activeCountry!=='exandria')return;advanceExandriaNight(Math.max(1,Math.round(Number(document.getElementById('exandria-night-speed').value)||1)));refreshExandriaElection();scheduleExandriaElectionTick();},200);}
    function finishExandriaElection(){pauseExandriaElection(true);if(exandriaElectionNight)while(!exandriaElectionNight.status().complete)advanceExandriaNight(1000);refreshExandriaElection();return exandriaCurrentResult(true);}
    let exandriaElectionReady=Promise.resolve(null),exandriaLastStepStart=0;
    function advanceExandriaNight(batches){exandriaLastStepStart=exandriaElectionNight.status().batches;return exandriaElectionNight.step(batches);}
    function runExandriaElection(options={}){exandriaElectionReady=executeExandriaElection(options);return exandriaElectionReady;}
    async function executeExandriaElection(options={}){
      if(exandriaElectionBusy)throw new Error('Un calcul est déjà en cours.');const input={...exandriaSimulationInput(),...options},progressive=options.progressive??document.getElementById('exandria-night-mode').checked;if(options.shares&&!options.scores)input.scores=options.shares;if(!options.pageParameters&&!Object.prototype.hasOwnProperty.call(options,'totalVotes'))input.participation_mode='random';
      const error=document.getElementById('exandria-election-error'),progress=document.getElementById('exandria-election-progress');error.hidden=true;
      if(!options.scores&&!options.shares&&!updateExandriaPoll())throw new Error('Les intentions de vote doivent totaliser 100 %.');
      pauseExandriaElection(true);exandriaElectionBusy=true;const token=++exandriaElectionToken;document.getElementById('exandria-launch-election').disabled=true;document.getElementById('exandria-cancel-election').hidden=false;progress.hidden=false;progress.textContent='Tirage national et répartition des voix…';
      input.affinityStatus=exandriaAffinityStatus(input);
      const iterator=ExandriaElections.simulateSteps(exandriaElectionConfig,exandriaCityData.features,input);
      try{let step;do{if(token!==exandriaElectionToken){iterator.return();return null;}step=iterator.next();if(!step.done){if(step.value?.phase==='participation')displayParticipation('exandria',step.value.participation,step.value.participation.registered,step.value.participation.total_votes);if(step.value?.phase==='region')progress.textContent='Répartition dans les régions · '+step.value.completed+' / '+step.value.total;
            if(!window.EdgarvilleSynchronousElections)await new Promise(resolve=>setTimeout(resolve,0));
          }}while(!step.done);
        if(token!==exandriaElectionToken)return null;
        if(options.pageParameters)step.value.parameters=exElectionCopy(options.pageParameters);
        exandriaLastStepStart=0;
        if(progressive){exandriaElectionNight=ExandriaElections.createNight(step.value);exandriaElectionResult=null;exandriaElectionCityRows.clear();}else{exandriaElectionNight=null;exandriaElectionResult=step.value;exandriaElectionCityRows=new Map(step.value.communes.map(c=>[c.id,c]));}
        document.getElementById('exandria-election-settings').open=false;if(activeCountry==='exandria')setMapPresentation('political');refreshExandriaElection();if(progressive)pauseExandriaElection(activeCountry!=='exandria');return exandriaCurrentResult(false);
      }catch(e){if(token===exandriaElectionToken){error.textContent=e.message;error.hidden=false;}throw e;
      }finally{if(token===exandriaElectionToken){exandriaElectionBusy=false;progress.hidden=true;document.getElementById('exandria-cancel-election').hidden=true;updateExandriaPoll();}}
    }
    document.getElementById('exandria-election-form').addEventListener('submit',event=>{event.preventDefault();runExandriaElection().catch(e=>{document.getElementById('exandria-election-error').textContent=e.message;document.getElementById('exandria-election-error').hidden=false;});});
    document.getElementById('exandria-cancel-election').addEventListener('click',()=>{exandriaElectionToken++;exandriaElectionBusy=false;document.getElementById('exandria-election-progress').hidden=true;document.getElementById('exandria-cancel-election').hidden=true;updateExandriaPoll();});
    document.getElementById('exandria-night-pause').addEventListener('click',()=>pauseExandriaElection(!exandriaElectionPaused));document.getElementById('exandria-night-finish').addEventListener('click',finishExandriaElection);
    document.getElementById('exandria-reset-affinities').addEventListener('click',()=>{for(const [lookup,reference]of [[exandriaRegionAffinityInputs,exandriaElectionConfig.region_model.affinities],[exandriaZoneAffinityInputs,exandriaElectionConfig.geographic_model.affinities]])for(const [key,input]of lookup){const [party,category]=key.split('|');input.value=reference[party][category];}updateExandriaPoll();});
    document.getElementById('exandria-export-results').addEventListener('click',()=>{const result=exandriaCurrentResult(true);if(result)download('exandria-resultats.json',JSON.stringify({...result,parties:exandriaElectionConfig.parties},null,2),'application/json;charset=utf-8');});
    function exandriaCommuneUnderPoint(regionId,x,y){const cache=exandriaMeshCache.get(regionId);if(!cache)return null;for(const cell of cache.cellGrid.get(Math.floor(x/40)+':'+Math.floor(y/40))||[]){const [l,t,r,b]=cell[2];if(x>=l&&x<=r&&y>=t&&y<=b&&exandriaCellContains(cell,x,y))return exandriaCityLookup.get(cell[0]);}return null;}
    let exandriaTooltipBox=null;
    function exandriaTooltipSeatInfo(row){
      const counts=row.total_seats??row.list_seats;if(!Array.isArray(counts))return null;
      const status=row.seat_status??(row.reporting?.pending?'pending':row.reporting&&!row.reporting.complete?'provisional':'final'),district=row.seat_rule==='absolute_majority_else_dhondt',proportional=!Array.isArray(row.total_seats)&&!row.absolute_majority_sweep;
      return {counts,status,proportional,label:(district?'Sièges du district':proportional?'Sièges proportionnels':'Total des sièges')+' '+(status==='pending'?'en attente':status==='final'?'définitifs':'provisoires')};
    }
    function appendExandriaTooltipMiniMap(parent,feature,row,level){
      const [x0,y0,x1,y1]=featureBounds(feature.geometry),pad=Math.max(Math.max(x1-x0,y1-y0)*.12,.08);
      const mini=el('svg',{class:'tooltip-map',role:'img','aria-label':'Carte de '+feature.properties.name,viewBox:`${x0-pad} ${y0-pad} ${x1-x0+2*pad} ${y1-y0+2*pad}`},parent);
      el('title',{},mini).textContent=feature.properties.name;
      el('path',{d:Object.values(tracedOutlineRenderData.paths.regions).join(''),fill:'#e2e9e0',stroke:'#bdcdbd','stroke-width':.6,'vector-effect':'non-scaling-stroke','fill-rule':'evenodd'},mini);
      const regional=level==='regions',path=regional?tracedOutlineRenderData.paths.regions[feature.id]:exandriaDistrictRender.paths[feature.id];
      el('path',{d:path,fill:exandriaVoteTint(row),'fill-rule':'evenodd','clip-path':'url(#exandria-land-outline-clip)','data-territory-preview':feature.id},mini);
      el('path',{d:regional?path:exandriaDistrictRender.selected_borders[feature.id],fill:'none',stroke:'#59745c','stroke-width':1,'vector-effect':'non-scaling-stroke'},mini);
      for(const lake of neighbors.filter(f=>f.properties.layer==='foreign_lakes'&&f.properties.country_id==='exandria'))el('path',{d:tracedOutlineRenderData.paths.lakes[lake.id]??polygonPath(lake.geometry),fill:lake.properties.fill,stroke:'none'},mini);
    }
    function renderExandriaVoteTooltip(feature,row,level){
      const key=[level,feature.id,row?.total_votes,row?.votes?.join(','),row?.list_seats?.join(','),row?.seat_status,row?.reporting?.complete,row?.reporting?.counted_percent].join('|');
      if(exandriaHoverKey!==key){
        exandriaHoverKey=key;exandriaTooltipBox=null;exandriaElectionTooltip.replaceChildren();exandriaElectionTooltip.setAttribute('data-territory-id',feature.id);exandriaElectionTooltip.setAttribute('data-territory-level',level);
        const p=feature.properties,title=level==='districts'?'District '+p.number+' — '+p.name:p.name;html('h4',{},exandriaElectionTooltip,title);
        let meta='';
        if(level==='communes')meta=[exandriaRegionLookup.get(p.region_id)?.properties.name,exandriaRuralityNames[p.rurality_stage]].filter(Boolean).join(' · ');
        else if(level==='regions')meta=numberFormatter.format(row?.commune_count??exandriaCitiesByRegion.get(feature.id)?.length??0)+' communes · '+numberFormatter.format(p.population)+' habitants';
        else if(level==='districts')meta=[exandriaRegionLookup.get(p.primary_region_id)?.properties.name,ExandriaSeats.districtSeatCount(feature.id,exandriaElectionConfig.seat_model)+' sièges · majorité absolue / d’Hondt',numberFormatter.format(p.population)+' habitants'].filter(Boolean).join(' · ');
        else meta=p.seat_method||'';
        if(Number.isSafeInteger(p.registered))meta+=(meta?' · ':'')+numberFormatter.format(p.registered)+' inscrits';
        if(meta)html('div',{class:'tooltip-meta'},exandriaElectionTooltip,meta);
        if(level==='regions'||level==='districts')appendExandriaTooltipMiniMap(exandriaElectionTooltip,feature,row,level);
        appendExandriaVotes(exandriaElectionTooltip,row,{short:true});
      }
      exandriaElectionTooltip.hidden=false;
    }
    function positionExandriaVoteTooltip(event){
      if(!exandriaTooltipBox)exandriaTooltipBox={rect:viewport.getBoundingClientRect(),w:exandriaElectionTooltip.offsetWidth||320,h:exandriaElectionTooltip.offsetHeight||510};
      const {rect,w,h}=exandriaTooltipBox,x=Math.max(rect.left+8,Math.min((event.clientX??rect.left+86)+17,rect.left+rect.width-w-8)),y=Math.max(rect.top+8,Math.min((event.clientY??rect.top+70)+12,rect.top+rect.height-h-8));
      setMapAttribute(exandriaElectionTooltip,'style',`left:0;top:0;transform:translate3d(${x}px,${y}px,0)`);
    }
    function showExandriaElectionTooltip(event){
      if(activeCountry!=='exandria'||mapPresentation!=='political'||!exandriaHasElection()||mapInteractionActive||pointers.size){exandriaElectionTooltip.hidden=true;return;}
      const now=Date.now();if(now-exandriaHoverTime<50)return;exandriaHoverTime=now;
      const hit=wrappedTarget(event),district=targetExandriaDistrict(hit);let city=targetExandriaCity(hit),region=targetExandriaRegion(hit);
      if(!city&&scale>=5&&(region||district)){
        const rect=viewport.getBoundingClientRect(),x=canonicalX((event.clientX-rect.left-tx)/scale),y=(event.clientY-rect.top-ty)/scale,regionIds=region?[region.id]:Object.keys(district.properties.region_populations);
        for(const id of regionIds){city=exandriaCommuneUnderPoint(id,x,y);if(city)break;}
      }
      if(city)renderExandriaVoteTooltip(city,exandriaVoteRow(city.id),'communes');
      else if(district){showExandriaDistrictTooltip(event);return;}
      else if(region)renderExandriaVoteTooltip(region,exandriaElectionRegionRows.get(region.id),'regions');
      else{exandriaElectionTooltip.hidden=true;return;}
      positionExandriaVoteTooltip(event);
    }

    svg.addEventListener('pointermove',showExandriaElectionTooltip);svg.addEventListener('pointerleave',()=>{exandriaElectionTooltip.hidden=true;exandriaHoverKey=null;});svg.addEventListener('pointerdown',()=>{exandriaElectionTooltip.hidden=true;});
    viewport.addEventListener('wheel',()=>{if(!exandriaElectionTooltip.hidden)exandriaElectionTooltip.hidden=true;exandriaHoverKey=null;},{passive:true});viewport.addEventListener('keydown',()=>{exandriaElectionTooltip.hidden=true;});
    function setExandriaAffinities({regionAffinities,affinities}={}){for(const [lookup,values]of [[exandriaRegionAffinityInputs,regionAffinities],[exandriaZoneAffinityInputs,affinities]])if(values)for(const [party,row]of Object.entries(values))for(const [category,value]of Object.entries(row)){const input=lookup.get(party+'|'+category);if(!input||!Number.isFinite(value)||value<=0)throw new Error('Coefficient territorial invalide.');}
      for(const [lookup,values]of [[exandriaRegionAffinityInputs,regionAffinities],[exandriaZoneAffinityInputs,affinities]])if(values)for(const [party,row]of Object.entries(values))for(const [category,value]of Object.entries(row))lookup.get(party+'|'+category).value=value;updateExandriaPoll();return exandriaSimulationInput();}
    window.ExandriaSimulator=Object.freeze({get config(){return exElectionCopy(exandriaElectionConfig);},get busy(){return exandriaElectionBusy;},get result(){const result=exandriaCurrentResult(true);return result?exElectionCopy(result):null;},get status(){return exandriaElectionNight?.status()??null;},get paused(){return exandriaElectionPaused;},run:runExandriaElection,pause:pauseExandriaElection,step(batches=1){pauseExandriaElection(true);if(exandriaElectionNight)advanceExandriaNight(batches);refreshExandriaElection();return exandriaElectionNight?.status()??null;},finish:finishExandriaElection,open:setExandriaSimulationOpen,setAffinities:setExandriaAffinities});

    const exandriaDistrictData=window.MapPageData.exandriaDistrictData;
    const exandriaDistrictRender=window.MapPageData.exandriaDistrictRender;
    const exandriaDistrictLookup=new Map(exandriaDistrictData.features.map(f=>[f.id,f]));
    const exandriaDistrictLayer=el('g',{'data-exandria-district-layer':'true','clip-path':'url(#exandria-land-outline-clip)'},exandriaRegionLayer),exandriaDistrictShapes=new Map(),exandriaDistrictLabels=[],exandriaElectionDistrictRows=new Map();
    let exandriaDistrictView=true,selectedExandriaDistrictId=null;
    for(const district of exandriaDistrictData.features){
      const path=el('path',{d:exandriaDistrictRender.paths[district.id],fill:'transparent',stroke:'none',class:'exandria-district-shape','pointer-events':'fill','data-exandria-district-id':district.id,role:'button',tabindex:0,'aria-label':district.properties.name+' · district '+district.properties.number,'aria-controls':'exandria-region-card','aria-expanded':'false'},exandriaDistrictLayer);
      el('title',{},path).textContent='District '+district.properties.number+' · '+district.properties.name+' · '+numberFormatter.format(district.properties.population)+' habitants';exandriaDistrictShapes.set(district.id,path);
      path.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();event.stopPropagation();showExandriaDistrict(district,{focus:true});}});path.addEventListener('click',event=>{if(event.detail===0)showExandriaDistrict(district,{focus:true});});
    }
    el('path',{d:exandriaDistrictRender.borders,fill:'none',stroke:'#607867','stroke-width':.85,'stroke-linecap':'round','stroke-linejoin':'round','vector-effect':'non-scaling-stroke','pointer-events':'none','data-exandria-district-borders':'true'},exandriaDistrictLayer);
    const exandriaSelectedDistrictBorder=el('path',{fill:'none',stroke:'#264c37','stroke-width':1.9,'stroke-linecap':'round','stroke-linejoin':'round','vector-effect':'non-scaling-stroke','pointer-events':'none',display:'none'},exandriaDistrictLayer);
    for(const district of exandriaDistrictData.features){const [x,y]=project(district.properties.label_position),label=el('text',{x,y,class:'exandria-district-label','text-anchor':'middle','dominant-baseline':'central','pointer-events':'none','data-exandria-district-number':district.properties.number},exandriaDistrictLayer);label.textContent=district.properties.number;exandriaDistrictLabels.push({district,label,x,y});}
    function targetExandriaDistrict(target){if(activeCountry!=='exandria'||countryMode||!exandriaDistrictView)return null;for(let node=target;node&&node!==world;node=node.parentElement){const id=node.getAttribute?.('data-exandria-district-id');if(id)return exandriaDistrictLookup.get(id)||null;}return null;}
    function exandriaDistrictVoteRow(id){return exandriaElectionNight?exandriaElectionNight.district?.(id):exandriaElectionDistrictRows.get(id)||null;}
    function updateExandriaDistrictResults(result){exandriaElectionDistrictRows.clear();for(const row of result?.districts||[])exandriaElectionDistrictRows.set(row.id,row);}
    function clearExandriaDistrictSelection(){selectedExandriaDistrictId=null;for(const node of exandriaDistrictShapes.values())node.setAttribute('aria-expanded','false');setMapAttribute(exandriaSelectedDistrictBorder,'display','none');}
    function renderExandriaDistricts(){
      const enabled=activeCountry==='exandria'&&!countryMode&&exandriaDistrictView;setMapAttribute(exandriaDistrictLayer,'display',enabled?'inline':'none');setMapAttribute(exandriaDistrictLayer,'aria-hidden',String(!enabled));
      document.getElementById('exandria-layer-picker').hidden=activeCountry!=='exandria';document.body.setAttribute('data-exandria-level',countryMode?'countries':exandriaDistrictView?'districts':'regions');
      if(activeCountry==='exandria')document.getElementById('country-mode-note').textContent='Empire d’Exandria · '+(mapPresentation==='geography'?'Géographie':'Politique')+' · '+(countryMode?'Pays':exandriaDistrictView?'173 districts':'14 régions')+' · 32 543 communes';
      const colored=enabled&&mapPresentation==='political'&&exandriaHasElection()&&scale<5;
      for(const [id,path]of exandriaDistrictShapes)setMapAttribute(path,'fill',colored?exandriaVoteTint(exandriaDistrictVoteRow(id)):'transparent');
      const boxes=[];for(const record of exandriaDistrictLabels){const {district,label,x,y}=record,special=district.properties.number===173,sx=screenX(x),sy=y*scale+ty,selected=district.id===selectedExandriaDistrictId;
        const box={x:sx-12,y:sy-8,w:24,h:16},shown=enabled&&(scale>=.6||special||selected)&&sx>=12&&sx<=width-12&&sy>=12&&sy<=height-24&&(special||selected||!boxes.some(b=>box.x<b.x+b.w&&box.x+box.w>b.x&&box.y<b.y+b.h&&box.y+box.h>b.y));
        setMapAttribute(label,'display',shown?'inline':'none');if(shown){boxes.push(box);setMapAttribute(label,'font-size',(special?12:10)/scale);setMapAttribute(label,'stroke-width',3/scale);setMapAttribute(label,'fill',special?'#8a4d17':'#3e5a48');}
      }
      setMapAttribute(exandriaSelectedDistrictBorder,'display',enabled&&selectedExandriaDistrictId?'inline':'none');
      if(selectedExandriaDistrictId)setMapAttribute(exandriaSelectedDistrictBorder,'d',exandriaDistrictRender.selected_borders[selectedExandriaDistrictId]);
      renderExandriaSeatMarkers();
    }
    function setExandriaDistrictView(value){countryMode=false;exandriaDistrictView=Boolean(value);syncMapLevel();commitMapView();return exandriaDistrictView;}
    document.getElementById('exandria-level-countries').addEventListener('click',()=>setCountryMode());
    document.getElementById('exandria-level-districts').addEventListener('click',()=>setExandriaDistrictView(true));document.getElementById('exandria-level-regions').addEventListener('click',()=>setExandriaDistrictView(false));
    function showExandriaDistrict(district,{focus=false}={}){
      if(activeCountry!=='exandria'||!district)return false;closeExandriaRegion();selectedExandriaDistrictId=district.id;setExandriaDistrictView(true);
      for(const [id,node]of exandriaDistrictShapes)node.setAttribute('aria-expanded',String(id===district.id));
      const p=district.properties;document.getElementById('exandria-region-card-number').textContent='Empire d’Exandria · District '+p.number+(p.special_urban_district?' · Couronne urbaine d’Analema':'');exandriaRegionCardName.textContent=p.name;document.getElementById('exandria-region-card-population').textContent=numberFormatter.format(p.population);document.getElementById('exandria-population-unit').textContent='habitants · '+ExandriaSeats.districtSeatCount(district.id,exandriaElectionConfig.seat_model)+' sièges';renderExandriaRegistered(p.registered);
      document.getElementById('exandria-region-card-city-count').textContent=numberFormatter.format(p.commune_count)+' communes'+(p.land_component_count>1?' · '+p.land_component_count+' masses terrestres':' · Continuité terrestre');
      document.getElementById('exandria-region-card-cities').textContent=(p.special_urban_district?'Analema et toutes les communes urbaines qui lui sont reliées.':('Écart à la population moyenne : '+(p.population_deviation_percent>=0?'+':'')+p.population_deviation_percent.toFixed(2)+' %. '))+'Pôle principal : '+p.capital_city_name+'.';document.getElementById('exandria-city-parent-region').hidden=true;
      const [x0,y0,x1,y1]=featureBounds(district.geometry),span=Math.max(x1-x0,y1-y0),pad=Math.max(span*.1,1);exandriaRegionCardMap.setAttribute('viewBox',`${x0-pad} ${y0-pad} ${x1-x0+2*pad} ${y1-y0+2*pad}`);exandriaRegionCardMap.setAttribute('aria-label','Carte du district '+p.number+' — '+p.name);exandriaRegionCardMap.replaceChildren();el('title',{},exandriaRegionCardMap).textContent=p.name;
      for(const feature of neighbors.filter(f=>f.properties.layer==='foreign_countries'))el('path',{d:exandriaDisplayPath(feature),fill:feature.id==='exandria'?'#e1e8df':'#e5e8e4',stroke:'#c4d0c4','stroke-width':.5,'vector-effect':'non-scaling-stroke'},exandriaRegionCardMap);
      el('path',{d:exandriaDistrictRender.paths[district.id],fill:p.special_urban_district?'#edcd96':'#bdd7c4','fill-rule':'evenodd','clip-path':'url(#exandria-land-outline-clip)','data-district-preview':district.id},exandriaRegionCardMap);
      el('path',{d:exandriaDistrictRender.selected_borders[district.id],fill:'none',stroke:'#47705a','stroke-width':1.2,'vector-effect':'non-scaling-stroke'},exandriaRegionCardMap);for(const lake of neighbors.filter(f=>f.properties.layer==='foreign_lakes'&&f.properties.country_id==='exandria'))el('path',{d:exandriaDisplayPath(lake),fill:lake.properties.fill,stroke:'none'},exandriaRegionCardMap);
      exandriaRegionCard.hidden=false;renderExandriaProfileResults();positionExandriaSeatMarkers();if(focus)exandriaRegionCardName.focus({preventScroll:true});return true;
    }
    function showExandriaDistrictTooltip(event){
      const district=targetExandriaDistrict(event.target);if(!district||mapPresentation!=='political'||!exandriaHasElection()||mapInteractionActive||pointers.size){exandriaElectionTooltip.hidden=true;return;}
      renderExandriaVoteTooltip(district,exandriaDistrictVoteRow(district.id),'districts');positionExandriaVoteTooltip(event);
    }

    const exandriaSeatOverlay=document.getElementById('exandria-seat-overlay');viewport.append(exandriaSeatOverlay);
    const exandriaSeatLeaderLayer=el('g',{'pointer-events':'none'},exandriaSeatOverlay),exandriaSeatDistrictLayer=el('g',{},exandriaSeatOverlay),exandriaSeatNationalLayer=el('g',{'data-exandria-seat-block':'national50',role:'img',tabindex:0,'pointer-events':'all'},exandriaSeatOverlay);
    const exandriaSeatRecords=new Map(),exandriaSeatNationalCircles=[];
    let exandriaSeatLayoutKey='',exandriaSeatLayoutFactor=1,exandriaSeatVisibleCount=0,exandriaSeatNavigationCamera=null;
    const exandriaSeatOffsets=[];for(let x=-18;x<=18;x++)for(let y=-18;y<=18;y++)exandriaSeatOffsets.push([x*12,y*12]);exandriaSeatOffsets.sort((a,b)=>a[0]*a[0]+a[1]*a[1]-b[0]*b[0]-b[1]*b[1]||a[1]-b[1]||a[0]-b[0]);
    function exandriaSeatParties(counts,count){const slots=[];for(const id of exandriaElectionConfig.hemicycle_order){const j=exandriaElectionConfig.parties.findIndex(p=>p.id===id);for(let n=0;n<(counts?.[j]||0);n++)slots.push(exandriaElectionConfig.parties[j]);}while(slots.length<count)slots.push(null);return slots;}
    function paintExandriaSeatCircles(circles,counts,label,status){const slots=exandriaSeatParties(counts,circles.length);for(let i=0;i<circles.length;i++){const party=slots[i],circle=circles[i];setMapAttribute(circle,'fill',party?.color||'#d9dfd8');setMapAttribute(circle,'data-party-id',party?.id||'unassigned');setMapAttribute(circle,'data-seat-status',status);circle.querySelector('title').textContent=party?label+' · '+party.name+' · '+(status==='final'?'siège définitif':'siège provisoire'):label+' · siège en attente';}}
    for(const district of exandriaDistrictData.features){const count=ExandriaSeats.districtSeatCount(district.id,exandriaElectionConfig.seat_model),group=el('g',{'data-exandria-seat-district':district.id,'data-exandria-district-id':district.id,role:'button',tabindex:0,'pointer-events':'all','aria-controls':'exandria-region-card'},exandriaSeatDistrictLayer),leader=el('path',{fill:'none',stroke:'#607467','stroke-width':.75,opacity:.28,'stroke-linecap':'round','vector-effect':'non-scaling-stroke','pointer-events':'none'},exandriaSeatLeaderLayer),glyph=el('g',{class:'exandria-seat-glyph'},group),label=el('text',{'text-anchor':'middle','font-family':'Inter,system-ui,sans-serif','font-size':9,'font-weight':600,fill:'#365340',stroke:'#fbfcfa','stroke-width':2,'paint-order':'stroke',y:-10,'pointer-events':'none'},glyph),circles=[];
      label.textContent=district.properties.number;const columns=Math.ceil(Math.sqrt(count));for(let i=0;i<count;i++){const remaining=Math.min(columns,count-Math.floor(i/columns)*columns),circle=el('circle',{cx:(i%columns-(remaining-1)/2)*11.5,cy:(Math.floor(i/columns)-.5)*11.5,r:4.2,stroke:'#202824','stroke-width':.8},glyph);el('title',{},circle);circles.push(circle);}
      group.addEventListener('click',event=>{event.stopPropagation();showExandriaDistrict(district,{focus:true});});group.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();event.stopPropagation();showExandriaDistrict(district,{focus:true});}});group.addEventListener('pointermove',showExandriaDistrictTooltip);group.addEventListener('pointerleave',()=>{exandriaElectionTooltip.hidden=true;exandriaHoverKey=null;});group.addEventListener('pointerdown',()=>{exandriaElectionTooltip.hidden=true;});
      exandriaSeatRecords.set(district.id,{district,group,leader,label,circles,anchor:project(district.properties.label_position),count,dx:0,dy:0,factor:1,paintKey:''});
    }
    el('rect',{x:-73,y:-60,width:146,height:120,rx:8,fill:'#fbfcfaed',stroke:'#d0dbd0','stroke-width':.7},exandriaSeatNationalLayer);
    el('text',{x:0,y:-39,'text-anchor':'middle','font-family':'Inter,system-ui,sans-serif','font-size':11,'font-weight':600,fill:'#30483b','pointer-events':'none'},exandriaSeatNationalLayer).textContent='Liste nationale';
    el('text',{x:0,y:-23,'text-anchor':'middle','font-family':'Inter,system-ui,sans-serif','font-size':9,fill:'#65776c','pointer-events':'none'},exandriaSeatNationalLayer).textContent='50 sièges · d’Hondt';
    for(let i=0;i<50;i++){const circle=el('circle',{cx:(i%10-4.5)*11.5,cy:-4+Math.floor(i/10)*11.5,r:4.2,stroke:'#202824','stroke-width':.8},exandriaSeatNationalLayer);el('title',{},circle);exandriaSeatNationalCircles.push(circle);}
    function showExandriaNationalSeatTooltip(event){
      const result=exandriaCurrentResult(false);if(activeCountry!=='exandria'||mapPresentation!=='political'||!result||mapInteractionActive||pointers.size){exandriaElectionTooltip.hidden=true;return;}
      const row={...result.national,registered:result.registered,total_votes:result.total_votes,total_seats:undefined,list_seats:result.seats.national50,list_seat_count:50,seat_status:result.seats.status,reporting:result.reporting};
      renderExandriaVoteTooltip({id:'exandria-national50',properties:{name:'Liste nationale · 50 sièges',seat_method:'50 sièges à la méthode d’Hondt'}},row,'proportional_blocks');positionExandriaVoteTooltip(event);
    }
    exandriaSeatNationalLayer.addEventListener('pointermove',showExandriaNationalSeatTooltip);exandriaSeatNationalLayer.addEventListener('pointerleave',()=>{exandriaElectionTooltip.hidden=true;});
    function exandriaSeatObstacles(){const obstacles=[{x:width-48,y:84,w:56,h:132}],national={x:86,y:82,w:146,h:120};
      if(!exandriaRegionCard.hidden&&width>=700){const rect=exandriaRegionCard.getBoundingClientRect(),view=viewport.getBoundingClientRect();const reasonable=rect.width>0&&rect.width<400,box=reasonable?{x:rect.left-view.left+rect.width/2,y:rect.top-view.top+rect.height/2,w:rect.width+10,h:rect.height+10}:{x:187,y:height-62-Math.min(540,height-90)/2,w:330,h:Math.min(540,height-90)};obstacles.push(box);if(Math.abs(national.x-box.x)<(national.w+box.w)/2+10&&Math.abs(national.y-box.y)<(national.h+box.h)/2+10)national.x=Math.max(86,width-160);}
      obstacles.push(national);return {obstacles,national};
    }
    function packExandriaSeatGroups(items,obstacles){
      const gap=5,size=32,overlap=(a,b)=>Math.abs(a.x-b.x)<(a.w+b.w)/2+gap&&Math.abs(a.y-b.y)<(a.h+b.h)/2+gap;
      for(const factor of [1,.85,.7,.55,.4]){const bins=new Map(),placed=[];function cells(box,pad,fn){for(let x=Math.floor((box.x-box.w/2-pad)/size);x<=Math.floor((box.x+box.w/2+pad)/size);x++)for(let y=Math.floor((box.y-box.h/2-pad)/size);y<=Math.floor((box.y+box.h/2+pad)/size);y++)fn(x+':'+y);}function put(box){cells(box,0,key=>{if(!bins.has(key))bins.set(key,[]);bins.get(key).push(box);});}function collides(box){let hit=false;cells(box,gap,key=>{if(!hit)for(const other of bins.get(key)||[])if(overlap(box,other)){hit=true;break;}});return hit;}obstacles.forEach(put);
        for(const item of items){const w=item.w*factor,h=item.h*factor,left=10+w/2,right=width-10-w/2,top=10+h/2,bottom=height-56-h/2;if(right<left||bottom<top)break;const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));let best=null;
          for(const [dx,dy]of exandriaSeatOffsets){const box={...item,x:clamp(item.anchorX+dx,left,right),y:clamp(item.anchorY+dy,top,bottom),w,h,factor};if(!collides(box)){best=box;break;}}
          if(!best){const candidates=[];for(let x=left;x<=right;x+=28*factor+gap)for(let y=top;y<=bottom;y+=36*factor+gap)candidates.push([x,y]);candidates.sort((a,b)=>(a[0]-item.anchorX)**2+(a[1]-item.anchorY)**2-(b[0]-item.anchorX)**2-(b[1]-item.anchorY)**2);for(const [x,y]of candidates){const box={...item,x,y,w,h,factor};if(!collides(box)){best=box;break;}}}
          if(!best)break;placed.push(best);put(best);
        }
        if(placed.length===items.length){exandriaSeatLayoutFactor=factor;return placed;}
      }
      return [];
    }
    function positionExandriaSeatMarkers(){
      const enabled=activeCountry==='exandria'&&mapPresentation==='political';if(!enabled)return;
      if(mapInteractionActive&&exandriaSeatNavigationCamera){
        const base=exandriaSeatNavigationCamera,ratio=scale/base.scale,transform=`matrix(${ratio} 0 0 ${ratio} ${tx-base.tx*ratio} ${ty-base.ty*ratio})`;
        setMapAttribute(exandriaSeatDistrictLayer,'transform',transform);setMapAttribute(exandriaSeatLeaderLayer,'transform',transform);
        setMapAttribute(exandriaSeatDistrictLayer,'style','--exandria-navigation-inverse:'+1/ratio);mapStats.seatNavigationFrames++;return;
      }
      setMapAttribute(exandriaSeatDistrictLayer,'transform','matrix(1 0 0 1 0 0)');setMapAttribute(exandriaSeatLeaderLayer,'transform','matrix(1 0 0 1 0 0)');setMapAttribute(exandriaSeatDistrictLayer,'style','--exandria-navigation-inverse:1');exandriaSeatNavigationCamera={scale,tx,ty};
      const {obstacles,national}=exandriaSeatObstacles();setMapAttribute(exandriaSeatOverlay,'viewBox',`0 0 ${width} ${height}`);setMapAttribute(exandriaSeatNationalLayer,'transform',`translate(${national.x} ${national.y})`);
      const items=[];for(const [id,record]of exandriaSeatRecords){const anchorX=screenX(record.anchor[0]),anchorY=record.anchor[1]*scale+ty,shown=exandriaDistrictView&&anchorX>=-6&&anchorX<=width+6&&anchorY>=-6&&anchorY<=height+6;setMapAttribute(record.group,'display',shown?'inline':'none');if(!shown){setMapAttribute(record.leader,'display','none');continue;}const named=scale>=.6||record.district.properties.number===173||id===selectedExandriaDistrictId;setMapAttribute(record.label,'display',named?'inline':'none');for(const circle of record.circles){const row=record.circles.indexOf(circle);setMapAttribute(circle,'cy',(Math.floor(row/Math.ceil(Math.sqrt(record.count)))-.5)*11.5+(named?6:0));}items.push({id,anchorX,anchorY,w:record.count===5?33:22,h:named?36:22,priority:id===selectedExandriaDistrictId?0:record.district.properties.number===173?1:2});}
      exandriaSeatVisibleCount=items.length;const key=[scale,tx,ty,width,height,exandriaRegionCard.hidden,selectedExandriaDistrictId,exandriaDistrictView,...obstacles.map(o=>[o.x,o.y,o.w,o.h].join(','))].join('|');
      if(key===exandriaSeatLayoutKey)return;exandriaSeatLayoutKey=key;items.sort((a,b)=>a.priority-b.priority||a.anchorY-b.anchorY||a.anchorX-b.anchorX||a.id.localeCompare(b.id));
      const placed=packExandriaSeatGroups(items,obstacles);for(const item of placed){const record=exandriaSeatRecords.get(item.id),dx=item.x-item.anchorX,dy=item.y-item.anchorY;record.dx=dx;record.dy=dy;record.factor=item.factor;setMapAttribute(record.group,'transform',`translate(${item.x} ${item.y}) scale(${item.factor})`);for(const [name,value]of Object.entries({x:item.x,y:item.y,w:item.w,h:item.h,anchorX:item.anchorX,anchorY:item.anchorY}))setMapAttribute(record.group,'data-box-'+name.toLowerCase(),value);const ratio=Math.min(dx?item.w/2/Math.abs(dx):Infinity,dy?item.h/2/Math.abs(dy):Infinity),displaced=ratio<1&&Math.hypot(dx,dy)>4;setMapAttribute(record.leader,'display',displaced?'inline':'none');if(displaced)setMapAttribute(record.leader,'d',`M${item.anchorX} ${item.anchorY}L${item.x-dx*ratio} ${item.y-dy*ratio}`);}
    }
    function renderExandriaSeatMarkers(){
      const visible=activeCountry==='exandria'&&!countryMode&&mapPresentation==='political';setMapAttribute(exandriaSeatOverlay,'display',visible?'inline':'none');setMapAttribute(exandriaSeatOverlay,'aria-hidden',String(!visible));document.body.setAttribute('data-exandria-seat-circles',visible&&exandriaDistrictView?'visible':'hidden');if(!visible)return;
      const result=exandriaCurrentResult(false);for(const [id,record]of exandriaSeatRecords){const row=exandriaDistrictVoteRow(id),status=row?.seat_status||'pending',counts=row?.list_seats,key=status+':'+(counts||[]).join(',');if(key!==record.paintKey){record.paintKey=key;paintExandriaSeatCircles(record.circles,counts,'District '+record.district.properties.number,status);record.group.setAttribute('aria-label','District '+record.district.properties.number+' · '+record.count+' sièges · '+(status==='final'?'définitifs':status==='provisional'?'provisoires':'en attente'));}setMapAttribute(record.group,'aria-expanded',String(id===selectedExandriaDistrictId));}
      paintExandriaSeatCircles(exandriaSeatNationalCircles,result?.seats?.national50,'Liste nationale',result?.seats?.status||'pending');setMapAttribute(exandriaSeatNationalLayer,'aria-label','Liste nationale · 50 sièges · '+(result?.seats?.status==='final'?'définitifs':result?.total_votes?'provisoires':'en attente'));positionExandriaSeatMarkers();
    }
    function appendExandriaSeatBadge(parent,row,index){const counts=row.total_seats??row.list_seats;if(!Array.isArray(counts))return;const count=counts[index]||0,status=row.seat_status??(row.reporting?.complete?'final':'provisional');html('span',{class:'vote-row-seats','data-seat-count':count,'data-seat-status':status,title:count+' siège'+(count===1?'':'s')+' '+(status==='final'?'définitifs':status==='pending'?'en attente':'provisoires'),'aria-label':count+' sièges'},parent,numberFormatter.format(count));}
    const exandriaParliamentNodes=[];
    let exandriaParliamentKey=null;
    function renderExandriaParliament(result){
      if(window.codexLive&&result?.seats?.status==='final')rememberElection('exandria',exandriaElectionConfig,exandriaElectionConfig.parties,result.seats);
      const chart=document.getElementById('exandria-parliament-chart'),leader=document.getElementById('exandria-leading-party'),seats=result?.seats,geometry=exandriaElectionConfig.hemicycle;
      if(!seats){chart.replaceChildren();exandriaParliamentNodes.length=0;exandriaParliamentKey=null;leader.textContent='';return;}
      const counts=seats.total,key=counts.join(',')+'|'+seats.status;if(key===exandriaParliamentKey)return;exandriaParliamentKey=key;
      if(!exandriaParliamentNodes.length){
        chart.replaceChildren();el('title',{},chart).textContent='Assemblée d’Exandria · 721 sièges';el('desc',{},chart).textContent='Majorité absolue : 361 sièges. Les sièges en attente restent gris ; les couleurs suivent les seuls résultats dépouillés.';
        for(const [index,[x,y]]of geometry.seats.entries()){
          const circle=el('circle',{cx:(geometry.margin+geometry.canvas_size*x).toFixed(2),cy:(geometry.margin+geometry.canvas_size*(1-y)).toFixed(2),r:(geometry.radius*geometry.canvas_size).toFixed(2),fill:'#d9dfd8','data-seat-index':index,'data-party-id':'unassigned','data-seat-status':'pending'},chart),title=el('title',{},circle);
          exandriaParliamentNodes.push({circle,title});
        }
        el('text',{x:geometry.width/2,y:173,'text-anchor':'middle','font-family':'Georgia,serif','font-size':30,fill:'#294934'},chart).textContent=String(exandriaElectionConfig.assembly_size);
      }
      let index=0;
      for(const id of exandriaElectionConfig.hemicycle_order){
        const j=exandriaElectionConfig.parties.findIndex(p=>p.id===id),party=exandriaElectionConfig.parties[j],count=counts[j]||0;
        for(let n=0;n<count;n++){
          const {circle,title}=exandriaParliamentNodes[index++];setMapAttribute(circle,'fill',party.color);setMapAttribute(circle,'data-party-id',party.id);setMapAttribute(circle,'data-seat-status',seats.status);
          title.textContent=party.name+' · '+numberFormatter.format(count)+' siège'+(count===1?'':'s')+' · '+(seats.status==='final'?(count===1?'définitif':'définitifs'):(count===1?'provisoire':'provisoires'));
        }
      }
      while(index<exandriaParliamentNodes.length){const {circle,title}=exandriaParliamentNodes[index++];setMapAttribute(circle,'fill','#d9dfd8');setMapAttribute(circle,'data-party-id','unassigned');setMapAttribute(circle,'data-seat-status','pending');title.textContent='Siège non attribué · en attente des résultats';}
      chart.setAttribute('aria-label','Assemblée d’Exandria : '+numberFormatter.format(seats.total_count)+' sièges attribués sur 721 · '+(seats.status==='final'?'résultats définitifs':seats.status==='pending'?'en attente du dépouillement':'résultats provisoires'));
      if(!seats.total_count){leader.textContent='En attente du dépouillement.';return;}
      const top=counts.map((_,j)=>j).sort((a,b)=>counts[b]-counts[a]||a-b)[0],party=exandriaElectionConfig.parties[top],needed=Math.max(0,exandriaElectionConfig.majority-counts[top]);
      leader.textContent=party.short+' · '+numberFormatter.format(counts[top])+' sièges · '+(needed?numberFormatter.format(needed)+' siège'+(needed===1?'':'s')+' pour atteindre la majorité absolue':'Majorité absolue atteinte')+(seats.status==='final'?'':' · provisoire');
    }

    function renderExandriaSeatSummary(result){const section=document.getElementById('exandria-seat-summary');section.hidden=!result?.seats;renderExandriaParliament(result);if(!result?.seats)return;const seats=result.seats,status=seats.status==='final'?'Définitif':seats.status==='pending'?'En attente':'Provisoire';document.getElementById('exandria-assembly-count').textContent=numberFormatter.format(seats.total_count)+' / 721 sièges';document.getElementById('exandria-assembly-majority').textContent='Majorité absolue : 361 · '+status+(seats.unassigned_seats?' · '+numberFormatter.format(seats.unassigned_seats)+' sièges en attente':'');
      const body=document.getElementById('exandria-seat-table-body');body.replaceChildren();exandriaElectionConfig.parties.forEach((party,j)=>{const row=html('tr',{'data-party-id':party.id},body),label=html('th',{scope:'row',title:party.name},row);html('i',{class:'ex-party-swatch',style:'background:'+party.color,'aria-hidden':'true'},label);html('span',{},label,party.short);for(const [name,counts]of [['districts',seats.districts],['national50',seats.national50],['majority_bonus',seats.majority_bonus],['total',seats.total]])html('td',{'data-seat-component':name},row,numberFormatter.format(counts[j]||0));});
      const winner=exandriaElectionConfig.parties.find(p=>p.id===seats.bonus_winner);document.getElementById('exandria-bonus-summary').textContent=winner?'Prime majoritaire : 150 sièges à '+winner.name+(seats.bonus_status==='final'?' · définitive':' · provisoire'):'Prime majoritaire de 150 sièges : en attente';
    }
    window.ExandriaSeatDisplay=Object.freeze({get stats(){return {district_markers:exandriaSeatRecords.size,district_circles:[...exandriaSeatRecords.values()].reduce((s,r)=>s+r.count,0),national_circles:50,majority_bonus_circles:0,visible_districts:exandriaSeatVisibleCount,layout_factor:exandriaSeatLayoutFactor};}});

    window.Exandria=Object.freeze({districts:exandriaDistrictData.features,districtData:exandriaDistrictData,selectDistrict(value,{focus=false}={}){return showExandriaDistrict(exandriaDistrictLookup.get(typeof value==='number'?'exandria-district-'+String(value).padStart(3,'0'):value),{focus});},setDistrictView:setExandriaDistrictView,get selectedDistrictId(){return selectedExandriaDistrictId;},data:exandriaCityData,cities:exandriaCityData.features,majorCities:exandriaMajorCities,agglomerations:exandriaAgglomerationData.agglomerations,regions:exandriaRegionData.features,regionData:exandriaRegionData,regionalBorders:exandriaRegionBorders,populationData:exandriaPopulationData,ruralityData:exandriaSettlementData.rurality_model,selectRegion(value,{focus=false}={}){return showExandriaRegion(exandriaRegionLookup.get(typeof value==='number'?'exandria-region-'+value:value),{focus});},selectCity(value,{focus=false}={}){return showExandriaCity(exandriaCityLookup.get(value),{focus});},closeRegion:closeExandriaRegion,get selectedRegionId(){return selectedExandriaRegionId;},get selectedCityId(){return selectedExandriaCityId;},get cityStats(){return {...exandriaCityStats,meshTiles:exandriaMeshNodes.size,loadedMeshes:exandriaMeshCache.size};}});

    // Les données et le moteur électoral d’Edgarville restent propres à ce pays.
    const countryPicker=document.getElementById('country-picker');
    const countryToggle=document.getElementById('country-toggle');
    const countryMenu=document.getElementById('country-menu');
    const countryFlag=document.getElementById('active-country-flag');
    const countryOptions=[document.getElementById('country-edgarville'),document.getElementById('country-exandria')];
    const countryNames={edgarville:'Edgarville',exandria:'Empire d’Exandria'};
    const countryFlags=Object.fromEntries(countryOptions.map(node=>[node.dataset.country,node.querySelector('img').getAttribute('src')]));
    const exandriaFeature=neighbors.find(feature=>feature.id==='exandria');
    const exandriaPath=[...neighborLayer.children].find(node=>node.dataset.featureId==='exandria');
    const countryNote=document.getElementById('country-mode-note');
    const countrySubtitle=document.getElementById('country-subtitle');
    const edgarvilleMapTitle=document.getElementById('map-title').textContent;
    const edgarvilleMapDescription=document.getElementById('map-description').textContent;
    const edgarvilleViewportLabel=viewport.getAttribute('aria-label');
    const countryHiddenNodes=['map-layer-picker','toggle-simulator','export-svg','export-geojson','election-panel','province-seats-overlay','rail-coverage','railway-legend','rail-station-card','map-scale','margin-legend'].map(id=>document.getElementById(id)).filter(Boolean);
    const edgarvilleMapLayers=[...worldContent.children].filter(node=>node!==territoryLayer&&node!==equatorLayer&&node!==iceLayer&&node.id!=='weather-layer'&&node!==exandriaCityLayer&&node!==exandriaRegionLayer&&node!==exandriaCommuneLayer);
    let edgarvilleCountryView=null;

    function setCountryMenuOpen(open,{focus=false}={}){
      countryMenu.hidden=!open;countryToggle.setAttribute('aria-expanded',String(open));
      if(open&&focus)(countryOptions.find(node=>node.dataset.country===activeCountry)||countryOptions[0]).focus();
    }
    function selectedCountryExtent(){
      if(planisphere||activeCountry!=='exandria')return extent;
      const [minX,minY,maxX,maxY]=featureBounds(exandriaFeature.geometry);return {minX,minY,maxX,maxY};
    }
    const priorExandriaNavigationStart=onMapNavigationStart;
    onMapNavigationStart=()=>{
      priorExandriaNavigationStart();
      if(activeCountry==='exandria'){if(!exandriaElectionTooltip.hidden)exandriaElectionTooltip.hidden=true;exandriaHoverKey=null;exandriaPendingTap=null;}
      atlasDesign?.hoverWorld(null);
    };
    onMapNavigationEnd=()=>{if(exandriaNavigationRefreshPending)refreshExandriaElection({paintMap:false});};
    function setActiveCountry(id){
      if(!Object.prototype.hasOwnProperty.call(countryNames,id))return activeCountry;
      if(PAGE_COUNTRY&&!countryPageBooting&&id!==PAGE_COUNTRY){setCountryMenuOpen(false);window.MapPageBridge.navigate(id).catch(error=>{const toast=document.getElementById('toast');toast.textContent=error.message;toast.classList.add('visible');});return activeCountry;}
      setCountryMenuOpen(false);
      if(id===activeCountry)return activeCountry;
      finishMapNavigation();invalidateMapPreview();hideElectionTooltip();tooltipFeature=null;
      closeProvince();closeExandriaRegion();closeCommunes({restoreFocus:false});closeMetroStation();
      const entering=id==='exandria';
      if(entering){
        edgarvilleCountryView={presentation:mapPresentation,countryMode,scale,tx,ty,fitScale,width,height,panelOpen,nightRunning:Boolean(nightSession&&!nightPaused&&!nightSession.status().complete),
          hidden:countryHiddenNodes.map(node=>[node,node.hidden,node.getAttribute('aria-hidden')]),
          layers:edgarvilleMapLayers.map(node=>[node,node.getAttribute('display'),node.getAttribute('aria-hidden')]),
          territoryStyle:territoryPath.getAttribute('style'),subtitle:countrySubtitle.textContent};
        pauseNight(true);setMapPresentation('political');countryMode=true;setRailwaysEnabled(false);setPanelOpen(false);
      }
      if(activeCountry==='exandria')setMapPresentation('political');
      activeCountry=id;document.body.setAttribute('data-active-country',id);
      const railwayButton=document.getElementById('presentation-railway');
      railwayButton.disabled=entering;
      railwayButton.setAttribute('title',entering?'Réseau ferroviaire disponible pour Edgarville':'Afficher le réseau, les lignes et les gares');
      renderExandriaGeography();
      setMapAttribute(exandriaCityLayer,'display',entering&&cityNamesVisible?'inline':'none');setMapAttribute(exandriaCityLayer,'aria-hidden',String(!(entering&&cityNamesVisible)));
      setMapAttribute(exandriaRegionLayer,'display',entering?'inline':'none');setMapAttribute(exandriaRegionLayer,'aria-hidden',String(!entering));
      setMapAttribute(exandriaCommuneLayer,'display',entering?'inline':'none');setMapAttribute(exandriaCommuneLayer,'aria-hidden',String(!entering));
      countryFlag.setAttribute('src',countryFlags[id]);countryFlag.setAttribute('alt',`Drapeau — ${countryNames[id]}`);
      countryToggle.setAttribute('aria-label',`Changer de pays — ${countryNames[id]}`);countryToggle.setAttribute('title',countryNames[id]);
      for(const node of countryOptions)node.setAttribute('aria-checked',String(node.dataset.country===id));
      countryNote.hidden=!entering;countrySubtitle.textContent=entering?countryNames[id]:edgarvilleCountryView.subtitle;
      document.title=entering?'Empire d’Exandria — Politique':'Edgarville - Simulation électorale';
      document.getElementById('map-title').textContent=entering?countryNames[id]:edgarvilleMapTitle;
      document.getElementById('map-description').textContent=entering?'Régions, populations, villes, lacs et territoire de l’Empire d’Exandria. 32 543 communes. Cliquez sur une région ou une commune pour ouvrir sa fiche. Les autres pays restent colorés. Le mode Géographie présente la ruralité des communes. Le bouton Afficher les villes active leurs points et leurs noms au zoom. La simulation électorale d’Exandria calcule un tirage national et une répartition cohérente des voix par région et commune.':edgarvilleMapDescription;
      viewport.setAttribute('aria-label',entering?'Carte politique de l’Empire d’Exandria. Utilisez les boutons ou les touches plus et moins pour zoomer, les flèches pour déplacer, et zéro pour recentrer.':edgarvilleViewportLabel);
      exandriaPath.setAttribute('fill',entering?'#ffffff':exandriaFeature.properties.fill);
      exandriaPath.setAttribute('pointer-events',entering?'none':'visiblePainted');
      if(entering){
        territoryPath.setAttribute('style',atlasDesign?'pointer-events:none':'fill:#dadada;stroke:#8b9690;pointer-events:none');
        for(const node of countryHiddenNodes){node.hidden=true;node.setAttribute('aria-hidden','true');}
        for(const node of edgarvilleMapLayers){node.setAttribute('display','none');node.setAttribute('aria-hidden','true');}
        document.getElementById('presentation-geography').disabled=false;
        fit();
      }else{
        const saved=edgarvilleCountryView;
        countryMode=saved.countryMode;
        if(saved.territoryStyle===null)territoryPath.removeAttribute('style');else territoryPath.setAttribute('style',saved.territoryStyle);
        for(const [node,hidden,aria] of saved.hidden){node.hidden=hidden;if(aria===null)node.removeAttribute('aria-hidden');else node.setAttribute('aria-hidden',aria);}
        for(const [node,display,aria] of saved.layers){if(display===null)node.removeAttribute('display');else node.setAttribute('display',display);if(aria===null)node.removeAttribute('aria-hidden');else node.setAttribute('aria-hidden',aria);}
        document.getElementById('presentation-geography').disabled=false;
        setMapPresentation(saved.presentation);setPanelOpen(saved.panelOpen);
        fitScale=saved.fitScale;scale=saved.scale;tx=saved.tx+(width-saved.width)/2;ty=saved.ty+(height-saved.height)/2;
        update();if(saved.nightRunning)pauseNight(false);
        edgarvilleCountryView=null;
      }
      syncExandriaSimulationCountry();
      return activeCountry;
    }
    countryToggle.addEventListener('click',()=>setCountryMenuOpen(countryMenu.hidden));
    countryToggle.addEventListener('keydown',event=>{if(['ArrowDown','ArrowUp'].includes(event.key)){event.preventDefault();setCountryMenuOpen(true,{focus:true});}else if(event.key==='Escape'){setCountryMenuOpen(false);}});
    for(const node of countryOptions){
      node.addEventListener('click',()=>{setActiveCountry(node.dataset.country);countryToggle.focus();});
      node.addEventListener('keydown',event=>{
        const index=countryOptions.indexOf(node);let next=null;
        if(event.key==='ArrowDown')next=(index+1)%countryOptions.length;
        if(event.key==='ArrowUp')next=(index+countryOptions.length-1)%countryOptions.length;
        if(event.key==='Home')next=0;if(event.key==='End')next=countryOptions.length-1;
        if(next!==null){event.preventDefault();countryOptions[next].focus();}
        if(event.key==='Escape'){event.preventDefault();setCountryMenuOpen(false);countryToggle.focus();}
      });
    }
    document.addEventListener('pointerdown',event=>{if(!countryMenu.hidden&&!countryPicker.contains(event.target))setCountryMenuOpen(false);});
    countryPicker.addEventListener('focusout',event=>{if(!countryPicker.contains(event.relatedTarget))setCountryMenuOpen(false);});
    document.body.setAttribute('data-active-country',activeCountry);


    window.Edgarville=Object.freeze({
      data:DATA,project,
      get planisphere(){return {width:planisphere?.width||null,height:planisphere?.height||null,northPole:planisphere?.northPole,southPole:planisphere?.southPole,equator:planisphere?.equator,copies:repetition?.copyCount||0};},
      get activeCountry(){return activeCountry;},setCountry:setActiveCountry,
      get presentation(){return mapPresentation;},setPresentation:setMapPresentation,
      get level(){return mapLevel();},setCountryMode,
      get renderStats(){return {...mapStats,interactionActive:mapInteractionActive,zoomAnimating:Boolean(smoothMapZoom),renderSourceHash:mapRenderData.source_sha256};},
      selectProvince(id){showProvince(provinceLookup.get(id));},
      selectCity(id){showCityProfile(profileCityLookup.get(id));},
      selectDistrict(id){setDistrictMode(true);showProvince(districtLookup.get(id));},
      setDistrictMode,setCantonMode,
      selectCanton(id){const feature=cantonLookup.get(id);if(feature){setCantonMode();showProvince(feature);focusRegion(feature);}},
      setSubdivisions(collection){
        if(collection?.type!=='FeatureCollection'||!Array.isArray(collection.features))throw new Error('Une FeatureCollection GeoJSON est attendue.');
        if(collection.features.some(f=>!['Polygon','MultiPolygon'].includes(f.geometry?.type)))throw new Error('Chaque subdivision doit être un Polygon ou un MultiPolygon.');
        const normalized=collection.features.map(f=>({...f,properties:{...f.properties,layer:'provinces'}}));
        const fragment=document.createDocumentFragment(),labels=document.createDocumentFragment(),newMarkers=[];
        for(const feature of normalized){
          const path=registerMapShape(feature,el('path',{d:displayPolygonPath(feature),class:'subdivision','fill-rule':'evenodd','data-feature-id':feature.id||feature.properties?.id||'',tabindex:0,role:'button','aria-label':feature.properties?.name||'Province','aria-controls':'province-card','aria-expanded':'false'},fragment));el('title',{},path).textContent=feature.properties?.name||'Province';
          path.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();showProvince(feature,{focus:true});}});
          path.addEventListener('click',e=>{if(e.detail===0)showProvince(feature);});
          const positions=[feature.properties.label_position,...(feature.properties.secondary_label_positions||[])].filter(Boolean);
          for(const position of positions){const [x,y]=project(position);const label=el('text',{class:'province-label',x,y,'data-province-id':feature.id,'data-minimum-scale':feature.properties.minimum_label_scale||0},labels);label.textContent=feature.properties.number??feature.properties.name;newMarkers.push(label);}
        }
        subdivisionLayer.replaceChildren(fragment);
        provinceLabelsLayer.replaceChildren(labels);provinceMarkers=newMarkers;
        DATA.features=[...DATA.features.filter(f=>f.properties?.layer!=='provinces'),...normalized];
        provinceLookup=new Map(normalized.map(f=>[f.id,f]));provinceByCity=new Map(normalized.flatMap(f=>(f.properties.city_ids||[]).map(id=>[id,f])));
        document.getElementById('city-count').textContent=`${cities.length} villes · ${normalized.length} provinces`;
        if(selectedProvinceId){const selected=provinceLookup.get(selectedProvinceId);if(selected)showProvince(selected);else closeProvince();}
        update();
      },fit,zoom
    });
    window.Edgarville.setSubdivisions({type:'FeatureCollection',features:DATA.features.filter(f=>f.properties?.layer==='provinces')});
    if(PAGE_COUNTRY==='exandria')setActiveCountry('exandria');
    setMapPresentation('geography');
    countryPageBooting=false;
    function pageCopy(value){return value===undefined?undefined:JSON.parse(JSON.stringify(value));}
    function pageControls(){
      const controls={};for(const node of document.querySelectorAll('input,select,details')){const id=node.getAttribute('id');if(id)controls[id]={value:node.value,checked:node.checked,open:node.open};}return controls;
    }
    function applyPageControls(controls){
      for(const [id,value]of Object.entries(controls||{})){const node=document.getElementById(id);if(!node)continue;if(value.value!==undefined)node.value=value.value;if(value.checked!==undefined)node.checked=value.checked;if(value.open!==undefined)node.open=value.open;}
    }
    function captureCountryPage(){
      if(mapInteractionActive)finishMapNavigation();
      const state={version:1,country:activeCountry,controls:pageControls(),view:{scale,tx,ty,fitScale,width,height,planetReference:planisphere?{width:planisphere.width,northPole:planisphere.northPole,southPole:planisphere.southPole}:null,presentation:mapPresentation,electionType,municipalPreviousView,weather:weatherView?.settings||null,cityNames:cityNamesVisible,countryMode,districtMode,cantonMode,panelOpen,exandriaElectionOpen,exandriaDistrictView,politicalColorMode},selection:{province:selectedProvinceId,city:activeCityProfile?.id,municipality:activeMunicipality?{id:activeMunicipality.id,canton:activeMunicipality.properties.canton_id}:null,exandriaRegion:selectedExandriaRegionId,exandriaCity:selectedExandriaCityId,exandriaDistrict:selectedExandriaDistrictId},scroll:{panel:panel.scrollTop,exandria:exandriaElectionPanel.scrollTop,trainList:serviceList.scrollTop}};
      if(activeCountry==='edgarville'){
        state.municipalVote={parameters:pageCopy(municipalVoteResult?.parameters),draft:municipalVoteUI?.read()};
        state.roster=rosterSnapshot();state.rosterUndo=pageCopy(electionRosterUndo);
        state.foreignAffinities=electionConfig.foreign_electorate.regions.map(r=>({...r.affinities}));
        const final=nightFinal||electionResult;
        if(final)state.election={parameters:pageCopy(final.parameters),night:Boolean(nightSession),countedUnits:nightSession?.status().counted_units??null,paused:nightPaused};
        state.train={enabled:trainLinesEnabled,selected:selectedTrainLine?.id,station:metroSelectedStation,limit:trainCatalogueLimit};
        if(!communeDialog.hidden&&activeCommuneCanton)state.communeDialog={canton:activeCommuneCanton.id,selection:communeSelection?.id,scale:communeScale,tx:communeTx,ty:communeTy};
      }else{
        const result=exandriaCurrentResult(false),status=exandriaElectionNight?.status();
        if(result)state.election={parameters:pageCopy(result.parameters),totalVotes:status?.expected_votes??result.total_votes,progressive:Boolean(exandriaElectionNight),batches:status?.batches??0,lastStepStart:exandriaLastStepStart,paused:exandriaElectionPaused};
        state.pendingTap=pageCopy(exandriaPendingTap);
      }
      return state;
    }
    function pauseCountryPage(){if(PAGE_COUNTRY==='exandria')pauseExandriaElection(true);else pauseNight(true);}
    function resumeCountryPage(state){if(state?.election){if(PAGE_COUNTRY==='exandria')pauseExandriaElection(state.election.paused);else if(!isMunicipalMode())pauseNight(state.election.paused);}}
    async function restoreCountryPage(state){
      if(!state||state.version!==1||state.country!==PAGE_COUNTRY)return;
      await Promise.resolve();
      const restored=state.election;
      if(PAGE_COUNTRY==='edgarville'&&state.roster){
        changeElectionParties(state.roster.parties,state.roster.scenario);electionRosterUndo=pageCopy(state.rosterUndo)||null;
        state.foreignAffinities?.forEach((value,i)=>{if(electionConfig.foreign_electorate.regions[i])electionConfig.foreign_electorate.regions[i].affinities={...value};});
      }
      applyPageControls(state.controls);
      if(restored&&PAGE_COUNTRY==='edgarville'){
        nightCheckbox.checked=restored.night;
        const result=await runElection(true,{pageParameters:restored.parameters});
        if(!result)throw new Error('La reprise de la simulation d’Edgarville a échoué.');
        if(nightSession){cancelNightTimers();nightPaused=true;const target=restored.countedUnits??0;while(nightSession.status().counted_units<target&&!nightSession.status().complete)nightSession.step();publishNight();}
      }else if(restored){
        const p=restored.parameters;
        await runExandriaElection({scores:p.poll.scores,sampleSize:p.poll.sampleSize,D:p.poll.D,seed:p.seed,totalVotes:restored.totalVotes,affinities:p.affinities,regionAffinities:p.regionAffinities,progressive:restored.progressive,pageParameters:p,electorateRevision:p.electorate_revision??0});
        pauseExandriaElection(true);
        if(exandriaElectionNight){let remaining=Math.max(0,restored.lastStepStart||0);while(remaining){const n=Math.min(10000,remaining);exandriaElectionNight.step(n);remaining-=n;}remaining=restored.batches-(restored.lastStepStart||0);while(remaining>0){const n=Math.min(10000,remaining);advanceExandriaNight(n);remaining-=n;}refreshExandriaElection();}
      }
      // Form edits made after the last election remain distinct from that election.
      applyPageControls(state.controls);
      const view=state.view||{},selection=state.selection||{};weatherView?.restore(view.weather);
      cityNamesVisible=Boolean(view.cityNames);document.body.setAttribute('data-city-names',cityNamesVisible?'visible':'hidden');cityNamesToggle.setAttribute('aria-pressed',String(cityNamesVisible));cityNamesToggle.textContent=cityNamesVisible?'Masquer les villes':'Afficher les villes';cityNamesToggle.setAttribute('aria-label',(cityNamesVisible?'Masquer':'Afficher')+' les villes et leurs noms');
      if(PAGE_COUNTRY==='edgarville'){
        politicalColorMode=view.politicalColorMode||politicalColorMode;setMapMode(view.countryMode!==false?'countries':view.cantonMode?'cantons':view.districtMode?'districts':'provinces');
        if(state.train){trainCatalogueLimit=state.train.limit||80;setTrainLinesEnabled(state.train.enabled);if(state.train.selected)selectTrainLine(state.train.selected,false);}
        if(selection.city)showCityProfile(profileCityLookup.get(selection.city));else if(selection.province)showProvince(provinceLookup.get(selection.province)||districtLookup.get(selection.province)||cantonLookup.get(selection.province)||metropolitanAreas.find(f=>f.id===selection.province));
        setMapPresentation(view.presentation||'political');politicalColorMode=view.politicalColorMode||politicalColorMode;setPanelOpen(view.panelOpen);renderTrainLineList();
        if(mapPresentation==='railway'&&state.train?.station)openMetroStation(state.train.station);
        updateScenarioStatus();
      }else{
        if(selection.exandriaCity)showExandriaCity(exandriaCityLookup.get(selection.exandriaCity));else if(selection.exandriaDistrict)showExandriaDistrict(exandriaDistrictLookup.get(selection.exandriaDistrict));else if(selection.exandriaRegion)showExandriaRegion(exandriaRegionLookup.get(selection.exandriaRegion));
        setExandriaDistrictView(view.exandriaDistrictView!==false);if(view.countryMode!==false)setCountryMode();setMapPresentation(view.presentation||'political');setExandriaSimulationOpen(view.exandriaElectionOpen);updateExandriaPoll();
        if(state.pendingTap){exandriaPendingTap=state.pendingTap;requestExandriaMesh(state.pendingTap.regionId);}
      }
      const samePlanet=!planisphere||(view.planetReference?.width===planisphere.width&&view.planetReference?.northPole===planisphere.northPole&&view.planetReference?.southPole===planisphere.southPole);
      if(samePlanet&&[view.scale,view.tx,view.ty,view.fitScale].every(Number.isFinite)){scale=view.scale;fitScale=view.fitScale;tx=view.tx+(width-view.width)/2;ty=view.ty+(height-view.height)/2;update();}else fit();
      panel.scrollTop=state.scroll?.panel||0;exandriaElectionPanel.scrollTop=state.scroll?.exandria||0;serviceList.scrollTop=state.scroll?.trainList||0;
      if(state.communeDialog){const saved=state.communeDialog,feature=cantonLookup.get(saved.canton);if(feature)openCommunes(feature).then(()=>{communeScale=saved.scale;communeTx=saved.tx;communeTy=saved.ty;updateCommuneView();const selected=communeCollection?.features.find(f=>f.id===saved.selection);if(selected)selectCommune(selected);}).catch(()=>{});}
      if(PAGE_COUNTRY==='edgarville'){
        if(state.municipalVote?.parameters?.landscape_revision===municipalLandscape?.rules.revision)await runMunicipalVote({pageParameters:state.municipalVote.parameters});
        if(state.municipalVote?.draft)municipalVoteUI?.fill(state.municipalVote.draft);
        setElectionType(view.electionType||'legislative',{navigate:false,persist:false});municipalPreviousView=view.municipalPreviousView||municipalPreviousView;
        if(selection.municipality)await window.EdgarvilleMunicipalities.select(selection.municipality.canton,selection.municipality.id);
      }
      resumeCountryPage(state);
    }
    if(PAGE_COUNTRY){
      const bridge=window.MapPageBridge;
      bridge.register({capture:captureCountryPage,pause:pauseCountryPage,resume:resumeCountryPage,async waitUntilReady(){await window.MapPageReady;if(electionBusy)await electionReady;if(municipalVoteBusy)await municipalVoteReady;if(exandriaElectionBusy)await exandriaElectionReady;}});
      const initialState=window.location?.hash?.startsWith('#simulation=')?bridge.state():null;
      window.MapPageReady=restoreCountryPage(initialState).catch(error=>{const toast=document.getElementById('toast');toast.textContent=error.message;toast.classList.add('visible');throw error;});
      if(PAGE_COUNTRY==='edgarville'&&!initialState){
        let savedType='legislative';try{savedType=window.localStorage?.getItem('edgarville-election-type-v1')||savedType;}catch(_){}
        if(savedType==='municipal')setElectionType(savedType,{persist:false,navigate:false});
      }
    }
  })();
  
