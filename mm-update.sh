#!/usr/bin/env bash
# Met le miroir sur une version publiée de MMS (tag vX.Y.Z ou vX.Y.Z-rc.N), avec retour automatique à la version
# d'avant si MagicMirror ne redémarre pas correctement.
#
# Lancé par config/getconfigmm.sh (dépôt Config) quand le serveur Config demande une autre version pour ce miroir.
# getconfigmm.sh exécute la copie de ce script prise DANS la version demandée (git show <tag>:mm-update.sh) : un
# miroir peut donc passer à une version dont le script de mise à jour a changé.
# À la main (sur le Pi, utilisateur mm) : ./mm-update.sh v1.2.0
#
# Usage : mm-update.sh <tag> [numéro de demande]
# Variables : MM_DIR (dossier MagicMirror, par défaut celui du script), MM_PORT (8080 par défaut, sinon lu dans
# config/config.js), MM_HEALTH_TIMEOUT (secondes d'attente du redémarrage, 180 par défaut).
#
# Compte rendu : config/mm-update-etat.json (lu par getconfigmm.sh, qui le transmet à Config, et par l'écran du
# miroir, module MMM-ConfigSplash). Statuts : en_cours, ok, echec (rien n'a changé), rollback (version d'avant
# remise), echec_rollback (la version d'avant n'a pas redémarré non plus : à regarder sur place), attente (pas
# d'Internet : rien n'a changé, getconfigmm.sh réessaiera plus tard).
#
# Mise à jour interrompue (miroir débranché pendant l'installation) : le compte rendu est resté « en_cours » alors que le
# verrou est libre. Relancé par getconfigmm.sh, le script reprend l'installation, même si le dépôt est déjà sur la version
# demandée, et garde la version d'avant pour le retour. Au bout de 3 interruptions, il remet la version d'avant.
set -uo pipefail

TAG="${1:-}"
REQUEST_ID="${2:-0}"
MM_DIR="${MM_DIR:-$(cd "$(dirname "$0")" && pwd)}"
ETAT_FILE="$MM_DIR/config/mm-update-etat.json"
LOCK_FILE="${MM_UPDATE_LOCK:-/tmp/mm-update.lock}"
HEALTH_TIMEOUT="${MM_HEALTH_TIMEOUT:-180}"
FETCH_TIMEOUT="${MM_FETCH_TIMEOUT:-120}"     # secondes pour récupérer la version (git)
INSTALL_TIMEOUT="${MM_INSTALL_TIMEOUT:-1200}" # secondes pour mm-install.sh (npm), puis retour à la version d'avant
NPM_REGISTRY="${MM_NPM_REGISTRY:-https://registry.npmjs.org/}"

if ! [[ "$TAG" =~ ^v[0-9]+\.[0-9]+\.[0-9]+(-rc\.[0-9]+)?$ ]]; then
  echo "Version invalide : « $TAG » (attendu : v1.2.0 ou v1.2.0-rc.1)" >&2
  exit 2
fi
[[ "$REQUEST_ID" =~ ^[0-9]+$ ]] || REQUEST_ID=0
cd "$MM_DIR" || exit 2

# Une seule mise à jour à la fois, et jamais pendant un ./mm-install.sh lancé à la main (même verrou).
# getconfigmm.sh ne touche pas à la configuration tant que ce verrou est pris.
[ -e "$LOCK_FILE" ] || { touch "$LOCK_FILE" && chmod 666 "$LOCK_FILE"; } 2> /dev/null
exec 9>> "$LOCK_FILE" || exit 3
if ! flock -n 9; then
  echo "Une mise à jour ou une installation est déjà en cours" >&2
  exit 3
fi
export MM_UPDATE_LOCK_HELD=1

version_label() {
  local v
  v=$(cat VERSION 2> /dev/null || echo "?")
  echo "$v ($(git rev-parse --short HEAD 2> /dev/null || echo "?"))"
}

FROM="$(version_label)"

champ() { jq -r "$1 // empty" "$ETAT_FILE" 2> /dev/null; }
REPRISE=false   # une mise à jour précédente a été interrompue
RETOUR=false    # le retour à la version d'avant était commencé
ESSAIS=1
PREV="$(git rev-parse HEAD)"
if [ "$(champ .status)" = en_cours ]; then
  REPRISE=true
  # from : « 1.12.0 (655d9de) »
  if [[ "$(champ .from)" =~ \(([0-9a-f]{4,40})\)$ ]] && avant="$(git rev-parse -q --verify "${BASH_REMATCH[1]}^{commit}")"; then
    PREV="$avant"
    FROM="$(champ .from)"
  fi
  if [ "$(champ .target)" = "$TAG" ] && [ "$(champ .requestId)" = "$REQUEST_ID" ]; then
    ESSAIS="$(champ .tries)"
    [[ "$ESSAIS" =~ ^[0-9]{1,3}$ ]] || ESSAIS=1
    ESSAIS=$((ESSAIS + 1))
    if [ "$(champ .rollback)" = true ] || [ "$ESSAIS" -gt 3 ]; then RETOUR=true; fi
  fi
  # Coupure pendant git : verrou oublié et fichiers à moitié écrits. Rien d'autre à perdre : le dépôt était propre au
  # départ, c'est contrôlé avant d'écrire « en_cours ».
  rm -f .git/index.lock
  git reset -q --hard HEAD
fi

ecrire_etat() {
  local statut="$1" message="$2"
  local tmp="$ETAT_FILE.tmp"
  jq -n --arg statut "$statut" --arg message "$message" --arg target "$TAG" --arg from "$FROM" \
    --arg version "$(cat VERSION 2> /dev/null || echo "")" --arg commit "$(git rev-parse --short HEAD 2> /dev/null || echo "")" \
    --arg at "$(date -Iseconds)" --argjson requestId "$REQUEST_ID" \
    --argjson tries "$ESSAIS" --argjson rollback "$RETOUR" \
    '{status: $statut, message: $message, target: $target, from: $from, version: $version, commit: $commit, at: $at,
      requestId: $requestId, tries: $tries, rollback: $rollback}' \
    > "$tmp" && chmod 644 "$tmp" && sync "$tmp" && mv "$tmp" "$ETAT_FILE" && sync "$(dirname "$ETAT_FILE")"
  echo "[mm-update] $statut : $message"
}

# Fichiers suivis par Git modifiés sur le Pi : on ne les écrase pas.
if ! git diff --quiet HEAD --; then
  ecrire_etat echec "Fichiers modifiés sur le miroir ($(git diff --name-only HEAD -- | head -3 | tr '\n' ' ')) : mise à jour annulée"
  exit 1
fi

# Pas d'Internet. Mise à jour interrompue : le compte rendu reste « en_cours », pour la reprendre au passage suivant.
attendre() {
  if [ "$REPRISE" = true ]; then echo "[mm-update] mise à jour interrompue, reprise impossible : $1" >&2
  else ecrire_etat attente "Pas d'Internet ($1) : rien n'a changé, nouvel essai plus tard"; fi
  exit 4
}

# Sans Internet (Config peut rester joignable sur le réseau local), on ne touche à rien : statut « attente »,
# getconfigmm.sh réessaiera. Jamais d'attente sans fin : chaque téléchargement a un délai maximum.
if ! timeout "$FETCH_TIMEOUT" git fetch -q --force origin "+refs/tags/$TAG:refs/tags/$TAG"; then
  if timeout 20 git ls-remote -q origin HEAD > /dev/null 2>&1; then
    ecrire_etat echec "Version $TAG introuvable sur le dépôt : rien n'a changé"
    exit 1
  fi
  attendre "dépôt injoignable"
fi
if ! timeout 20 curl -fsS -o /dev/null "$NPM_REGISTRY"; then
  attendre "npm injoignable"
fi
NEW="$(git rev-parse "refs/tags/$TAG^{commit}")"
if [ "$REPRISE" = false ] && [ "$NEW" = "$PREV" ]; then
  ecrire_etat ok "Déjà en version $TAG"
  exit 0
fi

port() {
  if [ -n "${MM_PORT:-}" ]; then echo "$MM_PORT"; return; fi
  node -e 'try{const c=require(process.argv[1]);console.log(c.port||8080)}catch(e){console.log(8080)}' "$MM_DIR/config/config.js" 2> /dev/null || echo 8080
}

redemarrer() {
  if systemctl cat magicmirror-server.service > /dev/null 2>&1; then
    sudo systemctl restart magicmirror-server.service
    systemctl cat magicmirror-display.service > /dev/null 2>&1 && sudo systemctl restart magicmirror-display.service
  else
    sudo systemctl restart magicmirror.service
  fi
}

service_actif() {
  if systemctl cat magicmirror-server.service > /dev/null 2>&1; then
    systemctl is-active --quiet magicmirror-server.service
  else
    systemctl is-active --quiet magicmirror.service
  fi
}

# MagicMirror répond sur son port, et tient encore 20 s plus tard (pas de plantage en boucle).
en_bonne_sante() {
  local p fin
  p="$(port)"
  fin=$((SECONDS + HEALTH_TIMEOUT))
  while [ "$SECONDS" -lt "$fin" ]; do
    sleep 5
    if service_actif && curl -fs -o /dev/null --max-time 5 "http://localhost:$p/"; then
      sleep 20
      service_actif && curl -fs -o /dev/null --max-time 5 "http://localhost:$p/" && return 0
    fi
  done
  return 1
}

# Met le dépôt sur un commit et installe ses dépendances (mm-install.sh de ce commit).
appliquer() {
  git checkout -q --detach "$1" && timeout "$INSTALL_TIMEOUT" ./mm-install.sh
}

if [ "$RETOUR" = false ]; then
  ecrire_etat en_cours "Passage de $FROM à $TAG$([ "$REPRISE" = true ] && echo " (reprise après une interruption)")"
  if appliquer "$NEW" && redemarrer && en_bonne_sante; then
    ecrire_etat ok "Version $TAG installée (avant : $FROM)"
    exit 0
  fi
fi

ERREUR="La version $TAG n'a pas démarré correctement"
[ "$ESSAIS" -le 3 ] || ERREUR="L'installation de $TAG a été interrompue plusieurs fois"
RETOUR=true
ecrire_etat en_cours "$ERREUR : retour à $FROM"
if appliquer "$PREV" && redemarrer && en_bonne_sante; then
  ecrire_etat rollback "$ERREUR : retour automatique à $FROM"
else
  ecrire_etat echec_rollback "$ERREUR, et la version d'avant ($FROM) non plus : intervention nécessaire"
fi
exit 1
