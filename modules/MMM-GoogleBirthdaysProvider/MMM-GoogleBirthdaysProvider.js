/* MagicMirror
 * Module : MMM-GoogleBirthdaysProvider (version Symira)
 * Pas d'affichage propre : transmet sa configuration au node_helper, qui fournit le calendrier des anniversaires
 * (http://localhost:8080/MMM-GoogleBirthdaysProvider) au module « calendar ».
 * Config : show (afficher ou non), apiUrl et deviceId (adresse du serveur Config et numéro du miroir, sans secret).
 */
Module.register("MMM-GoogleBirthdaysProvider", {
	defaults: {
		show: false,
		apiUrl: "",
		deviceId: ""
	},

	start () {
		Log.info(`Starting module: ${this.name}`);
		this.sendSocketNotification("SET_CONFIG", {
			show: this.config.show === true,
			apiUrl: this.config.apiUrl,
			deviceId: this.config.deviceId
		});
	}
});
