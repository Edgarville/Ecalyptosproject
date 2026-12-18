
/* Calcul d'une vue ferroviaire, utilisable dans un Worker ou dans les contrôles Node. */
(function(root){
  function createRenderer(G){
    const bases=new Map(),offsets=new Map();let context='',hits=0;
    const now=()=>typeof performance!=='undefined'?performance.now():Date.now();
    function remember(map,key,value,limit){map.delete(key);map.set(key,value);while(map.size>limit)map.delete(map.keys().next().value);return value;}
    function clipRuns(points,box){const runs=[];let run=null;for(let i=1;i<points.length;i++){const clipped=G.clipSegment(points[i-1],points[i],box);if(!clipped){run=null;continue;}const[a,b]=clipped;if(!run||Math.hypot(run.at(-1)[0]-a[0],run.at(-1)[1]-a[1])>1e-8){run=[a];runs.push(run);}if(Math.hypot(run.at(-1)[0]-b[0],run.at(-1)[1]-b[1])>1e-11)run.push(b);}return runs.filter(r=>r.length>1);}
    return function render(frame){
      const started=now(),scale=frame.scale,tracks=new Map(frame.tracks.map(t=>[t.index,t])),nodes=new Map(frame.nodes.map(n=>[n.index,n])),layouts=new Map(),incidents=new Map(),lineNodes=new Map();hits=0;
      if(context!==frame.key){context=frame.key;offsets.clear();}
      function layout(index){if(layouts.has(index))return layouts.get(index);const n=nodes.get(index),ids=n.lines.filter(i=>frame.visible[i]),slots=G.bundleLayout(ids.length),entries=new Map(ids.map((id,i)=>[id,{width:slots[i].width,vector:[n.normal[0]*slots[i].offset*n.sign,n.normal[1]*slots[i].offset*n.sign]}])),value={ids,entries,span:slots[0]?.span||0};layouts.set(index,value);return value;}
      function points(index,line){const key=index+'|'+line;let result=offsets.get(key);if(result){hits++;return result;}const t=tracks.get(index),a=nodes.get(t.a),b=nodes.get(t.b),v=layout(t.a).entries.get(line)?.vector||[0,0],w=layout(t.b).entries.get(line)?.vector||[0,0],ta=t.tangents,na=[-ta[1],ta[0]],nb=[-ta[3],ta[2]],signA=(na[0]*a.normal[0]+na[1]*a.normal[1])*a.sign,signB=(nb[0]*b.normal[0]+nb[1]*b.normal[1])*b.sign;
        const bucket=Math.ceil(Math.log2(scale)*4),baseKey=index+'|'+bucket;let base=bases.get(baseKey);if(!base){base=G.flattenPath(t.path,.4/Math.pow(2,bucket/4));base[0]=a.position;base[base.length-1]=b.position;remember(bases,baseKey,base,4096);}
        result=G.offsetPoints(base,(v[0]*na[0]+v[1]*na[1])/scale,(w[0]*nb[0]+w[1]*nb[1])/scale,ta.slice(0,2),ta.slice(2,4),v.map(x=>x/scale),w.map(x=>x/scale),4/scale,signA*signB<-.01);result[0]=[a.position[0]+v[0]/scale,a.position[1]+v[1]/scale];result[result.length-1]=[b.position[0]+w[0]/scale,b.position[1]+w[1]/scale];return remember(offsets,key,result,16000);
      }
      for(const t of frame.tracks)for(const id of [t.a,t.b]){if(!incidents.has(id))incidents.set(id,[]);incidents.get(id).push(t.index);}
      const output=[],rendered=[],seenBands=new Set();let vertices=0,maximumJoinError=0,clippedBreaks=0;
      for(const line of frame.lines){let assembled=[],previous=null,width=line.width;const chunks=[];const visitedNodes=new Set();
        for(const ref of line.refs){if(!ref){if(assembled.length>1)chunks.push(assembled);assembled=[];previous=null;continue;}const index=Math.abs(ref)-1,t=tracks.get(index),ps=points(index,line.index),p=ref>0?ps:ps.slice().reverse();visitedNodes.add(t.a);visitedNodes.add(t.b);for(const node of [t.a,t.b])width=Math.min(width,layout(node).entries.get(line.index)?.width||width);
          if(previous){const d=Math.hypot(previous[0]-p[0][0],previous[1]-p[0][1]);maximumJoinError=Math.max(maximumJoinError,d);}
          for(let j=assembled.length?1:0;j<p.length;j++)assembled.push(p[j]);previous=p.at(-1);
          const bandKey=index+'|'+line.index;if(!seenBands.has(bandKey)){seenBands.add(bandKey);for(const run of clipRuns(ps,frame.bounds))rendered.push({track:index,line:line.index,points:run});}
        }if(assembled.length>1)chunks.push(assembled);lineNodes.set(line.index,visitedNodes);const runs=chunks.flatMap(p=>clipRuns(p,frame.bounds));clippedBreaks+=Math.max(0,runs.length-1);const path=runs.map(G.pathFromPoints).join('');vertices+=runs.reduce((sum,r)=>sum+r.length,0);if(path)output.push({index:line.index,path,width,subpaths:runs.length});
      }
      // Les recherches de croisements sont bornées à la vue et effectuées dans le Worker.
      const cloud=new Map(),grid=new Map(),segments=[],pairNodes=new Map(),cell=20/scale;let unresolved=0;
      function keys(a,b){const out=[];for(let x=Math.floor(Math.min(a[0],b[0])/cell);x<=Math.floor(Math.max(a[0],b[0])/cell);x++)for(let y=Math.floor(Math.min(a[1],b[1])/cell);y<=Math.floor(Math.max(a[1],b[1])/cell);y++)out.push(x+','+y);return out;}
      function commonNodes(a,b){const key=Math.min(a,b)+'|'+Math.max(a,b);if(pairNodes.has(key))return pairNodes.get(key);const sa=lineNodes.get(a)||new Set(),sb=lineNodes.get(b)||new Set(),small=sa.size<sb.size?sa:sb,large=sa.size<sb.size?sb:sa,result=[...small].filter(i=>large.has(i)&&nodes.has(i));pairNodes.set(key,result);return result;}
      for(const band of rendered)for(let i=1;i<band.points.length;i++){const a=band.points[i-1],b=band.points[i],cells=keys(a,b),seen=new Set();for(const key of cells)for(const id of grid.get(key)||[])seen.add(id);
        for(const id of seen){const old=segments[id];if(old.line===band.line&&old.track===band.track)continue;const p=G.intersection(a,b,old.a,old.b);if(!p)continue;let best=null,distance=Infinity;for(const node of commonNodes(band.line,old.line)){const n=nodes.get(node);if(!n.draw)continue;const d=Math.hypot(n.position[0]-p[0],n.position[1]-p[1]);if(d<distance){distance=d;best=node;}}if(best===null||distance*scale>180){unresolved++;continue;}if(!cloud.has(best))cloud.set(best,[]);const ps=cloud.get(best);if(!ps.some(q=>Math.hypot(q[0]-p[0],q[1]-p[1])*scale<.7))ps.push(p);}
        const id=segments.length;segments.push({a,b,line:band.line,track:band.track});for(const key of cells){if(!grid.has(key))grid.set(key,[]);grid.get(key).push(id);}
      }
      const stations=[];
      for(const n of frame.nodes){if(!n.draw)continue;const l=layout(n.index);if(!l.ids.length)continue;const crossings=cloud.get(n.index)||[],hasVisibleStop=n.stops.some(i=>frame.visible[i]);
        // Les tronçons de la vue sont déjà filtrés par service. Compter les voies,
        // sans multiplier les branches lorsque plusieurs trains partagent la voie.
        // Garder le nœud dans la géométrie pour ne pas déplacer les tracés.
        if(frame.filtered&&n.junction&&!hasVisibleStop&&(incidents.get(n.index)?.length||0)<3)continue;
        const visible=frame.zoom>=12&&(!n.technical||frame.zoom>=48)||hasVisibleStop&&frame.zoom>=frame.stationsMinimumZoom||crossings.length;if(!visible)continue;
        const[x,y]=n.position,nx=n.normal[0],ny=n.normal[1],extension=l.ids.length>1?Math.min(52,Math.max((l.ids.length-1)*3.15,l.span-1))/2:0,outside=crossings.filter(p=>{const dx=(p[0]-x)*scale,dy=(p[1]-y)*scale;return Math.hypot(Math.max(0,Math.abs(dx*nx+dy*ny)-extension),dx*-ny+dy*nx)>4;});let path;
        if(outside.length){const anchors=l.ids.map(i=>{const v=l.entries.get(i).vector;return [x+v[0]/scale,y+v[1]/scale];}),ports=[];for(const index of incidents.get(n.index)||[]){const t=tracks.get(index);for(const line of t.lines){const ps=points(index,line);ports.push(...G.initialSegment(t.a===n.index?ps:ps.slice().reverse(),4.1/scale));}}path=G.stationComplex([...anchors,...ports,...outside],3.7/scale);}
        if(!path)path=G.stationSymbol(x,y,l.ids.length,nx,ny,scale,l.span+1,false);stations.push({index:n.index,path,interchange:l.ids.length>1});
      }
      return {id:frame.id,key:frame.key,bounds:frame.bounds,scale,lines:output,stations,stats:{compute_ms:now()-started,tracks:frame.tracks.length,route_vertices:vertices,clipped_breaks:clippedBreaks,maximumJoinError,unresolvedCrossings:unresolved,stationComplexes:cloud.size,cachedPolylines:bases.size,cachedOffsets:offsets.size,cache_hits:hits}};
    };
  }
  if(typeof module!=='undefined'&&module.exports)module.exports=createRenderer;else root.EdgarvilleFrameRenderer=createRenderer;
})(typeof globalThis!=='undefined'?globalThis:this);

