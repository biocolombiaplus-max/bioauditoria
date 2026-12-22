/* BIOsoft — Planes comerciales, precios y links de pago (fuente única).
   Usado por el landing (index.html), activar.html, los contratos y la
   Propuesta Comercial del CRM (app.html). */
(function (global) {
  "use strict";

  var IMPLEMENTACION = { cop: 380000, copFmt: "380.000", usd: 120, cuotaCop: 190000, cuotaCopFmt: "190.000", cuotaUsd: 60 };

  /* Conexión de equipos (interfaz con analizadores, ej. hematología,
     química) — PAGO ÚNICO por equipo conectado, cobrado solo el mes en que
     se conecta ese equipo; nunca se vuelve a cobrar por él después (NO es
     una cuota mensual recurrente). La oferta de lanzamiento (ver
     PROMOCION_LANZAMIENTO abajo) regala además los primeros equipos al
     activarse. */
  var INTERFAZ_EQUIPOS = { costoPorEquipoUsd: 15, costoPorEquipoCop: 40000, costoPorEquipoCopFmt: "40.000", pagoUnico: true,
    descripcionCobro: "Pago único por equipo — se cobra solo el primer mes en que se conecta ese equipo; después no se vuelve a cobrar por él." };

  /* Política de precios vigente (agosto 2026): los 4 planes incluyen
     EXACTAMENTE lo mismo — todos los módulos, con inteligencia artificial
     incluida, pacientes y órdenes sin ningún tope, soporte postventa 24/7 —
     la única diferencia entre uno y otro es cuántos usuarios pueden usar el
     sistema al mismo tiempo. Un solo array: lo usan la landing pública, el
     formulario de autoactivación, los contratos y la Propuesta Comercial,
     así todos muestran siempre lo mismo. */
  var ITEMS_COMUNES = [
    "Pacientes y órdenes de laboratorio sin ningún límite ni tope",
    "Módulos con inteligencia artificial integrados",
    "Resultados, validación y trazabilidad clínica completa",
    "Firma digital de cada bacteriólogo(a) / bioanalista",
    "Informes en PDF 100% personalizados con tu marca",
    "Envío automático de resultados por correo y WhatsApp",
    "Hojas de trabajo diarias y stickers de rotulado de muestras",
    "Gestión de exámenes remitidos a otros laboratorios",
    "Valores de referencia personalizables por examen",
    "Cotizador, control de calidad y marketing digital",
    "Trazabilidad y auditoría avanzada de todo el laboratorio",
    "Soporte postventa las 24 horas, todos los días"
  ];

  var PLANES = [
    { id: "individual", nombre: "Individual", usuarios: "1 usuario simultáneo", limiteUsuarios: 1, precio: 120000, precioFmt: "120.000", usd: 45, destacado: false,
      wompiLink: "https://checkout.wompi.co/l/ZrQT4t", interfazEquiposIncluida: false, items: ITEMS_COMUNES },
    { id: "equipo", nombre: "Equipo", usuarios: "2 a 5 usuarios simultáneos", limiteUsuarios: 5, precio: 180000, precioFmt: "180.000", usd: 60, destacado: true,
      wompiLink: "https://checkout.wompi.co/l/HZZJ7T", interfazEquiposIncluida: false, items: ITEMS_COMUNES },
    { id: "avanzado", nombre: "Avanzado", usuarios: "6 a 10 usuarios simultáneos", limiteUsuarios: 10, precio: 250000, precioFmt: "250.000", usd: 80, destacado: false,
      wompiLink: "https://checkout.wompi.co/l/eEh3KM", interfazEquiposIncluida: false, items: ITEMS_COMUNES },
    // NOTA: aún no tengo un link de pago Wompi real para este plan nuevo
    // (los otros 3 reutilizan los links existentes porque coinciden
    // exactamente en precio con los planes anteriores) — wompiLink queda
    // vacío hasta que me pases el link real; mientras tanto el botón de
    // pago directo de este plan en la landing simplemente no aparece.
    // limiteUsuarios se deja en null (sin tope técnico real) a propósito
    // aunque la etiqueta diga "11 a 20": es la franja de precio que se
    // vende en la landing, pero un laboratorio con más de 20 usuarios que
    // de todas formas cae aquí no debe quedar bloqueado por el sistema —
    // ver "más de 20 usuarios" en index.html, que sigue ofreciéndose a la
    // medida por WhatsApp para el caso de varias sedes.
    // "extra" es un beneficio EXCLUSIVO de este plan (no se mezcla con
    // ITEMS_COMUNES, que es idéntico en los 4 planes) — se muestra en la
    // landing y en activar.html con una insignia dorada distinta, para que
    // se note como el único plan que lo incluye.
    { id: "corporativo", nombre: "Corporativo", usuarios: "11 a 20 usuarios simultáneos", limiteUsuarios: null, precio: 320000, precioFmt: "320.000", usd: 99, destacado: false,
      wompiLink: "", interfazEquiposIncluida: false, items: ITEMS_COMUNES,
      extra: ["🎁 GRATIS: página web propia con consulta de resultados en línea, 24/7"] }
  ];

  /* Servicios adicionales (negocio nuevo de BIOMarketing, aparte del
     software): opcionales, se activan uno por uno al armar una Propuesta o
     Cotización desde el CRM (ver views-crm.js). "precio"/"usd" son solo una
     SUGERENCIA de partida — el superadmin puede escribir el valor que de
     verdad se negoció con cada laboratorio antes de generar el documento. */
  var SERVICIOS_ADICIONALES = [
    { id: "pagina_web", nombre: "Página Web Profesional", descripcion: "Sitio web propio del laboratorio, con tu marca, servicios y ubicación.", precio: 150000, precioFmt: "150.000", usd: 40 },
    { id: "whatsapp_ia", nombre: "Automatización de WhatsApp con IA", descripcion: "Un asistente con IA responde, agenda y hace seguimiento a tus pacientes por WhatsApp, las 24 horas.", precio: 200000, precioFmt: "200.000", usd: 55 },
    { id: "redes_sociales", nombre: "Manejo de Redes Sociales", descripcion: "Gestión y publicación de contenido en las redes sociales de tu laboratorio.", precio: 250000, precioFmt: "250.000", usd: 70 }
  ];
  function servicioAdicionalPorId(id) { return SERVICIOS_ADICIONALES.filter(function (s) { return s.id === id; })[0]; }

  // Oferta de lanzamiento vigente: se regala al activarse hoy, sin importar
  // el plan elegido — no es una diferencia entre planes, es una promoción
  // sobre TODOS ellos por igual.
  var PROMOCION_LANZAMIENTO = {
    implementacionUsd: IMPLEMENTACION.usd,
    equiposGratis: 5,
    costoPorEquipoUsd: INTERFAZ_EQUIPOS.costoPorEquipoUsd
  };

  // Oferta de pago anual: un año completo de BIOsoft pagado de una sola
  // vez, muy por debajo de la mensualidad normal de cualquiera de los 4
  // planes — pensada como gancho puntual de campaña/reenganche (ver
  // "Generar Propuesta Comercial" en el CRM). Los 365 días de cobertura se
  // cuentan desde que el laboratorio registra su PRIMER paciente real, no
  // desde que activa la cuenta, para que configurarlo todo a su gusto
  // antes de arrancar nunca le reste días ya pagados. A partir del segundo
  // año el cliente elige libremente seguir anual o pasar a mes a mes.
  var OFERTA_ANUAL = { usd: 180, usdMensualEquivalente: 15, diasCobertura: 365 };

  function porId(id) { return PLANES.filter(function (p) { return p.id === id; })[0]; }

  /* Si a ESTE laboratorio en particular se le cobra por cada equipo que
     conecte. Por defecto sigue lo que diga su Plan (interfazEquiposIncluida),
     pero el superadmin puede forzar una excepción puntual por laboratorio
     (tenant.cobroEquiposModo: "cobrar" | "no_cobrar" | "" / null = usar el
     plan) — ver "Plan de [Laboratorio]" en Laboratorios Cliente, porque a
     algunos laboratorios se les cobra y a otros no, sin importar su plan. */
  function cobraPorEquipos(tenant) {
    if (!tenant) return false;
    if (tenant.cobroEquiposModo === "cobrar") return true;
    if (tenant.cobroEquiposModo === "no_cobrar") return false;
    var plan = porId(tenant.planId);
    return !(plan && plan.interfazEquiposIncluida);
  }

  // ---------------------------------------------------------------------
  // Estado de cuenta de cada laboratorio cliente (para el panel de socios).
  // "suspendido" es un interruptor manual del superadmin (bloquea el acceso
  // del laboratorio). Los demás estados se calculan solos a partir de
  // fechaProximoPago, comparada contra hoy.
  // ---------------------------------------------------------------------
  var DIAS_AVISO_VENCIMIENTO = 5;

  // Prueba gratis: el cliente prospecto usa BIOsoft con sus propios datos
  // reales por unos días, sin pagar ni elegir plan todavía — pensada para
  // generar confianza antes de la decisión de compra.
  var DIAS_PRUEBA_GRATIS = 3;

  var ESTADOS_CUENTA = {
    activo: { label: "Al día", badge: "badge-validado" },
    por_vencer: { label: "Por vencer", badge: "badge-pendiente" },
    vencido: { label: "Vencido", badge: "badge-urgente" },
    suspendido: { label: "Suspendido", badge: "badge-suspendido" },
    sin_fecha: { label: "Sin fecha de pago", badge: "badge-rutina" },
    en_prueba: { label: "Prueba gratis", badge: "badge-pendiente" },
    prueba_vencida: { label: "Prueba vencida", badge: "badge-urgente" }
  };

  function estadoCuenta(tenant) {
    if (!tenant) return "sin_fecha";
    if (tenant.suspendido) return "suspendido";
    if (tenant.esPruebaGratis) {
      if (!tenant.fechaFinPrueba) return "sin_fecha";
      return diasRestantes(tenant.fechaFinPrueba) < 0 ? "prueba_vencida" : "en_prueba";
    }
    if (!tenant.fechaProximoPago) return "sin_fecha";
    var diffDias = diasRestantes(tenant.fechaProximoPago);
    if (diffDias < 0) return "vencido";
    if (diffDias <= DIAS_AVISO_VENCIMIENTO) return "por_vencer";
    return "activo";
  }

  /* Días de diferencia entre hoy y una fecha "YYYY-MM-DD" — negativo si esa
     fecha ya pasó. Usada tanto por estadoCuenta() como por la pantalla de
     fin de prueba y el badge de "X días restantes" en el panel de socios. */
  function diasRestantes(fechaISO) {
    var hoy = new Date(); hoy.setHours(0, 0, 0, 0);
    var corte = new Date(fechaISO + "T00:00:00");
    return Math.round((corte - hoy) / 86400000);
  }

  /* Próxima fecha de corte tras registrar un pago — pensada para el caso
     real y frecuente de laboratorios que NO pagan el mismo día del corte
     (pagan unos días, o incluso varios ciclos, tarde). En vez de sumarle
     el ciclo a la fecha en que pagó (lo que iría corriendo el día de corte
     cada vez que alguien paga tarde, hasta perder el "ancla" original),
     se sigue sumando el ciclo desde la ÚLTIMA fecha de corte conocida,
     ciclo por ciclo, hasta llegar a una fecha futura — así el día de corte
     del laboratorio se mantiene siempre el mismo (ej. "siempre el 5"), sin
     importar cuántos días o ciclos de atraso traiga. */
  function proximaFechaCobroTrasPago(tenant, fechaPagoISO) {
    var ciclo = Math.max(1, (tenant && tenant.cicloCobroDias) || 30);
    var fechaPago = fechaPagoISO ? fechaPagoISO.slice(0, 10) : new Date().toISOString().slice(0, 10);
    var ancla = new Date(((tenant && tenant.fechaProximoPago) || fechaPago) + "T00:00:00");
    // OJO: el límite se basa SOLO en la fecha en que el cliente pagó, nunca
    // en "hoy" — este campo existe justo para registrar en el sistema, días
    // o semanas después, un pago que ya ocurrió en el pasado (bug real
    // reportado: cliente pagó el 13/nov a tiempo, pero como el superadmin
    // recién lo registró en el sistema semanas después, "hoy" empujaba el
    // resultado un ciclo entero de más — ej. a enero en vez de diciembre).
    var limite = new Date(fechaPago + "T00:00:00");
    var proxima = new Date(ancla.getTime());
    do {
      proxima.setDate(proxima.getDate() + ciclo);
    } while (proxima <= limite);
    return proxima.toISOString().slice(0, 10);
  }

  global.BIO_PLANES = {
    IMPLEMENTACION: IMPLEMENTACION, PLANES: PLANES, porId: porId,
    SERVICIOS_ADICIONALES: SERVICIOS_ADICIONALES, servicioAdicionalPorId: servicioAdicionalPorId,
    INTERFAZ_EQUIPOS: INTERFAZ_EQUIPOS, PROMOCION_LANZAMIENTO: PROMOCION_LANZAMIENTO, OFERTA_ANUAL: OFERTA_ANUAL, cobraPorEquipos: cobraPorEquipos,
    ESTADOS_CUENTA: ESTADOS_CUENTA, DIAS_AVISO_VENCIMIENTO: DIAS_AVISO_VENCIMIENTO, estadoCuenta: estadoCuenta,
    DIAS_PRUEBA_GRATIS: DIAS_PRUEBA_GRATIS, diasRestantes: diasRestantes,
    proximaFechaCobroTrasPago: proximaFechaCobroTrasPago
  };
})(window);
