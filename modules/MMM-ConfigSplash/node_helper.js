/*
 * MMM-ConfigSplash, côté serveur : suit deux fichiers d'état et les transmet à l'écran.
 *
 * - /run/miroir-wifi/etat.json, écrit par wifi-setup.sh (dépôt mm) : étape 1, connexion au réseau ;
 * - config/miroir-etat.json, écrit par getconfigmm.sh (dépôt Config) à chaque passage : étapes 2
 *   (activation : le miroir n'est rattaché à aucun compte) et 3 (configuration : aucun réglage
 *   enregistré, le miroir tourne sur « Ma première config »).
 *
 * - config/mm-update-etat.json, écrit par mm-update.sh : mise à jour du logiciel en cours ;
 * - VERSION, à la racine du dépôt : version de MMS, affichée en petit sur l'écran de chargement (et en bas à
 *   droite, en permanence, quand le serveur Config n'est pas celui de production) ;
 * - connexion Internet : vérifiée toutes les 30 s (NetworkManager, sinon une résolution DNS), pour l'indicateur
 *   « Pas de connexion Internet » ;
 * - écran éteint et rallumé aux heures choisies dans Config (ecran.js), page ouverte ou non.
 *
 * Sans ces fichiers (miroir sans wifi-setup.sh, ancien serveur...), rien ne change : l'écran se
 * comporte comme avant.
 */
const fs = require("node:fs");
const path = require("node:path");
const { execFile } = require("node:child_process");
const dns = require("node:dns");
const NodeHelper = require("node_helper");
const { Ecran } = require("./ecran");

module.exports = NodeHelper.create({
	start () {
		this.timer = null;
		this.dernier = "";
		this.qrCache = new Map(); // adresse -> SVG en base64 (null pendant la création)
		this.internet = true; // supposée présente tant qu'aucune vérification n'a échoué
		this.echecsInternet = 0;
		this.ecran = new Ecran();
		this.timerEcran = setInterval(() => this.verifierEcran(), 30000);
	},

	stop () {
		clearInterval(this.timerEcran);
	},

	verifierEcran () {
		const miroir = this.lireJson(this.miroirFile || path.resolve(this.path, "../../config/miroir-etat.json"));
		return this.ecran.verifier(miroir, this.lireJson(this.etatFile || "/run/miroir-wifi/etat.json"));
	},

	// Connexion Internet : NetworkManager (« full » = Internet joignable) ; sans nmcli, une résolution DNS.
	// Hors ligne seulement après 2 échecs de suite (1 minute), pour ne pas clignoter sur une coupure brève.
	verifierInternet () {
		const resultat = (ok) => {
			this.echecsInternet = ok ? 0 : this.echecsInternet + 1;
			this.internet = ok || this.echecsInternet < 2;
		};
		execFile("nmcli", ["-t", "networking", "connectivity", "check"], { timeout: 15000 }, (err, sortie) => {
			if (!err) return resultat(String(sortie).trim() === "full");
			dns.resolve("deb.debian.org", (errDns) => resultat(!errDns));
		});
	},

	socketNotificationReceived (notification, payload) {
		if (notification !== "MIROIR_SUIVRE") return;
		this.etatFile = payload.etatFile;
		this.qrFile = payload.qrFile;
		this.miroirFile = payload.miroirFile || path.resolve(this.path, "../../config/miroir-etat.json");
		this.majFile = path.resolve(this.path, "../../config/mm-update-etat.json");
		this.version = this.lireVersion();
		// Une page qui (re)démarre reçoit tout de suite l'état courant.
		this.lire(true);
		if (!this.timer) this.timer = setInterval(() => this.lire(false), 1000);
		if (!this.timerInternet) {
			this.verifierInternet();
			this.timerInternet = setInterval(() => this.verifierInternet(), 30000);
		}
	},

	// Version de MMS (fichier VERSION à la racine du dépôt), lue une fois : elle ne change qu'au redémarrage.
	lireVersion () {
		try {
			const v = fs.readFileSync(path.resolve(this.path, "../../VERSION"), "utf8").trim();
			return (/^\d+\.\d+\.\d+(-rc\.\d+)?$/).test(v) ? v : null;
		} catch {
			return null;
		}
	},

	// Mise à jour du logiciel en cours (mm-update.sh) : version visée, pour l'écran « Mise à jour du miroir ».
	majDe (brut) {
		if (!brut || brut.status !== "en_cours" || typeof brut.target !== "string") return null;
		// Mise à jour interrompue (coupure de courant…) : au-delà de 45 min, on n'affiche plus « Mise à jour du miroir ».
		const debut = Date.parse(brut.at);
		if (!Number.isNaN(debut) && Date.now() - debut > 45 * 60 * 1000) return null;
		return (/^v\d+\.\d+\.\d+(-rc\.\d+)?$/).test(brut.target) ? { target: brut.target } : null;
	},

	lireJson (fichier) {
		try {
			return JSON.parse(fs.readFileSync(fichier, "utf8"));
		} catch {
			return null; // pas encore écrit, ou absent sur ce miroir
		}
	},

	// QR code d'une adresse, produit par qrencode (installé par try.sh) et gardé en mémoire.
	// Le premier appel lance la création et renvoie null : l'écran le reçoit au passage suivant.
	qrDe (adresse) {
		if (typeof adresse !== "string" || !(/^https?:\/\/\S+$/).test(adresse)) return null;
		if (this.qrCache.has(adresse)) return this.qrCache.get(adresse);
		this.qrCache.set(adresse, null);
		execFile("qrencode", ["-t", "SVG", "-m", "1", "-o", "-", adresse], { timeout: 5000 }, (err, svg) => {
			if (err) {
				console.warn(`[MMM-ConfigSplash] QR code impossible (qrencode) : ${err.message}`);
				return; // reste null : pas de QR code, le texte suffit
			}
			this.qrCache.set(adresse, Buffer.from(svg).toString("base64"));
		});
		return null;
	},

	// Garde seulement ce dont l'écran a besoin, avec des types sûrs.
	miroirDe (brut) {
		if (!brut || typeof brut !== "object") return null;
		const texte = (v) => (typeof v === "string" && v.length < 500 ? v : null);
		return {
			claimed: brut.claimed !== false,
			configured: brut.configured !== false,
			serial: texte(brut.serial),
			activationUrl: texte(brut.activationUrl),
			configUrl: texte(brut.configUrl),
			environment: ["dev", "preprod", "production"].includes(brut.environment) ? brut.environment : null
		};
	},

	lire (forcer) {
		const etat = this.lireJson(this.etatFile);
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
		const miroir = this.miroirDe(this.lireJson(this.miroirFile));
		const qrActivation = miroir && !miroir.claimed ? this.qrDe(miroir.activationUrl) : null;
		const qrConfig = miroir && miroir.claimed && !miroir.configured ? this.qrDe(miroir.configUrl) : null;
		const maj = this.majDe(this.lireJson(this.majFile));
		const message = { etat, qr, miroir, qrActivation, qrConfig, version: this.version, maj, internet: this.internet };
		const cle = JSON.stringify(message);
		if (forcer || cle !== this.dernier) {
			this.dernier = cle;
			this.sendSocketNotification("MIROIR_ETAT", message);
		}
	}
});
