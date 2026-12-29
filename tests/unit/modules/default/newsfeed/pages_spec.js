const { toPages, pageDurations, MAX_PAGES } = require("../../../../../modules/default/newsfeed/pages");

const block = (text, heading = "") => ({ heading, text });
// Une page tient dans 100 caractères.
const fits = (blocks) => blocks.reduce((sum, { heading, text }) => sum + heading.length + text.length, 0) <= 100;
const texts = (pages) => pages.map((page) => page.map(({ text }) => text));

describe("Newsfeed pages", () => {
	it("keeps a short text on one page", () => {
		expect(texts(toPages([block("Court.")], fits))).toEqual([["Court."]]);
		expect(toPages([], fits)).toEqual([[]]);
	});

	it("puts as many whole paragraphs as possible on each page", () => {
		const [a, b, c] = ["a".repeat(60), "b".repeat(30), "c".repeat(50)];
		expect(texts(toPages([block(a), block(b), block(c)], fits))).toEqual([[a, b], [c]]);
	});

	it("splits a paragraph that is too long at the end of a sentence, in similar parts", () => {
		const sentence = "Monsieur M. Dupont est arrivé hier soir à Lyon.";
		const pages = toPages([block(Array(4).fill(sentence).join(" "), "Info")], fits);
		expect(texts(pages)).toEqual([[`${sentence} ${sentence}`], [`${sentence} ${sentence}`]]);
		expect(pages.map((page) => page[0].heading)).toEqual(["Info", ""]);
	});

	it("splits between words when a sentence is too long, without losing any", () => {
		const text = Array(60).fill("mot").join(" ");
		const pages = toPages([block(text)], fits);
		expect(pages.every(fits)).toBe(true);
		expect(texts(pages).flat().join(" ")).toBe(text);
	});

	it("limits the number of pages of a huge article", () => {
		const pages = toPages([block(Array(5000).fill("mot").join(" "))], fits);
		expect(pages).toHaveLength(MAX_PAGES);
		expect(pages.every((page) => page.length > 0)).toBe(true);
		expect(pages.at(-1).at(-1).text.endsWith("mot…")).toBe(true);
	});

	it("gives each page the time to be read, and at least the chosen duration in total", () => {
		const pages = [[block("a".repeat(510))], [block("b".repeat(17))]];
		expect(pageDurations(pages, 5000)).toEqual([30000, 10000]);
		expect(pageDurations(pages, 80000)).toEqual([60000, 20000]);
		expect(pageDurations([[block("Court.")]], 100000)).toEqual([100000]);
	});
});
