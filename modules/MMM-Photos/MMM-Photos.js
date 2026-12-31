Module.register("MMM-Photos", {
  defaults: {
    // Photo source:
    //   "database"  (default) photos added in the back-office, read with the device id/token
    //   "nextcloud" photos read from a Nextcloud folder (OAuth2 + WebDAV, see the Nextcloud settings below)
    source: "database",

    // Database source settings. The device token is NOT an option: it is read from the PI_TOKEN
    // environment variable or the device.token file (module options are served to the browser by MagicMirror).
    apiUrl: "",                       // Server address (or API_URL environment variable)
    deviceId: "",                     // Device id (or PI_ID environment variable)
    deviceTokenFile: "",              // Device token file (default: config/device.token, written by getconfigmm.sh)
    insecureTls: false,               // true: accept a server certificate that is not valid (like "curl -k")

    // Nextcloud settings (source: "nextcloud")
    nextcloudUrl: "",
    username: "",
    folder: "mirror",

    // Token file (credentials are stored in tokens.json by setup_oauth.js)
    tokenFile: "tokens.json",

    // Display settings
    updateInterval: 30 * 1000,       // Image rotation: 30 seconds
    syncInterval: 10 * 60 * 1000,    // Nextcloud sync: 10 minutes
    transitionDuration: 2000,         // Crossfade duration in ms
    backgroundSize: "cover",          // cover | contain
    order: "random",                  // random | sequential
    opacity: 1.0,                     // Background opacity

    // Image optimization (for low-memory devices like RP3)
    maxWidth: 1920,                  // Max image width in pixels
    maxHeight: 1080,                 // Max image height in pixels
    imageQuality: 80,               // JPEG quality (1-100)
    // Taille du cadre photo en pixels. 0 : taille donnée par le CSS (50vw x 75vh), comme sur le
    // prototype. 1920 x 1080 par défaut recouvrait tout l'écran et masquait les autres modules.
    showWidth: 0,
    showHeight: 0,
    albums: ["TESTAX"],
    timeFormat: "DD/MM/YYYY HH:mm",
  },

  photos: [],
  currentIndex: -1,
  activeLayer: 0,
  rotationTimer: null,
  errorMessage: null,
  noPhotos: false,
  layers: [],

  start: function () {
    Log.info("[MMM-Photos] Module loading...");
    this.sendSocketNotification("SET_CONFIG", this.config);
  },

  getScripts: function () {
    return [this.file("place.js")];
  },

  getStyles: function () {
    return ["MMM-Photos.css"];
  },

  getDom: function () {
    var wrapper = document.createElement("div");
    wrapper.className = "mmm-ncp-wrapper";
    let back = document.createElement("div");
    back.id = "GPHOTO_BACK";
    let info = document.createElement("div");
    info.id = "GPHOTO_INFO";
    info.innerHTML = "Loading...";
    // Make body background transparent so our wrapper shows through
    document.body.style.background = "transparent";

    if (this.errorMessage) {
      var errorDiv = document.createElement("div");
      errorDiv.className = "mmm-ncp-error";
      errorDiv.textContent = this.errorMessage;
      wrapper.appendChild(errorDiv);
      return wrapper;
    }

    if (this.photos.length === 0) {
      var loadingDiv = document.createElement("div");
      loadingDiv.className = "mmm-ncp-loading";
      loadingDiv.textContent = this.noPhotos
        ? (this.config.source === "nextcloud"
          ? "Aucune photo dans le dossier Nextcloud pour le moment."
          : "Aucune photo pour le moment : ajoutez-en depuis votre espace de configuration, rubrique Photos.")
        : "Chargement des photos…";
      wrapper.appendChild(loadingDiv);
      return wrapper;
    }

    // Two image layers for crossfade - all styles inline
    this.layers = [];
    for (var i = 0; i < 2; i++) {
      var layer = document.createElement("div");
      layer.className = "mmm-ncp-layer mmm-ncp-layer-" + i;
      wrapper.appendChild(layer);
      this.layers.push(layer);
    }
    if (this.config.showWidth) wrapper.style.width = this.config.showWidth + "px";
    if (this.config.showHeight) wrapper.style.height = this.config.showHeight + "px";
    wrapper.appendChild(back);
    wrapper.appendChild(info);

    return wrapper;
  },

  notificationReceived: function (notification) {
    if (notification === "DOM_OBJECTS_CREATED") this.watchPlace();
  },

  // La photo s'adapte aux autres modules, voir place.js. Avec une taille imposée : taille du CSS.
  watchPlace: function () {
    if (this.config.showWidth || this.config.showHeight || !this.data.position || this.data.position.startsWith("fullscreen")) return;
    const own = document.getElementById(this.identifier);
    const observer = new ResizeObserver(() => this.placeChanged());
    document.querySelectorAll(".region:not(.fullscreen) > .container").forEach((other) => { if (!other.contains(own)) observer.observe(other); });
    for (const m of own.parentElement.children) if (m !== own) observer.observe(m);
  },

  readPlace: function () {
    const own = document.getElementById(this.identifier).closest(".region");
    const { position } = this.data;
    const px = (name) => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || 0;
    const gap = px("--gap-modules");
    const blocks = [];
    let siblings = 0;
    for (const m of MM.getModules()) {
      const element = document.getElementById(m.identifier);
      if (m === this || !element || element.classList.contains("hidden") || !m.data.position || m.data.position.startsWith("fullscreen")) continue;
      const content = element.querySelector(".module-content");
      if (!content?.textContent.trim() && !content?.querySelector("img, svg, canvas, video")) continue;
      const rect = element.getBoundingClientRect();
      if (element.closest(".region") === own) siblings += rect.height + gap;
      else blocks.push({ position: m.data.position, rect });
    }
    // Ces endroits sont centrés sur une ligne : un module de plus au même endroit bougerait avec la photo, elle garde sa taille
    if (siblings && ["upper_third", "middle_center", "lower_third"].includes(position)) return null;
    return photosPlace.margins({ screen: this.screenSize(), position, blocks, siblings, edge: px("--gap-body-top"), gap, base: this.baseSize() });
  },

  screenSize: function () {
    return { width: window.innerWidth, height: window.innerHeight };
  },

  // Taille habituelle, comme dans MMM-Photos.css
  baseSize: function () {
    return { width: window.innerWidth * 0.5, height: window.innerHeight * 0.75 };
  },

  // La photo rétrécit tout de suite si un module a besoin de place. Elle ne grandit qu'à la photo suivante, voir fitPlace.
  placeChanged: function () {
    const now = this.readPlace();
    if (!now) this.margins = this.seen = null;
    else {
      this.seen = photosPlace.widest(this.seen, now);
      if (this.margins) this.margins = photosPlace.widest(this.margins, now);
    }
    this.applyPlace();
  },

  // Nouvelle photo : la place libre pendant toute la photo d'avant, pour ne pas changer de taille à chaque actualité
  fitPlace: function () {
    if (!this.seen) return;
    this.margins = this.seen;
    this.seen = this.readPlace();
    this.applyPlace();
  },

  applyPlace: function () {
    const wrapper = this.layers[0]?.parentElement;
    if (!wrapper) return;
    wrapper.classList.toggle("mmm-ncp-fitted", Boolean(this.margins));
    if (!this.margins) {
      wrapper.style.cssText = "";
      return;
    }
    const { x, y, width, height } = photosPlace.box(this.screenSize(), this.data.position, this.margins, this.baseSize());
    Object.assign(wrapper.style, { width: `${width}px`, height: `${height}px`, left: "", top: "" });
    if (x === undefined) return;
    wrapper.style.left = `${x - window.innerWidth / 2}px`;
    // En haut ou en bas au centre, la photo est déjà collée à sa place. Ailleurs, la région est centrée sur une ligne : le milieu
    // du module ne dépend pas de la taille de la photo, seul l'écart avec lui compte.
    if (["top_center", "bottom_center"].includes(this.data.position)) return;
    const line = document.getElementById(this.identifier).getBoundingClientRect();
    wrapper.style.top = `${y - (line.top + line.bottom) / 2}px`;
  },

  socketNotificationReceived: function (notification, payload) {
    if (notification === "PHOTOS_UPDATED") {
      Log.info("[MMM-Photos] " + payload.length + " photos update.");
      // Une erreur affichée a remplacé les photos à l'écran : repartir comme au premier envoi
      if (this.errorMessage) this.currentIndex = -1;
      this.errorMessage = null;
      this.photos = payload;

      // No photo (none added yet, or all deleted): stop the slideshow and say so, instead of "Loading..." forever
      if (this.photos.length === 0) {
        if (this.rotationTimer) { clearInterval(this.rotationTimer); this.rotationTimer = null; }
        this.currentIndex = -1;
        this.noPhotos = true;
        this.updateDom(0);
        return;
      }
      this.noPhotos = false;

      if (this.photos.length > 0 && this.currentIndex === -1) {
        this.updateDom(0);
        setTimeout(() => {
          this.showNextPhoto();
          this.startRotation();
        }, 500);
      }
    }

    if (notification === "AUTH_ERROR") {
      Log.error("[MMM-Photos] Auth error: " + payload);
      this.errorMessage = payload;
      if (this.rotationTimer) { clearInterval(this.rotationTimer); this.rotationTimer = null; }
      this.updateDom();
    }
  },

  getNextIndex: function () {
    if (this.photos.length === 0) return -1;

    if (this.config.order === "random") {
      if (this.photos.length === 1) return 0;
      // Sans répétition : une photo ne revient qu'une fois toutes les autres passées. Une photo ajoutée passe dans le tour en cours.
      const current = this.photos[this.currentIndex]?.url;
      const left = () => this.photos.flatMap((photo, i) => (this.seenPhotos.has(photo.url) || photo.url === current ? [] : [i]));
      this.seenPhotos ??= new Set();
      let choices = left();
      if (choices.length === 0) {
        this.seenPhotos.clear();
        choices = left();
      }
      if (choices.length === 0) return 0;
      const next = choices[Math.floor(Math.random() * choices.length)];
      this.seenPhotos.add(this.photos[next].url);
      return next;
    }

    return (this.currentIndex + 1) % this.photos.length;
  },

  showNextPhoto: function () {
    if (this.photos.length === 0 || this.layers.length < 2) {
      Log.warn("[MMM-Photos] showNextPhoto: zero photo.");
      return;
    }

    var nextIndex = this.getNextIndex();
    if (nextIndex === -1) return;

    this.currentIndex = nextIndex;
    var photo = this.photos[this.currentIndex];
    var self = this;
    var back = document.getElementById("GPHOTO_BACK");
    var nextLayer = this.activeLayer === 0 ? 1 : 0;

    // Clean up previous preload image to free memory
    if (this._preloadImg) {
      this._preloadImg.onload = null;
      this._preloadImg.onerror = null;
      this._preloadImg.src = "";
      this._preloadImg = null;
    }

    var img = new Image();
    this._preloadImg = img;
    img.onload = function () {
      self.fitPlace();
      // Use stored layer references instead of querySelectorAll
      self.layers[nextLayer].style.backgroundImage = "url('" + photo.url + "')";
      //self.layers[nextLayer].style.backgroundSize = self.config.backgroundSize;

      // Crossfade using inline opacity (avoids CSS class vs inline style conflict)
      self.layers[nextLayer].style.opacity = String(self.config.opacity);
      self.layers[self.activeLayer].style.opacity = "0";
      
      back.style.backgroundImage = "url('" + photo.url + "')";
      self.activeLayer = nextLayer;

      // Release preload image memory
      img.onload = null;
      img.onerror = null;
      self._preloadImg = null;

      const info = document.getElementById("GPHOTO_INFO");
      info.innerHTML = "";
      let albumTitle = document.createElement("div");
      albumTitle.classList.add("albumTitle");
      self.setIconText(albumTitle, "fas fa-folder", photo.folderName);
      // "database" source: the photo name (editable in the back-office) is shown instead of the album.
      let nameTitle = document.createElement("div");
      nameTitle.classList.add("albumTitle"); // same style as the album title
      let nameIcon = document.createElement("i");
      nameIcon.className = "fas fa-image";
      nameTitle.appendChild(nameIcon);
      nameTitle.appendChild(document.createTextNode(" " + (photo.title || "")));
      let photoTime = document.createElement("div");
      photoTime.classList.add("photoTime");
      photoTime.innerHTML = self.config.timeFormat === "relative" ? moment(photo.dateTaken).fromNow() : moment(photo.dateTaken).format(self.config.timeFormat);
      let infoText = document.createElement("div");
      infoText.classList.add("infoText");
      let fileLocation = document.createElement("div");
      fileLocation.classList.add("fileLocation");
      self.setIconText(fileLocation, "fas fa-map", photo.location);
      if (/^[a-z]{2}$/.test(photo.flag || "")) {
        const mapIcon = fileLocation.firstChild;
        const flag = document.createElement("img");
        flag.className = "flag";
        flag.alt = "";
        flag.onerror = () => flag.replaceWith(mapIcon); // drapeau absent : la carte, comme avant
        flag.src = `/node_modules/flag-icons/flags/4x3/${photo.flag}.svg`;
        mapIcon.replaceWith(flag);
      }

      if (photo.title) infoText.appendChild(nameTitle);
      else if (photo.folderName) infoText.appendChild(albumTitle);
      if(photo.dateTaken) infoText.appendChild(photoTime);
      if(photo.location) infoText.appendChild(fileLocation);
      info.appendChild(infoText);
    };
    img.onerror = function () {
      Log.error("[MMM-Photos] Error from loading : " + photo.url);
      img.onload = null;
      img.onerror = null;
      self._preloadImg = null;
    };
    img.src = photo.url;
  },

  // Icon followed by a text. A text node, not innerHTML: album, name and place come from users or from the photo itself.
  setIconText: function (element, iconClass, text) {
    const icon = document.createElement("i");
    icon.className = iconClass;
    element.append(icon, "\u00a0" + (text || ""));
  },

  startRotation: function () {
    if (this.rotationTimer) clearInterval(this.rotationTimer);
    if (this.inCarousel) return; // MMM-Carrousel fait avancer les photos, voir carouselStep

    var self = this;
    this.rotationTimer = setInterval(function () {
      self.showNextPhoto();
    }, this.config.updateInterval);
  },

  // Caché par MMM-Carrousel : la photo suivante se prépare, elle est en place au retour du module
  suspend: function () {
    if (this.inCarousel && this.currentIndex !== -1) this.showNextPhoto();
  },

  // Appelé par MMM-Carrousel : photo suivante (au retour du module, elle est déjà là) et durée d'une photo
  carouselStep: function (first) {
    if (this.rotationTimer) { clearInterval(this.rotationTimer); this.rotationTimer = null; }
    if (this.currentIndex === -1 || this.errorMessage) return null;
    if (!first) this.showNextPhoto();
    return { ms: this.config.updateInterval, more: false };
  },
});
