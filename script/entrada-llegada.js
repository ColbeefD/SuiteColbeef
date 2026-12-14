/*
 * WorkColbeef · Módulo "entrada" (rediseño fase 1)
 * Recibe en site.html la transición iniciada en el login.
 * Debe cargarse en <head> sin defer para que el velo exista desde el primer pintado.
 */
(function () {
  "use strict";

  var ARRIVAL_KEY = "wc-entrada";
  var CLEANUP_MS = { cine: 1300, suave: 600 };
  var mode = null;

  try {
    mode = window.sessionStorage.getItem(ARRIVAL_KEY);
    window.sessionStorage.removeItem(ARRIVAL_KEY);
  } catch (e) {}

  if (!mode || !CLEANUP_MS[mode]) return;

  var root = document.documentElement;
  root.classList.add("entrada-llegando", "entrada-llegando--" + mode);

  window.setTimeout(function () {
    root.classList.remove("entrada-llegando", "entrada-llegando--" + mode);
  }, CLEANUP_MS[mode]);
})();
