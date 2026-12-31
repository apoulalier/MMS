/*
 * Découpe une actualité en pages qui tiennent dans la hauteur maximum (option descriptionLines), et calcule leur durée.
 * La place est mesurée par la fonction `fits`, fournie par le module : rien ici ne dépend de la page.
 */
(function (root) {
	const MAX_PAGES = 12;
	const READING_SPEED = 17; // caractères par seconde
	const MIN_PAGE_DURATION = 10 * 1000;

	// Fin de phrase suivie d'une espace, sauf après une abréviation courte (« M. Dupont », « Dr. Martin »).
	const SENTENCE_END = /(?<=[.!?…][»")]?)(?<!(?:^|[\s(])\p{L}{1,2}\.)\s+/u;

	const lengthOf = (page) => page.reduce((total, block) => total + block.heading.length + block.text.length, 0);

	/**
	 * Répartit des morceaux de texte en `count` parts de longueurs proches.
	 * @param units
	 * @param count
	 */
	function distribute (units, count) {
		const total = units.reduce((sum, unit) => sum + unit.length + 1, 0);
		const parts = [];
		let part = [];
		let done = 0;
		for (const unit of units) {
			if (part.length > 0 && parts.length < count - 1 && done + unit.length / 2 > (total * (parts.length + 1)) / count) {
				parts.push(part.join(" "));
				part = [];
			}
			part.push(unit);
			done += unit.length + 1;
		}
		parts.push(part.join(" "));
		return parts;
	}

	/**
	 * Découpe un paragraphe trop long, à la fin d'une phrase si possible, sinon entre deux mots.
	 * @param root0
	 * @param root0.heading
	 * @param root0.text
	 * @param fits
	 */
	function splitParagraph ({ heading, text }, fits) {
		const toBlocks = (parts) => parts.map((part, index) => ({ heading: index === 0 ? heading : "", text: part }));
		const words = text.split(/\s+/);
		for (const units of [text.split(SENTENCE_END), words]) {
			for (let count = 2; count <= Math.min(units.length, MAX_PAGES * 2); count++) {
				const blocks = toBlocks(distribute(units, count));
				if (blocks.every((block) => fits([block]))) return blocks;
			}
		}
		// Texte démesuré : les premières pages suffisent, la suite est coupée par MAX_PAGES.
		const blocks = [];
		let start = 0;
		while (start < words.length && blocks.length <= MAX_PAGES) {
			let size = 1;
			let step = 64;
			while (step >= 1) {
				const next = { heading: blocks.length === 0 ? heading : "", text: words.slice(start, start + size + step).join(" ") };
				if (start + size + step <= words.length && fits([next])) size += step;
				else step = Math.floor(step / 2);
			}
			blocks.push({ heading: blocks.length === 0 ? heading : "", text: words.slice(start, start + size).join(" ") });
			start += size;
		}
		return blocks;
	}

	/**
	 * Répartit les paragraphes en pages. Un paragraphe reste entier s'il tient sur une page.
	 * @param {{heading: string, text: string}[]} paragraphs Les paragraphes.
	 * @param {(page: object[]) => boolean} fits Dit si ces paragraphes tiennent ensemble dans la hauteur prévue.
	 * @returns {{heading: string, text: string}[][]} Les pages, au moins une.
	 */
	function toPages (paragraphs, fits) {
		const pages = [];
		let page = [];
		for (const paragraph of paragraphs) {
			if (pages.length > MAX_PAGES) break;
			const blocks = fits([paragraph]) ? [paragraph] : splitParagraph(paragraph, fits);
			for (const block of blocks) {
				if (page.length > 0 && !fits([...page, block])) {
					pages.push(page);
					page = [];
				}
				page.push(block);
			}
		}
		pages.push(page);
		if (pages.length > MAX_PAGES) {
			pages.length = MAX_PAGES;
			const last = pages[MAX_PAGES - 1];
			const end = last[last.length - 1];
			last[last.length - 1] = { ...end, text: `${end.text.replace(/[\s.…]+$/, "")}…` };
		}
		return pages;
	}

	/**
	 * Durée d'affichage de chaque page : le temps de la lire, et au total au moins la durée réglée pour une actualité.
	 * @param {object[][]} pages Les pages.
	 * @param {number} updateInterval Durée réglée pour une actualité, en ms.
	 * @returns {number[]} Durées en ms.
	 */
	function pageDurations (pages, updateInterval) {
		if (pages.length <= 1) return [updateInterval];
		const durations = pages.map((page) => Math.max(MIN_PAGE_DURATION, (lengthOf(page) / READING_SPEED) * 1000));
		const total = durations.reduce((sum, duration) => sum + duration, 0);
		const stretch = Math.max(1, updateInterval / total);
		return durations.map((duration) => Math.round(duration * stretch));
	}

	const api = { toPages, pageDurations, MAX_PAGES };
	if (typeof module !== "undefined" && module.exports) module.exports = api;
	else root.newsfeedPages = api;
}(typeof window === "undefined" ? globalThis : window));
