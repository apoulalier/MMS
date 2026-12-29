const Vigilance = require("../../../../modules/MMM-Vigilance/MMM-Vigilance");

// Heures locales : le test donne le même résultat dans tous les fuseaux
const at = (day, hour, minute = 0) => new Date(2026, 11, day, hour, minute);
const alert = (phenomenon, color, begin, end) => ({ phenomenon, color, begin: begin.toISOString(), end: end.toISOString() });
const NOW = at(23, 16);

describe("MMM-Vigilance", () => {
	it("dit quand l'alerte s'applique", () => {
		const when = (begin, end) => Vigilance.when(alert(3, "orange", begin, end), NOW);
		expect(when(at(23, 12), at(23, 22))).toBe("jusqu'à 22 h");
		expect(when(at(23, 12), at(24, 0))).toBe("jusqu'à minuit");
		expect(when(at(23, 12), at(24, 6, 30))).toBe("jusqu'à demain 6 h 30");
		expect(when(at(23, 12), at(25, 0))).toBe("jusqu'à demain minuit");
		expect(when(at(23, 18), at(23, 22))).toBe("de 18 h à 22 h");
		expect(when(at(24, 6), at(24, 18))).toBe("demain de 6 h à 18 h");
		expect(when(at(23, 20), at(24, 6))).toBe("de 20 h à demain 6 h");
	});

	it("montre les rouges d'abord et retire les alertes finies", () => {
		const lines = Vigilance.lines([
			alert(1, "orange", at(23, 10), at(23, 20)),
			alert(5, "rouge", at(24, 6), at(24, 12)),
			alert(3, "orange", at(23, 8), at(23, 16))
		], NOW);
		expect(lines).toEqual([
			{ color: "rouge", name: "Neige-verglas", icon: "snowflake", when: "demain de 6 h à 12 h" },
			{ color: "orange", name: "Vent violent", icon: "wind", when: "jusqu'à 20 h" }
		]);
	});

	it("même phénomène : annonce une aggravation, pas la suite moins grave", () => {
		const orange = alert(3, "orange", at(23, 12), at(23, 18));
		const red = alert(3, "rouge", at(23, 18), at(23, 21));
		const after = alert(3, "orange", at(23, 21), at(24, 0));
		const texts = (now) => Vigilance.lines([orange, red, after], now).map((l) => `${l.color} ${l.when}`);
		expect(texts(NOW)).toEqual(["rouge de 18 h à 21 h", "orange jusqu'à 18 h"]);
		expect(texts(at(23, 19))).toEqual(["rouge jusqu'à 21 h"]);
		expect(texts(at(23, 22))).toEqual(["orange jusqu'à minuit"]);
		expect(texts(at(24, 0))).toEqual([]);
	});

	it("ignore un phénomène inconnu", () => {
		expect(Vigilance.lines([alert(42, "rouge", at(23, 10), at(23, 20))], NOW)).toEqual([]);
	});

	it("cite la source et la date de mise à jour", () => {
		expect(Vigilance.source(at(23, 16, 4).toISOString(), NOW)).toBe("Météo-France, mis à jour à 16 h 04");
		expect(Vigilance.source(at(23, 16).toISOString(), NOW, "Finistère")).toBe("Finistère · Météo-France, mis à jour à 16 h");
		expect(Vigilance.source(at(22, 16).toISOString(), NOW)).toBe("Météo-France, mis à jour le 22 décembre à 16 h");
		expect(Vigilance.source(new Date(2027, 0, 1, 16).toISOString(), new Date(2027, 0, 3, 9))).toBe("Météo-France, mis à jour le 1er janvier à 16 h");
	});
});
