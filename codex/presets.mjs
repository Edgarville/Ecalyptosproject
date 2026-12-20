import '../app/hex-color.js';
export const families=['Géographie et territoires','Personnages et familles','Politique et institutions','Histoire et diplomatie','Économie et organisations','Culture et patrimoine','Autres'];
// Identifiant stable, famille, rubrique de stockage, titre, infobox, plan initial.
export const presets=[
 ['state',0,'country','Pays','Capitale;Devise;Langues;Régime;Chef de l’État;Chef du gouvernement;Population;Superficie;PIB;Monnaie','Géographie;Histoire;Institutions;Économie;Culture;map:Localisation'],
 ['region',0,'country','Province ou région','Pays;Chef-lieu;Gouverneur;Assemblée;Population;Superficie','Géographie;Histoire;Administration;table:Subdivisions;Démographie;map:Localisation'],
 ['city',0,'country','Ville ou commune','Pays;Province;Bourgmestre;Population;Superficie;Coordonnées','Géographie;Histoire;Politique municipale;Transports;Patrimoine;table:Jumelages;map:Localisation'],
 ['geo',0,'country','Élément géographique','Nature;Pays;Longueur;Superficie;Altitude;Source;Embouchure','Description;Géologie;Milieux naturels;Activités;map:Localisation'],
 ['person',1,'characters','Personnage','Nom complet;Lieu de naissance;Nationalité;Parents;Conjoint;Enfants;Formation;Profession','Biographie;Carrière;succession:Fonctions;Distinctions'],
 ['family',1,'characters','Famille ou dynastie','Origine;Fondateur;Fondation;Chef actuel;Titres;Résidences','Histoire;Branches;tree:Généalogie;Patrimoine;gallery:Portraits'],
 ['cabinet',2,'governments','Gouvernement','Pays;Régime;Législature;Chef de l’État;Soutien parlementaire','Formation;arch:Soutien parlementaire;Politique menée;Fin du gouvernement'],
 ['chamber',2,'politics','Institution ou parlement','Type;Création;Présidence;Législature;Durée du mandat;Siège','Histoire;Compétences;org:Organisation;arch:Composition;Élections'],
 ['party',2,'politics','Parti politique','Président;Secrétaire général;Siège;Idéologie;Positionnement;Alliances;Adhérents','Histoire;Programme;org:Direction;table:Résultats électoraux'],
 ['election',2,'elections','Élection','Territoire;Mandat;Circonscriptions;Majorité absolue','Contexte;Mode de scrutin;Campagne;gallery:Candidats;Conséquences'],
 ['law',2,'politics','Texte juridique','Nature;Auteur;Adoption;Promulgation;Entrée en vigueur;Statut','Contexte;Procédure;Dispositions;quote:Extrait;timeline:Modifications'],
 ['event',3,'history','Événement historique','Début;Fin;Lieu;Protagonistes;Issue','Contexte;timeline:Chronologie;Déroulement;Conséquences'],
 ['war',3,'history','Guerre ou bataille','Date;Lieu;Casus belli;Issue;Changements territoriaux','Contexte;table:Belligérants et commandements;table:Forces et pertes;timeline:Opérations;Conséquences;map:Théâtre des opérations'],
 ['treaty',3,'diplomacy','Traité ou accord','Signature;Lieu;Parties;Négociateurs;Entrée en vigueur;Expiration','Négociations;Clauses;table:Ratifications;Application'],
 ['relations',3,'diplomacy','Relations bilatérales','Premier pays;Second pays;Relations établies le;Ambassadeurs;Ambassades','Histoire;Relations diplomatiques;Coopération économique;timeline:Crises et accords'],
 ['international',3,'diplomacy','Organisation internationale','Création;Siège;Direction;États membres;Langues;Budget','Histoire;Objectifs;org:Institutions;table:Membres;timeline:Élargissements'],
 ['company',4,'country','Entreprise ou organisation','Création;Fondateur;Statut;Siège;Direction;Secteur;Effectif;Chiffre d’affaires','Historique;Activités;org:Gouvernance;table:Actionnariat;table:Résultats'],
 ['economy',4,'country','Économie nationale','Monnaie;PIB;Croissance;Inflation;Dette;Chômage;Année de référence','Histoire économique;table:Indicateurs;Secteurs;Finances publiques;Commerce extérieur'],
 ['building',5,'culture','Monument ou bâtiment','Localisation;Architecte;Construction;Style;Propriétaire;Usage','Histoire;Architecture;Usage;gallery:Galerie;map:Localisation'],
 ['tradition',5,'culture','Tradition ou manifestation','Origine;Lieu;Date;Périodicité;Participants','Origines;Déroulement;Signification;Patrimoine;gallery:Galerie'],
 ['free',6,null,'Article libre','','']
].map(([id,family,section,name,info,plan])=>({id,family,section,name,info,plan}));
export const modules={
 'Politique':'Parti;Circonscription;Mandats','Monarchie et noblesse':'Maison;Règne;Couronnement;Héritier',
 'Armée':'Arme;Grade;Commandements;Campagnes','Religion':'Confession;Ordination;Diocèse',
 'Entreprise':'Société;Fonction;Participations','Arts':'Discipline;Mouvement;Œuvres',
 'Sport':'Discipline;Équipe;Palmarès','Sciences':'Domaine;Laboratoire;Découvertes'
};
export const types={text:'Texte',info:'Infobox',table:'Tableau',timeline:'Chronologie',picture:'Illustration',gallery:'Galerie',arch:'Hémicycle',org:'Organigramme',tree:'Arbre généalogique',map:'Carte',quote:'Citation',succession:'Succession',refs:'Références',related:'Articles connexes'};
export function initial(p){
 const blocks=[];
 if(p.info)blocks.push({type:'info',name:'Informations',data:p.info.split(';').map(k=>k+' : ').join('\n')});
 for(const item of p.plan.split(';').filter(Boolean)){
  const [a,b]=item.split(':');blocks.push({type:b?a:'text',name:b||a,data:''});
 }
 return {schema:1,preset:p.id,blocks,tags:'',log:[]};
}
export function isWiki(w){
 return w?.schema===1&&presets.some(p=>p.id===w.preset)&&Array.isArray(w.blocks)&&w.blocks.every(b=>b&&Object.hasOwn(types,b.type)&&typeof b.name==='string'&&typeof b.data==='string')&&Array.isArray(w.log)&&typeof w.tags==='string';
}
export const lines=s=>s.split('\n').map(l=>l.trim()).filter(Boolean);
export const cells=s=>s.split(/\s*;\s*/);
export function elapsed(from,to){
 if(!/^\d{4}-\d\d-\d\d$/.test(from)||!/^\d{4}-\d\d-\d\d$/.test(to)||from>to)return '';
 const n=Math.floor((Date.parse(to)-Date.parse(from))/86400000);
 return Number.isFinite(n)?n.toLocaleString('fr-FR')+(n===1?' jour':' jours'):'';
}
export function groups(data){
 const rows=lines(data).map(cells).map(([name,n,color,flag])=>({name,seats:Number(n),color:globalThis.EcalyptosHex.normalize(color),coalition:/^(oui|1|x)$/i.test(flag)}));
 const size=rows.reduce((s,r)=>s+r.seats,0);
 return rows.length&&size>0&&size<=5000&&rows.every(r=>r.name&&Number.isInteger(r.seats)&&r.seats>=0&&/^#[a-f0-9]{6}$/i.test(r.color))?{groups:rows,size}:null;
}
export const ballotOptions=[
 {partyId:'blank',name:'Votes blancs',color:'#FFFFFF'},
 {partyId:'invalid',name:'Votes nuls',color:'#9CA3AF'}
];
export const ballotOnly=id=>ballotOptions.some(b=>b.partyId===id);
export function electionPercent(votes,voters){
 if(votes==null||votes===''||!(Number(voters)>0)||!Number.isFinite(Number(votes)))return '';
 return (100*Number(votes)/Number(voters)).toLocaleString('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:2});
}
export function partyDetails(w){
 const info=w.blocks.filter(b=>b.type==='info').map(b=>b.data).join('\n');
 const color=info.match(/^\s*couleurs?\s*:\s*(#?[a-f0-9]{6})\b/im)?.[1];
 return {
  color:globalThis.EcalyptosHex.normalize(w.partyColor)||globalThis.EcalyptosHex.normalize(color)||'#336699',
  start:w.partyStart??info.match(/^\s*fondation\s*:\s*(\d{4}-\d\d-\d\d)\s*$/im)?.[1]??'',
  end:w.partyEnd??info.match(/^\s*dissolution\s*:\s*(\d{4}-\d\d-\d\d)\s*$/im)?.[1]??''
 };
}
export function partyAt(w,day){
 if(!isWiki(w)||w.preset!=='party')return false;
 const {start,end}=partyDetails(w);
 return (!start||day>=start)&&(!end||day<end);
}
export function resultShare(row,voters,inconsistent=false){
 const value=Number(voters)>0&&!inconsistent&&row.votes!==''&&row.votes!=null
  ?100*Number(row.votes)/Number(voters)
  :row.percent===''||row.percent==null?NaN:Number(row.percent);
 return Number.isFinite(value)&&value>=0&&value<=100?value:null;
}
export function tally(m){
 const rows=m.rows||[];
 const voters=Number(m.voters||0),registered=Number(m.registered||0);
 let excluded=0,assigned=0;
 for(const r of rows){
  if(ballotOnly(r.partyId))excluded+=Number(r.votes||0);
  else assigned+=Number(r.votes||0);
 }
 const expressed=Math.max(0,voters-excluded);
 const invalid=!!m.voters&&assigned+excluded>voters;
 return {expressed,excluded,assigned,invalid,remaining:voters-assigned-excluded,
  participation:registered>0&&m.voters!==''&&m.voters!=null?100*voters/registered:null,
  share:r=>ballotOnly(r.partyId)?null:resultShare(r,expressed,invalid)};
}
