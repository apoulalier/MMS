const { toParagraphs } = require("../../../../../modules/default/newsfeed/paragraphs");

describe("Newsfeed paragraphs", () => {
	it("finds the headings, drops what they all start with and the blocks made only of links", () => {
		const html = "<p><a href=\"x\">Tout lire</a></p> <br/><center><a href=\"x\"><img src=\"y\"/></a></center> <br><br>"
		  + "<b>Horoscope Cancer - Santé</b><br> Bonne forme. <br><br><b>Horoscope Cancer - Sortie</b><br> 451 <br><br>"
		  + "<center><a href=\"x\">Tarot</a> | <a href=\"x\">Horoscope</a><br><a href=\"x\">(C) Example</a></center>";
		expect(toParagraphs(html)).toEqual([
			{ heading: "Santé", text: "Bonne forme." },
			{ heading: "Sortie", text: "451" }
		]);
	});

	it("keeps a plain text, and the links inside a sentence", () => {
		expect(toParagraphs("Un texte\n simple &amp; court.")).toEqual([{ heading: "", text: "Un texte simple & court." }]);
		expect(toParagraphs("<p>Voir <a href=\"x\">ce site</a> demain.</p>")).toEqual([{ heading: "", text: "Voir ce site demain." }]);
	});

	it("does not take bold words for a heading", () => {
		expect(toParagraphs("<b>Rugby</b> : victoire.")).toEqual([{ heading: "", text: "Rugby : victoire." }]);
	});

	it("shows the links when there is nothing else, and nothing for an empty text", () => {
		expect(toParagraphs("<ul><li><a href=\"x\">Une info</a></li></ul>")).toEqual([{ heading: "", text: "Une info" }]);
		expect(toParagraphs("")).toEqual([]);
	});
});
