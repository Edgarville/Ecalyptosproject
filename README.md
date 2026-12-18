# Carte d'Edgarville

Le déploiement GitHub/Netlify et la restauration des données après clonage sont
décrits dans [DEPLOYMENT.md](DEPLOYMENT.md). Le build est configuré dans
`netlify.toml`.

## Deux pages indépendantes

Ouvrir `edgarville.html` ou `exandria.html` dans le dossier du projet.
`index.html` reste une entrée compatible : il ouvre Edgarville et transmet
les réglages enregistrés par l'ancienne page. `index.html?country=exandria`
ouvre directement Exandria. Les trois entrées fonctionnent localement,
sans serveur ni service externe.

Les deux HTML font environ 38 ko chacun. Le code de l'interface et de la
navigation est commun dans `app/runtime.js`, les styles dans `app/styles.css`.
Les données détaillées sont séparées dans `app/edgarville-data.js` et
`app/exandria-data.js` ; chaque page charge uniquement son pays. Les
contours nécessaires à la représentation des pays voisins sont conservés.
Les GeoJSON, populations, coefficients, découpages et moteurs de calcul
restent inchangés. Les sources exactes nécessaires aux Workers et aux
aperçus SVG restent disponibles malgré l'externalisation des scripts.

Le menu du drapeau ouvre l'autre page. Un état compact transporte les
réglages, les partis personnalisés, la vue et la progression du dépouillement.
À la reprise, les mêmes voix sont reconstituées avec la graine enregistrée,
puis le dépouillement retrouve son point exact et son état de pause.
Les modifications des formulaires faites après le calcul sont conservées
séparément des paramètres de cette élection. Ce mécanisme fonctionne aussi
si le navigateur isole le stockage des fichiers HTML locaux.

Conserver ensemble les HTML, le dossier `app`, les dossiers `communes`,
`communes_exandria` et les autres fichiers du projet. Les communes détaillées
continuent à être chargées à la demande. Les HTML utilisent désormais les
ressources de ce dossier et ne sont plus des fichiers autonomes à déplacer
isolément.

Les ressources référencées au démarrage totalisent environ 108,7 Mo pour
Edgarville (−22,4 %) et 34,4 Mo pour Exandria (−75,4 %), contre 140,1 Mo
pour l'ancien HTML. Ces chiffres mesurent les fichiers à charger, pas un
temps d'ouverture sur un appareil donné. Le bilan de conservation des données,
des calculs, des vues et du dépouillement figure dans
`validation_separation_pages.json`.

Pour la maintenance, conserver les sources des Workers dans
`app/worker-sources.js` identiques aux trois bibliothèques correspondantes
de `app/engines/`. Le texte CSS de `app/map-styles.js`, utilisé par les
aperçus SVG locaux, doit rester identique à `app/styles.css`.

## Participation tirée au lancement

Chaque nouveau scrutin lancé dans l'interface commence par un tirage
uniforme de participation au centième de point, bornes incluses :

- **Edgarville : de 85,00 % à 97,00 %**, sur **2 250 000 000 inscrits**.
  Tous les habitants sont inscrits au titre du vote familial, y compris
  les effectifs d'outre-mer et de l'étranger déjà intégrés au modèle.
- **Exandria : de 70,00 % à 95,00 %**, sur **1 277 500 000 inscrits**.

Le nombre national de suffrages est calculé automatiquement à partir de
ce taux, avec arrondi entier exact. Le champ correspondant est en lecture
seule. Le taux à deux décimales est affiché dans les paramètres et les
résultats ; il reste fixe pendant le dépouillement, les pauses et les
changements de page. Les volumes locaux ne dépassent pas les inscrits.

Le module commun `participation.js` utilise un flux aléatoire distinct de
celui des voix. Une graine fixe reproduit les deux tirages ; sans graine,
chaque nouveau scrutin génère sa graine. Les paramètres du résultat et les
états de reprise conservent le taux et le nombre exact de suffrages, sans
nouveau tirage à la reprise. Les anciens scrutins et les appels techniques
avec un total explicite restent reproductibles. Le bilan figure dans
`validation_participation.json`.

## Inscrits d'Exandria

Le total national est fixé à **1 277 500 000 inscrits** pour
**1 750 010 800 habitants**. Le même coefficient de **0,7299954948849459**
est appliqué à chaque commune et aux trois territoires non cartographiés,
soit un retrait de **27,0004505115 %**. Les populations restent distinctes
des effectifs électoraux.

Les quotas sont calculés en entiers exacts et arrondis par les plus forts
restes à l'échelle nationale, avec départage par identifiant. L'écart de
chaque commune à son quota théorique est inférieur à un inscrit. Les
32 543 communes totalisent **1 270 604 385 inscrits** ; Belev, la Communauté
des Luzexandriens et Oweira en regroupent **6 895 615**. Les régions et les
173 districts agrègent les effectifs de leurs communes.

Les fiches et les résultats affichent les inscrits. Pour les nouvelles
simulations, les volumes territoriaux de suffrages sont répartis sur cette
base, sans dépasser les inscrits de chaque territoire. Le tirage national,
les coefficients, la ruralité et les règles de sièges sont conservés.
Le total des suffrages est désormais calculé par le tirage de participation. Les anciennes
simulations sauvegardées reprennent avec leur répartition d'origine.

Références : `inscrits_exandria.json`, `inscrits_villes_exandria.csv` et
`validation_inscrits_exandria.json`. Les effectifs sont aussi enregistrés
dans les propriétés `registered` des communes, régions et districts, dans
la configuration électorale et dans les données de la page Exandria.

## Exandria : régions et communes

Le menu du drapeau ouvre la page politique d'Exandria. Ses territoires sont
blancs et les autres pays sont grisés. Un retour à Edgarville restaure la vue
précédente. Les données électorales d'Edgarville restent indépendantes.

Les 14 régions cartographiées contiennent **32 543 communes**, dont les
**46 villes majeures** conservées à leurs positions initiales. Leurs
populations simulées totalisent exactement **1 740 564 695 habitants** et
respectent chaque total régional. Les régions 13 et 16 ainsi que l'île
d'Oweira restent enregistrées séparément, sans territoire inventé.

Le maillage distingue les centres urbains, leurs couronnes et les communes
rurales ; 208 agglomérations regroupent les communes autour des pôles.
Les noms sont uniques. Chaque commune dispose d'un territoire, d'une
population, d'une superficie et d'un niveau de ruralité.

Les frontières communales reprennent le dessin irrégulier d'Edgarville :
limites sinueuses, décrochements et renfoncements, partagés exactement entre
les communes voisines. Les côtes, les frontières régionales, les centres
des villes et les populations sont conservés. Les superficies et densités
sont recalculées sur les nouveaux contours.

Les frontières régionales et les côtes des continents ajoutés sont dessinées
en lignes vectorielles continues, débarrassées des crénelages des images
sources. Un tracé partagé assure les raccords entre pays et régions.

La ruralité utilise les six catégories d'Edgarville. Les 46 grandes villes et
leurs trois premières couronnes de communes sont urbaines ; les anneaux
4 à 6 sont périurbains, 7 à 9 mixtes, 10 à 12 ruraux et 13 à 15 très ruraux.
Le statut évolue donc tous les trois anneaux. À partir du seizième anneau,
la catégorie est extrêmement rurale. Les
anneaux suivent les frontières terrestres partagées, y compris entre
régions. Un territoire sans grande ville reliée par terre est extrêmement
rural. Les catégories et distances sont précalculées dans
`ruralite_exandria.json` ; le navigateur ne recalcule pas les chemins.

En Exandria, le bouton **Géographie** affiche les six catégories de ruralité
avec la même palette qu’Edgarville et une légende dédiée. Les aplats généraux
sont fusionnés et précalculés dans `rendu_ruralite_exandria.json`. Au zoom,
seules les communes visibles chargées reçoivent leurs contours détaillés.
Un clic sur une commune ouvre sa fiche à gauche, avec mini-carte, population,
catégorie de ruralité et anneau. Les points et noms restent masqués par
défaut ; la sélection des communes en Géographie fonctionne aussi sans eux.

Les limites communales apparaissent progressivement au zoom. Lorsque le
bouton Afficher les villes est activé, leurs points et noms suivent ce zoom.
Seuls les éléments utiles à la vue sont affichés, avec un plafond de 3 200
points et de 280 noms. Un clic sur une commune ouvre sa fiche avec une carte
miniature et un bouton vers sa région. Les fiches se ferment par la croix,
la touche Échap ou un clic sur la mer.

Les centres et populations sont regroupés dans `app/exandria-data.js`. Les contours
communaux sont chargés à la demande depuis `communes_exandria/rendu/` ;
conserver ce dossier à côté du HTML, y compris pour une ouverture locale.
Les données réutilisables figurent dans `villes_exandria.geojson`,
`villes_majeures_exandria.geojson`, `regions_exandria.geojson`,
`agglomerations_exandria.json` et `communes_exandria/index.json`.

## Réseau ferroviaire

Le sélecteur Politique / Géographie est placé dans la barre du haut, à côté du
choix Provinces / Circonscriptions / Cantons. Géographie affiche un fond neutre
et les voies ; le retour en Politique restaure la coloration précédente.

Les LGV apparaissent à 2,5 fois le zoom d'ensemble, les Intercités à 5 fois,
leurs gares à 7 fois et les TER à 12 fois. Les gares de jonction TER apparaissent
dès les voies ; les petites haltes à 24 fois. Le symbole noir et blanc distingue
les deux voies parallèles accolées des LGV, les Intercités et les TER plus fins.
La légende et les exports reprennent la même représentation.

Les trois catégories forment désormais un seul graphe physique. Chaque
croisement est découpé en tronçons reliés dans une gare ; toutes les jonctions
sont des gares voyageurs, y compris les anciens nœuds intermédiaires. Les
tronçons superposés sont mutualisés. Des quais et aiguillages proches peuvent
appartenir à une même gare. Les petites coupures dues aux arrondis des
coordonnées sont soudées avant de construire le graphe.

Le maillage initial dessert les grandes villes et les chefs-lieux cantonaux,
avec des axes LGV communs et des Intercités passant par plusieurs gares. Les
TER privilégient les vingt communes les plus peuplées de chaque canton non
urbain et les arrêts sur le passage, puis rejoignent les lignes voisines. Les
zones urbaines sont desservies par les axes principaux. Des corridors
traversants supplémentaires relient les secteurs peuplés éloignés ; des gares
sont ajoutées le long des voies pour améliorer leur accessibilité.

La couverture est mesurée depuis le centre représentatif de chaque commune
et des sept villes métropolitaines, vers la gare la plus proche sur la même
masse terrestre. Les centres des villes nommées utilisent leurs positions
connues. Sur 2 245 076 016 habitants territorialisés, environ **92,8 %** sont à
moins de **10 km à vol d'oiseau d'une gare**, contre **80,4 %** avant ces ajouts.
Il s'agit d'un indicateur à partir des centres communaux, pas d'une mesure des
trajets routiers ni de la position de chaque habitation. Les populations
non territorialisées à l'étranger ne sont pas incluses. Les îles sans liaison
terrestre ne sont pas artificiellement reliées par une voie maritime.

Les courbes sont recalculées sur terre en contournant les lacs. Les LGV ont
de grands rayons, les Intercités et TER peuvent être plus sinueux. Le relief
n'est pas renseigné : le tracé reste une proposition fictive. Chaque tronçon
possède une longueur en mètres, un rayon minimal et une vitesse limite selon
sa catégorie et sa courbure. Les raccordements en gare disposent de courbes
cubiques et de vitesses propres ; les mouvements trop serrés sont interdits
ou demandent un rebroussement. Une gare sur une LGV n'impose pas l'arrêt de
tous les trains : les passages directs restent identifiés.

Les données nécessaires aux futures circulations figurent dans
`reseau_ferroviaire_complet.json` :

- `stations` : gares, quais/nœuds associés, services et population accessible ;
- `nodes` et `tracks` : extrémités, géométrie précise, longueur, vitesse et
  rattachement de chaque voie à ses deux gares ;
- `station_transitions` : mouvements autorisés entre voies, points de contrôle
  des courbes, limites de vitesse et éventuel rebroussement ;
- `population_centres` : centres utilisés et distance à leur gare ;
- `statistics` : couverture et taille du réseau.

Le routage des trains devra utiliser les gares comme sommets et respecter les
mouvements autorisés. Les petits tronçons internes à une gare sont marqués
`in_station` ; ils ne constituent pas une liaison entre deux gares distinctes.
Les voies sont bidirectionnelles. Aucun train n'est encore animé.

Les tracés affichés sont simplifiés séparément de la géométrie de circulation.
Un contrôle restaure la précision lorsqu'une simplification créerait un
croisement hors gare. Le HTML embarque seulement ce rendu compact, découpé en
blocs visibles : aucun routage ni calcul de courbes pendant le déplacement ou
le zoom. Le rendu TER utilise au plus quatre chemins SVG par bloc visible ;
le cache conserve au plus seize blocs détachés. La couche laisse les clics
atteindre les territoires. Les exports SVG et GeoJSON incluent les voies.

- `reseau_ferroviaire_complet.json` : réseau unifié de référence pour les
  prochaines circulations.
- `reseau_ferroviaire.geojson` et `reseau_ter.geojson` : voies et gares du réseau
  unifié dans le repère de la carte.
- `railways/rendu.json` et `railways/ter-rendu.json` : rendu compact précompilé
  utilisé par le site et inclus dans `app/edgarville-data.js`.
- `reseau_ferroviaire.json` et `reseau_ter.json` : données des dessertes d'origine,
  conservées comme entrées de construction ; le graphe unifié ci-dessus fait
  référence pour la géométrie et les nouvelles gares.

## Noms des circonscriptions

Les circonscriptions sont numérotées à partir de 1 dans chaque province :
« 1ère circonscription de l’Archiduché d’Edgarville », « 2e circonscription du Royaume de Wattpadie », etc.
L’Archiduché compte une série unique de 1 à 22, dont les sept circonscriptions
métropolitaines. Le nom de la ville métropolitaine reste indiqué dans sa fiche.
Les nombres affichés sur la carte sont provinciaux. Les identifiants techniques
et leur ancien numéro national restent stables pour les calculs et les références.

## Circonscriptions équilibrées

Le tracé privilégie des secteurs compacts autour de centres locaux. Les centres
sont ajustés selon la population et les distances entre communes voisines sur
terre ; les liaisons maritimes servent aux îles. Les anciens découpages par
grandes tranches rectilignes sont remplacés par ces regroupements de proximité.
Les votes et les couleurs des partis n'interviennent jamais dans ce calcul.
Les petits morceaux isolés sont rattachés à un voisin, avec une compensation
de population à la frontière pour conserver exactement les cibles provinciales.

Les **143 circonscriptions hors métropole** sont redessinées à partir des
communes, en conservant le nombre de sièges de chaque province. Dans chaque
province, les populations des circonscriptions diffèrent au maximum d'un
habitant. Les sept circonscriptions métropolitaines et le Vatican restent
inchangés. Les cibles sont provinciales : les nombres de sièges imposés ne
permettent pas une population identique entre toutes les provinces.

Les cantons sont désormais indépendants des circonscriptions. Leurs limites,
noms, communes, populations et catégories de ruralité sont conservés. Les
limites électorales suivent les communes ; seules les communes nécessaires
à l'équilibrage sont partagées en sections électorales. La densité à l'intérieur
d'une commune partagée est supposée uniforme pour tracer les sections ; leurs
populations entières reconstituent exactement celle de la commune.

Les voix sont toujours simulées par commune. Pour une commune partagée,
un arrondi contrôlé répartit ses voix entre les sections proportionnellement
à leur population, en conservant exactement les voix de chaque parti et le
total communal. Pendant le dépouillement, une commune reste une seule unité :
sa publication actualise ensemble toutes les circonscriptions concernées.
Les cantons et les circonscriptions additionnent chacun leurs propres unités.

- decoupage_circonscriptions.json : populations, cibles et communes partagées.
- sections_electorales.geojson : tracés et populations des seules sections partagées.
- communes/*.geojson : district_ids et, en cas de partage, district_parts.
- electorat_communal.json : affectation électorale par commune et par section.

Les identifiants historiques des communes et des cantons restent stables.
Le numéro contenu dans un identifiant n'indique plus sa circonscription actuelle.
Les fiches montrent les rattachements actuels et permettent d'ouvrir chaque
circonscription concernée. Les exports communaux incluent ces rattachements.


## Affichage du dépouillement

Le sélecteur **Provinces / Circonscriptions / Cantons** est dans la barre du haut.
Les fiches et cartes miniatures des territoires sélectionnés apparaissent
à gauche ; aucun panneau permanent n'y est affiché.

Au lancement, le panneau droit affiche la Diète à l'instant du dépouillement,
puis les barres horizontales des voix nationales, avec voix et pourcentages.
**Fermer ×** masque le panneau ; **Résultats** dans la barre du haut le rouvre.
**Paramètres** donne accès au sondage, aux commandes du dépouillement et aux
exports ; **Résultats** dans le panneau revient à l'affichage en direct.

En mode provinces, un cercle représente un siège de liste provinciale :
150 cercles au total, dont celui du Vatican. Les sièges en attente sont gris,
puis prennent la couleur du parti selon l'attribution provisoire calculée sur
les voix déjà reçues. Les cercles se réactualisent à chaque publication des
résultats. Hydraïque dispose de 2 sièges de liste provinciale, transférés
respectivement de Sorionne-Tentres (12 sièges) et de Silesia (9 sièges).

Les cercles sont plus petits, avec un contour sombre fin et les couleurs pleines
des partis. Chaque groupe est placé près du centre intérieur de sa province.
Quand plusieurs groupes manquent de place, ils sont écartés sans chevauchement,
éventuellement en mer, avec un trait fin jusqu'à leur province de rattachement.
Le placement se recalcule pendant le zoom et le déplacement de la carte.
Les cercles restent nets, à taille constante à l'écran, au-dessus des noms et
des frontières. Les très petites fenêtres adaptent la taille des groupes.

Dans l'espace maritime à l'ouest du continent principal, sous Hydraïque,
deux groupes représentent les listes nationales : **Liste majoritaire**,
50 cercles attribués à la méthode d'Hondt, et **Liste minoritaire**, 40 cercles
attribués au plus fort reste. Les cercles portent la couleur de leur parti
selon les résultats publiés à l'instant du dépouillement, et restent gris
avant toute attribution. Ces groupes suivent la carte dans les trois modes
territoriaux et sont inclus dans l'export SVG. Leur emplacement est réservé
pour éviter le chevauchement des cercles provinciaux.

Les 7 sièges de l'étranger sont retirés des 47 anciens sièges de la liste
minoritaire, qui en conserve 40. La Diète garde donc **397 sièges** et une
majorité absolue de **199**. Trois sièges représentent les Edgarvillois
d'Exandria et quatre ceux du reste du monde, à la méthode d'Hondt.
Les trois cercles d'Exandria sont placés sur le pays, qui reste grisé ; son
survol affiche uniquement les voix déjà dépouillées de cet électorat.
Les quatre autres cercles apparaissent sous les deux listes nationales.

Exandria compte **1 765 220 inscrits**. Le reste du monde est estimé à
**3 157 964 inscrits**, par différence avec les 4 923 184 de l'ancienne
catégorie « outre-mer et étranger ». Ce dernier nombre reste une hypothèse.
Les volumes de suffrages suivent le même taux moyen que le modèle intérieur.
Les voix de l'étranger entrent dans le total national et dans les deux listes
nationales, tout en conservant leurs 7 sièges territoriaux propres.
Les coefficients exacts fournis par l'utilisateur sont conservés dans
`electorat_etranger.json` et dans la configuration. Ils sont appliqués au
calage national sans bruit géographique supplémentaire pour l'étranger.

Sur la carte électorale, la teinte dépend de l'écart entre le premier et le
deuxième parti, calculé en points de suffrages exprimés dans chaque zone.
Une égalité utilise 24 % de la couleur du parti sur blanc ; l'intensité augmente
linéairement jusqu'à la couleur pleine à 50 points d'avance. La règle est la
même pour les provinces, circonscriptions, cantons, communes et miniatures
électorales. Les zones sans résultat restent grises. Les couleurs de ruralité
et le fond de carte conservent leurs propres modes d'affichage.

Noms corrigés : **Thekovsky**, **Sorionne**, **Dresden**, **Lanstrad**.

Sur le continent principal, le contour bleu délimite l’Empire d’Exandria et le contour orange délimite la Nation du Tentres. Le fichier `pays_voisins.geojson` contient leurs frontières, leurs îles et leurs quatre lacs. Ces territoires sont extérieurs au périmètre électoral d’Edgarville.

## Navigation fluide de la carte

Le zoom à la molette et avec les boutons est progressif et reste ancré sous
le pointeur. Les événements sont regroupés à une mise à jour par image
d'écran. Une série de crans rapprochés ne relance pas de remise au net
complète entre chaque cran. Le pincement suit directement les doigts.

Pendant la navigation, un aperçu temporaire en mémoire est déplacé et
redimensionné, avec une limite de six millions de pixels. Le tracé SVG net
et les étiquettes reviennent à l'arrêt. Si l'aperçu n'est pas disponible,
la navigation utilise directement le SVG. Une marge de dessin et des
recentrages légers évitent les zones vides pendant le geste.

Les polygones et étiquettes hors de la zone dessinée sont masqués. À l'arrêt,
des niveaux de détail adaptent le tracé affiché à l'échelle avec une erreur
visuelle conservatrice inférieure à un pixel. Le détail complet revient au
zoom fort. Les infobulles restent masquées pendant la navigation ; leur
contenu est réutilisé et leur déplacement ne relance pas la mise en page.

`rendu_carte.json` est un cache d'affichage intégré dans `app/edgarville-data.js`, régénéré
automatiquement si le fichier géographique source change. Il ne remplace pas
les données géographiques. Les GeoJSON et les exports SVG gardent les contours
complets, y compris les territoires qui se trouvaient hors champ à l'écran.
Les calculs électoraux restent identiques ; les villes et les cantons ouvrent des fiches.

## Communes sur la carte globale

En mode **715 cantons**, les limites des communes apparaissent dès un zoom
de quatre fois la vue d'ensemble. Le même seuil s'applique à tous les cantons
du cadre, y compris ceux qui contiennent de très petites communes.

L'affichage utilise les communes existantes, sans créer de nouveau découpage
ni de nouvelle population. Au zoom rapproché, les couleurs électorales suivent les résultats communaux.
Les lacs et les noms des villes restent au-dessus des traits communaux.
Les limites administratives restent lisibles ; le clic sur un canton ouvre sa fiche.

Les petits fichiers vectoriels de `communes/rendu/` sont chargés à la demande,
uniquement dans le voisinage visible. Le chargement reprend après le geste de
navigation, avec deux requêtes simultanées au maximum. Un canton n'ajoute
qu'un seul tracé SVG regroupant ses frontières communales ; les géométries
complètes du dialogue ne sont pas chargées par le zoom. Trois niveaux de détail
limitent le travail de dessin selon l'échelle.

Le chargement commence au centre et couvre progressivement l'écran.
Les tracés visibles restent affichés. Le cache de réutilisation est limité à
32 cantons et 4 Mo de chaînes de tracé. Les formes hors champ sont retirées.
Pendant le zoom et le déplacement, les frontières suivent le même aperçu
léger que la carte. Aucun découpage communal n'est reconstruit à chaque image.

Les GeoJSON sources restent inchangés. L'export SVG global conserve les
couches administratives complètes. Les GeoJSON des communes restent
disponibles dans le dossier `communes`. Le cache d'affichage est régénéré
si le manifeste des communes change.

## Villes et chefs-lieux de canton

Cliquer sur une ville ouvre une fiche dans le même panneau que les provinces
et les cantons : statut, rattachements administratifs et, lorsqu'elle est
connue, superficie de sa commune. La population municipale est une estimation simulée,
répartie directement dans l’enveloppe provinciale et identifiée comme telle. Le clic sur un canton ouvre sa fiche, avec un lien vers
son chef-lieu ; aucune grande carte communale ne s'ouvre automatiquement.

Chacun des **715 cantons** possède un chef-lieu. **44** reprennent une ville
majeure existante, dans la commune qui la contient. Dans les **671 autres**,
la commune ayant la plus grande superficie terrestre devient le chef-lieu
et reçoit un nom inspiré de la nomenclature existante. Ses limites et sa
superficie ne changent pas. Le point est placé sur la terre ferme, à l'intérieur
de la commune. Ces centres locaux ne deviennent pas des villes majeures et
n'interviennent pas dans la classification de ruralité ou les calculs de voix.
Le Vatican et la métropole, sans cantons, restent hors de cette désignation.

Les nouveaux points apparaissent en mode cantons, au zoom rapproché, avec
au plus 64 chefs-lieux voisins présents dans le SVG. Les noms qui se
chevaucheraient sont masqués ; les villes majeures gardent la priorité.
Les points hors champ sont retirés et aucune reconstruction de ces marqueurs
n'est effectuée pendant un geste de navigation.

- `chefs_lieux.geojson` : points nommés, commune et canton de rattachement,
  superficies existantes et statut majeur/local.
- `communes/index.json` : chef-lieu de chaque canton et révision des noms.
- `communes/canton-XXX-YY.geojson` : communes existantes ; celle du chef-lieu
  porte `is_canton_capital`, `capital_city_id` et son nom.
- `communes/canton-XXX-YY.js` : même nomenclature dans les données compactes.

Le maillage compte désormais **61 536 communes**. Leur nombre est libre
dans chaque canton : les anciennes bornes de 6 à 16 ou de 80 à 110 communes
ne sont plus imposées. Les couronnes des grandes agglomérations se prolongent
au-delà des limites cantonales. Les petites communes contiguës de ces
couronnes sont regroupées pour obtenir des superficies plus cohérentes
avec les communes urbaines voisines. Les communes éloignées des
agglomérations conservent leur découpage.

Les regroupements préservent les côtes, les lacs et les limites de canton,
de circonscription et de province. La population d’une commune regroupée
suit le modèle provincial décrit ci-dessous. Les totaux provinciaux sont
conservés exactement. Le nom du chef-lieu est conservé et les fiches
renvoient à ses nouveaux identifiants communaux.

## Population répartie directement entre les communes

Les populations provinciales fournies sont les totaux de référence. Pour
chaque province, une seule enveloppe est répartie entre toutes ses communes,
selon leur statut actuel. Les anciennes populations cantonales et les
anciennes populations des circonscriptions ne constituent plus des quotas.

| Statut de la commune | Poids de référence |
| --- | ---: |
| Urbain | 100 |
| Périurbain | 30 |
| Zone mixte | 9 |
| Espace rural | 2,5 |
| Très rural | 0,9 |
| Extrêmement rural | 0,3 |

Le poids démographique d’une commune est sa superficie terrestre en km²
élevée à la puissance 0,75, multipliée par le poids de son statut. Un
coefficient de 4 renforce les 44 centres des villes majeures ; les autres
chefs-lieux de canton ont un coefficient de 1,5. Les autres communes ont
un coefficient de centre égal à 1. La puissance 0,75 modère l’effet des
communes très étendues. Ces paramètres sont des hypothèses de simulation
documentées dans populations_locales.json et dans le générateur
.work/provincial_population.py.

Tous les poids sont normalisés ensemble dans la province. Au moins un
habitant est attribué à chaque commune et les plus forts restes, départagés
par identifiant, conservent exactement la population provinciale. Les
populations cantonales et celles des circonscriptions sont ensuite calculées
par addition des communes. Cela permet à un grand centre urbain de recevoir
une population plus importante que son ancienne enveloppe cantonale.

Les sept villes de la métropole d’Edgarville gardent exactement leurs
populations. Dans l’Archiduché, leur population est réservée avant de
répartir le solde provincial entre les communes ordinaires. Le Vatican
garde ses 800 habitants et reste hors de ce découpage communal. Les
populations provinciales et le total national sont ainsi conservés, sans
double comptage. Les électorats de l’étranger restent inchangés.

Le découpage, les noms et les statuts de ruralité des communes sont
conservés. Seules les populations et leurs agrégations changent. Les
distances terrestres vers les chefs-lieux restent disponibles dans les
fiches, mais ne sont plus le critère de répartition de la population.
Les calculs électoraux utilisent les nouvelles populations communales.

- populations_locales.json : paramètres, budgets provinciaux et populations des centres.
- communes/*.geojson et *.js : populations, densités et poids communaux.
- chefs_lieux.geojson : populations des communes chefs-lieux.
- cantons.geojson et circonscriptions.geojson : populations agrégées.
- electorat_communal.json : entrées démographiques du moteur électoral.

## Carte de la ruralité communale

La ruralité suit les agglomérations et leurs liaisons terrestres, sans
s’interrompre à une limite cantonale. Les pôles urbains existants forment
les noyaux de départ. Leur influence se prolonge vers une couronne urbaine,
puis périurbaine et mixte ; les distances tiennent compte de la taille
physique des communes. Un lac, la mer ou un simple contact ponctuel ne
créent pas de liaison terrestre. À distance de ces influences, le barème
cantonal préexistant reste la référence.

Les sept villes de la métropole d’Edgarville sont **urbaines**. Toutes les
communes partageant une frontière terrestre avec la métropole sont
**périurbaines**, puis la densité décroît vers l’extérieur. Les catégories
électorales particulières d’Edgarville centre, petite couronne et grande
couronne gardent leurs coefficients propres. Les exceptions urbaines du
littoral des circonscriptions 17, 20 et 21 sont conservées.

Le nombre de communes par canton peut changer dans les couronnes des
agglomérations. Les regroupements concernent des communes contiguës du
même anneau et du même canton ; aucune frontière administrative supérieure
n’est déplacée. Les populations des cantons sont les sommes de leurs
communes ; les populations provinciales et nationales sont conservées.

La vue générale montre la moyenne surfacique terrestre des catégories ; au
zoom communal, elle laisse place aux catégories exactes de chaque commune.
Les mêmes catégories servent aux coefficients géographiques des votes et
à l’ordre d’entrée des communes dans le dépouillement. Le nombre de
communes utilisé par le moteur et les exports provient du manifeste,
au lieu d’être fixé dans le code. Les bureaux métropolitains de 4 500 à
5 000 voix et leur entrée à 80 % restent traités séparément.

Les tracés communaux et les plages de ruralité sont précompilés dans
communes/rendu, chargés à la demande avec les mêmes limites de cache et
les mêmes règles de navigation. Les fiches indiquent la ruralité réelle
de la commune et, le cas échéant, son agglomération de rattachement.

- ruralite_communale.json : règles, effectifs et synthèses surfaciques.
- communes/index.json : nombres effectifs par canton et révision du maillage.
- communes/*.geojson et *.js : polygones, populations et ruralité cohérents.
- communes/rendu/*.js : contours et plages colorées pour la carte.

## Élections municipales : paysage politique permanent

Dans Edgarville, le sélecteur **Législatives / Municipales** du panneau de
simulation ouvre le paysage municipal. Il couvre les **61 536 communes**
détaillées et les **7 villes métropolitaines**, soit **61 543 scrutins locaux**.
Le Vatican reste hors du découpage communal. Avant simulation, chaque candidature
affiche **0 voix**, **0,00 %** et une barre vide. Le formulaire municipal permet
ensuite de saisir les scores nationaux, de simuler les voix et de les consulter
au survol, dans les fiches et sur la carte colorée. La recherche par nom permet
également de rejoindre une commune. Les éléments du Parlement et les résultats
législatifs sont masqués dans ce mode. Aucun mandat municipal n'est encore attribué.

Les candidatures sont enregistrées dans `app/municipal-landscape-data.js`.
Elles sont identiques entre les simulations, après rechargement, sur un autre
navigateur et indépendamment des sondages ou des graines législatives. Les
modifications de la liste des partis législatifs ne les modifient pas.

| Population | Alliance de la Croix | Plateforme Civique | PCN, ENS et HE, chacun | FNP hors catégories rurales | FNP dans les catégories rurales |
| --- | ---: | ---: | ---: | ---: | ---: |
| Moins de 10 000 | 20 % | 20 % | 5 % | 5 % | 35 % |
| De 10 000 à 100 000 inclus | 70 % | 70 % | 20 % | 20 % | 70 % |
| Plus de 100 000 | 100 % | 100 % | 70 % | 70 % | 70 % |

Les tirages des partis sont indépendants. **Alliance de la Croix**, en
`#002550`, réunit LNR, CDU et AP ; ces trois partis n'ont donc pas de liste
séparée. Les catégories rurales sont **espace rural**, **très rural** et
**extrêmement rural**. Les autres partis nationaux ne sont pas ajoutés.

Pour **0, 1, 2, 3, 4 ou 5 listes divers**, les poids respectifs sont
**15, 15, 25, 43, 8 et 2**, normalisés sur **108**, conformément au choix
de l'utilisateur. Chaque liste divers reçoit une étiquette **DVD**, **DVG**
ou **DVC** équiprobable et un numéro distinct dans la commune. Ces probabilités
décrivent le tirage initial. Chaque commune dispose ensuite d'**au moins deux
candidatures** : une ou deux listes divers sont ajoutées si nécessaire, sans
retirer ni modifier une liste déjà présente. Ce complément est déterministe et
reste fixe entre les simulations. Le paysage corrigé compte **238 484 candidatures**,
sans commune à zéro ou une seule candidature. **7 030 communes** ont été complétées
par **9 149 listes divers** ; toutes les autres sont inchangées.

Les indications de scrutin préparent la suite : jusqu'à **1 999 habitants**,
un bourgmestre sans conseil ; de **2 000 à 9 999**, un bourgmestre et un conseil
désigné de `ceil(population / 909)` membres ; de **10 000 à 100 000**, scrutin
de listes à d'Hondt avec prime de 50 % et sans seuil. Aucune attribution de
mandat, taille de conseil proportionnel non précisée ou règle au-delà de
100 000 habitants n'est inventée à ce stade.

Le générateur `node scripts/build-municipal-landscape.cjs` utilise une graine
permanente et des tirages propres à chaque identifiant communal. Il ne faut
le relancer que lors d'une révision volontaire du paysage ou de ses données
de référence. `node scripts/test-municipal-landscape.cjs` vérifie la couverture,
les populations, les seuils, les probabilités et la stabilité des candidatures.
Ces nouveaux fichiers sont pris en charge par la préparation GitHub/Netlify
existante, qui inclut tous les fichiers du dossier `app`.

### Affectation des voix municipales

Le formulaire comporte **neuf scores nationaux** : Alliance de la Croix,
Plateforme Civique, PCN, FNP, ENS, HE, DVD, DVG et DVC. Comme aux législatives,
le sondage est normalisé puis tiré avec la même loi de Dirichlet, la même
précision D et la même graine ; la participation est tirée entre 85 et 97 %.
Les options avancées donnent accès aux **15 provinces participantes** et aux
**neuf catégories locales**, dont Edgarville centre, petite couronne et grande
couronne. Les paramètres et résultats municipaux sont distincts des législatifs.

Les partis communs reprennent leurs coefficients législatifs. Ceux de l'Alliance
sont la moyenne des coefficients LNR/CDU/AP pondérée par leurs scores législatifs
de référence, affichés dans les options. Les trois nuances divers démarrent à 1.
Tous ces coefficients sont modifiables ; un bouton permet de reprendre les
réglages législatifs actuels, sans modifier ceux-ci.

La chaîne reste **national → provinces → communes**, avec les mêmes variations
géographiques régionales et locales. Les voix nationales sont des objectifs
entiers exacts, et les volumes communaux suivent la population et la participation.
La première répartition tient compte des combinaisons de candidatures présentes
dans chaque province : les enveloppes provinciales sont donc réalisables avec
ces candidatures, puis les coefficients locaux répartissent leurs voix entre
les communes. L'ajustement biproportionnel et l'arrondi à coût minimum conservent
simultanément les marges, en interdisant les voix à une nuance absente.

Chaque commune ayant au moins deux candidatures, le tirage de participation porte
sur les **2 245 076 016 inscrits des communes et villes métropolitaines**. Un scénario
mathématiquement incompatible avec les candidatures est signalé, sans remplacer
le dernier résultat valide ni créer de nouvelles listes.

Dans une commune ayant plusieurs listes d'une même nuance divers, le total de
cette nuance est partagé entre ces listes, avec une petite variation locale
reproductible. La carte communale affiche la couleur de la **liste individuelle
arrivée en tête** ; elle ne confond pas le cumul de deux DVD avec une liste unique.
Les vues provinciales, cantonales et par circonscription additionnent les voix
par nuance ; les sections communales suivent le même arrondi que les législatives.

Le calcul avance par lots coopératifs pour permettre la navigation et son
annulation. Les exports JSON et CSV contiennent les résultats de chaque liste.
Les paramètres appliqués et le brouillon de saisie sont sauvegardés séparément
par le passage entre les deux pages du projet. Les tests
`node scripts/test-municipal-votes.cjs` contrôlent notamment les totaux dépassant
deux milliards de voix, les candidatures absentes, les contraintes impossibles,
la répétabilité et l'effet des deux tableaux de coefficients.

## Voix et résultats des communes

Le modèle applique cette chaîne, dans cet ordre :

**Pourcentages nationaux → voix par province → voix par commune → somme par
canton et somme indépendante par circonscription.** Les provinces et le national sont ensuite
contrôlés par addition des résultats locaux. Il n'y a aucun objectif de voix
cantonal fixé avant le calcul des communes.

### Première étape : les provinces

Les pourcentages nationaux, qui doivent totaliser 100 %, sont convertis en
objectifs entiers pour les onze partis par les plus forts restes. Le nombre
total N est réparti entre les seize provinces selon leurs populations ; un
suffrage est réservé par province lorsque N le permet.

Le tableau provincial fourni (176 coefficients strictement positifs) pondère
les préférences de chaque parti. La variation régionale lissée et la variation
locale déterministe de 0,94 à 1,06 dépendent de la graine et des identifiants.
L'ajustement IPF, puis l'arrondi à coût minimum, imposent simultanément le
volume de chaque province et le total national de chaque parti.

L'Archiduché d'Edgarville comprend la métropole. Le Vatican est la seizième
province et utilise ses coefficients propres. Les autres provinces et
leurs îles conservent leurs rattachements administratifs existants.

### Deuxième étape : les communes

Pour chaque province, les voix de ses onze listes deviennent des enveloppes
entières fixes. Toutes ses communes entrent ensemble dans une même matrice,
avec leur population existante et leur propre catégorie de ruralité. Le
tableau territorial de neuf catégories est celui fourni précédemment.
Les cantons ne constituent plus des contraintes intermédiaires.

Les suffrages locaux sont proportionnels aux populations, avec un suffrage
réservé par unité lorsque le volume provincial est au moins égal au nombre
de ses unités. Les plus forts restes fixent ces volumes. L'IPF puis le flot
à coût minimum conservent exactement les totaux communaux et, pour chaque
parti, son enveloppe provinciale. Les variations utilisent un repère national
commun aux provinces pour conserver une continuité géographique.

La couverture est sans chevauchement : **61 536 communes**, **7 unités
métropolitaines** sans nouveau découpage, et **le Vatican**, soit 61 544 unités.
Les unités métropolitaines appartiennent à l'Archiduché et conservent les
catégories centre, petite couronne et grande couronne. Le Vatican n'est pas
transformé en commune. Aucune population ni géométrie nouvelle n'est supposée.

Les voix des 715 cantons sont la somme de leurs communes ; les voix des
150 circonscriptions sont la somme des communes et sections électorales qui
les composent, ou des voix de leur ville métropolitaine. Les résultats provinciaux et nationaux doivent restituer
exactement les enveloppes de la première étape. Les profils des cantons
restent des descriptions du découpage ; ils ne sont plus des coefficients
électoraux. Un parti à zéro dans une province reste à zéro dans toutes ses
communes.

Les égalités d'arrondi suivent les identifiants territoriaux triés, puis
l'ordre stable des partis dans `parties`. Multiplier toute la série d'un
parti par une constante positive conserve la répartition obtenue après
ajustement, séparément dans chacun des deux tableaux.

### Interface, performances et fichiers

Les deux tableaux sont modifiables dans **Dernier sondage · Modifier** :
**1 · Coefficients des provinces**, puis **2 · Coefficients des communes et de
la métropole**. Chaque tableau possède son bouton de réinitialisation.
Les anciens scénarios conservent leurs valeurs nationales et territoriales ;
le nouveau tableau provincial est ajouté avec les valeurs fournies.

Le calcul complet s'effectue dans un Worker et indique sa progression sur
16 provinces. Les résultats sont publiés ensemble une fois les contrôles
terminés, après la fin d'un geste de navigation. Pendant un recalcul, la
carte conserve le dernier résultat validé, signalé dans le panneau ; les
exports sont temporairement désactivés. Un nouveau scénario annule le
précédent et les réponses tardives sont ignorées.

Sans Worker, le même calcul est découpé en petites étapes, y compris à
l'intérieur d'une province, et suspendu pendant les gestes sur la carte.
Le flot à coût minimum utilise un graphe réduit entre les onze partis,
vérifié contre l'algorithme de référence. Le calcul porte sur des volumes
de voix, jamais sur une boucle par suffrage individuel.

Le survol d'une commune visible affiche ses voix et ses pourcentages,
triés par score. Les fiches des communes et chefs-lieux utilisent les mêmes
résultats. Les lignes présentent le parti, le nombre de voix et le pourcentage
à deux décimales, avec la barre en dessous. La carte politique utilise le
parti arrivé en tête dans chaque commune. Les limites de cache et de rendu
de la carte restent celles documentées plus haut.

Les exports JSON et CSV deviennent disponibles après le calcul. Le JSON
principal contient les deux tableaux effectivement utilisés, les enveloppes
provinciales, les résultats municipaux compacts et leurs agrégations.
`territories` regroupe les 715 cantons et huit exceptions pour l'affichage ;
ce champ n'est pas la liste des unités de calcul municipales. Le champ
`municipal_results` contient toutes les voix communales, regroupées par
canton uniquement pour faciliter la consultation. `party_targets` dans ces
groupes est une somme constatée, pas une contrainte appliquée au canton.

- `affinites_provinciales.json` : les 176 coefficients des seize provinces.
- `affinites_territoriales.json` : les coefficients des neuf catégories.
- `electorat_communal.json` : populations, catégories et positions existantes.
- `elections_config.json` : paramètres, tableaux et répertoire communal embarqué.
- `resultats_exemple.json` et `resultats_communaux_exemple.json` : scénario
  reproductible d'exemple, sans valeur historique.

Dans Node, `EdgarvilleElections.simulate(data, config, options)` calcule la
chaîne complète. `prepareSimulation`, `allocateProvince` et `finishSimulation`
permettent de la séquencer ; `allocateProvinceSteps` fournit les mêmes résultats
sous forme de générateur pour le mode de secours coopératif.
Dans le navigateur, `await window.EdgarvilleSimulator.simulate(options)`
renvoie le nouveau résultat validé ; `ready` et `busy` permettent de suivre
le calcul. `window.EdgarvilleMunicipalElections.get(id)`, `getCanton(id)`,
`snapshot()` et `ready` fournissent les résultats municipaux courants.

Validation : `node .work/test_hierarchical_elections.cjs`,
`node .work/test_hierarchical_ui.cjs`,
`node .work/test_hierarchical_fallback.cjs` et
`node .work/test_fast_rounding.cjs`. Les contrôles couvrent les marges exactes,
les agrégations, les deux tableaux, les cas à zéro et à 100 %, la reproductibilité,
les annulations de scénario, le zoom et l'absence de modification géographique.

## Sondage et résultat national officiel

À l'ouverture, aucun calcul électoral ni tirage n'est lancé. Ouvrir **Dernier
sondage · Modifier**, saisir les scores par parti, la taille de l'échantillon
et **D**, puis cliquer sur **Lancer l’élection et le dépouillement**. Le
formulaire s'ouvre automatiquement. D vaut 300 par défaut et accepte tout
nombre fini positif ou nul, y compris décimal. Le total du sondage peut
différer de 100 % : il est normalisé avant le tirage. Un sondage entièrement
nul est refusé. Le nombre de personnes interrogées est obligatoire et reste
indépendant de D ; il ne sert pas de second paramètre de concentration.

Le module mathématique autonome `poll-simulation.js` calcule
`q[i] = p[i] / somme(p)` et `alpha[i] = 1 + D*q[i]`. Il produit **un seul
vecteur Dirichlet** par élection en normalisant un Gamma indépendant par
parti. Il ne calcule aucune moyenne de scénarios, ne choisit aucun scénario
parmi plusieurs et ne réalise aucun tirage multinomial des électeurs.
Les rejets internes de l'échantillonneur Gamma ne constituent pas de
nouveaux tirages Dirichlet. Même un score de sondage nul donne alpha = 1
et un score national tiré strictement positif. Les calculs conservent leur
précision ; seul l'affichage est arrondi à deux décimales.

Les pourcentages tirés deviennent immédiatement les scores officiels. Les
voix nationales entières sont calculées avec les plus forts restes, puis
réparties avec le modèle provincial et communal existant. Le total N
ne change ni le tirage Dirichlet ni ses paramètres. La répartition
géographique, les circonscriptions, les populations et les règles de sièges
ne changent pas.

Le calcul est effectué une seule fois avant l'envoi au Worker. Un repli
sans Worker réutilise les mêmes scores ; **Rejouer** rejoue uniquement le
dépouillement. Une nouvelle élection refait un tirage ; une graine fixée
reproduit le même tirage pour le même sondage et D. Une graine vide est
renouvelée à chaque lancement.

Le résultat national tiré reste privé pendant le dépouillement. Les vues,
fiches, diagrammes et exports ne publient que les résultats déjà dépouillés.
Les paramètres publics et la sauvegarde du formulaire conservent le sondage,
sa taille et D, sans dévoiler les scores nationaux tirés. Le résultat complet
et ses paramètres détaillés deviennent accessibles à 100 % du dépouillement.

La logique mathématique (`poll-simulation.js`), l'adaptation du formulaire
(`.work/poll-ui.js`) et l'affichage progressif (`election-night.js` et
`.work/election-night-ui.js`) sont séparés. L'API navigateur accepte
`EdgarvilleSimulator.simulate({poll:{scores:{...},sampleSize:1000,D:300},
totalVotes:...,seed:...})`. L'option explicite `mode:'direct'` réserve l'injection de scores imposés
aux outils et aux tests du moteur territorial. Les simulations ordinaires
utilisent un sondage et passent automatiquement au dépouillement.

Tests automatisés :

```text
node .work/test_poll.cjs
node .work/test_poll_ui.cjs
node .work/test_poll_ui.cjs --fallback
node .work/test_election_night_ui.cjs
```

Ils vérifient notamment alpha = (121, 106, 76) pour l'exemple à trois partis,
les moments de l'échantillonneur Gamma/Dirichlet, la normalisation, les
scores positifs, D = 0 et les grandes valeurs, de 2 à 500 partis, la
reproductibilité, l'unique tirage avec et sans Worker, l'absence de fuite
dans les exports et la conservation des voix nationales jusqu'à la fin.

## Soirée électorale

Le lancement depuis le formulaire de sondage démarre automatiquement la
soirée électorale. Le calcul s'effectue en arrière-plan ; ses résultats
restent privés au contrôleur de soirée. La première vue publiée contient
zéro voix, aucun score communal et 397 sièges gris.

Chaque lot révèle 5 à 10 unités positives tirées sans remise dans tout le
pays (le dernier lot peut être plus petit). L’admissibilité se recalcule
après chaque unité à partir du pourcentage des **voix**, et non du nombre
de communes :

| Voix dépouillées | Communes pouvant être tirées |
| --- | --- |
| 0 à 10 % | Extrêmement rurales |
| 10 à 25 % | Très rurales et extrêmement rurales |
| 25 à 50 % | Rurales et catégories précédentes |
| 50 à 75 % | Zones mixtes et catégories précédentes |
| À partir de 75 % | Urbaines, périurbaines et toutes les catégories précédentes |
| À partir de 80 % | Bureaux métropolitains tirés au hasard avec les communes admissibles |
| Fin des communes ordinaires | Vatican et électorats de l’étranger |

La métropole comprend Edgarville (86), Venderville (87), Ortembourg (85),
Orry (90), Saint-Ernest (84), Morny (88) et Rodolfberg (89). Chaque ville
est automatiquement divisée en bureaux contenant un paquet aléatoire de
4 500 à 5 000 suffrages exprimés. Le nombre de bureaux dépend donc des voix
de chaque ville. Leur somme restitue exactement les voix de la ville,
pour chaque parti et au total ; le solde est réparti entre les bureaux
pour respecter les bornes. La même graine reproduit leurs volumes, leur
répartition par parti et l’ordre de leur dépouillement.

Dès 80 % des voix nationales dépouillées, chaque bureau devient une unité
admissible au même titre qu’une commune. Le tirage est uniforme entre les
unités admissibles ; les bureaux métropolitains sont mélangés aux communes
restantes, y compris à l’intérieur d’un lot de 5 à 10 unités. Les fiches
affichent le nombre de bureaux dépouillés sur le nombre calculé pour la
ville. Les exports contiennent uniquement les bureaux révélés dans
metropolitan_bureaus.

Les simulations artificielles à très faible volume peuvent rendre les
bornes impossibles (par exemple moins de 4 500 voix dans toute une ville).
Dans ce seul cas, un bureau de reliquat inférieur à 4 500 voix, signalé par
remainder_bureau, conserve les voix restantes sans en inventer. Une ville
sans suffrage n’a aucun bureau. Si aucun suffrage hors métropole ne peut
plus être dépouillé avant 80 %, les bureaux restants sont libérés afin
d’achever le décompte.

Les contrôles permettent de mettre en pause, reprendre, avancer d’un lot,
ralentir à 0,25× ou accélérer jusqu’à 1 000×. La référence 1× correspond à un
lot par seconde ; la vitesse est nominale et dépend aussi du navigateur.
**Rejouer** réutilise le même résultat calculé et le même tirage reproductible.
Lancer un autre scénario annule tous les minuteurs de la soirée précédente.

La progression affiche les voix reçues au niveau national, leur part du total,
les dernières communes et les voix nationales par parti. Les cantons,
circonscriptions et provinces additionnent uniquement les unités déjà reçues.
La carte et les deux graphiques suivent ces résultats partiels. Les sièges
sont provisoires : majoritaires selon les leaders actuels, listes selon les
voix reçues, et gris pour les sièges encore sans résultat exploitable. Aucune
majorité définitive n’est annoncée avant la fin du dépouillement.

Les fiches des communes non dépouillées indiquent **En attente**. Les vues
publiques, promesses `ready`, données GeoJSON et exports ne contiennent aucun
score non dépouillé. Les CSV distinguent les unités en attente, partielles ou
dépouillées. À 100 %, toutes les voix et les sièges correspondent exactement
au résultat initial, sans nouveau tirage électoral.

Le dépouillement travaille sur des tableaux numériques sans charger les
polygones communaux du pays. Les mises à jour visuelles sont regroupées à
250 ms et attendent la fin des gestes de navigation ; les lots continuent
d’être traités pendant le zoom. Les limites de cache cartographique restent
inchangées. `election-night.js` contient le contrôleur numérique ;
`window.EdgarvilleNight` expose `pause()`, `resume()`, `step(nombreDeLots)`,
`replay()` et `status`, sans accès au résultat masqué.

Validation : `node .work/test_election_night.cjs` et
`node .work/test_election_night_ui.cjs` vérifient les paliers, l’absence de
résultats dévoilés à l’avance, les agrégations partielles, la pause, la vitesse,
la reprise, le zoom et l’identité avec le résultat final.

## Simulation électorale - Assemblée de 397 sièges

| Bloc | Sièges | Règle |
| --- | ---: | --- |
| Circonscriptions | 150 | Uninominal, parti arrivé en tête |
| Listes provinciales hors Vatican | 149 | Répartition démographique, puis d'Hondt dans chaque province |
| Vatican | 1 | Siège réservé dans le bloc provincial |
| Liste nationale | 50 | Méthode d'Hondt |
| Liste nationale minoritaire | 40 | Plus fort reste, quota de Hare |
| Étranger : Exandria | 3 | Proportionnelle d'Hondt |
| Étranger : reste du monde | 4 | Proportionnelle d'Hondt |

La Diète conserve 397 sièges au total, majorité absolue
de 199, aucun seuil ni compensation entre blocs. Les nouveaux coefficients
et le calcul communal peuvent modifier les vainqueurs des circonscriptions
et les listes provinciales. Le total national d'un parti est conservé.
Les égalités de sièges suivent les voix nationales, puis l'ordre des partis.
Hydraïque conserve son siège uninominal et reçoit 2 sièges provinciaux,
un de Sorionne-Tentres et un de Silesia. La métropole ne dispose pas
d'une liste provinciale distincte.

L'hémicycle conserve les 397 positions et rayons de ParliamentArch 1.1.2,
outil utilisé par le site Toolforge, stratégie DEFAULT et paramètres standard.
La géométrie de l'hémicycle ne change pas ; les couleurs suivent les nouveaux
effectifs. `hemicycle_397.json` et `NOTICE_ParliamentArch.txt` conservent
la provenance et la licence de la géométrie.

Le site fonctionne hors ligne. Les affinités et variations restent des
hypothèses de simulation ; aucune donnée démographique supplémentaire n'est
inventée. Les populations, les ruralités et les frontières géographiques sont
conservées.

Ouvrir **edgarville.html**, **exandria.html** ou l'entrée **index.html** dans un
navigateur en conservant les dossiers **app**, **communes** et **communes_exandria**
à côté. Le site fonctionne hors ligne et ne charge aucun service externe. La carte utilise des tracés SVG
créés à partir de données géographiques modifiables, sans image de fond.

- `edgarville.geojson` : le territoire, les villes, les lacs, les provinces,
  la métropole, les 150 circonscriptions électorales et les 715 cantons.
- `territoire.geojson` : un objet `MultiPolygon`, avec un identifiant stable
  `edgarville`, pour les terres et les îles blanches des trois cartes sources.
- `villes.geojson` : les villes sous forme de points avec identifiants stables.
  Les 29 noms corrigés sont enregistrés intégralement dans `name` (« Ville de… »).
  La carte utilise `short_name` pour ses étiquettes ; les fiches et les données
  conservent les noms complets. Les anciennes lectures figurent dans `aliases`.
  Les identifiants, coordonnées et rattachements géographiques sont conservés.
- `lacs.geojson` : les cinq plans d’eau de la carte initiale, en polygones
  vectoriels bleu ciel (`#87CEEB`) avec identifiants stables.
- `subdivisions.geojson` : les seize provinces nommées, sous forme de
  `MultiPolygon` avec les identifiants `province-01` à `province-16`.
- `populations.json` : les populations provinciales, le détail de la métropole
  d’Edgarville et la catégorie distincte d’outre-mer et de l’étranger.
- `frontieres_provinces.geojson` : uniquement les limites intérieures communes,
  en `MultiLineString`.
- `metropoles.geojson` : périmètre polygonal détaillé de la métropole d’Edgarville,
  qui englobe la capitale et toute la Principauté du Vatican.
- `circonscriptions.geojson` : les 150 circonscriptions en `MultiPolygon`,
  avec numéros nationaux et locaux, région électorale, villes et estimation
  de population. La répartition provinciale figure dans `electoral_metadata`.

## Circonscriptions électorales

Le mode **150 circonscriptions** est affiché à l'ouverture. Le sélecteur permet
de revenir aux provinces. Un clic ouvre la fiche du secteur, sa population
locale estimée, ses villes et une carte miniature ; un bouton mène à sa province.
Depuis une fiche provinciale, **Voir ses circonscriptions** cadre le territoire.
Les numéros apparaissent progressivement au zoom, notamment ceux de la métropole.

La répartition conserve les 150 sièges convenus : Hydraïque dispose d'un siège,
Amedy-Ortembourg de cinq, l'Archiduché de quinze hors métropole et la métropole
de sept. Les autres attributions restent celles du calcul au plus fort reste.
La métropole est retirée du périmètre électoral de l'Archiduché. Le Vatican
ne reçoit aucune circonscription et constitue un trou dans ce découpage ;
les deux électorats de l'étranger restent hors de ces 150 circonscriptions.

Les frontières sont des lignes brisées irrégulières avec des arêtes communes,
sans grille ni pavage régulier. Chaque secteur conserve un territoire terrestre
continu ; les îlots voisins sont rattachés à un secteur côtier. Les côtes,
limites provinciales et limites métropolitaines sont reprises. Chaque lac est
attribué entier à une circonscription riveraine, sans frontière à travers l'eau.

**Les populations infraprovinciales n'ont pas été fournies.** L'équilibrage
interne utilise donc une densité synthétique, plus élevée autour des villes
connues. Les populations indiquées sur les fiches des circonscriptions sont
explicitement des estimations, et leur somme respecte exactement les populations
des régions électorales : **2 245 076 016 habitants** au total.
Les coordonnées restent des polygones réutilisables pour les simulations futures.

## Noms des cantons

Les 715 cantons portent le nom de leur ville majeure lorsqu'ils en comptent
une, sinon celui de leur chef-lieu le plus peuplé. Plusieurs candidats de
même statut sont départagés par population municipale décroissante, puis
par identifiant stable en cas d'égalité. Les noms existants des villes et
chefs-lieux sont conservés : par exemple **Canton de Saint-Théophile**.
La nomenclature comporte 44 noms issus d'une ville majeure et 671 issus
d'un centre local. Les noms apparaissent dans les fiches, le tableau des
profils et les données géographiques. Les identifiants administratifs et
les numéros techniques restent stables. Les contours, populations, classes
de ruralité et résultats électoraux ne changent pas.

`.work/name_cantons.py` applique cette règle à chaque reconstruction du site.

## Cantons

Le mode **715 cantons** affiche les cantons administratifs historiques,
indépendants des 143 circonscriptions hors métropole d'Edgarville. Les sept circonscriptions
métropolitaines restent sans découpage cantonal. Le Vatican n'est pas
inclus, puisqu'il n'a pas de circonscription uninominale.

Les frontières sont des lignes brisées irrégulières, sans grille,
formes régulières ni courbes lissées. Les limites existantes et les
côtes sont conservées. Chaque canton garde une terre principale continue ;
les îlots voisins sont rattachés au canton côtier le plus proche.
Les lacs restent entiers. Le tracé est une proposition géographique
fictive, fondée sur les formes du territoire et les villes connues.

- `cantons.geojson` : 715 objets `MultiPolygon`, identifiants stables
  `canton-001-01`, numérotation `1.1` à `150.5` hors métropole,
  circonscription et province parentes, villes et populations estimées.
- `frontieres_cantons.geojson` : les seules limites intérieures cantonales,
  regroupées par secteur historique en `MultiLineString`.
- `edgarville.geojson` et les données de `app/edgarville-data.js` contiennent aussi
  les cantons et leurs métadonnées dans `canton_metadata`.

Cliquer sur **715 cantons** dans le sélecteur de la carte. Le zoom fait
apparaître les numéros. Un clic ouvre une fiche avec carte miniature,
villes, estimation de population et liens vers la circonscription et la
province. Depuis une circonscription hors métropole, **Voir les cantons concernés**
cadre la zone en mode cantonal. Un canton peut recouper plusieurs circonscriptions ;
sa population reste la somme de ses communes administratives.

La simulation répartit les voix au niveau des cantons et des sept
circonscriptions métropolitaines, puis additionne les résultats aux niveaux
supérieurs. Les couleurs et les fiches cantonales affichent leurs propres
résultats. Les fichiers géographiques autonomes ne contiennent pas de
résultats ; l'export du simulateur les ajoute dans `election_simulation`.

## Repère

Ce monde fictif n’a pas de localisation sur Terre. Les coordonnées GeoJSON
sont **conventionnelles**, dans un repère commun aux trois dessins :

```
x_geo = x_monde / 100
y_geo = (2047 - y_monde) / 100
```

L'affichage est plan, conserve les proportions du dessin et n'utilise pas de
projection de Mercator. Il est calibré sur les **1 545 km entre Edgarville et
Thekovsky**, interprétés comme une distance à vol d’oiseau. Une unité du dessin
correspond à environ **5,40 km**. Le facteur exact est enregistré dans
`coordinate_reference.scale_reference` ; une barre d’échelle s’adapte au zoom.
Les distances et surfaces sont celles de ce repère fictif calibré.
Les contours ont été tracés manuellement depuis la carte
jointe : il ne s’agit pas d’un relevé géoréférencé ni d’une extraction au pixel.
Les lacs du territoire blanc de la carte initiale sont dessinés en bleu ciel.
Les cours d’eau et les terres colorées ne sont pas dessinés.
Les lacs forment une couche géographique distincte, au-dessus des subdivisions
et sous les villes. Le contour national inclut ces eaux intérieures.

Le second continent est ajouté à droite, sans déplacer les premiers territoires.
Ses terres blanches comprennent la zone nord-est, la zone sud-ouest, l'île de
Navédor et Abbaye-La-Foi, l'île de Rawen, Saint-Réverien et Sainte-Solange,
et les petites îles blanches.
Les proportions de chaque dessin sont conservées. Le placement relatif des
dessins est conventionnel, aucune distance entre continents n’étant fournie.

La zone blanche du troisième dessin est ajoutée à l’ouest du continent
principal, avec Tilsi, Moba, Voana, Georgia et les trois petites îles blanches.
Elle conserve ses proportions et son orientation dans le dessin fourni.

| Source | Dimensions du dessin | Décalage dans le repère commun |
| --- | --- | --- |
| Carte initiale | 1499 × 2047 | x = 0, y = 0 |
| Second continent | 2048 × 1536 | x = +1600, y = +300 |
| Continent occidental | 2048 × 1160 | x = −2148, y = +444 |

Pour le second dessin, `x_monde = x_dessin + 1600` et
`y_monde = y_dessin + 300`. Les paramètres figurent aussi dans
`coordinate_reference.sources` des fichiers GeoJSON.
Pour le troisième dessin, `x_monde = x_dessin - 2148` et
`y_monde = y_dessin + 444`. Les coordonnées x deviennent négatives à l’ouest
de la carte initiale ; les positions déjà tracées restent inchangées.

Les noms sont transcrits depuis l’écriture manuscrite. Les graphies à vérifier
sont repérées par `label_needs_review: true` dans les propriétés des villes.
Les points côtiers sont ramenés de quelques pixels à l’intérieur des contours
pour permettre leur affectation géographique ; `source_pixel` conserve leur
position de lecture et `coastal_adjustment_pixels` indique cet ajustement.

## Provinces

Les limites sont reprises depuis le croquis numéroté fourni, recalées sur le
fond de carte existant. Le contour national, les villes et les lacs sont conservés.
Les dix premières provinces couvrent les territoires de la première carte.
Quatre provinces supplémentaires reprennent les regroupements insulaires
indiqués ensuite, avec les îlots proches :

| Numéro | Territoire |
| --- | --- |
| 11 | Île de Sanctérive, Glorémont et Finovare |
| 12 | Les deux grandes îles de Navédor et de Rawen, dans une même province |
| 13 | Grande zone orientale avec Saint-Orien, Roseroc et Ponta Nova, et les îles proches |
| 14 | Zone occidentale avec Tilsi, Moba, Voana et Georgia, et les îles proches |

Les deux îles de la province 12 portent chacune le numéro 12. Les seize
provinces couvrent l’ensemble du territoire tracé sur les trois cartes.

Les frontières adjacentes utilisent les mêmes coordonnées. Les eaux intérieures
restent incluses dans les provinces, sous la couche des lacs bleu ciel.
Les petits îlots sans numéro sur le croquis sont rattachés à la province la plus
proche ; ces rattachements sont détaillés dans les métadonnées.

Interprétation de la partie sud-est : le trait à l’est de la province 7 sépare
une bande littorale sans numéro visible. Cette bande est rattachée à la
province 9, le Royaume d’Amsteris. L’île de Sorionne constitue désormais la
province 15, le Grand-duché de Sorionne-Tentres, conformément à la nomenclature
fournie ensuite. La couverture géographique reste identique.

Chaque province possède un numéro, le nom fourni par l’utilisateur, une position
d’étiquette et la liste des identifiants des villes qu’elle contient. Les numéros
s’affichent sur la carte et le nom de la province apparaît au survol.

Un clic ou une touche Entrée sur une province ouvre une fiche contenant son
nom complet, sa population, une carte miniature vectorielle et ses villes. Le territoire est
mis en évidence. La fiche se ferme avec la croix, la touche Échap ou un clic
sur la mer. Le déplacement et le pincement de la carte n’ouvrent pas de fiche.
Un clic sur une ville ouvre également la fiche de sa province.

## Populations et Vatican

La population totale est de **2 250 000 000 habitants**, dont **2 458 961**
dans le Duché d’Hydraïque et **4 923 184** dans la catégorie non territorialisée
« outre-mer et étranger ». La population d’Hydraïque a été prélevée sur cette
dernière catégorie ; le total national est conservé et toutes les provinces
ont désormais une population renseignée.
La métropole d’Edgarville compte **107 564 798** habitants, Vatican compris.
Son périmètre est transversal : il englobe une partie de l’Archiduché et la
Principauté du Vatican. Cette population métropolitaine n’est pas additionnée
aux populations administratives pour calculer le total national.

## Frontière métropolitaine

La limite de la métropole est une couche indépendante, de type `Polygon`.
Elle suit la côte existante autour d’Edgarville, puis une limite intérieure
irrégulière avec de nombreux décrochements. Le tracé est fictif et proposé
pour la simulation ; il contient plus de 300 sommets, sans courbe ni lissage.
Le périmètre a été resserré autour de la capitale après calibration : il mesure
environ **265 km d’ouest en est** et **160 km du nord au sud**. Cette emprise
est une proposition de tracé, et non une nouvelle dimension imposée par l’utilisateur.

La frontière ocre apparaît sur la carte sans changer les provinces. Le Vatican
est entièrement à l’intérieur du périmètre métropolitain. Les fiches de
l’Archiduché et du Vatican proposent « Voir les limites de la métropole »,
qui cadre la zone. Son nom apparaît une fois suffisamment zoomé.

La Principauté du Vatican, province 16, compte **800 habitants**. Sa forme et
son emplacement précis sont conventionnels : une très petite enclave est
placée au sud-est du point Edgarville. Un trou correspondant dans la province
8 évite tout chevauchement, sans modifier le contour national.
Le numéro 16 n’apparaît qu’à très fort zoom. Depuis la fiche de l’Archiduché,
« Voir la Principauté du Vatican » ouvre sa fiche et zoome sur l’enclave.

## Modifier les subdivisions

Employer le même repère pour leurs géométries `Polygon` ou `MultiPolygon`.
Chaque subdivision doit avoir un identifiant stable et un nom. Le site réserve
un groupe SVG `subdivisions-layer` entre les contours et les villes.

```js
window.Edgarville.setSubdivisions(maFeatureCollection);
```

Les provinces sont chargées automatiquement depuis `app/edgarville-data.js`
à l'ouverture d'Edgarville. La fonction `setSubdivisions` actualise aussi les données utilisées
par le bouton d’export GeoJSON.

Les données de la carte se trouvent dans la propriété `geography` de
`app/edgarville-data.js`. Les données propres à Exandria se trouvent dans
`app/exandria-data.js`. Modifier un GeoJSON de référence ne régénère pas
automatiquement ces ressources : mettre à jour le jeu de données concerné.

Navigation : glisser pour déplacer ; molette, pincement ou boutons +/− pour
zoomer ; touche 0 ou bouton de cadrage pour afficher tout le pays. Les boutons
d’export fournissent un GeoJSON et un SVG, tous deux vectoriels.


## Simulation électorale d’Exandria

Le bouton Simulation d’Exandria ouvre des réglages indépendants de ceux
d’Edgarville. Renseigner les suffrages exprimés et les neuf scores du sondage.
L’ordre politique et les couleurs sont ceux de la liste fournie. Aucun
sondage initial n’est inventé. La précision D vaut 300 par défaut ; la graine
facultative permet de reproduire un scénario.

Le moteur `exandria-elections.js` réutilise `poll-simulation.js` et
`elections.js` : un seul tirage Dirichlet (alpha = 1 + D × q), puis un
ajustement biproportionnel et un arrondi entier contrôlé, d’abord par région
puis par commune. Les totaux nationaux et les enveloppes régionales sont
conservés exactement. Les six ruralités utilisent les paliers de trois
anneaux. Les 32 543 communes sont incluses ; Belev, les Luzexandriens et Oweira
sont des agrégats sans géométrie ajoutée. Population totale : 1 750 010 800.

Les coefficients provinciaux dans `elections_exandria_config.json` reprennent
les 153 valeurs du tableau utilisateur complet. Les cinq lignes de ruralité
fournies pondèrent les communes selon leur statut. La règle de la zone mixte
est précisée dans la section Affinités provinciales et de ruralité d’Exandria.
Ils sont modifiables dans les deux tables régionales et locales, ou via
`window.ExandriaSimulator.setAffinities({regionAffinities, affinities})`.
Les réglages sont conservés sous une clé propre à Exandria. Les règles de sièges sont propres à Exandria et décrites dans la section
Attribution des sièges en Exandria.

Le mode progressif révèle 5 à 10 communes par lot, selon la même priorité
de ruralité qu’Edgarville, avec pause, vitesse et fin immédiate. Les cartes,
fiches, survols et exports n’exposent que les voix dépouillées. Le mode
Géographie conserve ses couleurs de ruralité ; Politique montre les scores
par région et, au zoom, par commune. Les points restent masqués par défaut.
API : `window.ExandriaSimulator.run(options)` (asynchrone), `pause()`,
`step(nombreDeLots)`, `finish()`, `result`, `status` et `config`.


## Populations communales d’Exandria

Les populations sont réparties directement dans chaque enveloppe régionale
par la méthode d’Edgarville : surface terrestre puissance 0,75, multipliée
par le poids du statut (100 / 30 / 9 / 2,5 / 0,9 / 0,3 de l’urbain à
l’extrêmement rural), puis par 4 pour une grande ville, 1,5 pour un centre
secondaire, 1 pour les autres communes. Un habitant minimum est réservé par
commune ; le solde est arrondi par les plus forts restes, avec départage
par identifiant. Les 14 totaux régionaux sont conservés à l’habitant près.

Le modèle et ses synthèses sont dans `populations_locales_exandria.json` ;
les 32 543 populations figurent dans `populations_villes_exandria.csv`.
Les fiches, densités, agglomérations et poids du simulateur électoral
utilisent ces nouvelles valeurs. Les trois territoires non cartographiés
conservent leurs populations, tout comme les données d’Edgarville.


## Districts électoraux d’Exandria

Le niveau Districts affiche les 172 districts ordinaires et le district 173
d’Analema. Ce dernier comprend les 48 communes de sa couronne urbaine continue
et compte 23 899 445 habitants. Les autres districts visent 9 980 611,92
habitants, tous à moins de 4 % de cette moyenne. Les contours suivent les
limites communales ; aucune commune n’a été divisée. Le graphe terrestre
reste intact. Quelques districts d’îles nécessitent des liens maritimes
explicites, sans polygones de jonction inventés. Le plan est limité aux
territoires cartographiés : Belev, les Luzexandriens et Oweira restent à part.

Les données et les affectations se trouvent dans `districts_exandria.geojson`
et `decoupage_districts_exandria.json`, les tracés continus dans
`rendu_districts_exandria.json`. Les voix communales sont agrégées dans les
districts au fil du dépouillement, avec conservation du total national en
comptant séparément les territoires non cartographiés. Dans chaque district,
une liste dépassant strictement 50 % des voix remporte tous les sièges ;
sinon, les sièges sont attribués à d’Hondt. Les districts ont une fiche et une
mini-carte, accessibles au clic, au survol et au clavier.


## Attribution des sièges en Exandria

L’assemblée compte 721 députés, majorité absolue à 361. Chaque district
ordinaire attribue trois sièges ; Analema en attribue cinq, soit 521 sièges
de district. Une liste qui dépasse strictement 50 % des suffrages exprimés
dans un district remporte la totalité de ses sièges. À 50 % exactement ou
en l’absence de majorité absolue, les sièges sont répartis à d’Hondt. Les mêmes voix nationales attribuent
50 sièges à d’Hondt et une prime indivisible de 150 sièges à la liste arrivée
en tête. En cas d’égalité de quotient dans un district, les voix nationales
puis l’ordre politique départagent les listes, comme à Edgarville.

Les allocations sont recalculées sur les seules voix dépouillées. Les
quotients encore dépendants du dépouillement sont provisoires. Les badges
nationaux indiquent le total, prime comprise ; les fiches et survols de
district indiquent leurs trois ou cinq sièges. La carte montre exactement
571 cercles : 521 dans les districts et 50 dans un bloc national dédié.
Aucun cercle ne représente la prime de 150 sièges, indiquée numériquement.
Les groupes restent de taille lisible au zoom et sont déportés avec un trait
de rappel lorsqu’ils se chevaucheraient. La vue Géographie les masque.

Les règles sont enregistrées dans `repartition_sieges_exandria.json` et
`elections_exandria_config.json`. `exandria-seats.js` réutilise le même
calcul d’Hondt que le moteur d’Edgarville. Les scénarios minuscules où un
district a zéro suffrage départagent ses sièges par les voix nationales
à la fin du dépouillement ; aucun siège futur n’est dévoilé à l’ouverture.


## Affinités provinciales et de ruralité d’Exandria

Le tableau provincial complet est enregistré dans `affinites_provinciales_exandria.json`
et appliqué par défaut aux 17 provinces et territoires, y compris Belev,
les Luzexandriens et Oweira : 153 coefficients fournis. Le tableau de
ruralité est enregistré dans `affinites_ruralite_exandria.json`. Les cinq
lignes fournies (45 coefficients) s’appliquent aux statuts urbain, périurbain,
rural, très rural et extrêmement rural.

La zone mixte, absente du tableau de ruralité, reste à compléter. Ses neuf
cases restent nulles dans le tableau de référence et provisoirement à 1
pour le calcul ; elles sont signalées « À compléter » dans les réglages.

Les coefficients provinciaux pondèrent la répartition des voix après le
tirage national ; les coefficients de ruralité pondèrent les communes
dans chaque province. Les totaux nationaux et les enveloppes provinciales
sont conservés exactement. La classification de ruralité et les populations
restent inchangées.

Au premier chargement de chaque nouveau tableau, ses coefficients fournis
remplacent les anciens réglages enregistrés ; les cases encore non fournies
conservent leurs éventuels réglages personnalisés. Les modifications
suivantes sont mémorisées normalement. Le bouton de rétablissement restaure
les deux tableaux de référence.


## Survol des résultats d’Exandria

Les villes, régions et districts utilisent le même rendu de lignes de
résultats qu’Edgarville : listes classées par score décroissant, pastilles,
barres colorées, nombre de voix, pourcentage et badges de sièges lorsqu’une
attribution existe. Les statuts provisoires ou définitifs suivent les
seules voix dépouillées. Les régions et districts possèdent une mini-carte
aux contours continus ; au zoom communal, les communes peuvent être
survolées avec leurs points masqués. La liste nationale emploie la même
présentation pour ses 50 sièges. Le panneau et les fiches au clic conservent
leur présentation.

Le calcul reste celui des moteurs partagés avec Edgarville : tirage national
unique, variations aléatoires reproductibles et coefficients provinciaux,
puis répartition de chaque enveloppe provinciale entre ses communes selon
les coefficients de ruralité et les variations locales. Les districts sont
obtenus par agrégation des communes, avec conservation exacte des totaux.


## Hémicycle de l’Assemblée d’Exandria

Le panneau des résultats affiche un hémicycle de 721 sièges, regroupés de
gauche à droite dans l’ordre politique des neuf listes. Sa géométrie est
produite par la même bibliothèque ParliamentArch 1.1.2 et les mêmes
paramètres qu’Edgarville, adaptés au nombre de députés. La majorité absolue
est de 361 sièges. La prime de 150 sièges est incluse dans les totaux de
l’Assemblée. Les 571 cercles de la carte restent ceux des districts et de
la liste nationale, sans bloc cartographique pour la prime.

L’hémicycle est actualisé sur les seules voix dépouillées : sièges en
attente gris, couleurs et total provisoires pendant la soirée, puis
répartition définitive. Les éléments SVG sont conservés entre deux
actualisations. La géométrie est enregistrée dans
`hemicycle_exandria_721.json` et embarquée dans la configuration.


## Aplats et contours continus d’Exandria

Le rendu des couleurs utilise désormais une subdivision commune raccordée
aux mêmes contours vectoriels continus que les régions, côtes et lacs. Les
jonctions côtières des parcelles sont projetées sur ces contours puis la
subdivision est reconstruite et contrôlée sans jours ni chevauchements.
Les districts et les aplats de ruralité sont réunis depuis ces mêmes
parcelles d’affichage. Les 14 caches communaux passent à la révision 4.

La vue régionale et toutes les mini-cartes emploient également ces contours
continus. Les géométries GeoJSON sources, populations, ruralités, affectations
aux districts et résultats électoraux restent les références inchangées.
Le bilan géométrique est conservé dans
`validation_contours_exandria.json`.

Les aplats de ruralité sont simplifiés conjointement à l’intérieur des
régions, avec conservation des côtes, pour limiter le poids et le nombre
de sommets. La catégorie de fond évite une couche redondante.


## Frontières des districts et communes d’Exandria

Les frontières des 173 districts reprennent directement les contours de
l’union des communes d’affichage qu’ils regroupent. Aucun lissage ni
raccourci indépendant n’est appliqué aux limites des districts. Le même
tracé sert à la carte, à la sélection et aux mini-cartes. Les affectations
communales, populations et règles électorales sont conservées.
Le contrôle est enregistré dans `validation_districts_communes_exandria.json`.


La majorité absolue de district est réévaluée sur les seules voix dépouillées.
L’attribution est provisoire tant que le district est incomplet, et peut
revenir à d’Hondt si une liste repasse sous le seuil. Une fois le district
terminé, une attribution intégrale pour majorité absolue est définitive,
sans dépendre des voix nationales. La liste nationale de 50 sièges reste
à d’Hondt ; la prime nationale de 150 sièges conserve ses règles.

## Fluidité des déplacements et du zoom

Les vues politiques et géographiques des deux pays utilisent un aperçu
en mémoire pendant les gestes, limité à six millions de pixels. Cet aperçu
conserve les couleurs, les découpes et les masques du pays affiché. Les
couches de l'autre pays sont exclues de sa préparation. Le rendu vectoriel
précis et les libellés reviennent à l'arrêt ; le SVG sert aussi de repli
si la préparation de l'aperçu échoue.

Les déplacements longs recentrent la surface sans recalcul complet en
cours de geste. Les cercles des districts d'Exandria sont déplacés en un
groupe ; leur taille reste stable pendant le zoom et la liste nationale
reste fixe. Le placement détaillé et l'évitement de la fiche sont refaits
à l'arrêt, sans lecture des dimensions de la page à chaque image.

Le dépouillement continue pendant la navigation. Son affichage est
regroupé à la fin du geste, comme celui des communes chargées entre-temps.
Les nouvelles données invalident l'aperçu pour éviter des couleurs périmées.
Les frontières et les règles de calcul électoral sont conservées.

## Bandeau TV d'Edgarville

Le bas de l'écran accueille un bandeau réductible pendant la soirée
électorale, avec les sièges publics provisoires puis définitifs de sept
listes, leur couleur, une barre de comparaison et le total des autres
listes. Le bandeau réserve sa hauteur dans la carte et les panneaux ; il
disparaît en géographie et n'est pas chargé sur la page d'Exandria. Les
portraits sont classés par nombre de sièges décroissant, le premier à
gauche. Les ex aequo conservent leur ordre précédent et les déplacements
ne rechargent pas les images. Les calculs électoraux et les données ne
sont pas modifiés.

Les sept portraits proviennent du dossier `Photos/EDG` et sont installés
dans `app/images/leaders`, sans modification des fichiers originaux. Leur
correspondance est documentée dans `app/images/leaders/README.md`. Le
cadrage des visages est réalisé par CSS et les images ne sont chargées
qu'à l'affichage du bandeau pendant le dépouillement.

## Calendrier permanent des deux pays

Les boutons SVG et GeoJSON de l'en-tête sont remplacés sur les deux pages
par une horloge commune, affichant le jour, le mois, l'année et l'heure
jusqu'aux minutes. Le calcul est partagé dans `app/calendar-clock.js`.

Le 1er décembre 2026 à 00 h, heure de Paris, correspond au 1er janvier
2093 à 00 h. Chaque mois réel représente une année fictive entière : la
part écoulée du mois est reportée sur l'année, en tenant compte de la
durée des mois réels, des changements d'heure à Paris et des années
bissextiles du calendrier fictif. Le 1er janvier 2027 ouvre ainsi 2094.

La date est recalculée depuis l'heure réelle de l'ordinateur, sans état
enregistré ni dépendance à la soirée électorale. Elle continue donc
d'avancer lorsque les pages sont fermées, pendant une pause du
dépouillement ou une mise en veille, et se remet immédiatement à jour
au retour sur la page.


## Continent à l’est de Menter

Le continent de la carte fournie le 11 décembre 2026 est ajouté à l’est du
continent de Menter, dans le même repère et avec un bras de mer entre les
deux. Le relevé manuel conserve les côtes, les îles et les frontières noires
qui traversent la forêt. Les aplats forestiers, les reliefs et les fleuves
ne créent aucune frontière. Les treize pays restent gris dans les vues
politique et géographique des deux pages.

`continent_extreme_orient.geojson` contient ces territoires et les 38 villes
relevées. Le complément partagé `app/far-east-data.js` les charge après les
données de chaque pays. Les villes étrangères suivent le bouton « Afficher
les villes », gardent une taille stable au zoom et masquent les libellés
qui se chevauchent. Elles restent visibles en déplaçant la carte depuis
Edgarville comme depuis Exandria. Les noms manuscrits incertains portent
la métadonnée `label_needs_review`.

Les géométries préexistantes, les populations, les simulations électorales
et le réseau ferroviaire sont conservés. Les contrôles se trouvent dans
`.work/far-east-geometry-validation.json` et
`.work/far-east-ui-validation.json`.


## Archipel austral entre les deux continents

Le dessin fourni avec le globe est relevé à plat, puis placé au sud du
bras de mer entre le continent de Menter et celui de l’extrême-orient.
Le nouveau groupe compte 33 îles et îlots, rattachés aux deux pays du
dessin, et 11 villes. Tous les pays restent gris. Le globe sert uniquement
à guider le placement relatif, sans déformation sphérique des côtes.

Aucun sommet des terres précédentes n’est déplacé. Le repère conserve
son origine et son échelle ; ses limites sont prolongées vers le sud pour
accueillir l’archipel. Les villes utilisent le bouton « Afficher les villes »
sur les deux pages. Les données sont dans `continent_austral.geojson` et
le complément partagé `app/southern-continent-data.js`.


## Continent boréal au nord de Menter

Le dessin principal est ajouté au nord du continent de Menter, à plat,
sans rotation ni perspective reprise du plan général. L’encart oriental,
son cadre et les îles qu’il contient sont exclus. Les huit pays, répartis
sur 32 îles et îlots, sont grisés ; 32 villes du dessin principal sont
relevées et utilisent le bouton « Afficher les villes » des deux pages.

Les données sont dans `continent_boreal.geojson` et le complément partagé
`app/northern-continent-data.js`. Le planisphère est prolongé vers le nord
sans modifier l’origine de projection, l’échelle ou les coordonnées des
terres déjà présentes.


## Position du continent d’Hydraïque

Le bloc continental d’Hydraïque est replacé au sud du continent oriental,
à l’est de l’archipel austral, selon le plan fourni. Sa forme, son échelle
et son orientation sont conservées. Les pays voisins et les quatre îlots
d’Exandria qui appartiennent à ce bloc suivent le déplacement.

`app/world-placement.js` partage la projection d’affichage entre les deux
pages et adapte les caches des côtes, les découpages, les villes, les
maillages communaux et la détection des communes au survol. Le déplacement
agit uniquement sur l’affichage : les coordonnées du modèle électoral,
les populations, les paramètres et les résultats pour une même graine
restent identiques. Les autres continents conservent leurs positions.
La translation est documentée dans `placement_continents.json`.


## Continent polaire au nord du planisphère

Le continent de Litwak et Polaris est ajouté dans la partie nord, selon le
plan général fourni, au-dessus du continent d’extrême-orient. Le dessin est
relevé à plat, sans rotation ni perspective ; les terres déjà présentes
conservent leurs coordonnées et leur position affichée. Les bandes de neige
et le cadre polaire sont exclus des frontières politiques.

Les huit pays sont grisés sur les deux pages. Les dix îles et îlots portent
27 villes, accessibles par « Afficher les villes ». Les noms manuscrits
incertains sont signalés dans les propriétés `label_needs_review`.

Les données sont dans `continent_polaire.geojson` et le complément partagé
`app/polar-continent-data.js`. L’enveloppe du planisphère est prolongée vers
le nord sans changer l’origine de projection ni les données électorales.

## Équateur du planisphère

Une ligne verte horizontale repère l’équateur sur les deux pages. Son
ordonnée est la moyenne des positions des pôles, soit
`world_y = 1352.336594239`. Le repère utilise les dimensions terrestres ;
les coordonnées sources des pays et l'échelle kilométrique sont conservées.

## Placement compact des continents

Les continents sont rapprochés par translations horizontales et verticales,
sans mise à l'échelle, rotation ni modification des contours. Le continent
principal Edgarville-Exandria est ensuite remonté au nord ; le bloc du Menter garde son placement.
Les archipels boréal et austral, le continent du nord, celui de Lambda et
le bloc de l'Hydraïque occupent le reste du globe, sans chevauchement,
y compris au raccord est-ouest. Lambda se situe environ 1 309 km au sud
du nouvel équateur.

Les positions des deux archipels illustrés ont été échangées : celui
d'Oseva, Faco et Oneupof (`continent-austral`) occupe l'ancien emplacement
au nord de celui de Danzing et Dymamo (`continent-boreal`). Ce dernier
occupe l'ancien emplacement au sud, avec un ajustement de 62 unités vers
l'ouest pour garder un passage maritime avec le continent de Lambda.
Leurs dimensions, orientations, frontières et villes sont conservées.

Le placement est partagé par les deux pages dans `app/world-placement.js`
et documenté dans `placement_continents.json`. Les villes, les côtes et
les maillages de l’Hydraïque suivent leur continent. Les coordonnées du
modèle électoral, les populations et les paramètres des scrutins sont conservés.

## Planisphère continu et continents glaciaires

Le tour équatorial est de 40 075 km à l'échelle actuelle, soit
7 421,754550502 unités du plan. La distance entre les pôles à la surface
est de 20 004 km, soit 3 704,673188478 unités. Ces dimensions terrestres
arrondies remplacent le précédent globe de 87 951 km. Les continents
gardent leurs tailles ; les villes, limites et réseaux suivent leur bloc.

Le glisser-déposer, le défilement horizontal du pavé tactile et Maj +
molette permettent de faire le tour du monde vers l’est ou l’ouest.
La molette verticale continue de zoomer. Les copies partagent la même
scène SVG et renvoient vers les mêmes territoires.

Les calottes couvrent toute la largeur du globe. Le bord sud arctique
est à 500 km au nord d’Hemizdore depuis le rapprochement polaire et le bord nord antarctique à
1 000 km au sud des terres du bloc de l’Hydraïque. Leur tracé s’adapte aux
nouvelles positions des références et aux pôles rapprochés. Leurs contours
et leur remplissage utilisent directement les coordonnées d'affichage,
afin de ne pas subir les translations réservées aux continents.

Les données de glace figurent dans `continents_glaces.geojson` et
`app/ice-cap-data.js`. Les placements et le raccord sont documentés dans
`placement_continents.json` et `planisphere_config.json`.

## Modes Politique, Géographie et Ferroviaire

Le mode Géographie n’affiche plus de réseau ferroviaire, de gares ni de
catalogue des lignes. Le bouton Ferroviaire, à côté de Géographie, affiche
le réseau d’Edgarville, les TGV, Intercités, TER, tunnels et gares avec leurs
commandes habituelles. Les raccourcis vers une ligne, une gare ou un tunnel
ouvrent directement ce mode. Les couleurs et les sièges électoraux restent
réservés au mode Politique. Le choix du mode est conservé dans l’état de page.

Le réseau disponible étant celui d’Edgarville, le bouton Ferroviaire est
désactivé pour Exandria. La carte géographique et la ruralité d’Exandria
conservent leur fonctionnement. Le planisphère et ses répétitions sont
communs aux trois modes.


## Tropiques du planisphère

Deux parallèles rouges en pointillés repèrent les tropiques du Cancer
(nord) et du Capricorne (sud) sur les deux pages, dans tous les modes.
Leur position à ±23,44° est calculée à partir de la distance entre les
pôles : une unité de latitude correspond à 1/180 de cette hauteur. Leur
décalage par rapport à l'équateur vaut `hauteur_du_globe * 23.44 / 180`.
Les traits et les noms suivent le zoom et la répétition est-ouest.

## Cercles polaires du planisphère

Les cercles polaires arctique et antarctique sont tracés en bleu en
pointillés sur les deux pages, dans tous les modes. Ils sont placés
à ±66,56° (90° − 23,44°), selon le même repère pôle à pôle que les
tropiques. Les noms suivent le zoom et les repères se répètent vers
l’est et l’ouest.


## Référence polaire et dimensions de la planète

Les pôles Nord et Sud définissent +90° et −90°. L’équateur est à
mi-distance ; les parallèles utilisent 180° entre les deux pôles.
Le pôle Nord est à `world_y = -500` et le pôle Sud à
`world_y = 3204.673188478`. La distance nord-sud à la surface est de
20 004 km et le tour équatorial de 40 075 km. Le rapport du planisphère
vaut environ 2,00335:1, en tenant compte des dimensions terrestres arrondies.
Les latitudes sont interpolées linéairement entre les pôles pour l'affichage.
L’échelle Edgarville–Thekovsky et les données électorales sont conservées.
Les vues sauvegardées dans un ancien cadrage sont recentrées automatiquement.

Le dézoom est limité à une vue allant de 1 000 km au nord du pôle Nord
à 1 000 km au sud du pôle Sud. Le cadrage vertical reste dans ces limites,
y compris pendant un glissement, un zoom tactile ou la restauration d'une
vue sauvegardée. Le défilement horizontal du planisphère reste continu.

## Grille des latitudes et longitudes

Les deux pages affichent un quadrillage discret tous les 15° dans les trois
modes de carte. Les parallèles vont de 90° S à 90° N. Le méridien d'origine
0° est au centre du planisphère ; les longitudes vont de 180° O à 180° E.
Le méridien 180° est tracé une seule fois au raccord des copies du globe.

Les graduations N/S et E/O gardent leur taille à l'écran pendant le zoom.
Les latitudes sont indiquées à droite de la vue et les longitudes en haut ;
leurs graduations s'espacent à faible zoom pour éviter les chevauchements.
La grille suit le défilement continu, figure dans les exports SVG et laisse
passer les clics vers les pays, villes et réseaux. Elle utilise le repère
d'affichage terrestre, sans changer les coordonnées du modèle électoral.

## Référence graphique de l'atlas

La présentation reprend le modèle fourni : eau bleu grisé, aplats pastel,
frontières fines, léger grain de papier, noms des villes en caractères sérif
et noms de pays en capitales espacées. Les 43 pays ont une teinte stable,
distincte de leurs voisins. Les six noms de pays existants sont repris ;
les pays sans nom restent sans étiquette et aucune mer n'est nommée par défaut.
Les vues électorales conservent leurs couleurs de résultats et la ruralité
reste disponible. Les villes sont visibles par défaut sur une nouvelle vue,
avec priorité aux grandes villes et masquage des étiquettes qui se superposent.

Une couche commune affiche les 205 villes majeures connues de tous les
continents, indépendamment du pays sélectionné. Les centres locaux et
communes du pays actif s'y ajoutent au zoom. Symboles, taille et police des
villes sont identiques d'un continent à l'autre. Le placement des noms
utilise les dimensions réelles des textes et vérifie aussi les copies du
globe ; il réserve la place des autres noms, légendes, commandes et panneaux.
Les étiquettes sans place disponible réapparaissent lorsqu'on zoome.

Les aplats des 43 pays restent présents dans tous les modes et sur les
copies du planisphère. Le survol ajoute un voile blanc de 14 % sur le pays
entier, sans changer sa couleur enregistrée, ses frontières ni sa sélection.

`atlas_design.json` contient les teintes et les futurs noms : chaque pays
est identifié par son ID existant, avec son champ `name`. `water_labels`
peut recevoir des objets `{name, position: [longitude, latitude]}`. Les
positions des noms de pays restent en coordonnées sources et suivent les
déplacements des continents. Le fichier autonome `app/atlas-design-data.js`
est généré par `.work/build_atlas_design.py` ; `app/atlas-design.js` gère
l'affichage, sans modifier la géométrie ni les données électorales.



## Alignement des villes du nord

Le continent principal d’Edgarville et d’Exandria est translaté vers le
nord pour placer Manlim à 77° N. Le continent polaire est également
remonté : Hemizdore atteint 82° N, à 500 km au sud du rivage arctique.
Le bord de la glace est ajusté vers le pôle nord pour maintenir un bras
de mer et éviter tout chevauchement avec les terres déplacées.

Les pôles, les graduations, l’échelle et les dimensions des continents
restent identiques. Le Menter, l’Hydraïque et les autres continents
gardent leur position. Les villes, les découpages, les maillages
communaux et le réseau ferroviaire suivent la translation d’affichage
sur les deux pages ; les coordonnées du modèle électoral sont conservées.


## Aperçu des pays et marge polaire

Le niveau « Pays » ouvre les deux pages et est sélectionné à l’entrée du
mode Géographie. Il affiche les couleurs et les frontières nationales,
les lacs et les villes, en masquant les découpages et sièges territoriaux.
Les niveaux Provinces, Circonscriptions et Cantons restent accessibles
pour Edgarville ; Régions et Districts restent accessibles pour Exandria.
Le niveau choisi est conservé dans les points de reprise des pages.

La glace couvre également les 1 000 km autorisés par le dézoom au-delà
de chacun des pôles. Cette extension visuelle se répète avec le planisphère ;
les côtes de la glace, les pôles et les dimensions de la planète sont inchangés.


## Noms des pays et villes du continent occidental

Les libellés de carte deviennent « SAINT-EMPIRE EDGARVILLOIS » et
« TENTRES ». Le continent d’Hydraïque accueille les noms ETHEN (nord),
EFLEA (sud), FÉDERATION ELENIQUE (ouest), MELITSEN (est) et TIGREAL
(îles du sud-ouest), selon les couleurs de l’aperçu fourni.

Trente villes du dessin de référence sont ajoutées, dont six capitales.
Les quatre villes existantes d’Hydraïque sont conservées. Les points
côtiers sont ramenés sur leur terre dans la tolérance du tracé ; les
quelques lectures manuscrites incertaines gardent `label_needs_review`.
Les villes reprennent les symboles et l’évitement des libellés de l’atlas.

Le complément `app/western-places-data.js` partage ces noms et villes
sur les deux pages. Sa source est `noms_et_villes_occidentales.geojson`.
Les frontières, couleurs, positions des continents, populations et
données électorales restent identiques.


## Noms du continent de Servin et Tuman

Le groupe continental boréal, déplacé au sud lors de la disposition du
planisphère, porte les noms SERVIN (Dymamo), TUMAN (Truman), HOLY,
RÉPUBLIQUE FILOTIENNE (Filot), ILES SOLENAYS (Baffen), ILES MILINENNES
(Meridgo), ARCHIPEL ETA (Danzing) et BALNERY (Coral). Les couleurs, les
frontières, les villes et les placements sont conservés sur les deux pages.


## Sunnington et rattachement de Xolfona

Les pays de Severevna, Viloumina et Smeagold forment SUNNINGTON. Leurs
frontières internes sont dissoutes ; Smeagold reste sa seule capitale.
Toutes les villes conservent leurs noms et positions. Les autres noms
du continent sont KENATTA, GRANDE COMTÉE, PRARY, LYSTER, ROYAUME DE
VILLERMINIA et ILE DE LUZCA, selon l’aperçu fourni.

L’île de Xolfona et sa ville appartiennent désormais à Exandria. La côte
de l’île est ajoutée au contour national d’Exandria, à ses caches de
dessin et à sa détection de survol, dans le placement de l’extrême-orient.
Les anciennes côtes d’Exandria restent identiques. Les populations,
circonscriptions et calculs électoraux restent ceux du modèle existant.


## Détail de l’archipel de Pantesovia

Le dessin rapproché du 13 décembre 2026 précise le territoire autour de
Pantesovia : 31 îles et îlots, dont l’île principale et 30 ajouts. Les
petites îles de la chaîne occidentale et du sud sont incluses. Les traits
de relief et les inscriptions du dessin ne créent aucune frontière.

Le relevé garde la position exacte de Pantesovia, et une échelle uniforme
calée sur l’île principale existante. Les pays voisins, les autres côtes,
les couleurs et les positions de toutes les villes restent identiques.
Le détail est partagé sur les deux pages par `app/far-east-data.js` et
figure dans les trois GeoJSON contenant le continent. La géométrie et
sa provenance portent le même identifiant de pays qu’auparavant.


## Villes de Bavaria, Dow et Vesperal

Le dessin du 13 décembre 2026 apporte 21 villes : 12 au Vesperal, 2 à Dow,
7 en Bavaria. Les couronnes désignent Ste Jeanne, Dow et Tetra comme
capitales. Les points suivent la transformation du dessin oriental
(origine 1600, 300 ; hauteur source 2047), avec un ajustement côtier limité
pour conserver les marqueurs sur leur pays. Les transcriptions incertaines
conservent `label_needs_review` dans les données sources.

Les deux pages chargent `app/eastern-places-data.js` avant le placement du
monde et partagent les mêmes points, styles et règles d'évitement des textes.
Le fichier `noms_et_villes_orientales.geojson` conserve les pixels de référence.
Les pays, frontières, populations et paramètres électoraux restent identiques.


## Mode météo mondial — atmosphère v4

Les vues Météo des deux pages conservent 128 × 64 cellules, deux couches
atmosphériques et les quatre affichages Température, Vent, Pluie/neige et Pression.
Les paramètres planétaires restent terrestres : rotation de 24 h et obliquité
23,44°. Le calendrier fictif pilote le Soleil, les saisons et l'heure locale.
La latitude et les vents dominants fournissent une circulation de fond paramétrée ;
les perturbations et fronts évoluent avec l'état de l'atmosphère.

### Énergie et températures

Le moteur calcule un bilan radiatif gris à deux couches : Soleil absorbé,
réflexion par le sol/neige/glace/nuages, émission infrarouge et absorption par
l'air humide et les nuages. Les nuages bas et hauts ont des effets différents.
Le flux sensible et l'évaporation échangent chaleur et eau avec la surface.
Les diagnostics vérifient la fermeture algébrique du bilan radiatif, les
bilans d'eau et la chaleur conservée lors du transport atmosphérique.
Ce contrôle radiatif ne constitue pas un bilan fermé de toute l'énergie :
la capacité thermique des sols varie, les calottes permanentes sont prescrites
et une faible relaxation thermique de 90–120 jours représente des échanges
verticaux non résolus. Ce modèle réduit ne remplace pas un modèle opérationnel.

La température stockée dans la couche basse représente une couche moyenne
centrée à environ 1250 m au-dessus du terrain. La température près du sol
est diagnostiquée avec un écart thermique de 8,125 °C ; ce diagnostic reste
simplifié, notamment en situation d'inversion. L'instabilité convective est
estimée avec un niveau de condensation, une détente sèche puis humide et
une approximation de l'énergie de flottabilité entre les deux couches.
Les températures et humidités sont transportées avec le vent. La rotation,
le frottement, l'ajustement des ondes et la croissance barocline sont simplifiés.
Un stencil plus large près des pôles respecte la résolution réduite des calottes
et évite l'accumulation artificielle de pression dans les très petites cellules.

### Surfaces et océans

`weather_surfaces.geojson` est une couche indépendante des couleurs politiques.
Elle contient une trace provisoire de la forêt sombre du dessin oriental.
Les autres biomes sont estimés par latitude, altitude et distance à la côte :
prairie, forêt, sol aride, toundra, roche, glace, océan et lac. Les lacs proviennent
de leurs contours géographiques. Albédo, capacité thermique, réserve d'eau,
évaporation et frottement varient selon le type de surface. Ces classifications
restent provisoires et sont indiquées comme estimées dans le panneau.

Les polygones de remplacement utilisent les coordonnées sources de la carte
et suivent les continents. Codes modifiables : 1 prairie, 2 forêt, 3 sol aride,
4 toundra, 5 roche. Après modification du GeoJSON, exécuter
`python sync-weather-surfaces.py` puis recharger les pages pour rafraîchir
`app/weather-surface-data.js`. La couche est limitée aux terres lors du calcul ;
elle ne change aucune frontière. Les 24 chaînes de `weather_terrain.geojson`
restent des estimations de 900 à 3100 m et conservent leur miroir embarqué.

L'océan possède une couche mélangée équivalente à environ 25 m, les lacs 5 m.
Une circulation lente répond aux vents et à une pente thermique simplifiée,
avec déviation opposée entre hémisphères et contrainte côtière. Les courants
s'actualisent chaque jour fictif et transportent la température toutes les
six heures. Le transport renormalisé ne traverse pas les terres ni les bassins
séparés et corrige le bilan thermique de chaque bassin. La glace de mer très
compacte n'est pas advectée avec l'eau libre. Gel et dégel simplifiés tiennent
compte de la chaleur latente ; le seuil est distinct pour lac et eau salée.
Il ne s'agit pas d'une circulation océanique tridimensionnelle.

### Précipitations et stockage

Les réservoirs nuageux distinguent pluies étendues (dont les fronts), convection
et soulèvement de relief. Les nuages accumulent de l'eau avant de précipiter :
réserves minimales de 0,12 / 0,18 / 0,10 kg/m² respectivement. La conversion
accélère avec la profondeur du réservoir et l'activité convective. Les averses
exigent une instabilité et une humidité suffisantes, ainsi qu'un déclencheur
(soulèvement, convergence ou chauffage). Une activité persistante avec hystérésis
permet une phase d'averse puis son extinction ; une faible instabilité positive
ne suffit plus à entretenir une bruine permanente.
Leurs temps de précipitation diffèrent ; une partie des précipitations peut
s'évaporer avant d'atteindre le sol. Les taux de pluie et neige sont en mm/h
d'équivalent eau. Le panneau affiche l'origine dominante, ou un mélange.
La neige accumulée fond en consommant de l'énergie ; les sols se remplissent,
s'assèchent et évacuent le surplus. L'évaporation, les transferts de vapeur,
la condensation, les nuages et les précipitations partagent le même bilan d'eau.

Les trois réservoirs libèrent leur excédent par épisodes : déclenchement à
1 / 0,7 / 0,7 kg/m² respectivement, seuil convectif porté à 1,2 kg/m² quand
l'activité s'éteint. La conversion rapide laisse une réserve de
0,12 / 0,18 / 0,10 kg/m². Cette séparation entre déclenchement et réserve
permet une accumulation, une averse puis une interruption, au lieu de
transformer chaque petite condensation en pluie à chaque pas.

La pluie calculée est une moyenne sur une maille d'environ 310 km à l'équateur,
pas l'intensité ponctuelle d'un orage. Le raster et le pointeur utilisent les
mêmes valeurs. Les moyennes horaires de pluie et leur diagnostic nuageux restent fixes
pendant l'heure ; elles ne sont pas interpolées dans les heures ou mailles
voisines sèches. Les traces inférieures à 0,05 mm/h sont affichées comme sèches. Les intensités
proviennent directement des réservoirs physiques, sans redistribution spatiale.

La couverture nuageuse diagnostiquée tient compte des condensats conservés et
de l'eau précipitée pendant le même intervalle horaire, plutôt que des seuls
condensats restant après la pluie. Elle est distincte de l'opacité radiative.
Le calcul radiatif tient compte du support partiel des nuages dans la maille,
pour que la maturation de l'eau nuageuse ne provoque pas un refroidissement
excessif. Le raster nuageux est plus opaque et reste disponible dans la vue
Pluie. Les nuages, les intensités et le seuil d'affichage sont communs au
raster et aux valeurs au pointeur. La résolution physique et visuelle reste
128 × 64 cellules ; aucun bruit de petits orages n'est ajouté au rendu.

L'état comporte 25 champs persistants, dont l'activité convective. Le moteur avance par pas d'une heure
fictive, puis interpole les champs continus pour l'affichage jusqu'aux minutes.
Les moyennes horaires de précipitations et leur couverture nuageuse restent
fixes pendant l'heure.
Les huit champs publics sont inchangés. Huit champs auxiliaires ajoutent les
trois origines des précipitations, les courants est/nord, la température de
surface, la neige au sol et le taux de remplissage du sol. Le cache conserve
trois paires horaires au maximum, environ 3 Mio de champs avec ces auxiliaires.
Les prévisions +24 h/+72 h avancent sur une copie de l'état courant et
n'enregistrent jamais le futur comme présent. Elles restent déterministes.

### Sauvegarde et longue absence

`app/weather-state.js` conserve deux checkpoints au maximum, d'environ
800 Kio chacun, dans IndexedDB, avec repli sur localStorage puis en mémoire.
Les enregistrements vérifient version, graine, empreintes géographiques,
date, longueur et bornes des champs. Une ancienne page ne remplace pas une
sauvegarde plus récente. La v5 utilise une clé IndexedDB distincte pour éviter
qu'un ancien onglet n'écrase l'état courant. Les sauvegardes v4 compatibles
sont migrées en conservant tous leurs champs, avec une activité convective
initialement nulle. Les sauvegardes v3 compatibles conservent aussi les
températures de surface et les réserves ; la définition verticale de leur
température basse est convertie.

Jusqu'à 31 jours fictifs d'absence, tous les pas manquants sont rejoués.
Au-delà, l'océan, les courants, les sols, la neige et la glace sont conservés
et avancés par un modèle lent de surface avec forçage climatique moyen.
Cette approximation utilise des pas quotidiens, puis mensuels pour les très
longues absences. L'atmosphère rapide est reconstruite cinq jours avant la
date cible et remise en équilibre avec ces réserves. Le panneau indique
« Atmosphère reconstruite, réserves préservées ». L'historique exact des
événements atmosphériques n'est pas reconstitué pendant ce rattrapage lent.
Une modification des seuls biomes peut réutiliser les réserves sauvegardées
si l'empreinte terres/relief est identique. Le compteur de date reste absolu.

Les pages partagent leur historique lorsqu'elles ont la même origine et le
même stockage navigateur ; les règles file:// dépendent du navigateur.
La sauvegarde reste locale. Une histoire mondiale strictement continue et
commune à plusieurs appareils nécessiterait un calculateur central.

### Coût et vérifications

Les calculs sont découpés dans un Worker avec progression, puis le Worker
est libéré. Un repli découpé prend le relais s'il est indisponible. Hors Météo
ou dans un onglet masqué, calculs et animation s'arrêtent. Le raster reste
actualisé toutes les dix secondes réelles, les vents à 520 particules,
12 images/s et 1,2 million de pixels au maximum. Le panneau et les options
de villes, nuages, fronts et navigation sont conservés.

Les scripts `.work/test_weather_v5_engine.cjs`,
`.work/test_weather_v5_storage.cjs`, `.work/test_weather_v5_view.cjs` et
`.work/test_weather_v5_fallback.cjs` contrôlent énergie, eau, surfaces,
convection, océans, prévisions, migration et reprise, sur les deux pages.
Les tests de vue utilisent un Worker réel avec des fixtures DOM/Canvas ;
ils ne constituent pas une vérification visuelle dans un navigateur.

Le test `.work/test_weather_v5_rain.cjs` compare quatre dates à la v4 :
surface pluvieuse, intensités, surface nuageuse, bilan d’eau,
accord raster/pointeur et répétition des longitudes.
`.work/test_weather_v5_sampling.cjs` vérifie les limites sèches et le passage
d’une heure sèche à une heure pluvieuse. Des colonnes contrôlées
vérifient l'absence de pluie avec un nuage immature et l'activation d'une
averse avec un nuage mature et une forte instabilité.

Le banc climatique hors ligne est `.work/test_weather_v5_climate.cjs` :
`node .work/test_weather_v5_climate.cjs --years 1 --members 2` simule deux
histoires d'un an avec des graines différentes, soit deux années cumulées.
Les départs sont répartis sur plusieurs décennies du calendrier. Il contrôle
les saisons, l'évolution des moyennes annuelles, les extrêmes, les bilans et
la fréquence des limitations numériques. Ce test prolongé est distinct du
coût de la carte interactive ; durée et nombre de membres sont configurables.

La grille d'environ 310 km à l'équateur représente les grandes circulations.
Les orages individuels, brises, vallées, nuages détaillés et phénomènes
urbains restent paramétrés. Les tests de cohérence ne remplacent pas une
validation par observations, inexistantes pour cette géographie fictive.
