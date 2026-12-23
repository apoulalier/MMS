const { variablesApparence } = require("../../../../modules/MMM-ConfigSplash/apparence");

describe("Apparence du miroir (MMM-ConfigSplash)", () => {
	it("ne change rien sans choix, avec les choix habituels ou avec des valeurs inconnues", () => {
		expect(variablesApparence()).toEqual({});
		expect(variablesApparence({ taille: "normale", accent: "aucune", marge: "normale", espace: "normal" })).toEqual({});
		expect(variablesApparence({ taille: "constructor", accent: "red;} body{", marge: "9999px", espace: "{apparence-espace}" })).toEqual({});
	});

	it("traduit les choix en variables CSS", () => {
		const v = variablesApparence({ taille: "tres-grande", accent: "#d4af6a", marge: "large", espace: "serre" });
		expect(v["--font-size"]).toBe("28px");
		expect(v["--gap-modules"]).toBe("15px");
		expect(v["--color-accent"]).toBe("#d4af6a");
		expect([v["--gap-body-top"], v["--gap-body-left"]]).toEqual(["50px", "50px"]);
	});
});
