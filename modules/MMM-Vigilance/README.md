# MMM-Vigilance

Bandeau de vigilance météo : alertes orange et rouges de Météo-France pour un département, en cours ou à venir (aujourd'hui
et demain). Sans alerte, le module est caché et ne prend aucune place.

| Option               | Rôle                                                           |
| -------------------- | -------------------------------------------------------------- |
| `apiUrl`, `deviceId` | adresse de Config et identifiant du miroir (écrits par Config) |
| `department`         | département : `29`, `2A`… (France métropolitaine)              |

Les alertes viennent de Config (2.6.0), qui interroge Météo-France pour tous les miroirs. Données sous Licence Ouverte 2.0 :
la source et la date de mise à jour doivent rester affichées.
