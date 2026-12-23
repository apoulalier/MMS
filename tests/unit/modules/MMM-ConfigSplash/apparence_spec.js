const fs = require("node:fs");
const path = require("node:path");
const { variablesApparence, feuillesPolice } = require("../../../../modules/MMM-ConfigSplash/apparence");

describe("Apparence du miroir (MMM-ConfigSplash)", () => {
	it("ne change rien sans choix, avec les choix habituels ou avec des valeurs inconnues", () => {
		expect(variablesApparence()).toEqual({});
		expect(variablesApparence({ police: "roboto", taille: "normale", accent: "aucune", marge: "normale", espace: "normal" })).toEqual({});
		expect(variablesApparence({ police: "constructor", taille: "constructor", accent: "red;} body{", marge: "9999px", espace: "{apparence-espace}" })).toEqual({});
	});

	it("traduit les choix en variables CSS", () => {
		const v = variablesApparence({ taille: "tres-grande", accent: "#d4af6a", marge: "large", espace: "serre" });
		expect(v["--font-size"]).toBe("28px");
		expect(variablesApparence({ taille: "petite" })).toEqual({ "--font-size": "17px" });
		expect(v["--gap-modules"]).toBe("15px");
		expect(v["--color-accent"]).toBe("#d4af6a");
		expect([v["--gap-body-top"], v["--gap-body-left"]]).toEqual(["50px", "50px"]);
	});

	it("applique la police choisie à tous les textes, avec des fichiers présents sur le miroir", () => {
		for (const police of ["nunito", "jost", "lora", "atkinson", "inter"]) {
			const v = variablesApparence({ police });
			expect(v["--font-secondary"]).toBe(v["--font-primary"]);
			const feuilles = feuillesPolice({ police });
			expect(feuilles.length).toBeGreaterThan(0);
			for (const feuille of feuilles) {
				const css = fs.readFileSync(path.join(__dirname, "../../../..", feuille), "utf8");
				expect(css).toContain(`font-family: ${v["--font-primary"].replaceAll("\"", "'")}`);
			}
		}
	});

	it("ne charge rien de plus pour la police habituelle ou une valeur inconnue", () => {
		for (const police of [undefined, "roboto", "constructor", "{apparence-police}"]) expect(feuillesPolice({ police })).toEqual([]);
	});
});
