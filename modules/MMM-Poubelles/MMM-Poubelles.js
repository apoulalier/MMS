/* MagicMirror
 * Module : MMM-Poubelles
 *
 * Rappelle les poubelles à sortir : la veille du ramassage à partir de midi, puis le jour même jusqu'à midi. Le reste du
 * temps, rien ne s'affiche (ou le prochain ramassage, avec showNext). Tout est calculé ici, sans réseau.
 *
 * bins : [{ name: "Bac jaune", date: "2026-12-29" (un ramassage connu), weeks: 1 | 2 | 4, icon: "recycle", color: "#f1c40f" }]
 */
const Poubelles = {
  DAY_MS: 24 * 60 * 60 * 1000,

  /** Numéro du jour d'une date « 2026-12-29 » (sans heure ni changement d'heure), ou NaN. */
  dayNumber (date) {
    return /^\d{4}-\d{2}-\d{2}$/.test(date) ? Date.parse(`${date}T00:00:00Z`) / this.DAY_MS : NaN;
  },

  /** Jours avant le prochain ramassage (0 : aujourd'hui), ou null si la date est illisible. */
  daysUntil (bin, today) {
    const wait = this.dayNumber(bin.date) - this.dayNumber(today);
    const period = 7 * (Number(bin.weeks) || 1);
    if (Number.isNaN(wait)) return null;
    return wait >= 0 ? wait : ((wait % period) + period) % period;
  },

  /**
   * Ce que le module affiche : { title, bins } ou null.
   * @param {object[]} bins poubelles réglées dans Config
   * @param {string} today date du jour « 2026-12-28 »
   * @param {number} hour heure (0 à 23)
   * @param {boolean} showNext afficher aussi le prochain ramassage en dehors des rappels
   */
  reminder (bins, today, hour, showNext) {
    const planned = bins.map((bin) => ({ bin, days: this.daysUntil(bin, today) })).filter(({ bin, days }) => bin.name && days !== null);
    const on = (days) => planned.filter((p) => p.days === days).map((p) => p.bin);
    if (hour < 12 && on(0).length) return { title: "Aujourd'hui", bins: on(0) };
    if (hour >= 12 && on(1).length) return { title: "Ce soir, sortir", bins: on(1) };
    // Après midi, le ramassage du jour est passé : le prochain est celui d'après
    const later = planned.map((p) => (hour >= 12 && p.days === 0 ? { ...p, days: 7 * (Number(p.bin.weeks) || 1) } : p));
    if (!showNext || !later.length) return null;
    const days = Math.min(...later.map((p) => p.days));
    const date = new Date((this.dayNumber(today) + days) * this.DAY_MS);
    const title = days === 1 ? "Demain" : date.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
    return { title: title.charAt(0).toUpperCase() + title.slice(1), bins: later.filter((p) => p.days === days).map((p) => p.bin) };
  }
};

if (typeof module !== "undefined") module.exports = Poubelles;

if (typeof Module !== "undefined") {
  Module.register("MMM-Poubelles", {
    defaults: {
      bins: [],
      showNext: false
    },

    getScripts () {
      return ["moment.js"];
    },

    getStyles () {
      return ["font-awesome.css", "MMM-Poubelles.css"];
    },

    start () {
      this.shown = this.current();
      setInterval(() => {
        const next = this.current();
        if (JSON.stringify(next) === JSON.stringify(this.shown)) return;
        this.shown = next;
        this.updateDom(1000);
      }, 60 * 1000);
    },

    current () {
      const now = moment();
      return Poubelles.reminder(this.config.bins, now.format("YYYY-MM-DD"), now.hour(), this.config.showNext);
    },

    getDom () {
      const wrapper = document.createElement("div");
      if (!this.shown) return wrapper;
      wrapper.className = "poubelles small";
      const title = document.createElement("div");
      title.className = "poubelles-title dimmed";
      title.textContent = this.shown.title;
      wrapper.appendChild(title);
      for (const bin of this.shown.bins) {
        const line = document.createElement("div");
        line.className = "poubelles-bin bright medium";
        const icon = document.createElement("span");
        icon.className = `fas fa-${String(bin.icon || "trash-can").replace(/[^a-z0-9-]/gi, "")}`;
        icon.style.color = bin.color || "";
        const name = document.createElement("span");
        name.textContent = bin.name;
        line.append(icon, name);
        wrapper.appendChild(line);
      }
      return wrapper;
    }
  });
}
