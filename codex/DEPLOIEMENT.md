# Codex collaboratif d’Écalyptos

La production Netlify active live via netlify.toml avec les deux paramètres publics Supabase. Les aperçus restent en mode demo par défaut. Pour désactiver live, changer CODEX_MODE dans le contexte production du fichier netlify.toml.

Les HTML locaux conservent le Codex de démonstration. La compilation Netlify remplace uniquement le lecteur et ses styles dans dist quand CODEX_MODE vaut live. La carte et les chiffres géographiques restent publics. Les visiteurs peuvent lire les fiches publiées et leurs images sans compte. Les brouillons et la corbeille restent privés. Les contributions ne sont jamais intégrées à Git ou au dossier dist.

## Première installation

1. Créer un projet Supabase de test. Désactiver les inscriptions publiques et anonymes. Appliquer une seule fois les six fichiers de supabase/migrations dans l’ordre numérique depuis le SQL Editor ou les migrations Supabase. Vérifier que le schéma public est exposé par la Data API.
2. Dans Authentication, créer deux utilisateurs confirmés de test avec mot de passe. Le formulaire gère la connexion par mot de passe. Aucun parcours de définition de mot de passe par invitation n’est encore intégré. Attribuer les droits avec les UUID des comptes depuis le SQL Editor.

~~~sql
insert into public.codex_members(user_id,display_name,countries,is_admin)
values ('UUID_A_REMPLACER','Edgar',array['edgarville'],true),
       ('AUTRE_UUID_A_REMPLACER','Joueur',array['exandria'],false);
~~~

Les identifiants sont les id de window.MapAtlasDesign.countries. Les pays sans géométrie utilisent provisoirement leur nom exact dans unplaced. Conserver ces clés en cas de renommage. Un joueur inscrit dans codex_members peut écrire ses personnages dans tous les pays et ses articles dans les pays attribués. La liste countries ne donne pas accès aux brouillons des autres. Un administrateur peut gérer toutes les fiches. Le rôle world_editor permet de créer et modifier les fiches hors du Saint-Empire, y compris les publications des autres, sans pouvoir dépublier ou supprimer celles-ci. Les brouillons des autres restent privés. Pour suspendre les accès, passer enabled à false. Les liens image déjà signés restent valides au plus 120 secondes.

3. La migration crée le bucket privé codex-images. Vérifier que les règles de Storage existantes ne donnent aucun accès général aux autres buckets. Les joueurs envoient directement leurs fichiers WebP avec leur session. Chaque lecture utilise une URL signée valable 120 secondes.
4. Dans Netlify, conserver la racine du dépôt comme base et utiliser netlify.toml. Le build requiert Node 22 et Python 3.12. Utiliser un contexte de préproduction isolé pour les premiers tests. Les variables de production ne doivent pas être exposées aux builds de branches non approuvées.

| Variable | Portée | Valeur |
|---|---|---|
| CODEX_MODE | Builds | demo par défaut, live pour activer |
| SUPABASE_URL | Builds | URL HTTPS du projet Supabase |
| SUPABASE_PUBLISHABLE_KEY | Builds | clé publique sb_publishable_ uniquement |

Ne pas placer les secrets dans app, dans le dépôt ou dans les HTML. Aucune clé service_role requise. Toujours redéployer après changement.

## Validation

- Installer les dépendances avec npm ci et lancer npm test. Les tests utilisent PostgreSQL embarqué avec des utilisateurs simulés et ne contactent aucun compte réel.
- Pour une compilation complète, utiliser le dépôt publié contenant project-data/manifest.json et les archives, puis npm run build. Sur la copie source Windows, Publier.bat --check vérifie la préparation sans envoyer de commit.
- Sur la préproduction, vérifier le refus d’un compte non habilité, créer un brouillon, vérifier sa confidentialité depuis l’autre compte, puis publier, modifier depuis deux fenêtres, contrôler le conflit de version, mettre à la corbeille et restaurer. Vérifier le refus de lecture du bucket privé sans signature.
- Sauvegarder la base et les objets privés séparément avant import massif. Séparer les ressources de test des données réelles.
- Pour revenir à la démonstration, passer CODEX_MODE à demo en Build, puis redéployer. Désactiver les membres suspend les écritures. La consultation publique reste ouverte tant que ses politiques SQL sont actives. Aucun effacement de la base.

## Limites du premier socle

La session reste en mémoire jusqu’au rechargement. Les brouillons sont automatiques. Le bouton Publier rend immédiatement la fiche publique. La recherche porte sur les titres de la rubrique. Les versions antérieures sont accessibles à l’opérateur SQL dans codex_revisions. La corbeille est réversible, sans purge automatique.

Les réservations média sont limitées à 250 Ko par image, 100 par joueur par heure et 3 600 emplacements au total (900 Mo maximum). Un envoi interrompu ou un fichier remplacé conserve sa réservation. Rapprocher codex_media des objets Supabase Storage et des références courantes et historiques avant tout nettoyage. Ces limites ne plafonnent ni les lectures ni les crédits Netlify. Surveiller les quotas des deux services. Pas de sauvegarde automatisée, de gestion graphique des comptes à ce stade.


## Institutions

Sur une installation existante possédant déjà les trois premières migrations, appliquer uniquement 202612190002_institutions.sql avant la mise en ligne. Contrôler que codex_institutions est lisible publiquement et que seul codex_govern peut insérer des versions pour les joueurs autorisés. Les anciennes compositions sont publiques et immuables. Chaque nomination référence la fiche publique du personnage. Si elle devient privée ou est retirée, le portrait et le nom cessent de figurer dans les compositions. Les dates suivent le calendrier du jeu.

Dans Index, ouvrir le Codex du pays, se connecter, puis choisir Administrer le pays. Configurer les postes dans Postes et gouvernement et les présidences dans Parlement. Publier les institutions une fois les quatre onglets remplis. La création rapide d’un personnage publie sa fiche séparément, même si la composition est ensuite abandonnée. Les groupes ajoutés depuis le catalogue de partis copient leur nom et leur couleur pour conserver leur autonomie. Les sièges restants apparaissent comme vacants. L’import reprend le dernier résultat complet conservé sur ce navigateur pour le pays concerné. Les versions sont accessibles dans Politique et Histoire.

## Articles encyclopédiques

Utiliser « Créer un article » pour le catalogue. Sur une ancienne fiche, « Appliquer un modèle » propose les modèles de la même rubrique et conserve son identifiant. Les personnages anciens peuvent aussi passer directement par Modifier. La conversion prend effet à la publication. Les noms complets trouvés dans le texte sont reliés lors de chaque publication, en respectant les liens manuels et les sections. Les liens des fiches antérieures sont ajoutés à la lecture grâce à l’index initial.

### Mise à niveau du Codex

Sur une installation disposant déjà des quatre premières migrations, appliquer 202612220001_state.sql puis 202612220002_drafts.sql. La première protège la fiche Pays unique, y compris lors de créations simultanées. Si des doublons actifs existent, elle échoue sans les supprimer. La seconde isole les brouillons par auteur. Sans cette dernière, les brouillons restent sur le navigateur. Les données locales persistent après déconnexion sur ce profil de navigateur. Éviter les postes partagés pour les brouillons privés.

Mes brouillons affiche les articles en cours du pays sélectionné. Une nouvelle photo principale devra être resélectionnée à la reprise. La galerie accepte des photos recadrées et compressées dans la limite de taille de la fiche. Pour des catalogues volumineux, utiliser les références à des fiches illustrées.

Les métadonnées et les blocs sont enregistrés dans le texte de la nouvelle fiche, sous un en-tête @cx versionné par wiki.schema. La taille cumulée doit rester sous la limite de 60 000 caractères. Élections et gouvernements sont classés en histoire et filtrés par préfixe. Les relations bilatérales n’ont qu’une fiche source. Le second portail référence la version publiée et ne confère aucun droit supplémentaire.

Le journal intégré aux modèles liste les publications, leur auteur déclaré et le résumé. Il ne donne pas accès aux anciennes révisions privées stockées par Supabase et ne constitue pas un journal inviolable. Les galeries référencent les illustrations d’autres fiches publiées. Pour le texte, utiliser [[Titre|libellé]], **gras**, *italique* ou des intertitres == Titre ==. Le sélecteur insère une référence stable par identifiant. Les blocs de données indiquent leur format dans le formulaire.

### Premier déploiement de la V2

Pendant le build Netlify de production, le site interroge son URL publique pour récupérer app/codex-links-v1.json. Si ce fichier est absent (404), le build lit toutes les fiches publiées et actives avec la clé publique, par lots de 50, et crée l’index. Une erreur de lecture interrompt le build. Le journal indique le nombre de fiches analysées, de fiches sources contenant des liens et de liens ajoutés.

L’index public contient les identifiants, les versions et les positions des liens. Il ne contient ni texte ni images. Les déploiements suivants reprennent le fichier de la version en ligne. Une version différente de la fiche invalide ses positions. Les publications effectuées depuis la V2 enregistrent directement leurs liens dans la fiche. Une restauration d’un ancien déploiement sans index entraînera une nouvelle analyse au prochain déploiement V2.
