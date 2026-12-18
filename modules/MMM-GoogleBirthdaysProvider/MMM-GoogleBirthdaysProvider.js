/* MagicMirror
 * Module : MMM-GoogleBirthdaysProvider (version Symira)
 * Pas d'affichage propre : transmet sa configuration au node_helper, qui fournit le calendrier des anniversaires
 * (http://localhost:8080/MMM-GoogleBirthdaysProvider) au module « calendar », et demande au planning
 * de le relire quand il change.
 * Fournit aussi les agendas Google choisis dans Config (…/agenda/<n>).
 * Config : show (afficher ou non), apiUrl et deviceId (adresse du serveur Config et numéro du miroir, sans secret),
 * googleLink (services autorisés), agendas ([{ index, id }]).
 */
Module.register("MMM-GoogleBirthdaysProvider", {
	defaults: {
		show: false,
		apiUrl: "",
		deviceId: "",
		googleLink: undefined, // écrit par Config (>= 1.11.0) : services Google autorisés pour ce miroir
		agendas: [],           // agendas Google choisis dans Config (>= 1.12.0) : [{ index, id }]
		// Adresse du calendrier telle qu'elle est déclarée dans le module « calendar » (config_base.js de Config)
		calendarUrl: "http://localhost:8080/MMM-GoogleBirthdaysProvider"
	},

	start () {
		Log.info(`Starting module: ${this.name}`);
		this.sendSocketNotification("SET_CONFIG", {
			show: this.config.show === true,
			apiUrl: this.config.apiUrl,
			deviceId: this.config.deviceId,
			googleLink: this.config.googleLink,
			agendas: this.config.agendas
		});
	},

	// Calendrier modifié (chargement au démarrage, puis une fois par jour au plus) : le planning le relit aussitôt
	socketNotificationReceived (notification, payload) {
		if (notification === "CALENDAR_CHANGED") {
			this.sendNotification("FETCH_CALENDAR", { url: this.config.calendarUrl + ((payload && payload.path) || "") });
		}
	}
});
