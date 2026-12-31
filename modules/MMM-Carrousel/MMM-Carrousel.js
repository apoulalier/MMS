/* MagicMirror
 * Module : MMM-Carrousel
 *
 * Affiche à tour de rôle les modules placés à un même endroit, au lieu de les empiler. Il n'a pas d'affichage à lui : il cache
 * et montre les autres avec un verrou à son nom (lockString), sans toucher à leurs mises à jour. Un module qui n'a rien à
 * montrer (aucun rappel aujourd'hui) ou qui se cache lui-même passe son tour.
 *
 * Un module qui fait défiler des éléments (actualités, photos) a une fonction carouselStep(first) : elle montre l'élément
 * suivant et donne { ms, more }, sa durée et s'il a une suite (pages d'un texte). C'est alors le carrousel qui le fait avancer,
 * et le module, qui voit inCarousel, n'a plus de minuterie : rien ne défile pendant qu'il est caché.
 */
const Carrousel = {
  // Jamais cachés : une alerte météo ou un message du service doit rester visible
  ALWAYS: ["MMM-Vigilance", "MMM-ConfigSplash", "helloworld"],

  /**
   * Modules qui tournent à un endroit, dans l'ordre où l'écran les empile (« order », puis ordre de config.js).
   * @param {object[]} modules tous les modules
   * @param {string} position endroit
   * @param {number[]} fixed « order » des modules qui restent affichés (plusieurs modules peuvent avoir le même nom)
   * @returns {object[]} modules qui tournent
   */
  at (modules, position, fixed = []) {
    return modules
      .filter((m) => m.data.position === position && !this.ALWAYS.includes(m.name) && !fixed.includes(m.data.order))
      .map((module, i) => ({ module, i, order: Number.isInteger(module.data.order) ? module.data.order : 0 }))
      .sort((a, b) => a.order - b.order || a.i - b.i)
      .map(({ module }) => module);
  },

  /**
   * Module à montrer : le suivant qui a quelque chose à montrer, en boucle.
   * @param {object[]} modules modules de l'endroit, dans l'ordre
   * @param {object|null} current module affiché
   * @param {(module: object) => boolean} ready a quelque chose à montrer
   * @param {boolean} due le temps du module affiché est écoulé
   * @returns {object|null} le module affiché s'il doit rester, null si aucun n'est prêt
   */
  next (modules, current, ready, due) {
    if (current && !due && ready(current)) return current;
    const from = modules.indexOf(current);
    const turn = modules.map((_, i) => modules[(from + 1 + i) % modules.length]);
    return turn.find(ready) || null;
  },

  /**
   * Suite pour le module affiché. Un élément commencé n'est jamais coupé, même plus long que le temps du carrousel ; un
   * autre ne commence que s'il tient dans le temps qui reste.
   * @param {object} times
   * @param {number} times.now maintenant, en ms
   * @param {number} times.since début du passage
   * @param {number} times.slot temps du carrousel
   * @param {number} [times.stepSince] début de l'élément affiché
   * @param {{ms: number, more: boolean}|null} [times.step] élément affiché, null si le module n'en a pas
   * @returns {string} "stay", "step" (élément suivant) ou "leave"
   */
  action ({ now, since, slot, stepSince, step }) {
    if (step) {
      if (now - stepSince < step.ms) return "stay";
      if (step.more) return "step";
      // 1 s de marge : le carrousel regarde l'heure une fois par seconde
      if (now + step.ms <= since + slot + 1000) return "step";
    }
    return now - since >= slot ? "leave" : "stay";
  }
};

if (typeof module !== "undefined") module.exports = Carrousel;

if (typeof Module !== "undefined") {
  const FADE = 500;

  Module.register("MMM-Carrousel", {
    defaults: {
      positions: [], // ex. ["top_left", "bottom_right"]
      fixed: [], // « order » des modules qui restent affichés, ex. [1]
      seconds: 15 // durée de chaque module
    },

    start () {
      this.zones = [];
    },

    notificationReceived (notification) {
      if (notification !== "DOM_OBJECTS_CREATED" || this.zones.length) return;
      this.zones = this.config.positions
        .map((position) => ({ modules: Carrousel.at(MM.getModules(), position, this.config.fixed), current: null, since: 0, step: null, stepSince: 0, busy: false }))
        .filter((zone) => zone.modules.length > 1);
      if (!this.zones.length) return;
      for (const zone of this.zones) {
        for (const m of zone.modules) {
          m.inCarousel = true;
          m.hide(0, () => {}, { lockString: this.identifier });
        }
      }
      this.turn();
      setInterval(() => this.turn(), 1000);
    },

    wrapper (m) {
      return document.getElementById(m.identifier);
    },

    /** A quelque chose à montrer, et n'est pas caché par quelqu'un d'autre (lui-même compris). */
    ready (m) {
      if (m.lockStrings.some((lock) => lock !== this.identifier)) return false;
      const content = this.wrapper(m)?.querySelector(".module-content");
      return Boolean(content && (content.textContent.trim() || content.querySelector("img, svg, canvas, video")));
    },

    /** Contenu en train de changer (fondu de updateDom) : le cacher maintenant perdrait la mise à jour. */
    updating (m) {
      return !m.hidden && Boolean(this.wrapper(m)?.classList.contains("hidden"));
    },

    /** Montre l'élément suivant d'un module qui en a (first : le module arrive à l'écran). */
    advance (zone, first) {
      zone.stepSince = Date.now();
      zone.step = zone.current?.carouselStep?.(first) || null;
    },

    turn () {
      const now = Date.now();
      const slot = Math.max(5, Number(this.config.seconds) || 15) * 1000;
      for (const zone of this.zones) {
        if (zone.busy || (zone.current && this.updating(zone.current))) continue;
        const action = Carrousel.action({ now, slot, ...zone });
        const next = Carrousel.next(zone.modules, zone.current, (m) => this.ready(m), action === "leave");
        if (next === zone.current) {
          // Seul à avoir quelque chose à montrer : il commence un nouveau passage sans disparaître
          if (action === "leave") zone.since = now;
          if (action !== "stay") this.advance(zone, false);
          continue;
        }
        const previous = zone.current;
        const show = () => {
          zone.busy = false;
          if (!next) return;
          next.show(FADE, () => {}, { lockString: this.identifier });
          this.advance(zone, true); // après show : le module a repris sa place, le texte peut être mesuré
        };
        zone.current = next;
        zone.since = now;
        zone.step = null;
        if (previous) {
          zone.busy = true;
          previous.hide(FADE, show, { lockString: this.identifier });
        } else show();
      }
    }
  });
}
