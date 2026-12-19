'use strict';
// Git sans checkout. L'index de publication reste separe du dossier de travail.
const fs = require('node:fs'), path = require('node:path');
const {execFileSync} = require('node:child_process');
const {createHash} = require('node:crypto');
process.chdir(path.join(__dirname, '..'));
const url = 'https://github.com/Edgarville/Ecalyptosproject.git';
const repo = '.work/publication', data = repo + '/.git/', cache = data + 'publication.json';
const hash = b => createHash('sha256').update(b).digest('hex');
const git = (args,input) => execFileSync('git',['-C',repo,...args],
  {input,encoding:'utf8',stdio:['pipe','pipe','inherit'],maxBuffer:8*1024*1024}).trim();
const fail = msg => {throw Error(msg)};
function prepare(parent, manifest) {
  const entries = new Map(manifest.files.map(e=>[e.path,e]));
  const names = new Set(entries.keys());
  for(const name of ['package.json','package-lock.json','netlify.toml',
      'codex/institutions.mjs','codex/model.mjs','codex/presets.mjs','codex/encyclopedia.mjs','codex/encyclopedia.css','codex/institutions.css','supabase/migrations/202612190002_institutions.sql','codex/live.mjs','codex/live.css','codex/build.mjs','codex/access.test.mjs','codex/DEPLOIEMENT.md',
      'supabase/migrations/202612180001_codex.sql','supabase/migrations/202612180002_editors.sql','supabase/migrations/202612190001_public.sql','scripts/prepare-github.py','Publier.bat','scripts/publier.cjs','scripts/build-municipal-landscape.cjs',
      'scripts/test-municipal-landscape.cjs','scripts/test-municipal-votes.cjs']) names.add(name);
  for(const dir of ['app','communes','communes_exandria']){
    for(const file of fs.readdirSync(dir,{recursive:true})){
      if(/\.(js|css|webp|png|jpe?g|svg|woff2?|geojson|json)$/i.test(file) && !/(^|[\\/])\./.test(file))
        names.add(dir+'/'+file.replaceAll('\\','/'));
    }
  }
  git(['read-tree',parent]);
  const changes = [];
  function stage(name,b){
    const sha = git(['hash-object','-w','--stdin'],b);
    changes.push('100644 '+sha+'\t'+name+'\n');
  }
  let repack=false;
  console.log('Verification des fichiers et des donnees...');
  manifest.files=[...names].sort().map(name=>{
    if(!/^[a-zA-Z0-9._/-]+$/.test(name)||name.includes('..')||name.startsWith('/')||
      !fs.realpathSync(name).startsWith(process.cwd()+path.sep)||!fs.lstatSync(name).isFile()) fail('Chemin invalide : '+name);
    const b=fs.readFileSync(name), sha256=hash(b), prev=entries.get(name);
    const packed=prev?.packed || b.length>48*1024*1024;
    if(packed) repack ||= sha256!==prev?.sha256;
    else stage(name,b);
    return {path:name,bytes:b.length,sha256,packed,publish:!!prev?.publish||name.startsWith('app/')||/^communes(_exandria)?\/.*\.js$/.test(name)};
  });
  const published=new Set(manifest.files.filter(f=>f.publish).map(f=>f.path));
  for(const file of ['index.html','edgarville.html','exandria.html','app/edgarville-data.js','app/exandria-data.js']){
    const pattern=file.endsWith('.html')?/(?:src|href)=["']([^"']+)/g:/"((?:communes|communes_exandria)\/[^"\r\n]+\.js)"/g;
    for(const [,ref] of fs.readFileSync(file,'utf8').matchAll(pattern))
      if(!/^(https?:|data:|#)/.test(ref)&&!published.has(ref.split(/[?#]/)[0])) fail('Dependance manquante : '+ref);
  }
  if(repack){
    console.log('Donnees modifiees, compression...');
    const tmp=fs.mkdtempSync(data+'pack-'), archive=tmp+'/data.tar.gz';
    fs.writeFileSync(tmp+'/files',manifest.files.filter(f=>f.packed).map(f=>f.path+'\n').join(''));
    execFileSync('tar',['--format','ustar','-czf',archive,'-T',tmp+'/files'],{stdio:'inherit'});
    const old=new Set(manifest.parts.map(p=>p.path));
    manifest.parts=[];
    const fd=fs.openSync(archive,'r'),buf=Buffer.alloc(4194304);
    for(let n;(n=fs.readSync(fd,buf,0,buf.length,null))>0;){
      const name='project-data/part-'+String(manifest.parts.length+1).padStart(4,'0')+'.bin';
      const b=buf.subarray(0,n);
      stage(name,b); old.delete(name);
      manifest.parts.push({path:name,bytes:n,sha256:hash(b)});
    }
    fs.closeSync(fd);
    for(const name of old) changes.push('0 '+'0'.repeat(40)+'\t'+name+'\n');
    fs.unlinkSync(archive);fs.unlinkSync(tmp+'/files');fs.rmdirSync(tmp);
  }
  stage('project-data/manifest.json',Buffer.from(JSON.stringify(manifest,null,2)+'\n'));
  git(['update-index','--index-info'],changes.join(''));
  const tree=git(['write-tree','--missing-ok']);
  console.log(published.size+' fichiers publics. Arbre Git : '+tree);
  return tree;
}
function main(){
  if(!fs.existsSync(data)){
    fs.mkdirSync('.work',{recursive:true});
    execFileSync('git',['clone','--filter=blob:none','--no-checkout','--depth=1','--branch','main',url,repo],{stdio:'inherit'});
  }
  if(git(['remote','get-url','origin'])!==url) fail('Depot inattendu');
  git(['fetch','--filter=blob:none','origin','main']);
  const parent=git(['rev-parse','FETCH_HEAD']);
  if(fs.existsSync(cache)&&JSON.parse(fs.readFileSync(cache)).head!==parent)
    fail('La branche main a change en ligne. Synchroniser avant publication.');
  const raw=git(['show',parent+':project-data/manifest.json']);
  const tree=prepare(parent,JSON.parse(raw));
  if(tree===git(['rev-parse',parent+'^{tree}'])) return console.log('Deja a jour.');
  console.log(git(['diff','--cached','--name-status','--no-renames',parent]));
  if(process.argv.includes('--check')) return console.log('Controle termine sans envoi.');
  const commit=git(['-c','user.name=Edgarville','-c','user.email=369447253+Edgarville@users.noreply.github.com','commit-tree',tree,'-p',parent,'-m','Actualiser Ecalyptos '+new Date().toISOString()]);
  execFileSync('git',['-C',repo,'-c','credential.helper=','-c','credential.helper=manager','push','origin',commit+':refs/heads/main'],{stdio:'inherit'});
  fs.writeFileSync(cache,JSON.stringify({head:commit}));
  console.log('Publication GitHub terminee : '+commit);
}
if(require.main===module)try{main()}catch(e){console.error(e.message);process.exitCode=1}
module.exports={prepare};

