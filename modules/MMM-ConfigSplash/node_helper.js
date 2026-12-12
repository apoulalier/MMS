/*
 * MMM-ConfigSplash, côté serveur : suit l'état du réseau écrit par wifi-setup.sh
 * (dépôt mm) dans /run/miroir-wifi/etat.json, et le transmet à l'écran.
 *
 * Sans ce fichier (miroir sans wifi-setup.sh, ou réglage du réseau terminé depuis
 * longtemps), rien ne change : l'écran se comporte comme avant.
 */
const fs = require("node:fs");
const NodeHelper = require("node_helper");

module.exports = NodeHelper.create({
	start () {
		this.timer = null;
		this.dernier = "";
	},

	socketNotificationReceived (notification, payload) {
		if (notification !== "MIROIR_SUIVRE") return;
		this.etatFile = payload.etatFile;
		this.qrFile = payload.qrFile;
		// Une page qui (re)démarre reçoit tout de suite l'état courant.
		this.lire(true);
		if (!this.timer) this.timer = setInterval(() => this.lire(false), 1000);
	},

	lire (forcer) {
		let etat = null;
		try {
			etat = JSON.parse(fs.readFileSync(this.etatFile, "utf8"));
		} catch {
			etat = null; // pas encore écrit, ou absent sur ce miroir
		}
		// Le QR code du point d'accès : SVG produit par qrencode, envoyé en base64
		// (l'écran l'affiche dans une <img>, sans l'insérer dans la page).
		let qr = null;
		if (etat && etat.phase === "point-acces") {
			try {
				qr = fs.readFileSync(this.qrFile).toString("base64");
			} catch {
				qr = null;
			}
		}
		const message = { etat, qr };
		const cle = JSON.stringify(message);
		if (forcer || cle !== this.dernier) {
			this.dernier = cle;
			this.sendSocketNotification("MIROIR_ETAT", message);
		}
	}
});
