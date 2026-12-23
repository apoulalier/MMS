/*
 * Apparence du miroir choisie dans Config (section « Apparence ») : police, taille du texte, couleur des titres, marge
 * autour de l'écran, espace entre les modules. Traduit les choix en variables CSS (voir css/main.css et css/custom.css).
 * Un choix absent ou inconnu ne change rien : l'apparence habituelle reste.
 */
(function (root) {
	const TAILLES = { petite: "17px", grande: "24px", "tres-grande": "28px" };
	const MARGES = { serree: "8px", large: "50px" };
	const ESPACES = { serre: "15px", large: "50px" }; // hauteur entre deux modules

	// Police → paquet @fontsource (dépendances npm : aucun accès Internet à l'affichage) et graisses chargées. La graisse 100
	// des compliments prend la plus fine de la liste : celle de Jost est illisible de loin, Lora n'a rien sous 400.
	const POLICES = {
		nunito: { nom: "Nunito", paquet: "nunito", graisses: [200, 300, 400, 700] },
		jost: { nom: "Jost", paquet: "jost", graisses: [200, 300, 400, 700] },
		lora: { nom: "Lora", paquet: "lora", graisses: [400, 700] },
		atkinson: { nom: "Atkinson Hyperlegible Next", paquet: "atkinson-hyperlegible-next", graisses: [200, 300, 400, 700] },
		inter: { nom: "Inter", paquet: "inter", graisses: [100, 300, 400, 700] }
	};

	const choix = (table, cle) => (Object.hasOwn(table, cle) ? table[cle] : null);

	/** Variables CSS à poser sur la page, ex. { "--font-size": "24px" }. */
	function variablesApparence ({ police, taille, accent, marge, espace } = {}) {
		const variables = {};
		const famille = choix(POLICES, police);
		if (famille) variables["--font-primary"] = variables["--font-secondary"] = `"${famille.nom}"`;
		const corps = choix(TAILLES, taille);
		if (corps) variables["--font-size"] = corps;
		if (/^#[0-9a-f]{6}$/i.test(accent || "")) variables["--color-accent"] = accent;
		const bord = choix(MARGES, marge);
		if (bord) for (const cote of ["top", "right", "bottom", "left"]) variables[`--gap-body-${cote}`] = bord;
		const hauteur = choix(ESPACES, espace);
		if (hauteur) variables["--gap-modules"] = hauteur;
		return variables;
	}

	/** Feuilles de style de la police choisie (aucune pour Roboto Condensed, déjà dans css/roboto.css). */
	function feuillesPolice ({ police } = {}) {
		const famille = choix(POLICES, police);
		return famille ? famille.graisses.map((graisse) => `node_modules/@fontsource/${famille.paquet}/${graisse}.css`) : [];
	}

	if (typeof module !== "undefined" && module.exports) module.exports = { variablesApparence, feuillesPolice };
	else Object.assign(root, { variablesApparence, feuillesPolice });
}(typeof window === "undefined" ? globalThis : window));
