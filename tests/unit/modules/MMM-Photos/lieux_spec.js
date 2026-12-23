const { placeOf } = require("../../../../modules/MMM-Photos/lieux");

describe("MMM-Photos : lieu d'une photo", () => {
	it("donne la ville la plus proche et son pays, sans réseau", () => {
		expect(placeOf(48.8566, 2.3522)).toBe("Paris | France");
		expect(placeOf(35.68, 139.69)).toBe("Tokyo | Japon");
	});

	it("ne donne rien loin de toute ville ou sans coordonnées", () => {
		expect(placeOf(0, -30)).toBeNull();
		expect(placeOf(null, undefined)).toBeNull();
	});
});
