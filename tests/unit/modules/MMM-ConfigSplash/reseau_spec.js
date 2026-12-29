const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");

const source = fs.readFileSync(path.join(__dirname, "../../../../modules/MMM-ConfigSplash/MMM-ConfigSplash.js"), "utf8");

describe("Écran de connexion au Wi-Fi (MMM-ConfigSplash)", () => {
	let module;
	let document;

	beforeEach(() => {
		document = new JSDOM("<body></body>").window.document;
		new Function("Module", "document", source)({ register: (nom, m) => (module = m) }, document);
		module.config = module.defaults;
		module.file = (f) => f;
	});

	const texte = (classe) => document.querySelector(classe).textContent;
	const afficher = (etat) => module.showReseau({ phase: "point-acces", ssidAp: "Miroir-21", ...etat }, "");

	it("écrit le mot de passe du Wi-Fi du miroir", () => {
		afficher({ motDePasse: "k7mp-x3wd-9hqt" });
		expect(texte(".mm-splash-lignes")).toContain("«\u00a0Miroir-21\u00a0» avec le mot de passe «\u00a0k7mp-x3wd-9hqt\u00a0».");
		expect(texte(".mm-splash-alerte")).toBe("");
	});

	it("garde l'ancien texte quand le Wi-Fi du miroir n'a pas de mot de passe (MM avant 1.8.0)", () => {
		afficher({});
		expect(texte(".mm-splash-lignes")).toContain("rejoignez le Wi-Fi «\u00a0Miroir-21\u00a0».");
		expect(texte(".mm-splash-lignes")).not.toContain("mot de passe");
	});

	it("dit quel Wi-Fi ne répond plus, sauf après un échec de connexion", () => {
		afficher({ perdu: "Livebox" });
		expect(texte(".mm-splash-alerte")).toContain("«\u00a0Livebox\u00a0» ne répond plus");
		afficher({ perdu: "Livebox", echec: "Autre" });
		expect(texte(".mm-splash-alerte")).toContain("«\u00a0Autre\u00a0» a échoué");
	});
});
