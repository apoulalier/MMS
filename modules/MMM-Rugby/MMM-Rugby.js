/* MagicMirror
 * Module : MMM-Rugby
 *
 * Rugby en carrousel, un championnat après l'autre : résultats de la dernière journée, affiches de la prochaine, classement.
 * Les données viennent de Config (voir node_helper.js), les logos du site de Highlightly : un logo absent laisse le nom seul.
 *
 * Championnat : { name, team, results: [match], upcoming: [match], standings: [{ position, club, played, points, pool }] }
 *   team : une équipe nationale, dont les matchs s'étalent sur des semaines ; pool : numéro de poule, dans une coupe
 * Match : { date, home: { id, name, logo }, away, state: "finished" | "playing" | "upcoming", score: [domicile, extérieur] }
 */
const Rugby = {
  /** « dim. 27 · 14 h », heure du miroir */
  kickoff (iso) {
    const date = new Date(iso);
    const minutes = date.getMinutes();
    const day = date.toLocaleDateString("fr-FR", { weekday: "short" });
    return `${day} ${date.getDate()} · ${date.getHours()} h${minutes ? ` ${String(minutes).padStart(2, "0")}` : ""}`;
  },

  /** « 21 nov. », pour un résultat qui n'est pas de la dernière journée */
  day (iso) {
    return new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
  },

  /** Classement en une vue, ou deux poules par vue. */
  standingsViews (name, standings) {
    const pools = [...new Set(standings.map((row) => row.pool).filter(Boolean))];
    if (!pools.length) return [{ type: "standings", title: `${name} · Classement`, rows: standings }];
    const views = [];
    for (let i = 0; i < pools.length; i += 2) {
      const pair = pools.slice(i, i + 2);
      const title = `${name} · ${pair.length > 1 ? "Poules" : "Poule"} ${pair.join(" et ")}`;
      views.push({ type: "standings", title, rows: standings.filter((row) => pair.includes(row.pool)) });
    }
    return views;
  },

  /** Vues du carrousel, dans l'ordre ; une vue vide (trêve, début de saison) est sautée. */
  views (competitions, showStandings) {
    return competitions.flatMap(({ name, team, results, upcoming, standings }) => [
      { type: "matches", title: `${name} · ${team ? "Derniers matchs" : "Résultats"}`, rows: results, dated: Boolean(team) },
      { type: "matches", title: `${name} · ${team ? "Prochains matchs" : "Prochaine journée"}`, rows: upcoming },
      ...(showStandings ? this.standingsViews(name, standings) : [])
    ]).filter((view) => view.rows.length);
  }
};

if (typeof module !== "undefined") module.exports = Rugby;

if (typeof Module !== "undefined") {
  Module.register("MMM-Rugby", {
    defaults: {
      apiUrl: "",
      deviceId: "",
      club: "none", // identifiant du club mis en avant
      showStandings: true,
      tableClass: "small",
      rotateInterval: 15 * 1000
    },

    getStyles () {
      return ["MMM-Rugby.css"];
    },

    start () {
      this.competitions = null;
      this.current = 0;
      this.sendSocketNotification("SET_CONFIG", this.config);
      setInterval(() => { if (!this.inCarousel) this.next(); }, this.config.rotateInterval);
    },

    // Appelé par MMM-Carrousel : une vue entière de plus à chaque fois, rien ne défile pendant que le module est caché
    carouselStep () {
      this.next();
      return this.competitions ? { ms: this.config.rotateInterval, more: false } : null;
    },

    socketNotificationReceived (notification, payload) {
      if (notification !== "RUGBY") return;
      const changed = JSON.stringify(payload) !== JSON.stringify(this.competitions);
      this.competitions = payload;
      if (changed) this.updateDom();
    },

    // Toutes les vues sont déjà en place, l'une sur l'autre : le module garde sa hauteur et rien ne bouge autour
    next () {
      const views = [...document.querySelectorAll(`#${this.identifier} .rugby-view`)];
      if (!views.length) return;
      this.current = (this.current + 1) % views.length;
      views.forEach((view, i) => view.classList.toggle("rugby-shown", i === this.current));
    },

    element (tag, className, text) {
      const node = document.createElement(tag);
      node.className = className;
      if (text !== undefined) node.textContent = text;
      return node;
    },

    logo (club) {
      const box = this.element("span", "rugby-logo");
      if (club.logo) {
        const img = this.element("img", "");
        img.alt = "";
        img.addEventListener("error", () => img.remove());
        img.src = club.logo;
        box.append(img);
      }
      return box;
    },

    clubName (club, className) {
      const mine = String(club.id) === String(this.config.club);
      return this.element("span", `${className}${mine ? " rugby-mine" : ""}`, club.name);
    },

    match ({ date, home, away, state, score }, dated) {
      const row = this.element("div", "rugby-match");
      const middle = this.element("span", "rugby-middle");
      if (score) middle.append(this.element("span", "rugby-score bright", `${score[0]} - ${score[1]}`));
      if (state === "playing") middle.append(this.element("span", "rugby-note", "en cours"));
      if (state === "finished" && dated) middle.append(this.element("span", "rugby-note", Rugby.day(date)));
      if (state === "upcoming") middle.append(this.element("span", "rugby-date", Rugby.kickoff(date)));
      row.append(this.clubName(home, "rugby-home"), this.logo(home), middle, this.logo(away), this.clubName(away, "rugby-away"));
      return row;
    },

    standingsHead (pool) {
      const head = this.element("div", "rugby-rank rugby-head");
      head.append(
        this.element("span", ""),
        this.element("span", ""),
        this.element("span", "", pool ? `Poule ${pool}` : ""),
        this.element("span", "rugby-number", "J"),
        this.element("span", "rugby-number", "Pts")
      );
      return head;
    },

    standing ({ position, club, played, points }) {
      const row = this.element("div", "rugby-rank");
      row.append(
        this.element("span", "rugby-number", position),
        this.logo(club),
        this.clubName(club, "rugby-club"),
        this.element("span", "rugby-number", played),
        this.element("span", "rugby-number bright", points)
      );
      return row;
    },

    getDom () {
      const wrapper = this.element("div", `rugby ${this.config.tableClass}`);
      if (!this.competitions) {
        wrapper.classList.add("dimmed", "light");
        wrapper.textContent = "Chargement des résultats…";
        return wrapper;
      }
      const views = Rugby.views(this.competitions, this.config.showStandings);
      if (!views.length) {
        wrapper.classList.add("dimmed", "light");
        wrapper.textContent = "Pas de match pour le moment.";
        return wrapper;
      }
      this.current %= views.length;
      views.forEach(({ type, title, rows, dated }, i) => {
        const view = this.element("div", `rugby-view rugby-${type}${i === this.current ? " rugby-shown" : ""}`);
        view.append(this.element("div", "rugby-title bright", title));
        rows.forEach((row, n) => {
          if (type === "standings" && (n === 0 || row.pool !== rows[n - 1].pool)) view.append(this.standingsHead(row.pool));
          view.append(type === "standings" ? this.standing(row) : this.match(row, dated));
        });
        wrapper.append(view);
      });
      return wrapper;
    }
  });
}
