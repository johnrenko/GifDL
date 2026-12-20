# Résolution Cloudflare de GifDL

Prototype déployé sur https://gifdl-resolver-prototype.couplegoals.workers.dev le 20 décembre 2026.
Le service accepte GET /health et POST /resolve avec un Bearer dédié. Aucun proxy, cookie de session, stockage de média ou traitement différé sur le Worker. Les anciens jobs et tunnels restent gérés par Cobalt.

## Activer dans l’application

Si la clé est absente, ouvrir Fetch Service, sélectionner Cloudflare, saisir la clé du Worker et enregistrer. En Debug, le lancement importe également la clé depuis tmp/gifdl-worker.json dans le conteneur privé de l’application, active Cloudflare et supprime le fichier de transfert. L’app et l’extension partagent le choix et la clé via leur App Group. La clé du Worker est distincte de celle de Cobalt. Sur le Mac de déploiement, la copie locale est dans ~/.config/gifdl/worker.json (champ API_KEY, permissions 0600). Ne jamais la committer ou la publier. Le stockage partagé de l’app utilise UserDefaults, sans trousseau.

Cloudflare est sélectionné par défaut. Un choix explicite de Cobalt reste mémorisé. Il faut un serveur Cobalt opérationnel pour revenir à ce choix. Le serveur historique est hors service. Aucun basculement automatique vers ce serveur. Les liens directs sont traités localement. Un téléchargement différé rejeté peut déclencher une nouvelle résolution unique.

## Vérification depuis worker/

- Installer avec npm ci, exécuter npm test et npm run check (compilation sans déploiement).
- Lancer node --experimental-strip-types probe.mjs pour tester depuis Node. Pour le Worker déployé, définir PROBE_BASE et PROBE_KEY dans un environnement protégé. Ne jamais utiliser un hôte tiers avec la clé.
- Pour mettre à jour le Worker existant, utiliser npx wrangler deploy depuis ce dossier. Le secret API_KEY doit être provisionné séparément à la première installation.
- La sonde publique ne vérifie que le début des fichiers. Les durées et pistes ci-dessous ont été contrôlées séparément sur les fichiers complets.

## Essais du 20 décembre 2026

| Cas de probe.mjs | Résultat distant |
| --- | --- |
| x-video et twitter-video | Même MP4, 18 026 188 octets. H.264 et AAC, 324,49 s |
| x-multiple | Première photo, JPEG |
| x-gif2 | Animation en MP4 H.264 de 0,8 s |
| x-animation et x-gif | Échecs, les deux identifiants renvoyaient 404 chez FxTwitter |
| ig-reel4 | H.264 et AAC, 720 × 1280, 15,06 s |
| ig-video et ig-carousel | MP4 accessibles. Lors du contrôle local, aucune piste audio détectée |
| ig-reel, ig-reel2 et ig-reel3 | Aucun média exploitable |

Le simulateur iOS a exécuté FetchService et RemoteDownloader contre le Worker pour x-video et ig-reel4. AVFoundation a confirmé la lisibilité et la présence d’une piste audio pour chacun. Le partage depuis une autre application sur un iPhone physique, le réseau mobile, les photos Instagram, les liens /share/, les expirations réelles et la consommation CPU restent à vérifier. Le forfait du compte n’a pas pu être lu.

En cas de 403 du service de syndication X, le Worker envoie uniquement l’identifiant public à https://api.fxtwitter.com/status/ID. Ce service tiers conditionne actuellement les résultats X. Instagram utilise le lecteur public intégré et refuse de remplacer une vidéo absente par sa miniature. Les stories et contenus privés ne sont pas pris en charge.
