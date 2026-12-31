const { margins, widest, box } = require("../../../../modules/MMM-Photos/place");

describe("MMM-Photos : place libre", () => {
	const screen = { width: 1920, height: 1080 };
	const clock = { side: "left", rect: { left: 20, right: 300, top: 20, bottom: 120 } };
	const agenda = { side: "right", rect: { left: 1650, right: 1900, top: 20, bottom: 400 } };
	const news = (top) => ({ side: "bottom", rect: { left: 20, right: 1900, top, bottom: 1060 } });

	it("s'arrête avant chaque module, et reste au milieu de l'écran", () => {
		const m = margins(screen, [clock, agenda, news(900)], 20, 30);
		expect(m).toEqual({ left: 330, right: 300, top: 20, bottom: 210 });
		expect(box(screen, m)).toEqual({ x: 960, y: 445, width: 1260, height: 850 });
	});

	it("prend tout l'écran sans autre module, aux marges près", () => {
		expect(box(screen, margins(screen, [], 20, 30))).toEqual({ x: 960, y: 540, width: 1880, height: 1040 });
	});

	it("se décale si une colonne large lui prendrait trop de place", () => {
		expect(box(screen, { left: 900, right: 20, top: 20, bottom: 20 })).toMatchObject({ x: 1400, width: 1000 });
	});

	it("garde la plus grande marge vue, et une taille minimum", () => {
		const seen = widest(margins(screen, [news(1000)], 20, 30), margins(screen, [news(900)], 20, 30));
		expect(seen.bottom).toBe(210);
		expect(widest(null, seen)).toEqual(seen);
		expect(box(screen, { left: 950, right: 950, top: 600, bottom: 600 })).toMatchObject({ width: 320, height: 240 });
	});
});
