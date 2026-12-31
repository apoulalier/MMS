const { margins, widest, box } = require("../../../../modules/MMM-Photos/place");

describe("MMM-Photos : place entre les autres modules", () => {
	const screen = { width: 1920, height: 1080 };
	const base = { width: 960, height: 810 };
	const block = (position, left, top, right, bottom) => ({ position, rect: { left, top, right, bottom } });
	const clock = block("top_left", 20, 20, 300, 120);
	const agenda = block("top_right", 1650, 20, 1900, 400);
	const news = (top) => block("bottom_bar", 20, top, 1900, 1060);
	const read = (position, blocks, siblings = 0) => margins({ screen, position, blocks, siblings, edge: 20, gap: 30, base });
	const size = (position, blocks, siblings) => box(screen, position, read(position, blocks, siblings), base);

	it("au centre, s'arrête avant chaque module et reste au milieu de l'écran", () => {
		expect(read("middle_center", [clock, agenda, news(900)])).toEqual({ left: 330, right: 300, top: 20, bottom: 210 });
		expect(size("middle_center", [clock, agenda, news(900)])).toEqual({ x: 960, y: 445, width: 1260, height: 850 });
		expect(size("middle_center", [])).toEqual({ x: 960, y: 540, width: 1880, height: 1040 });
	});

	it("au centre, tient compte de l'ordre de haut en bas et des modules du même endroit", () => {
		const middle = block("middle_center", 0, 500, 1920, 560);
		expect(read("upper_third", [middle])).toMatchObject({ top: 20, bottom: 610 });
		expect(read("lower_third", [middle])).toMatchObject({ top: 590, bottom: 20 });
		expect(size("top_center", [news(900)], 100)).toMatchObject({ height: 750 });
		expect(size("bottom_center", [news(900)], 100)).toMatchObject({ height: 750 });
	});

	it("se décale si une colonne large lui prendrait trop de place", () => {
		expect(box(screen, "middle_center", { left: 900, right: 20, top: 20, bottom: 20 })).toMatchObject({ x: 1400, width: 1000 });
	});

	it("dans un coin, garde sa taille sauf si elle touche un module", () => {
		expect(size("top_left", [agenda, news(900)])).toEqual({ width: 960, height: 810 });
		expect(size("top_left", [news(700)])).toEqual({ width: 960, height: 650 });
		expect(size("top_left", [block("top_right", 800, 20, 1900, 400)])).toEqual({ width: 750, height: 810 });
		// En bas à droite, sans toucher : rien ne change. Sous la photo, dans la même colonne : elle rétrécit
		expect(size("top_left", [block("bottom_right", 1600, 500, 1900, 1060)])).toEqual({ width: 960, height: 810 });
		expect(size("top_left", [block("bottom_left", 20, 600, 260, 1060)])).toEqual({ width: 960, height: 550 });
		expect(size("bottom_right", [clock, agenda, news(960)])).toEqual({ width: 960, height: 500 });
		expect(size("top_left", [block("top_bar", 20, 20, 1900, 120), news(700)], 80)).toEqual({ width: 960, height: 440 });
	});

	it("dans un bandeau, laisse la place de la colonne la plus remplie", () => {
		expect(size("top_bar", [])).toEqual({ width: 960, height: 810 });
		expect(size("top_bar", [clock, agenda, news(960)])).toEqual({ width: 960, height: 500 });
	});

	it("garde la plus grande marge vue, et une taille minimum", () => {
		const seen = widest(read("middle_center", [news(1000)]), read("middle_center", [news(900)]));
		expect(seen.bottom).toBe(210);
		expect(widest(null, seen)).toEqual(seen);
		expect(box(screen, "middle_center", { left: 950, right: 950, top: 600, bottom: 600 })).toMatchObject({ width: 320, height: 240 });
	});
});
