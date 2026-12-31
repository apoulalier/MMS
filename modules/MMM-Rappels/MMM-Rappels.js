/* MagicMirror
 * Module : MMM-Rappels
 *
 * Rappelle ce qui revient régulièrement (poubelles, cantine, litière…) : la veille à partir de midi (« Rappels de demain »),
 * puis le jour même (« Rappels d'aujourd'hui »). L'après-midi, ceux du jour restent au-dessus de ceux du lendemain. Le reste du temps, rien ne s'affiche (ou la prochaine date, avec showNext).
 * Un jour férié est signalé (« jour férié, à vérifier »). Tout est calculé ici, sans réseau.
 *
 * items : [{ name: "Bac jaune", date: "2026-12-29" (une date connue), every: "1w" | "2w" | "4w" | "1m" | "1y", icon, color }]
 * holidays : jours fériés signalés, "fr", "fr-alsace-moselle", "fr-reunion"…, "be", ou "" (aucun)
 */
const Rappels = {
  DAY_MS: 24 * 60 * 60 * 1000,

  // Jours fériés à date fixe (MM-JJ), et nombre de jours après Pâques
  HOLIDAYS: {
    fr: { fixed: ["01-01", "05-01", "05-08", "07-14", "08-15", "11-01", "11-11", "12-25"], easter: [1, 39, 50] },
    be: { fixed: ["01-01", "05-01", "07-21", "08-15", "11-01", "11-11", "12-25"], easter: [1, 39, 50] }
  },
  // Jours fériés en plus de ceux de la France
  LOCAL: {
    "fr-alsace-moselle": { fixed: ["12-26"], easter: [-2] },
    "fr-guadeloupe": { fixed: ["05-27"], easter: [] },
    "fr-guyane": { fixed: ["06-10"], easter: [] },
    "fr-martinique": { fixed: ["05-22"], easter: [] },
    "fr-mayotte": { fixed: ["04-27"], easter: [] },
    "fr-reunion": { fixed: ["12-20"], easter: [] }
  },

  /** Numéro du jour d'une date « 2026-12-29 » (sans heure ni changement d'heure), ou NaN. */
  dayNumber (date) {
    return /^\d{4}-\d{2}-\d{2}$/.test(date) ? Date.parse(`${date}T00:00:00Z`) / this.DAY_MS : NaN;
  },

  dateOf (day) {
    return new Date(day * this.DAY_MS).toISOString().slice(0, 10);
  },

  /** Dimanche de Pâques (calendrier grégorien, algorithme de Butcher), en numéro de jour. */
  easter (year) {
    const a = year % 19;
    const b = Math.floor(year / 100);
    const c = year % 100;
    const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
    const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
    const n = h + l - 7 * Math.floor((a + 11 * h + 22 * l) / 451) + 114;
    return Date.UTC(year, Math.floor(n / 31) - 1, (n % 31) + 1) / this.DAY_MS;
  },

  isHoliday (day, zone) {
    const date = this.dateOf(day);
    const sinceEaster = day - this.easter(Number(date.slice(0, 4)));
    return [this.HOLIDAYS[String(zone).split("-")[0]], this.LOCAL[zone]]
      .some((list) => Boolean(list) && (list.fixed.includes(date.slice(5)) || list.easter.includes(sinceEaster)));
  },

  /** Prochaine date (numéro de jour) à partir de « from » compris, ou null si le rappel est mal réglé. */
  next (item, from) {
    const start = this.dayNumber(item.date);
    const [, count, unit] = /^(\d+)([wmy])$/.exec(item.every) || [];
    if (!item.name || Number.isNaN(start) || !unit) return null;
    if (start >= from) return start;
    if (unit === "w") {
      const period = 7 * Number(count);
      return start + Math.ceil((from - start) / period) * period;
    }
    // Mois ou années : même quantième, ou le dernier jour d'un mois plus court (31 → 30, 29 février → 28)
    const [year, month, dayOfMonth] = item.date.split("-").map(Number);
    const step = Number(count) * (unit === "y" ? 12 : 1);
    for (let i = 1; ; i++) {
      const last = new Date(Date.UTC(year, month - 1 + i * step + 1, 0));
      const day = Date.UTC(last.getUTCFullYear(), last.getUTCMonth(), Math.min(dayOfMonth, last.getUTCDate())) / this.DAY_MS;
      if (day >= from) return day;
    }
  },

  /**
   * Ce que le module affiche : { title, items, holiday, then } ou null (then : les rappels de demain, sous ceux du jour).
   * @param {object} config réglages du module (items, showNext, holidays)
   * @param {string} date date du jour « 2026-12-28 »
   * @param {number} hour heure (0 à 23)
   */
  reminder ({ items, showNext, holidays }, date, hour) {
    const today = this.dayNumber(date);
    const show = (title, day) => {
      const due = items.filter((item) => this.next(item, day) === day);
      return due.length ? { title, items: due, holiday: this.isHoliday(day, holidays) } : null;
    };
    const current = show("Rappels d'aujourd'hui", today);
    const tomorrow = hour >= 12 ? show("Rappels de demain", today + 1) : null;
    if (current && tomorrow) return { ...current, then: tomorrow };
    if (current || tomorrow || !showNext) return current || tomorrow;
    const days = items.map((item) => this.next(item, today + 1)).filter((day) => day !== null);
    if (!days.length) return null;
    const next = Math.min(...days);
    if (next === today + 1) return show("Rappels de demain", next);
    const nextDate = new Date(next * this.DAY_MS).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).replace(/\b1 /, "1er ");
    return show(`Rappels du ${nextDate}`, next);
  }
};

if (typeof module !== "undefined") module.exports = Rappels;

if (typeof Module !== "undefined") {
  Module.register("MMM-Rappels", {
    defaults: {
      items: [],
      showNext: false,
      holidays: ""
    },

    getScripts () {
      return ["moment.js"];
    },

    getStyles () {
      return ["font-awesome.css", "MMM-Rappels.css"];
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
      return Rappels.reminder(this.config, now.format("YYYY-MM-DD"), now.hour());
    },

    /** Le titre dit de quel jour il s'agit ; sans rappel, ni titre ni barre. */
    getHeader () {
      return this.shown ? this.shown.title : "";
    },

    getDom () {
      const wrapper = document.createElement("div");
      if (!this.shown) return wrapper;
      const line = (className, text) => {
        const div = document.createElement("div");
        div.className = className;
        div.textContent = text;
        wrapper.appendChild(div);
        return div;
      };
      wrapper.className = "rappels small";
      const list = ({ items, holiday }) => {
        for (const item of items) {
          const div = line("rappels-item bright medium", item.name);
          const icon = document.createElement("span");
          icon.className = `fas fa-${String(item.icon || "bell").replace(/[^a-z0-9-]/gi, "")}`;
          icon.style.color = item.color || "";
          div.prepend(icon);
        }
        if (holiday) line("rappels-holiday", "jour férié, à vérifier");
      };
      list(this.shown);
      if (this.shown.then) {
        line("rappels-then", this.shown.then.title);
        list(this.shown.then);
      }
      return wrapper;
    }
  });
}
