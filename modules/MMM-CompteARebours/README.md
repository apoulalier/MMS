# MMM-CompteARebours

Compte à rebours en direct (jours, heures, minutes, secondes) jusqu'à l'événement le plus proche : vacances, anniversaire,
Nouvel An… Un anneau de la couleur de l'événement se vide autour de chaque nombre. Ensuite,
il affiche « C'est l'heure ! » pendant une heure si l'événement a une heure, sinon « C'est aujourd'hui ! » toute la journée,
puis passe à l'événement suivant. Tout est calculé sur le miroir, sans réseau.

Les quatre anneaux sont sur une ligne au centre de l'écran, et sur deux lignes de deux à gauche ou à droite.

| Option     | Rôle                                                                                                                                                       |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `items`    | `{ name, date, time, yearly, icon, color }` : `date` au format `2027-02-06`, `time` au format `16:30` (vide : minuit) ; `yearly: true` repart chaque année |
| `showFrom` | n'affiche un événement que dans ses N derniers jours ; `0` (par défaut) : dès maintenant                                                                   |

Les réglages viennent de Config (section « Compte à rebours »).
