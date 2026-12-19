export const today=()=> (window.MapCalendar?.dateAt()||new Date()).toISOString().slice(0,10);
export const dateLabel=day=>day?.split('-').reverse().join('/')||'';
export const slot=(name,kind='minister')=>({id:crypto.randomUUID(),name,kind,person:'',start:'',end:''});
export const house=(name='Nouvelle chambre',size=100)=>({id:crypto.randomUUID(),name,size,type:'',term:'',start:today(),years:4,chair:slot('Président de la chambre','chair'),groups:[]});
export const group=(name='Nouveau groupe',color='#326c64',seats=0)=>({id:crypto.randomUUID(),name,color,seats,coalition:false});
export function defaults(id){
  const known={edgarville:['Diète edgarvilloise',397],exandria:['Assemblée d’Exandria',721]}[id];
  return {capital:'',regime:'',motto:'',government:'Gouvernement',coalition:'Coalition gouvernementale',fields:[],
    posts:[slot('Chef de l’État','state'),slot('Président du gouvernement','head')],houses:known?[house(...known)]:[],parties:[]};
}
export function totals(h){
  const assigned=h.groups.reduce((n,g)=>n+g.seats,0),coalition=h.groups.reduce((n,g)=>n+(g.coalition?g.seats:0),0);
  return {assigned,vacant:h.size-assigned,coalition,majority:Math.floor(h.size/2)+1};
}
export function valid(m){
  if(![m.fields,m.posts,m.houses,m.parties].every(Array.isArray))return false;
  const named=x=>typeof x.name==='string'&&x.name.trim().length>0;
  const color=x=>/^#[0-9a-f]{6}$/i.test(x.color);
  const post=x=>named(x)&&(!x.person||!!x.start&&(!x.end||x.end>=x.start));
  return m.fields.every(named)&&m.posts.every(post)&&m.parties.every(p=>named(p)&&color(p))&&
    m.houses.every(h=>named(h)&&post(h.chair)&&Number.isInteger(h.size)&&h.size>0&&h.size<=5000&&
      h.groups.every(g=>named(g)&&color(g)&&Number.isInteger(g.seats)&&g.seats>=0)&&totals(h).vacant>=0);
}
export function slots(m){
  return [...m.posts,...m.houses.map(h=>({...h.chair,name:h.chair.name+' · '+h.name}))];
}
export const serving=(p,day)=>p.person&&p.start<=day&&(!p.end||day<=p.end);
export function career(versions,id,day){
  const result=[];
  for(let i=0;i<versions.length;i++){
    const row=versions[i],next=versions[i+1];
    const end=next?.effective;
    for(const p of slots(row.config)){
      if(p.person!==id||end&&p.start>end)continue;
      const previous=result.findLast(x=>x.id===p.id);
      if(previous&&previous.last===i-1&&previous.name===p.name&&previous.start===p.start){
        previous.end=p.end;previous.last=i;
      }else result.push({...p,last:i});
    }
  }
  return result.reverse().map(p=>{
    const replaced=versions[p.last+1]?.effective;
    return {...p,end:replaced&&(!p.end||p.end>replaced)?replaced:p.end,active:!replaced&&serving(p,day)};
  });
}
export function ageAt(birth,day){
  if(!birth||birth>day)return null;
  return Number(day.slice(0,4))-Number(birth.slice(0,4))-(day.slice(5)<birth.slice(5)?1:0);
}
export function unpack(body=''){
  const i=body.indexOf('\n');
  if(i>0&&/^@cx:(characters|elections|governments|wiki):/.test(body)){
    try{
      const meta=JSON.parse(body.slice(body.indexOf(':',4)+1,i));
      if(body.startsWith('@cx:wiki:')&&!meta?.wiki&&meta?.rich!==true)return {meta:{},text:body};
      if(meta&&typeof meta==='object'&&(!meta.rows||Array.isArray(meta.rows)&&meta.rows.every(r=>r&&typeof r==='object')))
        return {kind:body.split(':',2)[1],meta,text:body.slice(i+1)};
    }catch{}
  }
  return {meta:{},text:body};
}
export function pack(kind,meta,text){
  return Object.keys(meta).length?'@cx:'+kind+':'+JSON.stringify(meta)+'\n'+text:text;
}

