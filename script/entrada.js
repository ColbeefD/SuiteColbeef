/*
 * WorkColbeef · Módulo "entrada" (rediseño fase 1)
 * Transición cinematográfica del login al portal.
 * script.js llama a window.WorkColbeefEntrance.play() solo tras una autenticación correcta;
 * la promesa siempre se resuelve para que la navegación nunca quede bloqueada.
 */
(function () {
  "use strict";

  var ARRIVAL_KEY = "wc-entrada";
  var RASTER = 4;
  var SAFETY_MS = 4200;
  var ZOOM_STEPS = 28;

  var EASE_STANDARD = "cubic-bezier(0.4, 0, 0.2, 1)";
  var EASE_FOCUS = "cubic-bezier(0.65, 0, 0.35, 1)";
  var EASE_ZOOM = "cubic-bezier(0.5, 0, 0.75, 0)";
  var EASE_VEIL = "cubic-bezier(0.55, 0, 1, 0.45)";

  var TIMING = {
    card: { delay: 0, duration: 480 },
    focus: { delay: 200, duration: 900 },
    zoom: { delay: 1250, duration: 1200 },
    veilStart: 0.58,
  };

  var playing = null;

  function prefersReducedMotion() {
    return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  function supportsAnimations() {
    return typeof Element !== "undefined" && typeof Element.prototype.animate === "function";
  }

  function settled(animation) {
    return animation.finished.then(
      function () {},
      function () {}
    );
  }

  function markArrival(mode) {
    try {
      window.sessionStorage.setItem(ARRIVAL_KEY, mode);
    } catch (e) {}
  }

  function createLayer(screen, className) {
    var el = document.createElement("div");
    el.className = className;
    el.setAttribute("aria-hidden", "true");
    screen.appendChild(el);
    return el;
  }

  function transformAt(tx, ty, scale) {
    return "translate(" + tx + "px, " + ty + "px) scale(" + scale + ")";
  }

  /* Copia del logotipo renderizada a RASTER veces su tamaño para que el zoom no se pixele. */
  function buildLogo(word) {
    var parts = word.querySelectorAll(".wordPart");
    if (!parts.length) return null;

    var style = window.getComputedStyle(parts[0]);
    var fontPx = parseFloat(style.fontSize) * RASTER;
    var spacingPx = (parseFloat(style.letterSpacing) || 0) * RASTER;
    var logo = document.createElement("div");
    var marker = document.createElement("i");
    marker.className = "entradaLogo-baseline";

    logo.className = "entradaLogo";
    logo.setAttribute("aria-hidden", "true");
    logo.style.visibility = "hidden";

    Array.prototype.forEach.call(parts, function (part, index) {
      var copy = part.cloneNode(true);
      copy.style.fontSize = fontPx + "px";
      copy.style.letterSpacing = spacingPx + "px";
      if (index === 0) copy.insertBefore(marker, copy.firstChild);
      logo.appendChild(copy);
    });

    return {
      el: logo,
      target: logo.children[1] || logo.children[0],
      marker: marker,
      style: style,
      fontPx: fontPx,
    };
  }

  function canvasFont(style, sizePx) {
    return [style.fontStyle, style.fontWeight, sizePx + "px", style.fontFamily].join(" ");
  }

  /*
   * Busca el centro del mayor cuadrado de tinta sólida de un glifo (favorece los trazos rectos
   * frente a las curvas). Devuelve coordenadas en em relativas al origen y la línea base.
   */
  function findInkCore(letter, style) {
    var size = 160;
    var pad = Math.round(size * 0.3);
    var baseline = Math.round(size * 1.15);
    var w = Math.round(size * 1.6);
    var h = Math.round(size * 1.6);
    var canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    var ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;

    ctx.font = canvasFont(style, size);
    if ("fontStretch" in ctx && parseFloat(style.fontStretch) <= 75) {
      try {
        ctx.fontStretch = "condensed";
      } catch (e) {}
    }
    ctx.fillStyle = "#000";
    ctx.fillText(letter, pad, baseline);

    var alpha = ctx.getImageData(0, 0, w, h).data;
    var ink = new Uint8Array(w * h);
    var square = new Uint16Array(w * h);
    var best = 0;
    var bx = -1;
    var by = -1;
    var x, y, i;

    for (i = 0; i < w * h; i++) ink[i] = alpha[i * 4 + 3] > 128 ? 1 : 0;

    for (y = 0; y < h; y++) {
      for (x = 0; x < w; x++) {
        i = y * w + x;
        if (!ink[i]) continue;
        square[i] = x && y ? 1 + Math.min(square[i - 1], square[i - w], square[i - w - 1]) : 1;
        if (square[i] > best) {
          best = square[i];
          bx = x;
          by = y;
        }
      }
    }
    if (best < 2) return null;

    var cx = Math.round(bx - (best - 1) / 2);
    var cy = Math.round(by - (best - 1) / 2);

    var left = cx;
    var right = cx;
    while (left > 0 && ink[cy * w + left - 1]) left--;
    while (right < w - 1 && ink[cy * w + right + 1]) right++;

    var top = cy;
    var bottom = cy;
    while (top > 0 && ink[(top - 1) * w + cx]) top--;
    while (bottom < h - 1 && ink[(bottom + 1) * w + cx]) bottom++;

    return {
      x: (cx - pad) / size,
      y: (cy - baseline) / size,
      width: (right - left + 1) / size,
      height: (bottom - top + 1) / size,
      score: best / size,
    };
  }

  function firstTextNode(el) {
    for (var node = el.firstChild; node; node = node.nextSibling) {
      if (node.nodeType === 3 && node.nodeValue) return node;
    }
    return null;
  }

  /* Punto de inmersión: el hueco de la "C" de Colbeef, sin llegar a la "o". */
  function findDivePoint(logo, origin) {
    var textNode = firstTextNode(logo.target);
    var core = null;

    if (textNode) {
      try {
        core = findInkCore(textNode.nodeValue.charAt(0), logo.style);
      } catch (e) {}
    }

    if (core) {
      var range = document.createRange();
      range.setStart(textNode, 0);
      range.setEnd(textNode, 1);
      var rect = range.getBoundingClientRect();
      var baselineY = logo.marker.getBoundingClientRect().bottom - origin.top;
      var left = rect.left - origin.left;
      var holeX = left + rect.width * 0.58;
      var limitX = left + rect.width * 0.72;
      return {
        x: Math.min(holeX, limitX),
        y: baselineY + core.y * logo.fontPx,
        width: core.width * logo.fontPx,
        height: core.height * logo.fontPx,
      };
    }

    var part = logo.target.getBoundingClientRect();
    return {
      x: part.left - origin.left + part.width / 2,
      y: part.top - origin.top + part.height / 2,
      width: part.height * 0.18,
      height: part.height * 0.5,
    };
  }

  function playReduced(screen, panel) {
    var veil = createLayer(screen, "entradaVeil");
    var animations = [
      panel.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, easing: EASE_STANDARD, fill: "forwards" }),
      veil.animate([{ opacity: 0 }, { opacity: 1 }], { delay: 80, duration: 280, easing: EASE_STANDARD, fill: "forwards" }),
    ];
    return Promise.all(animations.map(settled)).then(function () {
      markArrival("suave");
    });
  }

  function playCinematic(screen, panel, word) {
    var logo = buildLogo(word);
    if (!logo) return playReduced(screen, panel);

    var vw = window.innerWidth;
    var vh = window.innerHeight;
    var cx = vw / 2;
    var cy = vh / 2;

    screen.appendChild(logo.el);
    var box = logo.el.getBoundingClientRect();
    var W = box.width;
    var H = box.height;
    var dive = findDivePoint(logo, box);
    var from = word.getBoundingClientRect();

    var s0 = from.width / W;
    var t0x = from.left + from.width / 2 - s0 * (W / 2);
    var t0y = from.top + from.height / 2 - s0 * (H / 2);

    var targetWidth = Math.max(from.width * 1.35, vw < 600 ? vw * 0.86 : Math.min(vw * 0.6, 1100));
    targetWidth = Math.min(targetWidth, vw * 0.88);
    var s4 = Math.max(Math.min(targetWidth / W, (vh * 0.42) / H), s0);
    var t4x = cx - s4 * (W / 2);
    var t4y = cy - s4 * (H / 2);

    var s5 = Math.max(1.2 * Math.max(vw / dive.width, vh / dive.height), s4 * 8);

    logo.el.style.transform = transformAt(t0x, t0y, s0);
    logo.el.style.visibility = "visible";
    word.classList.add("entrada-oculto");

    var p4x = t4x + s4 * dive.x;
    var p4y = t4y + s4 * dive.y;
    var total = TIMING.zoom.delay + TIMING.zoom.duration;
    var focusEnd = TIMING.focus.delay + TIMING.focus.duration;
    var logoFrames = [
      { offset: 0, transform: transformAt(t0x, t0y, s0) },
      { offset: TIMING.focus.delay / total, transform: transformAt(t0x, t0y, s0), easing: EASE_FOCUS },
      { offset: focusEnd / total, transform: transformAt(t4x, t4y, s4) },
    ];
    for (var k = 0; k <= ZOOM_STEPS; k++) {
      var f = k / ZOOM_STEPS;
      var s = s4 * Math.pow(s5 / s4, f);
      var px = p4x + (cx - p4x) * f;
      var py = p4y + (cy - p4y) * f;
      var frame = {
        offset: (TIMING.zoom.delay + f * TIMING.zoom.duration) / total,
        transform: transformAt(px - s * dive.x, py - s * dive.y, s),
      };
      if (k === 0) frame.easing = EASE_ZOOM;
      logoFrames.push(frame);
    }

    var veil = createLayer(screen, "entradaVeil");
    var veilDelay = TIMING.zoom.delay + TIMING.zoom.duration * TIMING.veilStart;
    var veilDuration = TIMING.zoom.delay + TIMING.zoom.duration - veilDelay;

    var animations = [
      panel.animate(
        [
          { opacity: 1, transform: "translateY(0) scale(1)", filter: "blur(0px)" },
          { opacity: 0, transform: "translateY(-10px) scale(0.96)", filter: "blur(6px)" },
        ],
        { delay: TIMING.card.delay, duration: TIMING.card.duration, easing: EASE_STANDARD, fill: "forwards" }
      ),
      logo.el.animate(logoFrames, { duration: total, fill: "forwards" }),
      veil.animate([{ opacity: 0 }, { opacity: 1 }], {
        delay: veilDelay,
        duration: veilDuration,
        easing: EASE_VEIL,
        fill: "forwards",
      }),
    ];

    return Promise.all(animations.map(settled)).then(function () {
      markArrival("cine");
    });
  }

  function run() {
    var screen = document.querySelector(".screen");
    var panel = document.getElementById("loginPanel");
    var word = screen && screen.querySelector(".word--WorkColbeef");

    if (!screen || !panel || !supportsAnimations()) return Promise.resolve();

    screen.classList.add("entrada-activa");
    panel.setAttribute("inert", "");
    panel.setAttribute("aria-busy", "true");

    if (prefersReducedMotion() || !word) return playReduced(screen, panel);
    return playCinematic(screen, panel, word);
  }

  function play() {
    if (playing) return playing;

    playing = new Promise(function (resolve) {
      var timer = window.setTimeout(resolve, SAFETY_MS);
      function done() {
        window.clearTimeout(timer);
        resolve();
      }
      try {
        run().then(done, done);
      } catch (e) {
        done();
      }
    });

    return playing;
  }

  /* Dos capas: la que sigue nace en el primer cuadro. La que termina se elimina; este archivo no vuelve atrás. */
  function softenVideoLoop() {
    var screen = document.querySelector(".screen");
    if (!screen || prefersReducedMotion()) return;

    var FADE_MS = 2400;
    var EASE_DISSOLVE = "cubic-bezier(0.45, 0, 0.55, 1)";
    var SRC = "img/pantallaCarga/fondoLogin.mp4";
    var current = null;
    var next = null;
    var swapping = false;

    function makeVideo() {
      var el = document.createElement("video");
      el.className = "bgVideo";
      el.muted = true;
      el.defaultMuted = true;
      el.autoplay = false;
      el.playsInline = true;
      el.preload = "auto";
      el.setAttribute("muted", "");
      el.setAttribute("playsinline", "");
      el.src = SRC;
      el.style.opacity = "0";
      return el;
    }

    function mount(video, after) {
      if (after && after.parentNode === screen) {
        screen.insertBefore(video, after.nextSibling);
        return;
      }
      var cielo = screen.querySelector(".cielo");
      if (cielo) screen.insertBefore(video, cielo);
      else screen.appendChild(video);
    }

    function discard(video) {
      video.pause();
      video.removeAttribute("src");
      try {
        video.load();
      } catch (e) {}
      if (video.parentNode) video.parentNode.removeChild(video);
    }

    function onTime() {
      if (swapping || !current || !(current.duration > 2)) return;
      if (current.ended || current.duration - current.currentTime <= FADE_MS / 1000 + 0.15) beginSwap();
    }

    function watch(video) {
      video.addEventListener("timeupdate", onTime);
      video.addEventListener("ended", onTime);
    }

    function unwatch(video) {
      video.removeEventListener("timeupdate", onTime);
      video.removeEventListener("ended", onTime);
    }

    function beginSwap() {
      if (swapping || !next) return;
      swapping = true;
      var started = next.play();
      if (started && typeof started.catch === "function") started.catch(function () {});

      var settled = false;
      var animation = next.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: FADE_MS,
        easing: EASE_DISSOLVE,
        fill: "forwards",
      });

      function finish() {
        if (settled) return;
        settled = true;
        next.style.opacity = "1";
        try {
          animation.cancel();
        } catch (e) {}
        var outgoing = current;
        unwatch(outgoing);
        current = next;
        watch(current);
        next = makeVideo();
        mount(next, current);
        discard(outgoing);
        swapping = false;
      }

      animation.finished.then(finish, finish);
    }

    current = makeVideo();
    current.autoplay = true;
    current.setAttribute("autoplay", "");
    mount(current);
    next = makeVideo();
    mount(next, current);

    var shown = false;
    function show() {
      if (shown) return;
      shown = true;
      current.style.opacity = "1";
      screen.classList.add("con-video");
      watch(current);
      window.setInterval(onTime, 200);
    }
    function fail() {
      if (shown) return;
      if (current) discard(current);
      if (next) discard(next);
      current = null;
      next = null;
    }
    var triedAgain = false;
    function start() {
      var started = current.play();
      if (started && typeof started.then === "function") {
        started.then(show, retry);
      }
      else show();
    }
    function retry() {
      if (triedAgain) {
        fail();
        return;
      }
      triedAgain = true;
      if (current.readyState >= 2) {
        var again = current.play();
        if (again && typeof again.then === "function") again.then(show, fail);
        else show();
        return;
      }
      current.addEventListener("canplay", function onCan() {
        current.removeEventListener("canplay", onCan);
        var again = current.play();
        if (again && typeof again.then === "function") again.then(show, fail);
        else show();
      });
    }
    start();
  }

  softenVideoLoop();
  window.WorkColbeefEntrance = { play: play };
})();
