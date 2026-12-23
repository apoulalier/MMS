# MMM-Atmoce

Affiche les valeurs d'une installation Atmoce (passerelle MC100 / MG100) lues sur le réseau local en Modbus TCP :
niveau et puissance de la batterie, réseau (soutirage ou injection), solaire, consommation de la maison (calculée :
solaire + batterie + réseau) et compteurs du jour. Lecture seule : le module ne peut rien modifier sur l'installation.

Le Modbus TCP doit être activé dans l'application Atmoce, et le miroir être sur le même réseau que la passerelle.
L'adresse IP est locale : la réserver dans la box (bail DHCP fixe), sinon elle peut changer.

## Réglages

Écrits par Config, section « Énergie Atmoce », réservée aux administrateurs.

| Option           | Défaut     | Rôle                                                             |
| ---------------- | ---------- | ---------------------------------------------------------------- |
| `host`           | `""`       | Adresse IPv4 locale de la passerelle                             |
| `updateInterval` | `2000`     | Temps entre deux lectures, en millisecondes (1000 au moins)      |
| `showToday`      | `true`     | Affiche les compteurs du jour (relus toutes les minutes)         |
| `tableClass`     | `"small"`  | Taille du texte : `xsmall`, `small`, `medium`, `large`, `xlarge` |
| `port`, `unit`   | `502`, `1` | Port et numéro d'esclave Modbus (pas proposés dans Config)       |

Sans lecture réussie depuis 30 secondes, le module affiche « Passerelle Atmoce injoignable » au lieu de valeurs périmées.
La raison est dans le journal du miroir.
