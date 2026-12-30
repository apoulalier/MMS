const { placeOf } = require("../../../../modules/MMM-Photos/lieux");

describe("MMM-Photos : lieu d'une photo", () => {
	it("donne la ville la plus proche et son pays, sans réseau", () => {
		expect(placeOf(48.8566, 2.3522)).toEqual({ name: "Paris | France", city: "Paris", flag: "fr" });
		expect(placeOf(35.68, 139.69)).toEqual({ name: "Tokyo | Japon", city: "Tokyo", flag: "jp" });
	});

	it("écrit les villes étrangères en français", () => {
		expect(placeOf(51.507, -0.128).name).toBe("Londres | Royaume-Uni");
		expect(placeOf(37.389, -5.98).name).toBe("Séville | Espagne");
		expect(placeOf(51.209, 3.225).name).toBe("Bruges | Belgique");
	});

	it("ne donne rien loin de toute ville ou sans coordonnées", () => {
		expect(placeOf(0, -30)).toBeNull();
		expect(placeOf(null, undefined)).toBeNull();
	});
});
