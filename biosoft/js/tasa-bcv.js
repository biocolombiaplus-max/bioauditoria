/* BIOsoft — Actualización automática de la tasa de cambio oficial del
   Banco Central de Venezuela (BCV), para laboratorios de Venezuela que
   activaron "Actualizar automáticamente" en Cotizador → "Tu moneda y la
   tasa de cambio del día" (ver tenant.monedaAdicional.automatico).

   Se dispara UNA vez por sesión, justo al entrar a la aplicación (ver
   showApp() en router.js) — nunca más de una vez por día por laboratorio:
   si la tasa guardada ya es de hoy, no hace nada. NUNCA bloquea ni rompe
   nada si falla (sin internet, el servicio de terceros caído, una
   respuesta inesperada, etc.) — simplemente se queda con la última tasa
   conocida hasta que la próxima sesión (de cualquier usuario de ese
   laboratorio) lo vuelva a intentar.

   El BCV no publica una API propia de uso público — se usa dolarapi.com,
   un servicio gratuito, sin llave de acceso, ampliamente usado en la
   comunidad de desarrolladores de Venezuela, que replica la tasa OFICIAL
   que el BCV publica cada día hábil (nunca la tasa paralela/del mercado
   negro). El laboratorio puede desactivar esto cuando quiera y volver a
   digitar la tasa a mano desde el mismo lugar. */
(function (global) {
  "use strict";

  // El BCV también publica una tasa oficial del Euro, además del dólar —
  // mismo servicio (dolarapi.com), un endpoint distinto por moneda. Un
  // laboratorio que cargue sus precios en Euros (tenant.monedaBase ===
  // "EUR") necesita la tasa Bs/EUR, no la de Bs/USD — antes esta función
  // SIEMPRE traía la del dólar sin importar la moneda base, así que a un
  // laboratorio en Euros le guardaba (y mostraba) la tasa equivocada, sin
  // ningún aviso (bug real reportado).
  var URLS_TASA_BCV = {
    USD: "https://ve.dolarapi.com/v1/dolares/oficial",
    EUR: "https://ve.dolarapi.com/v1/euros/oficial"
  };
  var MONEDAS_DURAS = ["USD", "EUR"];

  function hoyISO() {
    var h = new Date();
    return h.getFullYear() + "-" + String(h.getMonth() + 1).padStart(2, "0") + "-" + String(h.getDate()).padStart(2, "0");
  }

  // Pide la tasa oficial BCV (bolívares por 1 unidad de "monedaExtranjera",
  // "USD" o "EUR" — "USD" si no se indica, para no cambiarle el
  // comportamiento a quien ya llamaba esto sin argumento) — rechaza la
  // promesa si la respuesta no trae un número usable, para que el
  // llamador nunca guarde "0" ni "NaN" como si fuera una tasa real.
  function obtenerTasaBCV(monedaExtranjera) {
    var url = URLS_TASA_BCV[monedaExtranjera] || URLS_TASA_BCV.USD;
    return fetch(url).then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.json();
    }).then(function (data) {
      var tasa = Number(data && (data.promedio || data.venta || data.compra));
      if (!tasa || !isFinite(tasa) || tasa <= 0) throw new Error("La respuesta del servicio de tasa no trajo un valor válido.");
      return tasa;
    });
  }

  // La moneda adicional siempre guarda la MISMA cifra que publica el BCV
  // (bolívares por 1 unidad de la moneda extranjera — ver el comentario de
  // convertirMonedaAdicional en catalog.js), pero su "codigo" debe ser la
  // moneda que NO sea la base del laboratorio: si el laboratorio tiene sus
  // precios en dólares o en euros, la adicional es VES; si los tiene en
  // bolívares, la adicional es la moneda extranjera que ya tenía elegida
  // (USD o EUR — si nunca eligió ninguna de las dos, cae a USD).
  function codigoAdicionalBCV(tenant) {
    var base = (tenant && tenant.monedaBase) || "USD";
    if (base !== "VES") return "VES";
    var actual = tenant && tenant.monedaAdicional && tenant.monedaAdicional.codigo;
    return actual === "EUR" ? "EUR" : "USD";
  }

  // La moneda EXTRANJERA (USD o EUR) cuya tasa hay que traer del BCV de
  // verdad: si el laboratorio tiene sus precios en bolívares, es la
  // adicional (ver codigoAdicionalBCV); si no, su propia moneda base ES
  // esa moneda extranjera. null si la moneda base no es ninguna de las dos
  // que el BCV publica (ej. COP) — ahí no hay nada que actualizar solo.
  function monedaExtranjeraBCV(tenant) {
    var base = (tenant && tenant.monedaBase) || "USD";
    var candidata = base === "VES" ? codigoAdicionalBCV(tenant) : base;
    return MONEDAS_DURAS.indexOf(candidata) !== -1 ? candidata : null;
  }

  function actualizarSiCorresponde() {
    try {
      var session = global.BIO_AUTH && global.BIO_AUTH.getSession();
      if (!session || session.rol === "superadmin" || session.rol === "aliado") return;
      var tenant = global.BIO_AUTH.currentTenant();
      if (!tenant || tenant.pais !== "VE") return;
      var moneda = tenant.monedaAdicional;
      if (!moneda || !moneda.automatico) return;
      if (moneda.fecha === hoyISO()) return; // ya está al día, no hay nada que hacer
      var monedaExtranjera = monedaExtranjeraBCV(tenant);
      if (!monedaExtranjera) return;
      obtenerTasaBCV(monedaExtranjera).then(function (tasa) {
        var nuevaMoneda = { codigo: codigoAdicionalBCV(tenant), tasa: tasa, fecha: hoyISO(), actualizada: new Date().toISOString(), automatico: true };
        tenant.monedaAdicional = nuevaMoneda;
        global.BIO_STORE.updateTenant(tenant.id, { monedaAdicional: nuevaMoneda });
      }).catch(function (err) {
        console.warn("BIOsoft: no se pudo actualizar la tasa BCV automáticamente ->", err);
      });
    } catch (err) {
      console.warn("BIOsoft: error inesperado al intentar actualizar la tasa BCV ->", err);
    }
  }

  global.BIO_TASA_BCV = {
    actualizarSiCorresponde: actualizarSiCorresponde, obtenerTasaBCV: obtenerTasaBCV,
    codigoAdicionalBCV: codigoAdicionalBCV, monedaExtranjeraBCV: monedaExtranjeraBCV
  };
})(window);
