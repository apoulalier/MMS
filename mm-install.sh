#!/usr/bin/env bash
# Installe (ou met à jour) les dépendances de MagicMirror et de nos modules.
# Usage : ./mm-install.sh          (depuis la racine du dépôt)
#         ./mm-install.sh --pull   (fait d'abord un git pull)
set -euo pipefail
cd "$(dirname "$0")"

# Même verrou que mm-update.sh : jamais deux installations en même temps, et getconfigmm.sh (dépôt Config) ne
# redémarre pas MagicMirror pendant ce temps. Déjà pris quand c'est mm-update.sh qui nous lance.
if [ -z "${MM_UPDATE_LOCK_HELD:-}" ]; then
  LOCK_FILE="${MM_UPDATE_LOCK:-/tmp/mm-update.lock}"
  [ -e "$LOCK_FILE" ] || { touch "$LOCK_FILE" && chmod 666 "$LOCK_FILE"; } 2> /dev/null || true
  exec 9>> "$LOCK_FILE"
  if ! flock -n 9; then
    echo "Une mise à jour ou une installation est déjà en cours (verrou $LOCK_FILE)" >&2
    exit 3
  fi
fi

if [ "${1:-}" = "--pull" ]; then
  if ! git symbolic-ref -q HEAD > /dev/null; then
    # Miroir mis sur une version précise par Config (mm-update.sh) : pas de branche à suivre.
    echo "Ce miroir est sur la version $(cat VERSION 2> /dev/null || echo '?') ($(git describe --tags --always 2> /dev/null)), choisie depuis Config." >&2
    echo "Changez sa version dans Config, ou suivez de nouveau une branche : git checkout main && ./mm-install.sh --pull" >&2
    exit 1
  fi
  git pull --ff-only
fi

# Migration : MMM-NextcloudPhotos2 a été renommé MMM-Photos. Après le git pull, l'ancien dossier
# ne contient plus que des fichiers locaux (tokens.json, cache/, node_modules/) : on garde les deux
# premiers dans le nouveau dossier pour éviter de refaire l'authentification Nextcloud.
migrate_module() {
  local old="modules/$1" new="modules/$2"
  [ -d "$old" ] || return 0
  if [ -n "$(git ls-files "$old")" ]; then
    echo "== $old est encore suivi par Git : migration vers $new ignorée"
    return 0
  fi
  mkdir -p "$new"
  local item
  for item in tokens.json cache; do
    if [ -e "$old/$item" ] && [ ! -e "$new/$item" ]; then
      mv "$old/$item" "$new/$item"
      echo "== $item déplacé de $old vers $new"
    fi
  done
  rm -rf "$old"
  echo "== ancien dossier $old supprimé"
}
migrate_module MMM-NextcloudPhotos2 MMM-Photos

# Police emoji (titres d'agenda, tâches…) : sans elle, les emojis s'affichent en carrés. Sur le Pi seulement
# (apt et sudo sans mot de passe) ; un échec n'empêche pas l'installation. L'affichage la prend au redémarrage.
if command -v fc-list > /dev/null && ! fc-list | grep -qi "Noto Color Emoji" \
  && command -v apt-get > /dev/null && sudo -n true 2> /dev/null; then
  echo "== Police emoji (fonts-noto-color-emoji)"
  sudo -n apt-get install -y -q fonts-noto-color-emoji \
    || { sudo -n apt-get update -q && sudo -n apt-get install -y -q fonts-noto-color-emoji; } \
    || echo "== Police emoji non installée (réessayée à la prochaine installation)"
fi

NPM_FLAGS=(--no-audit --no-fund --no-update-notifier --omit=dev)

install_deps() {
  local dir="$1"
  # Rien à installer si le module n'a pas de package.json, ou s'il n'a aucune dépendance.
  if [ ! -f "$dir/package.json" ]; then
    echo "== $dir : aucune dépendance (pas de package.json)"
    return
  fi
  if ! node -e 'const p=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));process.exit(Object.keys(p.dependencies||{}).length?0:1)' "$dir/package.json"; then
    echo "== $dir : aucune dépendance"
    return
  fi
  echo "== $dir"
  if [ -f "$dir/package-lock.json" ]; then
    (cd "$dir" && npm ci "${NPM_FLAGS[@]}")
  else
    (cd "$dir" && npm install "${NPM_FLAGS[@]}")
  fi
}

install_deps .
for module in modules/MMM-*/; do
  install_deps "${module%/}"
done

echo "Installation terminée. Redémarre MagicMirror :"
echo "  sudo systemctl restart magicmirror-server.service magicmirror-display.service"
