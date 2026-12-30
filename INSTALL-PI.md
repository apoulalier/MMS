# Installation sur le Raspberry Pi

Ce dépôt privé regroupe MagicMirror (fork de MagicMirrorOrg/MagicMirror) et nos modules :

| Module                                | Origine                                          | Rôle                          |
| ------------------------------------- | ------------------------------------------------ | ----------------------------- |
| `modules/MMM-GoogleTasksTiny`         | fork de da4throux/MMM-Buller                     | Tâches Google                 |
| `modules/MMM-Photos`                  | fork de bohemtucsok/MMM-NextcloudPhotos          | Photos en fond d'écran        |
| `modules/MMM-GoogleBirthdaysProvider` | fork de PalatinCoder/MMM-GoogleBirthdaysProvider | Anniversaires Google Contacts |
| `modules/MMM-Worldclock`              | fork de ulrichwisser/MMM-Worldclock              | Horloges mondiales            |
| `modules/MMM-Atmoce`                  | écrit pour Symira                                | Énergie (passerelle Atmoce)   |
| `modules/MMM-Vigilance`               | écrit pour Symira                                | Vigilance météo (par Config)  |
| `modules/MMM-Rugby`                   | écrit pour Symira                                | Top 14 et Pro D2 (par Config) |

Aucun secret n'est dans Git. Ces fichiers restent uniquement sur le Pi :

- `config/config.js`
- `config/device.token` (source « database » de MMM-Photos, ou variable `PI_TOKEN`)
- `modules/MMM-Photos/tokens.json` (source « nextcloud ») et son dossier `cache/`

## Première installation (migration de l'ancien dossier)

```bash
cd /home/mm
sudo systemctl stop magicmirror.service    # ancien service unique
mv MagicMirror MagicMirror.bak             # on garde l'ancien dossier le temps de vérifier
git clone git@github.com:apoulalier/MMS.git MagicMirror
cd MagicMirror

# Récupérer la configuration et les secrets de l'ancienne installation
cp ../MagicMirror.bak/config/config.js config/
# (credentials.json / token.json Google : inutiles depuis MMS 1.3.0, ne pas les recopier)
cp ../MagicMirror.bak/config/device.token config/ 2>/dev/null || true
cp ../MagicMirror.bak/modules/MMM-NextcloudPhotos2/tokens.json modules/MMM-Photos/ 2>/dev/null || true
cp -r ../MagicMirror.bak/css/custom.css css/ 2>/dev/null || true

./mm-install.sh
```

Puis installe les deux services (partie « Services systemd » ci-dessous).

Le dépôt étant privé, le Pi doit pouvoir s'authentifier : une clé SSH du Pi ajoutée en
« Deploy key » (lecture seule) du dépôt suffit (`ssh-keygen -t ed25519`, puis
Settings > Deploy keys sur GitHub).

Quand tout fonctionne, supprime `/home/mm/MagicMirror.bak`.

## Mise à jour

### Depuis Config (normal)

Chaque miroir envoie sa version à Config à chaque passage de `getconfigmm.sh` (chaque minute). Dans Config,
Administration → Miroirs :

- **Version de référence** : version (tag `v1.2.0`) que doivent avoir tous les miroirs qui la suivent ;
- pour un miroir : suivre la référence, **version fixée** (par exemple pour tester une version sur le miroir de la
  maison avant tout le monde, ou revenir en arrière), ou **gelé** (jamais mis à jour) ;
- **Mettre à jour maintenant** : sinon, le miroir attend la nuit (entre 3 h et 5 h, heure du Pi) pour se mettre à jour.

Le miroir lance alors `mm-update.sh <tag>` : il récupère la version, lance `mm-install.sh`, redémarre MagicMirror et
vérifie qu'il répond. Sinon, il remet tout seul la version d'avant (« retour automatique » dans Config). Après un
échec, il ne réessaie pas la même version tant qu'on n'a pas cliqué sur « Mettre à jour maintenant » dans Config.

Sur un miroir de développement, `MM_AUTO_UPDATE=0` dans `/etc/magicmirror/device.env` désactive ces mises à jour
(il suit alors sa branche, voir ci-dessous). `MM_UPDATE_WINDOW="3-5"` change la plage de nuit.

### À la main

```bash
cd /home/mm/MagicMirror
./mm-update.sh v1.2.0        # une version publiée, avec retour automatique en cas d'échec
# ou bien, pour suivre une branche (miroir de développement) :
git checkout develop && ./mm-install.sh --pull
sudo systemctl restart magicmirror-server.service magicmirror-display.service
```

Un miroir mis sur une version par Config n'est plus sur une branche : `./mm-install.sh --pull` le signale et ne fait rien.

## Services systemd : serveur et affichage séparés

Pour que le miroir affiche « Mise à jour de la configuration » au lieu de repasser par le bureau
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

## Vérifications

Les workflows GitHub Actions hérités de MagicMirror ont été retirés : ils testaient le cœur
officiel, pas nos modules. À la place, `./mm-check.sh` se lance sur chaque PR
(`.github/workflows/test.yml`), et à la main sur un PC avant de fusionner une mise à jour (`./mm-check.sh --rapide` pour ne vérifier que les modules). Il installe au besoin
les dépendances de développement (sans télécharger Electron), vérifie que chaque module se
charge, puis lance eslint et les tests unitaires de MagicMirror.

Les modules étant des dossiers ignorés par le `.gitignore` officiel (sauf exceptions ajoutées
ici), ces fusions ne touchent pas à `modules/MMM-*`.

## Modifier un module

On modifie directement les fichiers dans `modules/MMM-…` et on committe dans ce dépôt.
Les anciens dépôts séparés des modules ne sont plus utilisés (à archiver sur GitHub).

## Parties système : Node.js, services, droits, correctifs

Le dossier `systeme/` contient ce qui demande les droits administrateur. Sur le cadre, `miroir-systeme.timer` lance
`/usr/local/lib/miroir/miroir-systeme.sh` toutes les 10 minutes. Si la version de MMS installée apporte un `systeme/VERSION`
plus grand, il télécharge cette version sur GitHub, l'installe, vérifie le serveur, l'affichage, la page Wi-Fi et les droits,
puis revient à l'état d'avant en cas d'échec. Il passe la nuit (3 h à 5 h), ou dans l'heure qui suit une mise à jour de MMS.

**Changer quelque chose sur tous les cadres** : modifier `systeme/` (ou `systemd/`) et **augmenter `systeme/VERSION`**, sinon rien
n'est installé (les tests le vérifient). Pour Node.js, changer aussi le numéro dans `systeme/NODE`. MMS doit fonctionner avec
l'ancienne et la nouvelle version de Node.js, à cause du retour en arrière. Un nouveau fichier installé doit être ajouté à la
liste `fichiers` de `installer.sh`.

**Cadre déjà installé** : une seule fois, avec le compte administrateur (remplacer la version) :

```bash
V=v1.22.0
curl -fsSLo /tmp/miroir-systeme.sh https://raw.githubusercontent.com/apoulalier/MMS/$V/systeme/miroir-systeme.sh
sudo bash /tmp/miroir-systeme.sh --version $V
```

**Essayer un autre Node.js** sur le cadre de test, puis revenir :

```bash
sudo /usr/local/lib/miroir/miroir-systeme.sh --version $V --node 26
sudo /usr/local/lib/miroir/miroir-systeme.sh --version $V
```

Résultat : `cat /var/lib/miroir-systeme/etat.json`, `journalctl -u miroir-systeme`, et la fiche du cadre dans Config.
