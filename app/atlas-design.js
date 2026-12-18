/* Printed political-atlas presentation. Geometry and election inputs stay in their data modules. */
(function(root){
  'use strict';
  const design=root.MapAtlasDesign;
  if(!design)return;
  function background(svg,world,el){
    el('rect',{id:'atlas-sea',x:'-100%',y:'-100%',width:'300%',height:'300%',fill:design.sea,'pointer-events':'none'},svg);
    world.remove();svg.append(world);
    const defs=el('defs',{id:'atlas-definitions'},svg);
    const pattern=el('pattern',{id:'atlas-paper-grain',width:64,height:64,patternUnits:'userSpaceOnUse'},defs);
    el('image',{href:design.paper_grain,width:64,height:64},pattern);
    el('rect',{id:'atlas-paper',x:'-100%',y:'-100%',width:'300%',height:'300%',fill:'url(#atlas-paper-grain)',opacity:.16,'pointer-events':'none','aria-hidden':'true'},svg);
  }
  function mount({svg,parent,el,data,project,planet,viewport,isMoving}){
    const byId=new Map(design.countries.map(c=>[c.id,c]));
    const features=new Map(data.features.filter(f=>['territory','foreign_countries','lakes','foreign_lakes'].includes(f.properties.layer)).map(f=>[f.id,f]));
    for(const node of svg.querySelectorAll('path')){
      const id=node.getAttribute('data-feature-id'),feature=features.get(id),record=byId.get(id);
      if(record){node.classList.add('atlas-country');node.setAttribute('data-atlas-country',id);node.setAttribute('data-atlas-tone',record.tone);node.setAttribute('fill',design.palette[record.tone]);node.setAttribute('stroke','#596051');}
      else if(feature&&['lakes','foreign_lakes'].includes(feature.properties.layer))node.classList.add('atlas-lake');
    }
    const layer=el('g',{id:'atlas-labels','aria-label':'Noms géographiques connus','pointer-events':'none'},parent);
    const waterLayer=el('g',{id:'atlas-water-labels','pointer-events':'none'},layer),countryLayer=el('g',{id:'atlas-country-labels','pointer-events':'none'},layer);
    function linesFor(name){
      const words=name.toLocaleUpperCase('fr-FR').split(/\s+/);
      if(name.length<17||words.length<2)return [words.join(' ')];
      let cut=1,best=Infinity;
      for(let i=1;i<words.length;i++){const a=words.slice(0,i).join(' '),b=words.slice(i).join(' '),cost=Math.abs(a.length-b.length);if(cost<best){best=cost;cut=i;}}
      return [words.slice(0,cut).join(' '),words.slice(cut).join(' ')];
    }
    const hoverPath=el('path',{id:'atlas-country-hover',fill:'#ffffff',opacity:.14,'fill-rule':'evenodd',display:'none','pointer-events':'none'},layer);
    const countryNodes=new Map(Array.from(svg.querySelectorAll('path')).filter(n=>n.getAttribute('data-atlas-country')).map(n=>[n.getAttribute('data-atlas-country'),n]));
    const hitGrid=new Map(),hitSize=180;
    for(const [id,feature]of features){
      if(!byId.has(id))continue;
      const polys=feature.geometry.type==='Polygon'?[feature.geometry.coordinates]:feature.geometry.coordinates;
      for(const poly of polys){
        const rings=poly.map(r=>r.map(project)),xs=rings[0].map(p=>p[0]),ys=rings[0].map(p=>p[1]);
        const b=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)],record={id,rings,bounds:b};
        for(let x=Math.floor(b[0]/hitSize);x<=Math.floor(b[2]/hitSize);x++)for(let y=Math.floor(b[1]/hitSize);y<=Math.floor(b[3]/hitSize);y++){const key=x+':'+y;if(!hitGrid.has(key))hitGrid.set(key,[]);hitGrid.get(key).push(record);}
      }
    }
    const contains=(ring,x,y)=>{let inside=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])inside=!inside;}return inside;};
    let hoveredCountry=null;
    function countryAt(point){
      let id=null;
      if(point){const x=planet?planet.wrap(point[0]):point[0],y=point[1];for(const p of hitGrid.get(Math.floor(x/hitSize)+':'+Math.floor(y/hitSize))||[]){const b=p.bounds;if(x>=b[0]&&x<=b[2]&&y>=b[1]&&y<=b[3]&&contains(p.rings[0],x,y)&&!p.rings.slice(1).some(r=>contains(r,x,y))){id=p.id;break;}}}
      return id;
    }
    function hoverWorld(point){
      const id=countryAt(point);
      if(id===hoveredCountry)return;
      hoveredCountry=id;svg.setAttribute('data-atlas-hovered-country',id||'');hoverPath.setAttribute('display',id?'inline':'none');
      if(id)hoverPath.setAttribute('d',countryNodes.get(id).getAttribute('d'));
    }
    const labels=design.countries.filter(c=>c.name&&features.has(c.id)).map(c=>{
      const p=project(c.label_position),[a,b,d,e]=c.label_bounds,q=project([a,b]),r=project([d,e]);
      const group=el('g',{'data-atlas-country-label':c.id},countryLayer),text=el('text',{class:'atlas-country-label','text-anchor':'middle'},group),lines=linesFor(c.name);
      const spans=lines.map(line=>{const span=el('tspan',{x:0},text);span.textContent=line;return span;});
      return {id:c.id,group,text,spans,lines,x:p[0],y:p[1],width:Math.abs(r[0]-q[0]),height:Math.abs(r[1]-q[1])};
    }).sort((a,b)=>b.width*b.height-a.width*a.height);
    for(const water of design.water_labels){
      if(!water.name||!Array.isArray(water.position)||!planet)continue;
      const text=el('text',{class:'atlas-water-label',x:(water.position[0]+180)*planet.width/360,y:planet.latitudeY(water.position[1]),'text-anchor':'middle'},waterLayer);text.textContent=water.name.toLocaleUpperCase('fr-FR');
    }
    let labelBoxes=[];
    function render({scale,tx,ty,width,height,presentation,activeCountry}){
      const occupied=[],center=(width/2-tx)/scale;labelBoxes=occupied;
      for(const [id,node]of countryNodes){const color=design.palette[byId.get(id).tone];if(node.getAttribute('fill')!==color)node.setAttribute('fill',color);}
      for(const row of labels){
        const x=(planet?planet.nearest(row.x,center):row.x)*scale+tx,y=row.y*scale+ty;
        const longest=Math.max(...row.lines.map(s=>s.length)),font=Math.min(21,Math.max(9,row.width*scale/(longest*.92+2)));
        const spacing=font*.16,labelWidth=longest*font*.72+(longest-1)*spacing,labelHeight=row.lines.length*font*1.35;
        const box={left:x-labelWidth/2,right:x+labelWidth/2,top:y-labelHeight/2,bottom:y+labelHeight/2};
        const overlap=occupied.some(b=>box.left<b.right+12&&box.right>b.left-12&&box.top<b.bottom+9&&box.bottom>b.top-9);
        const visible=x+labelWidth/2>=0&&x-labelWidth/2<=width&&y+labelHeight/2>=0&&y-labelHeight/2<=height&&row.width*scale>labelWidth*1.13&&row.height*scale>labelHeight+12&&!overlap&&!(presentation==='political'&&row.id===activeCountry&&scale>=.6);
        row.group.setAttribute('display',visible?'inline':'none');
        if(!visible)continue;
        occupied.push(box);row.group.setAttribute('transform',`translate(${row.x} ${row.y}) scale(${1/scale})`);
        row.text.setAttribute('font-size',font);row.text.setAttribute('letter-spacing',spacing);
        row.spans.forEach((span,i)=>span.setAttribute('y',(i-(row.lines.length-1)/2)*font*1.35));
      }
    }
    for(const id of ['cities-layer','exandria-cities-layer','neighbor-cities-layer','canton-capitals-layer'])svg.querySelector('#'+id)?.classList.add('atlas-source-city-layer');
    const cityLayer=el('g',{id:'atlas-cities-layer','aria-hidden':'true','pointer-events':'none'},layer),cityNodes=new Map();
    const baseCities=(design.cities||[]).map(c=>({...c,key:c.country_id+':'+c.id,point:project(c.position)}));
    const baseKeys=new Set(baseCities.map(c=>c.key));
    const suppressed=new Map(),measureCache=new Map();let frame={scale:1,tx:0,ty:0,width:0,height:0},visibleCityLabels=0;
    let context=null;
    if(typeof document!=='undefined'){const canvas=document.createElement('canvas');if(typeof canvas.getContext==='function')context=canvas.getContext('2d');}
    function textWidth(name,capital){const key=Number(capital)+':'+name;if(!measureCache.has(key)){if(context)context.font=(capital?'600 ':'italic ')+'11px Georgia';measureCache.set(key,context?context.measureText(name).width:name.length*6.2);}return measureCache.get(key);}
    function beginLabels(){for(const [node,display]of suppressed){if(display===null)node.removeAttribute('display');else node.setAttribute('display',display);}suppressed.clear();}
    function boxCopies(box){
      const period=planet?.width*frame.scale;if(!(period>0))return [box];
      const first=Math.ceil(-box.right/period),last=Math.floor((frame.width-box.left)/period),result=[];
      for(let k=first;k<=last;k++){const b={...box,left:box.left+k*period,right:box.right+k*period};if(b.bottom>=0&&b.top<=frame.height)result.push(b);}return result;
    }
    function index(){const cells=new Map();return {hits(b){for(let x=Math.floor((b.left-2)/64);x<=Math.floor((b.right+2)/64);x++)for(let y=Math.floor((b.top-2)/64);y<=Math.floor((b.bottom+2)/64);y++)for(const p of cells.get(x+':'+y)||[])if(b.left<p.right+3&&b.right>p.left-3&&b.top<p.bottom+3&&b.bottom>p.top-3)return true;return false;},add(b){for(let x=Math.floor(b.left/64);x<=Math.floor(b.right/64);x++)for(let y=Math.floor(b.top/64);y<=Math.floor(b.bottom/64);y++){const key=x+':'+y;if(!cells.has(key))cells.set(key,[]);cells.get(key).push(b);}}};}
    function staticLabels(occupied){
      if(typeof root.getComputedStyle!=='function'){
        for(const box of labelBoxes)for(const copy of boxCopies(box))occupied.add(copy);return;
      }
      const origin=viewport.getBoundingClientRect(),displayCache=new Map();
      function shown(node){if(!node||node===svg||!node.parentElement)return true;if(displayCache.has(node))return displayCache.get(node);const s=root.getComputedStyle(node),value=s.display!=='none'&&s.visibility!=='hidden'&&Number(s.opacity)!==0&&shown(node.parentElement);displayCache.set(node,value);return value;}
      for(const selector of ['.weather-panel','.controls','.footer .legend','.footer .help','.map-scale','.exandria-rurality-legend','.province-card','.election-panel','.exandria-election-panel','#national-map-seats','#foreign-map-seats','.province-seat-glyph','.exandria-seat-glyph'])for(const node of document.querySelectorAll(selector)){
        if(!shown(node))continue;const r=node.getBoundingClientRect();
        if(r.width>0&&r.height>0&&r.right>origin.left&&r.left<origin.right&&r.bottom>origin.top&&r.top<origin.bottom)occupied.add({left:r.left-origin.left,right:r.right-origin.left,top:r.top-origin.top,bottom:r.bottom-origin.top});
      }
      const candidates=[];
      for(const text of svg.querySelectorAll('text')){
        if(text.closest('#atlas-cities-layer')||text.closest('#cities-layer')||text.closest('#exandria-cities-layer')||text.closest('#neighbor-cities-layer')||text.closest('#canton-capitals-layer')||!shown(text))continue;
        const r=text.getBoundingClientRect();if(!(r.width>0&&r.height>0))continue;
        const box={left:r.left-origin.left,right:r.right-origin.left,top:r.top-origin.top,bottom:r.bottom-origin.top},copies=boxCopies(box);if(!copies.length)continue;
        const cls=text.getAttribute('class')||'',priority=cls.includes('atlas-country-label')?100:/(equator|tropic|polar-circle|graticule)/.test(cls)?90:cls.includes('polar-ice')?80:/(province|region)/.test(cls)?60:30;
        candidates.push({text,copies,priority});
      }
      candidates.sort((a,b)=>b.priority-a.priority);
      for(const {text,copies}of candidates){if(copies.some(b=>occupied.hits(b))){suppressed.set(text,text.getAttribute('display'));text.setAttribute('display','none');}else for(const b of copies)occupied.add(b);}
    }
    function renderPlaces(options){
      frame=options;const {scale,tx,ty,width,height,cityNamesVisible,extraCities=[]}=options,occupied=index();staticLabels(occupied);
      cityLayer.setAttribute('display',cityNamesVisible?'inline':'none');visibleCityLabels=0;if(!cityNamesVisible)return;
      const all=new Map(baseCities.map(c=>[c.key,c]));
      for(const c of extraCities){if(!c?.geometry||!c?.properties)continue;const p=c.properties,country=p.country_id||'edgarville',key=country+':'+c.id,major=Boolean(p.is_major_city||p.population>=1000000);if(all.has(key)){if(major)all.get(key).major=true;}else all.set(key,{id:c.id,key,name:p.short_name||p.name,country_id:country,capital:Boolean(p.capital||p.source_capital_symbol),major,point:project(c.geometry.coordinates)});}
      const center=(width/2-tx)/scale,candidates=[];
      for(const c of all.values()){const x=(planet?planet.nearest(c.point[0],center):c.point[0])*scale+tx,y=c.point[1]*scale+ty;if((!options.majorOnly||scale>=.8||c.capital||c.major)&&x>=-20&&x<=width+20&&y>=-20&&y<=height+20)candidates.push({...c,sx:x,sy:y});}
      candidates.sort((a,b)=>Number(b.capital)-Number(a.capital)||Number(baseKeys.has(b.key))-Number(baseKeys.has(a.key))||a.key.localeCompare(b.key));
      const wanted=new Set();
      for(const c of candidates.slice(0,2000)){
        wanted.add(c.key);let row=cityNodes.get(c.key);
        if(!row){const group=el('g',{'data-atlas-city-id':c.id,'data-country-id':c.country_id},cityLayer);el('circle',{r:2.1,class:'atlas-city-dot'},group);if(c.capital)el('circle',{r:4.1,class:'atlas-city-capital-ring'},group);const text=el('text',{class:'atlas-city-label'+(c.capital?' is-capital':''),'font-size':11},group);text.textContent=c.name;row={group,text};cityNodes.set(c.key,row);}
        row.group.setAttribute('transform',`translate(${c.point[0]} ${c.point[1]}) scale(${1/scale})`);
        const w=textWidth(c.name,c.capital);let chosen=null;
        for(const [dx,dy,anchor]of [[7,-5,'start'],[-7,-5,'end'],[7,15,'start'],[-7,15,'end'],[0,-9,'middle'],[0,19,'middle']]){
          const left=c.sx+dx-(anchor==='end'?w:anchor==='middle'?w/2:0),box={left,right:left+w,top:c.sy+dy-11.5,bottom:c.sy+dy+3.5};
          if(box.left<4||box.right>width-4||box.top<4||box.bottom>height-4)continue;
          const copies=boxCopies(box);if(copies.length&&!copies.some(b=>occupied.hits(b))){chosen={dx,dy,anchor,copies};break;}
        }
        row.text.setAttribute('display',chosen?'inline':'none');
        if(chosen){row.text.setAttribute('x',chosen.dx);row.text.setAttribute('y',chosen.dy);row.text.setAttribute('text-anchor',chosen.anchor);for(const box of chosen.copies)occupied.add(box);visibleCityLabels++;}
      }
      for(const [key,row]of cityNodes)if(!wanted.has(key)){row.group.remove();cityNodes.delete(key);}
      cityLayer.setAttribute('data-visible-labels',visibleCityLabels);cityLayer.setAttribute('data-visible-cities',wanted.size);
    }
    if(typeof root.MutationObserver==='function'){
      let refresh=null;
      // Never lay out labels while the camera is moving. The final map commit
      // already places all labels using the new bounds.
      const moving=()=>isMoving?.()||viewport?.classList?.contains('is-interacting');
      const refreshLabels=records=>{
        if(moving()||!records.some(r=>r.attributeName==='class'||r.target.hidden!==(r.oldValue!==null)))return;
        clearTimeout(refresh);
        refresh=setTimeout(()=>{if(frame.width>0&&!moving()){beginLabels();renderPlaces(frame);}},0);
      };
      const observer=new root.MutationObserver(refreshLabels);
      observer.observe(document.body,{subtree:true,attributes:true,attributeOldValue:true,attributeFilter:['hidden']});
      const bodyObserver=new root.MutationObserver(refreshLabels);
      bodyObserver.observe(document.body,{attributes:true,attributeFilter:['class']});
    }
    return {render,renderPlaces,beginLabels,hoverWorld,countryAt,get labelBoxes(){return labelBoxes;},get knownCountries(){return labels.length;},get countryCount(){return byId.size;}};
  }
  root.CartographicDesign=Object.freeze({background,mount});
})(window);
