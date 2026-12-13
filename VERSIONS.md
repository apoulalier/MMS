# Versions de MMS

Une ligne par version publiée sur `main` (tag `vX.Y.Z`). Règles : voir `BRANCHES.md`.

## 1.0.1

- Version plus visible sur l'écran de chargement : sous le texte, en gris clair (elle était en gris foncé tout en bas,
  invisible à travers le miroir).
- Tags de version posés automatiquement à chaque fusion sur preprod et main (action GitHub).
- Prévisions par jour : ni « 0 mm » ni « 0 % » quand il ne pleut pas (comme les prévisions horaires).
- Retour de l'affichage plus rapide après un changement de configuration (PR 35).

## 1.0.0

- Première version numérotée. Base MagicMirror 2.34.0, modules Symira (MMM-ConfigSplash, MMM-Photos, Google…).
- Mises à jour pilotées depuis Config (`mm-update.sh`, retour automatique à la version d'avant en cas d'échec).
- Version affichée en bas de l'écran de chargement.
