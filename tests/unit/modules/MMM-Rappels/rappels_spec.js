const Rappels = require("../../../../modules/MMM-Rappels/MMM-Rappels");

const jaune = { name: "Bac jaune", date: "2026-12-29", every: "2w" };
const verre = { name: "Verre", date: "2026-12-30", every: "4w" };
const next = (item, from) => Rappels.dateOf(Rappels.next(item, Rappels.dayNumber(from)));

describe("MMM-Rappels", () => {
	it("calcule la prochaine date en semaines, changement d'heure compris", () => {
		expect(next(jaune, "2026-12-23")).toBe("2026-12-29");
		expect(next(jaune, "2026-12-29")).toBe("2026-12-29");
		expect(next(jaune, "2026-12-30")).toBe("2027-01-12");
		expect(next(jaune, "2027-04-01")).toBe("2027-04-06");
	});

	it("calcule la prochaine date en mois et en années, fins de mois comprises", () => {
		const monthly = { name: "Loyer", date: "2027-01-31", every: "1m" };
		expect(next(monthly, "2027-02-01")).toBe("2027-02-28");
		expect(next(monthly, "2027-03-01")).toBe("2027-03-31");
		const yearly = { name: "Ramonage", date: "2024-02-29", every: "1y" };
		expect(next(yearly, "2027-01-01")).toBe("2027-02-28");
		expect(next(yearly, "2027-03-01")).toBe("2028-02-29");
	});

	it("ignore un rappel mal réglé", () => {
		for (const item of [{ name: "x", date: "", every: "1w" }, { name: "x", date: "2026-12-29", every: "" }, { ...jaune, name: "" }]) {
			expect(Rappels.next(item, 0)).toBeNull();
		}
	});

	it("rappelle la veille à partir de midi, puis le jour même", () => {
		const at = (date, hour, showNext = false) => Rappels.reminder({ items: [jaune, verre], showNext, holidays: "fr" }, date, hour);
		expect(at("2026-12-28", 11)).toBeNull();
		expect(at("2026-12-28", 12)).toEqual({ title: "Rappels de demain", items: [jaune], holiday: false });
		expect(at("2026-12-29", 7)).toEqual({ title: "Rappels d'aujourd'hui", items: [jaune], holiday: false });
		expect(at("2026-12-29", 18)).toEqual({
			title: "Rappels d'aujourd'hui",
			items: [jaune],
			holiday: false,
			then: { title: "Rappels de demain", items: [verre], holiday: false }
		});
		expect(at("2026-12-30", 18).title).toBe("Rappels d'aujourd'hui");
		expect(at("2026-12-31", 9)).toBeNull();
		expect(at("2026-12-31", 9, true)).toEqual({ title: "Rappels du mardi 12 janvier", items: [jaune], holiday: false });
		expect(at("2026-12-28", 9, true).title).toBe("Rappels de demain");
		const title = (date) => Rappels.reminder({ items: [{ ...jaune, date }], showNext: true, holidays: "" }, "2026-12-29", 9).title;
		expect(title("2027-01-01")).toBe("Rappels du vendredi 1er janvier");
		expect(title("2027-01-11")).toBe("Rappels du lundi 11 janvier");
		expect(title("2027-01-21")).toBe("Rappels du jeudi 21 janvier");
	});

	it("signale un jour férié, selon le pays", () => {
		const holiday = (date, zone) => Rappels.isHoliday(Rappels.dayNumber(date), zone);
		// Dates de data.gouv.fr pour 2027 : lundi de Pâques, Ascension, lundi de Pentecôte
		for (const date of ["2027-01-01", "2027-03-29", "2027-05-06", "2027-05-17", "2027-07-14"]) expect(holiday(date, "fr")).toBe(true);
		expect(holiday("2027-03-26", "fr")).toBe(false);
		expect(holiday("2027-03-26", "fr-alsace-moselle")).toBe(true);
		expect(holiday("2027-07-14", "fr-reunion")).toBe(true);
		expect(holiday("2027-07-21", "be")).toBe(true);
		expect(holiday("2027-12-25", "")).toBe(false);
		const noel = { name: "Bac jaune", date: "2026-12-25", every: "1w" };
		expect(Rappels.reminder({ items: [noel], holidays: "fr" }, "2026-12-24", 15).holiday).toBe(true);
	});
});
