# MMM-Poubelles

Rappelle les poubelles à sortir : la veille du ramassage à partir de midi (« Ce soir, sortir »), puis le jour même
jusqu'à midi (« Aujourd'hui »). Le reste du temps, rien ne s'affiche. Tout est calculé sur le miroir, sans réseau.

| Option | Rôle |
| --- | --- |
| `bins` | `{ name, date, weeks, icon, color }` : `date` est un ramassage connu (`2026-12-29`), `weeks` la fréquence (1, 2 ou 4 semaines) |
| `showNext` | `true` : affiche aussi le prochain ramassage en dehors des rappels |

Les réglages viennent de Config (section « Poubelles »). Un ramassage décalé par un jour férié n'est pas détecté.
