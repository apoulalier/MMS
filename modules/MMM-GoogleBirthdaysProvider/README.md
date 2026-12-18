# MMM-GoogleBirthdaysProvider (version Symira)

Ajoute au planning (module `calendar`) les anniversaires des contacts Google du propriétaire du miroir, avec l'âge
(« Élie - 8 ») quand l'année de naissance est connue, et les agendas Google choisis dans Config.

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

## Agendas Google

- Le propriétaire autorise l'accès aux agendas (section « Calendriers ») et les choisit dans le tableau « Agendas
  Google ». Config écrit `agendas: [{ index, id }]` dans la configuration du module et ajoute au planning un
  calendrier `http://localhost:8080/MMM-GoogleBirthdaysProvider/agenda/<index>` par agenda.
- Le module lit chaque agenda toutes les 15 minutes (API Google Calendar, d'hier à 90 jours, occurrences dépliées par
  Google), ne reprend que le titre et les horaires, et sert chaque calendrier au miroir lui-même seulement. Quand un
  agenda change, il demande au planning de le relire aussitôt.

## Configuration (écrite par `config_base.js` de Config)

```js
{
  module: "MMM-GoogleBirthdaysProvider",
  config: { show: true, apiUrl: "https://config.exemple.fr", deviceId: "12", googleLink: "tasks calendar birthdays@1a2b3c4d",
            agendas: [{ index: 1, id: "famille@group.calendar.google.com" }] }
}
```

Le jeton du dispositif vient de `PI_TOKEN` ou de `config/device.token`, jamais de la configuration du module.

Aucune dépendance npm (le `fetch` intégré à Node suffit).
