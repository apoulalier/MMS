#!/bin/bash
# =============================================================================
#  miroir-systeme.sh : met à jour les parties du cadre qui demandent les droits
#  administrateur (Node.js, services, droits de mm, correctifs automatiques,
#  heure du cadre).
#
#  Lancé en root toutes les 10 minutes par miroir-systeme.timer. Presque
#  toujours, il n'a rien à faire. Quand mm-update.sh a installé une version de
#  MMS dont systeme/VERSION est plus grand que celui du cadre :
#    1. il télécharge LUI-MÊME cette version sur GitHub, dans un dossier de root ;
#    2. il télécharge les paquets, y compris le Node.js actuel (pour le retour) ;
#    3. il sauvegarde les fichiers, installe (installer.sh de la version) ;
#    4. il vérifie le serveur, l'affichage, la page Wi-Fi et les droits ;
#    5. en cas d'échec, il remet les fichiers et le Node.js d'avant.
#  Coupure de courant : l'installation reprend au démarrage ; à la 3e coupure,
#  retour à l'état d'avant. Compte rendu : /var/lib/miroir-systeme/etat.json,
#  envoyé à Config par getconfigmm.sh.
#
#  Sécurité : MagicMirror (compte mm) lit des contenus venus d'Internet. Rien de
#  ce qui vient de son dossier n'est exécuté ni copié ici : il ne donne qu'un nom
#  de version (tag), contrôlé, et le numéro ne peut qu'augmenter.
#
#  À la main (compte atelier) :
#    sudo /usr/local/lib/miroir/miroir-systeme.sh --maintenant            sans attendre la nuit
#    sudo /usr/local/lib/miroir/miroir-systeme.sh --version v1.20.0       cette version, même déjà installée ou en échec
#    sudo /usr/local/lib/miroir/miroir-systeme.sh --version v1.20.0 --node 26   essai d'un autre Node.js
# =============================================================================
set -uo pipefail
export LC_ALL=C.UTF-8 PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

DEPOT="${MIROIR_DEPOT:-https://github.com/apoulalier/MMS.git}"
MM_USER=mm
export MM_DIR="${MM_DIR:-/home/mm/MagicMirror}"
export BASE="${MIROIR_BASE:-/var/lib/miroir-systeme}"
export PAQUETS_DIR="$BASE/paquets"          # paquets téléchargés avant de commencer
MM_LOCK="${MM_UPDATE_LOCK:-/tmp/mm-update.lock}"
FENETRE="${MM_UPDATE_WINDOW:-3-5}"          # même plage que les mises à jour de MMS
ETAT="$BASE/etat.json"
TAG_RE='^v[0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,4}(-rc\.[0-9]{1,4})?$'

TAG="" FORCER=0 MAINTENANT=0 NODE_VOULU=""
while [ $# -gt 0 ]; do
  case "$1" in
    --maintenant) MAINTENANT=1 ;;
    --version) TAG="${2:-}"; FORCER=1; shift ;;
    --node) NODE_VOULU="${2:-}"; shift ;;
    *) echo "Option inconnue : $1" >&2; exit 2 ;;
  esac
  shift
done
[ "$(id -u)" -eq 0 ] || { echo "À lancer en root : sudo $0" >&2; exit 1; }
if [ "$FORCER" = 1 ] && ! [[ "$TAG" =~ $TAG_RE ]]; then echo "Version invalide : « $TAG »" >&2; exit 2; fi
if [ -n "$NODE_VOULU" ] && { [ "$FORCER" = 0 ] || ! [[ "$NODE_VOULU" =~ ^[0-9]{2}$ ]]; }; then
  echo "--node attend un numéro (26) et s'utilise avec --version" >&2; exit 2
fi

cd /    # lancé à la main depuis un dossier que mm ne peut pas lire, git et node échoueraient
install -d -m 755 "$BASE"
exec 8> "$BASE/verrou"
flock -n 8 || { echo "Déjà en cours"; exit 0; }

log() { echo "[miroir-systeme] $*"; }
champ() { jq -r "$1 // empty" "$ETAT" 2> /dev/null; }
en_mm() { timeout 30 runuser -u "$MM_USER" -- "$@"; }
entier() { [[ "${1:-}" =~ ^[0-9]{1,6}$ ]] && echo "$1" || echo "${2:-0}"; }

INSTALLEE="$(entier "$(cat "$BASE/version" 2> /dev/null)")"
ESSAIS=1 CIBLE=0

# ecrire STATUT MESSAGE : attente, en_cours, retour (retour commencé), ok, echec (rien n'a changé), rollback, echec_rollback
ecrire() {
  jq -n --arg status "$1" --arg message "$2" --arg tag "$TAG" --arg nodeVoulu "$NODE_VOULU" --arg at "$(date -Iseconds)" \
    --argjson version "$INSTALLEE" --argjson target "$CIBLE" --argjson tries "$ESSAIS" \
    '{status: $status, message: $message, tag: $tag, version: $version, target: $target, node: $nodeVoulu, tries: $tries, at: $at}' \
    > "$ETAT.tmp" && chmod 644 "$ETAT.tmp" && sync "$ETAT.tmp" && mv "$ETAT.tmp" "$ETAT" && sync "$BASE"
  log "$1 : $2"
}

# Jamais pendant une mise à jour de MMS (mm-update.sh, mm-install.sh), et l'inverse. Ouvert en lecture : ce fichier est
# dans /tmp, root n'y écrit pas.
prendre_verrou_mm() {
  [ -e "$MM_LOCK" ] || en_mm sh -c 'touch "$1" && chmod 666 "$1"' _ "$MM_LOCK" 2> /dev/null
  [ -f "$MM_LOCK" ] && [ ! -L "$MM_LOCK" ] || { log "verrou de mm-update illisible"; return 1; }
  exec 9< "$MM_LOCK" && flock -n 9
}

installeur() { (cd "$BASE/nouvelle/systeme" && timeout "$1" bash ./installer.sh "$2" 8>&- 9>&-); }

# --- Sauvegarde et retour ------------------------------------------------------------
sauvegarder() {
  local f
  rm -rf "$BASE/avant" "$BASE/avant.tmp"
  install -d -m 700 "$BASE/avant.tmp"
  installeur 30 fichiers > "$BASE/avant.tmp/liste" && [ -s "$BASE/avant.tmp/liste" ] || return 1
  while read -r f; do [ ! -e "$f" ] || echo "${f#/}"; done < "$BASE/avant.tmp/liste" > "$BASE/avant.tmp/presents"
  tar -C / -cpf "$BASE/avant.tmp/fichiers.tar" -T "$BASE/avant.tmp/presents" || return 1
  dpkg-query -W -f '${Version}' nodejs > "$BASE/avant.tmp/node" || return 1
  sync -f "$BASE" && mv "$BASE/avant.tmp" "$BASE/avant" && sync "$BASE"
}

node_paquet() { dpkg-query -W -f '${db:Status-Abbrev}${Version}' nodejs 2> /dev/null; }

retour() {
  local raison="$1" f avant
  ecrire retour "$raison : retour à l'état d'avant"
  avant="$(cat "$BASE/avant/node")"
  while read -r f; do
    grep -qxF "${f#/}" "$BASE/avant/presents" || rm -f -- "$f"
  done < "$BASE/avant/liste"
  tar -C / -xpf "$BASE/avant/fichiers.tar" || log "restauration des fichiers incomplète"
  dpkg --configure -a > /dev/null 2>&1
  if [ "$(node_paquet)" != "ii $avant" ]; then
    # dpkg et pas apt, qui préfère le même paquet sur Internet : le retour doit marcher sans réseau.
    dpkg -i "$PAQUETS_DIR"/avant/nodejs_*.deb || log "ancien Node.js non remis"
  fi
  systemctl daemon-reload
  if NODE_ATTENDU="${avant%%.*}" installeur 600 relancer && NODE_ATTENDU="${avant%%.*}" installeur 600 verifier; then
    ecrire rollback "$raison : état d'avant remis (Node.js $avant)"
  else
    ecrire echec_rollback "$raison, et l'état d'avant ne fonctionne pas non plus : intervention nécessaire"
  fi
}

appliquer() {
  ecrire en_cours "Installation de la version système $CIBLE ($TAG)$([ "$ESSAIS" -gt 1 ] && echo ", reprise n° $ESSAIS")"
  dpkg --configure -a > /dev/null 2>&1
  if ! installeur 1800 appliquer; then retour "La version système $CIBLE ne s'installe pas"; return 1; fi
  if ! installeur 600 relancer || ! installeur 600 verifier; then retour "La version système $CIBLE ne fonctionne pas"; return 1; fi
  INSTALLEE="$CIBLE"
  echo "$INSTALLEE" > "$BASE/version.tmp" && mv "$BASE/version.tmp" "$BASE/version"
  ecrire ok "Version système $CIBLE installée (Node.js $(/usr/bin/node -v))"
  rm -rf "$PAQUETS_DIR" "$BASE/nouvelle"
}

# Correctifs automatiques de la nuit (securite-auto.sh), rattrapés aussi au démarrage : un seul dpkg à la fois.
for s in apt-daily apt-daily-upgrade; do
  case "$(systemctl show -p ActiveState --value "$s.service" 2> /dev/null)" in
    active | activating) log "correctifs automatiques en cours, nouvel essai plus tard"; exit 0 ;;
  esac
done

# --- Coupure de courant pendant une installation ----------------------------------------
STATUT="$(champ .status)"
if { [ "$STATUT" = en_cours ] || [ "$STATUT" = retour ]; } && [ -d "$BASE/avant" ] && [ -d "$BASE/nouvelle/systeme" ]; then
  prendre_verrou_mm || { log "mise à jour de MMS en cours, reprise plus tard"; exit 0; }
  TAG="$(champ .tag)" CIBLE="$(entier "$(champ .target)")" NODE_VOULU="$(champ .node)"
  ESSAIS=$(($(entier "$(champ .tries)" 1) + 1))
  export NODE_ATTENDU="$NODE_VOULU"
  if [ "$STATUT" = retour ] || [ "$ESSAIS" -gt 3 ]; then retour "Installation interrompue"; exit 1; fi
  appliquer; exit
fi

# --- Heure du cadre ------------------------------------------------------------------------
# Ville choisie dans Config (champ fuseau de miroir-etat.json, écrit par getconfigmm.sh) : horloge du système, donc agenda,
# rappels, écran éteint la nuit et mises à jour. Lu avec le compte mm ; seul un fuseau connu du système est accepté.
FUSEAU="$(en_mm jq -r '.fuseau // empty' "$MM_DIR/config/miroir-etat.json" 2> /dev/null | head -c 64)"
if [[ "$FUSEAU" =~ ^[A-Z][A-Za-z]+(/[A-Z][A-Za-z_]+){1,2}$ ]] && [ -f "/usr/share/zoneinfo/$FUSEAU" ] \
  && [ "$(timedatectl show -p Timezone --value 2> /dev/null)" != "$FUSEAU" ] && prendre_verrou_mm; then
  if timedatectl set-timezone "$FUSEAU"; then
    log "Heure du cadre : $FUSEAU"
    # Les programmes déjà lancés gardent l'ancien fuseau
    for s in magicmirror-server magicmirror-display; do
      if systemctl is-enabled --quiet "$s.service"; then systemctl restart "$s.service"; fi
    done
  fi
  exec 9<&-
fi

# --- Quelle version ? -------------------------------------------------------------------
if [ "$FORCER" = 0 ]; then
  TAG="$(en_mm git -C "$MM_DIR" describe --tags --exact-match --match 'v[0-9]*' HEAD 2> /dev/null | head -c 40)"
  [[ "$TAG" =~ $TAG_RE ]] || exit 0                                  # cadre de développement : il suit une branche
  if [ "$(cat "$BASE/tag-vu" 2> /dev/null)" = "$TAG" ]; then exit 0; fi
  if [ "$MAINTENANT" = 0 ]; then
    # La nuit, ou juste après une mise à jour de MMS (« Mettre à jour maintenant » dans Config).
    heure=$(date +%-H)
    change="$(en_mm stat -c %Y "$MM_DIR/.git/HEAD" 2> /dev/null)"
    [[ "$change" =~ ^[0-9]{10}$ ]] || change=0
    age=$(($(date +%s) - change))
    if ! { [ "$heure" -ge "${FENETRE%-*}" ] && [ "$heure" -lt "${FENETRE#*-}" ]; } && [ "${age#-}" -gt 3600 ]; then exit 0; fi
  fi
fi
prendre_verrou_mm || { log "mise à jour de MMS en cours, nouvel essai plus tard"; exit 0; }

# --- Téléchargement -----------------------------------------------------------------------
attendre() { ecrire attente "$1 : rien n'a changé, nouvel essai plus tard"; exit 0; }
rm -rf "$BASE/nouvelle" "$BASE/git" "$PAQUETS_DIR"
export GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null GIT_TERMINAL_PROMPT=0
git init -q --bare "$BASE/git"
timeout 300 git -C "$BASE/git" fetch -q --depth 1 "$DEPOT" "refs/tags/$TAG" 2> /dev/null || attendre "Version $TAG impossible à télécharger"
if ! git -C "$BASE/git" cat-file -e FETCH_HEAD:systeme/VERSION 2> /dev/null; then
  rm -rf "$BASE/git"; echo "$TAG" > "$BASE/tag-vu"; exit 0          # version de MMS d'avant ce mécanisme
fi
install -d -m 755 "$BASE/nouvelle"
git -C "$BASE/git" archive FETCH_HEAD systeme systemd | tar -x --no-same-owner -C "$BASE/nouvelle" || attendre "Version $TAG illisible"
rm -rf "$BASE/git"
CIBLE="$(entier "$(cat "$BASE/nouvelle/systeme/VERSION")")"
if [ "$FORCER" = 0 ] && [ "$CIBLE" -le "$INSTALLEE" ]; then
  rm -rf "$BASE/nouvelle"; echo "$TAG" > "$BASE/tag-vu"; exit 0
fi
# Numéro déjà essayé sans succès : une version de MMS plus récente avec le même numéro ne le réessaie pas.
if [ "$FORCER" = 0 ] && [[ "$STATUT" =~ ^(echec|rollback|echec_rollback)$ ]] && [ "$(champ .target)" = "$CIBLE" ]; then
  rm -rf "$BASE/nouvelle"; echo "$TAG" > "$BASE/tag-vu"; exit 0
fi
export NODE_ATTENDU="$NODE_VOULU"

install -d -m 755 "$PAQUETS_DIR"
installeur 1800 telecharger || { rm -rf "$PAQUETS_DIR"; attendre "Paquets de la version système $CIBLE impossibles à télécharger"; }
# Un cadre déjà en panne ferait croire que la nouvelle version ne marche pas.
if [ "$FORCER" = 0 ] && ! NODE_ATTENDU=tous installeur 600 verifier; then attendre "Le cadre ne fonctionne pas normalement"; fi
[ "$FORCER" = 1 ] || echo "$TAG" > "$BASE/tag-vu"
sauvegarder || { ecrire echec "Sauvegarde impossible (carte pleine ?) : rien n'a changé"; exit 1; }
appliquer
