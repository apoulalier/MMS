# MMM-ConfigSplash

Écran propre pendant le chargement du miroir et pendant un redémarrage du serveur
(par exemple quand `getconfigmm.sh` applique une nouvelle configuration).

- **Au démarrage** : « Chargement… » sur fond noir (défini dans `index.html`), qui s'efface en fondu quand tous les modules sont prêts.
- **Étape 1 sur 3, connexion au réseau** : tant que `wifi-setup.sh` (dépôt mm) cherche le réseau ou attend que le client
  choisisse son Wi-Fi, l'écran l'explique (« Connexion au réseau… », QR code et mot de passe du point d'accès « Miroir-<PI_ID> »,
  Wi-Fi qui ne répond plus, échec du mot de passe…), avec « Étape 1 sur 3 » en bas (étapes : réseau, activation, configuration ; le démarrage n'est pas numéroté). L'état est lu par `node_helper.js` dans
  `/run/miroir-wifi/etat.json` ; sans ce fichier, rien ne change.
- **Étape 2 sur 3, activation** : tant que le miroir n'est rattaché à aucun compte, l'écran reste affiché avec le QR code
  de la page d'activation de la boutique (`/activer?id=<identifiant>`) et l'identifiant du miroir. Quand cet écran
  apparaît, la préparation du miroir est finie : il peut être emballé.
- **Étape 3 sur 3, configuration** : le miroir est rattaché mais aucun réglage n'est encore enregistré. Il affiche
  « Ma première config » (`config/premiere-config.js`, un petit « Hello, world! » Symira) avec un bandeau en bas et le
  QR code du site de configuration. Dès que le propriétaire enregistre ses réglages, `getconfigmm.sh` installe sa
  configuration et le bandeau disparaît.
- Les étapes 2 et 3 viennent de `config/miroir-etat.json`, écrit par `getconfigmm.sh` (dépôt Config) à chaque passage
  (`claimed`, `configured`, `serial`, `activationUrl`, `configUrl`). Sans ce fichier, seule l'option
  `premiereConfig: true` (mise dans `premiere-config.js`) affiche le bandeau de l'étape 3.
- **Apparence** : l'option `apparence` (`police`, `taille`, `accent`, `marge`, `espace`), remplie par la section « Apparence » de
  Config, change la police, la taille du texte, la couleur des titres, la marge et l'espace entre les modules (`apparence.js`).
- **Écran éteint la nuit** (`ecran.js`) : l'écran se met en veille et se rallume aux heures choisies dans Config (« Éteindre
  l'écran la nuit »), lues dans `config/miroir-etat.json` (`ecran`). Il faut `wlopm` (`sudo apt install wlopm`) et le droit
  d'écrire l'état de la prise HDMI (MM 1.9.0) ; sinon l'écran reste allumé et le journal du serveur dit pourquoi. Jamais
  éteint avant la configuration, pendant le choix du Wi-Fi, dans les 15 minutes après un démarrage du Pi, ni sans heure sûre.
- **Quand le serveur redémarre** : « Mise à jour de la configuration », puis la page se recharge toute seule quand le serveur revient.

Pour que la fenêtre reste ouverte pendant le redémarrage, le serveur et l'affichage doivent tourner
dans deux services séparés (voir `INSTALL-PI.md`, partie « Services systemd »).

Le style de l'écran est dans `index.html` (balise `<style>` du `<head>`), pour qu'il soit prêt
dès l'ouverture de la page. `logo-symira.svg` est une version claire du logo Symira, pour le fond noir ; `symira-symbole.svg`
(le « S » dans son cadre) sert aux écrans d'étape, comme l'écran de démarrage du Pi.

## Configuration

```js
const entry = {
  module: "MMM-ConfigSplash", // pas de position
  config: {
    loadingText: "Chargement…",
    updatingText: "Mise à jour de la configuration",
    subText: "Votre miroir revient dans un instant",
    reloadDelay: 300, // ms entre le retour du serveur et le rechargement
    reconnectDelayMax: 500, // ms max entre deux tentatives de reconnexion pendant un redémarrage
    fadeDuration: 800, // ms
    premiereConfig: false // true seulement dans config/premiere-config.js
  }
};
```
