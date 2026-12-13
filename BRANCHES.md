# Branches et environnements

Organisation commune aux dépôts boutique, Config et MMS.

| Branche   | Environnement | Où                                    | Serveur Config utilisé                                        |
| --------- | ------------- | ------------------------------------- | ------------------------------------------------------------- |
| `develop` | Développement | Poste ou Raspberry de développement   | Config locale (`http://localhost:3000` ou l'adresse du poste) |
| `preprod` | Préproduction | Miroir de test à la maison, DNS local | `https://config.preprod.poulalier.com`                        |
| `main`    | Production    | Miroirs des clients                   | `https://config.poulalier.com`                                |

- Le travail se fait sur `develop`. `develop` → `preprod`, puis `preprod` → `main`, par PR fusionnées par l'administrateur.
- Le code est le même partout : seule l'adresse du serveur Config (et les identifiants de l'appareil) change d'un miroir à l'autre, dans sa configuration locale.
- Un miroir de préproduction ne doit jamais pointer vers la Config de production, et inversement.

## Numéros de version

Même règle pour MMS, Config et MM : [versionnage sémantique](https://semver.org/lang/fr/), dans le fichier `VERSION`
(MMS, MM) ou `package.json` (Config).

- `1.2.3` : **1** change si un miroir ou un serveur doit être modifié à la main pour suivre ; **2** pour une nouveauté ;
  **3** pour une correction.
- La version est augmentée dans la PR vers `develop` qui apporte le changement (ou au moment de passer en préproduction).
- Fusion `develop` → `preprod` : tag `vX.Y.Z-rc.N` sur le commit de fusion de `preprod` (`rc.1`, puis `rc.2` après une correction…).
- Fusion `preprod` → `main` : tag `vX.Y.Z` sur le commit de fusion de `main`, et une ligne dans `VERSIONS.md`.
- Les tags sont posés **automatiquement** à chaque fusion sur `preprod` et `main` (`.github/workflows/tag-version.yml`), d'après `VERSION`. Si la version n'a pas été augmentée et que `vX.Y.Z` est déjà publiée, l'action échoue (onglet Actions) au lieu de poser un mauvais tag.
- Les miroirs ne prennent que des versions taguées (MMS) : la version de MagicMirror d'origine (`package.json`,
  2.34.0) est autre chose, c'est la base reprise de MagicMirrorOrg.
