
/* Géométrie d'affichage : ne modifie jamais les voies physiques. */
(function(root){
  const hypot=Math.hypot;
  function bundleLayout(count,baseWidth=2.6,gap=.9,maximum=48){
    if(!count)return [];
    const ratio=Math.min(1,maximum/(count*baseWidth+(count-1)*gap)),width=baseWidth*ratio,pitch=(baseWidth+gap)*ratio;
    return Array.from({length:count},(_,i)=>({offset:(i-(count-1)/2)*pitch,width,span:count*width+(count-1)*gap*ratio}));
  }
  function offsetPolyline(points,offset){
    if(!points.length)return '';const clean=[points[0]];for(let i=1;i<points.length;i++)if(hypot(points[i][0]-clean.at(-1)[0],points[i][1]-clean.at(-1)[1])>1e-10)clean.push(points[i]);
    if(clean.length<2)return 'M'+clean[0].join(',');
    const normals=[];for(let i=1;i<clean.length;i++){const dx=clean[i][0]-clean[i-1][0],dy=clean[i][1]-clean[i-1][1],length=hypot(dx,dy);normals.push([-dy/length,dx/length]);}
    const shifted=clean.map((p,i)=>{const a=normals[Math.max(0,i-1)],b=normals[Math.min(normals.length-1,i)],x=a[0]+b[0],y=a[1]+b[1],length=hypot(x,y);let normal=length>1e-7?[x/length,y/length]:b,divisor=normal[0]*b[0]+normal[1]*b[1];const distance=Math.abs(divisor)>.25?offset/divisor:offset;return [p[0]+normal[0]*distance,p[1]+normal[1]*distance];});
    const fmt=n=>(+n.toFixed(6)).toString();return shifted.map((p,i)=>(i?'L':'M')+p.map(fmt).join(',')).join('');
  }
  function stationSymbol(x,y,count,nx,ny,scale=1,bundleWidth=0,selected=false){
    const radius=(selected?3.9:3.25)/scale,extension=count>1?Math.min(52,Math.max((count-1)*3.15,bundleWidth-2))/scale:0,length=hypot(nx,ny)||1,ux=nx/length,uy=ny/length,vx=-uy,vy=ux;
    const a=[x-ux*extension/2,y-uy*extension/2],b=[x+ux*extension/2,y+uy*extension/2],p=[[a[0]+vx*radius,a[1]+vy*radius],[b[0]+vx*radius,b[1]+vy*radius],[b[0]-vx*radius,b[1]-vy*radius],[a[0]-vx*radius,a[1]-vy*radius]],f=n=>(+n.toFixed(6)).toString(),point=q=>q.map(f).join(',');
    return 'M'+point(p[0])+'L'+point(p[1])+'A'+f(radius)+','+f(radius)+' 0 0 0 '+point(p[2])+'L'+point(p[3])+'A'+f(radius)+','+f(radius)+' 0 0 0 '+point(p[0])+'Z';
  }
  function flattenPath(path,tolerance=.05){
    const out=[];let current;
    function cubic(a,b,c,d,depth=0){const dx=d[0]-a[0],dy=d[1]-a[1],length=hypot(dx,dy)||1,flat=Math.max(Math.abs(dx*(a[1]-b[1])-dy*(a[0]-b[0])),Math.abs(dx*(a[1]-c[1])-dy*(a[0]-c[0])))/length;
      if(depth>=12||flat<=tolerance){out.push(d);return;}const ab=[(a[0]+b[0])/2,(a[1]+b[1])/2],bc=[(b[0]+c[0])/2,(b[1]+c[1])/2],cd=[(c[0]+d[0])/2,(c[1]+d[1])/2],e=[(ab[0]+bc[0])/2,(ab[1]+bc[1])/2],f=[(bc[0]+cd[0])/2,(bc[1]+cd[1])/2],m=[(e[0]+f[0])/2,(e[1]+f[1])/2];cubic(a,ab,e,m,depth+1);cubic(m,f,cd,d,depth+1);
    }
    for(const command of path.matchAll(/([MC])([^MC]*)/g)){const v=(command[2].match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/g)||[]).map(Number);if(command[1]==='M'){current=v;out.push(v);}else{cubic(current,v.slice(0,2),v.slice(2,4),v.slice(4,6));current=v.slice(4,6);}}
    return out;
  }
  function initialSegment(points,length){if(points.length<2)return points.slice();const out=[points[0]];let left=length;for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],d=hypot(b[0]-a[0],b[1]-a[1]);if(d<=left){out.push(b);left-=d;}else{const t=left/(d||1);out.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]);break;}}return out;}
  function offsetPoints(points,startOffset,endOffset,startTangent,endTangent,startTarget,endTarget,blend=0,endSwap=false){
    const clean=[];for(const p of points)if(!clean.length||hypot(p[0]-clean.at(-1)[0],p[1]-clean.at(-1)[1])>1e-11)clean.push(p);
    if(clean.length<2)return clean;const originalLengths=[0];for(let i=1;i<clean.length;i++)originalLengths.push(originalLengths.at(-1)+hypot(clean[i][0]-clean[i-1][0],clean[i][1]-clean[i-1][1]));const distance=originalLengths.at(-1),near=Math.min(blend,distance*.3),targets=[...originalLengths,...[.125,.25,.375,.5,.625,.75,.875].map(t=>distance*t),...near?[.1,.3,.6,1,1.5].flatMap(t=>[near*t,distance-near*t]).filter(t=>t>0&&t<distance):[]].sort((a,b)=>a-b),sampled=[];let cursor=1,lastDistance=-1;for(const d of targets){if(d-lastDistance<1e-11)continue;while(cursor<originalLengths.length-1&&originalLengths[cursor]<d)cursor++;const a=clean[cursor-1],b=clean[cursor],f=(d-originalLengths[cursor-1])/(originalLengths[cursor]-originalLengths[cursor-1]||1);sampled.push([a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f]);lastDistance=d;}clean.splice(0,clean.length,...sampled);const lengths=[0],normals=[];
    for(let i=1;i<clean.length;i++){const dx=clean[i][0]-clean[i-1][0],dy=clean[i][1]-clean[i-1][1],d=hypot(dx,dy);lengths.push(lengths.at(-1)+d);normals.push([-dy/d,dx/d]);}
    const total=lengths.at(-1),first=[-startTangent[1],startTangent[0]],last=[-endTangent[1],endTangent[0]],blendDistance=Math.min(blend,total*.3);
    const out=clean.map((p,i)=>{const a=normals[Math.max(0,i-1)],b=normals[Math.min(normals.length-1,i)],sum=[a[0]+b[0],a[1]+b[1]],l=hypot(...sum)||1,n=i===0?first:i===clean.length-1?last:[sum[0]/l,sum[1]/l],divisor=i===0||i===clean.length-1?1:Math.max(.25,n[0]*b[0]+n[1]*b[1]),f=lengths[i]/total,interiorEnd=endSwap?-endOffset:endOffset;let offset=startOffset+(interiorEnd-startOffset)*(f*f*(3-2*f));if(endSwap&&total-lengths[i]<blendDistance){const t=1-(total-lengths[i])/blendDistance;offset+=(endOffset-interiorEnd)*t*t*(3-2*t);}let v=[n[0]*offset/divisor,n[1]*offset/divisor];
      for(const[end,d,target,base]of [[0,lengths[i],startTarget,[first[0]*startOffset,first[1]*startOffset]],[1,total-lengths[i],endTarget,[last[0]*endOffset,last[1]*endOffset]]])if(target&&(d===0||blendDistance&&d<blendDistance)){const t=blendDistance?Math.min(1,d/blendDistance):0,w=1-t*t*(3-2*t);v=[v[0]+(target[0]-base[0])*w,v[1]+(target[1]-base[1])*w];}
      return [p[0]+v[0],p[1]+v[1]];
    });return out;
  }
  function pathFromPoints(points){const f=x=>(+x.toFixed(7)).toString();return points.map((p,i)=>(i?'L':'M')+p.map(f).join(',')).join('');}
  function hullPath(points,padding=0){
    const ps=points.slice().sort((a,b)=>a[0]-b[0]||a[1]-b[1]),cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
    if(ps.length<3)return '';const lower=[],upper=[];for(const p of ps){while(lower.length>1&&cross(lower.at(-2),lower.at(-1),p)<=0)lower.pop();lower.push(p);}for(const p of ps.slice().reverse()){while(upper.length>1&&cross(upper.at(-2),upper.at(-1),p)<=0)upper.pop();upper.push(p);}const hull=[...lower.slice(0,-1),...upper.slice(0,-1)];
    if(hull.length<3)return '';const f=x=>(+x.toFixed(7)).toString(),point=p=>p.map(f).join(','),normals=hull.map((p,i)=>{const q=hull[(i+1)%hull.length],dx=q[0]-p[0],dy=q[1]-p[1],d=hypot(dx,dy)||1;return [dy/d,-dx/d];});let d='';for(let i=0;i<hull.length;i++){const p=hull[i],a=normals[(i+hull.length-1)%hull.length],b=normals[i],start=[p[0]+a[0]*padding,p[1]+a[1]*padding],end=[p[0]+b[0]*padding,p[1]+b[1]*padding];d+=(i?'L':'M')+point(start)+'A'+f(padding)+','+f(padding)+' 0 0 1 '+point(end);}return d+'Z';
  }
  function intersection(a,b,c,d){const rx=b[0]-a[0],ry=b[1]-a[1],sx=d[0]-c[0],sy=d[1]-c[1],den=rx*sy-ry*sx;if(Math.abs(den)<1e-14)return null;const t=((c[0]-a[0])*sy-(c[1]-a[1])*sx)/den,u=((c[0]-a[0])*ry-(c[1]-a[1])*rx)/den;if(t< -1e-8||t>1+1e-8||u< -1e-8||u>1+1e-8)return null;return [a[0]+rx*t,a[1]+ry*t];}
  function clipSegment(a,b,box){let lo=0,hi=1;const dx=b[0]-a[0],dy=b[1]-a[1];for(const[p,q]of [[-dx,a[0]-box[0]],[dx,box[2]-a[0]],[-dy,a[1]-box[1]],[dy,box[3]-a[1]]]){if(Math.abs(p)<1e-14){if(q<0)return null;}else{const t=q/p;if(p<0)lo=Math.max(lo,t);else hi=Math.min(hi,t);if(lo>hi)return null;}}return [[a[0]+dx*lo,a[1]+dy*lo],[a[0]+dx*hi,a[1]+dy*hi]];}
  function stationComplex(points,padding){if(points.length<2)return '';const mean=[points.reduce((s,p)=>s+p[0],0)/points.length,points.reduce((s,p)=>s+p[1],0)/points.length];let xx=0,xy=0,yy=0;for(const p of points){const x=p[0]-mean[0],y=p[1]-mean[1];xx+=x*x;xy+=x*y;yy+=y*y;}const angle=.5*Math.atan2(2*xy,xx-yy),u=[Math.cos(angle),Math.sin(angle)],v=[-u[1],u[0]],along=points.map(p=>p[0]*u[0]+p[1]*u[1]),across=points.map(p=>p[0]*v[0]+p[1]*v[1]),lo=Math.min(...along),hi=Math.max(...along),side=(Math.min(...across)+Math.max(...across))/2,r=(Math.max(...across)-Math.min(...across))/2+padding,a=[u[0]*lo+v[0]*side,u[1]*lo+v[1]*side],b=[u[0]*hi+v[0]*side,u[1]*hi+v[1]*side],q=[[a[0]+v[0]*r,a[1]+v[1]*r],[b[0]+v[0]*r,b[1]+v[1]*r],[b[0]-v[0]*r,b[1]-v[1]*r],[a[0]-v[0]*r,a[1]-v[1]*r]],f=x=>(+x.toFixed(7)).toString(),p=x=>x.map(f).join(',');return 'M'+p(q[0])+'L'+p(q[1])+'A'+f(r)+','+f(r)+' 0 0 0 '+p(q[2])+'L'+p(q[3])+'A'+f(r)+','+f(r)+' 0 0 0 '+p(q[0])+'Z';}
  const api={bundleLayout,offsetPolyline,stationSymbol,flattenPath,initialSegment,offsetPoints,pathFromPoints,hullPath,intersection,clipSegment,stationComplex};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.EdgarvilleMetroGeometry=api;
})(typeof globalThis!=='undefined'?globalThis:this);

