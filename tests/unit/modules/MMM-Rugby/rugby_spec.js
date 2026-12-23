const Rugby = require("../../../../modules/MMM-Rugby/MMM-Rugby");

describe("MMM-Rugby", () => {
	it("donne le jour et l'heure du coup d'envoi, à l'heure du miroir", () => {
		expect(Rugby.kickoff(new Date(2026, 11, 27, 14, 0).toISOString())).toBe("dim. 27 · 14 h");
		expect(Rugby.kickoff(new Date(2026, 11, 27, 21, 5).toISOString())).toBe("dim. 27 · 21 h 05");
	});

	it("enchaîne résultats, prochaine journée et classement de chaque championnat, sans vue vide", () => {
		const titles = (competitions, showStandings) => Rugby.views(competitions, showStandings).map((v) => v.title);
		const top14 = { name: "Top 14", results: [{}], upcoming: [{}], standings: [{}] };
		const prod2 = { name: "Pro D2", results: [{}], upcoming: [], standings: [{}] };
		expect(titles([top14, prod2], true)).toEqual([
			"Top 14 · Résultats", "Top 14 · Prochaine journée", "Top 14 · Classement", "Pro D2 · Résultats", "Pro D2 · Classement"
		]);
		expect(titles([top14], false)).toEqual(["Top 14 · Résultats", "Top 14 · Prochaine journée"]);
		expect(titles([], true)).toEqual([]);
	});
});
