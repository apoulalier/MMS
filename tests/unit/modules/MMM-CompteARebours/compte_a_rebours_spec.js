const CompteARebours = require("../../../../modules/MMM-CompteARebours/MMM-CompteARebours");

const left = (item, today) => CompteARebours.daysLeft({ name: "x", ...item }, CompteARebours.dayNumber(today));

describe("MMM-CompteARebours", () => {
	it("compte les jours, changement d'heure compris", () => {
		expect(left({ date: "2027-01-04" }, "2026-12-23")).toBe(12);
		expect(left({ date: "2027-03-29" }, "2027-03-27")).toBe(2);
		expect(left({ date: "2026-12-23" }, "2026-12-23")).toBe(0);
	});

	it("retire une date passée, sauf si elle revient chaque année", () => {
		expect(left({ date: "2026-12-22" }, "2026-12-23")).toBeNull();
		expect(left({ date: "2018-12-26", yearly: true }, "2026-12-23")).toBe(3);
		expect(left({ date: "2018-12-22", yearly: true }, "2026-12-23")).toBe(364);
		expect(left({ date: "2024-02-29", yearly: true }, "2027-02-27")).toBe(1);
		expect(left({ date: "2024-02-29", yearly: true }, "2028-02-28")).toBe(1);
	});

	it("ignore un événement mal réglé", () => {
		expect(left({ date: "" }, "2026-12-23")).toBeNull();
		expect(left({ date: "2026-12-29", name: "" }, "2026-12-23")).toBeNull();
	});

	it("affiche les cinq plus proches, dans l'ordre, à partir du délai choisi", () => {
		const lea = { name: "Anniversaire de Léa", date: "2019-12-26", yearly: true, icon: "cake-candles", color: "#ff6fb5" };
		const items = [{ name: "Vacances", date: "2027-02-06" }, lea, { name: "Noël", date: "2026-12-24" }, { name: "Ce soir", date: "2026-12-23" }];
		const shown = (config) => CompteARebours.upcoming({ items, showFrom: 0, ...config }, "2026-12-23").map((e) => `${e.name} ${e.when}`);
		expect(shown()).toEqual(["Ce soir aujourd'hui !", "Noël demain", "Anniversaire de Léa dans 3 jours", "Vacances dans 45 jours"]);
		expect(shown({ showFrom: 3 })).toHaveLength(3);
		expect(shown({ items: Array(7).fill(lea) })).toHaveLength(5);
		expect(CompteARebours.upcoming({ items: [lea], showFrom: 0 }, "2026-12-23")).toEqual([{ name: lea.name, icon: lea.icon, color: lea.color, when: "dans 3 jours" }]);
	});
});
