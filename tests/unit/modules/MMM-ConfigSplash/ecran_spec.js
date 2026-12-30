const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { Ecran, allume, joursDe } = require("../../../../modules/MMM-ConfigSplash/ecran");

const tous = (on, off) => Array.from({ length: 7 }, () => ({ on, off }));
// Le 4 janvier 2027 est un lundi : rang 0 = lundi, 6 = dimanche
const le = (rang, heure) => new Date(2027, 0, 4 + rang, ...heure.split(":").map(Number));

describe("Horaire de l'écran (MMM-ConfigSplash)", () => {
	const etats = (jours, cas) => cas.map(([rang, heure]) => allume(jours, le(rang, heure)));

	it("s'éteint et se rallume à l'heure dite", () => {
		expect(etats(tous("06:30", "23:00"), [[0, "06:29"], [0, "06:30"], [0, "22:59"], [0, "23:00"], [1, "00:00"]])).toEqual([false, true, true, false, false]);
	});

	it("s'éteint après minuit, y compris du dimanche au lundi", () => {
		expect(etats(tous("07:00", "00:30"), [[0, "00:29"], [0, "00:30"], [0, "07:00"], [6, "23:59"]])).toEqual([true, false, true, true]);
	});

	it("jour éteint : garde la soirée de la veille qui dépasse minuit", () => {
		const jours = tous("06:30", "23:00");
		jours[4] = { on: "06:30", off: "01:00" };
		jours[5] = null;
		expect(etats(jours, [[5, "00:59"], [5, "01:00"], [5, "12:00"], [6, "06:29"], [6, "06:30"]])).toEqual([true, false, false, false, true]);
	});

	it("« reste allumé » : jusqu'au jour suivant, ou minuit s'il est éteint", () => {
		const jours = tous("06:30", "23:00");
		jours[4] = { on: "06:30", off: null };
		expect(etats(jours, [[4, "23:30"], [5, "03:00"], [5, "12:00"], [5, "23:00"]])).toEqual([true, true, true, false]);
		jours[5] = null;
		expect(etats(jours, [[4, "23:59"], [5, "00:00"]])).toEqual([true, false]);
	});

	it("refuse un horaire illisible", () => {
		for (const ecran of [undefined, null, {}, { jours: [] }, { jours: tous("6:30", "23:00") }, { jours: tous("06:30") }]) expect(joursDe(ecran)).toBeNull();
	});
});

describe("Mise en veille de l'écran (MMM-ConfigSplash)", () => {
	const miroir = { claimed: true, configured: true, ecran: { jours: tous("06:30", "23:00") } };
	const nuit = le(1, "02:00");
	const jour = le(1, "12:00");
	let racine;
	let etat;
	let commandes;
	let options;
	let ecran;

	beforeEach(() => {
		racine = fs.mkdtempSync(path.join(os.tmpdir(), "ecran-"));
		fs.mkdirSync(path.join(racine, "drm/card1-HDMI-A-1"), { recursive: true });
		for (const f of ["wayland-0", "synchro"]) fs.writeFileSync(path.join(racine, f), "");
		etat = "on";
		commandes = [];
		options = {
			dossier: racine,
			drm: path.join(racine, "drm"),
			synchro: path.join(racine, "synchro"),
			uptime: () => 86400,
			pause: async () => {},
			lancer: async (commande, args, { entree } = {}) => {
				if (commande === "wlopm" && !args.length) return `HDMI-A-1 ${etat}\n`;
				if (commande === "wlopm") etat = args[0].slice(2);
				commandes.push(entree || args[0]);
				return "";
			}
		};
		ecran = new Ecran(options);
		vi.spyOn(console, "log").mockImplementation(() => {});
	});

	afterEach(() => {
		vi.restoreAllMocks();
		fs.rmSync(racine, { recursive: true, force: true });
	});

	it("force la prise avant d'éteindre, et la libère après avoir rallumé", async () => {
		await ecran.verifier(miroir, null, nuit);
		await ecran.verifier(miroir, null, nuit);
		expect(commandes).toEqual(["on-digital", "--off"]);
		await ecran.verifier(miroir, null, jour);
		await ecran.verifier(miroir, null, jour);
		expect(commandes).toEqual(["on-digital", "--off", "--on", "detect"]);
	});

	it("ne touche pas à l'écran sans horaire, ni avant la configuration", async () => {
		await ecran.verifier(null, null, nuit);
		await ecran.verifier({ claimed: true, configured: true }, null, nuit);
		await ecran.verifier({ ...miroir, claimed: false }, null, nuit);
		await ecran.verifier({ ...miroir, configured: false }, null, nuit);
		expect(commandes).toEqual([]);
	});

	it("attend le Wi-Fi, 15 minutes après un démarrage et une heure sûre", async () => {
		await ecran.verifier(miroir, { phase: "point-acces" }, nuit);
		ecran.uptime = () => 600;
		await ecran.verifier(miroir, null, nuit);
		ecran.uptime = () => 86400;
		ecran.synchro = path.join(racine, "absent");
		await ecran.verifier(miroir, null, nuit);
		expect(etat).toBe("on");
		ecran.synchro = options.synchro;
		await ecran.verifier(miroir, { phase: "connecte" }, nuit);
		expect(etat).toBe("off");
	});

	it("reste éteint si Internet tombe la nuit ou si le serveur redémarre, puis se rallume", async () => {
		await ecran.verifier(miroir, null, nuit);
		const apres = new Ecran(options);
		await apres.verifier(miroir, { phase: "point-acces" }, nuit);
		await apres.verifier(null, null, nuit);
		expect(etat).toBe("off");
		await apres.verifier(miroir, null, jour);
		expect(etat).toBe("on");
	});

	it("se rallume quand le réglage est désactivé", async () => {
		await ecran.verifier(miroir, null, nuit);
		await ecran.verifier({ ...miroir, ecran: null }, null, nuit);
		expect(commandes.slice(-2)).toEqual(["--on", "detect"]);
	});

	it("sans droit sur la prise, n'éteint rien et réessaie", async () => {
		const { lancer } = options;
		ecran.lancer = async (c, ...reste) => {
			if (c === "sudo") throw new Error("a password is required");
			return lancer(c, ...reste);
		};
		await ecran.verifier(miroir, null, nuit);
		expect(commandes).toEqual([]);
		ecran.lancer = lancer;
		await ecran.verifier(miroir, null, nuit);
		expect(etat).toBe("off");
	});

	it("un écran qui se rallume toujours : trois essais, puis allumé jusqu'au prochain horaire", async () => {
		for (let i = 0; i < 8; i++) {
			await ecran.verifier(miroir, null, nuit);
			etat = "on";
		}
		expect(commandes.filter((c) => c === "--off")).toHaveLength(3);
		expect(commandes.slice(-2)).toEqual(["--on", "detect"]);
		await ecran.verifier(miroir, null, jour);
		await ecran.verifier(miroir, null, nuit);
		expect(etat).toBe("off");
	});
});
