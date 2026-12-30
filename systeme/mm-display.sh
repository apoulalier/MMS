#!/bin/bash
# Lance la fenêtre MagicMirror (Electron) dans la session graphique de mm.
# Utilisé par magicmirror-display.service (surcharge installée par try.sh).
# Raspberry Pi OS Trixie utilise Wayland (labwc), les anciennes versions X11 :
# on attend la session et on choisit tout seul.

XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
export XDG_RUNTIME_DIR
unset DISPLAY WAYLAND_DISPLAY   # le service fixe DISPLAY=:0 : on décide nous-mêmes

for _ in $(seq 1 120); do
  for w in wayland-0 wayland-1; do
    if [ -S "$XDG_RUNTIME_DIR/$w" ]; then
      export WAYLAND_DISPLAY=$w
      unset DISPLAY
      break 2
    fi
  done
  if [ -S /tmp/.X11-unix/X0 ]; then
    export DISPLAY=:0
    break
  fi
  sleep 2
done

if [ -z "${WAYLAND_DISPLAY:-}" ] && [ -z "${DISPLAY:-}" ]; then
  echo "Aucune session graphique trouvée (Wayland ou X11)." >&2
  exit 1
fi

echo "Session graphique : ${WAYLAND_DISPLAY:-$DISPLAY}"
cd /home/mm/MagicMirror || exit 1
# clientonly refuse « localhost », 127.0.0.1 et ::1 (il croit alors qu'il n'a rien à
# faire). mm-server est un nom local (/etc/hosts, ajouté par try.sh) pour 127.0.0.1 :
# toujours IPv4, quelle que soit la façon dont le Pi résout « localhost ».
exec /usr/bin/node clientonly --address mm-server --port 8080
