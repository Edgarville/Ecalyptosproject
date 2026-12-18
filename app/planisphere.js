/* Horizontal map repetition shares one live SVG scene, including loaded detail. */
(function(root){
  'use strict';
  // Terrestrial surface dimensions at the preserved continental scale.
  const northPole=-500,southPole=3204.6731884778824;
  const height=southPole-northPole,width=7421.754550502456,origin=0,equator=(northPole+southPole)/2;
  const latitudeUnit=height/180,latitudeY=latitude=>equator-latitude*latitudeUnit;
  const kilometresPerWorldUnit=5.399666578475962,polarMarginKm=1000,polarMargin=polarMarginKm/kilometresPerWorldUnit;
  const navigationNorth=northPole-polarMargin,navigationSouth=southPole+polarMargin;
  const minimumScale=viewportHeight=>Math.max(0,viewportHeight)/(navigationSouth-navigationNorth);
  function constrainCamera(camera){
    const {width:viewportWidth,height:viewportHeight}=camera;
    if(!(viewportHeight>0)||!(camera.scale>0))return {...camera};
    const scale=Math.max(camera.scale,minimumScale(viewportHeight)),ratio=scale/camera.scale;
    const tx=viewportWidth/2-(viewportWidth/2-camera.tx)*ratio;
    const centeredTy=viewportHeight/2-(viewportHeight/2-camera.ty)*ratio;
    const ty=Math.max(viewportHeight-navigationSouth*scale,Math.min(-navigationNorth*scale,centeredTy));
    return {...camera,scale,tx,ty};
  }
  const wrap=x=>origin+((x-origin)%width+width)%width;
  const nearest=(x,center)=>x+Math.round((center-x)/width)*width;
  const intersects=(left,right,a,b)=>Math.ceil((a-right)/width)<=Math.floor((b-left)/width);
  function intervals(a,b){
    if(b-a>=width)return [[origin,origin+width]];
    const result=[];
    for(let k=Math.floor((a-origin)/width);k<=Math.floor((b-origin)/width);k++){
      const l=Math.max(origin,a-k*width),r=Math.min(origin+width,b-k*width);
      if(r>=l)result.push([l,r]);
    }
    return result;
  }
  function mount(world,create){
    const scene=create('g',{id:'world-content'},null);
    for(const node of [...world.children]){node.remove();scene.append(node);}
    world.append(scene);
    const copies=new Map();
    function sync(left,right){
      const wanted=new Set();
      const first=Math.floor((left-origin)/width),last=Math.floor((right-origin)/width);
      for(let k=first;k<=last;k++)if(k!==0){
        wanted.add(k);
        if(!copies.has(k)){
          const node=create('use',{href:'#world-content',transform:`translate(${k*width} 0)`,
            'data-world-repeat':k,'aria-hidden':'true'},world);
          // href is supported by current browsers; xlink keeps exported SVGs portable.
          if(typeof node.setAttributeNS==='function')node.setAttributeNS('http://www.w3.org/1999/xlink','xlink:href','#world-content');
          copies.set(k,node);
        }
      }
      for(const [k,node]of copies)if(!wanted.has(k)){node.remove();copies.delete(k);}
    }
    function resolveTarget(target,x,y){
      if(!target.closest?.('[data-world-repeat]')&&!target.getAttribute?.('data-world-repeat'))return target;
      if(typeof root.DOMPoint!=='function'||typeof scene.getCTM!=='function')return null;
      const point=new root.DOMPoint(wrap(x),y),matrix=scene.getCTM();
      if(!matrix)return null;
      function hit(node){
        if(node.tagName?.toLowerCase()==='defs'||node.getAttribute('display')==='none'||node.getAttribute('pointer-events')==='none')return null;
        const style=root.getComputedStyle?.(node);
        if(style&&(style.display==='none'||style.visibility==='hidden'||style.pointerEvents==='none'))return null;
        for(const child of [...node.children].reverse()){const found=hit(child);if(found)return found;}
        if(typeof node.isPointInFill!=='function'||typeof node.getCTM!=='function')return null;
        const local=point.matrixTransform(matrix).matrixTransform(node.getCTM().inverse());
        const fillAllowed=!style||style.fill!=='none'||['all','fill','visibleFill'].includes(style.pointerEvents);
        const strokeAllowed=!style||style.stroke!=='none';
        return fillAllowed&&node.isPointInFill(local)||strokeAllowed&&node.isPointInStroke?.(local)?node:null;
      }
      return hit(scene);
    }
    return {scene,sync,resolveTarget,get copyCount(){return copies.size;}};
  }
  const api=Object.freeze({width,height,origin,northPole,southPole,equator,latitudeUnit,latitudeY,kilometresPerWorldUnit,polarMarginKm,polarMargin,navigationNorth,navigationSouth,minimumScale,constrainCamera,wrap,nearest,intersects,intervals,mount});
  root.Planisphere=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
