describe("Newsfeed tags", () => {
	let newsfeed;

	beforeAll(() => {
		global.Module = { register: (name, definition) => (newsfeed = definition) };
		require("../../../../../modules/default/newsfeed/newsfeed");
	});

	const tags = ["(C) AsiaFlash.com", "Horoscope quotidien", "Tarot gratuit"];

	it("removes all the tags at the end, whatever separates them", () => {
		expect(newsfeed.removeTags("Texte. Tarot gratuit | Horoscope quotidien   (C) AsiaFlash.com ", tags, "end")).toBe("Texte.");
	});

	it("removes tags at the start", () => {
		expect(newsfeed.removeTags("PUB | PUB Texte", ["PUB"], "start")).toBe("Texte");
	});

	it("leaves the text as it is without a tag to remove", () => {
		expect(newsfeed.removeTags("Texte | ", tags, "end")).toBe("Texte | ");
		expect(newsfeed.removeTags("Texte", ["", "Autre"], "end")).toBe("Texte");
	});

	it("removes tags from the paragraphs too", () => {
		const item = { description: "Un. Pub", paragraphs: [{ heading: "", text: "Un." }, { heading: "", text: "Pub" }] };
		newsfeed.removeDescriptionTags(item, ["Pub"], "end");
		expect(item).toEqual({ description: "Un.", paragraphs: [{ heading: "", text: "Un." }] });
	});
});
