#!/bin/bash
# =============================================================================
#  compte-atelier.sh : sépare le compte d'administration du compte du miroir.
#
#  - « atelier » : compte pour la maintenance par SSH (même clé), sudo complet ;
#  - « mm » : fait tourner le miroir. Ses modules lisent des contenus venus
#    d'Internet : il ne garde que les commandes sudo dont le miroir a besoin.
#
#  Lancé par try.sh à l'installation. À la main, sur un miroir déjà installé
#  (idempotent) :   sudo bash compte-atelier.sh
#  Vérifier la connexion « ssh atelier@… » AVANT de fermer la session en cours.
# =============================================================================

set -euo pipefail

MM_USER=mm
ADMIN_USER=atelier
MM_KEYS=/home/$MM_USER/.ssh/authorized_keys
ADMIN_KEYS=/home/$ADMIN_USER/.ssh/authorized_keys

if [ "$(id -u)" -ne 0 ]; then echo "❌ À lancer avec sudo : sudo bash $0"; exit 1; fi
if [ ! -s "$MM_KEYS" ] && [ ! -s "$ADMIN_KEYS" ]; then
  echo "❌ Aucune clé SSH pour $MM_USER ni $ADMIN_USER : rien n'est changé (le miroir n'aurait plus d'administrateur)."
  exit 1
fi

# Installe un fichier sudoers seulement s'il est valable : un fichier invalide bloquerait tout sudo.
installer_sudoers() {
  local tmp; tmp=$(mktemp)
  cat > "$tmp"
  visudo -cqf "$tmp" || { echo "❌ Règles sudo invalides pour $1, rien n'est changé."; rm -f "$tmp"; exit 1; }
  install -m 440 -o root -g root "$tmp" "/etc/sudoers.d/$1"
  rm -f "$tmp"
}

# --- 1. Compte atelier ---------------------------------------------------------
# Pas de mot de passe : connexion par clé uniquement.
id "$ADMIN_USER" > /dev/null 2>&1 || useradd -m -s /bin/bash "$ADMIN_USER"
if [ ! -s "$ADMIN_KEYS" ]; then
  install -d -m 700 -o "$ADMIN_USER" -g "$ADMIN_USER" "/home/$ADMIN_USER/.ssh"
  install -m 600 -o "$ADMIN_USER" -g "$ADMIN_USER" "$MM_KEYS" "$ADMIN_KEYS"
fi
if getent group systemd-journal > /dev/null; then usermod -aG systemd-journal "$ADMIN_USER"; fi
installer_sudoers 010_atelier <<REGLES
# Installé par compte-atelier.sh : maintenance.
$ADMIN_USER ALL=(ALL) NOPASSWD: ALL
REGLES

# --- 2. Compte mm ----------------------------------------------------------------
# Redémarrages : getconfigmm.sh et mm-update.sh (MMS). Police emoji : mm-install.sh (MMS), arguments exacts.
# Prise HDMI : écran éteint la nuit (MMM-ConfigSplash, MMS), un chemin exact par prise possible, sans joker.
PRISES=""
for carte in 0 1 2; do
  for prise in 1 2; do PRISES+=", /usr/bin/tee /sys/class/drm/card$carte-HDMI-A-$prise/status"; done
done
installer_sudoers 010_mm-nopasswd <<REGLES
# Installé par compte-atelier.sh : seules commandes permises au miroir.
Cmnd_Alias MIROIR = /usr/bin/true, \\
  /usr/bin/systemctl restart magicmirror-server.service, \\
  /usr/bin/systemctl restart magicmirror-display.service, \\
  /usr/bin/systemctl restart magicmirror.service, \\
  /usr/bin/timeout 300 apt-get update -q, \\
  /usr/bin/timeout 300 apt-get install -y -q fonts-noto-color-emoji$PRISES
$MM_USER ALL=(root) NOPASSWD: MIROIR
REGLES

# Raspberry Pi OS donne aussi tous les droits à son premier utilisateur (010_pi-nopasswd, 90-cloud-init-users) et le met
# dans le groupe sudo.
for f in /etc/sudoers.d/*; do
  case "$f" in */010_mm-nopasswd | */010_atelier | */README) continue ;; esac
  [ -f "$f" ] || continue
  if grep -qE "^[[:space:]]*(pi|$MM_USER)[[:space:]]" "$f"; then
    sed -i -E "s/^([[:space:]]*(pi|$MM_USER)[[:space:]])/# compte-atelier.sh : \1/" "$f"
    echo "  règle retirée dans $f"
  fi
done
visudo -cq
if grep -qw sudo <<< "$(id -nG "$MM_USER")"; then gpasswd -d "$MM_USER" sudo > /dev/null; fi

echo "  $MM_USER :"
sudo -l -U "$MM_USER" | grep -E 'NOPASSWD|/usr' | sed 's/^/  /'
echo "✅ Maintenance : ssh $ADMIN_USER@$(hostname).local (clé : $(ssh-keygen -l -f "$ADMIN_KEYS" | awk '{print $2}' | paste -sd' '))"
