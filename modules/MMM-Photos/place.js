/*
 * Place libre pour la photo « Au milieu » : entre les colonnes de gauche et de droite, sous ce qui est en haut, au-dessus de ce
 * qui est en bas. Rien ici ne dépend de la page : les mesures viennent du module.
 * Les marges { left, right, top, bottom } sont des distances depuis les bords de l'écran, en px.
 */
(function (root) {
  const MIN_WIDTH = 320;
  const MIN_HEIGHT = 240;

  /**
   * Marges à laisser aux autres modules.
   * @param {{width: number, height: number}} screen écran
   * @param {{side: string, rect: object}[]} blocks modules visibles et leur côté : left, right, top ou bottom
   * @param {number} edge marge au bord de l'écran
   * @param {number} gap espace entre la photo et un module
   * @returns {object} marges
   */
  function margins (screen, blocks, edge, gap) {
    const result = { left: edge, right: edge, top: edge, bottom: edge };
    for (const { side, rect } of blocks) {
      const used = { left: rect.right, right: screen.width - rect.left, top: rect.bottom, bottom: screen.height - rect.top }[side];
      result[side] = Math.max(result[side], used + gap);
    }
    return result;
  }

  /** Marges qui conviennent aux deux : la plus grande de chaque côté. */
  function widest (a, b) {
    return Object.fromEntries(Object.keys(b).map((side) => [side, Math.max(a?.[side] ?? 0, b[side])]));
  }

  /**
   * Cadre de la photo. Il reste au milieu de l'écran, sauf si une colonne large lui ferait perdre plus d'un quart de sa largeur.
   * @param {{width: number, height: number}} screen écran
   * @param {object} m marges
   * @returns {{x: number, y: number, width: number, height: number}} centre et taille
   */
  function box (screen, m) {
    const free = screen.width - m.left - m.right;
    const centered = screen.width - 2 * Math.max(m.left, m.right);
    const middle = centered >= free * 0.75;
    return {
      x: middle ? screen.width / 2 : m.left + free / 2,
      y: (m.top + screen.height - m.bottom) / 2,
      width: Math.max(MIN_WIDTH, middle ? centered : free),
      height: Math.max(MIN_HEIGHT, screen.height - m.top - m.bottom)
    };
  }

  const api = { margins, widest, box };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.photosPlace = api;
}(typeof window === "undefined" ? globalThis : window));
