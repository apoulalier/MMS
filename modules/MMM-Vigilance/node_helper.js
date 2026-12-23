/* MagicMirror
 * Module : MMM-Vigilance
 *
 * Demande à Config les alertes de vigilance du département où se trouve le miroir, toutes les 10 minutes :
 *   POST {apiUrl}/auth                                (identifiant + jeton du dispositif) → jeton de session
 *   GET  {apiUrl}/api/config/vigilance                → { department, updatedAt, alerts }
 * Config déduit le département de l'emplacement du miroir et interroge Météo-France pour tous les miroirs : la clé de l'API n'est jamais sur un miroir.
 *
 * Le jeton du dispositif n'est jamais dans la config du module (MagicMirror l'envoie au navigateur) : PI_TOKEN, sinon
 * config/device.token, comme MMM-Photos et MMM-GoogleTasksTiny.
 *
 * Serveur injoignable : les dernières alertes restent, avec leur date de mise à jour, jusqu'à leur heure de fin.
 */
const fs = require("node:fs");
const path = require("node:path");
const NodeHelper = require("node_helper");

const UPDATE_MS = 10 * 60 * 1000;
const RETRY_MS = 2 * 60 * 1000;
const HTTP_TIMEOUT_MS = 20 * 1000;

module.exports = NodeHelper.create({
  start () {
    this.config = null;
    this.session = null;
    this.last = null; // redit à une page rechargée
    this.failing = false;
    this.timer = null;
  },

  stop () {
    clearTimeout(this.timer);
  },

  socketNotificationReceived (notification, payload) {
    if (notification !== "SET_CONFIG") return;
    if (this.config) {
      if (this.last) this.sendSocketNotification("VIGILANCE", this.last);
      return;
    }
    this.config = payload;
    this.update();
  },

  deviceToken () {
    if (process.env.PI_TOKEN) return process.env.PI_TOKEN;
    return fs.readFileSync(path.join(__dirname, "..", "..", "config", "device.token"), "utf8").trim();
  },

  async request (route, options) {
    const apiUrl = String(this.config.apiUrl).replace(/\/+$/, "");
    return fetch(`${apiUrl}${route}`, { ...options, redirect: "error", signal: AbortSignal.timeout(HTTP_TIMEOUT_MS) });
  },

  async login () {
    const res = await this.request("/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: String(this.config.deviceId), password: this.deviceToken() })
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.token) throw new Error(`connexion au serveur refusée (HTTP ${res.status})`);
    this.session = body.token;
  },

  async read () {
    const get = () => this.request(`/api/config/vigilance`, { headers: { Authorization: `Bearer ${this.session}` } });
    if (!this.session) await this.login();
    let res = await get();
    if (res.status === 401 || res.status === 403) {
      // Session finie (15 minutes) : une seule reconnexion
      await this.login();
      res = await get();
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = await res.json();
    if (!Array.isArray(body.alerts)) throw new Error("réponse inattendue");
    return { department: body.department, updatedAt: body.updatedAt, alerts: body.alerts };
  },

  async update () {
    let delay = UPDATE_MS;
    try {
      this.last = await this.read();
      this.sendSocketNotification("VIGILANCE", this.last);
      if (this.failing) console.warn("vigilance météo de nouveau lisible");
      this.failing = false;
    } catch (err) {
      // Une seule ligne par panne, jamais de jeton dans le journal
      if (!this.failing) console.error(`vigilance météo illisible : ${err.message}`);
      this.failing = true;
      delay = RETRY_MS;
    }
    this.timer = setTimeout(() => this.update(), delay);
  }
});
