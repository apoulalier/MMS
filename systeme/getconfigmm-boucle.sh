#!/bin/bash
# =============================================================================
#  getconfigmm-boucle.sh : lance getconfigmm.sh en boucle, au rythme donné par
#  Config (installé par try.sh, lancé par getconfigmm.service, utilisateur mm).
#
#  À chaque passage, getconfigmm.sh range dans $RUNTIME_DIRECTORY/intervalle le
#  nombre de secondes demandé par Config (1 min par défaut, réglable dans
#  Administration → Miroirs). Sans valeur lisible : 60 s.
#  Journal : journalctl -u getconfigmm
# =============================================================================

MM_DIR="${MM_DIR:-/home/mm/MagicMirror}"
SCRIPT="$MM_DIR/config/getconfigmm.sh"
ETAT="${MM_STATE_DIR:-${RUNTIME_DIRECTORY:-/run/getconfigmm}}"
# Durée maximum d'un passage : une mise à jour du logiciel (npm sur le Pi) peut être longue.
DUREE_MAX="${GETCONFIGMM_TIMEOUT:-3600}"

while true; do
    debut=$(date +%s)
    # Même verrou que les lancements à la main : jamais deux passages en même temps.
    flock -n /tmp/getconfigmm.lock timeout "$DUREE_MAX" "$SCRIPT"
    code=$?
    [ "$code" -eq 124 ] && echo "<4>getconfigmm.sh arrêté au bout de $DUREE_MAX s" >&2

    intervalle=$(cat "$ETAT/intervalle" 2> /dev/null)
    if ! [[ "$intervalle" =~ ^[0-9]+$ ]] || [ "$intervalle" -lt 30 ] || [ "$intervalle" -gt 900 ]; then
        intervalle=60
    fi
    # Le temps du passage compte dans l'intervalle ; un peu de hasard (0 à 4 s)
    # évite que tous les miroirs appellent Config à la même seconde.
    attente=$((intervalle - ($(date +%s) - debut) + RANDOM % 5))
    [ "$attente" -lt 5 ] && attente=5
    sleep "$attente"
done
