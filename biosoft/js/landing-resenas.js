/* BIOsoft — Sección "Reseñas" de la landing pública (index.html). Lee la
   MISMA colección Firestore "landingClientes" que el carrusel de "Nuestros
   Clientes" (ver js/landing-clientes.js) — lectura pública, sin login, ver
   firestore.rules — pero en vez de solo el logo, muestra la frase de
   recomendación de cada cliente (campo "frase", ver "🤝 Nuestros Clientes"
   en js/views-landing-imagenes.js). Un cliente sin frase cargada sigue
   apareciendo en el carrusel de logos, pero no aquí — no se inventa nada
   en pantalla si el superadmin todavía no escribió/confirmó una frase
   para ese cliente. Si ningún cliente tiene frase, o si Firestore no está
   disponible, la sección completa queda oculta — nunca bloquea ni retrasa
   el resto de la landing. */
(function (global) {
  "use strict";

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function resenaHtml(c) {
    var img = c.logoDataUrl
      ? '<img class="lp-resena-logo" src="' + esc(c.logoDataUrl) + '" alt="' + esc(c.nombre || "Laboratorio cliente de BIOsoft") + '"/>'
      : '<div class="lp-resena-logo-ph">🏥</div>';
    return '<div class="lp-resena-card">' +
      '<div class="lp-resena-estrellas">★★★★★</div>' +
      '<div class="lp-resena-frase">' + esc(c.frase) + "</div>" +
      '<div class="lp-resena-autor">' + img +
      '<div><div class="lp-resena-nombre">' + esc(c.nombre || "") + "</div>" +
      (c.pais ? '<div class="lp-resena-pais">' + esc(c.pais) + "</div>" : "") +
      "</div></div></div>";
  }

  function cargar() {
    var seccion = document.getElementById("lp-resenas-section");
    var grid = document.getElementById("lp-resenas-grid");
    if (!seccion || !grid) return;
    if (typeof firebase === "undefined" || !global.BIO_FB || !global.BIO_FB.db) return;

    global.BIO_FB.db.collection("landingClientes").get().then(function (snap) {
      var lista = [];
      snap.forEach(function (doc) {
        var d = doc.data();
        if (d.frase && d.frase.trim()) lista.push(d);
      });
      if (!lista.length) return;
      grid.innerHTML = lista.map(resenaHtml).join("");
      seccion.style.display = "block";
    }).catch(function (e) {
      console.warn("BIOsoft: no se pudieron cargar las reseñas de la landing ->", e.code || e.message);
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", cargar);
  else cargar();
})(window);
