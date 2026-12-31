/* BIOsoft — Aviso de vencimiento de pago: una tarjeta cálida, NUNCA
   bloqueante, que aparece arriba del contenido (debajo de la barra
   superior) cuando falta exactamente un día para la fecha de pago del
   laboratorio (tenant.fechaProximoPago) y, con otro tono (rojo, pero
   cerrable sin problema), cuando esa fecha ya pasó — caso real pedido:
   "que no genere incomodidad... algo muy pro, muy premium... que nos
   ayude a recuperar cartera fácilmente". Mockup aprobado por el cliente
   antes de publicar esta versión.

   Solo lo ve el Administrador de un laboratorio REAL (nunca el
   superadmin, nunca el entorno de Demo, nunca otros roles como cajero o
   bacteriólogo/a, que no gestionan el pago) — mismo criterio de
   audiencia que BIO_ANUNCIOS_PROMO. Es 100% informativo: jamás oculta
   botones, deshabilita módulos ni bloquea nada — esa es tarea aparte del
   "candado" de prueba gratis vencida (ver renderPantallaPruebaVencida en
   router.js), que es un caso totalmente distinto (cuenta nueva sin
   plan elegido todavía, no una mensualidad vencida).

   Se puede cerrar con la ✕ — al cerrarla desaparece por el resto del
   día (localStorage, por navegador); si al día siguiente la cuenta
   sigue en el mismo estado (vencida, por ejemplo, varios días seguidos),
   vuelve a aparecer, siempre breve y respetuosa — nunca deja de
   recordarlo mientras la deuda siga pendiente, pero tampoco insiste más
   de una vez por día. */
(function (global) {
  "use strict";

  function hoyISO() {
    var h = new Date();
    return h.getFullYear() + "-" + String(h.getMonth() + 1).padStart(2, "0") + "-" + String(h.getDate()).padStart(2, "0");
  }

  // Una clave de "ya lo cerró hoy" por laboratorio + estado, para que
  // cerrar el aviso de "por vencer" no oculte sin querer el de "vencido"
  // si la cuenta cambia de estado el mismo día (o viceversa).
  function storageKey(tenantId, estado) {
    return "biosoft_aviso_pago_" + tenantId + "_" + estado + "_" + hoyISO();
  }
  function yaCerradoHoy(tenantId, estado) {
    try { return localStorage.getItem(storageKey(tenantId, estado)) === "1"; } catch (e) { return false; }
  }
  function marcarCerradoHoy(tenantId, estado) {
    try { localStorage.setItem(storageKey(tenantId, estado), "1"); } catch (e) {}
  }

  // Mismo criterio de audiencia que BIO_ANUNCIOS_PROMO (ver
  // anuncios-promo.js): solo un Administrador de un laboratorio real
  // decide sobre el pago de la mensualidad — nadie más necesita verlo.
  function debeVerAviso(session) {
    return !!session && session.rol === "admin" && !!global.BIO_STORE && global.BIO_STORE.isRealMode();
  }

  function fmtFechaLarga(fechaISO) {
    try {
      var texto = new Date(fechaISO + "T00:00:00").toLocaleDateString("es-CO", { day: "numeric", month: "long" });
      return texto;
    } catch (e) { return fechaISO; }
  }

  // Mismo número de contacto genérico de BIOsoft que ya usa el anuncio
  // promocional (ver WA_BIOSOFT en anuncios-promo.js) y el Cotizador —
  // quien contesta es el equipo comercial de BIOsoft (nosotros), no el
  // laboratorio cliente, así que es intencional que NUNCA sea el
  // WhatsApp del propio laboratorio.
  var WA_BIOSOFT = "573505457420";
  function waLink(mensaje) { return "https://wa.me/" + WA_BIOSOFT + "?text=" + encodeURIComponent(mensaje); }

  function html(estado, info, tenant) {
    var U = global.BIO_UI;
    var cerrar = "data-aviso-pago-cerrar";
    if (estado === "por_vencer") {
      return (
        '<div class="aviso-pago aviso-pago-suave" role="status">' +
        '<div class="aviso-pago-icono">🙏</div>' +
        '<div class="aviso-pago-cuerpo">' +
        '<p class="aviso-pago-titulo">¡Gracias por confiar en BIOsoft!</p>' +
        '<p class="aviso-pago-texto">Mañana' + (info.fechaTexto ? ", <b>" + U.esc(info.fechaTexto) + "</b>," : "") + ' vence tu plan. Realiza tu pago para seguir disfrutando de todas las funciones sin interrupciones.</p>' +
        '<div class="aviso-pago-acciones">' +
        '<button type="button" class="aviso-pago-btn" ' + cerrar + '>Entendido</button>' +
        '<button type="button" class="aviso-pago-link" ' + cerrar + '>Ya realicé mi pago</button>' +
        "</div>" +
        "</div>" +
        '<button type="button" class="aviso-pago-cerrar" ' + cerrar + ' title="Cerrar">✕</button>' +
        "</div>"
      );
    }
    // vencido
    var msgWA = "Hola 👋, soy de " + (tenant.nombre || "mi laboratorio") + " y quiero ponerme al día con mi mensualidad de BIOsoft 🙌";
    return (
      '<div class="aviso-pago aviso-pago-vencido" role="status">' +
      '<div class="aviso-pago-icono">💳</div>' +
      '<div class="aviso-pago-cuerpo">' +
      '<p class="aviso-pago-titulo">Tu plan de BIOsoft está vencido</p>' +
      '<p class="aviso-pago-texto">Tu servicio sigue funcionando con total normalidad — este es solo un recordatorio para que te pongas al día cuando puedas. ¡Gracias por tu confianza!</p>' +
      (info.diasAtraso > 0 ? '<span class="aviso-pago-tag">' + info.diasAtraso + (info.diasAtraso === 1 ? " día" : " días") + " de atraso</span>" : "") +
      '<div class="aviso-pago-acciones">' +
      '<a class="aviso-pago-btn" href="' + waLink(msgWA) + '" target="_blank" rel="noopener">Ponerme al día</a>' +
      '<button type="button" class="aviso-pago-link" ' + cerrar + '>Ya realicé mi pago</button>' +
      "</div>" +
      "</div>" +
      '<button type="button" class="aviso-pago-cerrar" ' + cerrar + ' title="Cerrar">✕</button>' +
      "</div>"
    );
  }

  function estiloInyectado() {
    if (document.getElementById("aviso-pago-estilos")) return;
    var style = document.createElement("style");
    style.id = "aviso-pago-estilos";
    style.textContent =
      ".aviso-pago{position:relative;display:flex;gap:12px;align-items:flex-start;padding:14px 42px 14px 16px;margin:14px 20px 0;border-radius:12px;animation:aviso-pago-in .2s ease}" +
      "@keyframes aviso-pago-in{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:translateY(0)}}" +
      ".aviso-pago-icono{flex:none;width:34px;height:34px;border-radius:9px;display:flex;align-items:center;justify-content:center;font-size:16px}" +
      ".aviso-pago-cuerpo{flex:1;min-width:0}" +
      ".aviso-pago-titulo{margin:0 0 3px;font-weight:700;font-size:13.5px}" +
      ".aviso-pago-texto{margin:0;font-size:13px;line-height:1.5}" +
      ".aviso-pago-tag{display:inline-block;margin-top:7px;font-size:10.5px;font-weight:800;letter-spacing:.03em;text-transform:uppercase;padding:3px 10px;border-radius:999px}" +
      ".aviso-pago-cerrar{position:absolute;top:10px;right:10px;width:24px;height:24px;border-radius:50%;border:none;cursor:pointer;display:flex;align-items:center;justify-content:center;font-size:12px;background:rgba(15,23,42,.06);color:var(--text-muted)}" +
      ".aviso-pago-cerrar:hover{background:rgba(15,23,42,.12)}" +
      ".aviso-pago-suave{background:#eff6ff;border:1px solid #bfdbfe}" +
      ".aviso-pago-suave .aviso-pago-icono{background:linear-gradient(135deg,var(--info),#1d4ed8);color:#fff}" +
      ".aviso-pago-suave .aviso-pago-titulo{color:#1d4ed8}" +
      ".aviso-pago-suave .aviso-pago-texto{color:#1e3a5f}" +
      ".aviso-pago-vencido{background:#fef2f2;border:1px solid #fecaca}" +
      ".aviso-pago-vencido .aviso-pago-icono{background:linear-gradient(135deg,var(--danger),#b91c1c);color:#fff}" +
      ".aviso-pago-vencido .aviso-pago-titulo{color:#b91c1c}" +
      ".aviso-pago-vencido .aviso-pago-texto{color:#7f1d1d}" +
      ".aviso-pago-vencido .aviso-pago-tag{background:rgba(220,38,38,.12);color:#b91c1c}" +
      ".aviso-pago-acciones{display:flex;gap:10px;margin-top:10px;flex-wrap:wrap;align-items:center}" +
      ".aviso-pago-btn{font:inherit;font-weight:700;font-size:12.5px;cursor:pointer;border-radius:8px;padding:7px 14px;border:none;color:#fff;text-decoration:none;display:inline-block}" +
      ".aviso-pago-suave .aviso-pago-btn{background:var(--info)}" +
      ".aviso-pago-vencido .aviso-pago-btn{background:var(--danger)}" +
      ".aviso-pago-link{font:inherit;font-weight:700;font-size:12.5px;cursor:pointer;background:none;border:none;text-decoration:underline;padding:7px 2px}" +
      ".aviso-pago-suave .aviso-pago-link{color:#1d4ed8}" +
      ".aviso-pago-vencido .aviso-pago-link{color:#b91c1c}" +
      "@media (max-width:640px){.aviso-pago{margin:12px 12px 0}}";
    document.head.appendChild(style);
  }

  // Vuelve a calcular y pintar (o limpiar) el aviso — se llama al entrar
  // a la app y en cada cambio de ruta (barato: una resta de fechas), pero
  // solo toca el DOM si el estado a mostrar de verdad cambió, para no
  // perder la animación de entrada ni parpadear en cada clic del menú.
  var ultimoEstadoPintado = null;
  function actualizar() {
    var slot = document.getElementById("aviso-pago-slot");
    if (!slot) return;
    var session = global.BIO_AUTH ? global.BIO_AUTH.getSession() : null;
    var tenant = global.BIO_AUTH ? global.BIO_AUTH.currentTenant() : null;
    var estado = null, info = {};
    if (debeVerAviso(session) && tenant && global.BIO_PLANES) {
      var P = global.BIO_PLANES;
      var estadoCuenta = P.estadoCuenta(tenant);
      if (estadoCuenta === "vencido") {
        estado = "vencido";
        info.diasAtraso = tenant.fechaProximoPago ? Math.max(0, -P.diasRestantes(tenant.fechaProximoPago)) : 0;
      } else if (tenant.fechaProximoPago && P.diasRestantes(tenant.fechaProximoPago) === 1) {
        estado = "por_vencer";
        info.fechaTexto = fmtFechaLarga(tenant.fechaProximoPago);
      }
      if (estado && yaCerradoHoy(tenant.id, estado)) estado = null;
    }
    var clave = estado ? (tenant.id + ":" + estado) : null;
    if (clave === ultimoEstadoPintado) return;
    ultimoEstadoPintado = clave;
    if (!estado) { slot.innerHTML = ""; return; }
    estiloInyectado();
    slot.innerHTML = html(estado, info, tenant);
    slot.querySelectorAll("[data-aviso-pago-cerrar]").forEach(function (el) {
      el.addEventListener("click", function () {
        marcarCerradoHoy(tenant.id, estado);
        ultimoEstadoPintado = null;
        slot.innerHTML = "";
      });
    });
  }

  global.BIO_AVISO_PAGO = { actualizar: actualizar };
})(window);
