#!/usr/bin/env bash
# Installe (ou met à jour) les dépendances de MagicMirror et de nos modules.
# Usage : ./mm-install.sh          (depuis la racine du dépôt)
#         ./mm-install.sh --pull   (fait d'abord un git pull)
set -euo pipefail
cd "$(dirname "$0")"

if [ "${1:-}" = "--pull" ]; then
  git pull --ff-only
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
