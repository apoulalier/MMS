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
		expect(titles([top14, prod2], true)).toEqual(["Top 14 · Résultats", "Top 14 · Prochaine journée", "Top 14 · Classement", "Pro D2 · Résultats", "Pro D2 · Classement"]);
		expect(titles([top14], false)).toEqual(["Top 14 · Résultats", "Top 14 · Prochaine journée"]);
		expect(titles([], true)).toEqual([]);
	});

	it("montre les poules d'une coupe deux par deux", () => {
		const standings = [1, 1, 2, 3].map((pool) => ({ pool }));
		const views = Rugby.views([{ name: "Challenge Cup", results: [], upcoming: [], standings }], true);
		expect(views.map((v) => [v.title, v.rows.length])).toEqual([["Challenge Cup · Poules 1 et 2", 3], ["Challenge Cup · Poule 3", 1]]);
	});

	it("date les derniers matchs d'une équipe nationale", () => {
		const views = Rugby.views([{ name: "XV de France", team: true, results: [{}], upcoming: [{}], standings: [] }], true);
		expect(views.map((v) => [v.title, v.dated])).toEqual([["XV de France · Derniers matchs", true], ["XV de France · Prochains matchs", undefined]]);
		expect(Rugby.day(new Date(2026, 10, 21, 21, 10).toISOString())).toBe("21 nov.");
	});
});
