/*
 * « Ma première config » Symira : la configuration de départ d'un miroir neuf.
 *
 * Copiée en config/config.js par try.sh (dépôt mm) au premier démarrage, elle reste en place
 * tant que le propriétaire n'a pas enregistré ses réglages sur le site de configuration :
 * getconfigmm.sh la remplace alors par sa vraie configuration.
 *
 * premiereConfig: true (module MMM-ConfigSplash) est le repère qui dit « ce miroir tourne
 * encore sur la configuration de départ » : le module affiche alors l'étape 3 sur 3
 * (personnaliser son miroir). Ne pas le recopier dans une autre configuration.
 */
let config = {
	address: "localhost",
	port: 8080,
	basePath: "/",
	ipWhitelist: ["127.0.0.1", "::ffff:127.0.0.1", "::1"],
	useHttps: false,
	language: "fr",
	locale: "fr-FR",
	logLevel: ["INFO", "LOG", "WARN", "ERROR"],
	timeFormat: 24,
	units: "metric",

	modules: [
		{
			module: "MMM-ConfigSplash",
			config: {
				premiereConfig: true
			}
		},
		{
			module: "alert"
		},
		{
			module: "clock",
			position: "top_left"
		},
		{
			module: "compliments",
			position: "middle_center",
			config: {
				updateInterval: 15000,
				compliments: {
					anytime: [
						"Hello, world!",
						"Bonjour le monde !",
						"console.log(\"Bonjour 👋\");",
						"Votre miroir Symira est prêt",
						"Première config : tout reste à écrire"
					]
				}
			}
		}
	]
};

/*************** DO NOT EDIT THE LINE BELOW ***************/
if (typeof module !== "undefined") { module.exports = config; }
