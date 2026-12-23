/*
 * Apparence du miroir choisie dans Config (section « Apparence ») : taille et contraste du texte, couleur des titres,
 * marge autour de l'écran. Traduit les choix en variables CSS (voir css/main.css et css/custom.css).
 * Un choix absent ou inconnu ne change rien : l'apparence habituelle reste.
 */
(function (root) {
	const TAILLES = { grande: "24px", "tres-grande": "28px" };
	const CONTRASTES = {
		doux: { "--color-text": "#888", "--color-text-dimmed": "#5c5c5c", "--color-text-bright": "#ccc" },
		fort: { "--color-text": "#ddd", "--color-text-dimmed": "#aaa", "--color-text-bright": "#fff" }
	};
	const MARGES = { serree: "8px", large: "50px" };

	const choix = (table, cle) => (Object.hasOwn(table, cle) ? table[cle] : null);

	/** Variables CSS à poser sur la page, ex. { "--font-size": "24px" }. */
	function variablesApparence ({ taille, contraste, accent, marge } = {}) {
		const variables = { ...choix(CONTRASTES, contraste) };
		const police = choix(TAILLES, taille);
		if (police) variables["--font-size"] = police;
		if (/^#[0-9a-f]{6}$/i.test(accent || "")) variables["--color-accent"] = accent;
		const bord = choix(MARGES, marge);
		if (bord) for (const cote of ["top", "right", "bottom", "left"]) variables[`--gap-body-${cote}`] = bord;
		return variables;
	}

	if (typeof module !== "undefined" && module.exports) module.exports = { variablesApparence };
	else root.variablesApparence = variablesApparence;
}(typeof window === "undefined" ? globalThis : window));
