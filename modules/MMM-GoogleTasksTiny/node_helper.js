/* MagicMirror
 * Module : MMM-GoogleTasksTiny (fork de da4throux/MMM-Buller)
 * MIT Licensed.
 *
 * Accès à Google Tâches SANS secret sur le miroir :
 *  - le propriétaire connecte son compte Google depuis l'Espace de configuration (Config) ;
 *  - Config garde le jeton longue durée, chiffré ; le miroir lui demande un accès valable environ une heure :
 *      POST {apiUrl}/auth                                    (identifiant + jeton du dispositif) → jeton de session (15 min)
 *      GET  {apiUrl}/api/google-link/{deviceId}/access-token → { access_token, expires_at }
 *  - cet accès sert directement à l'API Google Tasks, il n'est jamais écrit sur la carte SD.
 *
 * Plus de credentials.json ni de token.json : aucun module MMS ne s'en sert plus (anniversaires : MMS 1.3.0).
 *
 * Option googleLink ("{GOOGLE-LINK}", Config >= 1.11.0) : services autorisés pour ce miroir. Sans « tasks », le module
 * n'appelle rien : toute connexion ou autorisation change la configuration, ce qui redémarre le miroir.
 *
 * Réglages lus dans la config du module (config_base.js de Config) : apiUrl ("{API_URL}"), deviceId ("{PHOTOS-DEVICEID}"),
 * à défaut les variables d'environnement API_URL et PI_ID. Le jeton du dispositif n'est JAMAIS dans la config du module
 * (MagicMirror l'envoie au navigateur) : variable d'environnement PI_TOKEN, sinon fichier config/device.token, comme
 * MMM-Photos.
 *
 * Messages envoyés à l'affichage : DATA (tâches), AUTH_MISSING (aucun compte Google connecté), SERVICE_INACTIVE
 * (abonnement suspendu), GOOGLE_ERROR (Google ou le serveur ne répond pas, seulement tant que rien n'a pu être affiché :
 * ensuite on garde les dernières tâches et on réessaie).
 */
const fs = require("fs");
const path = require("path");
const { google } = require("googleapis");
const NodeHelper = require("node_helper");

const ACCESS_MARGIN_MS = 5 * 60 * 1000;      // accès redemandé 5 min avant son expiration
const NOT_LINKED_RETRY_MS = 2 * 60 * 1000;   // compte pas encore connecté : on revérifie souvent (affichage rapide après la connexion)
const ERROR_RETRY_MS = 5 * 60 * 1000;        // serveur ou Google injoignable
const SUSPENDED_RETRY_MS = 30 * 60 * 1000;   // abonnement suspendu
const IDLE_MS = 24 * 60 * 60 * 1000;         // Config dit (via googleLink) que les tâches ne sont pas autorisées :
                                             // rien à demander, une connexion redémarrera le miroir
const MIN_UPDATE_MS = 15 * 60 * 1000;      // au plus une lecture Google tous les quarts d'heure
const DEFAULT_UPDATE_MS = 6 * 60 * 60 * 1000;
const HTTP_TIMEOUT_MS = 15 * 1000;
const LOG = "[MMM-GoogleTasksTiny]";

class AccessError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

module.exports = NodeHelper.create({
  start: function () {
    this.started = false;
    this.config = null;
    this.problem = null;        // dernier problème signalé (redit à une page rechargée)
    this.lastData = null;       // dernières tâches envoyées (idem)
    this.deviceSession = null;  // { jwt, expiresAt } : session du dispositif auprès de Config
    this.access = null;         // { token, expiresAt } : accès Google d'une heure, en mémoire seulement
    this.timer = null;
    this.auth = new google.auth.OAuth2();  // sans identifiant ni secret : on lui donne seulement l'accès reçu de Config
    this.tasksApi = google.tasks({ version: "v1", auth: this.auth });
  },

  debug: function (...args) {
    if (this.config && this.config.debug) console.log(LOG, ...args);
  },

  // ─── Réglages et session du dispositif ─────────────────────────────

  readDeviceToken: function () {
    if (process.env.PI_TOKEN) return process.env.PI_TOKEN;
    const file = this.config.deviceTokenFile
      ? path.resolve(String(this.config.deviceTokenFile))
      : path.join(__dirname, "..", "..", "config", "device.token");
    try {
      return fs.readFileSync(file, "utf8").trim();
    } catch (e) {
      return "";
    }
  },

  settings: function () {
    const apiUrl = String(this.config.apiUrl || process.env.API_URL || "").trim().replace(/\/+$/, "");
    const deviceId = String(this.config.deviceId || process.env.PI_ID || "").trim();
    const deviceToken = this.readDeviceToken();
    if (!/^https?:\/\/[^/\s]+/i.test(apiUrl)) throw new AccessError("config", "adresse du serveur absente (option apiUrl ou API_URL)");
    if (!/^\d+$/.test(deviceId)) throw new AccessError("config", "identifiant du dispositif absent (option deviceId ou PI_ID)");
    if (!deviceToken) throw new AccessError("config", "jeton du dispositif absent (PI_TOKEN ou config/device.token)");
    return { apiUrl, deviceId, deviceToken };
  },

  http: async function (url, options = {}) {
    return fetch(url, { ...options, redirect: "error", signal: AbortSignal.timeout(HTTP_TIMEOUT_MS) });
  },

  loginDevice: async function (force) {
    if (!force && this.deviceSession && Date.now() < this.deviceSession.expiresAt - 60 * 1000) return this.deviceSession.jwt;
    const { apiUrl, deviceId, deviceToken } = this.settings();
    const res = await this.http(`${apiUrl}/auth`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: deviceId, password: deviceToken })
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.token) throw new AccessError("device_auth", `connexion au serveur refusée (HTTP ${res.status})`);
    let expiresAt = Date.now() + 10 * 60 * 1000;
    try {
      const exp = JSON.parse(Buffer.from(body.token.split(".")[1], "base64url").toString("utf8")).exp;
      if (exp) expiresAt = exp * 1000;
    } catch (e) { /* durée par défaut */ }
    this.deviceSession = { jwt: body.token, expiresAt };
    return body.token;
  },

  // ─── Accès Google d'une heure, demandé à Config ────────────────────

  fetchAccess: async function (force) {
    if (!force && this.access && this.access.expiresAt - Date.now() > ACCESS_MARGIN_MS) return;
    const { apiUrl, deviceId } = this.settings();
    const url = `${apiUrl}/api/google-link/${encodeURIComponent(deviceId)}/access-token`;
    let res = await this.http(url, { headers: { Authorization: `Bearer ${await this.loginDevice(false)}` }, cache: "no-store" });
    let body = await res.json().catch(() => ({}));
    // Session du dispositif expirée ou refusée (réponse sans code) : on se reconnecte une fois
    if ((res.status === 401 || res.status === 403) && !body.code) {
      res = await this.http(url, { headers: { Authorization: `Bearer ${await this.loginDevice(true)}` }, cache: "no-store" });
      body = await res.json().catch(() => ({}));
    }
    if (res.ok && body.access_token) {
      this.access = { token: body.access_token, expiresAt: Number(body.expires_at) || Date.now() + 55 * 60 * 1000 };
      this.auth.setCredentials({ access_token: body.access_token });
      this.debug("accès Google reçu, valable jusqu'à", new Date(this.access.expiresAt).toISOString());
      return;
    }
    this.access = null;
    this.auth.setCredentials({});
    throw new AccessError(body.code || `http_${res.status}`, body.error || `HTTP ${res.status}`);
  },

  // Appel Google ; accès refusé (expiré plus tôt que prévu, compte reconnecté) : nouvel accès et un seul nouvel essai
  callGoogle: async function (call) {
    try {
      return await call();
    } catch (err) {
      const status = err.code || (err.response && err.response.status);
      if (Number(status) !== 401) throw err;
      await this.fetchAccess(true);
      return call();
    }
  },

  /**
   * Option googleLink écrite par Config (« tasks birthdays@empreinte », vide sans compte) : services autorisés, ou null
   * si Config ne la fournit pas (ancienne version : on interroge Config comme avant).
   */
  linkedServices: function () {
    const v = this.config.googleLink;
    if (typeof v !== "string" || !/^[a-z ]*(@[0-9a-f]+)?$/.test(v)) return null;
    return v.split("@")[0].split(" ").filter(Boolean);
  },

  // ─── Lecture des tâches ────────────────────────────────────────────

  updateDelay: function () {
    const intervals = (this.config.lists || []).map((l) => Number(l.updateInterval)).filter((n) => n > 0);
    return Math.max(MIN_UPDATE_MS, intervals.length ? Math.min(...intervals) : DEFAULT_UPDATE_MS);
  },

  update: async function () {
    clearTimeout(this.timer);
    let next = this.updateDelay();
    const linked = this.linkedServices();
    if (linked && !linked.includes("tasks")) {
      // Pas de compte ou tâches pas autorisées : aucun appel. La connexion change la config, qui redémarre le miroir.
      this.lastData = null;
      this.signaler("AUTH_MISSING");
      this.timer = setTimeout(() => this.update(), IDLE_MS);
      return;
    }
    try {
      await this.fetchAccess(false);
      const lists = (this.config.lists || []).filter((l) => l.type === "gTasks");
      const response = await this.callGoogle(() => this.tasksApi.tasklists.list({ maxResults: 100 }));
      const idByTitle = {};
      (response.data.items || []).forEach((tl) => { idByTitle[tl.title] = tl.id; });
      this.debug("listes Google :", Object.keys(idByTitle).join(", "));

      const infos = {};
      for (const l of lists) {
        const id = idByTitle[l.name];
        if (!id) {
          console.warn(`${LOG} liste « ${l.name} » introuvable dans le compte Google connecté`);
          infos[l.id] = [];
          continue;
        }
        const res = await this.callGoogle(() => this.tasksApi.tasks.list({
          tasklist: id,
          maxResults: 10,
          showCompleted: false,  // exclut les tâches terminées
          showHidden: false      // exclut les tâches masquées (terminées puis cachées)
        }));
        infos[l.id] = res.data.items || [];
      }
      this.problem = null;
      this.lastData = infos;
      this.sendSocketNotification("DATA", infos);
    } catch (err) {
      next = this.handleError(err);
    }
    this.timer = setTimeout(() => this.update(), next);
  },

  // Renvoie le délai avant le prochain essai
  handleError: function (err) {
    // Jamais de jeton dans les journaux : seulement le code et le message
    console.error(`${LOG} ${err.code || "erreur"} : ${err.message}`);
    switch (err.code) {
      case "not_linked":
        this.lastData = null;
        this.signaler("AUTH_MISSING");
        // Avec googleLink, une connexion redémarrera le miroir : inutile de redemander souvent
        return this.linkedServices() ? IDLE_MS : NOT_LINKED_RETRY_MS;
      case "service_inactive":
        this.lastData = null;
        this.signaler("SERVICE_INACTIVE");
        return SUSPENDED_RETRY_MS;
      default:
        // Serveur ou Google injoignable : on garde les dernières tâches affichées s'il y en a
        if (!this.lastData) this.signaler("GOOGLE_ERROR");
        return ERROR_RETRY_MS;
    }
  },

  signaler: function (probleme) {
    this.problem = probleme;
    this.sendSocketNotification(probleme);
  },

  socketNotificationReceived: function (notification, payload) {
    if (notification !== "SET_CONFIG") return;
    if (this.started) {
      // Page rechargée : on redit le dernier état
      if (this.problem) this.sendSocketNotification(this.problem);
      else if (this.lastData) this.sendSocketNotification("DATA", this.lastData);
      return;
    }
    this.started = true;
    this.config = payload;
    this.debug("listes demandées :", (this.config.lists || []).map((l) => l.name).join(", "));
    this.timer = setTimeout(() => this.update(), 2000);
  }
});
