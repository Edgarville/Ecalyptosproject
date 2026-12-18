# Déploiement sur Netlify

Le dépôt contient le projet complet : cartes, communes, élections, voies ferrées,
portraits et mode météo. Les fichiers de code habituels restent directement
modifiables. Les gros fichiers de données sont conservés sans perte dans
`project-data/part-*.bin` ; leur liste, leur taille et leur SHA-256 figurent dans
`project-data/manifest.json`.

Cette organisation évite les fichiers dépassant la limite de taille de GitHub.
Le build restaure les données originales et vérifie leur intégrité avant de
publier le site. Il ne modifie ni les données électorales ni la géographie.
Les anciens ZIP de sauvegarde et le dossier de travail temporaire `.work/`
ne font pas partie du dépôt.

## Réglages Netlify

Importer le dépôt `Edgarville/Ecalyptosproject`, branche `main`.
Le fichier `netlify.toml` renseigne les paramètres automatiquement :

| Réglage | Valeur |
| --- | --- |
| Dossier de base | Racine du dépôt |
| Commande de build | `python3 scripts/build-netlify.py` |
| Dossier publié | `dist` |
| Version de Python | `3.12` |
| Dépendances à installer | Aucune |

L'accueil ouvre Edgarville. Exandria est accessible à `/exandria.html`.
Le site reste entièrement statique ; les sauvegardes des élections et de la
météo sont propres au navigateur et à l'adresse du site. Elles ne sont pas
synchronisées entre les visiteurs.

Le projet conserve de gros jeux de données : le premier déploiement et le
chargement initial peuvent prendre du temps. Utiliser l'import Git Netlify,
plutôt que le dépôt manuel par glisser-déposer.

## Utilisation locale après clonage

Avec Python 3.9 ou plus récent :

```sh
python scripts/build-netlify.py
python -m http.server 8080 --directory dist
```

Ouvrir `http://localhost:8080/`. Pour restaurer seulement les données sources,
sans créer le dossier publié :

```sh
python scripts/build-netlify.py --restore-only
```

Le script refuse d'écraser une donnée locale dont le contenu diffère de
l'archive. Le code et les styles peuvent être modifiés normalement dans GitHub,
sans régénérer les archives ; seules les modifications des données archivées
nécessitent un nouvel export.

## Préparer une mise à jour des données

Depuis le dossier de travail original complet, `python scripts/prepare-github.py`
crée un nouvel export dans `.work/github-export`. Conserver ou renommer un export
existant avant d'en générer un autre. Envoyer ensemble le code, toutes les parts
de `project-data/` et son manifeste ; ne pas envoyer le contenu de `dist/`.
