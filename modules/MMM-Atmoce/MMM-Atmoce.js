/* MagicMirror
 * Module : MMM-Atmoce
 *
 * Batterie, réseau, solaire et consommation de la maison, lus sur une passerelle Atmoce du réseau local
 * (voir node_helper.js). Réglages écrits par Config, section « Énergie Atmoce », réservée aux administrateurs.
 */

const ATMOCE_SIZES = ["xsmall", "small", "medium", "large", "xlarge"];

Module.register("MMM-Atmoce", {
  defaults: {
    host: "", // adresse IP locale de la passerelle
    port: 502,
    unit: 1,
    updateInterval: 2000,
    showToday: true,
    tableClass: "small"
  },

  getStyles: function () {
    return ["font-awesome.css", "MMM-Atmoce.css"];
  },

  start: function () {
    Log.info(`Starting module: ${this.name}`);
    this.values = null;
    this.problem = null;
    this.sendSocketNotification("SET_CONFIG", this.config);
  },

  socketNotificationReceived: function (notification, payload) {
    if (notification === "DATA") {
      this.values = payload;
      this.problem = null;
    } else if (notification === "PROBLEM") {
      this.problem = payload;
    } else {
      return;
    }
    this.updateDom();
  },

  element: function (tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  },

  number: function (value, digits = 0) {
    return value.toLocaleString(config.language || "fr", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  },

  watts: function (value) {
    return `${this.number(Math.abs(value))} W`;
  },

  row: function (icon, label, value, detail) {
    const row = this.element("tr");
    const iconCell = this.element("td", "atmoce-icon");
    const i = this.element("i", `fas fa-${icon}`);
    i.setAttribute("aria-hidden", "true");
    iconCell.appendChild(i);
    row.appendChild(iconCell);
    row.appendChild(this.element("td", "atmoce-label", label));
    row.appendChild(this.element("td", "atmoce-value bright", value));
    row.appendChild(this.element("td", "atmoce-detail", detail));
    return row;
  },

  batteryBlock: function (soc) {
    const level = Math.max(0, Math.min(100, soc));
    const block = this.element("div", "atmoce-battery");
    const bar = this.element("div", "atmoce-bar");
    const fill = this.element("div", "atmoce-fill");
    fill.style.width = `${level}%`;
    bar.appendChild(fill);
    block.appendChild(bar);
    block.appendChild(this.element("span", "atmoce-level bright", `${soc} %`));
    return block;
  },

  todayBlock: function (today) {
    const block = this.element("div", "atmoce-today");
    block.appendChild(this.element("div", "atmoce-subtitle dimmed", "Aujourd'hui"));
    const table = this.element("table");
    const lines = [
      ["Acheté au réseau", today.gridImport],
      ["Injecté au réseau", today.gridExport],
      ["Batterie chargée", today.batteryCharged],
      ["Batterie déchargée", today.batteryDischarged],
      ["Production solaire", today.pv]
    ];
    lines.filter(([, value]) => value !== null).forEach(([label, value]) => {
      const row = this.element("tr");
      row.appendChild(this.element("td", "atmoce-label", label));
      row.appendChild(this.element("td", "atmoce-value", `${this.number(value, 2)} kWh`));
      table.appendChild(row);
    });
    block.appendChild(table);
    return block;
  },

  getDom: function () {
    const size = ATMOCE_SIZES.includes(this.config.tableClass) ? this.config.tableClass : "small";
    const wrapper = this.element("div", `atmoce ${size}`);

    if (this.problem || !this.values) {
      const messages = {
        NO_HOST: "Adresse IP de la passerelle Atmoce à renseigner dans Config.",
        UNREACHABLE: "Passerelle Atmoce injoignable : nouvel essai dans un instant."
      };
      wrapper.classList.add("dimmed", "light");
      wrapper.textContent = messages[this.problem] || "Connexion à la passerelle Atmoce…";
      return wrapper;
    }

    const { live, today } = this.values;
    const batteryStatus = { charging: "en charge", discharging: "en décharge", idle: "au repos" }[live.battery.status] || "";
    const gridStatus = live.grid > 0 ? "soutirage" : live.grid < 0 ? "injection" : "équilibre";

    wrapper.appendChild(this.batteryBlock(live.battery.soc));
    const table = this.element("table", "atmoce-live");
    table.appendChild(this.row("car-battery", "Batterie", this.watts(live.battery.power), batteryStatus));
    table.appendChild(this.row("plug", "Réseau", this.watts(live.grid), gridStatus));
    table.appendChild(this.row("solar-panel", "Solaire", this.watts(live.pv), ""));
    table.appendChild(this.row("house", "Maison", `${this.number(live.home)} W`, ""));
    wrapper.appendChild(table);
    if (this.config.showToday && today) wrapper.appendChild(this.todayBlock(today));
    return wrapper;
  }
});
