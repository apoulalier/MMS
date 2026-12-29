/* global Module, Log, io, config, variablesApparence, feuillesPolice */

/*
 * MMM-ConfigSplash
 * Affiche un écran propre pendant le chargement du miroir et pendant le redémarrage
 * du serveur (par exemple quand getconfigmm.sh applique une nouvelle configuration).
 *
 * - Au chargement : l'écran #mm-splash défini dans index.html (« Chargement… »)
 *   reste affiché jusqu'à ce que tous les modules soient prêts, puis s'efface en fondu.
 * - Quand le serveur s'arrête : la page affiche « Mise à jour de la configuration »
 *   au lieu de rester figée, puis se recharge d'elle-même quand le serveur revient.
 * - Étape 1 sur 3 (connexion au réseau) : tant que wifi-setup.sh (dépôt mm) cherche le réseau
 *   ou attend que le client choisisse son Wi-Fi, l'écran l'explique, avec le QR code du
 *   point d'accès « Miroir-<PI_ID> ». L'état vient de node_helper.js.
 * - Étape 2 sur 3 (activation) : tant que le miroir n'est rattaché à aucun compte, l'écran reste
 *   affiché avec le QR code de la page d'activation de la boutique. C'est l'écran qui dit au
 *   vendeur que la préparation est finie (le miroir peut être emballé).
 * - Étape 3 sur 3 (configuration) : le miroir est rattaché mais tourne encore sur « Ma première
 *   config » (aucun réglage enregistré) : la configuration s'affiche, avec un bandeau en bas et le
 *   QR code du site de configuration. Le bandeau disparaît quand la vraie configuration arrive.
 *
 * - Version : la version de MMS (fichier VERSION) s'affiche en petit en bas de l'écran de chargement.
 *   Pendant une mise à jour du logiciel (mm-update.sh, demandée depuis Config), l'écran dit
 *   « Mise à jour du miroir » au lieu de « Mise à jour de la configuration ».
 *
 * - Hors production (serveur Config de préproduction ou de développement) : la version reste affichée
 *   en blanc, en bas à droite.
 * - Sans connexion Internet (vérifiée côté serveur toutes les 30 s) : « Pas de connexion Internet »
 *   en bas à gauche, jusqu'au retour de la connexion.
 *
 * - Apparence choisie dans Config (police, taille du texte, couleur des titres, marge, espace entre les modules) : voir apparence.js.
 *
 * Ce module n'a pas de position : il ne prend aucune place à l'écran.
 */
Module.register("MMM-ConfigSplash", {
	defaults: {
		loadingText: "Démarrage en cours…",
		updatingText: "Mise à jour de la configuration",
		subText: "Votre miroir revient dans un instant",
		softwareUpdatingText: "Mise à jour du miroir",
		softwareSubText: "Votre miroir revient dans quelques minutes",
		// Délai entre le retour du serveur et le rechargement de la page. Les node_helpers sont branchés
		// avant que le serveur ne traite la première connexion : une petite marge suffit.
		reloadDelay: 300,
		fadeDuration: 800,
		// Pendant un redémarrage, on réessaie de joindre le serveur toutes les 0,5 s au plus
		// (socket.io espace sinon ses tentatives jusqu'à 5 s).
		reconnectDelayMax: 500,
		// État du réseau écrit par wifi-setup.sh (dépôt mm)
		etatFile: "/run/miroir-wifi/etat.json",
		qrFile: "/run/miroir-wifi/wifi-qr.svg",
		totalSteps: 3, // 1 Connexion au réseau, 2 Activation, 3 Configuration
		// true uniquement dans config/premiere-config.js : repère de la configuration de départ
		// (affiche l'étape 3 même si l'état du serveur n'est pas encore connu).
		premiereConfig: false,
		// Choix de la section « Apparence » de Config : { police, taille, accent, marge, espace } (voir apparence.js)
		apparence: {}
	},

	getScripts () {
		return [this.file("apparence.js")];
	},

	getStyles () {
		return feuillesPolice(this.config.apparence);
	},

	// Phases de la connexion au réseau pendant lesquelles l'écran reste affiché.
	// « demarrage » : connecté, MagicMirror redémarre ; l'écran reste le même pendant ce temps.
	PHASES_RESEAU: ["recherche", "point-acces", "connexion", "demarrage", "erreur"],

	start () {
		for (const [nom, valeur] of Object.entries(variablesApparence(this.config.apparence))) {
			document.documentElement.style.setProperty(nom, valeur);
		}
		window.mmSplashManaged = true; // désactive le filet de sécurité d'index.html
		this.serverLost = false;
		this.modulesReady = false;
		this.reseauActif = false;
		this.activationActive = false;
		this.watchServer();
		this.sendSocketNotification("MIROIR_SUIVRE", { etatFile: this.config.etatFile, qrFile: this.config.qrFile });
	},

	notificationReceived (notification) {
		if (notification === "DOM_OBJECTS_CREATED") {
			this.modulesReady = true;
			if (!this.etapeBloquante()) this.hideSplash();
		}
	},

	// Un écran d'étape (1 réseau, 2 activation) reste affiché par-dessus le miroir.
	etapeBloquante () {
		return this.reseauActif || this.activationActive;
	},

	socketNotificationReceived (notification, payload) {
		if (notification !== "MIROIR_ETAT" || this.serverLost) return;
		this.majLogiciel = payload.maj || null;
		this.afficherVersion(payload.version);
		this.afficherVersionCoin(payload.version, payload.miroir);
		this.afficherInternet(payload.internet !== false);
		const etat = payload.etat;
		const miroir = payload.miroir;
		// Étape 1 : la connexion au réseau passe avant tout le reste.
		if (etat && this.PHASES_RESEAU.includes(etat.phase)) {
			this.reseauActif = true;
			this.activationActive = false;
			this.cacherBandeau();
			this.showReseau(etat, payload.qr);
			return;
		}
		// Étape 2 : miroir rattaché à aucun compte.
		if (miroir && miroir.claimed === false) {
			this.reseauActif = false;
			this.activationActive = true;
			this.cacherBandeau();
			this.showActivation(miroir, payload.qrActivation);
			return;
		}
		if (this.etapeBloquante()) {
			// Étape réglée : retour à l'écran habituel.
			this.reseauActif = false;
			this.activationActive = false;
			if (this.modulesReady) this.hideSplash();
			else this.showSplash(this.config.loadingText, "");
		}
		// Étape 3 : rattaché, mais aucun réglage enregistré (« Ma première config »).
		const premiere = miroir ? miroir.configured === false : this.config.premiereConfig;
		if (premiere) this.showBandeau(miroir, payload.qrConfig);
		else this.cacherBandeau();
	},

	// Version de MMS, en petit en bas de l'écran de chargement (rien si elle est inconnue).
	afficherVersion (version) {
		if (typeof version !== "string") return;
		const el = this.splash();
		let v = el.querySelector(".mm-splash-version");
		if (!v) {
			v = document.createElement("div");
			v.className = "mm-splash-version";
			el.appendChild(v);
		}
		v.textContent = `Version ${version}`;
		try {
			sessionStorage.setItem("mmVersion", version);
		} catch {
			// rien : la version s'affichera au prochain état reçu
		}
	},

	// Hors production : version en permanence en bas à droite (repère pour les tests en préproduction).
	afficherVersionCoin (version, miroir) {
		const visible = typeof version === "string" && miroir && miroir.environment && miroir.environment !== "production";
		let el = document.getElementById("mm-version-coin");
		if (!visible) {
			if (el) el.remove();
			return;
		}
		if (!el) {
			el = document.createElement("div");
			el.id = "mm-version-coin";
			document.body.appendChild(el);
		}
		el.textContent = `v${version}${miroir.environment === "preprod" ? " · préprod" : " · dev"}`;
	},

	// « Pas de connexion Internet » en bas à gauche, seulement quand la connexion manque.
	afficherInternet (connecte) {
		let el = document.getElementById("mm-internet");
		if (connecte) {
			if (el) el.remove();
			return;
		}
		if (!el) {
			el = document.createElement("div");
			el.id = "mm-internet";
			el.innerHTML = "<span class=\"fa fa-wifi\" aria-hidden=\"true\"></span> ";
			el.appendChild(document.createTextNode("Pas de connexion Internet"));
			document.body.appendChild(el);
		}
	},

	// Crée l'écran s'il n'existe pas déjà dans index.html, avec les éléments des étapes.
	splash () {
		let el = document.getElementById("mm-splash");
		if (!el) {
			el = document.createElement("div");
			el.id = "mm-splash";
			el.innerHTML = "<div class=\"mm-splash-title\"></div><div class=\"mm-splash-sub\"></div><div class=\"mm-splash-dots\"><span></span><span></span><span></span></div>";
			document.body.appendChild(el);
		}
		if (!el.querySelector(".mm-splash-qr")) {
			const qr = document.createElement("img");
			qr.className = "mm-splash-qr";
			qr.alt = "";
			const lignes = document.createElement("ol");
			lignes.className = "mm-splash-lignes";
			const alerte = document.createElement("div");
			alerte.className = "mm-splash-alerte";
			el.querySelector(".mm-splash-sub").after(alerte, qr, lignes);
		}
		if (!el.querySelector(".mm-splash-etape")) {
			const etape = document.createElement("div");
			etape.className = "mm-splash-etape";
			el.appendChild(etape);
		}
		el.style.transitionDuration = `${this.config.fadeDuration}ms`;
		return el;
	},

	// Remet l'écran dans sa forme simple (titre, sous-titre, points).
	resetEtape (el) {
		el.classList.remove("mm-splash-reseau", "mm-splash-maj", "mm-splash-demarrage");
		const logo = el.querySelector(".mm-splash-logo");
		if (logo && logo.dataset.logo) logo.src = logo.dataset.logo;
		el.querySelector(".mm-splash-qr").removeAttribute("src");
		el.querySelector(".mm-splash-lignes").replaceChildren();
		el.querySelector(".mm-splash-alerte").textContent = "";
		el.querySelector(".mm-splash-etape").textContent = "";
	},

	// Démarrage : même écran que l'écran de démarrage du Pi et le fond du bureau,
	// sans numéro d'étape (il prêtait à confusion).
	etapeDemarrage () {
		return "";
	},

	// maj : écran « Mise à jour de la configuration » (avec les points animés).
	showSplash (title, sub, maj) {
		const el = this.splash();
		this.resetEtape(el);
		el.querySelector(".mm-splash-title").textContent = title;
		el.querySelector(".mm-splash-sub").textContent = sub || "";
		if (maj) el.classList.add("mm-splash-maj");
		else {
			el.classList.add("mm-splash-demarrage");
			el.querySelector(".mm-splash-etape").textContent = this.etapeDemarrage();
		}
		el.classList.remove("mm-splash-fontwait", "mm-splash-hidden");
	},

	hideSplash () {
		const el = this.splash();
		el.classList.add("mm-splash-hidden");
		// Après le fondu, l'écran reprend son texte de chargement.
		setTimeout(() => {
			if (!el.classList.contains("mm-splash-hidden")) return;
			this.resetEtape(el);
			el.querySelector(".mm-splash-title").textContent = this.config.loadingText;
			el.querySelector(".mm-splash-sub").textContent = "";
			el.querySelector(".mm-splash-etape").textContent = this.etapeDemarrage();
			el.classList.add("mm-splash-demarrage");
		}, this.config.fadeDuration);
	},

	// Étape 1 sur 3 : connexion au réseau. Textes fixes, rien ne clignote.
	showReseau (etat, qr) {
		const el = this.splash();
		this.resetEtape(el);
		el.classList.add("mm-splash-reseau");
		// Même symbole qu'à l'étape 1 (écran de démarrage)
		const logo = el.querySelector(".mm-splash-logo");
		if (logo) {
			if (!logo.dataset.logo) logo.dataset.logo = logo.getAttribute("src");
			logo.src = this.file("symira-symbole.svg");
		}
		const ssidAp = etat.ssidAp || "Miroir";
		const portail = etat.portail || "http://10.42.0.1";
		let titre = "";
		let sous = "";
		let lignes = [];
		let alerte = "";

		switch (etat.phase) {
			case "recherche":
				titre = "Connexion au réseau…";
				sous = "Recherche d'un Wi-Fi déjà connu";
				break;
			case "point-acces":
				titre = "Connectez votre miroir à votre Wi-Fi";
				// Mot de passe : point d'accès protégé (MM 1.8.0). Tiré au hasard, il n'est écrit qu'ici et dans le QR code.
				lignes = [
					`Scannez ce code avec votre téléphone, ou rejoignez le Wi-Fi «\u00a0${ssidAp}\u00a0»${etat.motDePasse ? ` avec le mot de passe «\u00a0${etat.motDePasse}\u00a0»` : ""}.`,
					`Sur la page qui s'ouvre, choisissez votre Wi-Fi (sinon : ${portail}).`
				];
				if (etat.echec) alerte = `La connexion à «\u00a0${etat.echec}\u00a0» a échoué : vérifiez le mot de passe et réessayez.`;
				else if (etat.perdu) alerte = `Le Wi-Fi «\u00a0${etat.perdu}\u00a0» ne répond plus. S'il revient, le miroir s'y reconnecte tout seul.`;
				break;
			case "connexion":
				titre = `Connexion à «\u00a0${etat.ssid || "votre Wi-Fi"}\u00a0» en cours…`;
				break;
			case "demarrage":
				titre = etat.ssid ? `Connecté à «\u00a0${etat.ssid}\u00a0»` : "Connecté au réseau";
				sous = "Votre miroir démarre…";
				break;
			default: // erreur
				titre = "Le Wi-Fi du miroir ne démarre pas";
				sous = "Branchez un câble réseau, ou contactez l'Atelier en indiquant l'étape ci-dessous";
		}

		el.querySelector(".mm-splash-title").textContent = titre;
		el.querySelector(".mm-splash-sub").textContent = sous;
		el.querySelector(".mm-splash-alerte").textContent = alerte;
		if (qr) el.querySelector(".mm-splash-qr").src = `data:image/svg+xml;base64,${qr}`;
		el.querySelector(".mm-splash-lignes").replaceChildren(...lignes.map((t) => {
			const li = document.createElement("li");
			li.textContent = t;
			return li;
		}));
		const numero = etat.piId ? ` · Miroir n° ${etat.piId}` : "";
		el.querySelector(".mm-splash-etape").textContent = `Étape 1 sur ${this.config.totalSteps} · Connexion au réseau${numero}`;
		el.classList.remove("mm-splash-fontwait", "mm-splash-hidden");
	},

	// Étape 2 sur 3 : activation. Même présentation que l'étape 1.
	showActivation (miroir, qr) {
		const el = this.splash();
		this.resetEtape(el);
		el.classList.add("mm-splash-reseau");
		const logo = el.querySelector(".mm-splash-logo");
		if (logo) {
			if (!logo.dataset.logo) logo.dataset.logo = logo.getAttribute("src");
			logo.src = this.file("symira-symbole.svg");
		}
		let lignes;
		if (miroir.activationUrl) {
			lignes = [
				"Scannez ce code avec votre téléphone.",
				"Saisissez l'adresse e-mail de votre commande, ou la vôtre si ce miroir vous a été offert : vous recevrez un code pour l'activer."
			];
		} else {
			lignes = ["Ce miroir n'est encore rattaché à aucun compte : contactez l'Atelier en indiquant l'identifiant ci-dessous."];
		}
		el.querySelector(".mm-splash-title").textContent = "Activez votre miroir";
		el.querySelector(".mm-splash-sub").textContent = "";
		if (qr) el.querySelector(".mm-splash-qr").src = `data:image/svg+xml;base64,${qr}`;
		el.querySelector(".mm-splash-lignes").replaceChildren(...lignes.map((t) => {
			const li = document.createElement("li");
			li.textContent = t;
			return li;
		}));
		const numero = miroir.serial ? ` · ${miroir.serial}` : "";
		el.querySelector(".mm-splash-etape").textContent = `Étape 2 sur ${this.config.totalSteps} · Activation${numero}`;
		el.classList.remove("mm-splash-fontwait", "mm-splash-hidden");
	},

	// Étape 3 sur 3 : bandeau en bas de l'écran, par-dessus « Ma première config ».
	showBandeau (miroir, qr) {
		let bandeau = document.getElementById("mm-etape3");
		if (!bandeau) {
			bandeau = document.createElement("div");
			bandeau.id = "mm-etape3";
			bandeau.innerHTML = "<img class=\"mm-etape3-qr\" alt=\"\"><div class=\"mm-etape3-texte\"><div class=\"mm-etape3-titre\"></div><div class=\"mm-etape3-sous\"></div><div class=\"mm-etape3-etape\"></div></div>";
			document.body.appendChild(bandeau);
		}
		const adresse = miroir && miroir.configUrl ? miroir.configUrl.replace(/^https?:\/\//, "").replace(/\/+$/, "") : "";
		bandeau.querySelector(".mm-etape3-titre").textContent = "Personnalisez votre miroir";
		bandeau.querySelector(".mm-etape3-sous").textContent = adresse
			? `Scannez ce code, ou rendez-vous sur ${adresse}`
			: "Rendez-vous sur votre espace de configuration";
		bandeau.querySelector(".mm-etape3-etape").textContent = `Étape 3 sur ${this.config.totalSteps} · Configuration`;
		const img = bandeau.querySelector(".mm-etape3-qr");
		if (qr) img.src = `data:image/svg+xml;base64,${qr}`;
		else img.removeAttribute("src");
		bandeau.classList.remove("mm-etape3-cache");
	},

	cacherBandeau () {
		const bandeau = document.getElementById("mm-etape3");
		if (bandeau) bandeau.classList.add("mm-etape3-cache");
	},

	// Note l'écran affiché : la page rechargée le reprend aussitôt (script d'index.html),
	// au lieu de repartir sur « Démarrage en cours… ».
	memoriserEcran () {
		const el = this.splash();
		const texte = (sel) => el.querySelector(sel)?.textContent || "";
		const classes = ["mm-splash-reseau", "mm-splash-maj", "mm-splash-demarrage"].filter((c) => el.classList.contains(c));
		try {
			sessionStorage.setItem("mmSplash", JSON.stringify({
				title: texte(".mm-splash-title"),
				sub: texte(".mm-splash-sub"),
				etape: texte(".mm-splash-etape"),
				classes
			}));
		} catch {
			// sans sessionStorage, la page repart simplement sur l'écran de démarrage
		}
	},

	// Surveille la connexion avec le serveur MagicMirror.
	watchServer () {
		if (typeof io === "undefined") return;
		const socket = io("/", {
			path: `${config.basePath || "/"}socket.io`,
			reconnectionDelay: Math.min(300, this.config.reconnectDelayMax),
			reconnectionDelayMax: this.config.reconnectDelayMax
		});

		socket.on("disconnect", (reason) => {
			if (reason === "io client disconnect") return; // la page se recharge d'elle-même
			Log.warn("[MMM-ConfigSplash] Serveur indisponible : affichage de l'écran de mise à jour");
			this.serverLost = true;
			// Pendant la connexion au réseau (redémarrage après la connexion au Wi-Fi), l'écran en cours reste
			// affiché : pas de « Mise à jour de la configuration » entre deux.
			if (this.etapeBloquante()) return;
			if (this.majLogiciel) this.showSplash(this.config.softwareUpdatingText, `${this.config.softwareSubText} · ${this.majLogiciel.target}`, true);
			else this.showSplash(this.config.updatingText, this.config.subText, true);
		});

		socket.on("connect", () => {
			if (!this.serverLost) return;
			Log.info("[MMM-ConfigSplash] Serveur revenu : rechargement de la page");
			setTimeout(() => {
				this.memoriserEcran();
				window.location.reload();
			}, this.config.reloadDelay);
		});
	}
});
