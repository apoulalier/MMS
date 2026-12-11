# Installation sur le Raspberry Pi

Ce dépôt public regroupe MagicMirror (fork de MagicMirrorOrg/MagicMirror) et nos modules :

| Module                                | Origine                                          | Rôle                          |
| ------------------------------------- | ------------------------------------------------ | ----------------------------- |
| `modules/MMM-GoogleTasksTiny`         | fork de da4throux/MMM-Buller                     | Tâches Google                 |
| `modules/MMM-NextcloudPhotos2`        | fork de bohemtucsok/MMM-NextcloudPhotos          | Photos en fond d'écran        |
| `modules/MMM-GoogleBirthdaysProvider` | fork de PalatinCoder/MMM-GoogleBirthdaysProvider | Anniversaires Google Contacts |
| `modules/MMM-Worldclock`              | fork de ulrichwisser/MMM-Worldclock              | Horloges mondiales            |

Aucun secret n'est dans Git. Ces fichiers restent uniquement sur le Pi :

- `config/config.js`
- `config/GoogleToken/credentials.json` et `config/GoogleToken/token.json` (Google Agenda, Tasks, Contacts)
- `config/device.token` (source « database » de MMM-NextcloudPhotos2, ou variable `PI_TOKEN`)
- `modules/MMM-NextcloudPhotos2/tokens.json` (source « nextcloud ») et son dossier `cache/`

## Première installation (migration de l'ancien dossier)

```bash
cd /home/mm
pm2 stop MagicMirror                       # ou la façon dont tu l'arrêtes
mv MagicMirror MagicMirror.bak             # on garde l'ancien dossier le temps de vérifier
git clone https://github.com/apoulalier/MMS.git MagicMirror
cd MagicMirror

# Récupérer la configuration et les secrets de l'ancienne installation
cp ../MagicMirror.bak/config/config.js config/
cp ../MagicMirror.bak/config/GoogleToken/credentials.json ../MagicMirror.bak/config/GoogleToken/token.json config/GoogleToken/
cp ../MagicMirror.bak/config/device.token config/ 2>/dev/null || true
cp ../MagicMirror.bak/modules/MMM-NextcloudPhotos2/tokens.json modules/MMM-NextcloudPhotos2/ 2>/dev/null || true
cp -r ../MagicMirror.bak/css/custom.css css/ 2>/dev/null || true

./mm-install.sh
pm2 start MagicMirror
```

Le dépôt étant public, le Pi n'a besoin d'aucune clé ni d'aucun accès GitHub pour cloner et
se mettre à jour.

Un Pi déjà installé avec l'ancienne adresse SSH (`git@github.com:…`) passe tout seul en HTTPS au
prochain `./mm-install.sh --pull`. Sa deploy key peut ensuite être supprimée de GitHub
(Settings > Deploy keys).

Quand tout fonctionne, supprime `/home/mm/MagicMirror.bak`.

## Mise à jour

```bash
cd /home/mm/MagicMirror
./mm-install.sh --pull
pm2 restart MagicMirror
```

## Services systemd : serveur et affichage séparés

Pour que le miroir affiche « Mise à jour de la configuration… » au lieu de repasser par le bureau
quand `getconfigmm.sh` applique une nouvelle configuration, le serveur et la fenêtre tournent dans
deux services (fichiers dans `systemd/`) :

- `magicmirror-server.service` : le serveur seul. `getconfigmm.sh` redémarre uniquement celui-ci.
- `magicmirror-display.service` : la fenêtre Electron, qui reste ouverte. Le module
  `MMM-ConfigSplash` affiche l'écran de mise à jour puis recharge la page quand le serveur revient.

Migration (une seule fois par Pi) :

```bash
sudo systemctl disable --now magicmirror.service
sudo cp /home/mm/MagicMirror/systemd/magicmirror-*.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now magicmirror-server.service magicmirror-display.service
```

Si l'utilisateur qui lance `getconfigmm.sh` a une règle sudoers limitée à
`systemctl restart magicmirror.service`, ajoute la même règle pour `magicmirror-server.service`.

## Mettre à jour MagicMirror depuis la version officielle (sur un PC, pas sur le Pi)

```bash
git remote add upstream https://github.com/MagicMirrorOrg/MagicMirror.git   # une seule fois
git fetch upstream --tags
git checkout -b maj-mm
git merge v2.37.0          # la version voulue
# résoudre les conflits éventuels
./mm-check.sh              # lint, tests unitaires, chargement des 4 modules
# puis fusionner via une PR
```

## Vérifications (remplacent GitHub Actions)

Les workflows GitHub Actions hérités de MagicMirror ont été retirés : ils testaient le cœur
officiel, pas nos modules. À la place, lance `./mm-check.sh` sur un PC avant de fusionner une
mise à jour (`./mm-check.sh --rapide` pour ne vérifier que les modules). Il installe au besoin
les dépendances de développement (sans télécharger Electron), vérifie que chaque module se
charge, puis lance eslint et les tests unitaires de MagicMirror.

Les modules étant des dossiers ignorés par le `.gitignore` officiel (sauf exceptions ajoutées
ici), ces fusions ne touchent pas à `modules/MMM-*`.

## Modifier un module

On modifie directement les fichiers dans `modules/MMM-…` et on committe dans ce dépôt.
Les anciens dépôts séparés des modules ne sont plus utilisés (à archiver sur GitHub).
