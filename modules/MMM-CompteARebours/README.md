# MMM-CompteARebours

Nombre de jours avant une date attendue : « Vacances dans 12 jours », « Anniversaire de Léa demain », « Noël aujourd'hui ! ».
Les cinq événements les plus proches s'affichent, le premier en haut. Tout est calculé sur le miroir, sans réseau.

| Option     | Rôle                                                                                                                                              |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `items`    | `{ name, date, yearly, icon, color }` : `date` au format `2027-02-06` ; `yearly: true` repart chaque année, sinon la ligne disparaît le lendemain |
| `showFrom` | n'affiche un événement que dans ses N derniers jours ; `0` (par défaut) : dès maintenant                                                          |

Les réglages viennent de Config (section « Compte à rebours »).
