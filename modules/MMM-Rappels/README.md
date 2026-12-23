# MMM-Rappels

Rappelle ce qui revient régulièrement (poubelles, cantine, litière…) : la veille à partir de midi (« Rappels de
demain »), puis le jour même (« Rappels d'aujourd'hui »), un rappel par ligne. Le reste du
temps, rien ne s'affiche. Tout est calculé sur le miroir, sans réseau.

| Option     | Rôle                                                                                                                                  |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `items`    | `{ name, date, every, icon, color }` : `date` est une date connue (`2026-12-29`), `every` la fréquence (`1w`, `2w`, `4w`, `1m`, `1y`) |
| `showNext` | `true` : affiche aussi la prochaine date en dehors des rappels                                                                        |
| `holidays` | jours fériés signalés par « jour férié, à vérifier » : `fr`, `fr-alsace-moselle`, `fr-reunion`…, `be`, ou vide                        |

Les réglages viennent de Config (section « Rappels »). La nouvelle date d'un ramassage décalé n'est pas devinée : chaque
commune a sa règle.
