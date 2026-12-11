# Installation sur le Raspberry Pi

Ce dépôt privé regroupe MagicMirror (fork de MagicMirrorOrg/MagicMirror) et nos modules :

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
sudo systemctl stop magicmirror.service    # ancien service unique
mv MagicMirror MagicMirror.bak             # on garde l'ancien dossier le temps de vérifier
git clone git@github.com:apoulalier/MMS.git MagicMirror
cd MagicMirror

# Récupérer la configuration et les secrets de l'ancienne installation
cp ../MagicMirror.bak/config/config.js config/
cp ../MagicMirror.bak/config/GoogleToken/credentials.json ../MagicMirror.bak/config/GoogleToken/token.json config/GoogleToken/
cp ../MagicMirror.bak/config/device.token config/ 2>/dev/null || true
cp ../MagicMirror.bak/modules/MMM-NextcloudPhotos2/tokens.json modules/MMM-NextcloudPhotos2/ 2>/dev/null || true
cp -r ../MagicMirror.bak/css/custom.css css/ 2>/dev/null || true

./mm-install.sh
```

Puis installe les deux services (partie « Services systemd » ci-dessous).

Le dépôt étant privé, le Pi doit pouvoir s'authentifier : une clé SSH du Pi ajoutée en
« Deploy key » (lecture seule) du dépôt suffit (`ssh-keygen -t ed25519`, puis
Settings > Deploy keys sur GitHub).

Quand tout fonctionne, supprime `/home/mm/MagicMirror.bak`.

## Mise à jour

```bash
cd /home/mm/MagicMirror
./mm-install.sh --pull
sudo systemctl restart magicmirror-server.service magicmirror-display.service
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
echo "127.0.0.1 mm-server" | sudo tee -a /etc/hosts     # nom local du serveur pour la fenêtre
sudo cp /home/mm/MagicMirror/systemd/magicmirror-*.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now magicmirror-server.service magicmirror-display.service
```

Pourquoi `mm-server` : `clientonly` (la fenêtre) refuse `localhost`, `127.0.0.1` et `::1` et
n'ouvre alors aucune fenêtre (message `Usage: 'node clientonly --address …'`). `mm-server` désigne
la même machine en IPv4. Le serveur résout `localhost` en IPv4 d'abord
(`NODE_OPTIONS=--dns-result-order=ipv4first`) : sur Raspberry Pi OS, `localhost` donne sinon `::1`,
et un `config.js` qui écoute sur `localhost` ne serait pas joignable en `127.0.0.1`. Si cloud-init
gère `/etc/hosts` (`manage_etc_hosts`), ajoute aussi la ligne à `/etc/cloud/templates/hosts.*.tmpl`,
sinon elle disparaît au redémarrage. Les miroirs préparés avec le dépôt `mm` ont déjà tout cela.

Sous Wayland (Raspberry Pi OS Trixie, labwc), remplace dans `magicmirror-display.service`
`DISPLAY=:0` par `WAYLAND_DISPLAY=wayland-0` et `XDG_RUNTIME_DIR=/run/user/1000`.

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
