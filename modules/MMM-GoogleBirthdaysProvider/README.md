# MMM-GoogleBirthdaysProvider (version Symira)

Ajoute au planning (module `calendar`) les anniversaires des contacts Google du propriétaire du miroir.

Réécrit à partir de [PalatinCoder/MMM-GoogleBirthdaysProvider](https://github.com/PalatinCoder/MMM-GoogleBirthdaysProvider)
(licence MIT, voir `LICENSE.md`).

## Fonctionnement

- Le propriétaire connecte son compte Google dans l'Espace de configuration, autorise l'accès aux anniversaires
  (section « Calendriers ») et active « Afficher les anniversaires de vos contacts Google ».
- Le miroir demande à Config un accès Google valable environ une heure
  (`GET /api/google-link/{id}/access-token`, avec l'identifiant et le jeton du dispositif). Aucun secret Google sur le
  miroir : ni `credentials.json`, ni `token.json`.
- Il lit l'API Google People (lecture seule, noms et dates d'anniversaire uniquement) une fois par jour, et garde
  les contacts en mémoire seulement. Quand le calendrier change, il demande au planning de le relire aussitôt.
- Il sert le calendrier iCal à `http://localhost:8080/MMM-GoogleBirthdaysProvider`, **au miroir lui-même seulement**
  (refusé depuis le réseau local). Le calendrier est vide tant que l'option est coupée ou l'accès pas autorisé.

## Configuration (écrite par `config_base.js` de Config)

```js
{
  module: "MMM-GoogleBirthdaysProvider",
  config: { show: true, apiUrl: "https://config.exemple.fr", deviceId: "12" }
}
```

Le jeton du dispositif vient de `PI_TOKEN` ou de `config/device.token`, jamais de la configuration du module.

Aucune dépendance npm (le `fetch` intégré à Node suffit).
