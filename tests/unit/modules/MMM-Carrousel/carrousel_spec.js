const Carrousel = require("../../../../modules/MMM-Carrousel/MMM-Carrousel");

const mod = (name, position = "top_left", order = undefined) => ({ name, data: { position, order } });
const names = (list) => list.map((m) => m.name).join();

describe("MMM-Carrousel", () => {
	it("prend les modules de l'endroit dans l'ordre de l'écran, sans l'alerte météo", () => {
		const modules = [mod("MMM-Vigilance"), mod("clock"), mod("calendar", "top_right"), mod("weather"), mod("alert", null)];
		expect(names(Carrousel.at(modules, "top_left"))).toBe("clock,weather");
		expect(names(Carrousel.at([mod("clock", "top_left", 5), mod("newsfeed", "top_left", 2)], "top_left"))).toBe("newsfeed,clock");
	});

	it("laisse affichés les modules fixes, reconnus par leur « order »", () => {
		const modules = [mod("clock", "top_left", 1), mod("weather", "top_left", 2), mod("weather", "top_left", 3)];
		expect(Carrousel.at(modules, "top_left", [1, 3])).toEqual([modules[1]]);
		// Sans « order » dans config.js, aucun module n'est pris pour un module fixe
		expect(Carrousel.at([mod("clock"), mod("weather")], "top_left", [1])).toHaveLength(2);
	});

	it("passe au suivant quand le temps est écoulé, en boucle", () => {
		const [a, b, c] = ["a", "b", "c"].map((n) => mod(n));
		const all = () => true;
		expect(Carrousel.next([a, b, c], null, all, true)).toBe(a);
		expect(Carrousel.next([a, b, c], a, all, false)).toBe(a);
		expect(Carrousel.next([a, b, c], a, all, true)).toBe(b);
		expect(Carrousel.next([a, b, c], c, all, true)).toBe(a);
	});

	it("saute un module vide, et quitte tout de suite celui qui se vide", () => {
		const [a, b, c] = ["a", "b", "c"].map((n) => mod(n));
		const without = (...out) => (m) => !out.includes(m);
		expect(Carrousel.next([a, b, c], a, without(b), true)).toBe(c);
		expect(Carrousel.next([a, b, c], a, without(a), false)).toBe(b);
		expect(Carrousel.next([a, b, c], a, without(b, c), true)).toBe(a);
		expect(Carrousel.next([a, b, c], a, without(a, b, c), false)).toBeNull();
	});
});
