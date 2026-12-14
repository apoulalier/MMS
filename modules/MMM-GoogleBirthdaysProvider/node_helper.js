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
 * Plusieurs comptes Google par miroir (Config >= 1.13.0) : GET {apiUrl}/api/google-link/{deviceId}/access-tokens donne
 * un accès par compte. Anniversaires : ceux de chaque compte qui les a autorisés, doublons fusionnés (même nom, même
 * jour). Agendas : « g<compte>:<identifiant d'agenda> » (option agendas[].id, écrite par Config) ; une valeur sans
 * préfixe désigne un agenda du compte principal. Config plus ancienne : repli sur access-token (un seul compte).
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
const AGENDA_REFRESH_MS = 15 * 60 * 1000;     // agendas Google
const AGENDA_DAYS = 90;                       // événements lus : d'hier à 90 jours
const CALENDAR_API = "https://www.googleapis.com/calendar/v3/calendars";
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

const utcStamp = (d) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

/** Enveloppe VCALENDAR autour de lignes d'événements */
function wrapCalendar(name, eventLines) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Symira//MMM-GoogleBirthdaysProvider//FR",
    "CALSCALE:GREGORIAN",
    `X-WR-CALNAME:${icalText(name)}`,
    ...eventLines,
    "END:VCALENDAR"
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}

/**
 * Anniversaires → calendrier iCal, événements d'une journée.
 *  - année de naissance connue : un événement pour cette année et un pour l'an prochain, avec l'âge (« Élie - 8 ») ;
 *    le calendrier est refait chaque jour, l'âge reste donc juste. Un 29 février tombe le 28 les années non bissextiles ;
 *  - année inconnue : un seul événement répété chaque année (à partir de 2000, année bissextile), sans âge.
 */
function buildCalendar(birthdays, now = new Date()) {
  const stamp = utcStamp(now);
  const events = [];
  const vevent = (uid, date, summary, rrule) => events.push(
    "BEGIN:VEVENT",
    `UID:${uid}@symira-anniversaires`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${date}`,
    ...(rrule ? ["RRULE:FREQ=YEARLY"] : []),
    `SUMMARY:${icalText(summary)}`,
    "TRANSP:TRANSPARENT",
    "END:VEVENT"
  );
  const thisYear = now.getFullYear();
  for (const b of birthdays) {
    if (!b.year) {
      vevent(b.uid, `2000${pad(b.month)}${pad(b.day)}`, b.name, true);
      continue;
    }
    for (const year of [thisYear, thisYear + 1]) {
      const age = year - b.year;
      if (age < 0) continue;
      const day = b.month === 2 && b.day === 29 && !isLeap(year) ? 28 : b.day;
      vevent(`${b.uid}-${year}`, `${year}${pad(b.month)}${pad(day)}`, age > 0 ? `${b.name} - ${age}` : b.name, false);
    }
  }
  return wrapCalendar("Anniversaires", events);
}

/**
 * Événements d'un agenda Google (API Calendar, occurrences déjà dépliées par Google) → calendrier iCal.
 * Seuls le titre et les horaires sont repris (ni lieu, ni description, ni participants).
 */
function buildAgendaCalendar(items, name, now = new Date()) {
  const stamp = utcStamp(now);
  const events = [];
  const dateOnly = (d) => String(d).replace(/-/g, "");
  for (const e of items || []) {
    if (!e || e.status === "cancelled" || !e.start) continue;
    let start, end;
    if (e.start.date) {
      start = `DTSTART;VALUE=DATE:${dateOnly(e.start.date)}`;
      end = e.end && e.end.date ? `DTEND;VALUE=DATE:${dateOnly(e.end.date)}` : null;
    } else if (e.start.dateTime) {
      const s0 = new Date(e.start.dateTime);
      if (Number.isNaN(s0.getTime())) continue;
      start = `DTSTART:${utcStamp(s0)}`;
      const e0 = e.end && e.end.dateTime ? new Date(e.end.dateTime) : null;
      end = e0 && !Number.isNaN(e0.getTime()) ? `DTEND:${utcStamp(e0)}` : null;
    } else continue;
    const uid = crypto.createHash("sha256").update(String(e.id || `${e.summary}${start}`)).digest("hex").slice(0, 24);
    events.push(
      "BEGIN:VEVENT",
      `UID:${uid}@symira-agendas`,
      `DTSTAMP:${stamp}`,
      start,
      ...(end ? [end] : []),
      `SUMMARY:${icalText(e.summary || "Occupé")}`,
      "END:VEVENT"
    );
  }
  return wrapCalendar(name || "Agenda", events);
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

/**
 * Anniversaires de plusieurs comptes Google → une seule liste : un même contact (même nom, à la casse et aux accents
 * près, même jour) n'apparaît qu'une fois ; on garde celui qui connaît l'année de naissance.
 */
function mergeBirthdays(lists) {
  const byKey = new Map();
  const norm = (name) => String(name).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
  for (const list of lists) {
    for (const b of list || []) {
      const key = `${norm(b.name)}|${b.month}|${b.day}`;
      const known = byKey.get(key);
      if (!known || (!known.year && b.year)) byKey.set(key, b);
    }
  }
  return [...byKey.values()];
}

/** Agenda choisi : { ref: compte ou null (principal), id } d'après la valeur écrite par Config */
function parseAgendaId(value) {
  const match = /^g(\d+):(.+)$/.exec(String(value || ""));
  return match ? { ref: Number(match[1]), id: match[2] } : { ref: null, id: String(value || "") };
}

module.exports = NodeHelper.create({
  start: function () {
    this.config = null;
    this.started = false;
    this.calendar = buildCalendar([]);
    this.calendarHash = this.hashOf(this.calendar);
    this.agendaFeeds = new Map();   // index -> { text, hash }
    this.deviceSession = null;
    this.accounts = null;   // Map(compte → accès Google d'une heure), en mémoire seulement
    this.timer = null;
    this.agendaTimer = null;

    // Calendriers servis au miroir lui-même seulement : ni anniversaires ni agendas lisibles depuis le réseau local
    const serve = (res, text) => {
      res.set("Content-Type", "text/calendar; charset=utf-8");
      res.set("Cache-Control", "no-store");
      res.send(text);
    };
    const localOnly = (req, res) => {
      if (LOCAL_ADDRESSES.has(req.socket && req.socket.remoteAddress)) return true;
      res.sendStatus(403);
      return false;
    };
    this.expressApp.get("/" + this.name, (req, res) => {
      if (localOnly(req, res)) serve(res, this.calendar);
    });
    this.expressApp.get("/" + this.name + "/agenda/:index", (req, res) => {
      if (!localOnly(req, res)) return;
      const feed = this.agendaFeeds.get(Number(req.params.index));
      serve(res, feed ? feed.text : buildAgendaCalendar([], "Agenda"));
    });
    console.log(`${LOG} calendrier prêt (vide tant que la configuration n'est pas reçue)`);
  },

  // Le module n'a pas d'affichage : la partie navigateur envoie seulement sa configuration
  socketNotificationReceived: function (notification, payload) {
    if (notification !== "SET_CONFIG" || this.started) return;
    this.started = true;
    this.config = payload || {};
    this.timer = setTimeout(() => this.update(), 3000);
    this.agendaTimer = setTimeout(() => this.updateAgendas(), 4000);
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
    this.sendSocketNotification("CALENDAR_CHANGED", { path: "" });
  },

  /** Remplace le calendrier d'un agenda ; s'il a changé, le planning le relit (adresse …/agenda/<index>) */
  setAgendaFeed: function (index, text) {
    const hash = this.hashOf(text);
    const old = this.agendaFeeds.get(index);
    this.agendaFeeds.set(index, { text, hash });
    if (old ? old.hash === hash : !text.includes("BEGIN:VEVENT")) return;
    this.sendSocketNotification("CALENDAR_CHANGED", { path: `/agenda/${index}` });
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

  /** GET d'une route de Config avec la session du dispositif (reconnexion une fois si elle est refusée sans code) */
  getFromConfig: async function (route) {
    const { apiUrl, deviceId } = this.settings();
    const url = `${apiUrl}/api/google-link/${encodeURIComponent(deviceId)}/${route}`;
    let res = await this.http(url, { headers: { Authorization: `Bearer ${await this.loginDevice(false)}` } });
    let body = await res.json().catch(() => ({}));
    if ((res.status === 401 || res.status === 403) && !body.code) {
      res = await this.http(url, { headers: { Authorization: `Bearer ${await this.loginDevice(true)}` } });
      body = await res.json().catch(() => ({}));
    }
    return { res, body };
  },

  /** Accès de tous les comptes du miroir : Map(compte → { primary, services, token, expiresAt, error }) */
  fetchAccounts: async function (force) {
    const valid = this.accounts && [...this.accounts.values()].every((a) => a.error || a.expiresAt - Date.now() > ACCESS_MARGIN_MS);
    if (!force && valid && this.accounts.size) return this.accounts;
    let { res, body } = await this.getFromConfig("access-tokens");
    let accounts = null;
    if (res.ok && Array.isArray(body.accounts)) {
      accounts = body.accounts;
    } else if (res.status === 404 && !body.code) {
      // Config < 1.13.0 : un seul compte
      ({ res, body } = await this.getFromConfig("access-token"));
      if (res.ok && body.access_token) accounts = [{ account: 0, primary: true, services: body.services || [], access_token: body.access_token, expires_at: body.expires_at }];
    }
    if (!accounts) {
      this.accounts = null;
      throw new AccessError(body.code || `http_${res.status}`, body.error || `HTTP ${res.status}`);
    }
    this.accounts = new Map();
    for (const a of accounts) {
      this.accounts.set(Number(a.account), {
        account: Number(a.account), primary: !!a.primary, services: Array.isArray(a.services) ? a.services : [],
        token: a.access_token || null, error: a.error || null, expiresAt: Number(a.expires_at) || Date.now() + 55 * 60 * 1000
      });
    }
    return this.accounts;
  },

  /** Compte désigné (null : principal), avec le service demandé ; lève une AccessError sinon */
  accountFor: function (ref, service) {
    const list = this.accounts ? [...this.accounts.values()] : [];
    const account = ref === null ? list.find((a) => a.primary) : list.find((a) => a.account === ref);
    if (account && account.error) throw new AccessError("account_unavailable", `compte Google momentanément indisponible (${account.error})`);
    if (!account || !account.services.includes(service)) throw new AccessError("account_missing", "compte Google absent ou sans cet accès");
    return account;
  },

  /** Appel Google authentifié pour un compte ; accès refusé plus tôt que prévu : nouveaux accès, un seul nouvel essai */
  googleGet: async function (url, ref, service, retried) {
    const account = this.accountFor(ref, service);
    const res = await this.http(url, { headers: { Authorization: `Bearer ${account.token}` } });
    if (res.status === 401 && !retried) {
      await this.fetchAccounts(true);
      return this.googleGet(url, ref, service, true);
    }
    return res;
  },

  /** Option googleLink (voir MMM-GoogleTasksTiny) : services autorisés, ou null sans l'option (ancienne Config) */
  linkedServices: function () {
    const v = this.config.googleLink;
    if (typeof v !== "string" || !/^[a-z ]*(@[0-9a-f]+)?$/.test(v)) return null;
    return v.split("@")[0].split(" ").filter(Boolean);
  },

  // ─── Lecture des anniversaires ─────────────────────────────────────

  fetchConnections: async function (ref) {
    const connections = [];
    let pageToken = "";
    for (let page = 0; page < MAX_PAGES; page++) {
      const params = new URLSearchParams({ personFields: "names,birthdays", pageSize: String(PAGE_SIZE) });
      if (pageToken) params.set("pageToken", pageToken);
      const res = await this.googleGet(`${PEOPLE_URL}?${params}`, ref, "birthdays");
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
        const accounts = [...(await this.fetchAccounts(false)).values()].filter((a) => a.services.includes("birthdays"));
        if (!accounts.length) {
          this.setCalendar([]);
          console.log(`${LOG} accès aux anniversaires pas encore autorisé dans l'Espace de configuration`);
          next = WAIT_MS;
        } else {
          const lists = [];
          let failed = 0;
          for (const a of accounts) {
            try {
              lists.push(extractBirthdays(await this.fetchConnections(a.account)));
            } catch (err) {
              // Un compte injoignable n'empêche pas les autres
              if (!(err instanceof AccessError) || !/^(google_|account_)/.test(String(err.code))) throw err;
              failed++;
              console.error(`${LOG} anniversaires d'un compte : ${err.message}`);
            }
          }
          if (failed && !lists.length) throw new AccessError("unavailable", "aucun compte Google lisible");
          const birthdays = mergeBirthdays(lists);
          // Un compte en panne : on garde le calendrier précédent plutôt que d'en retirer ses anniversaires
          if (!failed) this.setCalendar(birthdays);
          else if (!this.calendar.includes("BEGIN:VEVENT")) this.setCalendar(birthdays);
          console.log(`${LOG} ${birthdays.length} anniversaire(s) chargé(s) (${accounts.length} compte(s)${failed ? `, ${failed} injoignable(s)` : ""})`);
          if (failed) next = ERROR_RETRY_MS;
        }
      }
    } catch (err) {
      next = this.handleError(err);
    }
    this.timer = setTimeout(() => this.update(), next);
  },

  // ─── Lecture des agendas Google (toutes les 15 min) ──────────────────

  /** Agendas choisis dans Config : [{ index, id }] */
  agendaList: function () {
    return (Array.isArray(this.config.agendas) ? this.config.agendas : [])
      .map((a) => ({ index: Number(a && a.index), ...parseAgendaId(String((a && a.id) || "").trim()) }))
      .filter((a) => Number.isInteger(a.index) && a.index > 0 && a.id);
  },

  fetchAgendaEvents: async function (agenda) {
    const now = Date.now();
    const items = [];
    let pageToken = "";
    for (let page = 0; page < 5; page++) {
      const params = new URLSearchParams({
        singleEvents: "true",
        orderBy: "startTime",
        timeMin: new Date(now - 24 * 60 * 60 * 1000).toISOString(),
        timeMax: new Date(now + AGENDA_DAYS * 24 * 60 * 60 * 1000).toISOString(),
        maxResults: "250",
        fields: "items(id,status,summary,start,end),nextPageToken"
      });
      if (pageToken) params.set("pageToken", pageToken);
      const res = await this.googleGet(`${CALENDAR_API}/${encodeURIComponent(agenda.id)}/events?${params}`, agenda.ref, "calendar");
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        const detail = (body.error && (body.error.status || body.error.message)) || "";
        throw new AccessError(`google_${res.status}`, `API Calendar : HTTP ${res.status} ${detail}`.trim());
      }
      items.push(...(body.items || []));
      if (!body.nextPageToken) break;
      pageToken = body.nextPageToken;
    }
    return items;
  },

  updateAgendas: async function () {
    clearTimeout(this.agendaTimer);
    const agendas = this.agendaList();
    let next = AGENDA_REFRESH_MS;
    if (!agendas.length) return;   // aucun agenda choisi : une nouvelle config redémarrera le serveur
    const linked = this.linkedServices();
    if (linked && !linked.includes("calendar")) {
      console.log(`${LOG} accès aux agendas pas encore autorisé dans l'Espace de configuration`);
      return;   // aucun appel : une autorisation change la configuration, ce qui redémarre le miroir
    }
    try {
      const accounts = [...(await this.fetchAccounts(false)).values()];
      if (!accounts.some((a) => a.services.includes("calendar"))) {
        console.log(`${LOG} accès aux agendas pas encore autorisé dans l'Espace de configuration`);
        next = WAIT_MS;
      } else {
        let total = 0;
        for (const a of agendas) {
          try {
            const items = await this.fetchAgendaEvents(a);
            this.setAgendaFeed(a.index, buildAgendaCalendar(items, `Agenda ${a.index}`));
            total += items.length;
          } catch (err) {
            // Un agenda illisible (supprimé, plus partagé, compte déconnecté) n'empêche pas les autres
            if (!(err instanceof AccessError) || !/^(google_|account_)/.test(String(err.code))) throw err;
            console.error(`${LOG} agenda ${a.index} : ${err.message}`);
            // Compte déconnecté : l'agenda est vidé ; Google ou compte injoignable : il garde son dernier contenu
            if (err.code === "account_missing") this.setAgendaFeed(a.index, buildAgendaCalendar([], `Agenda ${a.index}`));
          }
        }
        console.log(`${LOG} ${agendas.length} agenda(s), ${total} événement(s)`);
      }
    } catch (err) {
      next = this.handleError(err, { agendas: true });
    }
    this.agendaTimer = setTimeout(() => this.updateAgendas(), next);
  },

  // Renvoie le délai avant le prochain essai. Jamais de jeton dans les journaux.
  handleError: function (err, { agendas = false } = {}) {
    if (agendas && (err.code === "not_linked" || err.code === "service_inactive")) {
      for (const index of this.agendaFeeds.keys()) this.setAgendaFeed(index, buildAgendaCalendar([], "Agenda"));
      console.error(`${LOG} agendas : ${err.code} : ${err.message}`);
      return err.code === "not_linked" && this.linkedServices() ? REFRESH_MS : ERROR_RETRY_MS;
    }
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
module.exports._internals = { buildCalendar, buildAgendaCalendar, extractBirthdays, mergeBirthdays, parseAgendaId, fold, icalText };
