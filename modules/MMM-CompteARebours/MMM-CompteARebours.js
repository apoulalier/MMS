/* MagicMirror
 * Module : MMM-CompteARebours
 *
 * Nombre de jours avant une date attendue : « Vacances dans 12 jours », « Anniversaire de Léa demain ». Le plus proche
 * d'abord. Une date passée disparaît le lendemain, ou repart pour un an (yearly). Tout est calculé ici, sans réseau.
 *
 * items : [{ name: "Vacances", date: "2027-02-06", yearly: false, icon, color }]
 * showFrom : n'afficher un événement que dans ses N derniers jours (0 : dès maintenant)
 */
const CompteARebours = {
  DAY_MS: 24 * 60 * 60 * 1000,
  MAX_SHOWN: 5,

  /** Numéro du jour d'une date « 2026-12-29 » (sans heure ni changement d'heure), ou NaN. */
  dayNumber (date) {
    return /^\d{4}-\d{2}-\d{2}$/.test(date) ? Date.parse(`${date}T00:00:00Z`) / this.DAY_MS : NaN;
  },

  /** Jours restants à partir de « today » (0 : aujourd'hui), ou null si l'événement est passé ou mal réglé. */
  daysLeft ({ name, date, yearly }, today) {
    const day = this.dayNumber(date);
    if (!name || Number.isNaN(day)) return null;
    if (day >= today) return day - today;
    if (!yearly) return null;
    const [, month, dayOfMonth] = date.split("-").map(Number);
    for (let year = new Date(today * this.DAY_MS).getUTCFullYear(); ; year++) {
      // 29 février : le 28 les autres années
      const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
      const next = Date.UTC(year, month - 1, Math.min(dayOfMonth, last)) / this.DAY_MS;
      if (next >= today) return next - today;
    }
  },

  label (days) {
    if (days === 0) return "aujourd'hui !";
    return days === 1 ? "demain" : `dans ${days} jours`;
  },

  /** Événements à afficher le jour « date », du plus proche au plus lointain : [{ name, icon, color, when }]. */
  upcoming ({ items, showFrom }, date) {
    const today = this.dayNumber(date);
    return items
      .map((item) => ({ item, days: this.daysLeft(item, today) }))
      .filter(({ days }) => days !== null && (!showFrom || days <= showFrom))
      .sort((a, b) => a.days - b.days)
      .slice(0, this.MAX_SHOWN)
      .map(({ item: { name, icon, color }, days }) => ({ name, icon, color, when: this.label(days) }));
  }
};

if (typeof module !== "undefined") module.exports = CompteARebours;

if (typeof Module !== "undefined") {
  Module.register("MMM-CompteARebours", {
    defaults: {
      items: [],
      showFrom: 0
    },

    getScripts () {
      return ["moment.js"];
    },

    getStyles () {
      return ["font-awesome.css", "MMM-CompteARebours.css"];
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
      return CompteARebours.upcoming(this.config, moment().format("YYYY-MM-DD"));
    },

    getDom () {
      const wrapper = document.createElement("div");
      wrapper.className = "compte-a-rebours medium";
      for (const { name, icon, color, when } of this.shown) {
        const line = document.createElement("div");
        const symbol = document.createElement("span");
        symbol.className = `fas fa-${String(icon || "star").replace(/[^a-z0-9-]/gi, "")}`;
        symbol.style.color = color || "";
        const days = document.createElement("span");
        days.className = "bright";
        days.textContent = when;
        line.append(symbol, `${name} `, days);
        wrapper.appendChild(line);
      }
      return wrapper;
    }
  });
}
