/* MagicMirror
 * Module : MMM-GoogleTasksTiny (fork de da4throux/MMM-Buller)
 * MIT Licensed.
 *
 * Affichage : un bloc par liste choisie dans Config, dans l'ordre de Config. Chaque bloc a pour titre le nom de la
 * liste dans Google Tâches (avec son icône et sa couleur), puis au plus maxNumberOfTasksDisplayed tâches de CETTE
 * liste (le maximum est par liste), triées par échéance (sans échéance : en dernier, dans l'ordre de Google).
 * Taille du texte : option tableClass (xsmall, small, medium, large, xlarge), comme le calendrier et la météo.
 */

const TASKS_SIZES = ["xsmall", "small", "medium", "large", "xlarge"];

Module.register("MMM-GoogleTasksTiny", {

  defaults: {
    debug: false,
    list_template: {
      type: "gTasks",
      updateInterval: 6 * 60 * 60 * 1000, // 6 heures (Config écrit 15 min)
    },
    maxNumberOfTasksDisplayed: 4, // par liste
    tableClass: "small",
    maxTitleLength: 40,
    updateDomFrequence: 60 * 1000, // pour passer une tâche « en retard » sans attendre Google
  },

  getStyles: function () {
    return ["font-awesome.css", "MMM-GoogleTasksTiny.css"];
  },

  start: function () {
    Log.info("Starting module: " + this.name);
    this.lists = [];
    this.loaded = false;
    this.googleProblem = null;
    if (!Array.isArray(this.config.lists)) this.config.lists = [];
    // Chaque liste : modèle, puis listDefault éventuel, puis réglages de la liste
    this.config.lists = this.config.lists.map((list, i) => Object.assign(
      {}, this.config.list_template, this.config.listDefault || {}, list, { id: i }
    ));
    this.sendSocketNotification("SET_CONFIG", this.config);
    setInterval(() => this.updateDom(), this.config.updateDomFrequence);
  },

  /** Taille choisie dans Config ; une valeur inconnue (réglage jamais enregistré : « {tasks-tableClass} ») → small */
  sizeClass: function () {
    return TASKS_SIZES.includes(this.config.tableClass) ? this.config.tableClass : "small";
  },

  maxPerList: function () {
    const n = parseInt(this.config.maxNumberOfTasksDisplayed, 10);
    return n > 0 ? n : this.defaults.maxNumberOfTasksDisplayed;
  },

  cut: function (text, max) {
    text = String(text || "").trim();
    return text.length > max ? text.substring(0, max - 1) + "…" : text;
  },

  icon: function (className) {
    const i = document.createElement("i");
    i.className = String(className || "");
    i.setAttribute("aria-hidden", "true");
    return i;
  },

  /** Échéance lisible : « Aujourd'hui », « Demain », sinon la date courte (Google ne donne que le jour) */
  dueLabel: function (due) {
    const day = String(due).substring(0, 10); // yyyy-mm-dd
    const d = new Date(day + "T00:00:00");
    if (isNaN(d)) return "";
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const diff = Math.round((d - today) / 86400000);
    if (diff === 0) return "Aujourd'hui";
    if (diff === 1) return "Demain";
    return d.toLocaleDateString(config.language || "fr", { day: "numeric", month: "short" });
  },

  isLate: function (due) {
    const day = new Date(String(due).substring(0, 10) + "T00:00:00");
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return !isNaN(day) && day < today;
  },

  getTaskRow: function (task, list) {
    const row = document.createElement("tr");
    row.className = "tasks-row";

    const titleCell = document.createElement("td");
    titleCell.className = "tasks-title bright";
    titleCell.textContent = this.cut(task.title || "(sans titre)", this.config.maxTitleLength);
    if (task.notes) {
      const notes = document.createElement("span");
      notes.className = "tasks-notes dimmed";
      notes.textContent = " " + this.cut(task.notes, 30);
      titleCell.appendChild(notes);
    }

    const dueCell = document.createElement("td");
    dueCell.className = "tasks-due";
    if (task.due) {
      dueCell.textContent = this.dueLabel(task.due);
      if (this.isLate(task.due)) {
        dueCell.classList.add("tasks-late", "bright");
        dueCell.appendChild(document.createTextNode(" "));
        dueCell.appendChild(this.icon("fas fa-exclamation"));
      }
    }

    if (list.color) titleCell.style.color = list.color;
    row.appendChild(titleCell);
    row.appendChild(dueCell);
    return row;
  },

  /** Bloc d'une liste : son nom en titre, puis ses tâches */
  getListBlock: function (list, data) {
    const block = document.createElement("div");
    block.className = "tasks-list";

    const header = document.createElement("header");
    header.className = "module-header tasks-header";
    if (list.icon) {
      header.appendChild(this.icon(list.icon));
      header.appendChild(document.createTextNode(" "));
    }
    header.appendChild(document.createTextNode(this.cut(list.label || data.title || "Tâches", 40)));
    if (list.color) header.style.color = list.color;
    block.appendChild(header);

    const tasks = (data.tasks || [])
      .map((task, position) => ({ task, position }))
      .sort((a, b) => {
        if (a.task.due && b.task.due) return String(a.task.due).localeCompare(String(b.task.due)) || a.position - b.position;
        if (a.task.due) return -1;
        if (b.task.due) return 1;
        return a.position - b.position;
      })
      .slice(0, this.maxPerList());

    if (tasks.length === 0) {
      const empty = document.createElement("div");
      empty.className = "tasks-empty dimmed light";
      empty.textContent = "Rien à faire";
      block.appendChild(empty);
      return block;
    }

    const table = document.createElement("table");
    table.className = "tasks-table";
    tasks.forEach(({ task }) => table.appendChild(this.getTaskRow(task, list)));
    block.appendChild(table);
    return block;
  },

  getDom: function () {
    const wrapper = document.createElement("div");
    wrapper.className = "tasks-tiny " + this.sizeClass();

    // Messages en français, lisibles par le propriétaire du miroir (pas de jargon technique).
    if (this.googleProblem) {
      wrapper.classList.add("dimmed", "light");
      const messages = {
        AUTH_MISSING: "Compte Google non connecté : connectez-le depuis votre espace de configuration (section Tâches).",
        SERVICE_INACTIVE: "Tâches indisponibles : abonnement suspendu.",
        GOOGLE_ERROR: "Tâches indisponibles pour le moment : nouvel essai dans quelques minutes."
      };
      wrapper.textContent = messages[this.googleProblem] || messages.GOOGLE_ERROR;
      return wrapper;
    }

    if (this.config.lists.length === 0) {
      wrapper.classList.add("dimmed", "light");
      wrapper.textContent = "Aucune liste de tâches choisie : ajoutez-en depuis votre espace de configuration.";
      return wrapper;
    }

    if (!this.loaded) {
      wrapper.classList.add("dimmed", "light");
      wrapper.textContent = "Chargement des tâches…";
      return wrapper;
    }

    this.config.lists.forEach((list) => {
      const data = this.lists[list.id];
      if (data && data.unavailable) return; // liste d'un compte déconnecté ou supprimée : rien plutôt qu'un bloc vide
      wrapper.appendChild(this.getListBlock(list, data || {}));
    });
    return wrapper;
  },

  socketNotificationReceived: function (notification, payload) {
    switch (notification) {
      case "AUTH_MISSING":
      case "SERVICE_INACTIVE":
      case "GOOGLE_ERROR":
        this.googleProblem = notification;
        this.updateDom();
        break;
      case "DATA":
        this.googleProblem = null;
        this.lists = (payload && payload.lists) || {};
        this.loaded = true;
        this.updateDom();
        if (this.config.debug) console.log("[MMM-GoogleTasksTiny]", this.lists);
        break;
    }
  }
});
