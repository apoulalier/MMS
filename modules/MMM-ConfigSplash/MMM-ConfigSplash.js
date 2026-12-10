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
 *
 * Ce module n'a pas de position : il ne prend aucune place à l'écran.
 */
Module.register("MMM-ConfigSplash", {
	defaults: {
		loadingText: "Chargement…",
		updatingText: "Mise à jour de la configuration…",
		subText: "Le miroir revient dans un instant",
		// Délai entre le retour du serveur et le rechargement de la page,
		// pour laisser aux modules côté serveur le temps de démarrer.
		reloadDelay: 3000,
		fadeDuration: 1500
	},

	getStyles () {
		return ["MMM-ConfigSplash.css"];
	},

	start () {
		window.mmSplashManaged = true; // désactive le filet de sécurité d'index.html
		this.serverLost = false;
		this.watchServer();
	},

	notificationReceived (notification) {
		if (notification === "DOM_OBJECTS_CREATED") {
			this.hideSplash();
		}
	},

	// Crée l'écran s'il n'existe pas déjà dans index.html.
	splash () {
		let el = document.getElementById("mm-splash");
		if (!el) {
			el = document.createElement("div");
			el.id = "mm-splash";
			el.innerHTML = "<div class=\"mm-splash-dots\"><span></span><span></span><span></span></div><div class=\"mm-splash-title\"></div><div class=\"mm-splash-sub\"></div>";
			document.body.appendChild(el);
		}
		el.style.transitionDuration = `${this.config.fadeDuration}ms`;
		return el;
	},

	showSplash (title, sub) {
		const el = this.splash();
		el.querySelector(".mm-splash-title").textContent = title;
		el.querySelector(".mm-splash-sub").textContent = sub || "";
		el.classList.remove("mm-splash-hidden");
	},

	hideSplash () {
		const el = this.splash();
		el.querySelector(".mm-splash-title").textContent = this.config.loadingText;
		el.classList.add("mm-splash-hidden");
	},

	// Surveille la connexion avec le serveur MagicMirror.
	watchServer () {
		if (typeof io === "undefined") return;
		const socket = io("/", { path: `${config.basePath || "/"}socket.io` });

		socket.on("disconnect", (reason) => {
			if (reason === "io client disconnect") return; // la page se recharge d'elle-même
			Log.warn("[MMM-ConfigSplash] Serveur indisponible : affichage de l'écran de mise à jour");
			this.serverLost = true;
			this.showSplash(this.config.updatingText, this.config.subText);
		});

		socket.on("connect", () => {
			if (!this.serverLost) return;
			Log.info("[MMM-ConfigSplash] Serveur revenu : rechargement de la page");
			setTimeout(() => window.location.reload(), this.config.reloadDelay);
		});
	}
});
