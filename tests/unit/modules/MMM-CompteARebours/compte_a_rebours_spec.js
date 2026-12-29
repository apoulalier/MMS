const CompteARebours = require("../../../../modules/MMM-CompteARebours/MMM-CompteARebours");

const HOUR = 60 * 60 * 1000;
const target = (item, now) => CompteARebours.target({ name: "x", ...item }, now);
const current = (items, now, showFrom = 0) => CompteARebours.current({ items, showFrom }, now);

describe("MMM-CompteARebours", () => {
	it("découpe la durée en jours, heures, minutes et secondes", () => {
		const text = (left) => CompteARebours.parts(left, 0).map(({ value, unit }) => `${value} ${unit}`).join(" ");
		expect(text(((((45 * 24) + 5) * 60 + 22) * 60 + 8) * 1000)).toBe("45 jours 05 heures 22 minutes 08 secondes");
		expect(text((25 * HOUR) + 61000)).toBe("1 jour 01 heure 01 minute 01 seconde");
		// Jamais 00:00:00 avant l'heure
		expect(text(1)).toBe("0 jour 00 heure 00 minute 01 seconde");
	});

	it("vide les anneaux avec le temps", () => {
		const rings = (days, showFrom) => CompteARebours.parts(((days * 24) + 6) * HOUR, showFrom).map(({ ring }) => ring);
		expect(rings(45, 0)).toEqual([0.5, 0.25, 0, 0]);
		expect(rings(200, 0)[0]).toBe(1);
		expect(rings(3, 30)[0]).toBe(0.1);
	});

	it("vise l'heure choisie, minuit sinon", () => {
		const now = new Date(2026, 11, 23, 9);
		expect(target({ date: "2027-02-06", time: "16:30" }, now)).toEqual(new Date(2027, 1, 6, 16, 30));
		expect(target({ date: "2027-02-06", time: "" }, now)).toEqual(new Date(2027, 1, 6));
		expect(target({ date: "2027-02-06" }, now)).toEqual(new Date(2027, 1, 6));
	});

	it("retire une date passée, sauf si elle revient chaque année", () => {
		const now = new Date(2026, 11, 23, 9);
		expect(target({ date: "2026-12-22" }, now)).toBeNull();
		expect(target({ date: "2018-12-26", yearly: true }, now)).toEqual(new Date(2026, 11, 26));
		expect(target({ date: "2018-12-22", yearly: true }, now)).toEqual(new Date(2027, 11, 22));
		expect(target({ date: "2024-02-29", yearly: true }, now)).toEqual(new Date(2027, 1, 28));
		expect(target({ date: "2024-02-29", yearly: true }, new Date(2028, 1, 1))).toEqual(new Date(2028, 1, 29));
	});

	it("ignore un événement mal réglé", () => {
		expect(current([{ name: "x", date: "" }, { name: "", date: "2026-12-29" }], new Date(2026, 11, 23))).toBeNull();
	});

	it("sans heure : « C'est aujourd'hui ! » toute la journée", () => {
		const items = [{ name: "Noël", date: "2026-12-25", yearly: true }];
		expect(current(items, new Date(2026, 11, 25, 23, 59))).toMatchObject({ left: 0, message: "C'est aujourd'hui !" });
		expect(current(items, new Date(2026, 11, 26)).left).toBeGreaterThan(363 * 24 * HOUR);
	});

	it("deux événements arrivés : le dernier est annoncé", () => {
		const items = [{ name: "Anniversaire", date: "2026-12-26" }, { name: "Gâteau", date: "2026-12-26", time: "16:00" }];
		expect(current(items, new Date(2026, 11, 26, 16, 5))).toMatchObject({ name: "Gâteau", message: "C'est l'heure !" });
		expect(current(items, new Date(2026, 11, 26, 17, 5))).toMatchObject({ name: "Anniversaire", message: "C'est aujourd'hui !" });
	});

	it("tard le 31 décembre : le message passe minuit, puis l'année suivante", () => {
		const items = [{ name: "Vœux", date: "2020-12-31", time: "23:30", yearly: true }];
		expect(current(items, new Date(2027, 0, 1, 0, 10))).toMatchObject({ left: 0, message: "C'est l'heure !" });
		expect(target(items[0], new Date(2027, 0, 1, 0, 30))).toEqual(new Date(2027, 11, 31, 23, 30));
	});

	it("montre le plus proche, puis « C'est l'heure ! » pendant une heure, puis le suivant", () => {
		const items = [{ name: "Vacances", date: "2027-02-06" }, { name: "Départ", date: "2026-12-26", time: "14:30", icon: "plane", color: "#3498db" }];
		expect(current(items, new Date(2026, 11, 26, 12, 30))).toEqual({ name: "Départ", icon: "plane", color: "#3498db", left: 2 * HOUR, message: "C'est l'heure !" });
		expect(current(items, new Date(2026, 11, 26, 15, 29))).toMatchObject({ name: "Départ", left: 0 });
		expect(current(items, new Date(2026, 11, 26, 15, 30))).toMatchObject({ name: "Vacances" });
		expect(current(items, new Date(2026, 11, 27))).toMatchObject({ name: "Vacances", left: 41 * 24 * HOUR });
		expect(current(items, new Date(2026, 11, 27), 30)).toBeNull();
	});
});
