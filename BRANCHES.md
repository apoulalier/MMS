# Branches et environnements

Organisation commune aux dépôts boutique, Config et MMS.

| Branche | Environnement | Où | Serveur Config utilisé |
|---|---|---|---|
| `develop` | Développement | Poste ou Raspberry de développement | Config locale (`http://localhost:3000` ou l'adresse du poste) |
| `preprod` | Préproduction | Miroir de test à la maison, DNS local | `https://config.preprod.poulalier.com` |
| `main` | Production | Miroirs des clients | `https://config.poulalier.com` |

- Le travail se fait sur `develop`. `develop` → `preprod`, puis `preprod` → `main`, par PR fusionnées par l'administrateur.
- Le code est le même partout : seule l'adresse du serveur Config (et les identifiants de l'appareil) change d'un miroir à l'autre, dans sa configuration locale.
- Un miroir de préproduction ne doit jamais pointer vers la Config de production, et inversement.
