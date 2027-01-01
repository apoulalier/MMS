# Versions de MMS

Une ligne par version publiée sur `main` (tag `vX.Y.Z`). Règles : voir `BRANCHES.md`.

## 2.0.0

- **Agenda** : l'heure exacte reste affichée jusqu'au début du rendez-vous (« Aujourd'hui à 18:41 »), au lieu de « Dans une heure ».
- Agenda : un agenda en panne ne cache plus les autres, et ses rendez-vous déjà reçus restent. Après une coupure Internet, il est
  relu au bout de 1, 2, 5, 10, 20 puis 30 minutes au lieu d'une heure.
- **Actualités** : une source en panne ne cache plus les autres, et ses articles déjà reçus restent.
- **Météo** : « Commencer les prévisions à demain » ne vide plus le tableau quand il est redessiné.
- Météo d'un autre lieu : elle suit l'heure de ce lieu. Vent en miles par heure juste. Un indice UV de 0 n'est plus affiché.
- **Démarrage** : les demandes (actualités, agenda, météo, photos) n'échouent plus quand le cadre est occupé plus d'un quart de
  seconde. Node.js abandonnait alors des connexions qui fonctionnaient.
- Météo : la ville du titre a 15 secondes pour arriver, au lieu de 5, car le cadre est très occupé au démarrage.
- Météo : températures arrondies, avec un point ou avec une virgule, au choix dans Config, de la même façon dans toutes les
  météos. Les °F sont calculés avant l'arrondi, et « -0.0° » devient « 0.0° ».
- **Heure** : la ville choisie dans Config règle tout le cadre (agenda, rappels, extinction, mises à jour), système en version 4 (2 et 3 ont servi aux essais du cadre 1).
- **Rappels** : l'après-midi, ceux du jour restent affichés au-dessus de ceux du lendemain.
- **Photos** au hasard : une photo ne revient qu'une fois toutes les autres passées.
- **Tâches** : les plus urgentes de la liste (100 premières tâches lues), au lieu des plus urgentes parmi les 10 premières.
- **Lune** : la nouvelle lune et les autres phases ont le bon dessin ; lever et coucher restent justes quand elle passe minuit.
- Heures du monde : les drapeaux viennent du cadre, ils s'affichent sans Internet.
- « Pas de connexion Internet » s'affiche quand c'est la cause ; textes d'erreur corrigés.

## 1.28.3

- Sécurité : `ws` passe en 8.23.4 (failles de blocage du serveur du cadre), `pm2` est retiré avec ses dépendances (faille de `js-yaml`).
  Les cadres ne s'en servaient pas, systemd les lance.

## 1.28.2

- **Météo, prévisions** : la probabilité de pluie est la plus forte de la journée, au lieu de la part d'heures pluvieuses.
- Météo : 8 jours s'affichent aussi quand les prévisions commencent à demain (il en manquait un).

## 1.28.1

- Écran de mise à jour (configuration ou logiciel) : le rond de chargement du démarrage remplace les trois points.

## 1.28.0

- **Photos** : elles s'adaptent à tous les endroits. En haut, en bas ou plus haut et plus bas au centre, la photo remplit la place
  libre, comme « Au milieu ». Dans un coin ou un bandeau, elle garde sa taille et rétrécit si elle touche un autre module.

## 1.27.0

- **Photos « Au milieu »** : la photo prend la place libre entre les autres modules, au lieu de passer sous les actualités. Elle
  change de taille avec la photo suivante, ou rétrécit en douceur si un module a besoin de place. Le fondu et le flou restent.
- **Actualités** : le texte prend sa vraie hauteur ; le nombre de lignes choisi devient un maximum, au-delà il passe en pages.
- Actualités : source et heure plus lisibles, sur la dernière ligne du texte quand il y a la place.

## 1.26.0

- Actualités : la source, l'heure et le numéro de page passent sous le texte, à droite. Le titre vient en premier.
- Actualités placées en bas : un texte court descend au bord de l'écran, au lieu de laisser vides les lignes prévues pour un
  texte plus long. Le titre ne remonte plus sur la photo.

## 1.25.0

- **MMM-Carrousel** : les actualités, les photos et le rugby ne défilent plus pendant qu'ils sont cachés. Chaque passage montre
  l'élément suivant, jamais coupé : le module reste le temps du carrousel, ou le sien s'il est plus long.

## 1.24.0

- **MMM-Carrousel** : des modules peuvent rester affichés pendant que les autres tournent au même endroit (Config
  2.23.0). Sans choix, tous tournent, comme avant.

## 1.23.2

- Météo : si la commune n'est pas trouvée au démarrage (réseau lent ou pas encore là), le cadre la redemande après 10 secondes,
  puis de moins en moins souvent, au lieu d'attendre 10 minutes. Le titre se complète dès la réponse, sans redémarrer.

## 1.23.1

- Météo : le nom de la ville dans le titre ne vient plus de BigDataCloud (son accès gratuit interdit les positions
  enregistrées). En France, c'est la commune exacte, d'après ses limites officielles (geo.api.gouv.fr) ; ailleurs, la ville la
  plus proche dans la liste locale des photos. La région n'est plus affichée : « Paris » au lieu de « Paris, FR-IDF ».

## 1.23.0

- **MMM-Carrousel** : les modules placés à un même endroit s'affichent à tour de rôle, au lieu d'être empilés (Config 2.21.0,
  « Place sur le cadre »). Un module qui n'a rien à montrer passe son tour ; l'alerte météo reste toujours visible.

## 1.22.0

- **Node.js et les parties système se mettent à jour à distance** (dossier `systeme/`) : services, Wi-Fi, droits de `mm`,
  correctifs automatiques, paquets. Le service `miroir-systeme`, en root, suit la version de MMS installée : la nuit, ou juste après une
  mise à jour demandée dans Config. Il vérifie le cadre et remet l'état d'avant en cas d'échec, même sans Internet.
- Node.js reste en 24. Appareils déjà installés : une commande à lancer une fois, voir `INSTALL-PI.md`.
- Le Wi-Fi protégé de MM 1.12.0 en fait partie : les cadres déjà installés le reçoivent avec ce service.

## 1.21.0

- **MMM-Rugby** : Champions Cup, Challenge Cup et XV de France (Config 2.16.0) ; classement des coupes par poules, date des
  derniers matchs du XV de France.

## 1.20.0

- **Écran éteint la nuit** : l'écran se met en veille et se rallume aux heures choisies dans Config 2.15.0, même sans Internet
  et sans redémarrer. Débrancher puis rebrancher le cadre le rallume tout de suite. Demande `wlopm` (MM 1.9.0) ; sur un
  cadre déjà installé : `sudo apt install wlopm`. Sans lui, l'écran reste allumé.

## 1.19.0

- « Cadre » au lieu de « miroir » dans les textes affichés à l'écran : Wi-Fi, activation, configuration, mise à jour,
  première configuration. Avec MM avant 1.11.0, le Wi-Fi proposé s'appelle encore « Miroir-… » : l'écran donne le bon nom.

## 1.16.4

- Compte à rebours : un événement avec une heure affiche « C'est l'heure ! » pendant une heure, puis laisse la place au
  suivant ; sans heure, « C'est aujourd'hui ! » reste toute la journée. À gauche et à droite, ce message tient sur une ligne.

## 1.16.3

- Rappels et vigilance météo : le premier du mois s'écrit « 1er janvier » au lieu de « 1 janvier ».
- Photos : les grandes villes étrangères sont écrites en français (Londres, Séville) et le drapeau du pays remplace l'icône
  de carte. Les photos déjà sur le miroir changent aussi. Tout reste cherché sur le miroir, sans Internet.

## 1.16.2

- Connexion au Wi-Fi : l'écran donne le mot de passe du Wi-Fi « Miroir-… », protégé depuis MM 1.8.0, et dit quel Wi-Fi ne répond
  plus après une longue coupure. Un miroir plus ancien garde son texte habituel.

## 1.16.1

- Compliments : les fêtes à souhaiter (trois prénoms) ne sont plus livrées avec le miroir (aussi en 1.8.2).

## 1.16.0

- Écran « Démarrage en cours… » : rond de chargement sous le texte, le même que sur l'écran de démarrage du Pi et le fond du
  bureau (MM 1.7.0). La version s'affiche dessous, sans décaler le symbole.

## 1.15.1

- Écran d'activation : la personne qui a reçu le miroir en cadeau est invitée à saisir sa propre adresse e-mail (boutique).

## 1.15.0

- **MMM-Rugby** (nouveau, réservé aux administrateurs) : Top 14 et Pro D2 en carrousel, avec les résultats de la dernière
  journée, les affiches de la prochaine et le classement (Config 2.7.0).

## 1.14.0

- **MMM-Vigilance** (nouveau) : bandeau de vigilance météo de Météo-France, alertes orange et rouges du département où
  se trouve le miroir (Config 2.6.0), pour aujourd'hui et demain. Caché le reste du temps.

## 1.13.1

- Compte à rebours (1.13.0), corrections de la 1.12.4 et rappels de la 1.12.3 réunis dans une même version.

## 1.13.0

- **MMM-CompteARebours** (nouveau) : compte à rebours en direct (jours, heures, minutes, secondes) jusqu'à l'événement le
  plus proche, choisi dans Config (2.5.0), avec un anneau qui se vide autour de chaque nombre. Calculé sur le miroir, sans Internet.

## 1.12.4

- **Mises à jour** : un miroir débranché pendant l'installation la reprend à son retour (avec Config 2.4.0), au lieu de rester
  arrêté. Après 3 interruptions, il remet la version d'avant.
- Photos : après une erreur de connexion, le diaporama repart dès que les photos reviennent.
- Horloges du monde : le nom saisi est toujours affiché comme du texte.

## 1.12.3

- **Rappels** : un rappel par ligne, sous un titre avec sa barre comme les autres modules (« Rappels de demain »,
  « Rappels du lundi 28 décembre »).

## 1.12.2

- Actualités : les rubriques d'un texte long se suivent sans retour à la ligne, leur nom en gras.

## 1.12.0

- **Actualités** : hauteur fixe, choisie dans Config (2.3.0). Un texte long (horoscope) défile par pages, rubrique par
  rubrique ou à la fin d'une phrase, chacune le temps de la lire ; les autres modules ne bougent plus.
- Actualités : les blocs faits seulement de liens (publicité, « lire la suite ») sont retirés. Les tags à supprimer en fin de
  texte sont tous reconnus, même séparés par des espaces ou des « | ».

## 1.11.0

- **Apparence** : taille du texte « Petite » (Config 2.2.0), pour afficher plus de modules.

## 1.10.0

- **Apparence** : police du miroir au choix dans Config (2.1.0) : Roboto Condensed (par défaut), Nunito, Jost, Lora,
  Atkinson Hyperlegible ou Inter. Elles sont installées avec le miroir (`mm-install.sh`) et marchent sans Internet.

## 1.9.1

- **Apparence** : espace entre les modules réglable dans Config (2.0.1) ; le contraste du texte n'est plus un réglage.
- **Taille du module** (agenda, prévisions, météo horaire, tâches, Atmoce) : cinq tailles régulières, 12, 15, 20, 25 et
  30 px (avant : 15, 15, 30, 65 et 75). « Petit », le choix par défaut, ne change pas.

## 1.9.0

- **Mot de la famille** : le module compliments affiche les messages datés réglés dans Config, à la place des compliments
  ces jours-là (Config 1.34.0).
- **MMM-Rappels** (nouveau) : rappelle ce qui revient régulièrement (poubelles, cantine…) la veille à partir de midi et le
  jour même, et signale un jour férié (France, Belgique).
- **Apparence** réglée dans Config : taille et contraste du texte, couleur des titres, marge autour de l'écran.
- **Sécurité** : le titre et le lieu d'un événement s'affichent comme du texte (un titre contenant du HTML exécutait du
  code dans la page du miroir), de même que l'album et le lieu des photos.
- **Sécurité** : `config/device.token` et les fichiers `tokens.json` ne sont plus servis par le serveur du miroir.
- Photos : la ville est cherchée dans une liste locale (`modules/MMM-Photos/villes.tsv.gz`, GeoNames, CC BY 4.0). Les
  coordonnées GPS ne sont plus envoyées à OpenStreetMap. Les photos déjà en cache gardent leur lieu.
- `domutils` 4.1 : corrige trois alertes npm (un flux d'actualités piégé pouvait bloquer le miroir).
- `mm-check.sh` se lance tout seul sur GitHub pour chaque PR.

## 1.8.2

- Compliments : les fêtes à souhaiter (trois prénoms) ne sont plus livrées avec le miroir.

## 1.1.2

- Mise à jour sans Internet : plus d'attente sans fin. Le miroir vérifie qu'Internet répond avant de commencer
  (statut « attente », rien ne change, nouvel essai plus tard), et chaque téléchargement a un délai maximum avant le
  retour à la version d'avant.
- `mm-install.sh` ne réinstalle que les dépendances qui ont changé (plus rapide, et un retour en arrière hors ligne ne
  casse plus rien).
- L'écran « Mise à jour du miroir » s'efface si une mise à jour reste bloquée plus de 45 minutes.

## 1.1.1

- « Ma première config » : le 👋 revient dans `console.log("Bonjour 👋");` (la police emoji est maintenant installée).

## 1.1.0

- Préproduction (serveur Config hors production) : version en blanc, en bas à droite, en permanence.
- « Pas de connexion Internet » en bas à gauche quand le miroir n'a plus Internet (vérifié toutes les 30 s).
- Police emoji installée par `mm-install.sh` (`fonts-noto-color-emoji`) : plus de carrés à la place des emojis.

## 1.0.1

- Version plus visible sur l'écran de chargement : sous le texte, en gris clair (elle était en gris foncé tout en bas,
  invisible à travers le miroir).
- Tags de version posés automatiquement à chaque fusion sur preprod et main (action GitHub).
- Prévisions par jour : ni « 0 mm » ni « 0 % » quand il ne pleut pas (comme les prévisions horaires).
- Retour de l'affichage plus rapide après un changement de configuration (PR 35).

## 1.0.0

- Première version numérotée. Base MagicMirror 2.34.0, modules Symira (MMM-ConfigSplash, MMM-Photos, Google…).
- Mises à jour pilotées depuis Config (`mm-update.sh`, retour automatique à la version d'avant en cas d'échec).
- Version affichée en bas de l'écran de chargement.
