const { variablesApparence } = require("../../../../modules/MMM-ConfigSplash/apparence");

describe("Apparence du miroir (MMM-ConfigSplash)", () => {
	it("ne change rien sans choix, avec les choix habituels ou avec des valeurs inconnues", () => {
		expect(variablesApparence()).toEqual({});
		expect(variablesApparence({ taille: "normale", contraste: "normal", accent: "aucune", marge: "normale" })).toEqual({});
		expect(variablesApparence({ taille: "constructor", contraste: "{apparence-contraste}", accent: "red;} body{", marge: "9999px" })).toEqual({});
	});

	it("traduit les choix en variables CSS", () => {
		const v = variablesApparence({ taille: "tres-grande", contraste: "fort", accent: "#d4af6a", marge: "large" });
		expect(v["--font-size"]).toBe("28px");
		expect(v["--color-text"]).toBe("#ddd");
		expect(v["--color-accent"]).toBe("#d4af6a");
		expect([v["--gap-body-top"], v["--gap-body-left"]]).toEqual(["50px", "50px"]);
	});
});
