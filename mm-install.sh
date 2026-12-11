#!/usr/bin/env bash
# Installe (ou met à jour) les dépendances de MagicMirror et de nos modules.
# Usage : ./mm-install.sh          (depuis la racine du dépôt)
#         ./mm-install.sh --pull   (fait d'abord un git pull)
set -euo pipefail
cd "$(dirname "$0")"

if [ "${1:-}" = "--pull" ]; then
  # Le dépôt est public : on passe un ancien clone SSH en HTTPS (plus besoin de deploy key).
  origin_url="$(git config --get remote.origin.url)"
  if [[ "$origin_url" == git@github.com:* ]]; then
    https_url="https://github.com/${origin_url#git@github.com:}"
    echo "== origin : $origin_url -> $https_url"
    git remote set-url origin "$https_url"
  fi
  git pull --ff-only
fi

NPM_FLAGS=(--no-audit --no-fund --no-update-notifier --omit=dev)

install_deps() {
  local dir="$1"
  # Rien à installer si le package.json n'a aucune dépendance.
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

echo "Installation terminée. Redémarre MagicMirror (ex. : pm2 restart MagicMirror)."
