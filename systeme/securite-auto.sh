#!/bin/bash
# =============================================================================
#  securite-auto.sh : correctifs de sécurité automatiques du système (Linux).
#
#  Lancé par try.sh à l'installation ; peut être relancé à la main sur un
#  miroir déjà installé (idempotent) :   sudo bash securite-auto.sh
#
#  Ce que fait le script :
#    1. installe unattended-upgrades ;
#    2. le limite aux CORRECTIFS DE SÉCURITÉ de Debian (et aux mises à jour de
#       Node.js du dépôt NodeSource, sans changer de version majeure) : pas de
#       nouvelles versions du système, pour ne pas risquer de casser l'affichage ;
#    3. installe ces correctifs la nuit, vers 1 h 30, avant la fenêtre des
#       mises à jour du logiciel du miroir (MMS, 3 h - 5 h) ;
#    4. redémarre le miroir à 2 h 30, seulement si un correctif l'exige
#       (noyau, bibliothèque système), et MagicMirror seul après une mise à
#       jour de Node.js.
#
#  Noyau, firmware et bureau (dépôt Raspberry Pi) : PAS mis à jour par défaut.
#  Ce dépôt n'a pas de canal « sécurité » à part, tout y passerait. À essayer
#  d'abord sur un miroir de test :   sudo bash securite-auto.sh --avec-noyau
#  (relancer sans l'option pour revenir au réglage par défaut).
#
#  Ces correctifs ne dépendent pas de l'abonnement : ce sont des correctifs du
#  système, pas de nouvelles fonctions (CGV de la boutique, art. 7).
#  Journal : /var/log/unattended-upgrades/unattended-upgrades.log
# =============================================================================
set -euo pipefail

if [ "$(id -u)" -ne 0 ]; then
  echo "À lancer en root : sudo bash $0" >&2
  exit 1
fi

RASPBERRY=""
case "${1:-}" in
  --avec-noyau) RASPBERRY='        "site=archive.raspberrypi.com";' ;;
  "") ;;
  *) echo "Usage : sudo bash $0 [--avec-noyau]" >&2; exit 1 ;;
esac

APT=(apt-get -y -o DPkg::Lock::Timeout=600 -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold)

echo "  Installation de unattended-upgrades..."
DEBIAN_FRONTEND=noninteractive "${APT[@]}" install unattended-upgrades

# Origines autorisées et redémarrage. Fichier à nous (52-…), lu après le
# 50unattended-upgrades du paquet : nos réglages l'emportent.
# NodeSource et Raspberry Pi sont reconnus par leur adresse (site=) : NodeSource
# annonce « o=. nodistro », un nom d'origine ne correspondait à rien et Node.js
# n'était jamais mis à jour. Vérifier : unattended-upgrade --dry-run --debug
{ cat <<'EOF'
// Symira (MM, config/securite-auto.sh) : correctifs de sécurité seulement.
#clear Unattended-Upgrade::Origins-Pattern;
Unattended-Upgrade::Origins-Pattern {
        "origin=Debian,codename=${distro_codename}-security,label=Debian-Security";
        "origin=Debian,codename=${distro_codename},label=Debian-Security";
        "site=deb.nodesource.com";
EOF
[ -z "$RASPBERRY" ] || echo "$RASPBERRY"
cat <<'EOF'
};
Unattended-Upgrade::Remove-Unused-Kernel-Packages "true";
Unattended-Upgrade::Remove-Unused-Dependencies "true";
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-WithUsers "true";
Unattended-Upgrade::Automatic-Reboot-Time "02:30";
Unattended-Upgrade::MinimalSteps "true";
EOF
} > /etc/apt/apt.conf.d/52symira-unattended-upgrades

# Mise à jour de la liste des paquets et passage d'unattended-upgrades chaque jour.
cat > /etc/apt/apt.conf.d/20auto-upgrades <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
APT::Periodic::AutocleanInterval "7";
EOF

# Heure : téléchargement de la liste vers minuit, installation vers 1 h 30 (au
# plus 30 min de hasard, pour ne pas charger les serveurs tous en même temps).
install -d /etc/systemd/system/apt-daily.timer.d /etc/systemd/system/apt-daily-upgrade.timer.d
cat > /etc/systemd/system/apt-daily.timer.d/symira.conf <<'EOF'
[Timer]
OnCalendar=
OnCalendar=*-*-* 00:00
RandomizedDelaySec=60m
Persistent=true
EOF
cat > /etc/systemd/system/apt-daily-upgrade.timer.d/symira.conf <<'EOF'
[Timer]
OnCalendar=
OnCalendar=*-*-* 01:30
RandomizedDelaySec=30m
Persistent=true
EOF

# Node.js mis à jour : le serveur MagicMirror garde l'ancienne version en mémoire
# jusqu'à son redémarrage. Relancé seulement dans ce cas (fichier remplacé).
install -d /usr/local/lib/miroir /etc/systemd/system/apt-daily-upgrade.service.d
cat > /usr/local/lib/miroir/relance-node.sh <<'EOF'
#!/bin/bash
# Installé par securite-auto.sh (MM), lancé après les correctifs de la nuit.
pid=$(systemctl show -p MainPID --value magicmirror-server.service 2>/dev/null)
[ "${pid:-0}" -gt 0 ] || exit 0
case "$(readlink "/proc/$pid/exe")" in
  *" (deleted)") echo "Node.js mis à jour : relance de MagicMirror"
                 systemctl restart magicmirror-server.service ;;
esac
EOF
chmod 755 /usr/local/lib/miroir/relance-node.sh
cat > /etc/systemd/system/apt-daily-upgrade.service.d/symira.conf <<'EOF'
[Service]
ExecStartPost=-/usr/local/lib/miroir/relance-node.sh
EOF
systemctl daemon-reload
systemctl enable --now apt-daily.timer apt-daily-upgrade.timer

echo "  Correctifs de sécurité automatiques : actifs (installation vers 1 h 30, redémarrage à 2 h 30 si nécessaire)$([ -z "$RASPBERRY" ] || echo ', noyau et firmware compris')."
