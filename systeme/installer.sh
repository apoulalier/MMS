#!/bin/bash
# =============================================================================
#  installer.sh : contenu de la version système (systeme/VERSION), lancé en root
#  par miroir-systeme.sh depuis sa propre copie. Chaque étape peut être relancée.
#
#  Pour changer quelque chose sur tous les cadres : modifier ce dossier et
#  AUGMENTER systeme/VERSION. Node.js : changer le numéro dans systeme/NODE.
#  Un fichier installé ici doit être dans « fichiers », sinon il n'est pas remis
#  en cas d'échec.
#
#  Étapes : fichiers | telecharger | appliquer | relancer | verifier
# =============================================================================
set -Eeuo pipefail
cd "$(dirname "$0")"

LIB=/usr/local/lib/miroir
SYSTEMD=/etc/systemd/system
NODE="$(cat NODE)"
[ -z "${NODE_ATTENDU:-}" ] || NODE="$NODE_ATTENDU"
PAQUETS=(git jq curl qrencode fonts-noto-color-emoji grim scrot wlopm)
NODESOURCE="${NODESOURCE:-https://deb.nodesource.com}"
CLE=/usr/share/keyrings/nodesource.gpg
APT=(apt-get -y -q -o DPkg::Lock::Timeout=600 -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold)
# Paquets gardés jusqu'à la fin de l'installation, même après une coupure.
[ -z "${PAQUETS_DIR:-}" ] || APT+=(-o "Dir::Cache::archives=$PAQUETS_DIR/archives")
export DEBIAN_FRONTEND=noninteractive

node_installe() { dpkg-query -W -f '${Version}' nodejs 2> /dev/null | cut -d. -f1; }
manquants() {
  local p
  for p in "${PAQUETS[@]}"; do dpkg-query -W -f '${db:Status-Abbrev}\n' "$p" 2> /dev/null | grep -q '^ii' || echo "$p"; done
}
# source_node MAJEUR CLÉ : dépôt NodeSource, comme leur script d'installation
source_node() {
  printf 'Types: deb\nURIs: %s/node_%s.x\nSuites: nodistro\nComponents: main\nArchitectures: %s\nSigned-By: %s\n' \
    "$NODESOURCE" "$1" "$(dpkg --print-architecture)" "$2"
}

fichiers() {
  cat <<LISTE
$LIB/miroir-systeme.sh
$LIB/getconfigmm-boucle.sh
$LIB/relance-node.sh
$LIB/wifi-setup.sh
$LIB/wifi-portal.js
/usr/local/bin/mm-display.sh
$SYSTEMD/miroir-systeme.service
$SYSTEMD/miroir-systeme.timer
$SYSTEMD/getconfigmm.service
$SYSTEMD/miroir-wifi.service
$SYSTEMD/magicmirror-server.service
$SYSTEMD/magicmirror-display.service
$SYSTEMD/apt-daily.timer.d/symira.conf
$SYSTEMD/apt-daily-upgrade.timer.d/symira.conf
$SYSTEMD/apt-daily-upgrade.service.d/symira.conf
/etc/apt/apt.conf.d/52symira-unattended-upgrades
/etc/apt/apt.conf.d/20auto-upgrades
/etc/apt/sources.list.d/nodesource.sources
/etc/apt/sources.list.d/nodesource.list
$CLE
/etc/sudoers.d/010_atelier
/etc/sudoers.d/010_mm-nopasswd
LISTE
}

# Tout ce qui demande Internet, sans rien changer au cadre.
telecharger() {
  local liste p
  mkdir -p "$PAQUETS_DIR/archives/partial"
  mapfile -t liste < <(manquants)
  if [ "${#liste[@]}" -gt 0 ]; then
    "${APT[@]}" update
    # Confort (capture, extinction de l'écran) : un par un, un paquet introuvable n'empêche pas les autres.
    for p in "${liste[@]}"; do "${APT[@]}" install --download-only "$p" || echo "  ⚠️  $p non téléchargé"; done
  fi
  [ "$(node_installe)" != "$NODE" ] || return 0

  local t="$PAQUETS_DIR/apt" avant options
  avant="$(dpkg-query -W -f '${Version}' nodejs)"
  mkdir -p "$PAQUETS_DIR/avant" "$PAQUETS_DIR/nouveau"
  # Clé reprise à chaque fois : NodeSource l'a déjà changée (janvier 2026).
  curl -fsSL --max-time 60 "$NODESOURCE"/gpgkey/nodesource-repo.gpg.key | gpg --batch --yes --dearmor -o "$PAQUETS_DIR/nodesource.gpg"
  chmod 644 "$PAQUETS_DIR/nodesource.gpg"
  local cote majeur voulu
  for cote in avant nouveau; do
    if [ "$cote" = avant ]; then majeur="${avant%%.*}" voulu="$avant"; else majeur="$NODE" voulu=""; fi
    rm -rf "$t"; mkdir -p "$t/lists/partial" "$t/vide"
    source_node "$majeur" "$PAQUETS_DIR/nodesource.gpg" > "$t/node.sources"
    options=(-o Dir::Etc::sourcelist="$t/node.sources" -o Dir::Etc::sourceparts="$t/vide" -o Dir::Etc::preferencesparts="$t/vide" -o Dir::State::lists="$t/lists")
    apt-get -q "${options[@]}" -o APT::Update::Error-Mode=any update
    # La plus récente de ce dépôt : sans numéro, apt garderait la version installée quand on revient à un Node.js plus ancien.
    [ -n "$voulu" ] || voulu="$(apt-cache "${options[@]}" madison nodejs | awk -F ' *[|] *' '{print $2}' | sort -V | tail -n 1)"
    (cd "$PAQUETS_DIR/$cote" && apt-get -q "${options[@]}" -o APT::Sandbox::User=root download "nodejs=$voulu")
  done
  [ "$(dpkg-deb -f "$PAQUETS_DIR"/nouveau/nodejs_*.deb Version | cut -d. -f1)" = "$NODE" ]
  # Dépendances du nouveau paquet, tant qu'Internet est là.
  "${APT[@]}" install --download-only --allow-downgrades "$PAQUETS_DIR"/nouveau/nodejs_*.deb
}

appliquer() {
  local liste p
  # Droits de mm : seulement sur un cadre où compte-atelier.sh est déjà passé (sinon mm est le seul administrateur).
  if id atelier > /dev/null 2>&1; then bash ./compte-atelier.sh; fi

  install -d -m 755 "$LIB"
  install -m 755 miroir-systeme.sh getconfigmm-boucle.sh "$LIB/"
  install -m 755 mm-display.sh /usr/local/bin/mm-display.sh
  install -m 644 miroir-systeme.service miroir-systeme.timer getconfigmm.service miroir-wifi.service ../systemd/magicmirror-*.service "$SYSTEMD/"
  install -m 755 wifi-setup.sh "$LIB/"
  install -m 644 wifi-portal.js "$LIB/"

  mapfile -t liste < <(manquants)
  for p in "${liste[@]}"; do "${APT[@]}" install --no-download "$p" || echo "  ⚠️  $p non installé"; done

  if [ "$(node_installe)" != "$NODE" ]; then
    # dpkg et pas apt, qui préfère le même paquet sur Internet. Dépendance nouvelle : déjà téléchargée, posée par apt -f.
    dpkg -i "$PAQUETS_DIR"/nouveau/nodejs_*.deb || "${APT[@]}" --fix-broken install
    install -m 644 "$PAQUETS_DIR/nodesource.gpg" "$CLE"
    rm -f /etc/apt/sources.list.d/nodesource.list
    source_node "$NODE" "$CLE" > /etc/apt/sources.list.d/nodesource.sources
  fi

  # Correctifs automatiques, en gardant l'option --avec-noyau si elle a été choisie sur ce cadre.
  if grep -q 'site=archive.raspberrypi.com' /etc/apt/apt.conf.d/52symira-unattended-upgrades 2> /dev/null; then
    bash ./securite-auto.sh --avec-noyau
  else
    bash ./securite-auto.sh
  fi
  systemctl daemon-reload
  systemctl enable --now miroir-systeme.timer
  systemctl enable getconfigmm.service miroir-wifi.service
}

relancer() {
  local s
  for s in magicmirror-server getconfigmm magicmirror-display; do
    if systemctl is-enabled --quiet "$s.service"; then systemctl restart "$s.service"; fi
  done
  # Script du Wi-Fi : relancé seulement si le cadre est connecté, jamais pendant que le client choisit son réseau.
  if [ "$(jq -r '.phase // empty' /run/miroir-wifi/etat.json 2> /dev/null)" = connecte ]; then systemctl restart miroir-wifi.service; fi
}

# Répond, et tient encore 20 s plus tard.
port() {
  local p
  p="$(timeout 30 runuser -u mm -- /usr/bin/node -e 'try{console.log(require(process.argv[1]).port||8080)}catch{console.log(8080)}' "$MM_DIR/config/config.js" 2> /dev/null | tail -n 1)"
  [[ "$p" =~ ^[0-9]{2,5}$ ]] && echo "$p" || echo 8080
}
service_ok() { ! systemctl is-enabled --quiet "$1.service" || systemctl is-active --quiet "$1.service"; }
etat_ok() {
  curl -fs -o /dev/null --max-time 5 "http://localhost:$1/" && service_ok magicmirror-server && service_ok magicmirror-display && service_ok getconfigmm
}
page_wifi_ok() {
  [ -f "$LIB/wifi-portal.js" ] || return 0      # cadre d'avant le Wi-Fi
  local d pid ok=1
  d="$(mktemp -d)"; chown mm "$d"
  runuser -u mm -- env RUN="$d" DEPOT="$d" AP_IP=127.0.0.1 RUN_AS= PORT=18099 /usr/bin/node "$LIB/wifi-portal.js" > /dev/null 2>&1 &
  pid=$!
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    sleep 1
    if curl -fs -o /dev/null --max-time 3 http://127.0.0.1:18099/; then ok=0; break; fi
  done
  kill "$pid" 2> /dev/null || true; wait "$pid" 2> /dev/null || true
  rm -rf "$d"
  return "$ok"
}
verifier() {
  local p fin
  if [ "$NODE" != tous ] && [ "$(/usr/bin/node -p 'process.versions.node.split(".")[0]')" != "$NODE" ]; then echo "Node.js : $(/usr/bin/node -v), attendu $NODE"; return 1; fi
  visudo -cq || { echo "Règles sudo invalides"; return 1; }
  page_wifi_ok || { echo "La page Wi-Fi ne répond pas"; return 1; }
  p="$(port)"
  fin=$((SECONDS + ${MIROIR_ATTENTE:-240}))
  while [ "$SECONDS" -lt "$fin" ]; do
    if etat_ok "$p"; then sleep 20; if etat_ok "$p"; then return 0; fi; fi
    sleep 5
  done
  echo "MagicMirror, l'affichage ou getconfigmm ne tient pas"; return 1
}

case "${1:-}" in
  fichiers | telecharger | appliquer | relancer | verifier) "$1" ;;
  *) echo "Usage : $0 fichiers|telecharger|appliquer|relancer|verifier" >&2; exit 2 ;;
esac
