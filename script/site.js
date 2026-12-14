/**
 * WorkColbeef Suite — Lógica del portal (frontend).
 * =============================================================================
 * Todo el comportamiento del portal vive dentro de una única IIFE para no
 * contaminar el ámbito global. No hay bundler ni módulos ES: es JavaScript ES5
 * plano cargado con <script defer>. El punto de entrada es init() (al final del
 * archivo), que registra cada subsistema con funciones `init*`.
 *
 * Subsistemas principales:
 *   - Ajustes/perfil  → localStorage "suite_settings_v2" (tema, preferencias…)
 *   - Navegación      → sidebar (escritorio), drawer (móvil), mosaico y menú
 *   - Accesos recientes → localStorage/sessionStorage según privacidad
 *   - Identidad       → login individual, permisos por programa y SSO
 *   - Acceso admin    → rol Administrador TI (contraseña maestra solo transitoria)
 *   - Acceso directo a programas externos; la autorización depende del portal.
 *   - Métricas de uso  → POST /api/stats/event (telemetría no bloqueante)
 *   - Buscador, chat Beef (Gemini) y reporte de bugs/PQR
 *
 * Convención: la telemetría nunca debe interrumpir la navegación; por eso los
 * fetch de estadísticas capturan el error en silencio.
 *
 * @see DOCUMENTACION.md (sección 5.4)
 */
(function () {
  /* v2: ignora caché v1 para no mostrar datos viejos (nombre/cargo) tras cambios de perfil por defecto */
  var SETTINGS_KEY = "suite_settings_v2";

  /** Historial del chat; el prompt del sistema va en el servidor (server.js + .env). */
  var geminiChatHistory = [];
  var hasAdminSession = false;
  var pendingAdminAccessResolver = null;
  var ADMIN_UNLOCKED_KEY = "WorkColbeef_admin_unlocked_v1";
  var portalSession = null;
  var portalApplicationsBySlug = {};
  var portalAdminUsers = [];
  var portalAdminApplications = [];

  /** Modelo por defecto (alineado con data/suite-settings-default.json) */
  var DEFAULT_SETTINGS = {
    version: 1,
    cuenta: {
      empleadoId: "",
      nombreCompleto: "WorkColbeef",
      cargo: "ninguno",
      departamento: "santander",
      fotoUrl: null,
      iniciales: "W",
      autenticacionDosPasosActiva: false
    },
    preferencias: {
      paginaInicioPorDefecto: "control-operativo",
      tema: "claro",
      idioma: "es-CO",
      zonaHoraria: "America/Bogota"
    },
    notificaciones: {
      alertasInventario: true,
      actualizacionesLogistica: true,
      avisosSistema: true,
      canalCorreo: true,
      canalApp: true
    },
    privacidad: {
      historialPaginas: "guardar_30_dias"
    }
  };

  function deepMerge(base, patch) {
    if (!patch || typeof patch !== "object") return base;
    var out = Array.isArray(base) ? base.slice() : Object.assign({}, base);
    Object.keys(patch).forEach(function (k) {
      var pv = patch[k];
      if (pv && typeof pv === "object" && !Array.isArray(pv) && base[k] && typeof base[k] === "object" && !Array.isArray(base[k])) {
        out[k] = deepMerge(base[k], pv);
      } else {
        out[k] = pv;
      }
    });
    return out;
  }

  function loadSettings() {
    try {
      var raw = localStorage.getItem(SETTINGS_KEY);
      if (!raw) return deepMerge({}, DEFAULT_SETTINGS);
      var parsed = JSON.parse(raw);
      return deepMerge(DEFAULT_SETTINGS, parsed);
    } catch (e) {
      return deepMerge({}, DEFAULT_SETTINGS);
    }
  }

  function saveSettingsModel(model) {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(model));
  }

  var RECENT_ACCESS_KEY = "WorkColbeef_recent_access_v1";
  var RECENT_ACCESS_SESSION_KEY = "WorkColbeef_recent_access_session_v1";
  var RECENT_MAX_ITEMS = 8;
  var pendingRecentAccessMeta = null;

  var APP_ID_LABELS = {
    "control-operativo": "Control operativo",
    "gestion-humana": "Gestión humana",
    logistica: "Logística",
    calidad: "Calidad",
    "tesoreria-cartera": "Tesorería y cartera",
    administrativo: "Administrativo",
    "power-bi": "Power BI"
  };

  function portalJsonFetch(url, options) {
    var opts = options || {};
    opts.credentials = "include";
    opts.headers = Object.assign({ Accept: "application/json" }, opts.headers || {});
    return fetch(url, opts).then(function (res) {
      return res.json().catch(function () {
        return {};
      }).then(function (data) {
        if (!res.ok || data.ok === false) {
          var err = new Error(data.error || data.message || "No se pudo completar la solicitud.");
          err.status = res.status;
          err.details = data.errors || null;
          throw err;
        }
        return data;
      });
    });
  }

  function addDynamicApplicationLink(application) {
    if (document.querySelector('[data-program-id="' + application.slug + '"]')) return;
    var tile = document.querySelector('.moduleTile[data-app-id="' + application.module_slug + '"]');
    var actions = tile && tile.querySelector(".moduleTileActions");
    if (!actions) return;
    var link = document.createElement("a");
    link.className = "moduleTileBtn";
    link.href = application.base_url;
    link.textContent = application.name;
    link.setAttribute("data-program-id", application.slug);
    link.addEventListener("click", function (event) {
      event.preventDefault();
      navigateToModule(application.base_url, moduleMetaFromLink(link, application.module_slug));
    });
    actions.appendChild(link);
  }

  function applyPortalPermissions(data) {
    portalSession = data;
    portalApplicationsBySlug = {};
    (data.applications || []).forEach(function (application) {
      portalApplicationsBySlug[application.slug] = application;
      var existing = document.querySelector('[data-program-id="' + application.slug + '"]');
      if (existing) {
        existing.href = application.base_url;
        existing.textContent = application.name;
      } else {
        addDynamicApplicationLink(application);
      }
    });

    syncVisibleModules();

    var isAdmin = !!(data.user && data.user.is_admin);
    hasAdminSession = isAdmin;
    var settingsBtn = document.getElementById("settingsOpenBtn");
    var logoutBtn = document.getElementById("portalLogoutBtn");
    if (settingsBtn) settingsBtn.hidden = !isAdmin;
    if (logoutBtn) logoutBtn.hidden = false;

    var name = data.user && data.user.name;
    var profileName = document.getElementById("settingsNombreCompleto");
    var profileCargo = document.getElementById("settingsCargo");
    var profileDepartment = document.getElementById("settingsDepartamento");
    var avatar = document.getElementById("settingsProfileAvatar");
    if (profileName) profileName.textContent = name || data.user.username || "Usuario";
    if (profileCargo) profileCargo.textContent = data.user.job_title || "Sin cargo";
    if (profileDepartment) profileDepartment.textContent = data.user.department || "Sin departamento";
    if (avatar) avatar.textContent = (name || data.user.username || "U").charAt(0).toUpperCase();
    renderRecentAccess();
  }

  function syncVisibleModules() {
    document.querySelectorAll(".moduleTileBtn[data-program-id]").forEach(function (link) {
      link.hidden = !portalApplicationsBySlug[link.getAttribute("data-program-id")];
    });
    document.querySelectorAll(".moduleTile").forEach(function (tile) {
      tile.hidden = !tile.querySelector(".moduleTileBtn[data-program-id]:not([hidden])");
    });
    document.querySelectorAll(".menuItem[data-app-id]").forEach(function (item) {
      item.hidden = !document.querySelector(
        '.moduleTile[data-app-id="' + item.getAttribute("data-app-id") + '"]:not([hidden])'
      );
    });
    document.querySelectorAll(".searchModal-link[href]").forEach(function (link) {
      var href = link.getAttribute("href");
      var slug = link.getAttribute("data-program-id");
      var known = (slug && portalApplicationsBySlug[slug]) || null;
      if (!known) {
        Object.keys(portalApplicationsBySlug).some(function (appSlug) {
          var application = portalApplicationsBySlug[appSlug];
          if (application.base_url === href) {
            known = application;
            return true;
          }
          return false;
        });
      }
      if (!known) {
        link.hidden = true;
      } else {
        link.hidden = false;
        link.setAttribute("data-program-id", known.slug);
      }
    });
    document.querySelectorAll(".searchModal-item").forEach(function (item) {
      item.hidden = !item.querySelector("a.searchModal-link:not([hidden])");
    });
    var empty = document.getElementById("dashboardEmpty");
    if (empty) {
      empty.hidden = !!document.querySelector(".moduleTile:not([hidden])");
    }
  }

  function hideUnauthorizedPrograms() {
    portalApplicationsBySlug = {};
    syncVisibleModules();
  }

  function initPortalIdentity() {
    hideUnauthorizedPrograms();
    var logout = document.getElementById("portalLogoutBtn");

    if (logout) {
      logout.addEventListener("click", function () {
        portalJsonFetch("/api/auth/logout", { method: "POST" }).finally(function () {
          window.location.replace("/index.html");
        });
      });
    }

    portalJsonFetch("/api/auth/session")
      .then(function (data) {
        if (data && data.authenticated) {
          applyPortalPermissions(data);
        } else {
          window.location.replace("./index.html");
        }
      })
      .catch(function () {
        window.location.replace("./index.html");
      });
  }

  function launchSsoApplication(slug) {
    portalJsonFetch("/api/sso/authorize/" + encodeURIComponent(slug), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ next: "/app/dashboard.html" })
    })
      .then(function (data) {
        if (!data || !data.url) {
          window.alert("No tienes acceso a este software.");
          return;
        }
        window.location.href = data.url;
      })
      .catch(function (error) {
        window.alert(error.message || "No tienes acceso a este software.");
      });
  }

  function getHistorialMode() {
    var s = loadSettings();
    return (s.privacidad && s.privacidad.historialPaginas) || "guardar_30_dias";
  }

  function getRecentStorageBackend() {
    if (getHistorialMode() === "borrar_al_cerrar") {
      try {
        return sessionStorage;
      } catch (e) {
        return localStorage;
      }
    }
    return localStorage;
  }

  function getRecentStorageKey() {
    return getHistorialMode() === "borrar_al_cerrar" ? RECENT_ACCESS_SESSION_KEY : RECENT_ACCESS_KEY;
  }

  function getRecentRetentionMs() {
    var mode = getHistorialMode();
    if (mode === "guardar_7_dias") return 7 * 24 * 60 * 60 * 1000;
    if (mode === "guardar_30_dias") return 30 * 24 * 60 * 60 * 1000;
    return Infinity;
  }

  function buildRecentEntry(label, href, appId, pinType, programId, programLabel) {
    return {
      id: String(href),
      label: String(label || "Módulo").trim(),
      href: String(href),
      appId: appId || "",
      programId: programId || programIdFromHref(href),
      programLabel: programLabel || label || "Módulo",
      pinType: pinType || "",
      ts: Date.now()
    };
  }

  function purgeRecentAccessList(arr) {
    var now = Date.now();
    var retention = getRecentRetentionMs();
    return arr.filter(function (item) {
      if (!item || !item.href || !item.ts) return false;
      if (retention !== Infinity && now - item.ts > retention) return false;
      return true;
    });
  }

  function loadRecentAccessList() {
    try {
      var raw = getRecentStorageBackend().getItem(getRecentStorageKey());
      if (!raw) return [];
      var parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return purgeRecentAccessList(parsed);
    } catch (e) {
      return [];
    }
  }

  function saveRecentAccessList(arr) {
    try {
      getRecentStorageBackend().setItem(getRecentStorageKey(), JSON.stringify(arr.slice(0, RECENT_MAX_ITEMS)));
    } catch (e) {}
  }

  /**
   * Inserta un acceso al inicio de la lista de "recientes" (patrón MRU).
   *
   * Deduplica por id/href (si ya existía, sube al tope), recorta a
   * RECENT_MAX_ITEMS y re-renderiza. El backend de almacenamiento
   * (localStorage vs sessionStorage) lo decide la preferencia de privacidad.
   *
   * @param {{id?:string,label?:string,href:string,appId?:string,programId?:string,programLabel?:string,pinType?:string}} entry
   */
  function recordRecentAccess(entry) {
    if (!entry || !entry.href) return;
    var list = loadRecentAccessList();
    var id = entry.id || entry.href;
    list = list.filter(function (x) {
      return x.id !== id;
    });
    list.unshift({
      id: id,
      label: entry.label || "Módulo",
      href: entry.href,
      appId: entry.appId || "",
      programId: entry.programId || programIdFromHref(entry.href),
      programLabel: entry.programLabel || entry.label || "Módulo",
      pinType: entry.pinType || "",
      ts: Date.now()
    });
    saveRecentAccessList(list.slice(0, RECENT_MAX_ITEMS));
    renderRecentAccess();
  }

  function formatRecentTime(ts) {
    var diff = Date.now() - ts;
    if (diff < 60000) return "Hace un momento";
    if (diff < 3600000) return "Hace " + Math.max(1, Math.floor(diff / 60000)) + " min";
    if (diff < 86400000) return "Hace " + Math.max(1, Math.floor(diff / 3600000)) + " h";
    if (diff < 172800000) return "Ayer";
    if (diff < 604800000) return "Hace " + Math.floor(diff / 86400000) + " días";
    try {
      return new Date(ts).toLocaleDateString("es-CO", { day: "numeric", month: "short" });
    } catch (e) {
      return "Antes";
    }
  }

  function renderRecentAccess() {
    var section = document.getElementById("recentAccessSection");
    var listEl = document.getElementById("recentAccessList");
    var emptyEl = document.getElementById("recentAccessEmpty");
    var clearBtn = document.getElementById("recentAccessClearBtn");
    if (!listEl || !emptyEl) return;

    var items = loadRecentAccessList();
    if (portalSession) {
      items = items.filter(function (item) {
        return Object.keys(portalApplicationsBySlug).some(function (slug) {
          return portalApplicationsBySlug[slug].base_url === item.href;
        });
      });
    }
    listEl.textContent = "";

    if (!items.length) {
      if (section) section.hidden = true;
      emptyEl.hidden = true;
      if (clearBtn) clearBtn.hidden = true;
      return;
    }

    if (section) section.hidden = false;
    emptyEl.hidden = true;
    if (clearBtn) clearBtn.hidden = false;

    items.forEach(function (item) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "historyItem historyItem--action";
      btn.setAttribute("role", "listitem");
      btn.setAttribute("data-href", item.href);
      btn.setAttribute("data-app-id", item.appId || "");
      btn.setAttribute("data-pin-type", item.pinType || "");

      var main = document.createElement("span");
      main.className = "historyItemMain";

      var moduleLabel = APP_ID_LABELS[item.appId] || "";
      if (moduleLabel) {
        var mod = document.createElement("span");
        mod.className = "historyItemModule";
        mod.textContent = moduleLabel;
        main.appendChild(mod);
      }

      var name = document.createElement("span");
      name.className = "historyItemName";
      name.textContent = item.label;
      main.appendChild(name);

      var time = document.createElement("span");
      time.className = "historyItemTime";
      time.textContent = formatRecentTime(item.ts);

      btn.appendChild(main);
      btn.appendChild(time);
      btn.addEventListener("click", function () {
        openRecentAccessItem(item);
      });
      listEl.appendChild(btn);
    });
  }

  function openRecentAccessItem(item) {
    if (!item || !item.href) return;
    var allowed = Object.keys(portalApplicationsBySlug).some(function (slug) {
      return portalApplicationsBySlug[slug].base_url === item.href;
    });
    if (portalSession && !allowed) return;
    if (item.appId) {
      sendUsageEvent("module_click", item.appId);
      setActiveMenuByAppId(item.appId);
    }
    closeSettingsView();
    navigateToModule(item.href, {
      label: item.label,
      appId: item.appId,
        programId: item.programId || programIdFromHref(item.href),
        programLabel: item.programLabel || item.label,
      pinType: item.pinType,
      skipRecord: true
    });
  }

  function clearRecentAccess() {
    try {
      getRecentStorageBackend().removeItem(getRecentStorageKey());
    } catch (e) {}
    renderRecentAccess();
  }

  /**
   * Punto único de navegación hacia un programa externo.
   *
   * Centraliza el registro de accesos, la telemetría y la navegación.
   *
   * Valida que href sea http(s) para evitar navegar a esquemas inseguros.
   *
   * @param {string} href URL absoluta del programa.
   * @param {{label?:string,appId?:string,programId?:string,programLabel?:string,pinType?:string,skipRecord?:boolean}} [meta]
   */
  function navigateToModule(href, meta) {
    if (!href || !/^https?:\/\//i.test(String(href))) return;
    meta = meta || {};

    var portalApplication = portalApplicationsBySlug[meta.applicationSlug || ""];
    if (!portalApplication) {
      Object.keys(portalApplicationsBySlug).some(function (slug) {
        if (portalApplicationsBySlug[slug].base_url === href) {
          portalApplication = portalApplicationsBySlug[slug];
          return true;
        }
        return false;
      });
    }
    if (portalApplication && portalApplication.sso_type === "workcolbeef_code") {
      launchSsoApplication(portalApplication.slug);
      return;
    }

    if (!meta.skipRecord) {
      recordRecentAccess(buildRecentEntry(meta.label, href, meta.appId, "", meta.programId, meta.programLabel));
    }
    sendUsageEvent("module_click", meta.appId, meta);
    window.location.href = href;
  }

  /**
   * Construye el objeto `meta` de un enlace de programa a partir del DOM.
   *
   * Deriva una etiqueta legible ("Módulo · Programa"), el identificador de
   * programa desde la URL. Así navigateToModule() recibe siempre la misma forma
   * sin importar de qué tarjeta venga el clic.
   *
   * @param {HTMLAnchorElement} el Enlace del programa.
   * @param {string} appId Id del módulo contenedor.
   * @returns {{label:string,appId:string,programId:string,programLabel:string,pinType:string}}
   */
  function skipsPowerBiPin(el) {
    return el && el.getAttribute("data-powerbi-pin") === "none";
  }

  function moduleMetaFromLink(el, appId) {
    var label = (el.textContent || "").replace(/\s+/g, " ").trim();
    var tile = el.closest(".moduleTile");
    var tileName = tile && tile.querySelector(".moduleTileName");
    var moduleName = tileName ? tileName.textContent.trim() : APP_ID_LABELS[appId] || "";
    if (moduleName && label && label !== moduleName) {
      label = moduleName + " · " + label;
    } else if (!label && moduleName) {
      label = moduleName;
    }
    return {
      label: label || moduleName || "Módulo",
      appId: appId || (tile && tile.getAttribute("data-app-id")) || "",
      applicationSlug: el.getAttribute("data-program-id") || "",
      programId: programIdFromHref(el.getAttribute("href") || label),
      programLabel: label || moduleName || "Módulo",
      pinType: ""
    };
  }

  function initRecentAccess() {
    renderRecentAccess();
    var clearBtn = document.getElementById("recentAccessClearBtn");
    if (clearBtn) {
      clearBtn.addEventListener("click", function () {
        clearRecentAccess();
      });
    }
  }

  function applyTheme(tema) {
    document.body.setAttribute("data-suite-theme", tema === "oscuro" ? "oscuro" : "claro");
  }

  function applySettingsToUI(model) {
    var c = model.cuenta || {};
    var nombre = document.getElementById("settingsNombreCompleto");
    var cargo = document.getElementById("settingsCargo");
    var dep = document.getElementById("settingsDepartamento");
    var avatar = document.getElementById("settingsProfileAvatar");
    if (nombre) nombre.textContent = c.nombreCompleto || "";
    if (cargo) cargo.textContent = c.cargo || "";
    if (dep) dep.textContent = c.departamento || "";
    if (avatar) {
      var ini = (c.iniciales || "").trim();
      if (!ini) {
        var nom = (c.nombreCompleto || "").trim();
        if (nom.length >= 2) ini = nom.slice(0, 2).toUpperCase();
        else if (nom.length === 1) ini = nom.toUpperCase();
        else ini = "C";
      }
      avatar.textContent = ini;
    }

    var p = model.preferencias || {};
    var elPag = document.getElementById("prefPaginaInicio");
    var elTema = document.getElementById("prefTema");
    var elIdi = document.getElementById("prefIdioma");
    var elZ = document.getElementById("prefZona");
    if (elPag) elPag.value = p.paginaInicioPorDefecto || "control-operativo";
    if (elTema) elTema.value = p.tema === "oscuro" ? "oscuro" : "claro";
    if (elIdi) elIdi.value = p.idioma || "es-CO";
    if (elZ) elZ.value = p.zonaHoraria || "America/Bogota";
    applyTheme(p.tema);

    var n = model.notificaciones || {};
    function setSw(id, on) {
      var el = document.getElementById(id);
      if (!el) return;
      el.checked = !!on;
      el.setAttribute("aria-checked", on ? "true" : "false");
    }
    setSw("notifInventario", n.alertasInventario);
    setSw("notifLogistica", n.actualizacionesLogistica);
    setSw("notifSistema", n.avisosSistema);
    var ce = document.getElementById("canalEmail");
    var ca = document.getElementById("canalApp");
    if (ce) ce.checked = !!n.canalCorreo;
    if (ca) ca.checked = !!n.canalApp;

    var priv = model.privacidad || {};
    var elH = document.getElementById("privHistorial");
    if (elH) elH.value = priv.historialPaginas || "guardar_30_dias";
  }

  function collectSettingsFromUI() {
    var base = loadSettings();
    var c = base.cuenta || {};
    var p = base.preferencias || {};
    var n = base.notificaciones || {};
    var priv = base.privacidad || {};

    var elTema = document.getElementById("prefTema");
    var elPag = document.getElementById("prefPaginaInicio");
    var elIdi = document.getElementById("prefIdioma");
    var elZ = document.getElementById("prefZona");
    p.tema = elTema && elTema.value === "oscuro" ? "oscuro" : "claro";
    p.paginaInicioPorDefecto = elPag ? elPag.value : p.paginaInicioPorDefecto;
    p.idioma = elIdi ? elIdi.value : p.idioma;
    p.zonaHoraria = elZ ? elZ.value : p.zonaHoraria;

    function getSw(id) {
      var el = document.getElementById(id);
      return el ? !!el.checked : false;
    }
    n.alertasInventario = getSw("notifInventario");
    n.actualizacionesLogistica = getSw("notifLogistica");
    n.avisosSistema = getSw("notifSistema");
    var ce = document.getElementById("canalEmail");
    var ca = document.getElementById("canalApp");
    n.canalCorreo = ce ? !!ce.checked : n.canalCorreo;
    n.canalApp = ca ? !!ca.checked : n.canalApp;

    var elH = document.getElementById("privHistorial");
    priv.historialPaginas = elH ? elH.value : priv.historialPaginas;

    return {
      version: base.version || DEFAULT_SETTINGS.version,
      cuenta: c,
      preferencias: p,
      notificaciones: n,
      privacidad: priv
    };
  }

  function setActiveMenuByAppId(appId) {
    var links = Array.prototype.slice.call(document.querySelectorAll(".menuItem"));
    links.forEach(function (x) {
      x.classList.toggle("active", x.getAttribute("data-app-id") === appId);
    });
  }

  function showView(which) {
    var home = document.getElementById("viewHome");
    var settings = document.getElementById("viewSettings");
    var backBtn = document.getElementById("backFromSettingsBtn");
    if (which === "settings") {
      if (home) {
        home.classList.remove("mainView--active");
        home.hidden = true;
      }
      if (settings) {
        settings.hidden = false;
        settings.classList.add("mainView--active");
      }
      if (backBtn) backBtn.hidden = false;
    } else {
      if (settings) {
        settings.hidden = true;
        settings.classList.remove("mainView--active");
      }
      if (home) {
        home.hidden = false;
        home.classList.add("mainView--active");
      }
      if (backBtn) backBtn.hidden = true;
    }
  }

  function openSettingsView() {
    applySettingsToUI(loadSettings());
    if (portalSession && portalSession.user) {
      var user = portalSession.user;
      var profileName = document.getElementById("settingsNombreCompleto");
      var profileCargo = document.getElementById("settingsCargo");
      var profileDepartment = document.getElementById("settingsDepartamento");
      var avatar = document.getElementById("settingsProfileAvatar");
      if (profileName) profileName.textContent = user.name || user.username || "Usuario";
      if (profileCargo) profileCargo.textContent = user.job_title || "Sin cargo";
      if (profileDepartment) profileDepartment.textContent = user.department || "Sin departamento";
      if (avatar) avatar.textContent = (user.name || user.username || "U").charAt(0).toUpperCase();
    }
    activateSettingsTab("usuarios");
    showView("settings");
  }

  function closeSettingsView() {
    showView("home");
  }

  function setAdminAccessError(msg) {
    var err = document.getElementById("adminAccessError");
    if (!err) return;
    var hasMsg = !!(msg && String(msg).trim());
    err.hidden = !hasMsg;
    err.textContent = hasMsg ? String(msg) : "";
  }

  function setAdminPasswordVisibility(visible) {
    var pwd = document.getElementById("adminAccessPassword");
    var toggle = document.getElementById("adminAccessPasswordToggle");
    if (pwd) pwd.type = visible ? "text" : "password";
    if (toggle) {
      toggle.setAttribute("aria-pressed", visible ? "true" : "false");
      toggle.setAttribute("aria-label", visible ? "Ocultar contraseña" : "Mostrar contraseña");
      toggle.title = visible ? "Ocultar contraseña" : "Mostrar contraseña";
    }
  }

  function openAdminAccessModal() {
    closeSearchModal();
    closeFeedbackModal();
    var modal = document.getElementById("adminAccessModal");
    if (!modal) return;
    modal.hidden = false;
    modal.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
    setAdminAccessError("");
    var pwd = document.getElementById("adminAccessPassword");
    if (pwd) {
      pwd.value = "";
      setAdminPasswordVisibility(false);
      pwd.focus();
    }
  }

  function closeAdminAccessModal() {
    var modal = document.getElementById("adminAccessModal");
    if (!modal) return;
    modal.hidden = true;
    modal.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
    setAdminAccessError("");
  }

  function resolvePendingAdminAccess(ok) {
    if (!pendingAdminAccessResolver) return;
    pendingAdminAccessResolver(!!ok);
    pendingAdminAccessResolver = null;
  }

  function checkAdminSession() {
    return fetch("/api/admin/session", {
      method: "GET",
      credentials: "include"
    })
      .then(function (res) {
        return res.json().then(function (data) {
          if (!res.ok) return false;
          return !!(data && data.authenticated);
        });
      })
      .catch(function () {
        return false;
      });
  }

  function requestAdminAccess() {
    if (portalSession) {
      return Promise.resolve(!!(portalSession.user && portalSession.user.is_admin));
    }
    if (hasAdminSession) return Promise.resolve(true);
    // Requiere contraseña por pestaña: solo recuerda en sessionStorage.
    // Si cierras el navegador/la pestaña (sales del programa), vuelve a pedirla.
    try {
      if (sessionStorage.getItem(ADMIN_UNLOCKED_KEY) === "1") {
        hasAdminSession = true;
        return Promise.resolve(true);
      }
    } catch (e) {}

    if (pendingAdminAccessResolver) return Promise.resolve(false);
    openAdminAccessModal();
    return new Promise(function (resolve) {
      pendingAdminAccessResolver = resolve;
    });
  }

  function activateSettingsTab(tabId) {
    var tabs = Array.prototype.slice.call(document.querySelectorAll(".settingsTab"));
    var panels = Array.prototype.slice.call(document.querySelectorAll(".settingsPanel"));
    tabs.forEach(function (btn) {
      var id = btn.getAttribute("data-tab");
      var active = id === tabId;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });
    panels.forEach(function (panel) {
      var pid = panel.id.replace("panel-", "");
      var active = pid === tabId;
      panel.classList.toggle("is-visible", active);
      panel.hidden = !active;
    });
    if (tabId === "estadisticas") {
      loadUsageStats();
    }
    if (tabId === "bugs") {
      loadBugAdminStats();
    }
    if (tabId === "usuarios") {
      loadPortalAdminUsers();
    }
    if (tabId === "aplicaciones") {
      loadPortalAdminApplications();
    }
  }

  function setFieldValue(id, value) {
    var field = document.getElementById(id);
    if (field) field.value = value == null ? "" : String(value);
  }

  function syncCorporateUsername() {
    var email = document.getElementById("portalUserEmail");
    var username = document.getElementById("portalUserUsername");
    if (!email || !username) return;
    var normalized = email.value.trim().toLowerCase();
    var corporate = /@(colbeef\.com|colbeef\.com\.co)$/i.test(normalized);
    username.readOnly = corporate;
    if (corporate) username.value = normalized;
  }

  function renderPortalPermissions(selectedAccesses) {
    var root = document.getElementById("portalPermissionList");
    if (!root) return;
    root.textContent = "";
    var selected = {};
    (selectedAccesses || []).forEach(function (access) {
      var id = typeof access === "object" ? access.id : access;
      selected[String(id)] = typeof access === "object" ? access : {};
    });
    var groups = {};
    portalAdminApplications.forEach(function (application) {
      var moduleName = application.module_name || "Otros";
      if (!groups[moduleName]) {
        var section = document.createElement("section");
        section.className = "portalPermissionGroup";
        var heading = document.createElement("h5");
        heading.className = "portalPermissionGroupTitle";
        heading.textContent = moduleName;
        var grid = document.createElement("div");
        grid.className = "portalPermissionGroupGrid";
        section.appendChild(heading);
        section.appendChild(grid);
        root.appendChild(section);
        groups[moduleName] = grid;
      }

      var card = document.createElement("article");
      card.className = "portalPermissionItem";
      var selection = selected[String(application.id)];
      var header = document.createElement("label");
      header.className = "portalPermissionHeader";
      var checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.value = String(application.id);
      checkbox.checked = !!selection;
      checkbox.disabled = false;
      checkbox.setAttribute("data-portal-application-id", String(application.id));
      var text = document.createElement("span");
      text.textContent = application.name +
        (selection && selection.provisioning_status === "error" ? " · Error de vinculación" : "");
      header.appendChild(checkbox);
      header.appendChild(text);
      card.appendChild(header);

      var settings = document.createElement("div");
      settings.className = "portalPermissionSettings";
      if ((application.available_roles || []).length) {
        var roleLabel = document.createElement("span");
        roleLabel.className = "portalPermissionFieldLabel";
        roleLabel.textContent = "Rol en " + application.name;
        var role = document.createElement("select");
        role.className = "fieldControl portalPermissionRole";
        role.setAttribute("data-portal-application-role", String(application.id));
        role.setAttribute("aria-label", "Rol en " + application.name);
        (application.available_roles || []).forEach(function (availableRole) {
          var option = document.createElement("option");
          option.value = availableRole;
          option.textContent = availableRole;
          option.selected = selection && selection.local_role === availableRole;
          role.appendChild(option);
        });
        role.disabled = !checkbox.checked;
        settings.appendChild(roleLabel);
        settings.appendChild(role);
        var permissions = document.createElement("span");
        permissions.className = "portalPermissionFields";
        function renderPermissionFields() {
          permissions.textContent = "";
          (application.permission_fields || []).forEach(function (field) {
            if ((field.roles || []).length && !field.roles.includes(role.value)) return;
            var type = field.type || "select";
            var options = type === "multiselect"
              ? (field.options || [])
              : ((field.options_by_role || {})[role.value] || []);
            if (type === "select" && !options.length) return;
            var permission = document.createElement(
              type === "boolean" ? "input" : (type === "multiselect" ? "div" : "select")
            );
            if (type === "boolean") {
              permission.type = "checkbox";
              permission.checked = !!(selection && selection.local_permissions &&
                selection.local_permissions[field.key]);
            } else if (type === "multiselect") {
              permission.className = "portalPermissionOptionGrid";
            } else {
              permission.className = "fieldControl portalPermissionRole";
            }
            permission.setAttribute("data-portal-application-permission", String(application.id));
            permission.setAttribute("data-permission-key", field.key);
            permission.setAttribute("data-permission-type", type);
            permission.setAttribute("aria-label", field.label + " en " + application.name);
            if (type === "multiselect") {
              var optionActions = document.createElement("span");
              optionActions.className = "portalPermissionOptionActions";
              [["Seleccionar todos", true], ["Limpiar", false]].forEach(function (action) {
                var actionButton = document.createElement("button");
                actionButton.type = "button";
                actionButton.textContent = action[0];
                actionButton.disabled = !checkbox.checked;
                actionButton.addEventListener("click", function () {
                  Array.prototype.forEach.call(
                    permission.querySelectorAll("input"),
                    function (option) { option.checked = action[1]; }
                  );
                });
                optionActions.appendChild(actionButton);
              });
              permission.appendChild(optionActions);
            }
            options.forEach(function (optionValue) {
              var value = typeof optionValue === "object" ? optionValue.value : optionValue;
              var optionLabel = typeof optionValue === "object" ? optionValue.label : optionValue;
              var selectedValue = selection && selection.local_permissions &&
                selection.local_permissions[field.key];
              if (type === "multiselect") {
                var optionRow = document.createElement("label");
                optionRow.className = "portalPermissionOption";
                var optionCheckbox = document.createElement("input");
                optionCheckbox.type = "checkbox";
                optionCheckbox.value = value;
                optionCheckbox.checked = Array.isArray(selectedValue) && selectedValue.includes(value);
                optionCheckbox.disabled = !checkbox.checked;
                optionRow.appendChild(optionCheckbox);
                optionRow.appendChild(document.createTextNode(optionLabel));
                permission.appendChild(optionRow);
              } else {
                var permissionOption = document.createElement("option");
                permissionOption.value = value;
                permissionOption.textContent = optionLabel;
                permissionOption.selected = selectedValue === value;
                permission.appendChild(permissionOption);
              }
            });
            if (type !== "multiselect") permission.disabled = !checkbox.checked;
            if (type === "boolean") {
              var permissionLabel = document.createElement("label");
              permissionLabel.className = "portalPermissionBoolean";
              permissionLabel.appendChild(permission);
              permissionLabel.appendChild(document.createTextNode(field.label));
              permissions.appendChild(permissionLabel);
              return;
            }
            var permissionTitle = document.createElement("span");
            permissionTitle.className = "portalPermissionFieldLabel";
            permissionTitle.textContent = field.label;
            permissions.appendChild(permissionTitle);
            permissions.appendChild(permission);
          });
        }
        renderPermissionFields();
        role.addEventListener("change", renderPermissionFields);
        checkbox.addEventListener("change", function () {
          role.disabled = !checkbox.checked;
          settings.hidden = !checkbox.checked;
          card.classList.toggle("is-selected", checkbox.checked);
          Array.prototype.forEach.call(
            permissions.querySelectorAll("select,input,button"),
            function (permission) { permission.disabled = !checkbox.checked; }
          );
        });
        settings.appendChild(permissions);
      } else {
        checkbox.addEventListener("change", function () {
          card.classList.toggle("is-selected", checkbox.checked);
        });
      }
      settings.hidden = !checkbox.checked;
      card.classList.toggle("is-selected", checkbox.checked);
      card.appendChild(settings);
      groups[moduleName].appendChild(card);
    });
  }

  function resetPortalUserForm() {
    var form = document.getElementById("portalUserForm");
    if (form) form.reset();
    var username = document.getElementById("portalUserUsername");
    if (username) username.readOnly = false;
    setFieldValue("portalUserId", "");
    setFieldValue("portalUserRole", "user");
    setFieldValue("portalUserActive", "1");
    var password = document.getElementById("portalUserPassword");
    if (password) {
      password.required = true;
      password.placeholder = "Obligatoria al crear";
    }
    renderPortalPermissions([]);
    var status = document.getElementById("portalUserFormStatus");
    if (status) status.textContent = "";
  }

  function openPortalUserDialog() {
    var dialog = document.getElementById("portalUserDialog");
    if (dialog && !dialog.open) dialog.showModal();
  }

  function closePortalUserDialog() {
    var dialog = document.getElementById("portalUserDialog");
    if (dialog && dialog.open) dialog.close();
  }

  function editPortalUser(user) {
    setFieldValue("portalUserId", user.id);
    setFieldValue("portalUserUsername", user.username);
    setFieldValue("portalUserName", user.name);
    setFieldValue("portalUserEmail", user.email);
    syncCorporateUsername();
    setFieldValue("portalUserPassword", "");
    var password = document.getElementById("portalUserPassword");
    if (password) {
      password.required = false;
      password.placeholder = "Vacía para conservar la actual";
    }
    setFieldValue("portalUserRole", user.role);
    setFieldValue("portalUserActive", user.is_active ? "1" : "0");
    setFieldValue("portalUserDepartment", user.department);
    setFieldValue("portalUserJobTitle", user.job_title);
    renderPortalPermissions(user.applications || []);
    var title = document.getElementById("portalUserDialogTitle");
    if (title) title.textContent = "Editar usuario";
    openPortalUserDialog();
  }

  function normalizePortalUserSearch(value) {
    return String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();
  }

  function renderPortalUsers() {
    var root = document.getElementById("portalUsersList");
    if (!root) return;
    root.textContent = "";
    var search = document.getElementById("portalUserSearch");
    var query = normalizePortalUserSearch(search && search.value);
    var users = portalAdminUsers.filter(function (user) {
      if (!query) return true;
      return normalizePortalUserSearch([
        user.name,
        user.username,
        user.email,
        user.department,
        user.job_title
      ].join(" ")).includes(query);
    });
    var count = document.getElementById("portalUsersResultCount");
    if (count) {
      count.textContent = users.length === 1
        ? "1 usuario encontrado"
        : users.length + " usuarios encontrados";
    }
    if (!users.length) {
      var empty = document.createElement("p");
      empty.className = "portalUsersEmpty";
      empty.textContent = "No se encontraron usuarios con ese criterio.";
      root.appendChild(empty);
      return;
    }
    users.forEach(function (user) {
      var row = document.createElement("div");
      row.className = "portalAdminRow";
      var meta = document.createElement("div");
      meta.className = "portalAdminRowMeta";
      var name = document.createElement("strong");
      name.textContent = user.name + " · " + (user.role === "admin" ? "Administrador TI" : "Usuario");
      var detail = document.createElement("span");
      var provisioningErrors = (user.applications || []).filter(function (application) {
        return application.provisioning_status === "error";
      }).length;
      detail.textContent =
        user.username + " · " + (user.email || "sin correo") + " · " +
        (user.is_active ? "Activo" : "Inactivo") + " · " +
        (user.applications || []).length + " programa(s)" +
        (provisioningErrors ? " · " + provisioningErrors + " sin vincular" : "");
      var edit = document.createElement("button");
      edit.type = "button";
      edit.className = "portalAdminEditBtn";
      edit.textContent = "Editar";
      edit.addEventListener("click", function () { editPortalUser(user); });
      meta.appendChild(name);
      meta.appendChild(detail);
      row.appendChild(meta);
      row.appendChild(edit);
      root.appendChild(row);
    });
  }

  function loadPortalAdminUsers() {
    if (!portalSession || !portalSession.user || !portalSession.user.is_admin) return;
    var root = document.getElementById("portalUsersList");
    if (root) root.textContent = "Cargando usuarios…";
    portalJsonFetch("/api/portal-admin/users")
      .then(function (data) {
        portalAdminUsers = data.users || [];
        portalAdminApplications = data.applications || [];
        renderPortalPermissions([]);
        renderPortalUsers();
      })
      .catch(function (error) {
        if (root) root.textContent = error.message;
      });
  }

  function resetPortalApplicationForm() {
    var form = document.getElementById("portalApplicationForm");
    if (form) form.reset();
    setFieldValue("portalApplicationId", "");
    setFieldValue("portalApplicationSsoType", "none");
    setFieldValue("portalApplicationOrder", "100");
    setFieldValue("portalApplicationActive", "1");
    var status = document.getElementById("portalApplicationFormStatus");
    if (status) status.textContent = "";
  }

  function editPortalApplication(application) {
    setFieldValue("portalApplicationId", application.id);
    setFieldValue("portalApplicationSlug", application.slug);
    setFieldValue("portalApplicationName", application.name);
    setFieldValue("portalApplicationModuleSlug", application.module_slug);
    setFieldValue("portalApplicationModuleName", application.module_name);
    setFieldValue("portalApplicationUrl", application.base_url);
    setFieldValue("portalApplicationSsoType", application.sso_type);
    setFieldValue("portalApplicationAudience", application.sso_audience);
    setFieldValue("portalApplicationOrder", application.sort_order);
    setFieldValue("portalApplicationActive", application.is_active ? "1" : "0");
    var form = document.getElementById("portalApplicationForm");
    if (form) form.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function renderPortalApplications() {
    var root = document.getElementById("portalApplicationsList");
    if (!root) return;
    root.textContent = "";
    portalAdminApplications.forEach(function (application) {
      var row = document.createElement("div");
      row.className = "portalAdminRow";
      var meta = document.createElement("div");
      meta.className = "portalAdminRowMeta";
      var name = document.createElement("strong");
      name.textContent = application.module_name + " · " + application.name;
      var detail = document.createElement("span");
      detail.textContent =
        application.slug + " · " +
        (application.is_active ? "Activa" : "Inactiva") + " · " +
        (application.sso_type === "workcolbeef_code" ? "SSO" : "Login propio");
      var edit = document.createElement("button");
      edit.type = "button";
      edit.className = "portalAdminEditBtn";
      edit.textContent = "Editar";
      edit.addEventListener("click", function () { editPortalApplication(application); });
      meta.appendChild(name);
      meta.appendChild(detail);
      row.appendChild(meta);
      row.appendChild(edit);
      root.appendChild(row);
    });
  }

  function loadPortalAdminApplications() {
    if (!portalSession || !portalSession.user || !portalSession.user.is_admin) return;
    var root = document.getElementById("portalApplicationsList");
    if (root) root.textContent = "Cargando aplicaciones…";
    portalJsonFetch("/api/portal-admin/applications")
      .then(function (data) {
        portalAdminApplications = data.applications || [];
        renderPortalApplications();
      })
      .catch(function (error) {
        if (root) root.textContent = error.message;
      });
  }

  function initPortalAdminForms() {
    var userForm = document.getElementById("portalUserForm");
    var userCancel = document.getElementById("portalUserCancelEdit");
    var userCreate = document.getElementById("portalUserCreate");
    var userDialog = document.getElementById("portalUserDialog");
    var userDialogClose = document.getElementById("portalUserDialogClose");
    var userSearch = document.getElementById("portalUserSearch");
    var userEmail = document.getElementById("portalUserEmail");
    var applicationForm = document.getElementById("portalApplicationForm");
    var applicationCancel = document.getElementById("portalApplicationCancelEdit");

    if (userCreate) {
      userCreate.addEventListener("click", function () {
        resetPortalUserForm();
        var title = document.getElementById("portalUserDialogTitle");
        if (title) title.textContent = "Crear usuario";
        openPortalUserDialog();
      });
    }
    if (userCancel) userCancel.addEventListener("click", closePortalUserDialog);
    if (userDialogClose) userDialogClose.addEventListener("click", closePortalUserDialog);
    if (userDialog) {
      userDialog.addEventListener("close", resetPortalUserForm);
      userDialog.addEventListener("click", function (event) {
        if (event.target === userDialog) closePortalUserDialog();
      });
    }
    if (userSearch) userSearch.addEventListener("input", renderPortalUsers);
    if (userEmail) userEmail.addEventListener("input", syncCorporateUsername);
    if (applicationCancel) applicationCancel.addEventListener("click", resetPortalApplicationForm);

    if (userForm) {
      userForm.addEventListener("submit", function (event) {
        event.preventDefault();
        var id = document.getElementById("portalUserId").value;
        var password = document.getElementById("portalUserPassword").value;
        var applicationAccesses = Array.prototype.slice.call(
          document.querySelectorAll("[data-portal-application-id]:checked")
        ).map(function (checkbox) {
          var applicationId = Number(checkbox.value);
          var role = document.querySelector(
            "[data-portal-application-role='" + applicationId + "']"
          );
          var permissions = {};
          Array.prototype.forEach.call(
            document.querySelectorAll(
              "[data-portal-application-permission='" + applicationId + "']"
            ),
            function (permission) {
              var type = permission.getAttribute("data-permission-type");
              var value = permission.value;
              if (type === "boolean") value = permission.checked;
              if (type === "multiselect") {
                value = Array.prototype.map.call(
                  permission.querySelectorAll("input:checked"),
                  function (option) { return option.value; }
                );
              }
              permissions[permission.getAttribute("data-permission-key")] = value;
            }
          );
          return {
            application_id: applicationId,
            role: role ? role.value : null,
            permissions: permissions
          };
        });
        var payload = {
          username: document.getElementById("portalUserUsername").value.trim(),
          name: document.getElementById("portalUserName").value.trim(),
          email: document.getElementById("portalUserEmail").value.trim(),
          role: document.getElementById("portalUserRole").value,
          is_active: document.getElementById("portalUserActive").value === "1",
          department: document.getElementById("portalUserDepartment").value.trim() || null,
          job_title: document.getElementById("portalUserJobTitle").value.trim() || null,
          application_accesses: applicationAccesses
        };
        if (password) payload.password = password;
        var status = document.getElementById("portalUserFormStatus");
        if (status) status.textContent = "Guardando…";
        portalJsonFetch("/api/portal-admin/users" + (id ? "/" + encodeURIComponent(id) : ""), {
          method: id ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        })
          .then(function (data) {
            var errors = Object.values(data.provisioning_errors || {});
            loadPortalAdminUsers();
            if (errors.length) {
              if (status) {
                status.textContent = "Usuario guardado, pero faltó vincular: " + errors.join(" ");
              }
              return;
            }
            closePortalUserDialog();
          })
          .catch(function (error) {
            if (status) status.textContent = error.message;
          });
      });
    }

    if (applicationForm) {
      applicationForm.addEventListener("submit", function (event) {
        event.preventDefault();
        var id = document.getElementById("portalApplicationId").value;
        var payload = {
          slug: document.getElementById("portalApplicationSlug").value.trim(),
          name: document.getElementById("portalApplicationName").value.trim(),
          module_slug: document.getElementById("portalApplicationModuleSlug").value.trim(),
          module_name: document.getElementById("portalApplicationModuleName").value.trim(),
          base_url: document.getElementById("portalApplicationUrl").value.trim(),
          sso_type: document.getElementById("portalApplicationSsoType").value,
          sso_audience: document.getElementById("portalApplicationAudience").value.trim() || null,
          sort_order: Number(document.getElementById("portalApplicationOrder").value),
          is_active: document.getElementById("portalApplicationActive").value === "1"
        };
        var status = document.getElementById("portalApplicationFormStatus");
        if (status) status.textContent = "Guardando…";
        portalJsonFetch("/api/portal-admin/applications" + (id ? "/" + encodeURIComponent(id) : ""), {
          method: id ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        })
          .then(function () {
            resetPortalApplicationForm();
            loadPortalAdminApplications();
            if (status) status.textContent = "Aplicación guardada.";
          })
          .catch(function (error) {
            if (status) status.textContent = error.message;
          });
      });
    }
  }

  function initSettingsTabs() {
    var tabs = Array.prototype.slice.call(document.querySelectorAll(".settingsTab"));
    tabs.forEach(function (btn) {
      btn.addEventListener("click", function () {
        var id = btn.getAttribute("data-tab");
        if (id) activateSettingsTab(id);
      });
    });
  }

  function initToggleAria() {
    var ids = ["notifInventario", "notifLogistica", "notifSistema"];
    ids.forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      el.addEventListener("change", function () {
        el.setAttribute("aria-checked", el.checked ? "true" : "false");
      });
    });
  }

  function initSettingsOpen() {
    var btn = document.getElementById("settingsOpenBtn");
    if (!btn) return;
    btn.addEventListener("click", function (e) {
      e.preventDefault();
      requestAdminAccess().then(function (ok) {
        if (ok) openSettingsView();
      });
    });
  }

  function initAdminAccessModal() {
    var modal = document.getElementById("adminAccessModal");
    var form = document.getElementById("adminAccessForm");
    var backdrop = document.getElementById("adminAccessBackdrop");
    var closeBtn = document.getElementById("adminAccessClose");
    var cancelBtn = document.getElementById("adminAccessCancel");
    var submitBtn = document.getElementById("adminAccessSubmit");
    var pwd = document.getElementById("adminAccessPassword");
    var passwordToggle = document.getElementById("adminAccessPasswordToggle");
    if (!modal || !form) return;

    function cancelFlow() {
      closeAdminAccessModal();
      resolvePendingAdminAccess(false);
    }

    if (backdrop) backdrop.addEventListener("click", cancelFlow);
    if (closeBtn) closeBtn.addEventListener("click", cancelFlow);
    if (cancelBtn) cancelBtn.addEventListener("click", cancelFlow);
    if (passwordToggle) {
      passwordToggle.addEventListener("click", function () {
        setAdminPasswordVisibility(!pwd || pwd.type === "password");
        if (pwd) pwd.focus();
      });
    }

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var password = ((pwd && pwd.value) || "").trim();
      if (!password) {
        setAdminAccessError("Ingresa la contraseña maestra.");
        return;
      }
      setAdminAccessError("");
      if (submitBtn) submitBtn.disabled = true;
      if (pwd) pwd.disabled = true;

      fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ password: password })
      })
        .then(function (res) {
          return res.json().then(function (data) {
            return { res: res, data: data };
          });
        })
        .then(function (out) {
          var res = out.res;
          var data = out.data;
          if (!res.ok) {
            setAdminAccessError((data && data.error) || "No se pudo validar el acceso.");
            return;
          }
          hasAdminSession = true;
          try { sessionStorage.setItem(ADMIN_UNLOCKED_KEY, "1"); } catch (e) {}
          closeAdminAccessModal();
          resolvePendingAdminAccess(true);
        })
        .catch(function () {
          setAdminAccessError("Error de conexión con el servidor.");
        })
        .finally(function () {
          if (submitBtn) submitBtn.disabled = false;
          if (pwd) {
            pwd.disabled = false;
            pwd.focus();
          }
        });
    });
  }

  function initBackFromSettings() {
    var b = document.getElementById("backFromSettingsBtn");
    if (!b) return;
    b.addEventListener("click", function () {
      closeSettingsView();
    });
  }

  function persistSettingsFromUI() {
    var model = collectSettingsFromUI();
    saveSettingsModel(model);
    applyTheme(model.preferencias && model.preferencias.tema);
    renderRecentAccess();
  }

  /** Sin botón Guardar: preferencias, notificaciones y privacidad se guardan al cambiar. */
  function initSettingsAutoSave() {
    var selects = ["prefPaginaInicio", "prefTema", "prefIdioma", "prefZona", "privHistorial"];
    selects.forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      el.addEventListener("change", function () {
        persistSettingsFromUI();
      });
    });
    ["notifInventario", "notifLogistica", "notifSistema", "canalEmail", "canalApp"].forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      el.addEventListener("change", function () {
        persistSettingsFromUI();
      });
    });
  }

  /**
   * Convierte una URL en un identificador de programa estable y seguro para
   * usar como clave de métricas (slug). Ej: "http://192.168.20.205:8004/login"
   * → "192-168-20-205-8004-login". Recorta a 160 chars (límite de la columna).
   *
   * @param {string} href
   * @returns {string} Slug del programa.
   */
  function programIdFromHref(href) {
    return String(href || "")
      .toLowerCase()
      .replace(/^https?:\/\//, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 160);
  }

  /**
   * Envía un evento de telemetría a /api/stats/event (fire-and-forget).
   *
   * Es intencionalmente no bloqueante: cualquier error de red se ignora para
   * que la recolección de métricas jamás afecte la navegación del usuario.
   * program_id/program_label solo los persiste el backend Laravel.
   *
   * @param {"page_view"|"module_click"|"search_open"|"chat_open"|"chat_message"} event
   * @param {string} [appId] Id del módulo.
   * @param {{programId?:string,programLabel?:string}} [meta]
   */
  function sendUsageEvent(event, appId, meta) {
    var payload = { event: event };
    if (appId) {
      payload.app_id = String(appId);
    }
    meta = meta || {};
    if (meta.programId) {
      payload.program_id = String(meta.programId);
    }
    if (meta.programLabel) {
      payload.program_label = String(meta.programLabel);
    }
    fetch("/api/stats/event", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    }).catch(function () {});
  }

  function recordPageViewOnce() {
    try {
      if (sessionStorage.getItem("WorkColbeef_usage_pv") === "1") {
        return;
      }
      sessionStorage.setItem("WorkColbeef_usage_pv", "1");
    } catch (e) {
      return;
    }
    sendUsageEvent("page_view");
  }

  function escapeForUsageHtml(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function loadUsageStats() {
    var root = document.getElementById("usageStatsRoot");
    var daysEl = document.getElementById("usageStatsDays");
    if (!root) {
      return;
    }
    var days = daysEl ? parseInt(daysEl.value, 10) || 30 : 30;
    root.innerHTML = '<p class="usageStatsPlaceholder">Cargando…</p>';

    fetch("/api/admin/stats?days=" + encodeURIComponent(String(days)), {
      credentials: "include"
    })
      .then(function (res) {
        return res.json().then(function (data) {
          return { res: res, data: data };
        });
      })
      .then(function (out) {
        var res = out.res;
        var data = out.data;
        if (!res.ok || !data || data.ok === false) {
          var msg =
            (data && data.error) ||
            (res.status === 401 ? "Inicia con la contraseña maestra en Ajustes." : "No se pudieron cargar las estadísticas.");
          root.innerHTML = '<p class="usageStatsErr">' + escapeForUsageHtml(msg) + "</p>";
          return;
        }
        renderUsageStats(data);
      })
      .catch(function () {
        root.innerHTML =
          '<p class="usageStatsErr">Sin conexión al servidor o falta migrar la base en Laravel (<code>php artisan migrate</code>).</p>';
      });
  }

  function renderUsageStats(data) {
    var root = document.getElementById("usageStatsRoot");
    if (!root) {
      return;
    }
    root.textContent = "";

    var SVGNS = "http://www.w3.org/2000/svg";
    function svg(tag, attrs) {
      var node = document.createElementNS(SVGNS, tag);
      if (attrs) {
        Object.keys(attrs).forEach(function (k) {
          node.setAttribute(k, attrs[k]);
        });
      }
      return node;
    }
    function el(tag, cls, text) {
      var node = document.createElement(tag);
      if (cls) node.className = cls;
      if (text != null) node.textContent = text;
      return node;
    }
    function truncate(str, max) {
      str = String(str || "");
      return str.length > max ? str.slice(0, max - 1) + "…" : str;
    }
    function shortDate(d) {
      var parts = String(d || "").split("-");
      return parts.length === 3 ? parts[2] + "/" + parts[1] : String(d || "");
    }
    function makeCard(title, hint, extraCls) {
      var card = el("article", "statsCard" + (extraCls ? " " + extraCls : ""));
      card.appendChild(el("h4", "statsCard-title", title));
      if (hint) card.appendChild(el("p", "statsCard-hint", hint));
      var body = el("div", "statsCard-body");
      card.appendChild(body);
      grid.appendChild(card);
      return body;
    }
    function buildHBars(items) {
      var max = 1;
      items.forEach(function (it) { if (it.value > max) max = it.value; });
      var list = el("div", "statsHbars");
      items.forEach(function (it, i) {
        var row = el("div", "statsHbar" + (i === 0 ? " is-top" : ""));
        row.appendChild(el("span", "statsHbar-rank", String(i + 1)));
        var main = el("div", "statsHbar-main");
        var head = el("div", "statsHbar-head");
        var nm = el("span", "statsHbar-label");
        if (it.avatar) {
          nm.appendChild(el("span", "statsHbar-avatar", (it.label || "?").charAt(0).toUpperCase()));
          nm.appendChild(document.createTextNode(it.label || "—"));
        } else {
          nm.textContent = it.label || "—";
        }
        head.appendChild(nm);
        head.appendChild(el("span", "statsHbar-val", String(it.value)));
        main.appendChild(head);
        var track = el("div", "statsHbar-track");
        var fill = el("div", "statsHbar-fill");
        fill.style.width = ((it.value / max) * 100) + "%";
        track.appendChild(fill);
        main.appendChild(track);
        row.appendChild(main);
        list.appendChild(row);
      });
      return list;
    }
    function buildBarChart(items) {
      var W = 600, H = 260, padB = 46, padT = 26, padX = 10;
      var max = 1;
      items.forEach(function (it) { if (it.clicks > max) max = it.clicks; });
      var innerH = H - padB - padT;
      var baseY = padT + innerH;
      var slot = (W - padX * 2) / items.length;
      var bw = Math.min(56, slot * 0.6);
      var s = svg("svg", { viewBox: "0 0 " + W + " " + H, class: "statsSvg", preserveAspectRatio: "xMidYMid meet" });
      for (var g = 1; g <= 3; g++) {
        var gy = padT + (innerH * g) / 4;
        s.appendChild(svg("line", { x1: padX, y1: gy, x2: W - padX, y2: gy, class: "statsGridline" }));
      }
      s.appendChild(svg("line", { x1: padX, y1: baseY, x2: W - padX, y2: baseY, class: "statsAxis" }));
      items.forEach(function (it, i) {
        var val = it.clicks || 0;
        var h = (val / max) * innerH;
        var x = padX + slot * i + (slot - bw) / 2;
        var y = baseY - h;
        s.appendChild(svg("rect", {
          x: x.toFixed(1), y: y.toFixed(1), width: bw.toFixed(1),
          height: Math.max(2, h).toFixed(1), rx: 6,
          class: "statsBar" + (i === 0 ? " is-top" : "")
        }));
        var vl = svg("text", { x: (x + bw / 2).toFixed(1), y: (y - 6).toFixed(1), class: "statsBar-value", "text-anchor": "middle" });
        vl.textContent = String(val);
        s.appendChild(vl);
        var xl = svg("text", { x: (x + bw / 2).toFixed(1), y: (baseY + 16).toFixed(1), class: "statsBar-label", "text-anchor": "middle" });
        xl.textContent = truncate(it.label || it.app_id || "", 12);
        s.appendChild(xl);
      });
      return s;
    }
    function buildLineChart(points) {
      var W = 600, H = 240, padL = 34, padR = 14, padB = 30, padT = 16;
      var pts = points.slice(-30);
      var max = 1;
      pts.forEach(function (p) { if (p.events > max) max = p.events; });
      var innerW = W - padL - padR;
      var innerH = H - padT - padB;
      var n = pts.length;
      function px(i) { return padL + (n <= 1 ? innerW / 2 : (innerW * i) / (n - 1)); }
      function py(v) { return padT + innerH - (v / max) * innerH; }
      var s = svg("svg", { viewBox: "0 0 " + W + " " + H, class: "statsSvg", preserveAspectRatio: "xMidYMid meet" });
      var defs = svg("defs", {});
      var grad = svg("linearGradient", { id: "statsAreaGrad", x1: "0", y1: "0", x2: "0", y2: "1" });
      grad.appendChild(svg("stop", { offset: "0%", "stop-color": "var(--green)", "stop-opacity": "0.33" }));
      grad.appendChild(svg("stop", { offset: "100%", "stop-color": "var(--green)", "stop-opacity": "0.02" }));
      defs.appendChild(grad);
      s.appendChild(defs);
      for (var g = 0; g <= 4; g++) {
        var gy = padT + (innerH * g) / 4;
        s.appendChild(svg("line", { x1: padL, y1: gy, x2: W - padR, y2: gy, class: "statsGridline" }));
        var yl = svg("text", { x: (padL - 6), y: (gy + 3), class: "statsAxis-label", "text-anchor": "end" });
        yl.textContent = String(Math.round(max - (max * g) / 4));
        s.appendChild(yl);
      }
      var line = "";
      pts.forEach(function (p, i) {
        line += (i === 0 ? "M" : "L") + px(i).toFixed(1) + "," + py(p.events || 0).toFixed(1) + " ";
      });
      var area = line + "L" + px(n - 1).toFixed(1) + "," + (padT + innerH) + " L" + px(0).toFixed(1) + "," + (padT + innerH) + " Z";
      s.appendChild(svg("path", { d: area, class: "statsArea", fill: "url(#statsAreaGrad)" }));
      s.appendChild(svg("path", { d: line.trim(), class: "statsLine" }));
      var step = Math.max(1, Math.ceil(n / 7));
      pts.forEach(function (p, i) {
        s.appendChild(svg("circle", { cx: px(i).toFixed(1), cy: py(p.events || 0).toFixed(1), r: 2.6, class: "statsDot" }));
        if (i % step === 0 || i === n - 1) {
          var xl = svg("text", { x: px(i).toFixed(1), y: (H - 8), class: "statsAxis-label", "text-anchor": "middle" });
          xl.textContent = shortDate(p.date);
          s.appendChild(xl);
        }
      });
      return s;
    }

    var dash = el("div", "statsDash");
    root.appendChild(dash);

    // KPIs
    var totals = data.totals || {};
    var u = data.unique_visitors_estimate;
    var kpis = [
      { label: "Visitantes únicos", value: (u != null ? u : 0), accent: true },
      { label: "Visitas al portal", value: totals.page_view || 0 },
      { label: "Aperturas de módulos", value: totals.module_click || 0 },
      { label: "Búsquedas", value: totals.search_open || 0 },
      { label: "Aperturas del chat", value: totals.chat_open || 0 },
      { label: "Mensajes al asistente", value: totals.chat_message || 0 }
    ];
    var kpiWrap = el("div", "statsKpis");
    kpis.forEach(function (k) {
      var card = el("div", "statsKpi" + (k.accent ? " is-accent" : ""));
      card.appendChild(el("span", "statsKpi-value", String(k.value)));
      card.appendChild(el("span", "statsKpi-label", k.label));
      kpiWrap.appendChild(card);
    });
    dash.appendChild(kpiWrap);
    dash.appendChild(el("p", "statsDash-period", "Período: últimos " + (data.days || "—") + " día(s)"));

    var grid = el("div", "statsGrid");
    dash.appendChild(grid);

    // Actividad por día (área + línea)
    var daily = Array.isArray(data.daily) ? data.daily : [];
    var dailyBody = makeCard("Actividad por día", null, "statsCard--wide");
    if (daily.length) {
      dailyBody.appendChild(buildLineChart(daily));
    } else {
      dailyBody.appendChild(el("p", "statsEmpty", "Sin datos en el período."));
    }

    // Uso por módulo principal (barras verticales)
    var byApp = Array.isArray(data.by_app) ? data.by_app : [];
    var appBody = makeCard("Uso por módulo principal", "Aperturas por módulo");
    if (byApp.length) {
      appBody.appendChild(buildBarChart(byApp.slice(0, 8)));
    } else {
      appBody.appendChild(el("p", "statsEmpty", "Sin aperturas registradas."));
    }

    // Uso por programa (barras horizontales con ranking)
    var byProgram = Array.isArray(data.by_program) ? data.by_program : [];
    var progBody = makeCard("Uso por programa / acceso", null);
    if (byProgram.length) {
      progBody.appendChild(buildHBars(byProgram.slice(0, 10).map(function (r) {
        return {
          label: (r.module_label ? r.module_label + " · " : "") + (r.label || r.program_id || ""),
          value: r.clicks || 0
        };
      })));
    } else {
      progBody.appendChild(el("p", "statsEmpty", "Sin datos."));
    }

    // Uso por usuario (barras horizontales con avatar)
    var byUser = Array.isArray(data.by_user) ? data.by_user : [];
    var userBody = makeCard("Uso por usuario", "Quién abre más módulos");
    if (byUser.length) {
      userBody.appendChild(buildHBars(byUser.slice(0, 10).map(function (r) {
        return { label: r.user || "—", value: r.clicks || 0, avatar: true };
      })));
    } else {
      userBody.appendChild(el("p", "statsEmpty", "Aún no hay eventos con sesión de usuario."));
    }
  }

  function initUsageStatsPeriod() {
    var sel = document.getElementById("usageStatsDays");
    if (!sel) {
      return;
    }
    sel.addEventListener("change", function () {
      loadUsageStats();
    });
  }

  function formatBugReportDateTime(iso) {
    try {
      var d = new Date(iso);
      if (isNaN(d.getTime())) {
        return String(iso || "—");
      }
      return d.toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" });
    } catch (e) {
      return "—";
    }
  }

  function loadBugAdminStats() {
    var root = document.getElementById("bugStatsRoot");
    var daysEl = document.getElementById("bugStatsDays");
    if (!root) {
      return;
    }
    var days = daysEl ? parseInt(daysEl.value, 10) || 30 : 30;
    root.innerHTML = '<p class="usageStatsPlaceholder">Cargando…</p>';

    fetch("/api/admin/bugs/summary?days=" + encodeURIComponent(String(days)), {
      credentials: "include"
    })
      .then(function (res) {
        return res.json().then(function (data) {
          return { res: res, data: data };
        });
      })
      .then(function (out) {
        var res = out.res;
        var data = out.data;
        if (!res.ok || !data || data.ok === false) {
          var msg =
            (data && data.error) ||
            (res.status === 401 ? "Inicia con la contraseña maestra en Ajustes." : "No se pudieron cargar los bugs.");
          root.innerHTML = '<p class="usageStatsErr">' + escapeForUsageHtml(msg) + "</p>";
          return;
        }
        renderBugAdminStats(data);
      })
      .catch(function () {
        root.innerHTML =
          '<p class="usageStatsErr">Sin conexión o falta migrar la base (<code>php artisan migrate</code>).</p>';
      });
  }

  function renderBugAdminStats(data) {
    var root = document.getElementById("bugStatsRoot");
    if (!root) {
      return;
    }
    root.textContent = "";

    var totals = data.totals || {};
    var intro = document.createElement("p");
    intro.className = "usageStatsPlaceholder";
    intro.textContent =
      "Período: " +
      (data.days || "—") +
      " día(s). Reportados en período: " +
      (totals.reported_in_period != null ? totals.reported_in_period : "—") +
      " | Abiertos ahora (todos): " +
      (totals.open_global != null ? totals.open_global : "—") +
      " | Resueltos en período: " +
      (totals.resolved_in_period != null ? totals.resolved_in_period : "—") +
      " | Tiempo medio hasta resolver: " +
      (data.avg_resolution_hours != null ? data.avg_resolution_hours + " h" : "— (sin resueltos en el período)");
    root.appendChild(intro);

    var bySoft = Array.isArray(data.by_software) ? data.by_software : [];
    var sub = document.createElement("h4");
    sub.className = "usageStatsSubTitle";
    sub.textContent = "Casos por software (creados en el período)";
    root.appendChild(sub);
    var grid = document.createElement("div");
    grid.className = "usageStatsSummary";
    bySoft.forEach(function (row) {
      if (!row.total) {
        return;
      }
      var pill = document.createElement("div");
      pill.className = "usageStatPill";
      var strong = document.createElement("strong");
      strong.textContent = String(row.total);
      var span = document.createElement("span");
      span.textContent = row.label || row.software;
      pill.appendChild(strong);
      pill.appendChild(span);
      grid.appendChild(pill);
    });
    if (grid.childNodes.length) {
      root.appendChild(grid);
    }

    var recent = Array.isArray(data.recent) ? data.recent : [];
    var h4 = document.createElement("h4");
    h4.className = "usageStatsSubTitle";
    h4.textContent = "Casos recientes";
    root.appendChild(h4);
    if (!recent.length) {
      var p = document.createElement("p");
      p.className = "usageStatsPlaceholder";
      p.textContent = "No hay casos en este período.";
      root.appendChild(p);
      return;
    }
    var wrap = document.createElement("div");
    wrap.className = "bugStatsTableWrap";
    var table = document.createElement("table");
    table.className = "bugStatsTable";
    var thead = document.createElement("thead");
    thead.innerHTML =
      "<tr><th>ID</th><th>Software</th><th>Solicitante</th><th>Tema</th><th>Descripción</th><th>Fecha petición</th><th>Estado</th><th>Resuelto / acción</th></tr>";
    table.appendChild(thead);
    var tbody = document.createElement("tbody");
    recent.forEach(function (r) {
      var tr = document.createElement("tr");
      var tdId = document.createElement("td");
      var code = document.createElement("code");
      code.textContent = r.ticket_code || "";
      tdId.appendChild(code);
      tr.appendChild(tdId);
      var tdSoft = document.createElement("td");
      tdSoft.textContent = r.software_label || r.software || "";
      tr.appendChild(tdSoft);
      var tdRequester = document.createElement("td");
      var requesterName = document.createElement("strong");
      requesterName.textContent = r.requester_name || "Sin nombre";
      tdRequester.appendChild(requesterName);
      if (r.requester_email) {
        var requesterEmail = document.createElement("a");
        requesterEmail.href = "mailto:" + String(r.requester_email);
        requesterEmail.textContent = String(r.requester_email);
        requesterEmail.className = "bugRequesterEmail";
        tdRequester.appendChild(document.createElement("br"));
        tdRequester.appendChild(requesterEmail);
      }
      tr.appendChild(tdRequester);
      var tdTema = document.createElement("td");
      tdTema.textContent = (r.tema || "") + (r.detalle ? " — " + r.detalle : "");
      tr.appendChild(tdTema);
      var tdMessage = document.createElement("td");
      var messagePreview = r.mensaje || "";
      tdMessage.textContent = messagePreview.length > 140 ? messagePreview.slice(0, 137) + "…" : messagePreview;
      tdMessage.className = "bugMessageCell";
      tr.appendChild(tdMessage);
      var tdWhen = document.createElement("td");
      tdWhen.textContent = formatBugReportDateTime(r.created_at);
      tr.appendChild(tdWhen);
      var tdSt = document.createElement("td");
      tdSt.textContent = r.status === "resolved" ? "Resuelto" : "Abierto";
      tr.appendChild(tdSt);
      var tdAct = document.createElement("td");
      tdAct.className = "bugActionCell";
      var detailBtn = document.createElement("button");
      detailBtn.type = "button";
      detailBtn.className = "bugResolveBtn";
      detailBtn.textContent = "Ver detalle";
      detailBtn.setAttribute("data-bug-detail-target", "bug-detail-" + String(r.id));
      detailBtn.setAttribute("aria-expanded", "false");
      tdAct.appendChild(detailBtn);
      if (r.status !== "resolved") {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "bugResolveBtn";
        btn.textContent = "Marcar resuelto";
        btn.setAttribute("data-bug-resolve-id", String(r.id));
        tdAct.appendChild(btn);
      } else {
        var resolvedWhen = document.createElement("span");
        resolvedWhen.className = "bugResolvedWhen";
        resolvedWhen.textContent = formatBugReportDateTime(r.resolved_at);
        tdAct.appendChild(resolvedWhen);
      }
      tr.appendChild(tdAct);
      tbody.appendChild(tr);

      var detailTr = document.createElement("tr");
      detailTr.id = "bug-detail-" + String(r.id);
      detailTr.className = "bugDetailRow";
      detailTr.hidden = true;
      var detailTd = document.createElement("td");
      detailTd.colSpan = 8;
      var detailPanel = document.createElement("div");
      detailPanel.className = "bugDetailPanel";
      var detailText = document.createElement("div");
      detailText.className = "bugDetailText";
      var detailTitle = document.createElement("strong");
      detailTitle.textContent = "Información completa del caso";
      var detailMeta = document.createElement("p");
      detailMeta.textContent =
        (r.requester_name || "Sin nombre") +
        " · " +
        (r.requester_email || "Sin correo") +
        " · " +
        (r.software_label || r.software || "Sin módulo");
      var detailTopic = document.createElement("p");
      detailTopic.textContent = (r.tema || "Sin tema") + (r.detalle ? " — " + r.detalle : "");
      var detailMessage = document.createElement("p");
      detailMessage.className = "bugDetailMessage";
      detailMessage.textContent = r.mensaje || "Sin descripción";
      detailText.appendChild(detailTitle);
      detailText.appendChild(detailMeta);
      detailText.appendChild(detailTopic);
      detailText.appendChild(detailMessage);
      detailPanel.appendChild(detailText);
      if (r.has_attachment && r.attachment_url) {
        var attachmentLink = document.createElement("a");
        attachmentLink.className = "bugAttachmentLink";
        attachmentLink.href = r.attachment_url;
        attachmentLink.target = "_blank";
        attachmentLink.rel = "noopener";
        attachmentLink.title = "Abrir captura en tamaño completo";
        var attachmentImage = document.createElement("img");
        attachmentImage.className = "bugAttachmentPreview";
        attachmentImage.src = r.attachment_url;
        attachmentImage.alt = "Captura adjunta al caso " + (r.ticket_code || "");
        attachmentImage.loading = "lazy";
        attachmentLink.appendChild(attachmentImage);
        detailPanel.appendChild(attachmentLink);
      }
      detailTd.appendChild(detailPanel);
      detailTr.appendChild(detailTd);
      tbody.appendChild(detailTr);
    });
    table.appendChild(tbody);
    wrap.appendChild(table);
    root.appendChild(wrap);
  }

  function initBugStatsPeriod() {
    var sel = document.getElementById("bugStatsDays");
    if (!sel) {
      return;
    }
    sel.addEventListener("change", function () {
      loadBugAdminStats();
    });
  }

  function initBugStatsResolveDelegation() {
    var root = document.getElementById("bugStatsRoot");
    if (!root || root.getAttribute("data-bug-delegation") === "1") {
      return;
    }
    root.setAttribute("data-bug-delegation", "1");
    root.addEventListener("click", function (e) {
      var t = e.target;
      if (!t || !t.getAttribute) {
        return;
      }
      var detailTarget = t.getAttribute("data-bug-detail-target");
      if (detailTarget) {
        var detailRow = document.getElementById(detailTarget);
        if (detailRow) {
          detailRow.hidden = !detailRow.hidden;
          t.setAttribute("aria-expanded", detailRow.hidden ? "false" : "true");
          t.textContent = detailRow.hidden ? "Ver detalle" : "Ocultar detalle";
        }
        return;
      }
      var id = t.getAttribute("data-bug-resolve-id");
      if (!id) {
        return;
      }
      t.disabled = true;
      fetch("/api/admin/bugs/" + encodeURIComponent(id) + "/resolve", {
        method: "PATCH",
        credentials: "include",
        headers: { Accept: "application/json" }
      })
        .then(function (res) {
          return res.json().then(function (data) {
            return { res: res, data: data };
          });
        })
        .then(function (out) {
          if (!out.res.ok || !out.data || out.data.ok === false) {
            window.alert((out.data && out.data.error) || "No se pudo actualizar.");
            t.disabled = false;
            return;
          }
          if (out.data.already_resolved) {
            window.alert("El caso ya estaba marcado como resuelto.");
          } else if (out.data.notification_sent === true) {
            window.alert("Caso resuelto y correo enviado al solicitante.");
          } else {
            window.alert(out.data.notification_warning || "Caso resuelto; no fue posible enviar el correo al solicitante.");
          }
          loadBugAdminStats();
        })
        .catch(function () {
          window.alert("Error de red.");
          t.disabled = false;
        });
    });
  }

  var DETALLES_POR_TEMA = {
    "Error o fallo": ["Pantalla en blanco", "Mensaje de error visible", "No carga un módulo", "Botón o acción no funciona", "Comportamiento inesperado", "Otro"],
    "Rendimiento o lentitud": ["Carga lenta en general", "Solo un módulo lento", "Proceso bloqueado", "Timeout o cierre de sesión", "Otro"],
    "Acceso o sesión": ["No puedo iniciar sesión", "Sesión se cierra sola", "Usuario bloqueado", "Contraseña", "Otro"],
    "Datos o información incorrecta": ["Dato desactualizado", "Dato faltante", "Cálculo incorrecto", "Registro duplicado", "Otro"],
    "Reportes y exportaciones": ["No genera el reporte", "Exportación incompleta", "Formato incorrecto", "Filtros no aplican", "Otro"],
    "Notificaciones o correo": ["Correo no llega", "Notificación duplicada", "Destinatario incorrecto", "Contenido incorrecto", "Otro"],
    "Integración entre sistemas": ["Datos no sincronizan", "Servicio externo no responde", "Información diferente entre sistemas", "Otro"],
    "Seguridad o permisos": ["Falta de permisos", "Rol incorrecto", "Acceso no autorizado", "Actividad sospechosa", "Otro"],
    "Sugerencia de mejora": ["Interfaz y usabilidad", "Nuevo reporte o dato", "Flujo de trabajo", "Automatización", "Otro"],
    "Solicitud de nueva funcionalidad": ["Nuevo módulo", "Nuevo campo", "Nueva consulta o reporte", "Nueva integración", "Otro"],
    "Otro": ["Describir en el cuadro de abajo"]
  };

  function fillFeedbackDetalleOptions(tema) {
    var sel = document.getElementById("feedbackDetalle");
    if (!sel) return;
    sel.innerHTML = '<option value="">Seleccionar detalles del tema</option>';
    var arr = DETALLES_POR_TEMA[tema];
    if (!arr || !tema) {
      sel.disabled = true;
      return;
    }
    arr.forEach(function (opt) {
      var o = document.createElement("option");
      o.value = opt;
      o.textContent = opt;
      sel.appendChild(o);
    });
    sel.disabled = false;
  }

  function openSearchModal() {
    sendUsageEvent("search_open");
    closeFeedbackModal();
    var modal = document.getElementById("searchModal");
    if (!modal) return;
    modal.hidden = false;
    modal.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
    var inp = document.getElementById("searchModalInput");
    if (inp) {
      inp.value = "";
      inp.focus();
    }
    filterSearchResults();
  }

  function normalizeSearchText(s) {
    return String(s || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
  }

  function filterSearchResults() {
    var list = document.getElementById("searchModalRecentList");
    var input = document.getElementById("searchModalInput");
    var live = document.getElementById("searchModalLive");
    var emptyEl = document.getElementById("searchModalEmpty");
    if (!list || !input) return;
    var q = normalizeSearchText(input.value.trim());
    var items = list.querySelectorAll(".searchModal-item");
    var visible = 0;
    items.forEach(function (li) {
      var anchors = li.querySelectorAll("a.searchModal-link:not([hidden])");
      var heading = li.querySelector(".searchModal-powerBiHeading, .searchModal-logisticaHeading, .searchModal-gestionHumanaHeading");
      var headingText = heading ? normalizeSearchText(heading.textContent) : "";
      if (!anchors.length) return;
      var match = !q;
      if (q) {
        match = false;
        if (headingText && headingText.indexOf(q) !== -1) match = true;
        anchors.forEach(function (a) {
          var label = normalizeSearchText(a.textContent);
          var extra = normalizeSearchText(a.getAttribute("data-search") || "");
          if (label.indexOf(q) !== -1 || extra.indexOf(q) !== -1) match = true;
        });
      }
      li.classList.toggle("is-search-hidden", !match);
      if (match) visible++;
    });
    if (emptyEl) {
      emptyEl.hidden = visible > 0 || !q;
    }
    if (live) {
      if (!q) {
        live.textContent = "";
      } else {
        live.textContent = visible === 1 ? "1 resultado" : visible + " resultados";
      }
    }
  }

  function getFirstVisibleSearchLink() {
    var list = document.getElementById("searchModalRecentList");
    if (!list) return null;
    var first = list.querySelector(".searchModal-item:not(.is-search-hidden) a.searchModal-link:not([hidden])");
    return first;
  }

  function closeSearchModal() {
    var modal = document.getElementById("searchModal");
    if (!modal) return;
    modal.hidden = true;
    modal.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
  }

  function openFeedbackModal() {
    closeSearchModal();
    var modal = document.getElementById("feedbackModal");
    if (!modal) return;
    modal.hidden = false;
    modal.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
    var form = document.getElementById("feedbackForm");
    if (form) {
      form.reset();
      form.hidden = false;
    }
    var status = document.getElementById("feedbackSubmissionStatus");
    if (status) {
      status.hidden = true;
      status.className = "feedbackSubmissionStatus is-loading";
    }
    var ticketBox = document.getElementById("feedbackTicketBox");
    if (ticketBox) ticketBox.hidden = true;
    var sw = document.getElementById("feedbackSoftware");
    if (sw) sw.value = "WorkColbeef-portal";
    fillFeedbackDetalleOptions("");
    var firstField = document.getElementById("feedbackTema");
    if (firstField) firstField.focus();
  }

  function showFeedbackSubmissionStatus(state, title, message, canRetry) {
    var form = document.getElementById("feedbackForm");
    var status = document.getElementById("feedbackSubmissionStatus");
    var titleEl = document.getElementById("feedbackStatusTitle");
    var messageEl = document.getElementById("feedbackStatusMessage");
    var retryBtn = document.getElementById("feedbackRetryBtn");
    var closeBtn = document.getElementById("feedbackStatusCloseBtn");
    if (form) form.hidden = true;
    if (!status) return;
    status.hidden = false;
    status.className = "feedbackSubmissionStatus is-" + state;
    if (titleEl) titleEl.textContent = title;
    if (messageEl) messageEl.textContent = message;
    if (retryBtn) retryBtn.hidden = !canRetry;
    if (closeBtn) closeBtn.hidden = state === "loading";
  }

  function restoreFeedbackForm() {
    var form = document.getElementById("feedbackForm");
    var status = document.getElementById("feedbackSubmissionStatus");
    var ticketBox = document.getElementById("feedbackTicketBox");
    if (form) form.hidden = false;
    if (status) status.hidden = true;
    if (ticketBox) ticketBox.hidden = true;
  }

  function closeFeedbackModal() {
    var modal = document.getElementById("feedbackModal");
    if (!modal) return;
    modal.hidden = true;
    modal.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
  }

  function initSearchModal() {
    var openBtn = document.getElementById("searchOpenBtn");
    var backdrop = document.getElementById("searchModalBackdrop");
    var closeBtn = document.getElementById("searchModalClose");

    if (openBtn) {
      openBtn.addEventListener("click", function (e) {
        e.preventDefault();
        openSearchModal();
      });
    }
    if (backdrop) backdrop.addEventListener("click", closeSearchModal);
    if (closeBtn) closeBtn.addEventListener("click", closeSearchModal);

    var searchInput = document.getElementById("searchModalInput");
    if (searchInput) {
      searchInput.addEventListener("input", filterSearchResults);
      searchInput.addEventListener("keydown", function (e) {
        if (e.key !== "Enter") return;
        var link = getFirstVisibleSearchLink();
        if (link) {
          e.preventDefault();
          link.click();
        }
      });
    }

    var links = Array.prototype.slice.call(document.querySelectorAll(".searchModal-link"));
    links.forEach(function (a) {
      a.addEventListener("click", function (e) {
        if (a.hidden) {
          e.preventDefault();
          return;
        }
        var href = a.getAttribute("href") || "";
        e.preventDefault();
        closeSearchModal();
        closeSettingsView();
        var li = a.closest(".searchModal-item");
        var appId = li && li.getAttribute("data-app");
        if (appId) {
          setActiveMenuByAppId(appId);
        }
        if (/^https?:\/\//i.test(href)) {
          var meta = moduleMetaFromLink(a, appId || "");
          navigateToModule(href, meta);
        } else if (href && href !== "#") {
          window.location.href = href;
        }
      });
    });
  }

  function openColbeefChatPanel() {
    sendUsageEvent("chat_open");
    var panel = document.getElementById("colbeefChatPanel");
    var fab = document.getElementById("colbeefChatToggle");
    if (!panel) return;
    panel.hidden = false;
    if (fab) fab.setAttribute("aria-expanded", "true");
    var wrap = document.getElementById("colbeefChatMessages");
    if (wrap && !wrap.dataset.welcomeShown) {
      appendColbeefChatMsg("bot", COLBEEF_CHAT_WELCOME);
      wrap.dataset.welcomeShown = "true";
    }
    var inp = document.getElementById("colbeefChatInput");
    if (inp) setTimeout(function () { inp.focus(); }, 0);
  }

  function closeColbeefChatPanel() {
    var panel = document.getElementById("colbeefChatPanel");
    var fab = document.getElementById("colbeefChatToggle");
    if (!panel) return;
    panel.hidden = true;
    if (fab) fab.setAttribute("aria-expanded", "false");
  }

  function colbeefChatScrollToBottom() {
    var el = document.getElementById("colbeefChatMessages");
    if (el) el.scrollTop = el.scrollHeight;
  }

  var COLBEEF_CHAT_BOT_AVATAR = "./img/site/Graident Ai Robot.png";
  var COLBEEF_CHAT_WELCOME = "Hola soy Beef tu asistente virtual en que te puedo ayudar?";

  function escapeColbeefChatHtml(text) {
    return String(text || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatColbeefChatAsteriskMarkdown(text) {
    // README-style: *texto* o **texto** -> subrayado
    var safe = escapeColbeefChatHtml(text);
    safe = safe.replace(/\*\*(.+?)\*\*/g, "<u>$1</u>");
    safe = safe.replace(/\*(.+?)\*/g, "<u>$1</u>");
    return safe.replace(/\n/g, "<br>");
  }

  function colbeefChatAppendBotAvatar(container) {
    var img = document.createElement("img");
    img.className = "colbeefChat-msgAvatar";
    img.src = COLBEEF_CHAT_BOT_AVATAR;
    img.alt = "";
    img.setAttribute("aria-hidden", "true");
    img.decoding = "async";
    container.appendChild(img);
  }

  function appendColbeefChatMsg(role, text) {
    var wrap = document.getElementById("colbeefChatMessages");
    if (!wrap) return;
    var div = document.createElement("div");
    div.className = "colbeefChat-msg colbeefChat-msg--" + (role === "user" ? "user" : "bot");
    if (role === "user") {
      div.textContent = text;
    } else {
      colbeefChatAppendBotAvatar(div);
      var body = document.createElement("div");
      body.className = "colbeefChat-msgBody";
      body.innerHTML = formatColbeefChatAsteriskMarkdown(text);
      div.appendChild(body);
    }
    wrap.appendChild(div);
    colbeefChatScrollToBottom();
  }

  function colbeefChatSetThinking(on) {
    var wrap = document.getElementById("colbeefChatMessages");
    if (!wrap) return;
    var old = document.getElementById("colbeefChatThinking");
    if (old) old.remove();
    if (!on) return;
    var div = document.createElement("div");
    div.id = "colbeefChatThinking";
    div.className = "colbeefChat-msg colbeefChat-msg--bot colbeefChat-msg--thinking";
    colbeefChatAppendBotAvatar(div);
    var body = document.createElement("div");
    body.className = "colbeefChat-msgBody";
    body.textContent = "Pensando...";
    div.appendChild(body);
    wrap.appendChild(div);
    colbeefChatScrollToBottom();
  }

  function sendColbeefChatMessage() {
    var inp = document.getElementById("colbeefChatInput");
    var sendBtn = document.getElementById("colbeefChatSend");
    if (!inp) return;
    var text = (inp.value || "").trim();
    if (!text) return;
    inp.value = "";
    appendColbeefChatMsg("user", text);
    geminiChatHistory.push({ role: "user", parts: [{ text: text }] });
    colbeefChatSetThinking(true);
    if (sendBtn) sendBtn.disabled = true;
    inp.disabled = true;

    fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contents: geminiChatHistory })
    })
      .then(function (res) {
        return res.json().then(function (data) {
          return { res: res, data: data };
        });
      })
      .then(function (out) {
        var res = out.res;
        var data = out.data;
        if (!res.ok) {
          var errMsg =
            (typeof (data && data.error) === "string" && data.error) ||
            (data && data.error && data.error.message) ||
            (res.status + " " + res.statusText);
          appendColbeefChatMsg("bot", "No pude obtener respuesta: " + errMsg);
          geminiChatHistory.pop();
          return;
        }
        var botText =
          (data.candidates &&
            data.candidates[0] &&
            data.candidates[0].content &&
            data.candidates[0].content.parts &&
            data.candidates[0].content.parts[0] &&
            data.candidates[0].content.parts[0].text) ||
          "";
        if (!botText) {
          appendColbeefChatMsg("bot", "Respuesta vacía (revisa bloqueos de seguridad o el modelo).");
          geminiChatHistory.pop();
          return;
        }
        geminiChatHistory.push({ role: "model", parts: [{ text: botText }] });
        colbeefChatSetThinking(false);
        appendColbeefChatMsg("bot", botText);
        sendUsageEvent("chat_message");
      })
      .catch(function (err) {
        geminiChatHistory.pop();
        colbeefChatSetThinking(false);
        appendColbeefChatMsg(
          "bot",
          "Error de conexión con el servidor. ¿Estás en http://localhost (npm start)? Detalle: " +
            (err && err.message ? err.message : String(err))
        );
      })
      .finally(function () {
        colbeefChatSetThinking(false);
        if (sendBtn) sendBtn.disabled = false;
        inp.disabled = false;
        inp.focus();
      });
  }

  function initColbeefChat() {
    var fab = document.getElementById("colbeefChatToggle");
    var panel = document.getElementById("colbeefChatPanel");
    var closeBtn = document.getElementById("colbeefChatClose");
    var sendBtn = document.getElementById("colbeefChatSend");
    var inp = document.getElementById("colbeefChatInput");
    if (!fab || !panel) return;

    fab.addEventListener("click", function (e) {
      e.preventDefault();
      if (panel.hidden) openColbeefChatPanel();
      else closeColbeefChatPanel();
    });
    if (closeBtn) closeBtn.addEventListener("click", closeColbeefChatPanel);
    if (sendBtn) {
      sendBtn.addEventListener("click", function (e) {
        e.preventDefault();
        sendColbeefChatMessage();
      });
    }
    if (inp) {
      inp.addEventListener("keydown", function (e) {
        if (e.key !== "Enter") return;
        e.preventDefault();
        sendColbeefChatMessage();
      });
    }
  }

  function initBugReportModal() {
    var openBtn = document.getElementById("bugReportOpenBtn");
    var backdrop = document.getElementById("feedbackModalBackdrop");
    var closeBtn = document.getElementById("feedbackModalClose");
    var cancelBtn = document.getElementById("feedbackCancelBtn");
    var form = document.getElementById("feedbackForm");
    var temaEl = document.getElementById("feedbackTema");
    var copyBtn = document.getElementById("feedbackCopyIdBtn");
    var submitBtn = document.getElementById("feedbackSubmitBtn");
    var retryBtn = document.getElementById("feedbackRetryBtn");
    var statusCloseBtn = document.getElementById("feedbackStatusCloseBtn");

    if (openBtn) {
      openBtn.addEventListener("click", function (e) {
        e.preventDefault();
        openFeedbackModal();
      });
    }

    if (temaEl) {
      temaEl.addEventListener("change", function () {
        fillFeedbackDetalleOptions(temaEl.value);
      });
    }

    if (backdrop) backdrop.addEventListener("click", closeFeedbackModal);
    if (closeBtn) closeBtn.addEventListener("click", closeFeedbackModal);
    if (cancelBtn) cancelBtn.addEventListener("click", closeFeedbackModal);
    if (statusCloseBtn) statusCloseBtn.addEventListener("click", closeFeedbackModal);
    if (retryBtn) {
      retryBtn.addEventListener("click", function () {
        if (submitBtn) submitBtn.disabled = false;
        restoreFeedbackForm();
      });
    }

    if (copyBtn) {
      copyBtn.addEventListener("click", function () {
        var codeEl = document.getElementById("feedbackTicketCode");
        var code = codeEl ? codeEl.textContent : "";
        if (!code) return;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(code).then(
            function () {
              window.alert("ID copiado al portapapeles.");
            },
            function () {
              window.alert(code);
            }
          );
        } else {
          window.prompt("Copia el ID:", code);
        }
      });
    }

    if (form) {
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        var requesterName = ((document.getElementById("feedbackRequesterName") || {}).value || "").trim();
        var requesterEmailEl = document.getElementById("feedbackRequesterEmail");
        var requesterEmail = ((requesterEmailEl || {}).value || "").trim();
        var software = ((document.getElementById("feedbackSoftware") || {}).value || "").trim();
        var tema = (document.getElementById("feedbackTema") || {}).value || "";
        var detalle = (document.getElementById("feedbackDetalle") || {}).value || "";
        var mensaje = ((document.getElementById("feedbackMensaje") || {}).value || "").trim();
        var attachmentEl = document.getElementById("feedbackAttachment");
        var attachment = attachmentEl && attachmentEl.files ? attachmentEl.files[0] : null;

        if (requesterName.length < 2) {
          window.alert("Ingresa el nombre completo de quien solicita.");
          return;
        }
        if (!requesterEmailEl || !requesterEmail || !requesterEmailEl.checkValidity()) {
          window.alert("Ingresa un correo válido para poder responder la solicitud.");
          return;
        }
        if (!software) {
          window.alert("Selecciona el software o módulo.");
          return;
        }
        if (!tema) {
          window.alert("Selecciona un tema.");
          return;
        }
        if (!detalle) {
          window.alert("Selecciona el detalle del tema.");
          return;
        }
        if (mensaje.length < 10) {
          window.alert("Describe el problema con al menos unas pocas líneas (mínimo 10 caracteres).");
          return;
        }
        if (attachment) {
          var allowedTypes = ["image/png", "image/jpeg", "image/webp"];
          if (allowedTypes.indexOf(attachment.type) === -1) {
            window.alert("La captura debe ser una imagen PNG, JPG o WEBP.");
            return;
          }
          if (attachment.size > 5 * 1024 * 1024) {
            window.alert("La captura no puede superar los 5 MB.");
            return;
          }
        }

        if (submitBtn) submitBtn.disabled = true;
        showFeedbackSubmissionStatus(
          "loading",
          "Enviando reporte…",
          "Estamos registrando el caso y enviando el correo. No cierres esta ventana.",
          false
        );

        var reportBody = new FormData();
        reportBody.append("requester_name", requesterName);
        reportBody.append("requester_email", requesterEmail);
        reportBody.append("software", software);
        reportBody.append("tema", tema);
        reportBody.append("detalle", detalle);
        reportBody.append("mensaje", mensaje);
        if (attachment) {
          reportBody.append("attachment", attachment);
        }

        fetch("/api/bugs/report", {
          method: "POST",
          headers: { Accept: "application/json" },
          body: reportBody
        })
          .then(function (res) {
            return res.json().then(function (data) {
              return { res: res, data: data };
            });
          })
          .then(function (out) {
            if (submitBtn) submitBtn.disabled = false;
            var data = out.data;
            if (!out.res.ok || !data || data.ok === false) {
              var err =
                (data && (data.error || data.message)) || "No se pudo registrar el caso.";
              if (data && data.errors) {
                err = err + " " + JSON.stringify(data.errors);
              }
              showFeedbackSubmissionStatus("error", "No se pudo enviar", err, true);
              return;
            }
            var ticket = data.ticket_code || "—";
            var whenIso = data.reported_at || "";
            var whenLabel = formatBugReportDateTime(whenIso);
            var codeEl = document.getElementById("feedbackTicketCode");
            var whenEl = document.getElementById("feedbackTicketWhen");
            var box = document.getElementById("feedbackTicketBox");
            if (codeEl) codeEl.textContent = ticket;
            if (whenEl) whenEl.textContent = whenLabel;
            if (box) box.hidden = false;
            if (data.email_sent === true) {
              showFeedbackSubmissionStatus(
                "success",
                "¡Reporte enviado!",
                "El caso fue registrado y el correo llegó al sistema de Desarrollo y Tecnología.",
                false
              );
            } else {
              showFeedbackSubmissionStatus(
                "error",
                "Caso registrado, correo no enviado",
                data.email_warning || "Conservamos el ID del caso, pero el correo automático no pudo enviarse.",
                false
              );
            }
          })
          .catch(function () {
            if (submitBtn) submitBtn.disabled = false;
            showFeedbackSubmissionStatus(
              "error",
              "Error de conexión",
              "No se pudo contactar al servidor. Verifica la conexión e intenta de nuevo.",
              true
            );
          });
      });
    }
  }

  function initPowerBiNav() {
    var els = document.querySelectorAll(".moduleTile--powerBi .moduleTileBtn");
    els.forEach(function (el) {
      el.addEventListener("click", function (e) {
        if (e && e.preventDefault) e.preventDefault();
        var href = el.getAttribute("href");
        if (!href) return;
        closeSettingsView();
        setActiveMenuByAppId("power-bi");
        var meta = moduleMetaFromLink(el, "power-bi");
        navigateToModule(href, meta);
      });
    });
  }

  function initControlOperativoNav() {
    var els = document.querySelectorAll(".moduleTile--control-operativo .moduleTileBtn");
    els.forEach(function (el) {
      el.addEventListener("click", function (e) {
        var href = el.getAttribute("href");
        if (!href) return;
        closeSettingsView();
        setActiveMenuByAppId("control-operativo");
        if (e && e.preventDefault) e.preventDefault();
        navigateToModule(href, moduleMetaFromLink(el, "control-operativo"));
      });
    });
  }

  function initLogisticaNav() {
    var els = document.querySelectorAll(".moduleTile--logistica .moduleTileBtn");
    els.forEach(function (el) {
      el.addEventListener("click", function (e) {
        var href = el.getAttribute("href");
        if (!href) return;
        closeSettingsView();
        setActiveMenuByAppId("logistica");
        var meta = moduleMetaFromLink(el, "logistica");
        if (e && e.preventDefault) e.preventDefault();
        navigateToModule(href, meta);
      });
    });
  }

  function initGestionHumanaNav() {
    var els = document.querySelectorAll(".moduleTile--gestion-humana .moduleTileBtn");
    els.forEach(function (el) {
      el.addEventListener("click", function (e) {
        var href = el.getAttribute("href");
        if (!href) return;
        closeSettingsView();
        setActiveMenuByAppId("gestion-humana");
        if (e && e.preventDefault) e.preventDefault();
        navigateToModule(href, moduleMetaFromLink(el, "gestion-humana"));
      });
    });
  }

  function initCalidadNav() {
    var els = document.querySelectorAll(".moduleTile--calidad .moduleTileBtn");
    els.forEach(function (el) {
      el.addEventListener("click", function (e) {
        var href = el.getAttribute("href");
        if (!href) return;
        closeSettingsView();
        setActiveMenuByAppId("calidad");
        if (e && e.preventDefault) e.preventDefault();
        navigateToModule(href, moduleMetaFromLink(el, "calidad"));
      });
    });
  }

  function initTesoreriaNav() {
    var els = document.querySelectorAll(".moduleTile--tesoreria .moduleTileBtn");
    els.forEach(function (el) {
      el.addEventListener("click", function (e) {
        var href = el.getAttribute("href");
        if (!href) return;
        closeSettingsView();
        setActiveMenuByAppId("tesoreria-cartera");
        if (e && e.preventDefault) e.preventDefault();
        navigateToModule(href, moduleMetaFromLink(el, "tesoreria-cartera"));
      });
    });
  }

  function initAdministrativoNav() {
    var els = document.querySelectorAll(".moduleTile--administrativo .moduleTileBtn");
    els.forEach(function (el) {
      el.addEventListener("click", function (e) {
        var href = el.getAttribute("href");
        if (!href) return;
        closeSettingsView();
        setActiveMenuByAppId("administrativo");
        if (e && e.preventDefault) e.preventDefault();
        navigateToModule(href, moduleMetaFromLink(el, "administrativo"));
      });
    });
  }

  function initMenuTracking() {
    var links = Array.prototype.slice.call(document.querySelectorAll(".menuItem"));
    links.forEach(function (a) {
      a.addEventListener("click", function (evt) {
        evt.preventDefault();
        links.forEach(function (x) { x.classList.remove("active"); });
        a.classList.add("active");

        closeSettingsView();

        var appId = a.getAttribute("data-app-id") || "";
        var targetUrl = a.getAttribute("data-target-url");
        if (targetUrl && String(targetUrl).trim() !== "" && targetUrl !== "#") {
          navigateToModule(targetUrl, {
            label: a.getAttribute("data-app-name") || APP_ID_LABELS[appId] || "Módulo",
            appId: appId,
            programId: programIdFromHref(targetUrl),
            programLabel: a.getAttribute("data-app-name") || APP_ID_LABELS[appId] || "Módulo"
          });
          return;
        }
        if (appId) {
          sendUsageEvent("module_click", appId);
        }
        if (appId === "power-bi") {
          var tilePb = document.querySelector(".moduleTile--powerBi");
          if (tilePb && tilePb.scrollIntoView) {
            window.requestAnimationFrame(function () {
              tilePb.scrollIntoView({ behavior: "smooth", block: "nearest" });
            });
          }
          return;
        }
        if (appId === "logistica") {
          var tileLog = document.querySelector(".moduleTile--logistica");
          if (tileLog && tileLog.scrollIntoView) {
            window.requestAnimationFrame(function () {
              tileLog.scrollIntoView({ behavior: "smooth", block: "nearest" });
            });
          }
          return;
        }
        if (appId === "gestion-humana") {
          var tileGh = document.querySelector(".moduleTile--gestion-humana");
          if (tileGh && tileGh.scrollIntoView) {
            window.requestAnimationFrame(function () {
              tileGh.scrollIntoView({ behavior: "smooth", block: "nearest" });
            });
          }
          return;
        }
        if (appId === "calidad") {
          var tileCal = document.querySelector(".moduleTile--calidad");
          if (tileCal && tileCal.scrollIntoView) {
            window.requestAnimationFrame(function () {
              tileCal.scrollIntoView({ behavior: "smooth", block: "nearest" });
            });
          }
          return;
        }
        if (appId) {
          var tile = document.querySelector('.moduleTile[data-app-id="' + appId + '"]');
          var href = tile && tile.getAttribute("href");
          if (href && /^https?:\/\//i.test(href)) {
            navigateToModule(href, {
              label: tile.getAttribute("data-app-name") || APP_ID_LABELS[appId] || "Módulo",
              appId: appId,
              programId: programIdFromHref(href),
              programLabel: tile.getAttribute("data-app-name") || APP_ID_LABELS[appId] || "Módulo"
            });
            return;
          }
          if (tile && tile.scrollIntoView) {
            window.requestAnimationFrame(function () {
              tile.scrollIntoView({ behavior: "smooth", block: "nearest" });
            });
          }
        }
      });
    });
  }

  function initDashboardMosaic() {
    var tiles = Array.prototype.slice.call(document.querySelectorAll(".moduleTile"));
    tiles.forEach(function (tile) {
      tile.addEventListener("click", function (evt) {
        if (evt.target && evt.target.closest && evt.target.closest(".moduleTileBtn")) {
          return;
        }
        var id = tile.getAttribute("data-app-id");
        var href = tile.getAttribute("href");
        if (href && /^https?:\/\//i.test(href) && tile.tagName === "A") {
          if (evt && evt.preventDefault) evt.preventDefault();
          if (id) setActiveMenuByAppId(id);
          navigateToModule(href, {
            label: tile.getAttribute("data-app-name") || (tile.querySelector(".moduleTileName") || {}).textContent || "Módulo",
            appId: id || "",
            programId: programIdFromHref(href),
            programLabel: tile.getAttribute("data-app-name") || (tile.querySelector(".moduleTileName") || {}).textContent || "Módulo"
          });
          return;
        }
        if (id) {
          sendUsageEvent("module_click", id);
          setActiveMenuByAppId(id);
        }
      });
    });
  }

  function initMobileNav() {
    var layout = document.getElementById("suiteLayout");
    var toggle = document.getElementById("mobileNavToggle");
    var backdrop = document.getElementById("sidebarBackdrop");
    if (!layout || !toggle) return;

    var mq = window.matchMedia("(max-width: 900px)");

    function isMobile() {
      return mq.matches;
    }

    function setMobileNavOpen(open) {
      if (!isMobile()) {
        layout.classList.remove("mobile-nav-open");
        document.body.classList.remove("mobile-nav-locked");
        toggle.setAttribute("aria-expanded", "false");
        toggle.setAttribute("aria-label", "Abrir menú");
        if (backdrop) backdrop.setAttribute("aria-hidden", "true");
        return;
      }

      layout.classList.toggle("mobile-nav-open", open);
      document.body.classList.toggle("mobile-nav-locked", open);
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
      toggle.setAttribute("aria-label", open ? "Cerrar menú" : "Abrir menú");
      if (backdrop) backdrop.setAttribute("aria-hidden", open ? "false" : "true");
    }

    toggle.addEventListener("click", function () {
      setMobileNavOpen(!layout.classList.contains("mobile-nav-open"));
    });

    if (backdrop) {
      backdrop.addEventListener("click", function () {
        setMobileNavOpen(false);
      });
    }

    var navLinks = document.querySelectorAll("#appsMenu .menuItem, #utilityMenu .toolItem");
    navLinks.forEach(function (link) {
      link.addEventListener("click", function () {
        if (isMobile()) setMobileNavOpen(false);
      });
    });

    mq.addEventListener("change", function () {
      setMobileNavOpen(false);
    });

    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape") return;
      if (!isMobile() || !layout.classList.contains("mobile-nav-open")) return;
      setMobileNavOpen(false);
    });
  }

  function initSidebarHover() {
    var layout = document.getElementById("suiteLayout");
    var sidebar = document.getElementById("sidebar");
    var zone = document.getElementById("sidebarHoverZone");
    if (!layout || !sidebar || !zone) return;

    if (window.matchMedia("(max-width: 900px)").matches) {
      return;
    }

    var closeTimer = null;

    function openSidebar() {
      if (closeTimer) {
        clearTimeout(closeTimer);
        closeTimer = null;
      }
      layout.classList.add("sidebar-open");
    }

    function closeSidebarSoon() {
      if (closeTimer) clearTimeout(closeTimer);
      closeTimer = setTimeout(function () {
        layout.classList.remove("sidebar-open");
      }, 140);
    }

    zone.addEventListener("mouseenter", openSidebar);
    sidebar.addEventListener("mouseenter", openSidebar);
    sidebar.addEventListener("mouseleave", closeSidebarSoon);

    document.addEventListener("mouseleave", function () {
      layout.classList.remove("sidebar-open");
    });
    window.addEventListener("blur", function () {
      layout.classList.remove("sidebar-open");
    });
  }

  function init() {
    // Si recargas en la misma pestaña, mantiene el desbloqueo.
    // Si cierras y vuelves a abrir, sessionStorage se pierde y vuelve a pedir contraseña.
    try { hasAdminSession = sessionStorage.getItem(ADMIN_UNLOCKED_KEY) === "1"; } catch (e) {}
    applySettingsToUI(loadSettings());
    initPortalIdentity();
    initSidebarHover();
    initMobileNav();
    initMenuTracking();
    initControlOperativoNav();
    initPowerBiNav();
    initLogisticaNav();
    initGestionHumanaNav();
    initCalidadNav();
    initTesoreriaNav();
    initAdministrativoNav();
    initDashboardMosaic();
    initRecentAccess();
    initAdminAccessModal();
    initSettingsOpen();
    initBackFromSettings();
    initSettingsTabs();
    initPortalAdminForms();
    initToggleAria();
    initSettingsAutoSave();
    initUsageStatsPeriod();
    initBugStatsPeriod();
    initBugStatsResolveDelegation();
    initSearchModal();
    initColbeefChat();
    initBugReportModal();
    recordPageViewOnce();

    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape") return;
      var am = document.getElementById("adminAccessModal");
      if (am && !am.hidden) {
        closeAdminAccessModal();
        resolvePendingAdminAccess(false);
        return;
      }
      var chatPanel = document.getElementById("colbeefChatPanel");
      if (chatPanel && !chatPanel.hidden) {
        closeColbeefChatPanel();
        return;
      }
      var sm = document.getElementById("searchModal");
      var fm = document.getElementById("feedbackModal");
      if (sm && !sm.hidden) {
        closeSearchModal();
      } else if (fm && !fm.hidden) {
        closeFeedbackModal();
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
