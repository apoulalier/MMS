#!/usr/bin/env bash
# Vérifications à lancer sur un PC avant de fusionner une mise à jour
# (nouvelle version de MagicMirror ou modification d'un module).
# Remplace les workflows GitHub Actions hérités de MagicMirror.
#
# Usage : ./mm-check.sh            lint + tests unitaires + chargement des modules
#         ./mm-check.sh --rapide   chargement des modules seulement
set -uo pipefail
cd "$(dirname "$0")"

echecs=()
etape() {
  local nom="$1"; shift
  echo
  echo "=== $nom"
  if "$@"; then echo "--- OK : $nom"; else echo "--- ÉCHEC : $nom"; echecs+=("$nom"); fi
}

# Dépendances, y compris celles de développement (eslint, vitest…).
# Electron n'est pas téléchargé : les tests ci-dessous n'en ont pas besoin.
if [ ! -d node_modules/vitest ]; then
  echo "=== Installation des dépendances de développement"
  ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm install --no-audit --no-fund --no-update-notifier || exit 1
fi
for module in modules/MMM-*/; do
  if [ -f "$module/package.json" ] && [ ! -d "$module/node_modules" ] \
     && node -e 'const p=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));process.exit(Object.keys(p.dependencies||{}).length?0:1)' "$module/package.json"; then
    (cd "$module" && npm ci --no-audit --no-fund --no-update-notifier --omit=dev) || exit 1
  fi
done

# Chaque module perso : syntaxe de tous ses fichiers JS, puis chargement de son
# node_helper comme le fait MagicMirror (dépendances npm présentes, chemins corrects).
verifier_modules() {
  local ok=0 module f
  for module in modules/MMM-*/; do
    module="${module%/}"
    for f in "$module"/*.js; do
      node --check "$f" || { echo "Syntaxe invalide : $f"; ok=1; }
    done
    if [ -f "$module/node_helper.js" ]; then
      if node -e 'require("./js/alias-resolver"); require(require("path").resolve(process.argv[1]))' "$module/node_helper.js" >/dev/null; then
        echo "$module : node_helper chargé"
      else
        echo "$module : node_helper ne se charge pas"; ok=1
      fi
    else
      echo "$module : pas de node_helper (syntaxe vérifiée)"
    fi
  done
  return $ok
}

etape "Modules perso" verifier_modules
if [ "${1:-}" != "--rapide" ]; then
  etape "Lint JavaScript (eslint)" npx eslint
  etape "Tests unitaires (vitest)" npx vitest run tests/unit
fi

echo
if [ ${#echecs[@]} -eq 0 ]; then
  echo "Tout est OK."
else
  echo "Échecs : ${echecs[*]}"
  exit 1
fi
