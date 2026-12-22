/* BIOsoft — Utilidades de interfaz: iconos, toasts, modales, formato */
(function (global) {
  "use strict";

  var ICONS = {
    home: "M3 11.5 12 4l9 7.5M5 10v9a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1v-9",
    users: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM3 20c0-3 2.7-5 6-5s6 2 6 5M17 11a3 3 0 1 0 0-6M23 20c0-2.6-2-4.4-5-5",
    clipboard: "M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2M9 5a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2M9 13h6M9 17h6",
    flask: "M9 3h6M10 3v6.2L4.6 18a2 2 0 0 0 1.7 3h11.4a2 2 0 0 0 1.7-3L14 9.2V3M7.5 15h9",
    check: "M20 6 9 17l-5-5",
    printer: "M6 9V3h12v6M6 18H4a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-2M6 14h12v7H6z",
    settings: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM19.4 13a7.97 7.97 0 0 0 0-2l2-1.5-2-3.5-2.4 1a8 8 0 0 0-1.7-1L15 3h-4l-.3 2.5a8 8 0 0 0-1.7 1l-2.4-1-2 3.5L6.6 11a8 8 0 0 0 0 2l-2 1.5 2 3.5 2.4-1a8 8 0 0 0 1.7 1L11 21h4l.3-2.5a8 8 0 0 0 1.7-1l2.4 1 2-3.5-2-1.5Z",
    logout: "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9",
    shield: "M12 3l8 4v5c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V7l8-4Z",
    building: "M4 21V5a1 1 0 0 1 1-1h6v17M15 21V10a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v11M2 21h20M8 7h1M8 11h1M8 15h1",
    file: "M6 3h8l4 4v14a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1ZM14 3v4h4",
    send: "m3 11 18-8-8 18-2-8-8-2Z",
    plus: "M12 5v14M5 12h14",
    search: "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM21 21l-4.3-4.3",
    edit: "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z",
    trash: "M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m2 0-1 14a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2L6 6h12Z",
    x: "M18 6 6 18M6 6l12 12",
    menu: "M4 6h16M4 12h16M4 18h16",
    droplet: "M12 2s7 7.5 7 12a7 7 0 1 1-14 0c0-4.5 7-12 7-12Z",
    activity: "M22 12h-4l-3 9L9 3l-3 9H2",
    layers: "M12 2 2 7l10 5 10-5-10-5ZM2 17l10 5 10-5M2 12l10 5 10-5",
    download: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3",
    history: "M3 12a9 9 0 1 0 3-6.7M3 3v6h6M12 7v5l3 3",
    lock: "M6 11V7a6 6 0 1 1 12 0v4M5 11h14v9a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-9Z",
    key: "M21 2l-2 2m-7.5 7.5a4 4 0 1 1-5.7 5.7 4 4 0 0 1 5.7-5.7Zm0 0L17 5m0 0 3 3m-3-3-2.5 2.5M19 8l-3-3",
    trending: "M23 6 13.5 15.5l-5-5L1 18M17 6h6v6",
    eye: "M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
    "eye-off": "M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24M1 1l22 22",
    more: "M5 12h.01M12 12h.01M19 12h.01",
    award: "M12 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12ZM8.2 14.4 7 22l5-3 5 3-1.2-7.6",
    "chevron-down": "M6 9l6 6 6-6",
    wallet: "M20 7H5a2 2 0 0 1 0-4h12a2 2 0 0 1 2 2v2ZM4 7v12a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2H6M16 15h.01"
  };

  function icon(name, cls) {
    var d = ICONS[name] || ICONS.file;
    return '<svg class="ic ' + (cls || "") + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="' + d + '"/></svg>';
  }

  function esc(s) {
    if (s === null || typeof s === "undefined") return "";
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  // Lee un monto de dinero escrito a mano aceptando tanto "9.90" como
  // "9,90" — la coma decimal es muy común al digitar en un teclado
  // configurado en español (sobre todo la tecla "." del teclado numérico,
  // que en Windows con configuración regional de Venezuela/Colombia
  // produce una coma en vez de un punto). Usar esto en vez de parseFloat()
  // directo en cualquier campo de monto que use type="text"
  // inputmode="decimal" (en vez de type="number", que en varios
  // navegadores/teclados RECHAZA la coma en silencio — bug real reportado:
  // un monto en dólares con decimales no se dejaba guardar bien).
  function parseMonto(v) {
    if (v === null || typeof v === "undefined") return 0;
    var s = String(v).trim().replace(",", ".");
    var n = parseFloat(s);
    return isNaN(n) ? 0 : n;
  }

  // Botón "ojito" para mostrar/ocultar una contraseña mientras se escribe
  // — envuelve el <input type="password"> con esto: '<div class="password-
  // field-wrap">' + input + passwordToggleBtnHtml() + '</div>'. El clic lo
  // atiende una sola vez, por delegación en document (ver más abajo), así
  // que funciona en CUALQUIER campo de contraseña de la app —el login, los
  // de "clave de administrador" para corregir un resultado o un pago, un
  // usuario nuevo, etc.— sin tener que conectar el evento aparte cada vez.
  function passwordToggleBtnHtml() {
    return '<button type="button" class="password-toggle-btn" data-toggle-password tabindex="-1" aria-label="Mostrar contraseña">' + icon("eye") + "</button>";
  }
  (function wirePasswordToggleDelegado() {
    document.addEventListener("click", function (e) {
      var btn = e.target.closest && e.target.closest("[data-toggle-password]");
      if (!btn) return;
      var wrapDiv = btn.closest(".password-field-wrap");
      var input = wrapDiv && wrapDiv.querySelector("input");
      if (!input) return;
      var estaOculta = input.type === "password";
      input.type = estaOculta ? "text" : "password";
      btn.innerHTML = icon(estaOculta ? "eye-off" : "eye");
      btn.setAttribute("aria-label", estaOculta ? "Ocultar contraseña" : "Mostrar contraseña");
    });
  })();

  function toast(msg, type) {
    var stack = document.getElementById("toast-stack");
    if (!stack) {
      stack = document.createElement("div");
      stack.id = "toast-stack";
      stack.className = "toast-stack";
      document.body.appendChild(stack);
    }
    var t = document.createElement("div");
    t.className = "toast" + (type ? " " + type : "");
    t.textContent = msg;
    stack.appendChild(t);
    setTimeout(function () { t.remove(); }, 3600);
  }

  function openModal(innerHtml, opts) {
    opts = opts || {};
    var wrap = document.createElement("div");
    wrap.className = "modal";
    wrap.innerHTML = '<div class="overlay-bd" data-close="1"></div><button type="button" class="modal-x" data-close="1" aria-label="Cerrar">✕</button><div class="modal-card ' + (opts.lg ? "modal-lg" : "") + '">' + innerHtml + "</div>";
    document.body.appendChild(wrap);
    wrap.addEventListener("click", function (e) {
      if (e.target.dataset.close) closeModal(wrap);
    });
    wrap.querySelectorAll("[data-modal-close]").forEach(function (b) {
      b.addEventListener("click", function () { closeModal(wrap); });
    });
    return wrap;
  }
  function closeModal(wrap) {
    if (wrap && wrap.parentNode) wrap.parentNode.removeChild(wrap);
  }

  function calcEdad(fechaNacimiento) {
    if (!fechaNacimiento) return "";
    var nac = new Date(fechaNacimiento + "T00:00:00");
    if (isNaN(nac.getTime())) return "";
    var hoy = new Date();
    var years = hoy.getFullYear() - nac.getFullYear();
    var months = hoy.getMonth() - nac.getMonth();
    var days = hoy.getDate() - nac.getDate();
    if (days < 0) { months--; }
    if (months < 0) { years--; months += 12; }
    if (years >= 1) return years + " años";
    if (months >= 1) return months + " meses";
    var diffDays = Math.max(0, Math.round((hoy - nac) / 86400000));
    return diffDays + " días";
  }

  /* Igual que calcEdad(), pero recibe el paciente completo: la fecha de
     nacimiento ya no es obligatoria en el registro de pacientes (algunos
     laboratorios solo conocen la edad aproximada), así que si no hay
     fecha registrada cae al campo edadAnios que se haya guardado a mano.
     Devuelve "" si no hay ninguno de los dos datos. */
  function edadTexto(paciente) {
    if (!paciente) return "";
    var porFecha = calcEdad(paciente.fechaNacimiento);
    if (porFecha) return porFecha;
    if (paciente.edadAnios != null && paciente.edadAnios !== "") return paciente.edadAnios + " años";
    return "";
  }

  // Bug real reportado: una fecha guardada SIN hora (ej. "2026-11-09", lo
  // que deja un <input type="date">) la interpreta JavaScript como
  // medianoche UTC, no medianoche local — y toLocaleDateString() la
  // vuelve a convertir a la hora LOCAL del navegador para mostrarla. En
  // cualquier huso horario detrás de UTC (Colombia/Venezuela/Ecuador/
  // México son todos UTC-5 o más atrás) esa resta de horas cruza la
  // medianoche y el día mostrado queda uno antes del real (ej. un recibo
  // generado el 9 de noviembre mostraba "8 de noviembre"). Se arregla
  // anclando la fecha-sin-hora a medianoche LOCAL ("T00:00:00") antes de
  // construir el Date. Una fecha que SÍ trae hora (ej.
  // new Date().toISOString(), que termina en "Z") es un instante real en
  // el tiempo y se deja tal cual — ahí la conversión UTC -> local es la
  // conversión correcta, no un error.
  function ancladaAMedianocheLocal(iso) {
    return typeof iso === "string" && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso + "T00:00:00" : iso;
  }
  function fmtFecha(iso) {
    if (!iso) return "—";
    var d = new Date(ancladaAMedianocheLocal(iso));
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleDateString("es-CO", { day: "2-digit", month: "2-digit", year: "numeric" }) + " " +
      d.toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" });
  }
  function fmtFechaCorta(iso) {
    if (!iso) return "—";
    var d = new Date(ancladaAMedianocheLocal(iso));
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleDateString("es-CO", { day: "2-digit", month: "2-digit", year: "numeric" });
  }

  function nombreCompleto(p) {
    return [p.primerNombre, p.segundoNombre, p.primerApellido, p.segundoApellido].filter(Boolean).join(" ");
  }

  function applyTenantTheme(tenant) {
    var root = document.documentElement;
    if (!tenant) return;
    root.style.setProperty("--brand-primary", tenant.colorPrimario || "#f97316");
    // El menú lateral solo se diseñó para fondos oscuros (el texto de los
    // ítems usa transparencias claras sobre ese fondo): si quedó guardado
    // un color secundario claro, se reemplaza por el morado oscuro por
    // defecto para que el menú nunca quede ilegible sin importar qué se
    // haya guardado.
    var fondoMenu = tenant.colorSecundario || "#2e1065";
    var lFondoInicial = luminanciaDe(fondoMenu);
    if (lFondoInicial === null || lFondoInicial > 0.5) fondoMenu = "#2e1065";
    root.style.setProperty("--brand-secondary", fondoMenu);
    var dark = shadeColor(tenant.colorPrimario || "#f97316", -18);
    root.style.setProperty("--brand-primary-dark", dark);
    // Si quedó guardado un color de texto de menú personalizado que no
    // contrasta bien contra el fondo del menú (por ejemplo, muy parecido a
    // él), se ignora y se calcula uno legible automáticamente — así el
    // menú nunca queda ilegible sin importar qué se haya guardado.
    var textoMenu = tenant.colorTextoMenu;
    var lFondo = luminanciaDe(fondoMenu);
    var lTexto = textoMenu ? luminanciaDe(textoMenu) : null;
    if (!textoMenu || lFondo === null || lTexto === null || Math.abs(lTexto - lFondo) < 0.35) {
      textoMenu = contrastColor(fondoMenu);
    }
    root.style.setProperty("--sidebar-text", textoMenu);
    root.style.setProperty("--heading-color", tenant.colorTitulos || tenant.colorSecundario || "#2e1065");
    root.style.setProperty("--subheading-color", tenant.colorSubtitulos || tenant.colorPrimario || "#f97316");
  }
  /* Quita cualquier color de marca de un laboratorio que haya quedado
     aplicado en este navegador (por ejemplo tras cerrar sesión), para que
     la pantalla de login SIEMPRE se vea con el naranja/morado propio de
     BIOsoft, sin importar qué laboratorio inició sesión antes en este
     mismo dispositivo. */
  function resetTheme() {
    var root = document.documentElement;
    ["--brand-primary", "--brand-secondary", "--brand-primary-dark", "--sidebar-text", "--heading-color", "--subheading-color"].forEach(function (v) {
      root.style.removeProperty(v);
    });
  }
  /* Elige un color de letra (claro u oscuro) legible sobre el fondo dado,
     para que el menú lateral se vea bien sin importar qué color de marca
     elija cada laboratorio — a menos que el laboratorio fije uno manual. */
  function contrastColor(hex) {
    hex = (hex || "").replace("#", "");
    if (hex.length !== 6) return "#e2e8f0";
    var r = parseInt(hex.substr(0, 2), 16), g = parseInt(hex.substr(2, 2), 16), b = parseInt(hex.substr(4, 2), 16);
    var luminancia = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return luminancia > 0.55 ? "#1e293b" : "#e2e8f0";
  }
  /* Luminancia relativa (0 a 1) de un color hex, o null si no es un hex de
     6 dígitos válido — usada para detectar automáticamente cuándo un color
     de texto guardado no contrasta contra su fondo (ver applyTenantTheme). */
  function luminanciaDe(hex) {
    hex = (hex || "").replace("#", "");
    if (hex.length !== 6) return null;
    var r = parseInt(hex.substr(0, 2), 16), g = parseInt(hex.substr(2, 2), 16), b = parseInt(hex.substr(4, 2), 16);
    if (isNaN(r) || isNaN(g) || isNaN(b)) return null;
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  }
  function shadeColor(hex, percent) {
    try {
      hex = hex.replace("#", "");
      var num = parseInt(hex, 16);
      var r = Math.min(255, Math.max(0, (num >> 16) + percent));
      var g = Math.min(255, Math.max(0, ((num >> 8) & 0x00ff) + percent));
      var b = Math.min(255, Math.max(0, (num & 0x0000ff) + percent));
      return "#" + (0x1000000 + r * 0x10000 + g * 0x100 + b).toString(16).slice(1);
    } catch (e) { return hex; }
  }

  function normalizar(s) {
    return String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  }

  function dataUrlToBlob(dataUrl) {
    var parts = dataUrl.split(",");
    var mimeMatch = parts[0].match(/:(.*?);/);
    var mime = mimeMatch ? mimeMatch[1] : "application/octet-stream";
    var binary = atob(parts[1]);
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  }

  function openDataUrlInNewTab(dataUrl) {
    var blob = dataUrlToBlob(dataUrl);
    var url = URL.createObjectURL(blob);
    window.open(url, "_blank");
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  }

  function downloadBytes(bytes, filename, mime) {
    var blob = new Blob([bytes], { type: mime || "application/pdf" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  }

  /* Enlaces de composición directa en Gmail/Outlook (web), para no depender de
     que el usuario tenga un cliente de correo configurado por defecto en su
     equipo — el problema más común al usar simplemente "mailto:". */
  function emailLinks(to, subject, body) {
    var enc = encodeURIComponent;
    return {
      gmail: "https://mail.google.com/mail/?view=cm&fs=1&to=" + enc(to) + "&su=" + enc(subject) + "&body=" + enc(body),
      outlook: "https://outlook.live.com/mail/0/deeplink/compose?to=" + enc(to) + "&subject=" + enc(subject) + "&body=" + enc(body),
      mailto: "mailto:" + enc(to) + "?subject=" + enc(subject) + "&body=" + enc(body)
    };
  }

  /* Indicativo telefónico según el país del laboratorio — para prellenar el
     campo de celular al registrar un paciente y para armar bien el número al
     enviar por WhatsApp (ver numeroWhatsapp más abajo). */
  var INDICATIVO_POR_PAIS = { CO: "57", VE: "58", EC: "593", MX: "52" };
  function indicativoPais(pais) { return INDICATIVO_POR_PAIS[pais] || INDICATIVO_POR_PAIS.CO; }

  /* Lista de países para el selector de indicativo del campo de celular
     (ver telefonoInputHtml más abajo) — no solo los 4 países que maneja el
     resto del formulario de paciente (Colombia/Venezuela/Ecuador/México),
     sino también los países más comunes de origen de un paciente migrante o
     extranjero (ej. un venezolano en Chile, un colombiano en España), para
     que el selector siempre tenga la opción correcta a mano en vez de
     obligar a escribir el indicativo a mano en el número. */
  var PAISES_TELEFONO = [
    { cod: "57", bandera: "🇨🇴", nombre: "Colombia" },
    { cod: "58", bandera: "🇻🇪", nombre: "Venezuela" },
    { cod: "593", bandera: "🇪🇨", nombre: "Ecuador" },
    { cod: "51", bandera: "🇵🇪", nombre: "Perú" },
    { cod: "56", bandera: "🇨🇱", nombre: "Chile" },
    { cod: "54", bandera: "🇦🇷", nombre: "Argentina" },
    { cod: "52", bandera: "🇲🇽", nombre: "México" },
    { cod: "507", bandera: "🇵🇦", nombre: "Panamá" },
    { cod: "506", bandera: "🇨🇷", nombre: "Costa Rica" },
    { cod: "502", bandera: "🇬🇹", nombre: "Guatemala" },
    { cod: "504", bandera: "🇭🇳", nombre: "Honduras" },
    { cod: "503", bandera: "🇸🇻", nombre: "El Salvador" },
    { cod: "505", bandera: "🇳🇮", nombre: "Nicaragua" },
    { cod: "591", bandera: "🇧🇴", nombre: "Bolivia" },
    { cod: "595", bandera: "🇵🇾", nombre: "Paraguay" },
    { cod: "598", bandera: "🇺🇾", nombre: "Uruguay" },
    { cod: "55", bandera: "🇧🇷", nombre: "Brasil" },
    { cod: "1", bandera: "🇺🇸", nombre: "Estados Unidos / Rep. Dominicana" },
    { cod: "34", bandera: "🇪🇸", nombre: "España" },
    { cod: "61", bandera: "🇦🇺", nombre: "Australia" }
  ];

  /* Separa un celular ya guardado en {codigo, local} para poder mostrarlo en
     el selector de indicativo + número del formulario. Datos de antes de que
     existiera el selector (ej. "3011234567", sin indicativo alguno) se
     interpretan con el indicativo del país del laboratorio, para no perder
     ni alterar ningún número ya guardado — el paciente sigue viendo su mismo
     número, solo que ahora separado en indicativo + local. */
  function parsearTelefono(valor, paisPorDefecto) {
    var digitos = (valor || "").replace(/\D/g, "");
    var codigoDefecto = indicativoPais(paisPorDefecto);
    if (!digitos) return { codigo: codigoDefecto, local: "" };
    // Se prueban los indicativos más largos primero (ej. "593" antes que
    // "59") para no confundir a Ecuador con el principio de otro código.
    var candidatos = PAISES_TELEFONO.slice().sort(function (a, b) { return b.cod.length - a.cod.length; });
    for (var i = 0; i < candidatos.length; i++) {
      var cod = candidatos[i].cod;
      if (digitos.indexOf(cod) === 0 && digitos.length > cod.length + 6) {
        return { codigo: cod, local: digitos.slice(cod.length) };
      }
    }
    // Ningún indicativo conocido al principio -> número guardado sin
    // indicativo (formato de antes) -> se asume el del país del laboratorio.
    return { codigo: codigoDefecto, local: digitos };
  }

  function paisesTelefonoOptionsHtml(codigoSeleccionado) {
    return PAISES_TELEFONO.map(function (p) {
      return '<option value="' + p.cod + '" ' + (p.cod === codigoSeleccionado ? "selected" : "") + ">" + p.bandera + " +" + p.cod + "</option>";
    }).join("");
  }

  /* Campo compuesto "indicativo de país + número" para el celular de un
     paciente — se ve como un solo campo "Celular", pero por dentro son dos
     controles (un <select> de indicativo, ya elegido según el país del
     laboratorio, y un <input> solo para el número local) en vez de un único
     campo de texto libre donde había que escribir bien el indicativo a mano
     (ej. "+58 ") para que el envío de resultados por WhatsApp funcionara.
     Sigue guardándose como un solo texto ("+58 4241234567", ver
     leerTelefonoCompuesto) para no tener que tocar en ningún otro lado del
     sistema cómo se lee o se usa patient.celular. */
  function telefonoInputHtml(idBase, label, valorActual, paisPorDefecto) {
    var t = parsearTelefono(valorActual, paisPorDefecto);
    return '<div class="field"><label>' + label + '</label>' +
      '<div class="phone-field-wrap">' +
      '<select id="f_' + idBase + '_cod">' + paisesTelefonoOptionsHtml(t.codigo) + "</select>" +
      '<input id="f_' + idBase + '" type="tel" inputmode="tel" placeholder="Número" value="' + esc(t.local) + '"/>' +
      "</div></div>";
  }

  function leerTelefonoCompuesto(wrap, idBase) {
    var cod = wrap.querySelector("#f_" + idBase + "_cod");
    var local = wrap.querySelector("#f_" + idBase);
    var digitosLocal = (local ? local.value : "").replace(/\D/g, "");
    if (!digitosLocal) return "";
    // Un "0" inicial en el número LOCAL es el prefijo de marcado nacional
    // (ej. Venezuela 0424-1234567, Ecuador 099…) — muy común escribirlo así
    // por costumbre aunque el indicativo YA se haya elegido aparte en el
    // selector de al lado. Sin esto, el número quedaba guardado como
    // "+58 04241234567" (con el 0 pegado justo después del indicativo), y
    // numeroWhatsapp() ya no lo detectaba para corregirlo porque ese 0 ya
    // no estaba al principio del todo, sino después del "58" — el enlace
    // de WhatsApp terminaba abriendo un número inválido (bug real).
    if (digitosLocal.length > 1 && digitosLocal.charAt(0) === "0") digitosLocal = digitosLocal.slice(1);
    return "+" + (cod ? cod.value : indicativoPais("CO")) + " " + digitosLocal;
  }

  /* Arma el número completo (con indicativo, solo dígitos) que necesita un
     enlace wa.me a partir de lo que haya en el campo de celular, usando el
     país del laboratorio para saber qué indicativo agregar si el número no
     trae ninguno (formato de antes de que existiera el selector de país del
     celular, ver telefonoInputHtml). Antes, en varios lugares del código,
     solo se reconocía el caso de un celular colombiano de 10 dígitos que
     empieza en "3" — para un laboratorio de Venezuela o Ecuador el número
     quedaba incompleto y el enlace de WhatsApp no abría la conversación
     correcta. */
  function numeroWhatsapp(numero, pais) {
    var digitos = (numero || "").replace(/\D/g, "");
    if (!digitos) return "";
    // Si el número YA trae un indicativo internacional reconocido, se deja
    // tal cual — sin importar si es el del laboratorio u OTRO (ej. un
    // paciente extranjero que eligió su propio país en el selector de
    // celular). Antes solo se reconocía el indicativo DEL LABORATORIO, así
    // que a un paciente con un indicativo distinto (ej. +56 Chile en un
    // laboratorio de Venezuela) se le pegaba por error el indicativo del
    // laboratorio ENCIMA del que ya tenía, dejando un número inválido que
    // WhatsApp no podía abrir.
    var candidatos = PAISES_TELEFONO.slice().sort(function (a, b) { return b.cod.length - a.cod.length; });
    for (var i = 0; i < candidatos.length; i++) {
      var candidato = candidatos[i].cod;
      if (digitos.indexOf(candidato) === 0 && digitos.length > candidato.length + 6) return digitos;
    }
    var cod = indicativoPais(pais);
    var largoLocal = pais === "EC" ? 9 : 10;
    // Ningún indicativo conocido al principio, pero el número ya es más
    // largo de lo normal para un número local -> probablemente ya trae
    // algún indicativo internacional fuera de la lista -> se deja tal cual.
    if (digitos.length > largoLocal + 1) return digitos;
    // Quita el "0" inicial típico de marcado local (ej. Venezuela 0424…,
    // Ecuador 099…) antes de anteponer el indicativo.
    if (digitos.length === largoLocal + 1 && digitos.charAt(0) === "0") digitos = digitos.slice(1);
    return cod + digitos;
  }

  function emailProviderButtonsHtml(idPrefix) {
    return '<div class="flex gap-2 wrap" style="margin-top:10px">' +
      '<button type="button" class="btn btn-outline btn-sm" id="' + idPrefix + '-gmail">📧 Abrir en Gmail</button>' +
      '<button type="button" class="btn btn-outline btn-sm" id="' + idPrefix + '-outlook">📧 Abrir en Outlook / Hotmail</button>' +
      '<button type="button" class="btn btn-ghost btn-sm" id="' + idPrefix + '-mailto">Mi correo predeterminado</button>' +
      "</div>";
  }

  function wireEmailProviderButtons(root, idPrefix, to, subject, body) {
    var links = emailLinks(to, subject, body);
    var g = root.querySelector("#" + idPrefix + "-gmail");
    var o = root.querySelector("#" + idPrefix + "-outlook");
    var m = root.querySelector("#" + idPrefix + "-mailto");
    if (g) g.addEventListener("click", function () { window.open(links.gmail, "_blank"); });
    if (o) o.addEventListener("click", function () { window.open(links.outlook, "_blank"); });
    if (m) m.addEventListener("click", function () { window.open(links.mailto, "_blank"); });
  }

  /* "Compartir con PDF Adjunto" — en celular/tablet, usa el menú nativo de
     compartir del sistema (Web Share API con archivos) para que el PDF
     viaje YA ADJUNTO al elegir WhatsApp desde ese menú, sin que quien
     envía tenga que buscar el archivo recién descargado y adjuntarlo a
     mano. Es la única forma sin costo de evitar ese paso manual: un
     enlace wa.me (el botón normal de WhatsApp) SOLO admite texto, nunca
     un archivo — es una restricción del propio WhatsApp, no de BIOsoft.
     Solo aparece en navegadores que soportan compartir archivos (celular/
     tablet, Android e iPhone recientes) — en computador de escritorio el
     botón normal de WhatsApp sigue siendo el único disponible. */
  function soportaCompartirArchivos() {
    return !!(navigator.share && navigator.canShare);
  }
  function compartirPDF(bytes, filename, texto) {
    try {
      var file = new File([bytes], filename, { type: "application/pdf" });
      if (!navigator.canShare({ files: [file] })) {
        toast("Este dispositivo no admite compartir archivos directamente — descarga el PDF y adjúntalo a mano.", "error");
        return;
      }
      navigator.share({ files: [file], text: texto }).catch(function (e) {
        if (e && e.name !== "AbortError") toast("No se pudo compartir el archivo.", "error");
      });
    } catch (e) {
      toast("Este dispositivo no admite compartir archivos directamente — descarga el PDF y adjúntalo a mano.", "error");
    }
  }
  function botonCompartirPDFHtml(idBtn, clases) {
    return soportaCompartirArchivos() ? '<button type="button" class="btn ' + (clases || "btn-outline btn-sm") + '" id="' + idBtn + '">' + icon("send") + " Compartir con PDF Adjunto</button>" : "";
  }

  /* Reduce cualquier imagen (logo, etc.) a un PNG de máximo maxDim px de
     lado antes de guardarla como data URL. Un logo sin redimensionar (ej.
     una foto de celular de varios MB) puede superar el límite de tamaño de
     un documento en Firestore (1 MiB) y el guardado en el servidor falla en
     silencio — el cambio se ve en la pantalla actual pero, al recargar o
     entrar desde otro dispositivo, reaparece el logo anterior porque nunca
     llegó a guardarse. Redimensionar aquí evita ese problema de raíz. */
  function redimensionarImagen(file, maxDim) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onerror = reject;
      reader.onload = function (ev) {
        var img = new Image();
        img.onerror = reject;
        img.onload = function () {
          var w = img.width, h = img.height;
          var scale = Math.min(1, maxDim / Math.max(w, h));
          var canvas = document.createElement("canvas");
          canvas.width = Math.round(w * scale);
          canvas.height = Math.round(h * scale);
          var ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL("image/png"));
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  /* Igual que redimensionarImagen, pero para un logo que YA está guardado
     como data URL (no un File recién elegido) — se usa al guardar
     Configuración para "sanar" de una vez cualquier logo viejo que se haya
     quedado sin comprimir de una versión anterior del formulario. Sin
     esto, un logo pesado quedaba pesado para siempre: cada guardado
     posterior de Configuración (aunque fuera para cambiar cualquier otro
     campo, sin tocar el logo) volvía a mandarlo tal cual y podía superar
     el límite de 1 MiB por documento de Firestore, tumbando el guardado
     completo sin ningún aviso. Si el dataURL ya es liviano, esto no le
     cambia nada visible (mismo PNG, mismo tamaño en pantalla). */
  function recomprimirDataUrlSiHaceFalta(dataUrl, maxDim, maxBytesAprox) {
    if (!dataUrl) return Promise.resolve(dataUrl);
    // Un caracter en base64 representa ~0.75 bytes reales — cálculo rápido
    // sin decodificar todo el string, solo para decidir si vale la pena
    // recomprimir (evita el trabajo de canvas para logos que ya están bien).
    if (dataUrl.length * 0.75 <= maxBytesAprox) return Promise.resolve(dataUrl);
    return new Promise(function (resolve) {
      var img = new Image();
      img.onerror = function () { resolve(dataUrl); }; // si no se puede procesar, se deja tal cual (mejor que romper el guardado)
      img.onload = function () {
        var w = img.width, h = img.height;
        var scale = Math.min(1, maxDim / Math.max(w, h));
        var canvas = document.createElement("canvas");
        canvas.width = Math.round(w * scale);
        canvas.height = Math.round(h * scale);
        var ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/png"));
      };
      img.src = dataUrl;
    });
  }

  /* Para FOTOS (no logos): a diferencia de redimensionarImagen (PNG, sin
     pérdida — pensado para un logo con transparencia, que debe quedar
     nítido y pesa poco porque es simple), una foto real de celular tiene
     mucho detalle y como PNG puede pesar varios cientos de KB incluso ya
     redimensionada. El sitio público (demoSitioWeb) puede terminar
     guardando dos fotos de un mismo laboratorio en el mismo documento de
     Firestore (límite de 1 MiB), así que aquí se exporta como JPEG con
     compresión — se ve prácticamente igual para una foto de laboratorio/
     equipo, pero pesa una fracción. */
  function redimensionarFoto(file, maxDim, calidad) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onerror = reject;
      reader.onload = function (ev) {
        var img = new Image();
        img.onerror = reject;
        img.onload = function () {
          var w = img.width, h = img.height;
          var scale = Math.min(1, maxDim / Math.max(w, h));
          var canvas = document.createElement("canvas");
          canvas.width = Math.round(w * scale);
          canvas.height = Math.round(h * scale);
          var ctx = canvas.getContext("2d");
          // Fondo blanco antes de dibujar: JPEG no tiene canal alfa, así
          // que una foto con transparencia (ej. PNG exportado de un
          // diseño) se vería con fondo negro sin esto.
          ctx.fillStyle = "#fff";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL("image/jpeg", calidad || 0.78));
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  /* "Súper Caja" — componente de pago con varias monedas y métodos en una
     sola transacción. Nació para laboratorios de Venezuela donde el
     cliente paga una misma orden combinando bolívares + dólares + pesos
     colombianos + varios métodos de pago (ver tenant.monedasCaja en
     catalog.js), pero sirve igual para cualquier laboratorio que solo
     tenga su moneda base: en ese caso simplemente no muestra el selector
     de moneda y queda como varias líneas de MÉTODO + monto, útil cuando
     el cliente paga, por ejemplo, una parte en efectivo y otra con
     tarjeta. Reemplaza el campo único "Monto Recibido" + "Método de Pago"
     en abrirReciboOrden/abrirAgregarAbono (views-orders.js) — y por lo
     tanto también en Caja, que reutiliza esas mismas funciones.

     htmlPagoMultiMoneda(idPrefix) -> el HTML a insertar en el modal.
     wirePagoMultiMoneda(idPrefix, opts) -> lo conecta y devuelve un
     controlador { obtenerResultado(), refrescar() }.

     opts: {
       tenant,
       metodosHtml: string de <option> (la misma lista que ya usa
         opcionesMetodoPagoHtml en views-orders.js, para que la Súper Caja
         respete siempre las mismas reglas de métodos disponibles),
       montoObjetivoBase: function() -> number (lo que hace falta cobrar en
         la moneda base, SIN el recargo Cashea — se pide como función y no
         como número fijo porque puede cambiar si el usuario edita algo
         mientras la Súper Caja ya está abierta, ej. el recargo),
       pctRecargoCashea: number (0 si no aplica),
       montoInicial: number (prellena la primera línea, en la moneda base
         — mismo comportamiento de siempre del campo único),
       fmtMonto: function(number) -> string (formato de moneda del
         laboratorio; si no se pasa, usa un formato genérico),
       onChange: function() (se llama cada vez que algo cambia, para que
         quien abrió el modal pueda, por ejemplo, habilitar/deshabilitar
         su botón de confirmar según corresponda)
     }

     obtenerResultado() devuelve:
       { montoRecibidoBase: lo que de verdad entregó el cliente en total
           (convertido a la moneda base),
         montoAplicadoBase: lo mismo pero topado al monto que se le debe —
           ESTO es lo que hay que guardar como pago.monto/abono.monto,
           nunca montoRecibidoBase (un pago de más es vuelto a entregar,
           no un abono de más),
         vueltoBase: cuánto hay que devolverle en efectivo (0 si no sobró),
         faltaBase: cuánto sigue faltando (0 si ya completó o pagó de más),
         metodoPago: el código de método a guardar — el único usado si
           todas las líneas con monto comparten el mismo, o "mixto" si se
           usó más de uno,
         detalle: arreglo [{moneda, metodoPago, monto, montoBase}] de cada
           línea con monto > 0 — para guardar en pago.detalleMultiMoneda /
           abono.detalleMultiMoneda y poder mostrarlo después,
         casheaRecargoPorcentaje, casheaRecargoValor: igual que siempre,
           calculados sobre montoObjetivoBase() (nunca sobre lo editado a
           mano), solo que ahora detectan Cashea en cualquier línea, no
           solo en un selector único. } */
  // Delegado a BIO_CATALOG.monedasPagoEfectivas (catalog.js) — se dejó esta
  // función envoltorio para no tener que tocar cada llamada ya existente
  // en este archivo, pero la lista en sí vive en un solo lugar, para que
  // Nueva Orden, Caja y la Súper Caja siempre muestren exactamente las
  // mismas monedas, sin poder desincronizarse entre pantallas.
  function monedasDisponiblesPago(tenant) {
    return global.BIO_CATALOG.monedasPagoEfectivas(tenant);
  }
  function htmlPagoMultiMoneda(idPrefix) {
    return '<div id="' + idPrefix + '-filas"></div>' +
      '<button type="button" class="btn btn-outline btn-sm" id="' + idPrefix + '-agregar" style="margin-top:4px">' + icon("plus") + " Agregar otra moneda o método</button>" +
      '<div id="' + idPrefix + '-resumen" style="margin-top:10px"></div>';
  }
  function wirePagoMultiMoneda(idPrefix, opts) {
    var C = global.BIO_CATALOG;
    var tenant = opts.tenant;
    var monedas = monedasDisponiblesPago(tenant);
    var monedaBaseCod = C.monedaBaseLabel(tenant);
    var varias = monedas.length > 1;
    var pct = opts.pctRecargoCashea || 0;
    var fmtMonto = opts.fmtMonto || function (n) { return "$" + (n || 0).toLocaleString("es-CO", { maximumFractionDigits: 2 }); };
    var filasEl = document.getElementById(idPrefix + "-filas");
    var resumenEl = document.getElementById(idPrefix + "-resumen");
    var seq = 0;
    var filas = [{ id: seq++, moneda: monedaBaseCod, metodo: "", monto: opts.montoInicial || 0 }];

    function montoBaseDe(fila) {
      if (fila.moneda === monedaBaseCod) return fila.monto || 0;
      var moneda = monedas.filter(function (m) { return m.codigo === fila.moneda; })[0];
      var v = moneda ? C.convertirMonedaCajaABase(tenant, moneda, fila.monto || 0) : null;
      return v === null || isNaN(v) ? 0 : v;
    }
    function usaCashea() { return filas.some(function (f) { return f.metodo === "cashea" && f.monto > 0; }); }
    function recargoActual() {
      return (pct > 0 && usaCashea()) ? Math.round(opts.montoObjetivoBase() * pct / 100) : 0;
    }
    function objetivoConRecargo() { return opts.montoObjetivoBase() + recargoActual(); }
    function totalRecibidoBase() { return filas.reduce(function (a, f) { return a + montoBaseDe(f); }, 0); }

    function render() {
      filasEl.innerHTML = filas.map(function (f, i) {
        return '<div class="flex gap-2 wrap" style="align-items:end;margin-bottom:6px" data-fila="' + f.id + '">' +
          (varias ? '<div class="field" style="flex:1 1 90px"><label>' + (i === 0 ? "Moneda" : "") + '</label><select data-f-moneda>' +
            monedas.map(function (m) { return '<option value="' + esc(m.codigo) + '">' + esc(m.codigo) + "</option>"; }).join("") +
            "</select></div>" : "") +
          '<div class="field" style="flex:1 1 160px"><label>' + (i === 0 ? "Método" : "") + '</label><select data-f-metodo>' + opts.metodosHtml + "</select></div>" +
          '<div class="field" style="flex:1 1 140px"><label>' + (i === 0 ? "Monto recibido" : "") + '</label><input type="text" inputmode="decimal" data-f-monto value="' + (f.monto || "") + '" placeholder="0"/></div>' +
          (filas.length > 1 ? '<button type="button" class="btn btn-ghost btn-sm" data-f-quitar title="Quitar esta línea" style="flex:0 0 auto">' + icon("x") + "</button>" : "") +
          "</div>";
      }).join("");
      filas.forEach(function (f) {
        var row = filasEl.querySelector('[data-fila="' + f.id + '"]');
        var selMoneda = row.querySelector("[data-f-moneda]");
        if (selMoneda) { selMoneda.value = f.moneda; selMoneda.addEventListener("change", function (e) { f.moneda = e.target.value; renderResumen(); }); }
        var selMetodo = row.querySelector("[data-f-metodo]");
        selMetodo.value = f.metodo || selMetodo.options[0].value;
        f.metodo = selMetodo.value;
        selMetodo.addEventListener("change", function (e) { f.metodo = e.target.value; renderResumen(); });
        row.querySelector("[data-f-monto]").addEventListener("input", function (e) { f.monto = parseMonto(e.target.value); renderResumen(); });
        var btnQuitar = row.querySelector("[data-f-quitar]");
        if (btnQuitar) btnQuitar.addEventListener("click", function () { filas = filas.filter(function (x) { return x.id !== f.id; }); render(); });
      });
      renderResumen();
    }
    // Convierte un monto en la moneda base (ej. la diferencia que falta o
    // que sobra) a CADA una de las monedas disponibles, con la tasa del
    // día — así el cajero ve de un vistazo en qué moneda puede completar
    // el pago o en cuál puede devolver el vuelto, sin tener que sacar
    // cuentas él mismo.
    function desgloseEnTodasMonedas(montoBase) {
      return monedas.map(function (m) {
        var v = m.codigo === monedaBaseCod ? montoBase : C.convertirBaseAMonedaCaja(tenant, m, montoBase);
        return (v === null || v === undefined || isNaN(v)) ? null : { codigo: m.codigo, valor: v };
      }).filter(Boolean);
    }
    // Monto en la moneda base, SOLO el número (sin el equivalente en otras
    // monedas pegado al lado) — para que cada cifra del resumen quede en su
    // propia línea y el cajero no tenga que leer una frase larga para
    // encontrar el total.
    function fmtBaseSolo(n) {
      n = n || 0;
      var dec = Math.round(n) === n ? 0 : 2;
      return "$" + n.toLocaleString("es-CO", { minimumFractionDigits: dec, maximumFractionDigits: 2 });
    }
    // El equivalente en las OTRAS monedas (sin la base, que ya se ve en
    // fmtBaseSolo) como una sola línea aparte, pequeña y debajo del total.
    function equivalentesTexto(montoBase) {
      if (monedas.length <= 1) return "";
      var partes = monedas.filter(function (m) { return m.codigo !== monedaBaseCod; }).map(function (m) {
        var v = C.convertirBaseAMonedaCaja(tenant, m, montoBase || 0);
        return (v === null || v === undefined || isNaN(v)) ? null : (m.codigo + " " + v.toLocaleString("es-CO", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
      }).filter(Boolean);
      return partes.length ? "≈ " + partes.join("   ·   ") : "";
    }
    // El desglose de "falta"/"sobra" en cada moneda, como tarjetas (chips)
    // fáciles de leer de un vistazo, en vez de una frase larga en texto
    // corrido — es la parte que de verdad usa el cajero para saber qué
    // cobrar o qué devolver, así que debe ser lo más fácil de ver de todo
    // el resumen.
    function htmlDesglose(montoBase, etiqueta) {
      if (monedas.length <= 1 || montoBase <= 0.009) return "";
      var chips = desgloseEnTodasMonedas(montoBase).map(function (d) {
        return '<span style="display:inline-flex;align-items:baseline;gap:5px;background:#fff;border:1px solid var(--border,#e2e8f0);border-radius:8px;padding:5px 11px">' +
          '<span class="text-muted" style="font-size:10.5px;font-weight:700;letter-spacing:.03em">' + esc(d.codigo) + "</span>" +
          '<span style="font-weight:700;font-size:13.5px">' + d.valor.toLocaleString("es-CO", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + "</span>" +
          "</span>";
      }).join("");
      return '<div class="text-muted" style="font-size:12px;margin-top:10px">' + etiqueta + "</div>" +
        '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px">' + chips + "</div>";
    }
    function renderResumen() {
      var recibido = totalRecibidoBase();
      var objetivo = objetivoConRecargo();
      var dif = Math.round((recibido - objetivo) * 100) / 100;
      var recargo = recargoActual();
      var notaRecargo = recargo > 0 ? ('<div class="text-muted" style="font-size:12px;margin-top:10px">Incluye recargo Cashea: +' + fmtBaseSolo(recargo) + ".</div>") : "";
      var estadoTexto, estadoColor, estadoFondo, estadoBorde, desglose = "", notaAplicado = "";
      if (recibido <= 0) {
        estadoTexto = "Escribe cuánto pagó realmente."; estadoColor = "#b91c1c"; estadoFondo = "#fef2f2"; estadoBorde = "#fecaca";
      } else if (dif < -0.009) {
        estadoTexto = "⚠️ Falta " + fmtBaseSolo(Math.abs(dif)); estadoColor = "#b91c1c"; estadoFondo = "#fef2f2"; estadoBorde = "#fecaca";
        desglose = htmlDesglose(Math.abs(dif), "Puede cobrar el faltante en cualquiera de estas monedas:");
      } else if (dif > 0.009) {
        estadoTexto = "💰 Sobra " + fmtBaseSolo(dif) + " — entregar de vuelto"; estadoColor = "#92400e"; estadoFondo = "#fffbeb"; estadoBorde = "#fde68a";
        desglose = htmlDesglose(dif, "Puede entregar el vuelto en cualquiera de estas monedas:");
        // El vuelto NUNCA se suma a lo que de verdad queda abonado a la
        // orden (ver montoAplicadoBase = Math.min(recibido, objetivo) en
        // obtenerResultado) — esta nota lo deja explícito en pantalla para
        // que el cajero nunca dude si el "Total recibido" de arriba (que SÍ
        // incluye el vuelto) es lo que se registra como pago.
        notaAplicado = '<div style="margin-top:10px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:8px 12px;font-size:12.5px;color:#166534">' +
          "✅ A la orden solo se le abona " + fmtBaseSolo(objetivo) + " — el vuelto no hace parte del pago." +
          "</div>";
      } else {
        estadoTexto = "✓ Pago exacto"; estadoColor = "#15803d"; estadoFondo = "#f0fdf4"; estadoBorde = "#bbf7d0";
      }
      var tasas = monedas.filter(function (m) { return m.codigo !== monedaBaseCod; }).map(function (m) {
        var equivUno = C.convertirBaseAMonedaCaja(tenant, m, 1);
        return equivUno ? ("1 " + monedaBaseCod + " ≈ " + equivUno.toLocaleString("es-CO", { maximumFractionDigits: 4 }) + " " + m.codigo) : "";
      }).filter(Boolean).join("   ·   ");
      var equivObjetivo = equivalentesTexto(objetivo);
      var equivRecibido = equivalentesTexto(recibido);
      // Dos "casillas" lado a lado (mismo lenguaje visual de las tarjetas
      // KPI que ya se usa en Caja: número grande + etiqueta chica en
      // mayúsculas) para que "cuánto se debe" y "cuánto entregó" se vean
      // de un vistazo, cada uno en su propio recuadro — en vez de dos
      // líneas de texto corrido fáciles de confundir entre sí.
      function casilla(etiqueta, valor, equiv) {
        return '<div style="background:#fff;border:1px solid var(--border,#e2e8f0);border-radius:10px;padding:10px 12px;flex:1 1 0;min-width:0">' +
          '<div class="text-muted" style="font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:.04em">' + etiqueta + "</div>" +
          '<div style="font-size:19px;font-weight:800;margin-top:3px;white-space:nowrap">' + valor + "</div>" +
          (equiv ? '<div class="text-muted" style="font-size:10.5px;margin-top:2px">' + esc(equiv) + "</div>" : "") +
          "</div>";
      }
      resumenEl.innerHTML =
        '<div style="background:var(--surface-2);border-radius:12px;padding:14px">' +
        '<div style="display:flex;gap:10px">' +
        casilla("Total a Cobrar", fmtBaseSolo(objetivo), equivObjetivo) +
        casilla("Total Recibido", fmtBaseSolo(recibido), equivRecibido) +
        "</div>" +
        '<div style="margin-top:10px;background:' + estadoFondo + ";border:1px solid " + estadoBorde + ';border-radius:10px;padding:12px 14px">' +
        '<div style="font-weight:800;font-size:16.5px;color:' + estadoColor + '">' + estadoTexto + "</div>" +
        desglose +
        notaAplicado +
        "</div>" +
        notaRecargo +
        (tasas ? '<div class="text-muted" style="font-size:11px;margin-top:10px;padding-top:8px;border-top:1px dashed var(--border,#e2e8f0)">Tasa del día: ' + esc(tasas) + "</div>" : "") +
        "</div>";
      if (opts.onChange) opts.onChange({ recibidoBase: recibido, objetivoBase: objetivo });
    }
    document.getElementById(idPrefix + "-agregar").addEventListener("click", function () {
      filas.push({ id: seq++, moneda: monedaBaseCod, metodo: "", monto: 0 });
      render();
    });
    render();

    function obtenerResultado() {
      var detalle = filas.filter(function (f) { return f.monto > 0; }).map(function (f) { return { moneda: f.moneda, metodoPago: f.metodo, monto: f.monto, montoBase: montoBaseDe(f) }; });
      var recibido = totalRecibidoBase();
      var objetivo = objetivoConRecargo();
      var aplicado = Math.min(recibido, objetivo);
      var metodosUsados = detalle.reduce(function (a, d) { a[d.metodoPago] = true; return a; }, {});
      var metodos = Object.keys(metodosUsados);
      var recargo = recargoActual();
      return {
        montoRecibidoBase: recibido,
        montoAplicadoBase: aplicado,
        vueltoBase: Math.max(0, Math.round((recibido - objetivo) * 100) / 100),
        faltaBase: Math.max(0, Math.round((objetivo - recibido) * 100) / 100),
        metodoPago: metodos.length === 1 ? metodos[0] : (metodos.length > 1 ? "mixto" : ""),
        detalle: detalle,
        casheaRecargoPorcentaje: recargo > 0 ? pct : 0,
        casheaRecargoValor: recargo
      };
    }
    return { obtenerResultado: obtenerResultado, refrescar: renderResumen };
  }

  global.BIO_UI = {
    icon: icon, esc: esc, toast: toast, openModal: openModal, closeModal: closeModal,
    calcEdad: calcEdad, edadTexto: edadTexto, fmtFecha: fmtFecha, fmtFechaCorta: fmtFechaCorta, nombreCompleto: nombreCompleto,
    applyTenantTheme: applyTenantTheme, resetTheme: resetTheme, contrastColor: contrastColor, dataUrlToBlob: dataUrlToBlob, openDataUrlInNewTab: openDataUrlInNewTab,
    downloadBytes: downloadBytes, normalizar: normalizar, emailLinks: emailLinks,
    emailProviderButtonsHtml: emailProviderButtonsHtml, wireEmailProviderButtons: wireEmailProviderButtons,
    redimensionarImagen: redimensionarImagen, recomprimirDataUrlSiHaceFalta: recomprimirDataUrlSiHaceFalta, redimensionarFoto: redimensionarFoto,
    indicativoPais: indicativoPais, numeroWhatsapp: numeroWhatsapp,
    soportaCompartirArchivos: soportaCompartirArchivos, compartirPDF: compartirPDF, botonCompartirPDFHtml: botonCompartirPDFHtml,
    parseMonto: parseMonto, passwordToggleBtnHtml: passwordToggleBtnHtml,
    telefonoInputHtml: telefonoInputHtml, leerTelefonoCompuesto: leerTelefonoCompuesto, parsearTelefono: parsearTelefono,
    htmlPagoMultiMoneda: htmlPagoMultiMoneda, wirePagoMultiMoneda: wirePagoMultiMoneda
  };
})(window);
