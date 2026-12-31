/*
 * Place de la photo entre les autres modules. Rien ici ne dépend de la page : les mesures viennent du module.
 *
 * Au centre de l'écran (« Au milieu », « Au centre… », « En haut au centre », « En bas au centre ») : la photo remplit la place libre.
 * Dans un coin ou un bandeau : elle garde sa taille habituelle, et rétrécit seulement si elle touche un autre module.
 *
 * Les marges { left, right, top, bottom } sont des distances depuis les bords de l'écran, en px. Dans un coin ou un bandeau, seuls
 * right et bottom servent : la largeur et la hauteur qu'on ne peut pas prendre.
 */
(function (root) {
  const MIN_WIDTH = 320;
  const MIN_HEIGHT = 240;
  const FILLED = ["top_center", "upper_third", "middle_center", "lower_third", "bottom_center"];

  // De haut en bas : un module plus haut limite le dessus de la photo, un module plus bas le dessous
  const RANKS = { top_bar: 0, top_left: 1, top_center: 1, top_right: 1, upper_third: 2, middle_center: 3, lower_third: 4, bottom_left: 5, bottom_center: 5, bottom_right: 5, bottom_bar: 6 };
  const isTop = (position) => RANKS[position] <= 1;
  const isBar = (position) => position.endsWith("_bar");
  const column = (position) => (/_(left|right)$/).exec(position)?.[1] || "center";

  const fills = (position) => FILLED.includes(position);

  /**
   * Marges à laisser aux autres modules.
   * @param {object} options
   * @param {{width: number, height: number}} options.screen écran
   * @param {string} options.position endroit de la photo, ex. "top_left"
   * @param {{position: string, rect: object}[]} options.blocks modules visibles aux autres endroits
   * @param {number} [options.siblings] hauteur des modules du même endroit
   * @param {number} options.edge marge au bord de l'écran
   * @param {number} options.gap espace entre la photo et un module
   * @param {{width: number, height: number}} [options.base] taille habituelle
   * @returns {object} marges
   */
  function margins (options) {
    if (fills(options.position)) return filled(options);
    return isBar(options.position) ? inBar(options) : inCorner(options);
  }

  function filled ({ screen, position, blocks, siblings = 0, edge, gap }) {
    const result = { left: edge, right: edge, top: edge, bottom: edge };
    const need = (side, used) => { result[side] = Math.max(result[side], used + gap); };
    for (const { position: other, rect } of blocks) {
      if (column(other) === "left") need("left", rect.right);
      else if (column(other) === "right") need("right", screen.width - rect.left);
      else if (RANKS[other] < RANKS[position]) need("top", rect.bottom);
      else need("bottom", screen.height - rect.top);
    }
    result[isTop(position) ? "top" : "bottom"] += siblings;
    return result;
  }

  function inCorner ({ screen, position, blocks, siblings = 0, edge, gap, base }) {
    const top = isTop(position);
    const left = column(position) === "left";
    // Distances depuis le coin : l'écran est lu comme si la photo était toujours en haut à gauche
    const near = ({ rect }) => ({ x: left ? rect.left : screen.width - rect.right, y: top ? rect.top : screen.height - rect.bottom, endY: top ? rect.bottom : screen.height - rect.top });
    let start = edge;
    let width = screen.width - 2 * edge;
    let end = screen.height - edge;
    for (const block of blocks) {
      const { x, y, endY } = near(block);
      const sameSide = top ? RANKS[block.position] <= 1 : RANKS[block.position] >= 5;
      if (sameSide && isBar(block.position)) start = Math.max(start, endY + gap);
      else if (sameSide) width = Math.min(width, x - gap - edge);
      else if (x < edge + base.width) end = Math.min(end, y - gap);
    }
    return { left: 0, top: 0, right: screen.width - width, bottom: screen.height - (end - start - siblings) };
  }

  // Un bandeau pousse ce qui est à côté dans les trois colonnes : la plus remplie donne la hauteur qui reste
  function inBar ({ screen, position, blocks, siblings = 0, edge, gap }) {
    const used = { left: 0, center: 0, right: 0, bar: 0 };
    for (const { position: other, rect } of blocks) used[isBar(other) ? "bar" : column(other)] += rect.bottom - rect.top + gap;
    const taken = 2 * edge + siblings + used.bar + Math.max(used.left, used.center, used.right);
    return { left: 0, top: 0, right: 2 * edge, bottom: taken };
  }

  /** Marges qui conviennent aux deux : la plus grande de chaque côté. */
  function widest (a, b) {
    return Object.fromEntries(Object.keys(b).map((side) => [side, Math.max(a?.[side] ?? 0, b[side])]));
  }

  /**
   * Taille de la photo, et centre voulu pour celles qui remplissent la place. Elles restent au milieu de l'écran, sauf si une
   * colonne large leur ferait perdre plus d'un quart de leur largeur.
   * @param {{width: number, height: number}} screen écran
   * @param {string} position endroit de la photo
   * @param {object} m marges
   * @param {{width: number, height: number}} [base] taille habituelle
   * @returns {{x: number|undefined, y: number|undefined, width: number, height: number}} centre et taille
   */
  function box (screen, position, m, base) {
    const free = screen.width - m.left - m.right;
    const height = screen.height - m.top - m.bottom;
    if (!fills(position)) {
      return { width: Math.max(MIN_WIDTH, Math.min(base.width, free)), height: Math.max(MIN_HEIGHT, Math.min(base.height, height)) };
    }
    const centered = screen.width - 2 * Math.max(m.left, m.right);
    const middle = centered >= free * 0.75;
    return {
      x: middle ? screen.width / 2 : m.left + free / 2,
      y: (m.top + screen.height - m.bottom) / 2,
      width: Math.max(MIN_WIDTH, middle ? centered : free),
      height: Math.max(MIN_HEIGHT, height)
    };
  }

  const api = { fills, margins, widest, box };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.photosPlace = api;
}(typeof window === "undefined" ? globalThis : window));
