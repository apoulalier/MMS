/* MagicMirror
 * Module : MMM-Atmoce
 *
 * Interroge la passerelle Atmoce du réseau local et envoie les valeurs à l'affichage. La connexion reste ouverte d'une
 * lecture à l'autre ; après une erreur, elle est refaite, de moins en moins souvent (une minute au plus).
 *
 * Messages envoyés à l'affichage : DATA ({ live, today }) et PROBLEM (NO_HOST : adresse absente ou invalide ;
 * UNREACHABLE : aucune lecture réussie depuis STALE_MS, les dernières valeurs seraient trompeuses).
 */
const net = require("node:net");
const NodeHelper = require("node_helper");
const { ModbusClient, readLive, readToday } = require("./atmoce");

const MIN_UPDATE_MS = 1000;
const DEFAULT_UPDATE_MS = 2000;
const TODAY_MS = 60 * 1000; // compteurs du jour : une lecture par minute suffit
const STALE_MS = 30 * 1000;
const MAX_RETRY_MS = 60 * 1000;

module.exports = NodeHelper.create({
  start: function () {
    this.config = null;
    this.client = null;
    this.timer = null;
    this.stopped = false;
    this.today = null;
    this.todayAt = 0;
    this.failures = 0;
    this.lastSuccess = 0;
    this.lastMessage = null; // redit à une page rechargée
  },

  stop: function () {
    this.stopped = true;
    clearTimeout(this.timer);
    this.disconnect();
  },

  socketNotificationReceived: function (notification, payload) {
    if (notification !== "SET_CONFIG") return;
    if (this.config) {
      if (this.lastMessage) this.sendSocketNotification(...this.lastMessage);
      return;
    }
    this.config = payload;
    const host = String(payload.host || "").trim();
    if (!net.isIPv4(host)) {
      console.error("adresse IP de la passerelle absente ou invalide");
      this.send("PROBLEM", "NO_HOST");
      return;
    }
    this.host = host;
    this.lastSuccess = Date.now(); // laisse STALE_MS à la première connexion avant d'afficher un problème
    this.update();
  },

  send: function (notification, payload) {
    this.lastMessage = [notification, payload];
    this.sendSocketNotification(notification, payload);
  },

  updateInterval: function () {
    return Math.max(MIN_UPDATE_MS, Number(this.config.updateInterval) || DEFAULT_UPDATE_MS);
  },

  disconnect: function () {
    if (this.client) this.client.close();
    this.client = null;
  },

  update: async function () {
    let delay = this.updateInterval();
    try {
      if (!this.client || !this.client.connected) {
        this.client = new ModbusClient({ host: this.host, port: this.config.port, unit: this.config.unit });
        await this.client.connect();
      }
      const live = await readLive(this.client);
      if (this.config.showToday && Date.now() - this.todayAt >= TODAY_MS) {
        this.today = await readToday(this.client);
        this.todayAt = Date.now();
      }
      if (this.failures) console.warn("passerelle de nouveau joignable");
      this.failures = 0;
      this.lastSuccess = Date.now();
      this.send("DATA", { live, today: this.today });
    } catch (err) {
      this.disconnect();
      if (this.stopped) return;
      this.failures += 1;
      // Une seule ligne par panne : à une lecture toutes les 2 s, le journal serait vite plein
      if (this.failures === 1) console.error(`lecture impossible : ${err.message}`);
      if (Date.now() - this.lastSuccess >= STALE_MS) this.send("PROBLEM", "UNREACHABLE");
      delay = Math.min(MAX_RETRY_MS, delay * 2 ** Math.min(this.failures - 1, 6));
    }
    if (!this.stopped) this.timer = setTimeout(() => this.update(), delay);
  }
});
