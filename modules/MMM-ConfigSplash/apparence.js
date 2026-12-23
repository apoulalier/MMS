/*
 * Apparence du miroir choisie dans Config (section « Apparence ») : taille du texte, couleur des titres, marge autour de
 * l'écran, espace entre les modules. Traduit les choix en variables CSS (voir css/main.css et css/custom.css).
 * Un choix absent ou inconnu ne change rien : l'apparence habituelle reste.
 */
(function (root) {
	const TAILLES = { grande: "24px", "tres-grande": "28px" };
	const MARGES = { serree: "8px", large: "50px" };
	const ESPACES = { serre: "15px", large: "50px" }; // hauteur entre deux modules

	const choix = (table, cle) => (Object.hasOwn(table, cle) ? table[cle] : null);

	/** Variables CSS à poser sur la page, ex. { "--font-size": "24px" }. */
	function variablesApparence ({ taille, accent, marge, espace } = {}) {
		const variables = {};
		const police = choix(TAILLES, taille);
		if (police) variables["--font-size"] = police;
		if (/^#[0-9a-f]{6}$/i.test(accent || "")) variables["--color-accent"] = accent;
		const bord = choix(MARGES, marge);
		if (bord) for (const cote of ["top", "right", "bottom", "left"]) variables[`--gap-body-${cote}`] = bord;
		const hauteur = choix(ESPACES, espace);
		if (hauteur) variables["--gap-modules"] = hauteur;
		return variables;
	}

	if (typeof module !== "undefined" && module.exports) module.exports = { variablesApparence };
	else root.variablesApparence = variablesApparence;
}(typeof window === "undefined" ? globalThis : window));
