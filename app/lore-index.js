(() => {
  const facts = {
    edgarville: {seats:397, parliament: 'Diète edgarvilloise · 397 sièges'},
    exandria: {seats:721, parliament: 'Assemblée d’Exandria · 721 sièges'}
  };
  // Populations du lore, indépendantes des bases électorales.
  const populations = {
    edgarville: 2500000000, exandria: 1750000000, tentres: 250000000,
    vesperal: 477500000, bavaria: 275000000, dow: 50000000,
    'continent-occidental-pays-rouge': 750000000,
    'continent-occidental-pays-bleu': 750000000,
    'continent-occidental-pays-turquoise': 750000000,
    'continent-occidental-pays-jaune': 400000000,
    'continent-occidental-pays-jaune-clair': 50000000,
    'continent-extreme-orient-pays-nord-ouest': 150000000,
    'continent-extreme-orient-pays-nord-est': 325000000,
    'continent-extreme-orient-pays-est': 100000000,
    'continent-extreme-orient-pays-ouest': 22500000,
    'continent-extreme-orient-pays-sunnington': 500000000,
    'continent-extreme-orient-pays-iles-bleues': 100000000,
    'continent-extreme-orient-pays-ile-sud-ouest': 262500000,
    'continent-boreal-pays-dymamo': 247000000,
    'continent-boreal-pays-danzing': 17500000,
    'continent-boreal-pays-holy': 20000000,
    'continent-boreal-pays-coral': 40000000,
    'continent-boreal-pays-filot': 50000000,
    'continent-boreal-pays-meridgo': 12500000,
    'continent-boreal-pays-baffen': 10000000,
    'continent-boreal-pays-truman': 150000000,
    'continent-polaire-pays-litwak': 750000000,
    'continent-polaire-pays-polaris': 750000000,
    'continent-polaire-pays-galice': 90000000,
    'continent-polaire-pays-roxane': 10000000,
    'continent-polaire-pays-luvonskaya': 50000000,
    'continent-polaire-pays-ste-marie': 225000000,
    'continent-polaire-pays-hemizdore': 50000000,
    'continent-polaire-pays-nublan': 185000000
  };
  const unplaced = {
    Bolina: 50000000, Cameros: 300000, Lindseycole: 170000, Oflax: 50000000,
    Pasadena: 100000000, 'Port Royal de Mely': 22500000, Riviera: 100000000,
    'Union Cottentaque': 13500000
  };
  const portraits = ['cdu','ap','pciv','psd','pcn','lnr','dci'];
  const roles = [
    ['Camille Vernier','Chef de l’État','Après deux mandats à la tête de la capitale, Camille accède à la présidence. Son premier discours porte sur les liens entre les régions et la capitale.'],
    ['Alex Morel','Chef du gouvernement','Ancien maire d’une ville portuaire, Alex forme un gouvernement de coalition après six semaines de négociations.'],
    ['Lou Delcourt','Affaires étrangères','Après dix ans dans les ambassades du continent austral, Lou conduit les négociations sur les accords maritimes.'],
    ['Robin Valmont','Finances','Économiste de formation, Robin a dirigé la commission du budget avant de rejoindre le gouvernement.'],
    ['Sacha Lenoir','Présidence du Parlement','Élu à la présidence au troisième tour, Sacha a ouvert les travaux des commissions au public.'],
    ['Alix Mercier','Opposition parlementaire','Alix entre en politique lors de la campagne pour la sauvegarde des lignes ferroviaires régionales.'],
    ['Charlie Derval','Littérature','Charlie fonde une revue indépendante et lance un festival itinérant pour faire connaître les auteurs des petites villes.']
  ];
  const traditions = [
    ['La nuit des lanternes','Fête populaire','Au premier soir du printemps, chaque famille dépose une lanterne de papier sur le rebord de sa fenêtre. Les musiciens parcourent les rues jusqu’à l’aube.'],
    ['Les chants de passage','Patrimoine oral','Deux chœurs se répondent depuis les rives opposées d’un cours d’eau. Les couplets racontent les départs et les retours des voyageurs.'],
    ['Les étoffes indigo','Artisanat','Des motifs géométriques sont tracés à la cire avant la teinture. Chaque atelier signe ses pièces par une bordure qui lui est propre.']
  ];
  const icons = {
    Pays:'<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
    Politique:'<path d="M2 9l10-6 10 6H2Zm3 3v6m5-6v6m4-6v6m5-6v6M2 21h20"/>',
    Culture:'<path d="M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14"/>',
    Liste:'<path d="M4 6h2m4 0h10M4 12h2m4 0h10M4 18h2m4 0h10"/>'
  };
  const icon = key => `<svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round">${icons[key]}</svg>`;
  /* ParliamentArch 1.1.2, geometry.py — adaptation JS, DEFAULT, arc de 180°.
BSD 3-Clause License

Copyright (c) 2024, Gouvernathor

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its
   contributors may be used to endorse or promote products derived from
   this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
  */
  function archGeometry(count) {
    let rows=0, thickness, capacities, total;
    do {
      thickness=1/(4*++rows-2);
      capacities=Array.from({length:rows},(_,i)=>Math.floor(Math.PI*(0.5+2*i*thickness)/(2*thickness)));
      total=capacities.reduce((a,b)=>a+b,0);
    } while(total<count);
    const seats=[];
    capacities.forEach((capacity,i)=>{
      const quota=count/total*capacity;
      // Comme round() en Python, arrondir les demi-entiers au nombre pair.
      const rounded=quota%1===0.5?2*Math.round((quota-0.5)/2):Math.round(quota);
      const n=i===rows-1?count-seats.length:rounded;
      const radius=0.5+2*i*thickness;
      const margin=Math.asin(thickness/radius);
      const step=n>1?(Math.PI-2*margin)/(n-1):0;
      for(let j=0;j<n;j++){
        const angle=n===1?Math.PI/2:margin+j*step;
        seats.push({angle,x:1+radius*Math.cos(angle),y:radius*Math.sin(angle)});
      }
    });
    seats.sort((a,b)=>b.angle-a.angle);
    return {seats,radius:thickness*0.8};
  }
  window.codexArch=archGeometry;
  function chamber(count) {
    const colors = ['#9e4545','#ba8734','#44846c','#244e71'];
    const groups = [0,.23,.41,.69,1].map(x=>Math.round(x*count));
    const {seats,radius}=archGeometry(count);
    const dots=seats.map(({x,y},index)=>{
      const color=colors[groups.findIndex(limit=>limit>index)-1];
      return `<circle cx="${(5+175*x).toFixed(2)}" cy="${(180-175*y).toFixed(2)}" r="${(175*radius).toFixed(2)}" fill="${color}"/>`;
    }).join('');
    return `<svg class="lore-chart" role="img" aria-label="Répartition fictive de ${count} sièges" viewBox="0 0 360 185">${dots}<text x="180" y="155" text-anchor="middle" fill="#183e39" font-size="24">${count}</text><text x="180" y="173" text-anchor="middle" font-size="11">sièges</text></svg>
      <div class="lore-key">${colors.map((color,i)=>`<span style="border-color:${color}">Groupe ${'ABCD'[i]} · ${groups[i+1]-groups[i]}</span>`).join('')}</div>`;
  }
  window.mountLoreIndex = (root, svg) => {
    const tabs=['Pays','Politique','Culture'];
    root.innerHTML=`
      <label class="lore-list" title="Répertoire des pays">${icon('Liste')}<select aria-label="Répertoire des pays"><option value="">Tous les pays</option></select></label>
      <aside aria-labelledby="lore-title" inert>
        <div class="lore-rail" role="tablist" aria-label="Fiche du pays" aria-orientation="vertical">
          ${tabs.map(t=>`<button role="tab" id="lore-${t}" aria-controls="lore-page"><i>${icon(t)}</i>${t}</button>`).join('')}
        </div>
        <div class="lore-main">
          <div class="lore-head"><span></span><button aria-label="Fermer la fiche">×</button></div>
          <h2 id="lore-title"></h2>
          <div id="lore-page" role="tabpanel"></div>
        </div>
      </aside>
      <article inert aria-labelledby="lore-name">
        <div class="lore-head">Exemple <button aria-label="Fermer le détail">×</button></div>
        <img alt=""><h2 id="lore-name"></h2><strong></strong><p></p>
      </article>`;
    const get=s=>root.querySelector(s), picker=get('select'), drawer=get('aside'), detail=get('article'), page=get('#lore-page');
    const buttons=[...root.querySelectorAll('[role=tab]')];
    let unnamed=0, active, timer, current, people;
    const countries = new Map(window.MapAtlasDesign.countries.map(({id,name}, i) =>
      [id, {label: name || 'Pays sans nom ' + (++unnamed), i}]));
    for(const [id,c] of [...countries].sort((a,b)=>a[1].label.localeCompare(b[1].label,'fr')))
      picker.add(new Option(c.label,id));
    const group=document.createElement('optgroup');
    group.label='Pays à localiser sur la carte';
    for(const label of Object.keys(unplaced)){
      countries.set(label,{label,i:countries.size});
      group.append(new Option(label,label));
    }
    picker.append(group);
    function retract(restore=false){
      clearTimeout(timer);
      const previous=active;
      active=null;
      previous?.setAttribute('aria-expanded','false');
      detail.inert=true;
      if(restore) previous?.focus({preventScroll:true});
    }
    function delay(){clearTimeout(timer);timer=setTimeout(()=>retract(),220);}
    detail.onpointerenter=()=>clearTimeout(timer);
    detail.onpointerleave=e=>{if(e.pointerType==='mouse')delay();};
    detail.onfocusin=()=>clearTimeout(timer);
    detail.onfocusout=e=>{if(!detail.contains(e.relatedTarget))delay();};
    get('article button').onclick=()=>retract(true);
    function entry([name,role,bio,photo],style='',host=page){
      const b=document.createElement('button');
      b.className='lore-entry '+style;
      b.setAttribute('aria-expanded','false');
      b.innerHTML='<span><b></b><small></small></span>';
      b.querySelector('b').textContent=name;
      b.querySelector('small').textContent=role;
      if(photo){const img=new Image();img.src=photo;img.alt='';b.prepend(img);}
      function show(){
        retract();
        active=b;b.setAttribute('aria-expanded','true');
        get('#lore-name').textContent=name;
        get('article strong').textContent=role;
        get('article p').textContent=bio;
        const image=get('article img');
        const src=b.dataset.photo||photo;image.hidden=!src;if(src)image.src=src;
        detail.inert=false;detail.scrollTop=0;
      }
      if(style!=='codex'){
        b.onpointerenter=e=>{if(e.pointerType==='mouse')show();};
        b.onpointerleave=e=>{if(e.pointerType==='mouse')delay();};
      }
      b.onblur=e=>{if(active===b&&!detail.contains(e.relatedTarget))delay();};
      b.onclick=e=>{
        if(active===b && (style==='codex'||e.pointerType==='touch'||!e.detail))return retract();
        show();
        if(!e.detail)get('article button').focus({preventScroll:true});
      };
      host.append(b);return b;
    }
    function tab(i){
      retract();
      buttons.forEach((b,j)=>{b.setAttribute('aria-selected',String(j===i));b.tabIndex=j===i?0:-1;});
      page.setAttribute('aria-labelledby',buttons[i].id);
      page.replaceChildren();
      function heading(text){const h=document.createElement('h3');h.textContent=text;page.append(h);}
      const parliament=facts[current]?.parliament;
      if(i===0){
        if(!window.codexLive)entry(people[0],'leader');
        const dl=document.createElement('dl');
        for(const [label,value] of [['Population',(populations[current]??unplaced[current])?.toLocaleString('fr-FR')],['Capitale',null],['Régime politique',null],['Parlement',parliament]]){
          if(window.codexLive&&label!=='Population')continue;
          const dt=document.createElement('dt'),dd=document.createElement('dd');
          dt.textContent=label;dd.textContent=value??'À renseigner';dl.append(dt,dd);
        }
        page.append(dl);
      }else if(window.codexLive){
        heading(tabs[i]);
        
        const info=document.createElement('p');
        info.textContent='Consultez les fiches des joueurs dans le Codex.';
        page.append(info);
      }else if(i===1){
        if(parliament!==null){
          heading(parliament??'Parlement · exemple');
          page.insertAdjacentHTML('beforeend',chamber(facts[current]?.seats??150));
          entry(people[4]);
        }
        heading('Gouvernement');people.slice(1,4).forEach(p=>entry(p));
        heading('Vie politique');entry(people[5]);
      }else{
        heading('Traditions');traditions.forEach(t=>entry(t));
        heading('Figures culturelles');entry(people[6]);
      }

      if(window.codexInstitutions&&i<2){
        const host=document.createElement('div');page.prepend(host);
        window.codexInstitutions.show(host,current,i?'politics':'country',{hover:entry})
          .catch(()=>host.textContent='Institutions indisponibles.');
      }
      const open=document.createElement('button');
      open.className='lore-entry codex';
      open.innerHTML='<span><b>Ouvrir le Codex</b><small>Pays · Politique · Culture · Histoire · Diplomatie · Personnages</small></span>';
      open.onclick=()=>{
        retract();
        window.openCountryCodex({
          countryId:current,name:countries.get(current).label,nations:[...countries.values()].map(c=>c.label),people,traditions,parliament,chamber,
          seats:facts[current]?.seats??150,population:populations[current]??unplaced[current],
          path:svg.querySelector('.lore-selected')
        },['country','assembly','heritage'][i]);
      };
      page.prepend(open);
      open.style.marginBottom='14px';
      get('.lore-main').scrollTop=0;
    }
    buttons.forEach((b,i)=>{
      b.onclick=()=>tab(i);
      b.onkeydown=e=>{
        const j={ArrowDown:(i+1)%3,ArrowUp:(i+2)%3,Home:0,End:2}[e.key];
        if(j!==undefined){e.preventDefault();tab(j);buttons[j].focus();}
      };
    });
    window.addEventListener('codex-updated',()=>{
      if(current&&!root.hidden)tab(buttons.findIndex(b=>b.getAttribute('aria-selected')==='true'));
    });
    function select(id){
      retract();
      current=id;
      const country=countries.get(id);
      svg.querySelector('.lore-selected')?.classList.remove('lore-selected');
      picker.value=country?id:'';
      drawer.inert=!country;
      root.classList.toggle('is-open',!!country);
      if(!country)return;
      svg.querySelector('[data-atlas-country="'+CSS.escape(id)+'"]')?.classList.add('lore-selected');
      get('.lore-head span').textContent=window.codexLive?'Écalyptos / Codex':(unplaced[id]?'À localiser':'Écalyptos')+' / Contenu illustratif';
      get('#lore-title').textContent=country.label;
      people=roles.map((p,j)=>[...p,'app/images/leaders/'+portraits[(country.i+j)%portraits.length]+'.png']);
      tab(0);
    }
    function close(){select(null);picker.focus({preventScroll:true});}
    get('aside .lore-head button').onclick=close;
    picker.onchange=()=>select(picker.value);
    root.addEventListener('wheel',e=>e.stopPropagation(),{passive:true});
    root.addEventListener('keydown',e=>{if(e.key!=='Escape')e.stopPropagation();});
    document.addEventListener('keydown',e=>{
      if(e.key==='Escape'&&!root.hidden&&!drawer.inert)active?retract(true):close();
    });
    return {select,setEnabled(on){root.hidden=!on;if(!on)select(null);}};
  };
})();

