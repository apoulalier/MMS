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

	it("goes on one item, then page by page, at each step of MMM-Carrousel", () => {
		const items = ["a", "b", "c"].map((hash) => ({ hash }));
		const pages = { a: 1, b: 2, c: 1 };
		const feed = Object.create(newsfeed);
		Object.assign(feed, { config: { descriptionLines: 0, updateInterval: 10000, animationSpeed: 0 }, newsItems: [], activeItem: 0, paged: null, inCarousel: true });
		feed.updateDom = () => { feed.activeItemHash = feed.newsItems[feed.activeItem]?.hash; };
		expect(feed.carouselStep(true)).toBeNull();
		feed.newsItems = items;
		const show = (first) => [feed.carouselStep(first), feed.activeItemHash];
		expect(show(true)).toEqual([{ ms: 10000, more: false }, "a"]);
		expect(show(false)[1]).toBe("b");
		// New item on top: the next one is still the next one
		feed.newsItems = [{ hash: "new" }, ...items];
		expect(show(true)[1]).toBe("c");
		expect(show(true)[1]).toBe("new");

		feed.isPaging = () => true;
		feed.getPaged = () => {
			const { hash } = feed.newsItems[feed.activeItem];
			if (feed.paged?.hash !== hash) feed.paged = { hash, pages: Array(pages[hash]).fill([]), durations: [12000, 13000], index: 0 };
			return feed.paged;
		};
		expect(show(true)).toEqual([{ ms: 12000, more: false }, "a"]);
		expect(show(true)).toEqual([{ ms: 12000, more: true }, "b"]);
		expect(show(false)).toEqual([{ ms: 13000, more: false }, "b"]);
		expect(show(true)[1]).toBe("c");
	});

	it("removes tags at the start", () => {
		expect(newsfeed.removeTags("PUB | PUB Texte", ["PUB"], "start")).toBe("Texte");
	});

	it("keeps the news of the other feeds when one fails", () => {
		const feed = Object.create(newsfeed);
		let draws = 0;
		Object.assign(feed, { config: { feeds: [] }, newsItems: [], activeItem: 0, translate: (key) => key, scheduleUpdateInterval: () => draws++ });
		feed.socketNotificationReceived("NEWSFEED_ERROR", { error_type: "X" });
		expect([feed.getTemplateData().error, draws]).toEqual(["X", 1]);
		global.moment = () => ({ fromNow: () => "" });
		feed.newsItems = [{ hash: "a", title: "A", url: "u" }];
		feed.getUrlPrefix = () => "";
		feed.socketNotificationReceived("NEWSFEED_ERROR", { error_type: "X" });
		expect([feed.getTemplateData().title, draws]).toEqual(["A", 1]);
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
