#!/bin/bash
# =============================================================================
#  wifi-setup.sh : connexion du miroir au Wi-Fi du client (softAP).
#
#  Lancé au démarrage, en root (plus tard par un service systemd).
#    1. attend jusqu'à 60 s une connexion (câble ou Wi-Fi déjà connu), 5 s
#       seulement si aucun Wi-Fi n'est enregistré : si elle arrive, il ne fait rien
#    2. sinon, liste les réseaux Wi-Fi visibles puis ouvre le point d'accès
#       « Cadre-<PI_ID> » (WPA2) et la page http://10.42.0.1 (wifi-portal.js).
#       Son mot de passe est tiré au hasard à chaque fois et n'est écrit qu'à
#       l'écran du miroir, en clair et dans le QR code : il faut être devant.
#    3. quand le client a choisi son réseau : coupe le point d'accès et s'y
#       connecte ; en cas d'échec, rouvre le point d'accès avec un message
#    4. s'arrête aussi si un câble est branché entre-temps, et réessaie toutes
#       les 5 minutes le Wi-Fi déjà enregistré (box qui redémarre plus
#       lentement que le miroir après une coupure de courant)
#    5. une fois connecté, relance MagicMirror (démarré sans Internet)
#    6. reste ensuite en veille : après 10 minutes sans câble ni Wi-Fi (nouvelle
#       box, mot de passe changé), reprend à l'étape 2 sans qu'on débranche
#
#  Test sans débrancher le câble (SSH reste sur l'Ethernet) :
#      sudo /usr/local/lib/miroir/wifi-setup.sh --force
# =============================================================================

set -uo pipefail
export LC_ALL=C               # sorties de nmcli en anglais, quelle que soit la langue

IFACE=wlan0
AP_CON=miroir-ap              # connexion NetworkManager du point d'accès
CLIENT_CON=miroir-wifi        # connexion NetworkManager du Wi-Fi du client
AP_IP=10.42.0.1
CLIENT_ESSAI=miroir-wifi-essai  # réseau en cours d'essai, renommé $CLIENT_CON s'il marche
RUN=/run/miroir-wifi          # état lu par l'écran et la page ; écrit par root seulement
DEPOT=$RUN/portail            # seul dossier où la page (utilisateur mm) écrit
LIB=/usr/local/lib/miroir
RUN_AS=mm                     # la page tourne sous cet utilisateur
ATTENTE=60                    # secondes d'attente d'un Wi-Fi déjà enregistré au démarrage
ATTENTE_SANS_WIFI=5           # sans Wi-Fi enregistré : point d'accès presque tout de suite
REESSAI=300                   # toutes les 5 min, réessayer le Wi-Fi enregistré...
CALME=120                     # ...si personne n'a ouvert la page depuis 2 min
COUPURE=600                   # en marche : 10 min sans réseau avant de rouvrir le point d'accès
SURVEILLANCE=30               # en marche : une vérification toutes les 30 s

FORCE=0
[ "${1:-}" = "--force" ] && FORCE=1

PI_ID=$(sed -n 's/^PI_ID="\{0,1\}\([0-9]*\)"\{0,1\}$/\1/p' /etc/environment 2>/dev/null | tail -n 1)
SSID_AP="Cadre-${PI_ID:-0}"
PORTAIL_PID=""
AP_PSK=""                     # mot de passe du point d'accès, voir nouveau_mot_de_passe
RESEAU_PERDU=""               # Wi-Fi qui ne répond plus, dit à l'écran (étape 6)

log() { echo "$(date '+%H:%M:%S') $*"; }

# etat PHASE [CLÉ VALEUR]... : état lu par l'écran (module MMM-ConfigSplash de MMS).
# Phases : recherche, point-acces, connexion, erreur, demarrage (connecté, MagicMirror
# relancé), connecte, arret (script arrêté).
etat() {
  local phase=$1; shift
  local args=(--arg phase "$phase" --arg ssidAp "$SSID_AP" --arg portail "http://$AP_IP" --arg piId "${PI_ID:-}")
  local filtre='{etape: 2, phase: $phase, ssidAp: $ssidAp, portail: $portail, piId: $piId, depuis: now | floor}'
  while [ $# -ge 2 ]; do
    args+=(--arg "$1" "$2")
    filtre="$filtre + {$1: \$$1}"
    shift 2
  done
  jq -n "${args[@]}" "$filtre" > "$RUN/etat.json.part" && mv "$RUN/etat.json.part" "$RUN/etat.json"
  chmod 644 "$RUN/etat.json"
}

# Mot de passe du point d'accès, ex. « k7mp-x3wd-9hqt » : 12 caractères au hasard, sans ceux qui se confondent
# (0 o, 1 l i). Gardé si le point d'accès se rouvre après un échec : le téléphone s'y reconnecte tout seul.
# Jamais dans le journal.
nouveau_mot_de_passe() {
  local c
  c=$(tr -dc 'abcdefghjkmnpqrstuvwxyz23456789' < /dev/urandom | head -c 12)
  AP_PSK="${c:0:4}-${c:4:4}-${c:8:4}"
  [ ${#c} -eq 12 ]
}

# QR code « rejoindre le Wi-Fi » du point d'accès, affiché à l'écran.
qr_wifi() {
  command -v qrencode >/dev/null || { log "  (qrencode absent : pas de QR code à l'écran)"; return 0; }
  # Dans un QR Wi-Fi, \ ; , : et " du nom sont précédés de \.
  local nom
  nom=$(printf '%s' "$SSID_AP" | sed 's/[\\;,:"]/\\&/g')
  # Par l'entrée standard : le mot de passe n'apparaît pas dans la liste des processus.
  printf 'WIFI:T:WPA;S:%s;P:%s;;' "$nom" "$AP_PSK" | qrencode -t SVG -m 1 -o "$RUN/wifi-qr.svg" && chmod 644 "$RUN/wifi-qr.svg"
}

# Câble ou Wi-Fi connecté (sauf notre point d'accès).
connecte() {
  nmcli -t -f TYPE,STATE,CONNECTION device \
    | grep -E '^(ethernet|wifi):connected:' | grep -vq ":$AP_CON\$"
}
# Un Wi-Fi est-il déjà enregistré (autre que notre point d'accès) ?
wifi_enregistre() {
  nmcli -t -f NAME,TYPE connection show | grep ':802-11-wireless$' | grep -vq "^$AP_CON:"
}
cable_connecte() { nmcli -t -f TYPE,STATE device | grep -qx 'ethernet:connected'; }
wifi_connecte() {
  nmcli -t -f DEVICE,STATE,CONNECTION device \
    | grep -E "^$IFACE:connected:" | grep -vq ":$AP_CON\$"
}

scanner() {
  log "Recherche des réseaux Wi-Fi visibles..."
  nmcli device wifi rescan ifname "$IFACE" >/dev/null 2>&1 || true
  sleep 6
  nmcli -t -f SSID,SIGNAL,SECURITY device wifi list ifname "$IFACE" > "$RUN/networks.txt" 2>/dev/null || true
  chmod 644 "$RUN/networks.txt"
  log "  $(grep -c . "$RUN/networks.txt") réseau(x) vu(s)"
}

demarrer_ap() {
  scanner   # avant le point d'accès : une seule puce Wi-Fi, pas de recherche ensuite
  if ! nmcli connection show "$AP_CON" >/dev/null 2>&1; then
    nmcli connection add type wifi ifname "$IFACE" con-name "$AP_CON" autoconnect no \
      ssid "$SSID_AP" 802-11-wireless.mode ap 802-11-wireless.band bg \
      ipv4.method shared ipv4.addresses "$AP_IP/24" ipv6.method disabled >/dev/null
  fi
  # WPA2 seul (rsn, ccmp). pmf 1 = désactivé : avec « facultatif », des téléphones ne rejoignent pas un point d'accès
  # NetworkManager. Si ces réglages sont refusés, pas de point d'accès du tout : jamais de réseau ouvert.
  if ! nmcli connection modify "$AP_CON" 802-11-wireless.ssid "$SSID_AP" \
      802-11-wireless-security.key-mgmt wpa-psk 802-11-wireless-security.proto rsn \
      802-11-wireless-security.pairwise ccmp 802-11-wireless-security.group ccmp \
      802-11-wireless-security.pmf 1 802-11-wireless-security.psk "$AP_PSK"; then
    log "❌ Point d'accès non protégé : il reste fermé"
    etat erreur
    return 1
  fi
  log "Ouverture du point d'accès « $SSID_AP »..."
  if ! nmcli --wait 30 connection up "$AP_CON" >/dev/null; then
    log "❌ Point d'accès non ouvert (voir : journalctl -u NetworkManager)"
    etat erreur
    return 1
  fi
  SSID_AP="$SSID_AP" RUN="$RUN" DEPOT="$DEPOT" AP_IP="$AP_IP" RUN_AS="$RUN_AS" \
    /usr/bin/node "$LIB/wifi-portal.js" &
  PORTAIL_PID=$!
  log "  Page de configuration : http://$AP_IP (téléphone connecté à « $SSID_AP »)"
  local echec=""
  [ -f "$RUN/status.txt" ] && echec=$(sed -n 's/^echec://p' "$RUN/status.txt")
  local infos=(motDePasse "$AP_PSK")
  if [ -n "$echec" ]; then infos+=(echec "$echec")
  elif [ -n "$RESEAU_PERDU" ]; then infos+=(perdu "$RESEAU_PERDU"); fi
  etat point-acces "${infos[@]}"
}

# Ouvre le point d'accès ; s'il ne s'ouvre pas, l'écran le dit et on réessaie chaque minute.
# Renvoie 1 si un câble ou un Wi-Fi est revenu entre-temps.
ouvrir_ap() {
  until demarrer_ap; do
    sleep 60
    connecte && return 1
  done
  return 0
}

arreter_ap() {
  if [ -n "$PORTAIL_PID" ]; then
    kill "$PORTAIL_PID" 2>/dev/null
    wait "$PORTAIL_PID" 2>/dev/null
    PORTAIL_PID=""
  fi
  nmcli connection down "$AP_CON" >/dev/null 2>&1 || true
}

# essayer COMMANDE... : lance une connexion et dit si le Wi-Fi est vraiment connecté.
essayer() { timeout 60 nmcli --wait 45 "$@" && wifi_connecte; }

# connecter_client SSID MOT_DE_PASSE SAISI (mot de passe vide si réseau ouvert ; SAISI=1 si le nom a été tapé à la main)
# Le Wi-Fi déjà enregistré n'est remplacé qu'une fois le nouveau connecté : après un mot de passe mal tapé,
# le miroir retrouve seul l'ancien.
connecter_client() {
  local ssid=$1 psk=$2 saisi=${3:-0}
  log "Connexion au réseau « $ssid »..."
  etat connexion ssid "$ssid"
  nmcli connection delete "$CLIENT_ESSAI" >/dev/null 2>&1 || true
  nmcli device wifi rescan ifname "$IFACE" >/dev/null 2>&1 || true
  sleep 6
  local args=(device wifi connect "$ssid" ifname "$IFACE" name "$CLIENT_ESSAI")
  [ -n "$psk" ] && args+=(password "$psk")
  # Nom tapé à la main : réseau peut-être masqué, à chercher par son nom
  [ "$saisi" = 1 ] && args+=(hidden yes)
  if essayer "${args[@]}" || { [ "$saisi" = 1 ] && connecter_masque "$ssid" "$psk"; }; then
    garder_client
    log "✅ Connecté à « $ssid » : $(nmcli -g IP4.ADDRESS device show "$IFACE" | head -n 1)"
    return 0
  fi
  log "❌ Connexion à « $ssid » impossible (mot de passe ? réseau trop loin ?)"
  nmcli connection delete "$CLIENT_ESSAI" >/dev/null 2>&1 || true
  return 1
}

# Second essai d'un réseau masqué, resté introuvable dans la liste : connexion décrite à la main (WPA2, ou ouvert).
connecter_masque() {
  local args=(connection add type wifi ifname "$IFACE" con-name "$CLIENT_ESSAI" ssid "$1" 802-11-wireless.hidden yes)
  [ -n "$2" ] && args+=(802-11-wireless-security.key-mgmt wpa-psk 802-11-wireless-security.psk "$2")
  nmcli connection delete "$CLIENT_ESSAI" >/dev/null 2>&1 || true
  nmcli "${args[@]}" >/dev/null && essayer connection up "$CLIENT_ESSAI"
}

# Le réseau essayé devient le Wi-Fi enregistré, à la place du précédent.
garder_client() {
  local ancien
  nmcli connection show "$CLIENT_ESSAI" >/dev/null 2>&1 || return 0
  ancien=$(nmcli -g connection.uuid connection show "$CLIENT_CON" 2>/dev/null)
  nmcli connection modify "$CLIENT_ESSAI" connection.id "$CLIENT_CON" || return 0
  [ -z "$ancien" ] || nmcli connection delete uuid "$ancien" >/dev/null 2>&1 || true
}

# MagicMirror a démarré sans Internet : ses modules ont échoué au premier
# chargement, et getconfigmm.sh ne le relance que si config.js change.
relancer_mm() {
  log "Relance de MagicMirror (démarré sans Internet)..."
  systemctl try-restart magicmirror-server.service || log "  ⚠️  relance impossible"
}

# succes [SSID] : connecté. L'écran affiche « Connecté à … · Votre miroir démarre… »
# pendant la relance de MagicMirror, puis revient à l'affichage normal.
succes() {
  etat demarrage ssid "${1:-}"
  sleep 2   # le temps que l'écran affiche « Connecté à … » (lu chaque seconde)
  relancer_mm
  etat connecte
}

# Wi-Fi déjà enregistré par le client : la box est peut-être revenue.
reessayer_connu() {
  nmcli connection show "$CLIENT_CON" >/dev/null 2>&1 || return 1
  log "Nouvel essai du Wi-Fi enregistré..."
  arreter_ap
  if timeout 60 nmcli --wait 45 connection up "$CLIENT_CON" >/dev/null 2>&1 && wifi_connecte; then
    return 0
  fi
  log "  toujours injoignable, réouverture du point d'accès"
  if ouvrir_ap; then return 1; fi
  return 0   # réseau revenu pendant que le point d'accès ne s'ouvrait pas
}

# --- Vérifications -----------------------------------------------------------------
if [ "$(id -u)" -ne 0 ]; then echo "❌ À lancer en root : sudo $0 $*"; exit 1; fi
command -v nmcli >/dev/null || { echo "❌ nmcli (NetworkManager) absent."; exit 1; }
command -v jq    >/dev/null || { echo "❌ jq absent."; exit 1; }
[ -f "$LIB/wifi-portal.js" ] || { echo "❌ $LIB/wifi-portal.js absent."; exit 1; }

# Dossier refait à chaque lancement, propriété de root : sinon mm pourrait y poser un lien vers un fichier du système,
# que ce script (root) écraserait.
rm -rf "$RUN"
install -d -m 755 "$RUN"
install -d -m 700 -o "$RUN_AS" -g "$RUN_AS" "$DEPOT"
etat recherche
# À l'arrêt du script (Ctrl+C, arrêt du service, erreur), l'écran ne doit pas rester
# bloqué sur une phase de l'étape 2 : l'état passe à « arret », que l'écran ignore.
fin() {
  arreter_ap
  [ "$(jq -r '.phase // empty' "$RUN/etat.json" 2>/dev/null)" = connecte ] || etat arret
}
trap fin EXIT
trap 'exit 0' TERM INT

# --- Point d'accès, jusqu'à la connexion (étapes 2 à 5) ------------------------------
installer_wifi() {
  # Sans pays Wi-Fi, Raspberry Pi OS bloque le Wi-Fi.
  if [ -z "$(raspi-config nonint get_wifi_country 2>/dev/null)" ]; then
    log "Pays Wi-Fi non réglé : FR"
    raspi-config nonint do_wifi_country FR || true
  fi
  rfkill unblock wifi 2>/dev/null || true
  nmcli radio wifi on

  # Portail captif : pendant le point d'accès, tous les noms répondent 10.42.0.1,
  # le téléphone ouvre alors la page tout seul.
  install -d /etc/NetworkManager/dnsmasq-shared.d
  echo "address=/#/$AP_IP" > /etc/NetworkManager/dnsmasq-shared.d/miroir-portail.conf

  rm -f "$RUN/status.txt" "$DEPOT/request.json" "$DEPOT/activite"
  nouveau_mot_de_passe || { log "❌ Mot de passe du point d'accès non créé"; etat erreur; return 1; }
  qr_wifi
  ouvrir_ap || { succes; return 0; }
  local debut maintenant derniere ssid psk saisi
  debut=$(date +%s)

  while true; do
    sleep 1

    if [ -f "$DEPOT/request.json" ] && [ ! -L "$DEPOT/request.json" ]; then
      ssid=$(jq -r '.ssid // empty' "$DEPOT/request.json" 2>/dev/null)
      psk=$(jq -r '.password // empty' "$DEPOT/request.json" 2>/dev/null)
      saisi=$(jq -r 'if .saisi == true then 1 else 0 end' "$DEPOT/request.json" 2>/dev/null)
      rm -f "$DEPOT/request.json" "$RUN/status.txt"
      [ -n "$ssid" ] || continue
      arreter_ap
      if connecter_client "$ssid" "$psk" "$saisi"; then succes "$ssid"; return 0; fi
      printf 'echec:%s\n' "$ssid" > "$RUN/status.txt"
      ouvrir_ap || { succes; return 0; }
      debut=$(date +%s)
      continue
    fi

    if [ "$FORCE" = 0 ] && cable_connecte; then
      log "Câble branché : fermeture du point d'accès."
      arreter_ap
      succes
      return 0
    fi

    maintenant=$(date +%s)
    derniere=$(stat -c %Y "$DEPOT/activite" 2>/dev/null || echo 0)
    if (( maintenant - debut >= REESSAI && maintenant - derniere >= CALME )); then
      if reessayer_connu; then
        log "✅ Réseau retrouvé."
        succes "$(nmcli -g 802-11-wireless.ssid connection show "$CLIENT_CON" 2>/dev/null)"
        return 0
      fi
      debut=$(date +%s)
    fi
  done
}

# --- En marche : attend une longue coupure (étape 6) ---------------------------------
# Une coupure courte ne change rien à l'écran : NetworkManager se reconnecte tout seul.
attendre_coupure() {
  local vu
  vu=$(cut -d. -f1 /proc/uptime)   # et non l'heure, corrigée par Internet après le démarrage
  while true; do
    sleep "$SURVEILLANCE"
    if connecte; then vu=$(cut -d. -f1 /proc/uptime)
    elif (( $(cut -d. -f1 /proc/uptime) - vu >= COUPURE )); then return 0; fi
  done
}

# --- 1. Une connexion arrive-t-elle toute seule ? -----------------------------------
if [ "$FORCE" = 1 ]; then
  log "Mode test (--force) : point d'accès ouvert même avec le câble branché."
  installer_wifi
  exit
fi

attente=$ATTENTE
if ! wifi_enregistre; then
  attente=$ATTENTE_SANS_WIFI
  log "Aucun Wi-Fi enregistré : point d'accès dans ${attente} s (sauf câble branché)."
fi
log "Attente d'une connexion (câble ou Wi-Fi connu), ${attente} s au plus..."
trouve=0
for _ in $(seq 1 "$attente"); do
  if connecte; then trouve=1; break; fi
  sleep 1
done
if [ "$trouve" = 1 ]; then
  log "Déjà connecté, rien à faire."
  etat connecte
else
  installer_wifi || exit 1
fi

while true; do
  attendre_coupure
  RESEAU_PERDU=$(nmcli -g 802-11-wireless.ssid connection show "$CLIENT_CON" 2>/dev/null)
  log "Plus de réseau depuis $((COUPURE / 60)) minutes : réouverture du point d'accès."
  installer_wifi || exit 1
done
