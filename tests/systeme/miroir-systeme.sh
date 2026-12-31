#!/bin/bash
# Vérifie le déroulé de systeme/miroir-systeme.sh : installation, échec, coupures, versions refusées. L'installation
# elle-même (installer.sh, paquets, Node.js) est remplacée par une fausse. Crée le compte mm et de faux systemctl,
# dpkg et dpkg-query dans /usr/local/sbin : à lancer en root sur une machine jetable, jamais sur un cadre.
set -euo pipefail
cd "$(dirname "$0")/../.."
[ "${MACHINE_JETABLE:-}" = 1 ] && [ "$(id -u)" = 0 ] || { echo "À lancer en root avec MACHINE_JETABLE=1."; exit 1; }

export SCRIPT="$PWD/systeme/miroir-systeme.sh"
T="$(mktemp -d)"; chmod 755 "$T"; cd "$T"
FAUX=(systemctl dpkg dpkg-query timedatectl)
for f in "${FAUX[@]}"; do [ ! -e "/usr/local/sbin/$f" ] || { echo "/usr/local/sbin/$f existe déjà"; exit 1; }; done
nettoyer() { cd /; for f in "${FAUX[@]}"; do rm -f "/usr/local/sbin/$f"; done; rm -rf "$T"; }
trap nettoyer EXIT
id mm > /dev/null 2>&1 || useradd -m mm

n=0
ok() { n=$((n + 1)); echo "  ✓ $*"; }
ko() { echo "❌ $*"; cat "$T/sortie" "$BASE/etat.json" 2> /dev/null || true; exit 1; }
egal() { [ "$1" = "$2" ] && ok "$3" || ko "$3 : « $1 » au lieu de « $2 »"; }

export MIROIR_DEPOT="$T/depot" MIROIR_BASE="$T/base" MM_DIR="$T/mm" MM_UPDATE_LOCK="$T/mm.lock" MM_UPDATE_WINDOW=0-24 ESSAI="$T"
BASE="$MIROIR_BASE"
touch "$T/mm.lock"; chmod 666 "$T/mm.lock"
echo 24.1.0-1 > "$T/node"
printf '#!/bin/sh\nexit 0\n' > /usr/local/sbin/systemctl
printf '#!/bin/sh\ncase "$2$3$4" in *Status*) printf "ii ";; esac\ntr -d "\\n" < %s/node\n' "$T" > /usr/local/sbin/dpkg-query
# Retour à l'ancien Node.js : lu dans le nom du paquet gardé
printf '#!/bin/bash\n[ "$1" = -i ] || exit 0\nf="${*: -1}"; f="${f##*nodejs_}"; echo "${f%%%%_*}" > %s/node\n' "$T" > /usr/local/sbin/dpkg
printf '#!/bin/sh\nif [ "$1" = show ]; then cat %s/fuseau; else echo "$2" > %s/fuseau; fi\n' "$T" "$T" > /usr/local/sbin/timedatectl
echo Europe/Paris > "$T/fuseau"
chmod 755 "${FAUX[@]/#//usr/local/sbin/}"

# Fausse installation : écrit la version dans $T/service. Le comportement vient de $T/mode.
mkdir -p "$T/depot/systeme" "$T/depot/systemd"
touch "$T/depot/systemd/x.service"
cat > "$T/depot/systeme/installer.sh" <<'I'
mode="$(cat "$ESSAI/mode")"
case "$1" in
  fichiers) printf '%s\n' "$ESSAI/service" "$ESSAI/nouveau" ;;
  telecharger) [ "$mode" != sans-internet ] || exit 1
    mkdir -p "$PAQUETS_DIR/avant"; touch "$PAQUETS_DIR/avant/nodejs_$(cat "$ESSAI/node")_arm64.deb" ;;
  appliquer) cat VERSION > "$ESSAI/service"; touch "$ESSAI/nouveau"; echo "26.0.0-1" > "$ESSAI/node"
    echo x >> "$ESSAI/essais"
    if [ "$mode" = coupure ]; then kill -9 "$(cat "$ESSAI/pid")" "$(ps -o ppid= -p "$PPID" | tr -d ' ')" "$PPID" $$; fi
    [ "$mode" != installation-ratee ] ;;
  relancer) ;;
  verifier) [ "${NODE_ATTENDU:-}" = tous ] || [ "$mode" != en-panne ] || [ "$(cat "$ESSAI/service")" != "$(cat VERSION)" ] ;;
esac
I
git() { command git -c user.name=t -c user.email=t@t -c init.defaultBranch=main "$@"; }
(cd "$T/depot" && git init -q)
publier() { echo "$2" > "$T/depot/systeme/VERSION"; echo "$1" > "$T/depot/VERSION"; (cd "$T/depot" && git add -A && git commit -qm "$1" && git tag "$1"); }
cadre_sur() { runuser -u mm -- git -C "$MM_DIR" fetch -q --tags origin && runuser -u mm -- git -C "$MM_DIR" checkout -q "$1"; }
passage() {
  echo "${MODE:-normal}" > "$T/mode"
  bash -c 'echo $$ > "$ESSAI/pid"; exec bash "$SCRIPT" "$@"' _ "$@" > "$T/sortie" 2>&1 || true
  sleep 0.2
}
statut() { jq -r "${1:-.status}" "$BASE/etat.json" 2> /dev/null || echo aucun; }

publier v1.0.0 1
install -d -o mm "$MM_DIR"
runuser -u mm -- git config --global --add safe.directory '*'
runuser -u mm -- git clone -q "$T/depot" "$MM_DIR"
echo ancien > "$T/service"

cadre_sur v1.0.0; MODE=sans-internet passage
egal "$(statut)/$(cat "$T/service")" attente/ancien "sans Internet : rien ne change"
MODE=en-panne passage
egal "$(statut)" rollback "cadre en panne après l'installation : retour"
egal "$(cat "$T/service")/$(cat "$T/node")" ancien/24.1.0-1 "fichiers et Node.js d'avant remis"
[ ! -e "$T/nouveau" ] && ok "fichier ajouté retiré" || ko "fichier ajouté encore là"
passage; egal "$(statut)" rollback "pas de nouvel essai du même numéro"
passage --version v1.0.0; egal "$(statut)/$(cat "$T/service")" ok/1 "nouvel essai à la main"

publier v1.1.0 2; cadre_sur v1.1.0
runuser -u mm -- sh -c 'exec flock "$0" sleep 3' "$MM_UPDATE_LOCK" & sleep 0.5
passage; egal "$(cat "$T/service")" 1 "attend la fin d'une mise à jour de MMS"; wait
MM_UPDATE_WINDOW=0-0; runuser -u mm -- touch -d '3 hours ago' "$MM_DIR/.git/HEAD"
passage; egal "$(cat "$T/service")" 1 "hors de la nuit : attend"
runuser -u mm -- touch "$MM_DIR/.git/HEAD"
passage; egal "$(statut)/$(cat "$T/service")" ok/2 "juste après une mise à jour de MMS : installe"
export MM_UPDATE_WINDOW=0-24

cadre_sur v1.0.0; passage; egal "$(cat "$T/service")" 2 "jamais de retour à un numéro plus petit"
runuser -u mm -- git -C "$MM_DIR" tag 'v9.9.9' HEAD; passage
egal "$(cat "$T/service")" 2 "version absente de GitHub refusée"
runuser -u mm -- git -C "$MM_DIR" tag -d v9.9.9 > /dev/null

publier v1.2.0 3; cadre_sur v1.2.0; echo 24.1.0-1 > "$T/node"; : > "$T/essais"
MODE=coupure passage; egal "$(statut)" en_cours "coupure de courant pendant l'installation"
passage; egal "$(statut)/$(cat "$T/service")/$(statut .tries)" ok/3/2 "reprise au passage suivant"

publier v1.3.0 4; cadre_sur v1.3.0; echo 24.1.0-1 > "$T/node"; : > "$T/essais"
for _ in 1 2 3; do MODE=coupure passage; done
egal "$(wc -l < "$T/essais")/$(statut)" 3/en_cours "trois coupures"
passage; egal "$(statut)/$(cat "$T/service")/$(cat "$T/node")" rollback/3/24.1.0-1 "puis retour à l'état d'avant"

publier v1.4.0 5; cadre_sur v1.4.0
# Le dossier du cadre (compte mm) ne doit rien imposer à root : seule la copie de GitHub compte
runuser -u mm -- sh -c 'echo "touch $ESSAI/pirate" > "$0/systeme/installer.sh"; echo 99 > "$0/systeme/VERSION"' "$MM_DIR"
MODE=installation-ratee passage; egal "$(statut)" rollback "installation ratée : retour"
passage --version v1.4.0; egal "$(statut)/$(statut .version)" ok/5 "installée ensuite"
[ ! -e "$T/pirate" ] && ok "fichiers du compte mm jamais exécutés" || ko "fichier du compte mm exécuté en root"
fuseau() { runuser -u mm -- sh -c 'mkdir -p "$0/config"; echo "$1" > "$0/config/miroir-etat.json"' "$MM_DIR" "{\"fuseau\": \"$1\"}"; passage; cat "$T/fuseau"; }
egal "$(fuseau Indian/Reunion)" Indian/Reunion "heure de la ville choisie dans Config"
egal "$(fuseau ../../etc/passwd)/$(fuseau Mars/Olympus)" Indian/Reunion/Indian/Reunion "fuseau inconnu refusé"
passage --version 'v1.0.0;id'; grep -q invalide "$T/sortie" && ok "nom de version douteux refusé" || ko "nom accepté"
echo "✅ miroir-systeme.sh ($n contrôles)"
