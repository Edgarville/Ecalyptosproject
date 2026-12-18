(() => {
  const chapters=['Pays','Politique','Culture','Histoire','Diplomatie','Personnages'];
  const normalize=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const book=document.createElement('dialog');
  book.id='country-codex';
  book.setAttribute('aria-label','Codex national');
  document.body.append(book);
  book.innerHTML=`
    <div class="cx-top">
      <button class="cx-back" aria-label="Article précédent">←</button>
      <div><b>Codex</b><span></span></div>
      <small>Édition de démonstration</small>
      <button class="cx-close" aria-label="Revenir à la carte">×</button>
    </div>
    <div class="cx-tabs" aria-label="Rubriques"></div>
    <div class="cx-body">
      <div class="cx-nav">
        <input type="search" placeholder="Rechercher dans le Codex" aria-label="Rechercher dans le Codex du pays">
        <div class="cx-list"></div>
      </div>
      <div class="cx-reading">
        <div class="cx-text" aria-live="polite"></div>
        <div class="cx-side"></div>
      </div>
    </div>`;
  const q=s=>book.querySelector(s), search=q('input'), list=q('.cx-list'), text=q('.cx-text'), side=q('.cx-side');
  const add=(parent,tag,value,cls)=>{
    const el=document.createElement(tag);
    if(cls)el.className=cls;
    if(value!=null)el.textContent=value;
    parent.append(el);
    return el;
  };
  let pages,current,trail,context;
  function catalogue({name,nations,people,traditions,parliament}){
    const pages={};
    function put(id,section,title,intro,blocks,links,extra={}){
      pages[id]={id,section,title,intro,blocks,links,...extra};
    }
    put('country',0,name,'Des premiers comptoirs aux institutions contemporaines, le fleuve relie les provinces et rythme la vie des villes.',[
      ['Le territoire','La capitale s’est développée à la rencontre de deux routes marchandes. Sur la rive haute se trouvent les archives et les palais publics. La rive basse accueille les halles, les ateliers et le port fluvial.'],
      ['La vie publique','Chaque année, les délégations provinciales rejoignent la capitale pour l’ouverture de la session parlementaire. Le premier soir, les habitants illuminent les quais.']
    ],['regions','p0','assembly','t0','history']);
    put('regions',0,'Provinces et villes','Les villes du fleuve ont longtemps conservé leurs propres chartes.',[
      ['La capitale','Le vieux pont relie la place du Parlement au quartier des imprimeurs. Une dalle de cuivre y signale la hauteur de la grande crue de 1842.'],
      ['Les marches du Nord','Dans les vallées, les communes se partagent les pâturages et entretiennent les chemins de col. Le conseil de vallée se réunit à tour de rôle dans chaque bourg.']
    ],['flood','t1','country']);
    put('symbols',0,'Emblèmes et devise','« D’une rive à l’autre » est la devise que portent les actes officiels.',[
      ['Le sceau national','Deux arches encadrent une étoile à huit branches. À l’origine, la marque permettait de reconnaître les marchandises affranchies du péage.'],
      ['Les couleurs','Le bleu indigo rappelle les étoffes des teinturiers. Le fil d’or des étendards de cérémonie est réservé aux ateliers de la capitale.']
    ],['t2','pact']);
    put('assembly',1,parliament?.split(' · ')[0]||'Parlement','Les élus débattent des lois et votent le budget national. La répartition des groupes ci-dessous est fictive.',[
      ['Travaux parlementaires','Les commissions examinent les textes avant leur inscription à l’ordre du jour. Le mercredi est réservé aux questions au gouvernement.'],
      ['La présidence','La première séance de chaque législature est consacrée à l’élection de la présidence, au scrutin secret.']
    ],['p4','p5','cabinet']);
    put('cabinet',1,'Gouvernement','Le conseil des ministres se réunit chaque semaine dans l’ancienne maison des guildes.',[
      ['Programme de la session','La modernisation des ports et la sauvegarde des lignes ferroviaires régionales figurent en tête du calendrier.']
    ],['p1','p2','p3','assembly']);
    people.forEach(([title,role,bio,photo],i)=>put('p'+i,i===6?2:i===0?0:1,title,bio,[
      ['Parcours',[
        'Les premiers conseils de quartier naissent pendant le second mandat municipal de Camille.',
        'Alex débute comme ingénieur des ponts avant de rejoindre le conseil municipal du port.',
        'En poste dans les îles du Sud, Lou crée un réseau de bourses pour les élèves des écoles maritimes.',
        'Robin publie chaque printemps une édition commentée des comptes publics.',
        'Sacha fait numériser les registres de séance conservés depuis la première législature.',
        'La pétition lancée par Alix réunit les maires de vingt-sept communes de montagne.',
        'Le premier roman de Charlie, Les Deux Rives, suit une famille de passeurs pendant la grande crue.'
      ][i]]
    ],i===6?['flood','t1']:i>=4?['assembly','cabinet']:['cabinet','country'],{photo,role}));
    put('heritage',2,'Arts et traditions','Sur les deux rives, les fêtes populaires mêlent musique, lumière et savoir-faire textile.',[
      ['Transmission','Les écoles accueillent chaque hiver un artisan ou une chorale de village. Les élèves recueillent les récits familiaux et les déposent aux archives municipales.'],
      ['La saison des fêtes','Dès le dégel, les bateliers ouvrent les festivités en transportant les premières lanternes depuis les villages en amont.']
    ],['t0','t1','t2','p6']);
    traditions.forEach(([title,role,bio],i)=>put('t'+i,2,title,bio,[
      ['Origines',[
        'Les lanternes guidaient autrefois les barques de secours. La procession reprend le trajet des sauveteurs de 1842.',
        'Les passeurs chantaient pour signaler leur position les jours de brume. Les familles ont conservé les mélodies en y ajoutant des couplets.',
        'Les teinturiers utilisaient les bassins des anciens moulins. Leur marque figure encore sur les bannières du Parlement.'
      ][i]]
    ],['heritage',i===2?'symbols':'flood','p6'],{role}));
    const eras=[
      ['pact','1124','Le pacte des cités','Sept ports décident de supprimer les péages entre leurs quais.','Les délégués déposent un exemplaire du pacte dans chaque ville. Un conseil commun arbitre les litiges commerciaux.','symbols'],
      ['flood','1842','La grande crue','Une nuit de printemps, le fleuve recouvre les quartiers bas de la capitale.','Les habitants allument des lanternes pour guider les secours. La reconstruction donne naissance aux premiers quais de pierre.','t0'],
      ['charter','1918','La charte des provinces','Une assemblée de délégués redéfinit les rapports entre la capitale et les provinces.','La charte confie aux communes la gestion des écoles et impose la publication annuelle du budget national.','assembly'],
      ['today','2093','La session des transports','Les élus ouvrent une enquête sur la desserte des vallées.','Les auditions réunissent compagnies ferroviaires, maires et associations de voyageurs. Le tracé de la future ligne reste en discussion.','p5']
    ];
    put('history',3,'Chronologie nationale','Sélectionnez une date pour explorer un épisode de l’histoire du pays.',[],eras.map(e=>e[0]));
    for(const [id,date,title,intro,body,link] of eras)put(id,3,title,intro,[['Conséquences',body]],['history',link],{date});

    // Relations de démonstration réciproques, indépendantes du lore officiel.
    const partners=nations.filter(n=>!n.startsWith('Pays sans nom ')).sort((a,b)=>a.localeCompare(b,'fr'));
    const pos=partners.indexOf(name);
    const relations=[
      [1,'Alliance','Défense commune','Les deux États organisent chaque printemps un exercice de secours en mer et partagent leurs relevés hydrographiques.','treaty'],
      [-1,'Alliance','Défense commune','Les deux États organisent chaque printemps un exercice de secours en mer et partagent leurs relevés hydrographiques.','treaty'],
      [2,'Coopération','Échanges universitaires','Les universités partenaires reconnaissent leurs diplômes et financent cinquante séjours par année.','mission'],
      [-2,'Coopération','Échanges universitaires','Les universités partenaires reconnaissent leurs diplômes et financent cinquante séjours par année.','mission'],
      [Math.floor(partners.length/2),'Tensions','Droits de pêche','Les licences de pêche font l’objet de négociations. Une commission mixte doit rendre ses conclusions avant la prochaine saison.','summit']
    ];
    const bilateral=relations.map(([offset,role,topic,body,related],i)=>{
      const other=partners[(Math.max(0,pos)+offset+partners.length)%partners.length];
      const id='partner'+i;
      put(id,4,other,topic,[['État des relations',body]],['foreign',related,'p2'],{role});
      return id;
    });
    put('foreign',4,'Relations internationales','La diplomatie du pays s’organise autour des routes maritimes, des accords de défense et des échanges universitaires.',[],['p2','treaty','mission','summit'],{bilateral});
    put('treaty',4,'Pacte des détroits','Signé en 2076, le pacte organise l’assistance mutuelle en mer.',[
      ['Engagements','Les signataires maintiennent des équipes de sauvetage et garantissent le libre passage des convois humanitaires.'],
      ['Conseil des signataires','Les ministres des Affaires étrangères se réunissent tous les deux ans pour actualiser les cartes de navigation.']
    ],['partner0','partner1','p2','foreign']);
    put('mission',4,'Réseau diplomatique','Les ambassades assurent la représentation du pays et la protection des ressortissants.',[
      ['Service culturel','Les attachés culturels sélectionnent les projets de traduction et accueillent les étudiants boursiers.'],
      ['Service consulaire','Les consulats des ports instruisent les demandes de visa et assistent les équipages en escale.']
    ],['p2','partner2','partner3','foreign']);
    put('summit',4,'Conférence des littoraux','Les délégations cherchent un compromis sur la pêche en haute mer.',[
      ['Ordre du jour','Les représentants des ports proposent un calendrier commun de fermeture saisonnière. Les négociations se poursuivent à huis clos.']
    ],['partner4','p2','treaty','foreign']);
    put('directory',5,'Annuaire national','Retrouvez les personnalités du pays par fonction et accédez à leur biographie.',[],['country','cabinet','foreign','heritage']);
    const categories=['Institutions','Gouvernement','Diplomatie','Gouvernement','Institutions','Vie politique','Culture'];
    people.forEach((_,i)=>{
      const p=pages['p'+i];
      p.category=categories[i];
      if(i===2)p.links.unshift('foreign','mission');
      p.links.push('directory');
    });
    return pages;
  }
  function link(parent,id,cls){
    const p=pages[id],b=add(parent,'button',null,cls);
    if(p.photo){const img=add(b,'img');img.src=p.photo;img.alt='';}
    if(p.date)add(b,'b',p.date);
    const label=add(b,'span',p.title);
    if(p.role)add(label,'small',p.role);
    b.onclick=()=>go(id);
    return b;
  }
  function menu(){
    const term=normalize(search.value.trim());
    list.replaceChildren();
    for(const [i,title] of chapters.entries()){
      if(!term&&i!==(pages[current].category?5:pages[current].section))continue;
      const matches=Object.values(pages).filter(p=>(p.section===i||(!term&&i===5&&p.category))&&normalize([p.category,p.title,p.intro,p.date,p.role,...p.blocks.flat()].join(' ')).includes(term));
      if(matches.length)add(list,'small',title);
      matches.forEach(p=>{if(link(list,p.id).isConnected&&p.id===current)list.lastChild.setAttribute('aria-current','page');});
    }
    if(!list.children.length)add(list,'p','Aucun article trouvé.');
    list.scrollTop=0;
  }
  function directory(){
    const filters=add(text,'div',null,'cx-filters'),grid=add(text,'div',null,'cx-grid');
    const people=Object.values(pages).filter(p=>p.category).sort((a,b)=>a.title.localeCompare(b.title,'fr'));
    for(const category of ['Tous',...new Set(people.map(p=>p.category))]){
      const button=add(filters,'button',category);
      button.onclick=()=>{
        for(const b of filters.children)b.setAttribute('aria-pressed',String(b===button));
        grid.replaceChildren();
        for(const person of people)if(category==='Tous'||person.category===category)link(grid,person.id,'cx-person');
      };
    }
    filters.firstChild.click();
  }
  function go(id,remember=true){
    if(remember&&current&&current!==id)trail.push(current);
    current=id;
    const p=pages[id];
    search.value='';menu();
    q('.cx-back').disabled=!trail.length;
    [...q('.cx-tabs').children].forEach((b,i)=>b.setAttribute('aria-pressed',String(i===(p.category?5:p.section))));
    text.replaceChildren();side.replaceChildren();
    add(text,'small',[chapters[p.category?5:p.section],p.date||p.role].filter(Boolean).join('  /  '));
    add(text,'h2',p.title);
    add(text,'p',p.intro,'cx-intro');
    if(id==='directory')directory();
    if(p.bilateral){
      add(text,'h3','Relations bilatérales');
      p.bilateral.forEach(key=>link(text,key,'cx-relation'));
    }
    if(id==='assembly')text.insertAdjacentHTML('beforeend',context.chamber(context.seats));
    if(id==='history')p.links.forEach(key=>link(text,key,'cx-event'));
    if(id==='cabinet')p.links.slice(0,3).forEach(key=>link(text,key,'cx-member'));
    for(const [h,body] of p.blocks){add(text,'h3',h);add(text,'p',body);}
    if(p.photo){const img=add(side,'img',null,'cx-photo');img.src=p.photo;img.alt=p.title;}
    else if(context.path){
      const box=context.path.getBBox();
      if(box.width&&box.height){
        const map=document.createElementNS('http://www.w3.org/2000/svg','svg');
        map.setAttribute('viewBox',[box.x,box.y,box.width,box.height].join(' '));
        const shape=document.createElementNS(map.namespaceURI,'path');
        shape.setAttribute('d',context.path.getAttribute('d'));shape.setAttribute('fill-rule','evenodd');
        map.append(shape);side.append(map);
      }
    }
    add(side,'small','Repères');
    add(side,'b',context.name);
    add(side,'p',context.population?context.population.toLocaleString('fr-FR')+' habitants':'Population à renseigner');
    if(p.section===1)add(side,'p',context.seats+' sièges'+(context.parliament?'':' (exemple)'));
    add(side,'small','À explorer');
    (id==='history'?['regions','assembly','heritage']:id==='cabinet'?['assembly','p0']:p.links).forEach(key=>link(side,key));
    q('.cx-reading').scrollTop=0;
  }
  chapters.forEach((title,i)=>add(q('.cx-tabs'),'button',title).onclick=()=>go(['country','assembly','heritage','history','foreign','directory'][i]));
  q('.cx-back').onclick=()=>{if(trail.length)go(trail.pop(),false);};
  q('.cx-close').onclick=()=>book.close();
  search.oninput=menu;
  book.onkeydown=e=>{
    e.stopPropagation();
    if(e.target===search&&e.key==='Enter')list.querySelector('button')?.click();
    if(e.key==='Escape'&&search.value){e.preventDefault();search.value='';menu();}
  };
  window.openCountryCodex=(data,start)=>{
    context=data;pages=catalogue(data);trail=[];current=null;
    q('.cx-top span').textContent=data.name;
    book.showModal();go(start);
  };
})();
