/* BIOsoft — Carrusel de "Nuestros Clientes" en la landing pública
   (index.html). Lee la colección Firestore "landingClientes" (lectura
   pública, sin login, ver firestore.rules) y pinta un carrusel horizontal
   continuo con el logo de cada laboratorio cliente, como prueba social
   (NO son enlaces — son tarjetas fijas, sin ninguna interacción, para no
   invitar a los visitantes a darles clic y terminar molestando al
   laboratorio cliente real que aparece ahí).

   Administrado desde el panel de superadmin (ver
   js/views-landing-imagenes.js, sección "🤝 Nuestros Clientes"). Si no hay
   ningún cliente cargado, o si Firestore no está disponible, la sección
   completa queda oculta — nunca bloquea ni retrasa el resto de la landing. */
(function (global) {
  "use strict";

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  // Banderita automática a partir del nombre del país que haya escrito el
  // superadmin (texto libre, ver views-landing-imagenes.js) — admite con o
  // sin tilde y sin importar mayúsculas. Si el país ya trae su propia
  // bandera escrita a mano (ej. "Colombia 🇨🇴", como sugiere el campo), se
  // respeta esa tal cual en vez de duplicarla. Un país que no esté en esta
  // lista se sigue mostrando, solo que sin bandera — nunca rompe la tarjeta.
  var BANDERAS_PAIS = {
    colombia: "🇨🇴", venezuela: "🇻🇪", ecuador: "🇪🇨", peru: "🇵🇪", mexico: "🇲🇽",
    panama: "🇵🇦", chile: "🇨🇱", argentina: "🇦🇷", bolivia: "🇧🇴", "republica dominicana": "🇩🇴",
    "costa rica": "🇨🇷", guatemala: "🇬🇹", honduras: "🇭🇳", "el salvador": "🇸🇻", nicaragua: "🇳🇮",
    paraguay: "🇵🇾", uruguay: "🇺🇾", cuba: "🇨🇺", brasil: "🇧🇷", espana: "🇪🇸", "estados unidos": "🇺🇸"
  };
  function banderaDePais(pais) {
    var texto = (pais || "").trim();
    if (!texto) return "";
    // ¿Ya trae una bandera escrita a mano? (banderas emoji = par de
    // "regional indicator symbols", U+1F1E6–U+1F1FF)
    if (/[\u{1F1E6}-\u{1F1FF}]/u.test(texto)) return "";
    var clave = texto.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    return BANDERAS_PAIS[clave] || "";
  }

  function logoHtml(c) {
    var img = c.logoDataUrl
      ? '<img src="' + esc(c.logoDataUrl) + '" alt="' + esc(c.nombre || "Laboratorio cliente de BIOsoft") + '"/>'
      : '<div class="lp-cliente-logo-ph">🏥</div>';
    var bandera = banderaDePais(c.pais);
    return '<div class="lp-cliente-card">' +
      '<div class="lp-cliente-logo-wrap">' + img + "</div>" +
      '<div class="lp-cliente-nombre">' + esc(c.nombre || "") + "</div>" +
      (c.pais ? '<div class="lp-cliente-pais">' + (bandera ? bandera + " " : "") + esc(c.pais) + "</div>" : "") +
      "</div>";
  }

  function cargar() {
    var seccion = document.getElementById("lp-clientes-section");
    var track = document.getElementById("lp-clientes-track");
    if (!seccion || !track) return;
    if (typeof firebase === "undefined" || !global.BIO_FB || !global.BIO_FB.db) return;

    global.BIO_FB.db.collection("landingClientes").get().then(function (snap) {
      var lista = [];
      snap.forEach(function (doc) { lista.push(doc.data()); });
      if (!lista.length) return;
      // El track se duplica una vez (mismo set de logos, dos veces seguidas)
      // para que la animación de desplazamiento continuo (ver css, -50%) dé
      // una vuelta completa y siga de largo sin ningún salto visible.
      var html = lista.map(logoHtml).join("");
      track.innerHTML = html + html;
      seccion.style.display = "block";
    }).catch(function (e) {
      console.warn("BIOsoft: no se pudieron cargar los clientes de la landing ->", e.code || e.message);
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", cargar);
  else cargar();
})(window);
