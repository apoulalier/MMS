/* MagicMirror
 * Module : MMM-CompteARebours
 *
 * Compte à rebours en direct (jours, heures, minutes, secondes) jusqu'à l'événement le plus proche. Autour de chaque
 * nombre, un anneau de la couleur de l'événement se vide avec le temps. Ensuite : « C'est l'heure ! » pendant une heure si
 * l'événement a une heure, sinon « C'est aujourd'hui ! » toute la journée ; puis il passe au suivant. Tout est calculé ici,
 * sans réseau.
 *
 * items : [{ name: "Vacances", date: "2027-02-06", time: "16:30" (vide : minuit), yearly: false, icon, color }]
 * showFrom : n'afficher un événement que dans ses N derniers jours (0 : dès maintenant)
 */
const CompteARebours = {
  HOUR_MS: 60 * 60 * 1000,
  DAY_MS: 24 * 60 * 60 * 1000,
  FULL_RING_DAYS: 90, // anneau des jours plein à 90 jours ou plus, sinon à showFrom jours

  TIME: /^(\d{2}):(\d{2})$/,

  /** Échéance d'un événement (Date, heure du miroir), gardée tant que son message s'affiche ; null s'il est passé ou mal réglé. */
  target ({ name, date, time, yearly }, now) {
    const [, year, month, day] = (/^(\d{4})-(\d{2})-(\d{2})$/.exec(date) || []).map(Number);
    if (!name || !year) return null;
    const [, hour, minute] = (this.TIME.exec(time) || [0, 0, 0]).map(Number);
    // 29 février : le 28 les autres années
    const on = (y) => new Date(y, month - 1, Math.min(day, new Date(y, month, 0).getDate()), hour, minute);
    // Message affiché une heure, ou jusqu'à minuit sans heure choisie
    const visible = (date) => now < (this.TIME.test(time) ? date.getTime() + this.HOUR_MS : new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1));
    const thisYear = now.getFullYear();
    const years = yearly ? [year, thisYear - 1, thisYear, thisYear + 1].filter((y) => y >= year) : [year]; // 31 décembre à 23 h 30 : encore affiché le 1er janvier
    return years.map(on).find(visible) || null;
  },

  /** Événement à afficher : { name, icon, color, left, message } (left : millisecondes restantes, 0 le moment venu), ou null. */
  current ({ items, showFrom }, now) {
    const events = items
      .map((item) => ({ item, target: this.target(item, now) }))
      .filter(({ target }) => target && (!showFrom || target - now <= showFrom * this.DAY_MS))
      .sort((a, b) => a.target - b.target);
    if (!events.length) return null;
    // Plusieurs déjà arrivés : le dernier, pour ne pas manquer « C'est l'heure ! »
    const { item: { name, icon, color, time }, target } = events.filter((event) => event.target <= now).pop() || events[0];
    return { name, icon, color, left: Math.max(0, target - now), message: this.TIME.test(time) ? "C'est l'heure !" : "C'est aujourd'hui !" };
  },

  /** Durée découpée : [{ value: "05", unit: "heures", ring: 5 / 24 (part de l'anneau) }, …], des jours aux secondes. */
  parts (left, showFrom) {
    const seconds = Math.ceil(left / 1000);
    const part = (value, unit, max, digits = 2) => ({
      value: String(value).padStart(digits, "0"),
      unit: value > 1 ? `${unit}s` : unit,
      ring: Math.min(1, value / max)
    });
    return [
      part(Math.floor(seconds / 86400), "jour", showFrom || this.FULL_RING_DAYS, 1),
      part(Math.floor(seconds / 3600) % 24, "heure", 24),
      part(Math.floor(seconds / 60) % 60, "minute", 60),
      part(seconds % 60, "seconde", 60)
    ];
  }
};

if (typeof module !== "undefined") module.exports = CompteARebours;

if (typeof Module !== "undefined") {
  Module.register("MMM-CompteARebours", {
    defaults: {
      items: [],
      showFrom: 0
    },

    getStyles () {
      return ["font-awesome.css", "MMM-CompteARebours.css"];
    },

    start () {
      this.event = CompteARebours.current(this.config, new Date());
      this.tick();
    },

    /** Chaque seconde : les chiffres changent sur place ; le module n'est redessiné que si l'événement change. */
    tick () {
      const key = (event) => event && JSON.stringify([event.name, event.icon, event.color, event.left > 0]);
      const event = CompteARebours.current(this.config, new Date());
      const changed = key(event) !== key(this.event);
      this.event = event;
      if (changed) this.updateDom(1000);
      else this.fill();
      setTimeout(() => this.tick(), 1000 - (Date.now() % 1000));
    },

    fill () {
      if (!this.cells || !this.event) return;
      CompteARebours.parts(this.event.left, this.config.showFrom).forEach(({ value, unit, ring }, i) => {
        this.cells[i].value.textContent = value;
        this.cells[i].unit.textContent = unit;
        this.cells[i].ring.style.strokeDasharray = `${ring} 2`; // tour complet : 1 (pathLength)
      });
    },

    getDom () {
      const wrapper = document.createElement("div");
      this.cells = null;
      if (!this.event) return wrapper;
      const add = (parent, className, text = "") => {
        const div = document.createElement("div");
        div.className = className;
        div.textContent = text;
        parent.appendChild(div);
        return div;
      };
      wrapper.className = "compte-a-rebours";
      const { name, icon, color, left, message } = this.event;
      const title = add(wrapper, "medium bright", name);
      const symbol = document.createElement("span");
      symbol.className = `fas fa-${String(icon || "star").replace(/[^a-z0-9-]/gi, "")}`;
      symbol.style.color = color || "";
      title.prepend(symbol);
      if (left === 0) {
        add(wrapper, "compte-a-rebours-jour bright light", message);
        return wrapper;
      }
      const rings = add(wrapper, "compte-a-rebours-anneaux");
      this.cells = [0, 1, 2, 3].map(() => {
        const cell = add(rings, "compte-a-rebours-anneau");
        cell.innerHTML = "<svg viewBox=\"0 0 100 100\"><circle cx=\"50\" cy=\"50\" r=\"47\"/><circle cx=\"50\" cy=\"50\" r=\"47\" pathLength=\"1\"/></svg>";
        const ring = cell.querySelector("circle:last-child");
        ring.style.stroke = color || "";
        return { ring, value: add(cell, "compte-a-rebours-nombre bright light"), unit: add(cell, "compte-a-rebours-unite") };
      });
      this.fill();
      return wrapper;
    }
  });
}
