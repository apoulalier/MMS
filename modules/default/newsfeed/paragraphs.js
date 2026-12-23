const { htmlToText } = require("html-to-text");

// Un flux peut publier l'article entier : au-delà, le texte ne tiendrait de toute façon pas sur le miroir.
const MAX_LENGTH = 20000;

const PARAGRAPH_BREAK = /(?:<br\s*\/?>\s*){2,}|<\/?(?:p|div|center|ul|ol|li|h[1-6]|blockquote)\b[^>]*>/i;
const LEADING_BREAKS = /^(?:\s|<br\s*\/?>)+/i;
// Un intertitre est en gras et seul sur sa ligne ; du gras au milieu d'une phrase n'en est pas un.
const HEADING = /^<(b|strong)>([^<]*)<\/\1>\s*<br\s*\/?>/i;

/**
 * Converts a piece of HTML to one line of plain text.
 * @param {string} html The HTML.
 * @param {boolean} withLinks False to leave out the text of the links.
 * @returns {string} The text.
 */
function toLine (html, withLinks = true) {
	return htmlToText(html, {
		wordwrap: false,
		selectors: [
			withLinks ? { selector: "a", options: { ignoreHref: true, noAnchorUrl: true } } : { selector: "a", format: "skip" },
			{ selector: "br", format: "inlineSurround", options: { prefix: " " } },
			{ selector: "img", format: "skip" }
		]
	}).replace(/\s+/g, " ").trim();
}

/**
 * Finds what all headings start with, up to a separator: « Horoscope Cancer - » for « Horoscope Cancer - Amour »,
 * « Horoscope Cancer - Argent »…
 * @param {string[]} headings The headings.
 * @returns {string} The common start, empty if there is none.
 */
function commonPrefix (headings) {
	if (headings.length < 2) return "";
	let prefix = headings[0];
	for (const heading of headings) {
		while (!heading.startsWith(prefix)) prefix = prefix.slice(0, -1);
	}
	return prefix.match(/^.*(?:\s[-–|]|:)\s/)?.[0] ?? "";
}

/**
 * Splits the description of a news item into paragraphs, without the blocks made only of links (ads, « read more »).
 * @param {string} html The description, as published in the feed.
 * @returns {{heading: string, text: string}[]} The paragraphs.
 */
function toParagraphs (html) {
	const source = String(html).slice(0, MAX_LENGTH);
	const paragraphs = [];
	const linksOnly = [];
	for (const part of source.split(PARAGRAPH_BREAK)) {
		const block = part.replace(LEADING_BREAKS, "");
		if (!(/[\p{L}\p{N}]/u).test(toLine(block, false))) {
			const links = toLine(block);
			if (links) linksOnly.push({ heading: "", text: links });
			continue;
		}
		const match = block.match(HEADING);
		const text = toLine(match ? block.slice(match[0].length) : block);
		if (match && text) paragraphs.push({ heading: toLine(match[2]), text });
		else paragraphs.push({ heading: "", text: text || toLine(block) });
	}

	const prefix = commonPrefix(paragraphs.map((paragraph) => paragraph.heading).filter(Boolean));
	for (const paragraph of paragraphs) {
		if (paragraph.heading) paragraph.heading = paragraph.heading.slice(prefix.length).replace(/\s*:$/, "");
	}

	// Rien d'autre que des liens : mieux vaut les montrer que de ne rien afficher.
	return paragraphs.length > 0 ? paragraphs : linksOnly;
}

module.exports = { toParagraphs };
