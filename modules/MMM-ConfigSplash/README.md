# MMM-ConfigSplash

Écran propre pendant le chargement du miroir et pendant un redémarrage du serveur
(par exemple quand `getconfigmm.sh` applique une nouvelle configuration).

- **Au démarrage** : « Chargement… » sur fond noir (défini dans `index.html`), qui s'efface en fondu quand tous les modules sont prêts.
- **Étape 1 sur 3, connexion au réseau** : tant que `wifi-setup.sh` (dépôt mm) cherche le réseau ou attend que le client
  choisisse son Wi-Fi, l'écran l'explique (« Connexion au réseau… », QR code du point d'accès « Miroir-<PI_ID> »,
  échec du mot de passe…), avec « Étape 1 sur 3 » en bas (étapes : réseau, activation, configuration ; le démarrage n'est pas numéroté). L'état est lu par `node_helper.js` dans
  `/run/miroir-wifi/etat.json` ; sans ce fichier, rien ne change.
- **Quand le serveur redémarre** : « Mise à jour de la configuration… », puis la page se recharge toute seule quand le serveur revient.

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
    updatingText: "Mise à jour de la configuration…",
    subText: "Votre miroir revient dans un instant",
    reloadDelay: 3000, // ms entre le retour du serveur et le rechargement
    fadeDuration: 1500 // ms
  }
};
```
