/* MagicMirror
 * Module : MMM-GoogleBirthdaysProvider (réécrit pour Symira à partir de PalatinCoder/MMM-GoogleBirthdaysProvider)
 * MIT Licensed.
 *
 * Fournit au module « calendar » un calendrier iCal des anniversaires des contacts Google du propriétaire :
 *   GET /MMM-GoogleBirthdaysProvider   (servi au miroir lui-même seulement : 127.0.0.1 / ::1)
 * Le calendrier est vide tant que l'option est coupée (show: false) ou que l'accès aux contacts n'est pas autorisé.
 *
 * Accès Google SANS secret sur le miroir, comme MMM-GoogleTasksTiny :
 *   POST {apiUrl}/auth                                    (identifiant + jeton du dispositif) → jeton de session (15 min)
 *   GET  {apiUrl}/api/google-link/{deviceId}/access-token → { access_token, expires_at, services }
 * puis l'API Google People (lecture seule, noms et dates d'anniversaire uniquement), avec le fetch intégré à Node,
 * une fois par jour. Quand le calendrier change, le module demande au planning de le relire aussitôt (FETCH_CALENDAR),
 * au lieu d'attendre son rechargement horaire.
 * Aucune bibliothèque externe ; les contacts restent en mémoire, rien n'est écrit sur la carte SD.
 *
 * (L'ancienne version utilisait googleapis 36, dont agent-base 4 remplaçait https.request pour tout le serveur
 * MagicMirror et cassait les appels de la bibliothèque Google récente de MMM-GoogleTasksTiny.)
 *
 * Option googleLink ("{GOOGLE-LINK}", Config >= 1.11.0) : sans « birthdays », aucun appel ; une autorisation change la
 * configuration, ce qui redémarre le miroir.
 *
 * Réglages (config_base.js de Config) : show ({birthdays-show}), apiUrl ("{API_URL}"), deviceId ("{PHOTOS-DEVICEID}"),
 * à défaut les variables d'environnement API_URL et PI_ID. Jeton du dispositif : PI_TOKEN, sinon config/device.token.
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const NodeHelper = require("node_helper");

const PEOPLE_URL = "https://people.googleapis.com/v1/people/me/connections";
const PAGE_SIZE = 1000;
const MAX_PAGES = 20;                         // 20 000 contacts au plus
// Nombre d'appels volontairement bas : Google une fois par jour, Config au même rythme (un enregistrement de la
// configuration redémarre le serveur, donc relit tout de suite).
const REFRESH_MS = 24 * 60 * 60 * 1000;       // les anniversaires changent rarement
const WAIT_MS = 30 * 60 * 1000;               // pas encore autorisé : on revérifie auprès de Config (pas de Google)
const ERROR_RETRY_MS = 30 * 60 * 1000;        // serveur ou Google injoignable
const ACCESS_MARGIN_MS = 5 * 60 * 1000;
const HTTP_TIMEOUT_MS = 20 * 1000;
const LOCAL_ADDRESSES = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);
const LOG = "[MMM-GoogleBirthdaysProvider]";

class AccessError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

// ─── iCal ────────────────────────────────────────────────────────────

/** Texte iCal : échappe \ ; , et retours à la ligne (RFC 5545, 3.3.11) */
const icalText = (s) => String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/** Lignes de plus de 75 octets repliées (RFC 5545, 3.1) */
function fold(line) {
  const out = [];
  let rest = Buffer.from(line, "utf8");
  let first = true;
  while (rest.length > (first ? 75 : 74)) {
    let cut = first ? 75 : 74;
    while (cut > 0 && (rest[cut] & 0xc0) === 0x80) cut--; // ne coupe pas un caractère UTF-8
    out.push((first ? "" : " ") + rest.subarray(0, cut).toString("utf8"));
    rest = rest.subarray(cut);
    first = false;
  }
  out.push((first ? "" : " ") + rest.toString("utf8"));
  return out.join("\r\n");
}

const pad = (n, w = 2) => String(n).padStart(w, "0");

/**
 * Anniversaires → calendrier iCal. Un événement d'une journée qui revient chaque année ; sans année connue, il part de
 * 2000 (année bissextile : un 29 février reste valable).
 */
function buildCalendar(birthdays, now = new Date()) {
  const stamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z`;
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Symira//MMM-GoogleBirthdaysProvider//FR",
    "CALSCALE:GREGORIAN",
    "X-WR-CALNAME:Anniversaires"
  ];
  for (const b of birthdays) {
    const date = `${pad(b.year || 2000, 4)}${pad(b.month)}${pad(b.day)}`;
    lines.push(
      "BEGIN:VEVENT",
      `UID:${b.uid}@symira-anniversaires`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${date}`,
      "RRULE:FREQ=YEARLY",
      `SUMMARY:${icalText(b.name)}`,
      "TRANSP:TRANSPARENT",
      "END:VEVENT"
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}

/** Contacts de l'API People → [{ uid, name, day, month, year? }], contacts sans nom ou sans date ignorés */
function extractBirthdays(connections) {
  const out = [];
  for (const person of connections || []) {
    const name = person.names && person.names[0] && person.names[0].displayName;
    const birthday = (person.birthdays || []).map((b) => b.date).find((d) => d && d.month && d.day);
    if (!name || !birthday) continue;
    const month = Number(birthday.month);
    const day = Number(birthday.day);
    if (!(month >= 1 && month <= 12 && day >= 1 && day <= 31)) continue;
    const year = Number(birthday.year) > 0 ? Number(birthday.year) : null;
    // Identifiant stable, sans exposer l'identifiant Google du contact
    const uid = crypto.createHash("sha256").update(String(person.resourceName || name)).digest("hex").slice(0, 24);
    out.push({ uid, name, day, month, year });
  }
  return out;
}

module.exports = NodeHelper.create({
  start: function () {
    this.config = null;
    this.started = false;
    this.calendar = buildCalendar([]);
    this.calendarHash = this.hashOf(this.calendar);
    this.deviceSession = null;
    this.access = null;
    this.timer = null;

    // Calendrier servi au miroir lui-même seulement : les anniversaires ne sont pas lisibles depuis le réseau local
    this.expressApp.get("/" + this.name, (req, res) => {
      const remote = req.socket && req.socket.remoteAddress;
      if (!LOCAL_ADDRESSES.has(remote)) return res.sendStatus(403);
      res.set("Content-Type", "text/calendar; charset=utf-8");
      res.set("Cache-Control", "no-store");
      res.send(this.calendar);
    });
    console.log(`${LOG} calendrier prêt (vide tant que la configuration n'est pas reçue)`);
  },

  // Le module n'a pas d'affichage : la partie navigateur envoie seulement sa configuration
  socketNotificationReceived: function (notification, payload) {
    if (notification !== "SET_CONFIG" || this.started) return;
    this.started = true;
    this.config = payload || {};
    this.timer = setTimeout(() => this.update(), 3000);
  },

  hashOf: function (text) {
    // Sans la ligne DTSTAMP (heure de fabrication) : seul le contenu compte
    return crypto.createHash("sha256").update(text.replace(/^DTSTAMP:.*$/gm, "")).digest("hex");
  },

  /** Remplace le calendrier ; s'il a changé, prévient l'affichage, qui demande au planning de le relire */
  setCalendar: function (birthdays) {
    this.calendar = buildCalendar(birthdays);
    const hash = this.hashOf(this.calendar);
    if (hash === this.calendarHash) return;
    this.calendarHash = hash;
    this.sendSocketNotification("CALENDAR_CHANGED");
  },

  // ─── Réglages et accès Google (même principe que MMM-GoogleTasksTiny) ───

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

  http: function (url, options = {}) {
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

  fetchAccess: async function (force) {
    if (!force && this.access && this.access.expiresAt - Date.now() > ACCESS_MARGIN_MS) return this.access;
    const { apiUrl, deviceId } = this.settings();
    const url = `${apiUrl}/api/google-link/${encodeURIComponent(deviceId)}/access-token`;
    let res = await this.http(url, { headers: { Authorization: `Bearer ${await this.loginDevice(false)}` } });
    let body = await res.json().catch(() => ({}));
    if ((res.status === 401 || res.status === 403) && !body.code) {
      res = await this.http(url, { headers: { Authorization: `Bearer ${await this.loginDevice(true)}` } });
      body = await res.json().catch(() => ({}));
    }
    if (res.ok && body.access_token) {
      this.access = {
        token: body.access_token,
        expiresAt: Number(body.expires_at) || Date.now() + 55 * 60 * 1000,
        services: Array.isArray(body.services) ? body.services : []
      };
      return this.access;
    }
    this.access = null;
    throw new AccessError(body.code || `http_${res.status}`, body.error || `HTTP ${res.status}`);
  },

  /** Option googleLink (voir MMM-GoogleTasksTiny) : services autorisés, ou null sans l'option (ancienne Config) */
  linkedServices: function () {
    const v = this.config.googleLink;
    if (typeof v !== "string" || !/^[a-z ]*(@[0-9a-f]+)?$/.test(v)) return null;
    return v.split("@")[0].split(" ").filter(Boolean);
  },

  // ─── Lecture des anniversaires ─────────────────────────────────────

  fetchConnections: async function (retried) {
    const connections = [];
    let pageToken = "";
    for (let page = 0; page < MAX_PAGES; page++) {
      const params = new URLSearchParams({ personFields: "names,birthdays", pageSize: String(PAGE_SIZE) });
      if (pageToken) params.set("pageToken", pageToken);
      const res = await this.http(`${PEOPLE_URL}?${params}`, { headers: { Authorization: `Bearer ${this.access.token}` } });
      if (res.status === 401 && !retried) {
        // Accès refusé plus tôt que prévu : nouvel accès et un seul nouvel essai complet
        await this.fetchAccess(true);
        return this.fetchConnections(true);
      }
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        const detail = (body.error && (body.error.status || body.error.message)) || "";
        throw new AccessError(`google_${res.status}`, `API People : HTTP ${res.status} ${detail}`.trim());
      }
      connections.push(...(body.connections || []));
      if (!body.nextPageToken) return connections;
      pageToken = body.nextPageToken;
    }
    console.warn(`${LOG} plus de ${MAX_PAGES * PAGE_SIZE} contacts : la suite est ignorée`);
    return connections;
  },

  update: async function () {
    clearTimeout(this.timer);
    let next = REFRESH_MS;
    try {
      if (this.config.show !== true) {
        this.setCalendar([]);
        next = WAIT_MS;   // option coupée : rien à demander à Google (une nouvelle config redémarre le serveur)
      } else if (this.linkedServices() && !this.linkedServices().includes("birthdays")) {
        // Config dit que les anniversaires ne sont pas autorisés : aucun appel ; une autorisation redémarrera le miroir
        this.setCalendar([]);
        console.log(`${LOG} accès aux anniversaires pas encore autorisé dans l'Espace de configuration`);
        next = REFRESH_MS;
      } else {
        const access = await this.fetchAccess(false);
        if (!access.services.includes("birthdays")) {
          this.setCalendar([]);
          console.log(`${LOG} accès aux anniversaires pas encore autorisé dans l'Espace de configuration`);
          next = WAIT_MS;
        } else {
          const birthdays = extractBirthdays(await this.fetchConnections(false));
          this.setCalendar(birthdays);
          console.log(`${LOG} ${birthdays.length} anniversaire(s) chargé(s)`);
        }
      }
    } catch (err) {
      next = this.handleError(err);
    }
    this.timer = setTimeout(() => this.update(), next);
  },

  // Renvoie le délai avant le prochain essai. Jamais de jeton dans les journaux.
  handleError: function (err) {
    if (err instanceof AccessError) console.error(`${LOG} ${err.code} : ${err.message}`);
    else console.error(`${LOG} erreur inattendue : ${err.message}\n${err.stack}`);
    switch (err.code) {
      case "not_linked":
      case "service_inactive":
        // Plus de compte ou abonnement suspendu : on n'affiche plus rien
        this.setCalendar([]);
        if (err.code === "not_linked") return this.linkedServices() ? REFRESH_MS : WAIT_MS;
        return ERROR_RETRY_MS;
      default:
        // Serveur ou Google injoignable : on garde le dernier calendrier
        return ERROR_RETRY_MS;
    }
  }
});

// Pour les tests
module.exports._internals = { buildCalendar, extractBirthdays, fold, icalText };
