/* global Module, Log, io, config */

/*
 * MMM-ConfigSplash
 * Affiche un écran propre pendant le chargement du miroir et pendant le redémarrage
 * du serveur (par exemple quand getconfigmm.sh applique une nouvelle configuration).
 *
 * - Au chargement : l'écran #mm-splash défini dans index.html (« Chargement… »)
 *   reste affiché jusqu'à ce que tous les modules soient prêts, puis s'efface en fondu.
 * - Quand le serveur s'arrête : la page affiche « Mise à jour de la configuration… »
 *   au lieu de rester figée, puis se recharge d'elle-même quand le serveur revient.
 * - Étape 1 sur 3 (connexion au réseau) : tant que wifi-setup.sh (dépôt mm) cherche le réseau
 *   ou attend que le client choisisse son Wi-Fi, l'écran l'explique, avec le QR code du
 *   point d'accès « Miroir-<PI_ID> ». L'état vient de node_helper.js.
 *
 * Ce module n'a pas de position : il ne prend aucune place à l'écran.
 */
Module.register("MMM-ConfigSplash", {
	defaults: {
		loadingText: "Démarrage en cours…",
		updatingText: "Mise à jour de la configuration…",
		subText: "Votre miroir revient dans un instant",
		// Délai entre le retour du serveur et le rechargement de la page,
		// pour laisser aux modules côté serveur le temps de démarrer.
		reloadDelay: 3000,
		fadeDuration: 1500,
		// État du réseau écrit par wifi-setup.sh (dépôt mm)
		etatFile: "/run/miroir-wifi/etat.json",
		qrFile: "/run/miroir-wifi/wifi-qr.svg",
		totalSteps: 3 // 1 Connexion au réseau, 2 Activation, 3 Configuration
	},

	// Phases de la connexion au réseau pendant lesquelles l'écran reste affiché.
	// « demarrage » : connecté, MagicMirror redémarre ; l'écran reste le même pendant ce temps.
	PHASES_RESEAU: ["recherche", "point-acces", "connexion", "demarrage", "erreur"],

	start () {
		window.mmSplashManaged = true; // désactive le filet de sécurité d'index.html
		this.serverLost = false;
		this.modulesReady = false;
		this.reseauActif = false;
		this.watchServer();
		this.sendSocketNotification("MIROIR_SUIVRE", { etatFile: this.config.etatFile, qrFile: this.config.qrFile });
	},

	notificationReceived (notification) {
		if (notification === "DOM_OBJECTS_CREATED") {
			this.modulesReady = true;
			if (!this.reseauActif) this.hideSplash();
		}
	},

	socketNotificationReceived (notification, payload) {
		if (notification !== "MIROIR_ETAT" || this.serverLost) return;
		const etat = payload.etat;
		if (etat && this.PHASES_RESEAU.includes(etat.phase)) {
			this.reseauActif = true;
			this.showReseau(etat, payload.qr);
		} else if (this.reseauActif) {
			// Réseau réglé : retour à l'écran habituel.
			this.reseauActif = false;
			if (this.modulesReady) this.hideSplash();
			else this.showSplash(this.config.loadingText, "");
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

	// maj : écran « Mise à jour de la configuration… » (avec les points animés).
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
				lignes = [
					`Scannez ce code avec votre téléphone, ou rejoignez le Wi-Fi «\u00a0${ssidAp}\u00a0».`,
					`Sur la page qui s'ouvre, choisissez votre Wi-Fi (sinon : ${portail}).`
				];
				if (etat.echec) alerte = `La connexion à «\u00a0${etat.echec}\u00a0» a échoué : vérifiez le mot de passe et réessayez.`;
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
		const socket = io("/", { path: `${config.basePath || "/"}socket.io` });

		socket.on("disconnect", (reason) => {
			if (reason === "io client disconnect") return; // la page se recharge d'elle-même
			Log.warn("[MMM-ConfigSplash] Serveur indisponible : affichage de l'écran de mise à jour");
			this.serverLost = true;
			// Pendant la connexion au réseau (redémarrage après la connexion au Wi-Fi), l'écran en cours reste
			// affiché : pas de « Mise à jour de la configuration… » entre deux.
			if (!this.reseauActif) this.showSplash(this.config.updatingText, this.config.subText, true);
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
