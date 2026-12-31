# MMM-Carrousel

Affiche à tour de rôle les modules placés à un même endroit, au lieu de les empiler les uns sous les autres. Le module n'a pas
de `position` : il cache et montre les autres, dans leur ordre d'affichage.

- Un module qui n'a rien à montrer (aucun rappel aujourd'hui, par exemple) passe son tour.
- L'alerte météo, l'écran de configuration et le message du service restent toujours visibles.
- Actualités, photos et rugby avancent à chaque passage, et pas pendant qu'ils sont cachés. Un élément n'est jamais coupé : le
  module reste `seconds`, ou plus si une actualité, une photo ou un texte en plusieurs pages demande plus de temps.
- S'il n'y a qu'un module à faire tourner à l'endroit choisi, rien ne change.

| Option      | Rôle                                                                                   |
| ----------- | -------------------------------------------------------------------------------------- |
| `positions` | endroits concernés, ex. `["top_left", "bottom_right"]`                                 |
| `fixed`     | `order` des modules qui restent affichés au même endroit, ex. `[1]` ; aucun par défaut |
| `seconds`   | durée de chaque module, 5 au moins ; `15` par défaut                                   |

Les réglages viennent de Config (« Place sur le cadre »).
