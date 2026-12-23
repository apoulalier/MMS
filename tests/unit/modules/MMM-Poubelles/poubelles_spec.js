const Poubelles = require("../../../../modules/MMM-Poubelles/MMM-Poubelles");

const jaune = { name: "Bac jaune", date: "2026-12-29", weeks: 2 };
const verre = { name: "Verre", date: "2026-12-30", weeks: 4 };

describe("MMM-Poubelles", () => {
	it("compte les jours avant le prochain ramassage, changement d'heure compris", () => {
		expect(Poubelles.daysUntil(jaune, "2026-12-23")).toBe(6);
		expect(Poubelles.daysUntil(jaune, "2026-12-29")).toBe(0);
		expect(Poubelles.daysUntil(jaune, "2026-12-30")).toBe(13);
		expect(Poubelles.daysUntil(jaune, "2027-04-06")).toBe(0);
		expect(Poubelles.daysUntil({ date: "" }, "2026-12-30")).toBeNull();
	});

	it("rappelle la veille à partir de midi et le jour même jusqu'à midi", () => {
		const at = (day, hour, showNext = false) => Poubelles.reminder([jaune, verre], day, hour, showNext);
		expect(at("2026-12-28", 11)).toBeNull();
		expect(at("2026-12-28", 12)).toEqual({ title: "Ce soir, sortir", bins: [jaune] });
		expect(at("2026-12-29", 7)).toEqual({ title: "Aujourd'hui", bins: [jaune] });
		expect(at("2026-12-29", 18)).toEqual({ title: "Ce soir, sortir", bins: [verre] });
		expect(at("2026-12-30", 12)).toBeNull();
	});

	it("affiche le prochain ramassage si on le demande", () => {
		expect(Poubelles.reminder([jaune], "2026-12-24", 9, true)).toEqual({ title: "Mardi 29 décembre", bins: [jaune] });
		expect(Poubelles.reminder([jaune], "2026-12-29", 15, true).title).toBe("Mardi 12 janvier");
		expect(Poubelles.reminder([], "2026-12-29", 15, true)).toBeNull();
	});
});
