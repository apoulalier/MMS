/* MagicMirror
 * Module : MMM-Vigilance
 *
 * Bandeau de vigilance météo (Météo-France) : alertes orange et rouges du département, en cours ou à venir. Le reste du
 * temps, le module est caché. Les alertes viennent de Config (voir node_helper.js) ; une alerte finie disparaît toute
 * seule, même sans connexion.
 *
 * Alerte : { phenomenon: 1 à 9, color: "orange" | "rouge", begin, end } (dates ISO)
 */
const Vigilance = {
  // Phénomènes de Météo-France : nom et icône
  PHENOMENA: {
    1: ["Vent violent", "wind"],
    2: ["Pluie-inondation", "cloud-showers-heavy"],
    3: ["Orages", "cloud-bolt"],
    4: ["Crues", "house-flood-water"],
    5: ["Neige-verglas", "snowflake"],
    6: ["Canicule", "temperature-high"],
    7: ["Grand froid", "temperature-low"],
    8: ["Avalanches", "hill-avalanche"],
    9: ["Vagues-submersion", "water"]
  },

  hour (date) {
    const minutes = date.getMinutes();
    return `${date.getHours()} h${minutes ? ` ${String(minutes).padStart(2, "0")}` : ""}`;
  },

  /** Jours entre aujourd'hui et une date (0 aujourd'hui, 1 demain…), sans se soucier du changement d'heure. */
  daysFrom (now, date) {
    const day = (d) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
    return Math.round((day(date) - day(now)) / (24 * 60 * 60 * 1000));
  },

  /** « jusqu'à 22 h », « demain de 6 h à 18 h », « de 20 h à demain 6 h »… */
  when (alert, now) {
    const begin = new Date(alert.begin);
    const end = new Date(alert.end);
    const midnight = end.getHours() === 0 && end.getMinutes() === 0;
    // Minuit appartient au jour qui finit : « demain minuit », pas « après-demain 0 h »
    const endDay = this.daysFrom(now, new Date(end.getTime() - 1));
    const endHour = midnight ? "minuit" : this.hour(end);
    const day = (n) => ["", "demain ", "après-demain "][n] || "";
    if (begin <= now) return `jusqu'à ${day(endDay)}${endHour}`;
    const beginDay = this.daysFrom(now, begin);
    if (beginDay === endDay) return `${day(beginDay)}de ${this.hour(begin)} à ${endHour}`;
    return `de ${day(beginDay)}${this.hour(begin)} à ${day(endDay)}${endHour}`;
  },

  /**
   * Lignes à afficher, les rouges d'abord : pour chaque phénomène, l'alerte en cours (la plus grave), et une alerte à
   * venir si elle est plus grave que celle en cours, ou s'il n'y en a pas en cours.
   */
  lines (alerts, now) {
    const level = (a) => (a.color === "rouge" ? 2 : 1);
    const kept = [];
    for (const [id, [name, icon]] of Object.entries(this.PHENOMENA)) {
      const own = alerts
        .filter((a) => String(a.phenomenon) === id && new Date(a.end) > now)
        .sort((a, b) => level(b) - level(a) || new Date(a.begin) - new Date(b.begin));
      const current = own.find((a) => new Date(a.begin) <= now);
      const next = own.find((a) => new Date(a.begin) > now);
      const shown = [current, next && (!current || level(next) > level(current)) ? next : null].filter(Boolean);
      for (const a of shown) kept.push({ color: a.color === "rouge" ? "rouge" : "orange", name, icon, when: this.when(a, now), begin: new Date(a.begin) });
    }
    return kept
      .sort((a, b) => level(b) - level(a) || a.begin - b.begin)
      .map(({ color, name, icon, when }) => ({ color, name, icon, when }));
  },

  /** Département, source et date de mise à jour (demandées par la licence des données) */
  source (updatedAt, now, department) {
    const date = new Date(updatedAt);
    const today = this.daysFrom(now, date) === 0;
    const day = today ? "" : `le ${date.toLocaleDateString("fr-FR", { day: "numeric", month: "long" }).replace(/\b1 /, "1er ")} `;
    return `${department ? `${department} · ` : ""}Météo-France, mis à jour ${day}à ${this.hour(date)}`;
  }
};

if (typeof module !== "undefined") module.exports = Vigilance;

if (typeof Module !== "undefined") {
  Module.register("MMM-Vigilance", {
    defaults: {
      apiUrl: "",
      deviceId: ""
    },

    getStyles () {
      return ["font-awesome.css", "MMM-Vigilance.css"];
    },

    start () {
      this.vigilance = null;
      this.shown = "";
      this.sendSocketNotification("SET_CONFIG", this.config);
      setInterval(() => this.refresh(), 60 * 1000);
    },

    notificationReceived (notification) {
      if (notification === "DOM_OBJECTS_CREATED") this.refresh(true);
    },

    socketNotificationReceived (notification, payload) {
      if (notification !== "VIGILANCE") return;
      this.vigilance = payload;
      this.refresh();
    },

    content () {
      const now = new Date();
      const lines = this.vigilance ? Vigilance.lines(this.vigilance.alerts, now) : [];
      return { lines, source: lines.length ? Vigilance.source(this.vigilance.updatedAt, now, this.vigilance.department) : "" };
    },

    // Caché sans alerte : le bandeau ne prend aucune place
    refresh (force = false) {
      const { lines, source } = this.content();
      const shown = JSON.stringify([lines, source]);
      if (!force && shown === this.shown) return;
      this.shown = shown;
      if (!lines.length) {
        this.hide(force ? 0 : 1000, () => {}, { lockString: this.identifier });
        return;
      }
      this.updateDom();
      this.show(1000, () => {}, { lockString: this.identifier });
    },

    getDom () {
      const element = (tag, className, text) => {
        const node = document.createElement(tag);
        node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
      };
      const wrapper = element("div", "vigilance");
      const { lines, source } = this.content();
      if (!lines.length) return wrapper;
      for (const { color, name, icon, when } of lines) {
        const line = element("div", `vigilance-line vigilance-${color}`);
        line.append(
          element("span", `vigilance-icon fas fa-${icon}`),
          element("span", "vigilance-level", `Vigilance ${color}`),
          element("span", "vigilance-name bright", name),
          element("span", "vigilance-when", when)
        );
        wrapper.append(line);
      }
      wrapper.append(element("div", "vigilance-source xsmall", source));
      return wrapper;
    }
  });
}
