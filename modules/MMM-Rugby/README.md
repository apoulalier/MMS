# MMM-Rugby

Top 14, Pro D2, Champions Cup, Challenge Cup et XV de France (au choix dans Config), en carrousel : résultats de la dernière journée, affiches de la prochaine, classement.

| Option               | Rôle                                                           |
| -------------------- | -------------------------------------------------------------- |
| `apiUrl`, `deviceId` | adresse de Config et identifiant du miroir (écrits par Config) |
| `club`               | identifiant du club mis en avant, `none` sinon                 |
| `showStandings`      | afficher le classement                                         |
| `tableClass`         | taille du module                                               |
| `rotateInterval`     | durée de chaque vue, en millisecondes (15 secondes)            |

Les données viennent de Config (2.7.0), qui interroge Highlightly pour tous les miroirs. Module réservé aux administrateurs : les
logos sont les marques des clubs, ne pas l'ouvrir aux clients sans leur autorisation et celle de la Ligue nationale de rugby.
