/* BIOsoft — Cotizador de exámenes: lista de precios (manual o por Excel),
   selección rápida de exámenes y envío de la cotización por WhatsApp o correo. */
(function () {
  "use strict";
  window.BIO_VIEWS = window.BIO_VIEWS || {};
  var U = BIO_UI, S = BIO_STORE, C = BIO_CATALOG;
  var WA_NUMBER_GENERICO = "573505457420";
  // Los de siempre MÁS los que el laboratorio haya agregado (ver "Métodos
  // de Pago" en Configuración → Operación, y C.metodosPagoEfectivos en
  // catalog.js) — misma fuente de verdad que usa el pago de una Orden (ver
  // metodosPagoDisponibles() en views-orders.js). El recargo (%) de Cashea
  // reutiliza tenant.casheaRecargoPorcentaje, configurado una sola vez.
  function pctRecargoCasheaCot(tenant) {
    return (tenant && tenant.pais === "VE" && tenant.casheaRecargoPorcentaje > 0) ? tenant.casheaRecargoPorcentaje : 0;
  }
  // Campo opcional de documento del cliente en Cotizador — se llama
  // "Cédula o NIT/RIF/..." según el país del laboratorio (reutiliza la
  // misma etiqueta que ya usa Convenios para su documento tributario), ya
  // que el cliente de una cotización puede ser tanto una persona natural
  // (cédula) como una empresa (razón social con NIT/RIF).
  function documentoClienteLabelCot(tenant) {
    return "Cédula o " + C.documentoTributarioLabel(tenant && tenant.pais) + " (opcional)";
  }
  function opcionesMetodoPagoCotHtml(tenant) {
    var pct = pctRecargoCasheaCot(tenant);
    return C.metodosPagoEfectivos(tenant).map(function (m) {
      return '<option value="' + m.codigo + '">' + U.esc(m.nombre + (m.codigo === "cashea" && pct > 0 ? " (+" + pct + "% de recargo)" : "")) + "</option>";
    }).join("");
  }

  function waLinkTo(numero, mensaje) {
    var n = (numero || "").replace(/\D/g, "");
    return "https://wa.me/" + (n || WA_NUMBER_GENERICO) + "?text=" + encodeURIComponent(mensaje);
  }
  function fmtMoneda(n) { return BIO_PDF_COTIZACION.fmtMoneda(n); }
  // "2026-11-09" (sin hora, lo que deja un <input type="date">) lo
  // interpreta JS como medianoche UTC — en Colombia/VE/EC/MX (todos detrás
  // de UTC) eso muestra el día anterior. Se ancla a medianoche LOCAL antes
  // de formatear (mismo arreglo que U.fmtFechaCorta en ui.js).
  function fmtFechaCorta(iso) {
    var isoAnclado = typeof iso === "string" && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso + "T00:00:00" : iso;
    return new Date(isoAnclado).toLocaleDateString("es-CO", { year: "numeric", month: "short", day: "numeric" });
  }

  // Exámenes de referencia propios de un laboratorio (ej. tarifas de un
  // laboratorio externo que el catálogo global de BIOsoft no incluye) se
  // agrupan en esta sección "virtual", que solo aparece cuando el laboratorio
  // tiene al menos un examen personalizado propio.
  var SECCION_REF_EXT = { id: "ref-externa", nombre: "Enviados a Referencia (tu lista)" };

  // Los paquetes de exámenes (ej. "Perfil Lipídico", "Perfil 20") aparecen
  // en esta sección "virtual" propia, siempre primero en la lista, para
  // que sea lo primero que ve quien está cotizando — igual que en un
  // laboratorio grande, donde los perfiles conocidos se ofrecen antes que
  // ir examen por examen.
  var SECCION_PAQUETES = { id: "paquetes-virtual", nombre: "📦 Paquetes" };

  window.BIO_VIEWS.cotizador = function (root) {
    var session = BIO_AUTH.getSession();
    var tenantId = session.tenantId;
    // Editar precios (Lista de Precios, Convenios, Paquetes, Laboratorio de
    // Referencia) es EXCLUSIVO del Administrador — cualquier otro rol
    // (Bacteriólogo(a), Recepción/Auxiliar, Cajero(a), Aliado) con acceso a
    // esta pantalla puede consultar los precios en todos lados, pero nunca
    // editarlos. Reemplaza el permiso puntual "No permitir que este
    // usuario edite la Lista de Precios" que antes se activaba uno por
    // uno por usuario (ver historial) — ahora es una sola regla general,
    // sin excepciones ni que configurar.
    var preciosRestringidos = session.rol !== "admin";
    var tenant;
    var vista = "nueva";
    var precios = {}; // examId -> precio EFECTIVO (de la sede elegida, o general si no hay sede/override)
    var preciosOrigen = {}; // examId -> "manual" | "excel" (ver badge en renderPreciosTabla)
    var preciosPropiosDeSede = {}; // examId -> true si este precio es un override propio de la sede elegida (no heredado del general)
    // Lista de Precios por Sede (laboratorios con tenant.multisede): "" es
    // la Lista General, la misma de siempre para todo laboratorio de una
    // sola sede. Elegir una sede en el selector de "Lista de Precios" NO
    // cambia la sede donde se está trabajando (eso lo sigue controlando
    // BIO_AUTH.sedeVistaAdmin()/sedeRestringida en el resto del sistema) —
    // es solo qué lista de precios se está viendo/editando en esta pantalla.
    // Antes esto SIEMPRE arrancaba en "" (Lista General), sin importar la
    // sede asignada al usuario — un cajero/bioanalista de una sede con su
    // propia lista de precios (ver "Lista de Precios por Sede" arriba)
    // podía terminar cotizando con los precios de OTRA sede sin darse
    // cuenta (bug real reportado: "que solo vea lo que está asignado a
    // él"). Ahora, si el usuario está restringido a una sola sede (ver
    // BIO_AUTH.sedeRestringida), arranca viendo YA la lista de esa sede —
    // y el selector de abajo queda deshabilitado para que no pueda
    // cambiarla por error. Un Administrador (o alguien con "ver todas las
    // sedes") sigue pudiendo elegir libremente cuál ver, como siempre.
    var sedeListaPreciosId = BIO_AUTH.sedeRestringida() ? BIO_AUTH.sedeEnUso() : "";
    var cotizaciones = [];
    var customExams = []; // exámenes propios del laboratorio, fuera del catálogo global
    var convenios = [];
    var convenioPreciosPorConvenio = {}; // convenioId -> { examId -> {modo, valor} }
    var examenesReferencia = []; // catálogo independiente: exámenes remitidos a un laboratorio de referencia (ver "🔬 Lab. Referencia")
    var laboratoriosReferencia = []; // {id, nombre} — un laboratorio puede remitir a más de uno (patología, genética, etc.)
    var labRefSeleccionadoId = ""; // cuál de ellos se está viendo/editando ahora mismo
    var refSearchTerm = "";
    var paquetes = []; // paquetes de exámenes con un precio total propio (ver "📦 Paquetes")
    var patients = []; // pacientes ya registrados — para "¿Ya es tu paciente? Búscalo aquí" en Nueva Cotización/Recibo Directo
    var carteraDesde = "", carteraHasta = ""; // rango de fechas de "📊 Cartera por Convenio"
    var carteraExpandido = {}; // convenio (índice del grupo) -> si su detalle de órdenes está desplegado

    var TIPOS_CONVENIO = ["Laboratorio de Referencia", "Laboratorio de Contrarreferencia", "Cliente Institucional", "Otro"];

    function precioDe(examId) { return precios[examId] || 0; }

    // Resuelve el precio final de un examen para un convenio dado (o el
    // precio regular si convenioId es "" / null): un precio especial fijado
    // para ESE examen puntual tiene prioridad sobre el descuento general del
    // convenio, que a su vez tiene prioridad sobre el precio regular.
    function precioConConvenio(examId, convenioId) {
      var base = precioDe(examId);
      if (!convenioId) return base;
      var convenio = convenios.filter(function (c) { return c.id === convenioId; })[0];
      if (!convenio) return base;
      var especial = (convenioPreciosPorConvenio[convenioId] || {})[examId];
      if (especial) {
        return especial.modo === "fijo" ? especial.valor : Math.max(0, base * (1 - especial.valor / 100));
      }
      if (convenio.descuentoGeneral > 0) {
        var factor = convenio.tipoAjuste === "recargo" ? (1 + convenio.descuentoGeneral / 100) : (1 - convenio.descuentoGeneral / 100);
        return Math.max(0, base * factor);
      }
      return base;
    }
    // Igual que precioConConvenio(), pero para un PAQUETE: el descuento/
    // recargo general del convenio NO se aplica solo (un paquete ya trae
    // su propio precio total curado por el laboratorio, no la suma de sus
    // exámenes), pero si el laboratorio le fijó a ESTE convenio una tarifa
    // exclusiva para ESTE paquete puntual (ver "💲 Precios Especiales" en
    // Convenios), esa sí tiene prioridad.
    function precioPaqueteConConvenio(paqueteId, convenioId) {
      var paquete = paquetes.filter(function (p) { return p.id === paqueteId; })[0];
      var base = paquete ? (paquete.precio || 0) : 0;
      if (!convenioId) return base;
      var especial = (convenioPreciosPorConvenio[convenioId] || {})[paqueteId];
      if (!especial) return base;
      return especial.modo === "fijo" ? especial.valor : Math.max(0, base * (1 - especial.valor / 100));
    }
    function fmtMonedaExtra(monto) {
      var extra = C.textoEquivalentesOtrasMonedas(tenant, monto, "≈");
      return extra ? ' <span class="text-muted" style="font-weight:400;font-size:12px">(' + extra + ')</span>' : "";
    }
    function textoMonedaExtra(monto) {
      var extra = C.textoEquivalentesOtrasMonedas(tenant, monto, "≈");
      return extra ? " (" + extra + ")" : "";
    }

    function poolExamenes() {
      return C.examenesDisponibles(tenant).concat(customExams.map(function (ce) {
        return { id: ce.id, nombre: ce.nombre, cups: ce.cups, seccion: SECCION_REF_EXT.id };
      }));
    }
    function seccionesDisponibles(convenioId) {
      var base = C.seccionesEfectivas(tenant);
      var conRef = customExams.length ? base.concat([SECCION_REF_EXT]) : base;
      return paquetesActivos(convenioId).length ? [SECCION_PAQUETES].concat(conRef) : conRef;
    }
    function resolverExamen(id) {
      return C.examenEfectivo(id, tenant) || poolExamenes().filter(function (e) { return e.id === id; })[0] || null;
    }
    function resolverSeccionNombre(seccionId) {
      return seccionId === SECCION_REF_EXT.id ? SECCION_REF_EXT.nombre : C.seccionNombre(seccionId, tenant);
    }
    // Un paquete inactivo (temporalmente descontinuado) sigue mostrándose
    // en la pestaña de administración "📦 Paquetes" para poder reactivarlo,
    // pero no debe poder seleccionarse en una cotización nueva.
    // Un paquete puede quedar "exclusivo" de un convenio en particular (se
    // define al crearlo/editarlo) — en ese caso solo debe verse cuando ESE
    // convenio esté seleccionado, nunca en "Precio Regular" ni en otro
    // convenio. Un paquete sin convenio asignado sigue viéndose siempre
    // (general, para todos), igual que antes.
    function paquetesActivos(convenioId) {
      return paquetes.filter(function (p) { return p.activo !== false && (!p.convenioId || p.convenioId === convenioId); });
    }

    function cargar() {
      tenant = S.getTenant(tenantId);
      // Si el laboratorio no usa Multisede, o se está viendo la Lista
      // General, esto se comporta exactamente como siempre (un único
      // precio por examen). Con una sede elegida, se cargan los precios
      // EFECTIVOS de esa sede (su propio override cuando lo tiene, si no el
      // general) — y aparte se guarda cuáles de esos SÍ son propios de la
      // sede, para distinguirlos en la tabla (ver renderPreciosTabla).
      var lista = sedeListaPreciosId
        ? S.cotizador.listPreciosEfectivos(tenantId, sedeListaPreciosId)
        : S.cotizador.listPrecios(tenantId);
      precios = {};
      preciosOrigen = {};
      lista.forEach(function (p) { precios[p.examId] = p.precio; preciosOrigen[p.examId] = p.origen || "manual"; });
      preciosPropiosDeSede = {};
      if (sedeListaPreciosId) {
        S.cotizador.listPreciosDeSede(tenantId, sedeListaPreciosId).forEach(function (p) { preciosPropiosDeSede[p.examId] = true; });
      }
      cotizaciones = S.cotizador.listCotizaciones(tenantId);
      patients = S.listPatients(tenantId);
      customExams = S.cotizador.listExamenesPersonalizados(tenantId);
      paquetes = S.cotizador.listPaquetes(tenantId);
      convenios = S.cotizador.listConvenios(tenantId);
      convenioPreciosPorConvenio = {};
      convenios.forEach(function (cv) {
        var mapa = {};
        S.cotizador.listConvenioPrecios(tenantId, cv.id).forEach(function (p) { mapa[p.examId] = p; });
        convenioPreciosPorConvenio[cv.id] = mapa;
      });
      laboratoriosReferencia = S.cotizador.listLaboratoriosReferencia(tenantId);
      if (!labRefSeleccionadoId || !laboratoriosReferencia.some(function (l) { return l.id === labRefSeleccionadoId; })) {
        labRefSeleccionadoId = laboratoriosReferencia.length ? laboratoriosReferencia[0].id : "";
      }
      examenesReferencia = labRefSeleccionadoId ? S.cotizador.listExamenesReferencia(tenantId, labRefSeleccionadoId) : [];
      build();
    }

    function build() {
      root.innerHTML =
        '<div class="card"><div class="card-header"><h3 class="card-title">Cotizador de Exámenes</h3>' +
        '<div class="crm-view-toggle">' +
        '<button type="button" class="' + (vista === "nueva" ? "active" : "") + '" data-vista="nueva">🧾 Nueva Cotización</button>' +
        '<button type="button" class="' + (vista === "recibo" ? "active" : "") + '" data-vista="recibo">💵 Recibo Directo</button>' +
        '<button type="button" class="' + (vista === "precios" ? "active" : "") + '" data-vista="precios">💲 Lista de Precios</button>' +
        '<button type="button" class="' + (vista === "convenios" ? "active" : "") + '" data-vista="convenios">🤝 Convenios</button>' +
        '<button type="button" class="' + (vista === "cartera" ? "active" : "") + '" data-vista="cartera">📊 Cartera por Convenio</button>' +
        '<button type="button" class="' + (vista === "paquetes" ? "active" : "") + '" data-vista="paquetes">📦 Paquetes</button>' +
        '<button type="button" class="' + (vista === "labref" ? "active" : "") + '" data-vista="labref">🔬 Lab. Referencia</button>' +
        '<button type="button" class="' + (vista === "historial" ? "active" : "") + '" data-vista="historial">🕓 Historial</button>' +
        // "Informe Cashea" es de uso EXCLUSIVO del administrador del
        // laboratorio (nunca recepción ni bacteriólogo, aunque ambos
        // también usan el Cotizador) — es la única pantalla de todo
        // BIOsoft donde el recargo de Cashea se ve desglosado examen por
        // examen; en ningún recibo/factura que recibe el cliente aparece.
        (esAdminVEConCashea() ? '<button type="button" class="' + (vista === "cashea" ? "active" : "") + '" data-vista="cashea">💳 Informe Cashea</button>' : "") +
        "</div></div>" +
        (vista === "nueva" ? buildNuevaHtml() : vista === "recibo" ? buildReciboDirectoHtml() : vista === "precios" ? buildPreciosHtml() : vista === "convenios" ? buildConveniosHtml() : vista === "cartera" ? buildCarteraHtml() : vista === "paquetes" ? buildPaquetesHtml() : vista === "labref" ? buildLabReferenciaHtml() : (vista === "cashea" && esAdminVEConCashea()) ? buildInformeCasheaHtml() : buildHistorialHtml()) +
        "</div>";
      root.querySelectorAll("[data-vista]").forEach(function (b) { b.addEventListener("click", function () { vista = b.dataset.vista; build(); }); });
      if (vista === "nueva") wireNueva(); else if (vista === "recibo") wireReciboDirecto(); else if (vista === "precios") wirePrecios(); else if (vista === "convenios") wireConvenios(); else if (vista === "cartera") wireCartera(); else if (vista === "paquetes") wirePaquetes(); else if (vista === "labref") wireLabReferencia(); else if (vista === "cashea" && esAdminVEConCashea()) wireInformeCashea(); else wireHistorial();
    }

    // ---------------------------------------------------------------------
    // SELECTOR DE EXÁMENES — compartido entre "Nueva Cotización" y "Recibo
    // Directo": cada pestaña tiene su propio estado de selección/búsqueda
    // (pickerNueva / pickerRecibo) pero reutilizan el mismo render.
    // ---------------------------------------------------------------------
    function crearPickerState() { return { selected: [], selectedPaquetes: [], activeSection: C.SECCIONES[0].id, searchTerm: "", convenioId: "" }; }
    var pickerNueva = crearPickerState();
    var pickerRecibo = crearPickerState();
    // Mientras haya algo marcado en cualquiera de los dos pickers (Nueva
    // Cotización o Recibo Directo), le avisa al router que esta pantalla
    // tiene cambios sin guardar — mismo arreglo ya aplicado en Nueva Orden
    // (ver marcarFormularioSucio en router.js y views-orders.js): sin esto,
    // un refresco en tiempo real disparado por otro usuario del laboratorio
    // reconstruye esta pantalla desde cero y borra en silencio lo que ya se
    // había marcado.
    function actualizarFormularioSucioCotizador() {
      BIO_ROUTER.marcarFormularioSucio(
        !!(pickerNueva.selected.length || pickerNueva.selectedPaquetes.length || pickerRecibo.selected.length || pickerRecibo.selectedPaquetes.length)
      );
    }

    function convenioSelectHtml(prefix, st) {
      var activos = convenios.filter(function (c) { return c.activo; });
      if (!activos.length) return "";
      return '<div class="field" style="margin:12px 0"><label>Convenio / Precio especial (opcional)</label><select id="' + prefix + '-convenio">' +
        '<option value="">Precio Regular (sin convenio)</option>' +
        activos.map(function (c) { return '<option value="' + c.id + '" ' + (c.id === st.convenioId ? "selected" : "") + '>' + U.esc(c.nombre) + " — " + U.esc(c.tipo) + "</option>"; }).join("") +
        "</select></div>";
    }

    function pickerHtml(prefix) {
      var st = prefix === "cot" ? pickerNueva : pickerRecibo;
      return convenioSelectHtml(prefix, st) +
        '<div class="field" style="margin:12px 0"><input id="' + prefix + '-exam-search" placeholder="Buscar examen por nombre o código CUPS en todas las secciones…"/></div>' +
        '<div class="exam-picker">' +
        '<div class="exam-picker-sections" id="' + prefix + '-sec-list"></div>' +
        '<div class="exam-picker-list" id="' + prefix + '-exam-list"></div>' +
        "</div>" +
        '<div class="flex justify-between items-center" style="margin-top:16px;padding-top:14px;border-top:1px solid var(--border)">' +
        '<span style="font-size:14px">Exámenes seleccionados: <b id="' + prefix + '-count">0</b></span>' +
        '<span style="font-size:18px;font-weight:800;color:var(--brand-primary)">Total: <span id="' + prefix + '-total">' + fmtMoneda(0) + "</span></span>" +
        "</div>";
    }

    function wirePicker(prefix, st) {
      document.getElementById(prefix + "-exam-search").addEventListener("input", function (e) { st.searchTerm = e.target.value; renderPickerSecciones(prefix, st); renderPickerExams(prefix, st); });
      var selConvenio = document.getElementById(prefix + "-convenio");
      if (selConvenio) {
        selConvenio.addEventListener("change", function (e) {
          st.convenioId = e.target.value;
          // Si la sección "📦 Paquetes" que se estaba viendo desaparece
          // para este convenio (ningún paquete visible), vuelve a la
          // primera sección real en vez de dejar la pantalla en una
          // pestaña que ya no existe.
          if (st.activeSection === SECCION_PAQUETES.id && !paquetesActivos(st.convenioId).length) {
            st.activeSection = C.seccionesEfectivas(tenant)[0].id;
          }
          renderPickerSecciones(prefix, st);
          renderPickerExams(prefix, st);
          actualizarPickerTotales(prefix, st);
        });
      }
      renderPickerSecciones(prefix, st);
      renderPickerExams(prefix, st);
    }

    function renderPickerSecciones(prefix, st) {
      document.getElementById(prefix + "-sec-list").innerHTML = seccionesDisponibles(st.convenioId).map(function (s) {
        var count = s.id === SECCION_PAQUETES.id ? st.selectedPaquetes.length : st.selected.filter(function (id) { return resolverExamen(id).seccion === s.id; }).length;
        return '<div class="sec-item ' + (!st.searchTerm && s.id === st.activeSection ? "active" : "") + '" data-sec="' + s.id + '">' + s.nombre + (count ? ' <span class="badge badge-validado" style="margin-left:4px">' + count + "</span>" : "") + "</div>";
      }).join("");
      document.querySelectorAll("#" + prefix + "-sec-list .sec-item").forEach(function (el) {
        el.addEventListener("click", function () {
          st.activeSection = el.dataset.sec; st.searchTerm = ""; document.getElementById(prefix + "-exam-search").value = "";
          renderPickerSecciones(prefix, st); renderPickerExams(prefix, st);
        });
      });
    }

    function renderPickerExams(prefix, st) {
      var term = U.normalizar(st.searchTerm.trim());
      // "📦 Paquetes" es una sección propia con su propia lista de
      // casillas (una por paquete, no por examen) — no se mezcla con la
      // búsqueda general de exámenes individuales.
      if (!term && st.activeSection === SECCION_PAQUETES.id) {
        document.getElementById(prefix + "-exam-list").innerHTML = paquetesActivos(st.convenioId).length ? paquetesActivos(st.convenioId).map(function (p) {
          var checked = st.selectedPaquetes.indexOf(p.id) !== -1;
          var cant = p.examenesIds.length;
          var incluidos = p.examenesIds.map(function (id) { var e = resolverExamen(id); return e ? e.nombre : null; }).filter(Boolean).join(", ");
          var precioRegular = p.precio || 0;
          var precio = precioPaqueteConConvenio(p.id, st.convenioId);
          var tieneDescuento = st.convenioId && precio !== precioRegular;
          return '<label class="exam-row"><input type="checkbox" data-picker-prefix="' + prefix + '" data-picker-paquete="' + p.id + '" ' + (checked ? "checked" : "") + '/>' +
            '<div class="grow"><div>' + U.esc(p.nombre) + "</div>" +
            '<div class="meta">' + cant + " examen" + (cant === 1 ? "" : "es") + " incluido" + (cant === 1 ? "" : "s") + (incluidos ? " — " + U.esc(incluidos) : "") + "</div></div>" +
            '<div style="text-align:right;white-space:nowrap">' +
            (tieneDescuento ? '<div class="text-muted" style="font-size:11px;text-decoration:line-through">' + fmtMoneda(precioRegular) + "</div>" : "") +
            '<div style="font-weight:700;font-size:13px;' + (tieneDescuento ? "color:var(--brand-primary)" : "") + '">' + (precio ? fmtMoneda(precio) : '<span class="text-muted">Sin precio</span>') + "</div>" +
            "</div></label>";
        }).join("") : '<p class="text-muted" style="padding:14px">Aún no has creado ningún paquete. Ve a la pestaña "📦 Paquetes" para crear el primero.</p>';
        document.querySelectorAll('[data-picker-prefix="' + prefix + '"][data-picker-paquete]').forEach(function (chk) {
          chk.addEventListener("change", function () {
            var id = chk.dataset.pickerPaquete;
            if (chk.checked) st.selectedPaquetes.push(id); else st.selectedPaquetes = st.selectedPaquetes.filter(function (x) { return x !== id; });
            actualizarPickerTotales(prefix, st); renderPickerSecciones(prefix, st); actualizarFormularioSucioCotizador();
          });
        });
        return;
      }
      var todos = poolExamenes();
      var pool = term
        ? todos.filter(function (e) { return U.normalizar(e.nombre).indexOf(term) !== -1 || e.cups.indexOf(term) !== -1; })
        : todos.filter(function (e) { return e.seccion === st.activeSection; });

      document.getElementById(prefix + "-exam-list").innerHTML = pool.map(function (e) {
        var checked = st.selected.indexOf(e.id) !== -1;
        var precioRegular = precioDe(e.id);
        var precio = precioConConvenio(e.id, st.convenioId);
        var tieneDescuento = st.convenioId && precio !== precioRegular;
        return '<label class="exam-row"><input type="checkbox" data-picker-prefix="' + prefix + '" data-picker-exam="' + e.id + '" ' + (checked ? "checked" : "") + '/>' +
          '<div class="grow"><div>' + U.esc(e.nombre) + (term ? ' <span class="text-muted" style="font-size:11px">— ' + resolverSeccionNombre(e.seccion) + "</span>" : "") + "</div>" +
          '<div class="meta">CUPS ' + e.cups + "</div></div>" +
          '<div style="text-align:right;white-space:nowrap">' +
          (tieneDescuento ? '<div class="text-muted" style="font-size:11px;text-decoration:line-through">' + fmtMoneda(precioRegular) + "</div>" : "") +
          '<div style="font-weight:700;font-size:13px;' + (tieneDescuento ? "color:var(--brand-primary)" : "") + '">' + (precio ? fmtMoneda(precio) : '<span class="text-muted">Sin precio</span>') + "</div>" +
          "</div></label>";
      }).join("") || '<p class="text-muted" style="padding:14px">Sin resultados para tu búsqueda.</p>';

      document.querySelectorAll('[data-picker-prefix="' + prefix + '"]').forEach(function (chk) {
        chk.addEventListener("change", function () {
          var id = chk.dataset.pickerExam;
          if (chk.checked) st.selected.push(id); else st.selected = st.selected.filter(function (x) { return x !== id; });
          actualizarPickerTotales(prefix, st); renderPickerSecciones(prefix, st); actualizarFormularioSucioCotizador();
        });
      });
    }

    function totalPaquetesSeleccionados(st) {
      return st.selectedPaquetes.reduce(function (a, id) { return a + precioPaqueteConConvenio(id, st.convenioId); }, 0);
    }

    function actualizarPickerTotales(prefix, st) {
      var total = st.selected.reduce(function (a, id) { return a + precioConConvenio(id, st.convenioId); }, 0) + totalPaquetesSeleccionados(st);
      document.getElementById(prefix + "-count").textContent = st.selected.length + st.selectedPaquetes.length;
      document.getElementById(prefix + "-total").innerHTML = fmtMoneda(total) + fmtMonedaExtra(total);
    }

    // Un paquete seleccionado se representa como UNA sola línea con su
    // propio precio total — no se desarma en sus exámenes individuales
    // con precio propio, que es justo lo que se quiere evitar (un
    // "Perfil Lipídico" cotizado con un solo valor, no la suma de sus 5
    // exámenes por separado). El descuento/recargo GENERAL de un convenio
    // no aplica solo sobre el precio del paquete (ya es un precio curado
    // de antemano), pero una tarifa exclusiva puntual para ESE paquete en
    // ESE convenio (ver precioPaqueteConConvenio) sí tiene prioridad.
    function examenesSeleccionados(st) {
      var individuales = st.selected.map(function (id) {
        var e = resolverExamen(id);
        return { examId: id, nombre: e.nombre, seccion: e.seccion, seccionNombre: resolverSeccionNombre(e.seccion), precio: precioConConvenio(id, st.convenioId) };
      });
      var dePaquetes = st.selectedPaquetes.map(function (id) {
        var p = paquetes.filter(function (x) { return x.id === id; })[0];
        if (!p) return null;
        var incluidos = p.examenesIds.map(function (exId) { var e = resolverExamen(exId); return e ? e.nombre : null; }).filter(Boolean);
        return {
          examId: "paq:" + p.id, nombre: p.nombre + (incluidos.length ? " — incluye " + incluidos.join(", ") : ""),
          seccion: SECCION_PAQUETES.id, seccionNombre: SECCION_PAQUETES.nombre, precio: precioPaqueteConConvenio(p.id, st.convenioId)
        };
      }).filter(Boolean);
      return individuales.concat(dePaquetes);
    }

    function convenioAplicado(st) {
      if (!st.convenioId) return null;
      var c = convenios.filter(function (x) { return x.id === st.convenioId; })[0];
      return c ? { id: c.id, nombre: c.nombre, tipo: c.tipo } : null;
    }

    // "¿Ya es tu paciente? Búscalo aquí" — igual en espíritu al buscador de
    // Nueva Orden (views-orders.js), pero mucho más simple: acá solo sirve
    // para PRELLENAR nombre/documento/WhatsApp/correo del formulario de
    // Cotización/Recibo Directo — no crea ni edita ningún paciente, así
    // que no hace falta ningún modal de confirmación ni aviso de "orden de
    // hoy". El cliente de una cotización no tiene por qué ser ya paciente
    // (puede ser alguien que solo está preguntando precio), así que esto es
    // puramente opcional y nunca bloquea escribir el nombre a mano.
    function buscadorPacienteHtml(prefix) {
      return '<div class="field" style="position:relative;max-width:420px">' +
        '<label>¿Ya es tu paciente? Búscalo aquí (opcional)</label>' +
        '<input type="text" id="' + prefix + '-pac-search" placeholder="Buscar por nombre o número de documento…" autocomplete="off"/>' +
        '<div id="' + prefix + '-pac-results" class="hidden" style="position:absolute;z-index:15;top:100%;left:0;right:0;background:#fff;border:1px solid #cbd5e1;border-radius:8px;box-shadow:0 10px 24px rgba(15,23,42,.12);max-height:260px;overflow-y:auto;margin-top:4px"></div>' +
        '<div id="' + prefix + '-pac-selected" class="hidden" style="margin-top:8px;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:9px 12px">' +
        '<span id="' + prefix + '-pac-selected-txt" style="font-weight:600;font-size:13.5px"></span>' +
        '<button type="button" class="btn btn-ghost btn-sm" id="' + prefix + '-pac-cambiar" style="padding:2px 8px;font-size:11.5px">✕ Cambiar</button>' +
        "</div></div>";
    }
    function wireBuscadorPaciente(prefix) {
      var inpBusqueda = document.getElementById(prefix + "-pac-search");
      var elResultados = document.getElementById(prefix + "-pac-results");
      var elSeleccionado = document.getElementById(prefix + "-pac-selected");
      var elSeleccionadoTxt = document.getElementById(prefix + "-pac-selected-txt");
      if (!inpBusqueda) return;
      function textoPaciente(p) { return (p.tipoDocumento || "") + " " + (p.numeroDocumento || "") + " — " + U.nombreCompleto(p); }
      function seleccionar(p) {
        var nombreEl = document.getElementById(prefix + "-cliente-nombre");
        if (nombreEl) nombreEl.value = U.nombreCompleto(p);
        var docEl = document.getElementById(prefix + "-cliente-doc");
        if (docEl) docEl.value = p.numeroDocumento || "";
        var waEl = document.getElementById(prefix + "-cliente-wa");
        if (waEl && p.celular) waEl.value = p.celular;
        var correoEl = document.getElementById(prefix + "-cliente-correo");
        if (correoEl && p.email) correoEl.value = p.email;
        elSeleccionadoTxt.textContent = textoPaciente(p);
        elSeleccionado.classList.remove("hidden");
        inpBusqueda.classList.add("hidden");
        elResultados.classList.add("hidden");
      }
      function renderResultados(termino) {
        var t = U.normalizar(termino);
        if (!t) { elResultados.classList.add("hidden"); elResultados.innerHTML = ""; return; }
        var encontrados = patients.filter(function (p) {
          return U.normalizar(U.nombreCompleto(p)).indexOf(t) !== -1 || U.normalizar(p.numeroDocumento).indexOf(t) !== -1;
        }).slice(0, 20);
        elResultados.innerHTML = encontrados.length
          ? encontrados.map(function (p) { return '<div class="pac-result-item" data-pid="' + p.id + '" style="padding:9px 12px;cursor:pointer;border-bottom:1px solid #f1f5f9;font-size:13px">' + U.esc(textoPaciente(p)) + "</div>"; }).join("")
          : '<div class="text-muted" style="padding:12px;font-size:12.5px">Sin coincidencias — puedes escribir el nombre directamente abajo.</div>';
        elResultados.querySelectorAll("[data-pid]").forEach(function (el) {
          el.addEventListener("mouseenter", function () { el.style.background = "#f8fafc"; });
          el.addEventListener("mouseleave", function () { el.style.background = ""; });
          el.addEventListener("click", function () {
            var p = patients.filter(function (x) { return x.id === el.dataset.pid; })[0];
            if (p) seleccionar(p);
          });
        });
        elResultados.classList.remove("hidden");
      }
      inpBusqueda.addEventListener("input", function (e) { renderResultados(e.target.value); });
      inpBusqueda.addEventListener("focus", function () { if (inpBusqueda.value) renderResultados(inpBusqueda.value); });
      document.addEventListener("click", function (e) {
        if (!elResultados.contains(e.target) && e.target !== inpBusqueda) elResultados.classList.add("hidden");
      });
      document.getElementById(prefix + "-pac-cambiar").addEventListener("click", function () {
        elSeleccionado.classList.add("hidden");
        inpBusqueda.classList.remove("hidden");
        inpBusqueda.value = "";
        inpBusqueda.focus();
      });
    }

    // ---------------------------------------------------------------------
    // NUEVA COTIZACIÓN
    // ---------------------------------------------------------------------
    function buildNuevaHtml() {
      return buscadorPacienteHtml("cot") +
        '<div class="form-grid" style="margin-top:14px">' +
        '<div class="field"><label>Nombre o Razón Social del Cliente</label><input id="cot-cliente-nombre"/></div>' +
        '<div class="field"><label>' + documentoClienteLabelCot(tenant) + '</label><input id="cot-cliente-doc"/></div>' +
        '<div class="field"><label>WhatsApp (con indicativo)</label><input id="cot-cliente-wa" placeholder="573001234567"/></div>' +
        '<div class="field"><label>Correo Electrónico</label><input id="cot-cliente-correo" type="email"/></div>' +
        "</div>" +
        pickerHtml("cot") +
        '<button class="btn btn-primary btn-block" id="btn-generar-cot" style="margin-top:14px">' + U.icon("file") + " Generar Cotización</button>";
    }

    function wireNueva() {
      wirePicker("cot", pickerNueva);
      wireBuscadorPaciente("cot");
      document.getElementById("btn-generar-cot").addEventListener("click", generarCotizacion);
    }

    async function generarCotizacion() {
      if (!pickerNueva.selected.length && !pickerNueva.selectedPaquetes.length) { U.toast("Selecciona al menos un examen o paquete.", "error"); return; }
      var tenant = S.getTenant(tenantId);
      var nombre = document.getElementById("cot-cliente-nombre").value.trim();
      var documento = C.normalizarDocumentoTributario(document.getElementById("cot-cliente-doc").value.trim(), tenant.pais);
      var whatsapp = document.getElementById("cot-cliente-wa").value.trim();
      var correo = document.getElementById("cot-cliente-correo").value.trim();
      var examenes = examenesSeleccionados(pickerNueva);
      var total = examenes.reduce(function (a, e) { return a + e.precio; }, 0);
      var cot = S.cotizador.createCotizacion({
        tenantId: tenantId, cliente: { nombre: nombre, documento: documento, whatsapp: whatsapp, correo: correo }, examenes: examenes, total: total, convenio: convenioAplicado(pickerNueva)
      });
      var bytes = await BIO_PDF_COTIZACION.buildCotizacionPDF(cot, tenant);
      var nombreArchivo = "Cotizacion_" + (nombre || "Cliente").replace(/\s+/g, "_") + ".pdf";
      U.downloadBytes(bytes, nombreArchivo);
      var mensaje = "Hola " + (nombre ? nombre.split(" ")[0] : "") + " 👋 Aquí tienes la cotización de " + tenant.nombre + " por " + fmtMoneda(total) + textoMonedaExtra(total) + ". Cualquier duda, quedamos atentos.";
      U.toast("Cotización generada y descargada.", "success");
      // Cuando el celular admite compartir el archivo directamente
      // (soportaCompartirArchivos), ESE botón pasa a ser el principal: es
      // el único que de verdad adjunta el PDF — "Enviar por WhatsApp" solo
      // manda el texto y obliga a adjuntar el PDF a mano después, que es
      // justo el paso donde algunos celulares (al compartir el archivo ya
      // descargado desde notificaciones/Descargas) terminan mandando un
      // enlace "blob:" roto en vez del PDF — bug real reportado por un
      // cliente. En computador (sin esa opción) todo sigue exactamente
      // igual que antes.
      var htmlCompartirPDF = U.botonCompartirPDFHtml("cot-compartir", "btn-whatsapp btn-block");
      var wrap = U.openModal(
        '<h3 class="modal-title">Cotización lista — ' + fmtMoneda(total) + fmtMonedaExtra(total) + '</h3>' +
        '<p class="text-muted" style="margin-top:0">Ya se descargó el PDF. Ahora elige por dónde enviarlo.</p>' +
        '<p class="text-muted" style="margin:0 0 12px;font-size:12.5px">Queda guardada como <b>pendiente de pago</b> en la pestaña Historial — cuando el cliente pague, entra ahí y usa "Registrar Pago" para generar su recibo.</p>' +
        (htmlCompartirPDF
          ? '<p class="text-muted" style="margin:0 0 8px;font-size:12.5px">Un solo clic: se abre el menú para compartir el PDF ya adjunto — puedes elegir WhatsApp ahí mismo.</p>' + htmlCompartirPDF +
            '<button class="btn btn-outline btn-block" id="cot-send-wa" style="margin-top:8px">' + U.icon("send") + " ¿No aparece WhatsApp arriba? Ábrelo tú mismo(a)</button>"
          : '<button class="btn btn-whatsapp btn-block" id="cot-send-wa">' + U.icon("send") + " Enviar por WhatsApp</button>") +
        (correo ? U.emailProviderButtonsHtml("cot-mail") : "") +
        '<div class="flex justify-between" style="margin-top:16px"><button class="btn btn-ghost" data-modal-close>Cerrar</button></div>'
      );
      wrap.querySelector("#cot-send-wa").addEventListener("click", function () { window.open(waLinkTo(whatsapp, mensaje), "_blank"); });
      var btnCompartirCot = wrap.querySelector("#cot-compartir");
      if (btnCompartirCot) btnCompartirCot.addEventListener("click", function () { U.compartirPDF(bytes, nombreArchivo, mensaje); });
      if (correo) U.wireEmailProviderButtons(wrap, "cot-mail", correo, "Cotización de exámenes — " + tenant.nombre, mensaje);

      pickerNueva.selected = []; pickerNueva.selectedPaquetes = []; actualizarFormularioSucioCotizador(); cargar();
    }

    // ---------------------------------------------------------------------
    // RECIBO DIRECTO — para cuando el cliente ya pagó y necesita su recibo
    // sin haber hecho antes una cotización formal (evita el trámite de
    // cotizar primero cuando ya se sabe qué se le va a cobrar).
    // ---------------------------------------------------------------------
    function buildReciboDirectoHtml() {
      var usuarios = S.listUsers(tenantId).filter(function (u) { return u.activo; });
      var hoy = new Date().toISOString().slice(0, 10);
      return '<p class="text-muted" style="margin-top:14px">Genera y envía el recibo de pago de una vez, cuando el cliente ya pagó y no hace falta una cotización previa.</p>' +
        buscadorPacienteHtml("rec") +
        '<div class="form-grid">' +
        '<div class="field"><label>Nombre o Razón Social del Cliente</label><input id="rec-cliente-nombre"/></div>' +
        '<div class="field"><label>' + documentoClienteLabelCot(tenant) + '</label><input id="rec-cliente-doc"/></div>' +
        '<div class="field"><label>WhatsApp (con indicativo)</label><input id="rec-cliente-wa" placeholder="573001234567"/></div>' +
        '<div class="field"><label>Correo Electrónico</label><input id="rec-cliente-correo" type="email"/></div>' +
        "</div>" +
        pickerHtml("rec") +
        '<fieldset style="margin-top:14px"><legend>Datos del Pago</legend><div class="form-grid">' +
        '<div class="field"><label>Método de Pago</label><select id="rec-metodoPago">' +
        opcionesMetodoPagoCotHtml(tenant) +
        "</select></div>" +
        '<div class="field"><label>Fecha de Pago</label><input type="date" id="rec-fechaPago" value="' + hoy + '"/></div>' +
        '<div class="field"><label>Atendido por (vendedor)</label><select id="rec-vendedor">' +
        (usuarios.length ? usuarios.map(function (u) { return '<option value="' + U.esc(u.nombre) + '" ' + (u.nombre === session.nombre ? "selected" : "") + ">" + U.esc(u.nombre) + "</option>"; }).join("") : '<option value="' + U.esc(session.nombre) + '">' + U.esc(session.nombre) + "</option>") +
        "</select></div>" +
        "</div></fieldset>" +
        '<button class="btn btn-primary btn-block" id="btn-generar-recibo" style="margin-top:14px">' + U.icon("check") + " Generar y Enviar Recibo</button>";
    }

    function wireReciboDirecto() {
      wirePicker("rec", pickerRecibo);
      wireBuscadorPaciente("rec");
      document.getElementById("btn-generar-recibo").addEventListener("click", generarReciboDirecto);
    }

    function generarReciboDirecto() {
      if (!pickerRecibo.selected.length && !pickerRecibo.selectedPaquetes.length) { U.toast("Selecciona al menos un examen o paquete.", "error"); return; }
      var nombre = document.getElementById("rec-cliente-nombre").value.trim();
      var documento = C.normalizarDocumentoTributario(document.getElementById("rec-cliente-doc").value.trim(), tenant.pais);
      var whatsapp = document.getElementById("rec-cliente-wa").value.trim();
      var correo = document.getElementById("rec-cliente-correo").value.trim();
      var metodoPago = document.getElementById("rec-metodoPago").value;
      var fechaPago = document.getElementById("rec-fechaPago").value || new Date().toISOString().slice(0, 10);
      var vendedorNombre = document.getElementById("rec-vendedor").value;
      var examenes = examenesSeleccionados(pickerRecibo);
      var subtotal = examenes.reduce(function (a, e) { return a + e.precio; }, 0);
      // Si el cliente paga con Cashea, el recargo configurado
      // (Configuración → Operación → "Cashea", solo Venezuela) se reparte
      // DENTRO del precio de cada examen antes de generar el recibo —
      // NUNCA como una línea aparte — para que el documento no revele que
      // el método de pago elegido subió el precio. El % y el valor exacto
      // quedan guardados en la propia cotización (nunca en el PDF) para
      // el Informe Cashea, de uso exclusivo del administrador.
      var pctCashea = metodoPago === "cashea" ? pctRecargoCasheaCot(tenant) : 0;
      var factorCashea = 1 + pctCashea / 100;
      if (pctCashea > 0) examenes = examenes.map(function (e) { return Object.assign({}, e, { precio: e.precio * factorCashea }); });
      var total = subtotal * factorCashea;
      var cot = S.cotizador.createCotizacion({
        tenantId: tenantId, cliente: { nombre: nombre, documento: documento, whatsapp: whatsapp, correo: correo }, examenes: examenes, total: total, convenio: convenioAplicado(pickerRecibo),
        estado: "pagada", pago: { fecha: fechaPago, monto: total, metodoPago: metodoPago, vendedorNombre: vendedorNombre },
        casheaRecargoPorcentaje: pctCashea > 0 ? pctCashea : 0, casheaRecargoValor: pctCashea > 0 ? total - subtotal : 0
      });
      S.addAudit(session.tenantId, session.nombre, session.rol, "REGISTRAR_PAGO_COTIZACION", "cotizacion", cot.id, "Generó un recibo de pago directo para " + (nombre || "un cliente") + " por " + fmtMoneda(total) + " (atendido por " + vendedorNombre + ").");
      pickerRecibo.selected = []; pickerRecibo.selectedPaquetes = [];
      actualizarFormularioSucioCotizador();
      cargar();
      abrirEnviarRecibo(cot);
    }

    // ---------------------------------------------------------------------
    // LISTA DE PRECIOS
    // ---------------------------------------------------------------------
    var precioSearchTerm = "";
    var precioSeccionFiltro = "todas";
    var preciosEditados = {};

    var MONEDAS_COMUNES = ["COP", "Bs", "VES", "USD", "EUR"];
    var MONEDAS_DURAS = ["USD", "EUR"];
    // Monedas de la Súper Caja (tenant.monedasCaja) — editadas en memoria
    // como un arreglo simple [{codigo, tasa}], igual que preciosEditados,
    // hasta que el laboratorio pulsa "Guardar Monedas de la Súper Caja".
    // null significa "todavía no se cargó" (se inicializa la primera vez
    // que se construye esta pantalla, desde lo que ya tenía guardado).
    var monedasCajaEditadas = null;
    // Reutiliza SIEMPRE el mismo cálculo que ya usa C.fmtMonedaAdicional
    // (el que se muestra de verdad junto a cada precio) — así este ejemplo
    // nunca se puede desincronizar de lo que el laboratorio va a ver en la
    // práctica, ni de la dirección correcta del cálculo según cuál de las
    // dos monedas configuradas sea la dura (USD/EUR).
    function textoEjemploTasaCambio(monedaBase, moneda) {
      if (!moneda.codigo || !moneda.tasa) return "";
      var ejemploBase = 1000;
      var equiv = C.fmtMonedaAdicional({ monedaBase: monedaBase, monedaAdicional: moneda }, ejemploBase);
      return "Ejemplo con esta tasa: un examen de " + ejemploBase.toLocaleString("es-CO") + " " + monedaBase + " equivale a " + equiv + ".";
    }
    // La tasa siempre se digita como la publica el Banco Central (o
    // cualquier casa de cambio): cuántas unidades de la moneda LOCAL
    // equivalen a 1 unidad de la moneda DURA (ej. "787,52 Bs por 1 USD") —
    // sin importar cuál de las dos sea la moneda en la que el laboratorio
    // tiene cargados sus precios. Si ninguna de las dos es una moneda dura
    // reconocida, se deja la frase original (no hay una dirección "natural"
    // clara entre, por ejemplo, Bs y COP).
    function etiquetaTasa(monedaBase, codigoAdicional) {
      var baseEsDura = MONEDAS_DURAS.indexOf(monedaBase) !== -1;
      var adicionalEsDura = MONEDAS_DURAS.indexOf(codigoAdicional) !== -1;
      if (baseEsDura && !adicionalEsDura) return "Cuántos " + codigoAdicional + " equivalen a 1 " + monedaBase;
      return "Cuántos " + monedaBase + " equivalen a 1 " + (codigoAdicional || "esa moneda");
    }
    function hoyISO() {
      var d = new Date();
      return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
    }
    // Estado de la tasa automática del BCV, para que quede claro de un
    // vistazo si ya se actualizó hoy o si se quedó pegada (ej. porque
    // nadie abrió BIOsoft ese día, o porque el servicio de terceros falló
    // — ver tasa-bcv.js, que nunca bloquea nada si eso pasa).
    function textoEstadoTasaAutomatica(moneda, tenantActual) {
      if (!moneda.tasa) return "Todavía no se ha traído ninguna tasa — toca \"Actualizar tasa ahora\".";
      var esDeHoy = moneda.fecha === hoyISO();
      var cuando = moneda.actualizada ? new Date(moneda.actualizada).toLocaleString("es-VE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—";
      // La moneda extranjera de verdad (USD o EUR) cuya tasa es esta — antes
      // salía fijo "Bs/USD" sin importar cuál se estuviera trayendo (bug
      // real reportado: un laboratorio con sus precios en Euros veía la
      // tasa correcta pero etiquetada como si fuera de dólares).
      var monedaExtranjera = (window.BIO_TASA_BCV && window.BIO_TASA_BCV.monedaExtranjeraBCV(tenantActual)) || "USD";
      return (esDeHoy ? "✅ Al día — " : "⚠️ Todavía no se actualiza hoy — ") + "última tasa: " +
        Number(moneda.tasa).toLocaleString("es-VE", { maximumFractionDigits: 4 }) + " Bs/" + monedaExtranjera + " (" + cuando + ").";
    }
    // "Fecha Valor" tal como la publica el Banco Central de Venezuela (ej.
    // "Miércoles, 26 de agosto de 2026") — se guarda como la fecha a la que
    // corresponde la tasa (no la fecha en que se guardó, que puede ser
    // distinta si se carga de un día para otro), para llevar el control de
    // qué tan al día está.
    function formatearFechaValor(fechaISO) {
      if (!fechaISO) return "";
      var texto = new Date(fechaISO + "T00:00:00").toLocaleDateString("es-VE", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
      return texto.charAt(0).toUpperCase() + texto.slice(1);
    }
    function diasDeAtraso(fechaISO) {
      if (!fechaISO) return 0;
      var hoy = new Date(hoyISO() + "T00:00:00");
      var esa = new Date(fechaISO + "T00:00:00");
      return Math.round((hoy - esa) / 86400000);
    }
    function resumenMonedaHtml(monedaBase, moneda) {
      if (!moneda.codigo || !moneda.tasa) return "";
      var atraso = diasDeAtraso(moneda.fecha);
      var avisoAtraso = atraso >= 2
        ? '<div style="margin-top:6px;color:var(--danger)">⚠ Esta tasa tiene ' + atraso + ' días — actualízala si ya cambió.</div>'
        : atraso === 1 ? '<div style="margin-top:6px;color:#c97e0d">⚠ Esta tasa es de ayer — revisa si ya cambió hoy.</div>' : "";
      return '<div id="moneda-resumen" style="background:var(--surface-2);border-radius:10px;padding:12px 16px;margin:10px 0">' +
        '<div style="display:flex;align-items:baseline;gap:8px;flex-wrap:wrap">' +
        '<span style="font-size:22px;font-weight:800">$</span>' +
        '<span class="text-muted" style="font-size:12px;font-weight:700">' + U.esc(moneda.codigo) + "</span>" +
        '<span style="font-size:20px;font-weight:800">' + Number(moneda.tasa).toLocaleString("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 8 }) + "</span>" +
        "</div>" +
        '<div class="text-muted" style="margin-top:2px">Fecha Valor: ' + U.esc(formatearFechaValor(moneda.fecha)) + "</div>" +
        avisoAtraso +
        "</div>";
    }
    // Campo "Decimales" junto a cada moneda (base, adicional o de la Súper
    // Caja) — caso real pedido: "que cada laboratorio pueda elegir la
    // cantidad de decimales en cada moneda... y que haga los redondeos
    // adecuados para que sobre todo en caja todo cuadre bien". Vacío =
    // automático (el comportamiento de siempre: 2 decimales, o más si el
    // precio realmente los tiene) — se guarda en tenant.decimalesMoneda,
    // un mapa código→decimales que usan fmtMonedaBase/fmtEnMoneda en
    // catalog.js (y por lo tanto TODO BIOsoft: PDFs, Caja, cotizaciones…).
    function decimalesInputHtml(id, codigoActual) {
      var mapa = tenant.decimalesMoneda || {};
      var val = (codigoActual && typeof mapa[codigoActual] === "number") ? mapa[codigoActual] : "";
      return '<div class="field" style="max-width:100px"><label title="Cuántos decimales mostrar para esta moneda — vacío = automático">Decimales</label>' +
        '<input type="number" min="0" max="8" step="1" id="' + id + '" value="' + val + '" placeholder="Auto"/></div>';
    }
    // Fija (o borra, si se deja vacío) los decimales de UNA moneda dentro
    // de un mapa código→decimales — se usa tanto al guardar la moneda
    // base/adicional como, una vez por fila, al guardar la Súper Caja.
    function conDecimalesDeMoneda(mapa, codigo, valorInput) {
      var out = Object.assign({}, mapa);
      if (!codigo) return out;
      var txt = (valorInput == null ? "" : valorInput).toString().trim();
      if (txt === "") { delete out[codigo]; return out; }
      var n = Math.max(0, Math.min(8, Math.round(parseFloat(txt))));
      if (isNaN(n)) delete out[codigo]; else out[codigo] = n;
      return out;
    }
    // Selector de "qué lista de precios" se está viendo/editando — solo
    // aparece para un laboratorio Multisede con al menos una sede creada
    // (ver "Sedes" en Configuración). Elegir una sede NO cambia dónde se
    // está trabajando en el resto de BIOsoft, solo qué lista se ve aquí.
    function sedesParaListaPrecios() { return (tenant.multisede ? C.sedesEfectivas(tenant) : []).filter(function (s) { return s.activa !== false; }); }
    function selectorSedeListaPreciosHtml() {
      var sedes = sedesParaListaPrecios();
      if (!sedes.length) return "";
      var restringida = BIO_AUTH.sedeRestringida();
      return '<fieldset style="margin-bottom:14px"><legend>🏢 Lista de Precios por Sede</legend>' +
        '<p class="text-muted" style="margin-top:0;font-size:12.5px">' + (restringida
          ? "Estás viendo la lista de precios de tu sede asignada — para evitar errores, no puedes ver ni cotizar con la de otra sede desde aquí."
          : "Por defecto, todas tus sedes cobran según la Lista General de abajo. Si una sede en particular necesita precios distintos (ej. otro costo de arriendo o personal), elígela aquí y ajusta SOLO los exámenes que cambian — el resto sigue tomando automáticamente el precio general, sin tener que duplicar toda la lista.") + "</p>" +
        '<div class="field"><label>Viendo</label><select id="sel-sede-precios" ' + (restringida ? "disabled" : "") + '>' +
        '<option value="" ' + (sedeListaPreciosId ? "" : "selected") + '>📋 Lista General (todas las sedes sin precio propio)</option>' +
        sedes.map(function (s) { return '<option value="' + s.id + '" ' + (s.id === sedeListaPreciosId ? "selected" : "") + '>' + U.esc(s.nombre) + "</option>"; }).join("") +
        "</select></div>" +
        "</fieldset>";
    }
    function buildPreciosHtml() {
      var moneda = tenant.monedaAdicional || {};
      var monedaBaseActual = C.monedaBaseLabel(tenant);
      return '<p class="text-muted" style="margin-top:14px">' + (preciosRestringidos
          ? "Puedes consultar los precios de cada examen, pero tu Administrador no te dio permiso para editarlos."
          : 'Define el precio de cada examen — edita los que necesites y haz clic en "Guardar Cambios" al final para aplicarlos todos de una vez (no se guarda solo con salir del campo). También puedes descargar una plantilla en Excel, editarla y volver a subirla si son muchos.') + "</p>" +
        selectorSedeListaPreciosHtml() +
        (preciosRestringidos ? "" :
        '<div class="flex gap-2 wrap" style="margin-bottom:12px">' +
        '<button class="btn btn-outline btn-sm" id="btn-descargar-plantilla">' + U.icon("download") + " Descargar Plantilla Excel</button>" +
        '<label class="btn btn-outline btn-sm" style="cursor:pointer">' + U.icon("plus") + ' Subir Excel de Precios' + (sedeListaPreciosId ? ' (para esta sede)' : '') + '<input type="file" id="input-excel-precios" accept=".xlsx,.xls,.csv" style="display:none"/></label>' +
        '<button class="btn btn-outline btn-sm" id="btn-descargar-precios-pdf">' + U.icon("file") + " Descargar Lista de Precios (PDF)</button>" +
        "</div>") +
        '<fieldset style="margin-bottom:14px"><legend>Tu moneda y la tasa de cambio del día (para Venezuela / Ecuador)</legend>' +
        '<p class="text-muted" style="margin-top:0;font-size:12.5px">Primero indica en qué moneda tienes cargados tus precios (columna "Precio" de la tabla). Si además quieres que tus clientes vean el equivalente en otra moneda (ej. dólares o bolívares), actívala abajo con la tasa y la fecha del día — cada vez que cambie, todos los días si hace falta. El equivalente aparece junto al precio en esta lista, en cotizaciones, recibos, órdenes e historial, sin reemplazar tu moneda principal.</p>' +
        '<div id="moneda-resumen-box">' + resumenMonedaHtml(monedaBaseActual, moneda) + "</div>" +
        '<div class="form-grid" style="align-items:end">' +
        '<div class="field"><label>Moneda de tus precios</label><select id="moneda-base">' +
        MONEDAS_COMUNES.map(function (cod) { return '<option value="' + cod + '" ' + (cod === monedaBaseActual ? "selected" : "") + ">" + cod + "</option>"; }).join("") +
        "</select></div>" +
        decimalesInputHtml("moneda-base-decimales", monedaBaseActual) +
        "</div>" +
        (tenant.pais === "VE"
          ? '<div class="checkbox-row" style="margin-top:10px"><input type="checkbox" id="f-tasa-automatica" ' + (moneda.automatico ? "checked" : "") + '/><label style="margin:0" for="f-tasa-automatica">Actualizar esta tasa automáticamente todos los días desde el Banco Central de Venezuela (BCV)</label></div>' +
            '<p class="text-muted" style="margin:4px 0 10px;font-size:12.5px">Con esto activado ya no hace falta digitarla cada día — BIOsoft la trae sola del BCV la primera vez que alguien del laboratorio entra cada día. Si algún día necesitas corregirla a mano (ej. mientras no haya internet), desactívala un momento.</p>'
          : "") +
        '<div id="moneda-manual-box" class="' + (moneda.automatico ? "hidden" : "") + '">' +
        '<div class="form-grid" style="align-items:end;margin-top:10px">' +
        '<div class="field"><label>Moneda adicional a mostrar (opcional)</label><select id="moneda-codigo">' +
        ["", "USD", "EUR", "VES", "Bs", "COP"].map(function (cod) { return '<option value="' + cod + '" ' + (cod === (moneda.codigo || "") ? "selected" : "") + ">" + (cod || "— Ninguna —") + "</option>"; }).join("") +
        "</select></div>" +
        '<div class="field"><label id="moneda-tasa-label">' + U.esc(etiquetaTasa(monedaBaseActual, moneda.codigo || "")) + '</label><input type="number" step="any" min="0" id="moneda-tasa" value="' + (moneda.tasa || "") + '" placeholder="Ej: 787.5196"/></div>' +
        '<div class="field"><label>Fecha Valor</label><input type="date" id="moneda-fecha" value="' + (moneda.fecha || hoyISO()) + '"/></div>' +
        decimalesInputHtml("moneda-decimales", moneda.codigo || "") +
        '<button type="button" class="btn btn-outline btn-sm" id="btn-guardar-moneda">' + U.icon("check") + " Guardar Moneda</button>" +
        "</div>" +
        '<p class="text-muted" id="moneda-ejemplo" style="margin:8px 0 0;font-size:12.5px">' + textoEjemploTasaCambio(monedaBaseActual, moneda) + "</p>" +
        "</div>" +
        '<div id="moneda-auto-box" class="' + (moneda.automatico ? "" : "hidden") + '" style="margin-top:10px">' +
        '<p class="text-muted" id="tasa-auto-estado" style="margin:0 0 8px;font-size:12.5px">' + U.esc(textoEstadoTasaAutomatica(moneda, tenant)) + "</p>" +
        '<button type="button" class="btn btn-outline btn-sm" id="btn-actualizar-tasa-ahora">' + U.icon("history") + " Actualizar tasa ahora</button>" +
        "</div>" +
        "</fieldset>" +
        '<fieldset style="margin-bottom:14px"><legend>Monedas para la Súper Caja (cobro con varias monedas y métodos)</legend>' +
        '<p class="text-muted" style="margin-top:0;font-size:12.5px">Además de ' + U.esc(monedaBaseActual) + ' (tu moneda principal), agrega aquí las otras monedas que tus cajeros puedan recibir al cobrar una orden — típico en Venezuela: dólares, bolívares y/o pesos colombianos en un mismo cobro. Con esto activo, "Registrar Pago" y la Caja muestran varias líneas de moneda + método + monto, y calculan solas el total, cuánto falta y cuánto sobra según la tasa de cada una.</p>' +
        '<div id="monedas-caja-lista"></div>' +
        '<button type="button" class="btn btn-outline btn-sm" id="btn-agregar-moneda-caja" style="margin-top:4px">' + U.icon("plus") + " Agregar otra moneda</button>" +
        '<button type="button" class="btn btn-primary btn-sm" id="btn-guardar-monedas-caja" style="margin-top:8px;margin-left:8px">' + U.icon("check") + " Guardar Monedas de la Súper Caja</button>" +
        "</fieldset>" +
        '<div class="flex gap-2 wrap" style="margin-bottom:12px">' +
        '<input id="precio-search" placeholder="Buscar examen por nombre o código CUPS…" style="flex:1;min-width:220px"/>' +
        '<select id="precio-seccion"><option value="todas">Todas las secciones</option>' +
        (customExams.length ? C.seccionesEfectivas(tenant).concat([SECCION_REF_EXT]) : C.seccionesEfectivas(tenant)).map(function (s) { return '<option value="' + s.id + '" ' + (s.id === precioSeccionFiltro ? "selected" : "") + ">" + U.esc(s.nombre) + "</option>"; }).join("") +
        "</select>" +
        "</div>" +
        '<div class="table-wrap" style="max-height:480px;overflow-y:auto"><table><thead><tr><th>Examen</th><th>Sección</th><th>CUPS</th><th style="min-width:150px">Precio (' + U.esc(monedaBaseActual) + ')</th>' +
        (sedeListaPreciosId ? "<th>Origen</th>" : "") + "</tr></thead><tbody id=\"precios-tbody\"></tbody></table></div>" +
        (preciosRestringidos ? "" : '<button class="btn btn-primary" id="btn-guardar-precios" style="margin-top:14px">' + U.icon("check") + " Guardar Cambios</button>");
    }

    function renderPreciosTabla() {
      var term = U.normalizar(precioSearchTerm.trim());
      var todos = poolExamenes();
      var pool = todos
        .filter(function (e) { return precioSeccionFiltro === "todas" || e.seccion === precioSeccionFiltro; })
        .filter(function (e) { return !term || U.normalizar(e.nombre).indexOf(term) !== -1 || e.cups.indexOf(term) !== -1; });
      var colspanVacio = sedeListaPreciosId ? 5 : 4;
      // Columna "Origen" (solo viendo una sede puntual): deja clarísimo si
      // ESTE precio es propio de la sede elegida o si sigue heredando el
      // general — y, si es propio, deja quitarlo para volver a heredar sin
      // tener que poner el valor general a mano de nuevo. Se arma aparte
      // (no solo en el render inicial) porque también se vuelve a pintar
      // SOLA, sin tocar el resto de la fila, justo después de guardar ese
      // precio puntual con el botón "💾" de al lado.
      function celdaOrigenHtml(examId) {
        if (!sedeListaPreciosId) return "";
        return preciosPropiosDeSede[examId]
          ? '<td data-celda-origen="' + examId + '"><span class="badge badge-validado" title="Este precio es propio de esta sede">🏢 Propio de esta sede</span> ' + (preciosRestringidos ? "" : '<button type="button" class="btn btn-ghost btn-sm" data-quitar-precio-sede="' + examId + '" title="Quitar — volver a heredar el precio general">' + U.icon("x") + "</button>") + "</td>"
          : '<td data-celda-origen="' + examId + '"><span class="text-muted" style="font-size:12px">↩ Heredado del general</span></td>';
      }
      function wireCeldaOrigen(examId) {
        var b = document.querySelector('[data-quitar-precio-sede="' + examId + '"]');
        if (b) b.addEventListener("click", function () { quitarPrecioDeSedeClick(examId); });
      }
      document.getElementById("precios-tbody").innerHTML = pool.map(function (e) {
        var valor = preciosEditados.hasOwnProperty(e.id) ? preciosEditados[e.id] : precioDe(e.id);
        var insigniaExcel = preciosOrigen[e.id] === "excel" ? ' <span class="badge badge-preliminar" title="Este precio llegó de la última plantilla de Excel que subiste">📊 Excel</span>' : "";
        return "<tr data-precio-row='" + e.id + "'><td>" + U.esc(e.nombre) + insigniaExcel + "</td><td>" + resolverSeccionNombre(e.seccion) + "</td><td>" + e.cups + "</td>" +
          "<td><div class='flex gap-1' style='align-items:flex-start'><div style='flex:1;min-width:90px'><input type='text' inputmode='decimal' data-precio-exam='" + e.id + "' value='" + (valor || "") + "' placeholder='0' " + (preciosRestringidos ? "disabled" : "") + "/>" +
          '<span data-precio-equiv="' + e.id + '" class="text-muted" style="display:block;font-size:11px;margin-top:2px">' + equivalenteMonedaTexto(valor) + "</span></div>" +
          (preciosRestringidos ? "" : "<button type='button' class='btn btn-outline btn-sm' data-guardar-precio='" + e.id + "' title='Guardar este precio'>" + U.icon("check") + "</button>") + "</div></td>" + celdaOrigenHtml(e.id) + "</tr>";
      }).join("") || '<tr><td colspan="' + colspanVacio + '" class="text-muted">Sin resultados.</td></tr>';
      // Solo actualiza preciosEditados[] y el equivalente en pantalla al
      // escribir — NUNCA guarda ni vuelve a pintar la tabla en cada tecla
      // (antes sí lo hacía al salir del campo, lo que reconstruía TODA la
      // tabla de golpe: con una lista larga, el cursor/foco se perdía a
      // media digitación, volviendo muy lento cargar varios precios
      // seguidos). Para guardar YA ese precio puntual, sin esperar al
      // final, está el botón "💾" junto al campo (ver data-guardar-precio
      // más abajo) — guarda solo esa fila, sin recargar ni salir de la
      // pantalla. Para varios de una vez, sigue estando "Guardar Cambios"
      // más abajo de toda la tabla.
      document.querySelectorAll("[data-precio-exam]").forEach(function (inp) {
        inp.addEventListener("input", function () {
          var precio = U.parseMonto(inp.value);
          preciosEditados[inp.dataset.precioExam] = precio;
          var equiv = document.querySelector('[data-precio-equiv="' + inp.dataset.precioExam + '"]');
          if (equiv) equiv.textContent = equivalenteMonedaTexto(precio);
        });
        // Enter guarda este precio de una vez (igual que hacer clic en el
        // botón "💾" de al lado) — y, sobre todo, nunca debe disparar
        // ninguna acción por fuera de esta pantalla (este campo no vive
        // dentro de ningún <form>, pero se bloquea explícitamente por si
        // acaso, para que jamás "salte" de pantalla sin que el usuario lo
        // pida).
        inp.addEventListener("keydown", function (e) {
          if (e.key !== "Enter") return;
          e.preventDefault();
          var btn = document.querySelector('[data-guardar-precio="' + inp.dataset.precioExam + '"]');
          if (btn) btn.click();
          // Después de guardar con Enter, salta solo al siguiente precio de
          // la lista (como una hoja de cálculo) — para cargar muchos
          // precios seguidos sin tocar el mouse ni la pantalla para nada.
          var todosInputs = Array.prototype.slice.call(document.querySelectorAll("[data-precio-exam]"));
          var idx = todosInputs.indexOf(inp);
          var siguiente = todosInputs[idx + 1];
          if (siguiente) { siguiente.focus(); siguiente.select(); }
        });
      });
      document.querySelectorAll("[data-guardar-precio]").forEach(function (b) {
        b.addEventListener("click", function () {
          var examId = b.dataset.guardarPrecio;
          var inp = document.querySelector('[data-precio-exam="' + examId + '"]');
          var precio = U.parseMonto(inp.value);
          S.cotizador.setPrecio(tenantId, examId, precio, "manual", sedeListaPreciosId);
          delete preciosEditados[examId];
          precios[examId] = precio;
          if (sedeListaPreciosId) preciosPropiosDeSede[examId] = true;
          preciosOrigen[examId] = "manual";
          inp.value = precio || "";
          U.toast(sedeListaPreciosId ? "Precio de esta sede guardado." : "Precio guardado.", "success");
          // Solo repinta la celda de "Origen" de ESTA fila (si aplica) —
          // el resto de la tabla, el scroll y el foco quedan intactos,
          // para poder seguir guardando el siguiente precio de inmediato.
          var fila = document.querySelector('[data-precio-row="' + examId + '"]');
          var celdaVieja = fila ? fila.querySelector('[data-celda-origen]') : null;
          if (celdaVieja) { celdaVieja.outerHTML = celdaOrigenHtml(examId); wireCeldaOrigen(examId); }
        });
      });
      function quitarPrecioDeSedeClick(examId) {
        S.cotizador.quitarPrecioDeSede(tenantId, examId, sedeListaPreciosId);
        delete preciosPropiosDeSede[examId];
        var general = S.cotizador.listPrecios(tenantId).filter(function (p) { return p.examId === examId; })[0];
        precios[examId] = general ? general.precio : 0;
        U.toast("Se quitó el precio propio — esta sede vuelve a usar el precio general.", "success");
        renderPreciosTabla();
      }
      document.querySelectorAll("[data-quitar-precio-sede]").forEach(function (b) {
        b.addEventListener("click", function () { quitarPrecioDeSedeClick(b.dataset.quitarPrecioSede); });
      });
    }

    function equivalenteMonedaTexto(valorBase) {
      return C.textoEquivalentesOtrasMonedas(tenant, valorBase || 0, "≈");
    }

    function renderMonedasCajaLista() {
      var monedaBaseActual = C.monedaBaseLabel(tenant);
      var cont = document.getElementById("monedas-caja-lista");
      if (!cont) return;
      if (!monedasCajaEditadas.length) {
        cont.innerHTML = '<p class="text-muted" style="font-size:12.5px;margin:4px 0">Todavía no agregaste ninguna moneda adicional — por ahora la Súper Caja solo ofrece ' + U.esc(monedaBaseActual) + '.</p>';
        return;
      }
      cont.innerHTML = monedasCajaEditadas.map(function (m, i) {
        return '<div class="form-grid" style="align-items:end;margin-bottom:6px" data-mc-row="' + i + '">' +
          '<div class="field"><label>Código</label><input type="text" maxlength="6" data-mc-codigo value="' + U.esc(m.codigo || "") + '" placeholder="Ej: USD"/></div>' +
          '<div class="field"><label data-mc-label>' + U.esc(etiquetaTasa(monedaBaseActual, m.codigo || "")) + '</label><input type="number" step="any" min="0" data-mc-tasa value="' + (m.tasa || "") + '" placeholder="Tasa del día"/></div>' +
          '<div class="field" style="max-width:100px"><label title="Cuántos decimales mostrar para esta moneda — vacío = automático">Decimales</label><input type="number" min="0" max="8" step="1" data-mc-decimales value="' + (m.decimales != null ? m.decimales : "") + '" placeholder="Auto"/></div>' +
          '<button type="button" class="btn btn-ghost btn-sm" data-mc-quitar="' + i + '" title="Quitar esta moneda">' + U.icon("x") + "</button>" +
          "</div>";
      }).join("");
      monedasCajaEditadas.forEach(function (m, i) {
        var row = cont.querySelector('[data-mc-row="' + i + '"]');
        var inpCodigo = row.querySelector("[data-mc-codigo]");
        var lbl = row.querySelector("[data-mc-label]");
        inpCodigo.addEventListener("input", function (e) {
          m.codigo = e.target.value.trim().toUpperCase();
          lbl.textContent = etiquetaTasa(monedaBaseActual, m.codigo);
        });
        row.querySelector("[data-mc-tasa]").addEventListener("input", function (e) { m.tasa = parseFloat(e.target.value) || 0; });
        row.querySelector("[data-mc-decimales]").addEventListener("input", function (e) { m.decimales = e.target.value; });
        row.querySelector("[data-mc-quitar]").addEventListener("click", function () {
          monedasCajaEditadas.splice(i, 1);
          renderMonedasCajaLista();
        });
      });
    }
    function wireMonedasCaja() {
      if (monedasCajaEditadas === null) {
        var mapaDecimales = tenant.decimalesMoneda || {};
        monedasCajaEditadas = (tenant.monedasCaja || []).map(function (m) { return { codigo: m.codigo, tasa: m.tasa, decimales: typeof mapaDecimales[m.codigo] === "number" ? mapaDecimales[m.codigo] : "" }; });
      }
      renderMonedasCajaLista();
      document.getElementById("btn-agregar-moneda-caja").addEventListener("click", function () {
        monedasCajaEditadas.push({ codigo: "", tasa: 0, decimales: "" });
        renderMonedasCajaLista();
      });
      document.getElementById("btn-guardar-monedas-caja").addEventListener("click", function () {
        var monedaBaseActual = C.monedaBaseLabel(tenant);
        var vistos = {};
        for (var i = 0; i < monedasCajaEditadas.length; i++) {
          var m = monedasCajaEditadas[i];
          if (!m.codigo && !m.tasa) continue;
          if (!m.codigo || m.tasa <= 0) { U.toast("Revisa la moneda #" + (i + 1) + ": falta el código o la tasa.", "error"); return; }
          if (m.codigo === monedaBaseActual) { U.toast('"' + m.codigo + '" ya es tu moneda principal — no hace falta agregarla aparte.', "error"); return; }
          if (vistos[m.codigo]) { U.toast('La moneda "' + m.codigo + '" está repetida.', "error"); return; }
          vistos[m.codigo] = true;
        }
        var limpio = monedasCajaEditadas.filter(function (m) { return m.codigo && m.tasa > 0; });
        tenant.monedasCaja = limpio;
        var mapaDecimalesNuevo = tenant.decimalesMoneda || {};
        limpio.forEach(function (m) { mapaDecimalesNuevo = conDecimalesDeMoneda(mapaDecimalesNuevo, m.codigo, m.decimales); });
        tenant.decimalesMoneda = mapaDecimalesNuevo;
        S.updateTenant(tenantId, { monedasCaja: limpio, decimalesMoneda: mapaDecimalesNuevo });
        monedasCajaEditadas = limpio.map(function (m) { return { codigo: m.codigo, tasa: m.tasa, decimales: m.decimales }; });
        U.toast("Monedas de la Súper Caja guardadas.", "success");
        renderMonedasCajaLista();
      });
    }
    // Filas de la lista de precios en el orden en que se imprimen (ver
    // pdf-lista-precios.js): por sección, y dentro de cada sección por
    // nombre de examen — igual que como ya se ve la tabla en pantalla.
    // convenioId vacío/null = lista PARTICULAR (precio regular); con un
    // convenio puntual, cada examen sale ya con su precio EFECTIVO para
    // ese convenio (precio especial > descuento general > precio regular,
    // ver precioConConvenio más arriba).
    function filasListaPrecios(convenioId) {
      var pool = poolExamenes().slice().sort(function (a, b) {
        var sa = resolverSeccionNombre(a.seccion), sb = resolverSeccionNombre(b.seccion);
        return sa === sb ? a.nombre.localeCompare(b.nombre) : sa.localeCompare(sb);
      });
      return pool.map(function (e) {
        return { seccion: resolverSeccionNombre(e.seccion), nombre: e.nombre, cups: e.cups, precio: precioConConvenio(e.id, convenioId) };
      });
    }

    function wirePrecios() {
      renderPreciosTabla();
      wireMonedasCaja();
      var btnPreciosPdf = document.getElementById("btn-descargar-precios-pdf");
      if (btnPreciosPdf) btnPreciosPdf.addEventListener("click", function () {
        var bytes = BIO_PDF_LISTA_PRECIOS.buildListaPreciosPDF(filasListaPrecios(null), tenant, "LISTA DE PRECIOS" + (sedeListaPreciosId ? " — " + (C.sedeNombre(tenant, sedeListaPreciosId) || "") : ""), "Precios particulares, sin convenio — vigentes al " + new Date().toLocaleDateString("es-CO"));
        U.downloadBytes(bytes, "Lista_Precios_" + tenant.nombre.replace(/\s+/g, "_") + ".pdf");
      });
      document.getElementById("precio-search").addEventListener("input", function (e) { precioSearchTerm = e.target.value; renderPreciosTabla(); });
      document.getElementById("precio-seccion").addEventListener("change", function (e) { precioSeccionFiltro = e.target.value; renderPreciosTabla(); });
      var selSedePrecios = document.getElementById("sel-sede-precios");
      if (selSedePrecios) {
        selSedePrecios.addEventListener("change", function () {
          sedeListaPreciosId = selSedePrecios.value;
          preciosEditados = {};
          cargar();
        });
      }
      // Cambiar la moneda base o la moneda adicional actualiza al instante
      // la etiqueta de la tasa y el ejemplo, para que quede claro el sentido
      // del cálculo ANTES de guardar (evita el error típico de configurarla
      // al revés y terminar mostrando un equivalente absurdo).
      function refrescarEtiquetasMoneda() {
        var baseElegida = document.getElementById("moneda-base").value;
        var codigo = document.getElementById("moneda-codigo").value;
        document.getElementById("moneda-tasa-label").textContent = etiquetaTasa(baseElegida, codigo);
        var tasa = parseFloat(document.getElementById("moneda-tasa").value) || 0;
        var fecha = document.getElementById("moneda-fecha").value;
        document.getElementById("moneda-ejemplo").textContent = textoEjemploTasaCambio(baseElegida, { codigo: codigo, tasa: tasa });
        document.getElementById("moneda-resumen-box").innerHTML = resumenMonedaHtml(baseElegida, { codigo: codigo, tasa: tasa, fecha: fecha });
      }
      // Al cambiar de moneda (base o adicional), el campo "Decimales" pasa
      // a mostrar lo que YA esté guardado para esa moneda en particular
      // (si nada, queda en "Auto") — así nunca se guarda sin querer el
      // valor que tenía la moneda anterior en el mismo campo.
      function refrescarDecimalesMoneda() {
        var mapa = tenant.decimalesMoneda || {};
        var baseElegida = document.getElementById("moneda-base").value;
        var codigoAdicional = document.getElementById("moneda-codigo").value;
        var inpBaseDec = document.getElementById("moneda-base-decimales");
        var inpAdicDec = document.getElementById("moneda-decimales");
        if (inpBaseDec) inpBaseDec.value = typeof mapa[baseElegida] === "number" ? mapa[baseElegida] : "";
        if (inpAdicDec) inpAdicDec.value = codigoAdicional && typeof mapa[codigoAdicional] === "number" ? mapa[codigoAdicional] : "";
      }
      document.getElementById("moneda-base").addEventListener("change", refrescarEtiquetasMoneda);
      document.getElementById("moneda-base").addEventListener("change", refrescarDecimalesMoneda);
      document.getElementById("moneda-codigo").addEventListener("change", refrescarEtiquetasMoneda);
      document.getElementById("moneda-codigo").addEventListener("change", refrescarDecimalesMoneda);
      document.getElementById("moneda-tasa").addEventListener("input", refrescarEtiquetasMoneda);
      document.getElementById("moneda-fecha").addEventListener("change", refrescarEtiquetasMoneda);
      document.getElementById("btn-guardar-moneda").addEventListener("click", function () {
        var monedaBase = document.getElementById("moneda-base").value;
        var codigo = document.getElementById("moneda-codigo").value;
        var tasa = parseFloat(document.getElementById("moneda-tasa").value) || 0;
        var fecha = document.getElementById("moneda-fecha").value || hoyISO();
        if (codigo && monedaBase === codigo) { U.toast("La moneda adicional no puede ser la misma que la moneda de tus precios.", "error"); return; }
        var monedaAdicional = codigo && tasa > 0 ? { codigo: codigo, tasa: tasa, fecha: fecha, actualizada: new Date().toISOString() } : null;
        tenant.monedaBase = monedaBase;
        tenant.monedaAdicional = monedaAdicional;
        var mapaDecimales = tenant.decimalesMoneda || {};
        mapaDecimales = conDecimalesDeMoneda(mapaDecimales, monedaBase, document.getElementById("moneda-base-decimales").value);
        if (codigo) mapaDecimales = conDecimalesDeMoneda(mapaDecimales, codigo, document.getElementById("moneda-decimales").value);
        tenant.decimalesMoneda = mapaDecimales;
        S.updateTenant(tenantId, { monedaBase: monedaBase, monedaAdicional: monedaAdicional, decimalesMoneda: mapaDecimales });
        U.toast(monedaAdicional ? "Moneda y tasa de cambio guardadas." : "Moneda guardada.", "success");
        build();
      });
      // Tasa automática del BCV (solo Venezuela) — ver tasa-bcv.js.
      var chkTasaAutomatica = document.getElementById("f-tasa-automatica");
      if (chkTasaAutomatica) {
        var btnActualizarAhora = document.getElementById("btn-actualizar-tasa-ahora");
        function actualizarTasaAhora(avisarSiYaEstaba) {
          btnActualizarAhora.disabled = true;
          var textoOriginal = btnActualizarAhora.innerHTML;
          btnActualizarAhora.innerHTML = "Actualizando…";
          // Se actualiza tenant.monedaBase ANTES de decidir qué tasa pedir
          // (antes se hacía después de ya haber llamado a
          // codigoAdicionalBCV/obtenerTasaBCV, así que si alguien acababa
          // de cambiar la moneda en el selector sin guardar primero, la
          // tasa seguía pidiéndose para la moneda VIEJA).
          tenant.monedaBase = document.getElementById("moneda-base").value;
          var monedaExtranjera = BIO_TASA_BCV.monedaExtranjeraBCV(tenant);
          if (!monedaExtranjera) {
            U.toast("La tasa automática del BCV solo existe para dólares o euros.", "error");
            btnActualizarAhora.disabled = false; btnActualizarAhora.innerHTML = textoOriginal;
            return;
          }
          BIO_TASA_BCV.obtenerTasaBCV(monedaExtranjera).then(function (tasa) {
            var nuevaMoneda = { codigo: BIO_TASA_BCV.codigoAdicionalBCV(tenant), tasa: tasa, fecha: hoyISO(), actualizada: new Date().toISOString(), automatico: true };
            tenant.monedaAdicional = nuevaMoneda;
            S.updateTenant(tenantId, { monedaBase: tenant.monedaBase, monedaAdicional: nuevaMoneda });
            U.toast("Tasa actualizada desde el BCV: " + tasa.toLocaleString("es-VE", { maximumFractionDigits: 4 }) + " Bs/" + monedaExtranjera + ".", "success");
            build();
          }).catch(function (err) {
            console.error("BIOsoft: no se pudo traer la tasa del BCV ->", err);
            U.toast("No se pudo conectar con el servicio de tasa — intenta de nuevo en un momento.", "error");
            btnActualizarAhora.disabled = false;
            btnActualizarAhora.innerHTML = textoOriginal;
          });
        }
        if (btnActualizarAhora) btnActualizarAhora.addEventListener("click", function () { actualizarTasaAhora(); });
        chkTasaAutomatica.addEventListener("change", function () {
          var activar = chkTasaAutomatica.checked;
          var monedaBase = document.getElementById("moneda-base").value;
          tenant.monedaBase = monedaBase;
          if (activar) {
            tenant.monedaAdicional = Object.assign({}, tenant.monedaAdicional, { automatico: true, codigo: BIO_TASA_BCV.codigoAdicionalBCV(tenant) });
            S.updateTenant(tenantId, { monedaBase: monedaBase, monedaAdicional: tenant.monedaAdicional });
            build();
            // Si nunca se había traído ninguna tasa (laboratorio nuevo
            // activando esto por primera vez), se trae de una vez — así no
            // se queda con la tasa automática activada pero en 0.
            if (!tenant.monedaAdicional.tasa) {
              setTimeout(function () { var b = document.getElementById("btn-actualizar-tasa-ahora"); if (b) b.click(); }, 50);
            }
          } else {
            tenant.monedaAdicional = Object.assign({}, tenant.monedaAdicional, { automatico: false });
            S.updateTenant(tenantId, { monedaBase: monedaBase, monedaAdicional: tenant.monedaAdicional });
            build();
          }
        });
      }
      var btnGuardarPrecios = document.getElementById("btn-guardar-precios");
      if (btnGuardarPrecios) btnGuardarPrecios.addEventListener("click", function () {
        var pares = Object.keys(preciosEditados).map(function (examId) { return { examId: examId, precio: preciosEditados[examId] }; });
        if (!pares.length) { U.toast("No hay cambios para guardar.", "error"); return; }
        S.cotizador.bulkSetPrecios(tenantId, pares, "manual", sedeListaPreciosId);
        preciosEditados = {};
        U.toast(sedeListaPreciosId ? "Precios de esta sede guardados." : "Precios guardados.", "success");
        cargar();
      });
      var btnDescargarPlantillaPrecios = document.getElementById("btn-descargar-plantilla");
      if (btnDescargarPlantillaPrecios) btnDescargarPlantillaPrecios.addEventListener("click", descargarPlantillaExcel);
      var inputExcelPrecios = document.getElementById("input-excel-precios");
      if (inputExcelPrecios) inputExcelPrecios.addEventListener("change", subirExcelPrecios);
    }

    function descargarPlantillaExcel() {
      var filas = C.EXAMENES.map(function (e) {
        return { CUPS: e.cups, Examen: e.nombre, Seccion: C.seccionNombre(e.seccion), Precio: precioDe(e.id) || "" };
      });
      var ws = XLSX.utils.json_to_sheet(filas);
      var wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Precios");
      XLSX.writeFile(wb, "Plantilla_Precios_BIOsoft.xlsx");
    }

    // En Colombia un mismo código CUPS suele agrupar varias pruebas
    // específicas distintas, y cada laboratorio (o laboratorio de
    // referencia) le da su propio significado interno. Por eso un CUPS
    // igual entre el catálogo de BIOsoft y el archivo del cliente NO
    // garantiza que sea el mismo examen — hay que comparar también el
    // nombre antes de aplicar el precio a ciegas.
    var PALABRAS_VACIAS = ["de", "del", "la", "el", "los", "las", "en", "y", "a", "con", "por", "al", "para", "sin", "con"];
    function palabrasSignificativas(nombre) {
      return U.normalizar(nombre).toUpperCase().split(/[^A-Z0-9]+/).filter(function (w) {
        return w.length > 2 && PALABRAS_VACIAS.indexOf(w.toLowerCase()) === -1;
      });
    }
    function pareceMismoExamen(nombreCatalogo, nombreArchivo) {
      var wa = palabrasSignificativas(nombreCatalogo);
      var wb = palabrasSignificativas(nombreArchivo);
      return wa.some(function (w) { return wb.indexOf(w) !== -1; });
    }

    // Emparejar por NOMBRE cuando el archivo no trae CUPS (o su CUPS no
    // coincide con nada del catálogo) — caso real: laboratorios de
    // Venezuela que no manejan código CUPS en su lista de precios. Primero
    // busca un nombre IDÉNTICO (ignorando tildes/mayúsculas); si no hay,
    // busca por palabras en común, exigiendo que la MAYORÍA de las
    // palabras del lado más corto coincidan (umbral RATIO_MINIMO) — no
    // basta compartir una sola palabra genérica como "examen" o "general",
    // que aparece por igual en decenas de exámenes sin relación entre sí
    // (bug real detectado en pruebas: "Examen Inventado Que No Existe"
    // emparejaba con "Coprológico (Examen General de Heces)" solo por la
    // palabra "examen"). Ante un empate entre dos candidatos igual de
    // parecidos, prefiere no adivinar.
    var RATIO_MINIMO_COINCIDENCIA_NOMBRE = 0.6;
    function mejorCoincidenciaPorNombre(examenes, nombreArchivo) {
      if (!nombreArchivo) return null;
      var nombreNorm = U.normalizar(nombreArchivo).toUpperCase();
      var exactos = examenes.filter(function (ex) { return U.normalizar(ex.nombre).toUpperCase() === nombreNorm; });
      if (exactos.length === 1) return exactos[0];
      var wArchivo = palabrasSignificativas(nombreArchivo);
      if (!wArchivo.length) return null;
      var candidatos = examenes.map(function (ex) {
        var wCat = palabrasSignificativas(ex.nombre);
        var comunes = wCat.filter(function (w) { return wArchivo.indexOf(w) !== -1; }).length;
        var masCorto = Math.min(wArchivo.length, wCat.length);
        var ratio = masCorto ? comunes / masCorto : 0;
        return { ex: ex, comunes: comunes, ratio: ratio };
      }).filter(function (c) { return c.comunes > 0 && c.ratio >= RATIO_MINIMO_COINCIDENCIA_NOMBRE; })
        .sort(function (a, b) { return b.ratio - a.ratio || b.comunes - a.comunes; });
      if (!candidatos.length) return null;
      if (candidatos.length > 1 && candidatos[0].ratio === candidatos[1].ratio && candidatos[0].comunes === candidatos[1].comunes) return null;
      return candidatos[0].ex;
    }

    function subirExcelPrecios(e) {
      var file = e.target.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function (ev) {
        try {
          var wb = XLSX.read(new Uint8Array(ev.target.result), { type: "array" });
          var examenPorCups = {};
          C.EXAMENES.forEach(function (ex) { examenPorCups[ex.cups] = ex; });
          var matchesPorExamId = {}; // dedupe: el mismo CUPS puede repetirse en varias hojas
          var personalizadosPorClave = {};
          var filasConCupsYPrecio = 0;
          var seEncontroEncabezado = false;

          wb.SheetNames.forEach(function (nombreHoja) {
            var filas = XLSX.utils.sheet_to_json(wb.Sheets[nombreHoja], { header: 1, defval: "" });
            var encabezado = ubicarEncabezado(filas);
            if (!encabezado) return;
            seEncontroEncabezado = true;
            for (var i = encabezado.fila + 1; i < filas.length; i++) {
              var fila = filas[i];
              var cups = normalizarCups(fila[encabezado.colCups]);
              var celdaPrecio = fila[encabezado.colPrecio];
              var precio = typeof celdaPrecio === "number" ? celdaPrecio : parseFloat(String(celdaPrecio).replace(/[^0-9,.\-]/g, "").replace(/\./g, "").replace(",", "."));
              if (!cups || isNaN(precio)) continue;
              filasConCupsYPrecio++;
              var nombreArchivo = encabezado.colNombre !== -1 ? String(fila[encabezado.colNombre] || "").trim() : "";
              var exam = examenPorCups[cups];
              // Toda fila con nombre entra a la lista personalizada del
              // laboratorio TAL CUAL viene en su archivo (sea que su CUPS
              // también exista en el catálogo global o no) — así su lista
              // de exámenes queda completa y con SU propio nombre, sin
              // depender de que el catálogo de BIOsoft use ese mismo nombre
              // para ese código.
              //
              // La clave de "ya lo vi" es CUPS + NOMBRE, NUNCA solo el
              // CUPS — en archivos reales es común que un mismo CUPS (o un
              // código genérico "0"/"sin asignar") se repita en decenas de
              // exámenes COMPLETAMENTE DISTINTOS (bug real reportado: un
              // archivo con 29 exámenes distintos — ECG, FISH, VIH,
              // Eritrosedimentación...— todos bajo el código "0" quedaba
              // con solo 1 de los 29, porque el resto se iba sobrescribiendo
              // uno a otro al usar el CUPS solo como clave).
              if (nombreArchivo) {
                var clave = cups + "::" + nombreArchivo.trim().toUpperCase();
                personalizadosPorClave[clave] = { cups: cups, nombre: nombreArchivo, precio: precio };
              }
              // Si el CUPS también coincide con un examen del catálogo
              // global, se ofrece por separado (con revisión) actualizar
              // también el precio de ESE examen del catálogo.
              if (exam) {
                matchesPorExamId[exam.id] = {
                  examId: exam.id, cups: cups, nombreCatalogo: exam.nombre, nombreArchivo: nombreArchivo, precio: precio,
                  confiable: !nombreArchivo || pareceMismoExamen(exam.nombre, nombreArchivo)
                };
              }
            }
          });

          var matches = Object.keys(matchesPorExamId).map(function (k) { return matchesPorExamId[k]; });
          var personalizados = Object.keys(personalizadosPorClave).map(function (k) { return personalizadosPorClave[k]; });

          if (!matches.length && !personalizados.length) {
            var msg = !seEncontroEncabezado
              ? "No encontramos columnas de código y precio en el archivo. Verifica que tenga encabezados como \"CUPS\" o \"Código\", y \"Tarifa\", \"Precio\" o \"Valor\"."
              : "Encontramos " + filasConCupsYPrecio + " fila(s) con CUPS y precio, pero ninguno coincide con los códigos de exámenes de tu catálogo.";
            U.toast(msg, "error");
            return;
          }

          // Si el laboratorio ya activó "mostrar solo mis exámenes" (el
          // interruptor de Catálogo → tenant.catalogoSoloPropios), el
          // catálogo de fábrica ya está oculto en TODO el sistema,
          // incluidas las Órdenes de Laboratorio — así que ya no tiene
          // sentido guardar estos exámenes como la lista "liviana" de
          // solo-precio (solo se ve dentro del Cotizador, nunca sirve
          // para crear una orden real). En ese modo se promueven de una
          // vez a exámenes REALES de su catálogo propio (ver
          // promoverACatalogoPropio) para que también queden disponibles
          // al crear órdenes. Tampoco tiene sentido pedirle que revise/
          // confirme precios de exámenes del catálogo de fábrica que ni
          // siquiera va a ver — esos "matches" se ignoran sin más.
          var resumenPropio = null;
          if (personalizados.length) {
            if (tenant.catalogoSoloPropios) resumenPropio = promoverACatalogoPropio(personalizados);
            else S.cotizador.bulkUpsertExamenesPersonalizados(tenantId, personalizados);
          }

          if (!matches.length || tenant.catalogoSoloPropios) {
            var mensajePersonalizados = !personalizados.length
              ? "No se encontraron exámenes nuevos para agregar."
              : tenant.catalogoSoloPropios
                ? (resumenPropio.creados + resumenPropio.actualizados) + " examen(es) de tu catálogo propio agregados/actualizados (ya disponibles también en Órdenes de Laboratorio)."
                : personalizados.length + " examen(es) de tu lista agregados/actualizados.";
            U.toast(
              mensajePersonalizados +
              (matches.length && tenant.catalogoSoloPropios ? " (Se ignoraron " + matches.length + " coincidencia(s) con el catálogo de fábrica, que tienes oculto.)" : ""),
              personalizados.length ? "success" : "error"
            );
            cargar();
            return;
          }
          abrirConfirmarPreciosCatalogo(matches, personalizados.length);
        } catch (err) {
          U.toast("No se pudo leer el archivo: " + err.message, "error");
        }
      };
      reader.readAsArrayBuffer(file);
    }

    // Convierte los exámenes "personalizados" livianos de la Lista de
    // Precios (solo CUPS + nombre + precio, pensados originalmente nada
    // más que para cotizar) en exámenes REALES de
    // tenant.examenesPersonalizados — con una sección y un parámetro de
    // resultado libre ("Resultado", tipo texto) — para que con "Mostrar
    // solo mis exámenes" activado el laboratorio los pueda seguir usando
    // también en Órdenes de Laboratorio y Resultados, no solo en el
    // Cotizador (donde antes vivían solos, bajo "Referencia Externa").
    //
    // La SECCIÓN de cada uno se adivina en dos pasos: 1) por su CUPS, si
    // coincide con un examen del catálogo de fábrica, se usa la MISMA
    // sección de ese examen (un CUPS de Hematología cae en Hematología,
    // aunque el nombre sea distinto); 2) si no, por palabras clave de su
    // NOMBRE (ver C.seccionPorNombre en catalog.js) — necesario porque el
    // catálogo de fábrica de BIOsoft solo trae un set base (~150
    // exámenes), así que la gran mayoría de un catálogo de referencia
    // real (puede traer miles) no tiene NINGÚN CUPS en común con él. Así
    // el catálogo propio queda organizado por sección "como si fueran
    // los exámenes precargados", en vez de amontonado todo en una sola
    // lista plana que obliga a buscar cada examen por nombre. Solo
    // cuando ninguna de las dos pistas acierta cae en la sección
    // genérica "Mi Lista de Precios" (100% reasignable después, examen
    // por examen, desde Catálogo). Usa el
    // Código de re-subida (codigoExcel) = CUPS + nombre, NUNCA solo el
    // CUPS — mismo motivo que en subirExcelPrecios: un archivo real puede
    // traer decenas de exámenes distintos bajo un mismo CUPS genérico
    // ("0", "sin asignar"...), y usar solo el CUPS como clave los
    // aplastaría a todos en uno solo. Así, volver a subir el mismo Excel
    // ACTUALIZA cada examen en vez de duplicarlo, sin perder ninguno.
    function promoverACatalogoPropio(personalizados) {
      var examenPorCups = {};
      C.EXAMENES.forEach(function (ex) { examenPorCups[ex.cups] = ex; });
      var seccionCatchAll = null;
      function seccionDestino(cups, nombre) {
        var factoryExam = examenPorCups[cups];
        if (factoryExam) return factoryExam.seccion;
        var porNombre = C.seccionPorNombre(nombre);
        if (porNombre) return porNombre;
        if (!seccionCatchAll) {
          seccionCatchAll = (tenant.seccionesPersonalizadas || []).filter(function (s) { return s.nombre === "Mi Lista de Precios"; })[0];
          if (!seccionCatchAll) seccionCatchAll = C.crearSeccionPersonalizada(tenant, "Mi Lista de Precios");
        }
        return seccionCatchAll.id;
      }
      function clave(p) { return p.cups + "::" + String(p.nombre || "").trim().toUpperCase(); }
      var grupos = personalizados.map(function (p) {
        return {
          codigoExcel: clave(p), nombre: p.nombre, seccion: seccionDestino(p.cups, p.nombre), cups: p.cups,
          metodo: "", muestra: "", tubo: "seco", parametros: [C.texto("RESULTADO", "Resultado", "")]
        };
      });
      var resumen = C.bulkUpsertExamenesPersonalizadosCompletos(tenant, grupos);
      var precioPorClave = {};
      personalizados.forEach(function (p) { precioPorClave[clave(p)] = p.precio; });
      var pares = tenant.examenesPersonalizados.filter(function (ex) {
        return ex.origen === "excel" && precioPorClave[ex.codigoExcel] != null;
      }).map(function (ex) {
        return { examId: ex.id, precio: precioPorClave[ex.codigoExcel] };
      });
      if (pares.length) S.cotizador.bulkSetPrecios(tenantId, pares, "excel", sedeListaPreciosId);
      S.updateTenant(tenantId, { examenesPersonalizados: tenant.examenesPersonalizados, seccionesPersonalizadas: tenant.seccionesPersonalizadas });
      return resumen;
    }

    // Antes de sobrescribir el precio de un examen de TU catálogo (a
    // diferencia de los personalizados, que siempre son nuevos y sin riesgo
    // de choque), mostramos una revisión: si el nombre del archivo no se
    // parece al del catálogo, lo dejamos SIN marcar para que el usuario
    // decida — evita que un CUPS reciclado le cambie el precio a un examen
    // que en realidad es otro completamente distinto.
    function abrirConfirmarPreciosCatalogo(matches, totalPersonalizados) {
      matches.sort(function (a, b) { return (a.confiable === b.confiable) ? 0 : a.confiable ? 1 : -1; });
      var dudosos = matches.filter(function (m) { return !m.confiable; }).length;
      var wrap = U.openModal(
        '<h3 class="modal-title">Confirmar precios de tu catálogo (' + matches.length + ')</h3>' +
        '<p class="text-muted" style="margin-top:0">Un mismo código CUPS a veces corresponde a exámenes distintos entre tu catálogo y el archivo. Revisa especialmente las filas en rojo (el nombre del archivo no se parece al de tu catálogo) antes de aplicar el precio.' +
        (dudosos ? " Encontramos <b>" + dudosos + " caso(s)</b> así, ya vienen sin marcar." : "") + "</p>" +
        '<div style="background:var(--surface-2);border:1px solid var(--border,#e2e8f0);border-radius:10px;padding:10px 14px;margin-bottom:12px;font-size:12.5px">' +
        '¿Tu archivo ES tu lista de precios completa y no quieres mezclarla con el catálogo de fábrica de BIOsoft? Esta opción convierte tu lista en tu propio catálogo real, utilizable también en Órdenes de Laboratorio. ' +
        '<button type="button" class="btn btn-outline btn-sm" id="conf-solo-propios" style="margin-left:6px">🗂️ Usar solo mi lista (ocultar catálogo de fábrica)</button>' +
        '</div>' +
        '<div class="flex gap-2" style="margin-bottom:8px"><button type="button" class="btn btn-ghost btn-sm" id="conf-marcar-todos">Marcar todos</button><button type="button" class="btn btn-ghost btn-sm" id="conf-desmarcar-todos">Desmarcar todos</button></div>' +
        '<div class="table-wrap" style="max-height:400px;overflow-y:auto"><table><thead><tr><th></th><th>CUPS</th><th>Tu catálogo</th><th>El archivo dice</th><th>Precio</th></tr></thead><tbody>' +
        matches.map(function (m) {
          return "<tr" + (m.confiable ? "" : " style='background:#fee2e2'") + ">" +
            "<td><input type='checkbox' data-conf-match='" + m.examId + "' " + (m.confiable ? "checked" : "") + "/></td>" +
            "<td>" + U.esc(m.cups) + "</td><td>" + U.esc(m.nombreCatalogo) + "</td><td>" + U.esc(m.nombreArchivo || "—") + "</td><td>" + fmtMoneda(m.precio) + "</td></tr>";
        }).join("") + "</tbody></table></div>" +
        '<div class="flex gap-2 justify-between" style="margin-top:14px"><button class="btn btn-ghost" data-modal-close>Cancelar</button><button class="btn btn-primary" id="conf-aplicar">' + U.icon("check") + " Aplicar precios marcados</button></div>"
      );
      wrap.querySelector("#conf-marcar-todos").addEventListener("click", function () {
        wrap.querySelectorAll("[data-conf-match]").forEach(function (c) { c.checked = true; });
      });
      wrap.querySelector("#conf-desmarcar-todos").addEventListener("click", function () {
        wrap.querySelectorAll("[data-conf-match]").forEach(function (c) { c.checked = false; });
      });
      // "Usar solo mi lista": convierte TODA la lista de precios del
      // laboratorio (la de este archivo y la de cualquier Excel anterior
      // — ver promoverACatalogoPropio) en exámenes reales de su catálogo
      // propio, y recién ahí activa tenant.catalogoSoloPropios (el mismo
      // interruptor de Configuración → Catálogo) para ocultar TODO el
      // catálogo de fábrica. Así los exámenes del laboratorio quedan
      // utilizables también en Órdenes de Laboratorio, no solo en el
      // Cotizador — antes este botón solo ocultaba el catálogo de fábrica
      // sin promover nada, y el laboratorio se quedaba sin NINGÚN examen
      // disponible para crear órdenes nuevas (bug real reportado). Las
      // coincidencias dudosas con el catálogo de fábrica se descartan sin
      // aplicar (ya no tiene sentido mirarlas: ese examen va a quedar
      // oculto de todas formas). 100% reversible desde Catálogo.
      wrap.querySelector("#conf-solo-propios").addEventListener("click", function () {
        var propiosStub = S.cotizador.listExamenesPersonalizados(tenantId);
        if (!propiosStub.length) { U.toast("No hay exámenes en tu lista de precios para convertir — sube tu Excel de precios primero.", "error"); return; }
        if (!confirm('¿Convertir tu lista de precios (' + propiosStub.length + ' examen(es)) en tu catálogo propio real, utilizable también en Órdenes de Laboratorio (no solo en Cotizaciones), y ocultar el catálogo de fábrica de BIOsoft? Cada examen queda con un campo de resultado libre que puedes refinar después desde Catálogo. No se va a aplicar ningún precio de las ' + matches.length + ' coincidencia(s) dudosas con el catálogo de fábrica. No se borra nada — puedes volver a "Mostrar todo" cuando quieras desde Catálogo.')) return;
        var precioPorExamId = {};
        S.cotizador.listPrecios(tenantId).forEach(function (p) { precioPorExamId[p.examId] = p.precio; });
        var personalizados = propiosStub.map(function (p) { return { cups: p.cups, nombre: p.nombre, precio: precioPorExamId[p.id] || 0 }; });
        var resumen = promoverACatalogoPropio(personalizados);
        tenant.catalogoSoloPropios = true;
        S.updateTenant(tenantId, { catalogoSoloPropios: true });
        S.addAudit(session.tenantId, session.nombre, session.rol, "CATALOGO_SOLO_PROPIOS_ON", "catalogo", tenantId,
          "Convirtió su lista de precios (" + propiosStub.length + " examen(es)) en catálogo propio real (sección \"Mi Lista de Precios\") y ocultó el catálogo de fábrica.");
        U.toast((resumen.creados + resumen.actualizados) + " examen(es) de tu lista ahora son parte de tu catálogo real, listos para usarse también en Órdenes de Laboratorio. El catálogo de fábrica quedó oculto.", "success");
        U.closeModal(wrap);
        cargar();
      });
      wrap.querySelector("#conf-aplicar").addEventListener("click", function () {
        var idsMarcados = Array.prototype.slice.call(wrap.querySelectorAll("[data-conf-match]:checked")).map(function (c) { return c.dataset.confMatch; });
        var pares = matches.filter(function (m) { return idsMarcados.indexOf(m.examId) !== -1; }).map(function (m) { return { examId: m.examId, precio: m.precio }; });
        if (pares.length) S.cotizador.bulkSetPrecios(tenantId, pares, "excel", sedeListaPreciosId);
        var partes = [];
        if (pares.length) partes.push(pares.length + " precio(s) de tu catálogo actualizados");
        if (totalPersonalizados) partes.push(totalPersonalizados + " examen(es) de referencia agregados a tu lista personalizada");
        U.toast((partes.join(" y ") || "Nada quedó marcado para aplicar") + ".", pares.length || totalPersonalizados ? "success" : "error");
        U.closeModal(wrap);
        cargar();
      });
    }

    // Los archivos de tarifas de laboratorios de referencia suelen traer
    // filas de título/sección antes del encabezado real, y a veces varias
    // columnas de tarifa (histórica, del año, la propia del laboratorio…).
    // Por eso buscamos la fila de encabezado en cualquiera de las primeras
    // filas de cada hoja, y si hay más de una columna de precio nos quedamos
    // con la última (la más específica, normalmente la tarifa propia del
    // laboratorio va al final).
    // Acepta "CUPS" tal cual, pero también "Código"/"Codigo"/"Cod" — muchos
    // laboratorios arman su propio Excel de precios con esa columna en vez
    // de llamarla "CUPS" literalmente (bug real reportado: un archivo con
    // columna "Código" se rechazaba de plano con "No encontramos columnas
    // de CUPS…", aunque esa columna sí traía el código correcto). También
    // acepta "examen"/"descripcion" para el nombre, no solo "nombre", y una
    // columna de precio encabezada solo con un año (ej. "2026" — "tarifa
    // vigente este año", muy común en archivos reales), no solo la
    // palabra "precio"/"tarifa"/"valor".
    //
    // Caso real reportado: un archivo con encabezado partido en DOS filas
    // por una celda combinada (ej. fila 1 solo trae "2026" en la columna
    // del precio — un título que combinado ocupa dos filas de alto — y
    // recién en la fila 2 aparecen "Código CUPS"/"Descripción"/etc. para
    // las demás columnas) se rechazaba igual: cada fila se revisaba SOLA,
    // así que ninguna fila por separado tenía a la vez código Y precio.
    // Ahora las pistas se acumulan fila por fila (code acá, precio más
    // abajo, cuentan igual) dentro de las primeras filas del archivo, y
    // los datos se toman a partir de la última fila que aportó alguna
    // pista — así ninguna de las dos quede a medias por estar partida.
    function ubicarEncabezado(filas) {
      var maxFilasABuscar = Math.min(filas.length, 15);
      var colCups = -1, colPrecio = -1, colNombre = -1, ultimaFilaConPista = -1;
      for (var f = 0; f < maxFilasABuscar; f++) {
        var fila = filas[f] || [];
        for (var c = 0; c < fila.length; c++) {
          var original = String(fila[c] || "").trim();
          var t = original.toLowerCase();
          if (colCups === -1 && (t.indexOf("cups") !== -1 || t.indexOf("cod") !== -1)) { colCups = c; ultimaFilaConPista = f; }
          if (colPrecio === -1 && (t.indexOf("tarifa") !== -1 || t.indexOf("precio") !== -1 || t.indexOf("valor") !== -1 || /^(19|20)\d{2}$/.test(original))) { colPrecio = c; ultimaFilaConPista = f; }
          if (colNombre === -1 && (t.indexOf("nombre") !== -1 || t.indexOf("examen") !== -1 || t.indexOf("descripcion") !== -1 || t.indexOf("descripción") !== -1)) { colNombre = c; ultimaFilaConPista = f; }
        }
        // El código (CUPS u otro) ya no es obligatorio para reconocer el
        // encabezado — un archivo con solo "Nombre"/"Examen" y "Precio"
        // (común en laboratorios de Venezuela, que no manejan CUPS)
        // también cuenta, siempre que haya con qué emparejar el precio.
        if ((colCups !== -1 || colNombre !== -1) && colPrecio !== -1) return { fila: ultimaFilaConPista, colCups: colCups, colPrecio: colPrecio, colNombre: colNombre };
      }
      return null;
    }

    // Antes exigía que el código fuera PURO NÚMERO (ej. "903105") — un
    // laboratorio con su propio esquema de códigos alfanuméricos (ej.
    // "HEM-001") quedaba con la fila descartada en silencio, sin ningún
    // precio cargado aunque el archivo sí trajera nombre y precio válidos.
    // Ahora se acepta cualquier código no vacío tal cual venga — solo se
    // sigue limpiando el ".0" que Excel le agrega a veces a un número
    // (ver comentario de abajo). Un código así nunca va a coincidir con un
    // CUPS real del catálogo de BIOsoft (fila sin problema, simplemente no
    // se ofrece actualizar ese examen puntual del catálogo), pero sí entra
    // íntegro a la lista de exámenes personalizados del laboratorio, con
    // su propio nombre y precio — que es exactamente lo que se espera.
    function normalizarCups(v) {
      var s = String(v == null ? "" : v).trim();
      if (/^\d+\.0$/.test(s)) s = s.slice(0, -2);
      return s;
    }

    // ---------------------------------------------------------------------
    // CONVENIOS — precios especiales para laboratorios de referencia,
    // laboratorios de contrarreferencia o clientes institucionales.
    // ---------------------------------------------------------------------
    function buildConveniosHtml() {
      return '<p class="text-muted" style="margin-top:14px">Crea un convenio (o "tarifa") para cada laboratorio de referencia, laboratorio de contrarreferencia, cliente institucional o tipo de cliente (ej. "Tarifa Particular", "Tarifa EPS X") con sus propios precios. Puedes definir un descuento o recargo general (aplica a todos los exámenes) y/o tarifas exclusivas puntuales por examen o por paquete — a mano o cargando un Excel completo — la tarifa puntual siempre tiene prioridad sobre el ajuste general.</p>' +
        '<button type="button" class="btn btn-primary btn-sm" id="btn-nuevo-convenio">' + U.icon("plus") + " Nuevo Convenio</button>" +
        '<div id="convenios-grid" class="flex wrap gap-2" style="margin-top:14px;align-items:stretch">' +
        (convenios.length ? convenios.map(convenioCardHtml).join("") : '<p class="text-muted">Aún no has creado ningún convenio.</p>') +
        "</div>";
    }

    function convenioCardHtml(c) {
      var numEspeciales = Object.keys(convenioPreciosPorConvenio[c.id] || {}).length;
      var esRecargo = c.tipoAjuste === "recargo";
      return '<div class="card" style="width:300px' + (c.activo ? "" : ";opacity:.55") + '">' +
        '<div class="flex justify-between items-start"><div><h4 style="margin:0 0 2px">' + U.esc(c.nombre) + "</h4>" +
        '<span class="badge" style="font-size:11px">' + U.esc(c.tipo) + "</span>" +
        (c.referencia ? '<span class="text-muted" style="font-size:11px;margin-left:6px">Ref. ' + U.esc(c.referencia) + "</span>" : "") +
        "</div>" +
        (c.activo ? '<span class="badge badge-validado">Activo</span>' : '<span class="badge badge-pendiente">Inactivo</span>') +
        "</div>" +
        '<p style="margin:10px 0 4px;font-size:13px">' + (esRecargo ? "Recargo" : "Descuento") + " general: <b>" + (c.descuentoGeneral || 0) + "%</b></p>" +
        '<p style="margin:0 0 4px;font-size:13px">Tarifas exclusivas (exámenes/paquetes): <b>' + numEspeciales + "</b></p>" +
        (c.tieneCopago ? '<p style="margin:0 0 4px;font-size:13px">Copago del paciente: <b>' + (c.copagoTipo === "porcentaje" ? (c.copagoValor || 0) + "%" : fmtMoneda(c.copagoValor || 0)) + "</b></p>" : "") +
        (c.nit ? '<p class="text-muted" style="margin:0 0 2px;font-size:12px">NIT ' + U.esc(c.nit) + "</p>" : "") +
        (c.contactoNombre || c.contactoCelular || c.contactoEmail ? '<p class="text-muted" style="margin:0 0 2px;font-size:12px">' + [c.contactoNombre, c.contactoCelular, c.contactoEmail].filter(Boolean).map(U.esc).join(" · ") + "</p>" : "") +
        (c.granContribuyente || c.autorretenedor ? '<p style="margin:0 0 12px">' +
          (c.granContribuyente ? '<span class="badge" style="font-size:10.5px;margin-right:4px">Gran Contribuyente</span>' : "") +
          (c.autorretenedor ? '<span class="badge" style="font-size:10.5px">Autorretenedor</span>' : "") +
          "</p>" : '<div style="margin-bottom:12px"></div>') +
        '<div class="flex gap-2 wrap">' +
        (preciosRestringidos ? "" : '<button type="button" class="btn btn-outline btn-sm" data-precios-especiales="' + c.id + '">💲 Precios Especiales</button>' +
        '<label class="btn btn-outline btn-sm" style="cursor:pointer">📥 Excel de Precios<input type="file" data-excel-convenio="' + c.id + '" accept=".xlsx,.xls,.csv" style="display:none"/></label>') +
        '<button type="button" class="btn btn-outline btn-sm" data-pdf-precios-convenio="' + c.id + '">' + U.icon("file") + " Lista de Precios (PDF)</button>" +
        '<button type="button" class="btn btn-outline btn-sm" data-hoja-trabajo-convenio="' + c.id + '">📋 Hoja de Trabajo</button>' +
        '<button type="button" class="btn btn-outline btn-sm" data-crear-aliado="' + c.id + '">🔑 Acceso de Aliado</button>' +
        '<button type="button" class="btn btn-ghost btn-sm" data-editar-convenio="' + c.id + '">' + U.icon("edit") + " Editar</button>" +
        '<button type="button" class="btn btn-ghost btn-sm" data-eliminar-convenio="' + c.id + '">' + U.icon("trash") + " Eliminar</button>" +
        "</div></div>";
    }

    function wireConvenios() {
      document.getElementById("btn-nuevo-convenio").addEventListener("click", function () { abrirFormConvenio(null); });
      document.querySelectorAll("[data-precios-especiales]").forEach(function (b) {
        b.addEventListener("click", function () { abrirPreciosEspeciales(convenios.filter(function (c) { return c.id === b.dataset.preciosEspeciales; })[0]); });
      });
      document.querySelectorAll("[data-editar-convenio]").forEach(function (b) {
        b.addEventListener("click", function () { abrirFormConvenio(convenios.filter(function (c) { return c.id === b.dataset.editarConvenio; })[0]); });
      });
      document.querySelectorAll("[data-eliminar-convenio]").forEach(function (b) {
        b.addEventListener("click", function () {
          var c = convenios.filter(function (x) { return x.id === b.dataset.eliminarConvenio; })[0];
          if (!confirm('¿Eliminar el convenio "' + c.nombre + '"? También se borran sus precios especiales.')) return;
          S.cotizador.eliminarConvenio(tenantId, c.id);
          U.toast("Convenio eliminado.", "success");
          cargar();
        });
      });
      document.querySelectorAll("[data-pdf-precios-convenio]").forEach(function (b) {
        b.addEventListener("click", function () {
          var convenio = convenios.filter(function (c) { return c.id === b.dataset.pdfPreciosConvenio; })[0];
          if (!convenio) return;
          var esRecargo = convenio.tipoAjuste === "recargo";
          var subtitulo = "Convenio: " + convenio.nombre + " — " + (esRecargo ? "Recargo" : "Descuento") + " general " + (convenio.descuentoGeneral || 0) + "%" +
            " — vigente al " + new Date().toLocaleDateString("es-CO") + ". Los exámenes con tarifa exclusiva ya salen con ese valor puntual.";
          var bytes = BIO_PDF_LISTA_PRECIOS.buildListaPreciosPDF(filasListaPrecios(convenio.id), tenant, "LISTA DE PRECIOS — " + convenio.nombre.toUpperCase(), subtitulo);
          U.downloadBytes(bytes, "Lista_Precios_" + convenio.nombre.replace(/\s+/g, "_") + ".pdf");
        });
      });
      document.querySelectorAll("[data-excel-convenio]").forEach(function (inp) {
        inp.addEventListener("change", function (e) {
          var convenio = convenios.filter(function (c) { return c.id === inp.dataset.excelConvenio; })[0];
          subirExcelPrecioConvenio(convenio, e.target.files[0]);
          e.target.value = "";
        });
      });
      document.querySelectorAll("[data-hoja-trabajo-convenio]").forEach(function (b) {
        b.addEventListener("click", function () { abrirHojaTrabajoConvenio(convenios.filter(function (c) { return c.id === b.dataset.hojaTrabajoConvenio; })[0]); });
      });
      document.querySelectorAll("[data-crear-aliado]").forEach(function (b) {
        b.addEventListener("click", function () {
          var c = convenios.filter(function (x) { return x.id === b.dataset.crearAliado; })[0];
          try { sessionStorage.setItem("bio_prefill_aliado_convenio", c.id); } catch (err) {}
          U.toast("Ahora crea el usuario: rol \"Aliado / Convenio\", ya queda con " + c.nombre + " preseleccionado.", "success");
          location.hash = "#/usuarios";
        });
      });
    }

    // ---------------------------------------------------------------------
    // CARTERA POR CONVENIO — cuánto se ha facturado, abonado y cuánto queda
    // pendiente por cobrar en un periodo, agrupado por convenio (o
    // Particulares) — la misma información del reporte "Cartera de
    // Clientes" en PDF (Reportes → Administrativos), pero para VERLA en
    // pantalla de un vistazo, sin tener que descargar un archivo cada vez
    // que se quiere revisar. El PDF sigue disponible aquí mismo para
    // cuando se necesite compartir o imprimir.
    // ---------------------------------------------------------------------
    function primerDiaMesCartera() {
      var d = new Date(); d.setDate(1);
      return d.toISOString().slice(0, 10);
    }
    function hoyISOCartera() { return new Date().toISOString().slice(0, 10); }

    // "Abonado" refleja el abono REAL recibido hasta ahora (ver
    // C.totalAbonado / "Agregar Abono" en la orden) — puede ser parcial. Un
    // cargo 100% a crédito de convenio (sin copago) NO cuenta como abonado
    // aquí: nadie ha pagado nada todavía, así que queda como saldo
    // PENDIENTE hasta que se le cobre al convenio y se registre ese pago —
    // así Cartera por Convenio sirve de verdad para saber cuánto se le debe
    // cobrar a cada convenio, no solo a cada paciente.
    function calcularCartera(desde, hasta) {
      var orders = S.listOrders(tenantId).filter(function (o) {
        var fecha = (o.fechaOrden || "").slice(0, 10);
        return fecha >= desde && fecha <= hasta && o.valorCobrar != null;
      });
      var porConvenio = {};
      orders.forEach(function (o) {
        var pac = S.getPatient(o.patientId);
        var valorTotal = o.valorCobrar || 0;
        var esCredito = !!(o.pago && o.pago.esCredito && !o.pago.tieneCopago);
        var valorAbonado = !o.pago ? 0 : C.totalAbonado(o);
        var key = o.convenioNombre || "Particulares";
        if (!porConvenio[key]) porConvenio[key] = { nombre: key, convenioId: o.convenioId || "", ordenes: [], total: 0, abonado: 0, pendiente: 0, pendientePorFacturar: 0, facturadoPendientePago: 0 };
        // "moneda": en qué moneda pagó ESTA orden en concreto (Bolívares,
        // Dólares, Pesos COP — ver order.monedaPago, solo se pide en
        // Venezuela). Vacío en Colombia/Ecuador o si la orden no la
        // registró — no se inventa una moneda que el usuario no eligió.
        // "id" se necesita para poder ubicar y actualizar la orden real al
        // registrar un pago del convenio (ver abrirRegistrarPagoConvenio) —
        // el resto de estos campos son solo un resumen para mostrar.
        porConvenio[key].ordenes.push({
          id: o.id, numeroOrden: o.numeroOrden, fecha: o.fechaOrden, paciente: pac ? U.nombreCompleto(pac) : "—",
          valorTotal: valorTotal, valorAbonado: valorAbonado, saldoPendiente: valorTotal - valorAbonado, pagado: !!o.pago && !esCredito, esCredito: esCredito,
          monedaCod: o.monedaPago || "", moneda: o.monedaPago ? C.monedaPagoLabel(o.monedaPago) : "",
          // "¿Ya tiene una Factura de Convenio generada?" — NUNCA cambia lo
          // que ya muestran Total/Abonado/Pendiente (eso sigue siendo
          // siempre el valor real de las órdenes, se hayan facturado o
          // no), solo distingue DENTRO de lo pendiente cuánto todavía no se
          // le ha facturado al convenio de cuánto ya se facturó y solo
          // falta que pague — ver "🧾 Facturar" más abajo.
          facturaConvenioId: o.facturaConvenioId || "", facturaConvenioNumero: o.facturaConvenioNumero || null
        });
        porConvenio[key].total += valorTotal;
        porConvenio[key].abonado += valorAbonado;
        porConvenio[key].pendiente += valorTotal - valorAbonado;
        if (o.facturaConvenioId) porConvenio[key].facturadoPendientePago += Math.max(0, valorTotal - valorAbonado);
        else porConvenio[key].pendientePorFacturar += Math.max(0, valorTotal - valorAbonado);
      });
      var grupos = Object.keys(porConvenio).map(function (k) { return porConvenio[k]; });
      // El que más debe primero — es lo que más le interesa ver de un
      // vistazo a quien está cobrando cartera.
      grupos.sort(function (a, b) { return b.pendiente - a.pendiente; });
      grupos.forEach(function (g) { g.ordenes.sort(function (a, b) { return a.fecha.localeCompare(b.fecha); }); });
      return grupos;
    }

    function carteraStatCard(label, monto, color) {
      return '<div class="card" style="flex:1;min-width:180px;text-align:center;padding:16px">' +
        '<div class="text-muted" style="font-size:12px;margin-bottom:6px">' + label + "</div>" +
        '<div style="font-size:22px;font-weight:800;color:' + color + '">' + fmtMoneda(monto) + "</div>" +
        "</div>";
    }

    // Un color/emoji propio por moneda, para distinguirlas de un vistazo en
    // la tabla — sobre todo útil en Venezuela, donde es normal recibir
    // bolívares y dólares el mismo día y hay que poder diferenciarlos rápido
    // sin leer la etiqueta completa de cada fila.
    var MONEDA_BADGE = {
      VES: { emoji: "🇻🇪", color: "#0b6b8a", bg: "#e6f4f9" },
      USD: { emoji: "💵", color: "#0b8a4a", bg: "#e7f7ee" },
      COP: { emoji: "🇨🇴", color: "#a1631a", bg: "#fbf1e3" }
    };
    function monedaBadgeHtml(o) {
      if (!o.monedaCod) return '<span class="text-muted">—</span>';
      var b = MONEDA_BADGE[o.monedaCod] || { emoji: "💱", color: "#475569", bg: "#f1f5f9" };
      return '<span style="display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:700;white-space:nowrap;color:' + b.color + ";background:" + b.bg + '">' + b.emoji + " " + U.esc(o.moneda) + "</span>";
    }

    function carteraFilaConvenioHtml(g, idx) {
      var key = String(idx);
      var abierto = !!carteraExpandido[key];
      var filaResumen = "<tr data-cart-toggle='" + key + "' style='cursor:pointer'>" +
        "<td style='width:20px'>" + (abierto ? "▾" : "▸") + "</td>" +
        "<td><b>" + U.esc(g.nombre) + "</b></td>" +
        "<td>" + g.ordenes.length + "</td>" +
        "<td>" + fmtMoneda(g.total) + "</td>" +
        "<td>" + fmtMoneda(g.abonado) + "</td>" +
        "<td style='font-weight:700;color:" + (g.pendiente > 0 ? "#d64545" : "#0b8a4a") + "'>" + fmtMoneda(g.pendiente) +
        // Dentro del pendiente, cuánto todavía no se le ha facturado al
        // convenio (de verdad hace falta cobrarlo) vs. cuánto ya se le
        // facturó y solo falta que pague — nunca cambia el total de
        // arriba, solo lo distingue para que el admin sepa si lo que le
        // falta es FACTURAR o es solo esperar el pago.
        (g.convenioId && g.pendiente > 0.009 ?
          '<div class="text-muted" style="font-size:10.5px;font-weight:400;margin-top:2px">' +
          (g.pendientePorFacturar > 0.009 ? '<span style="color:#b45309">🧾 Por facturar: ' + fmtMoneda(g.pendientePorFacturar) + "</span>" : "") +
          (g.pendientePorFacturar > 0.009 && g.facturadoPendientePago > 0.009 ? " · " : "") +
          (g.facturadoPendientePago > 0.009 ? "Ya facturado: " + fmtMoneda(g.facturadoPendientePago) : "") +
          "</div>" : "") +
        "</td>" +
        "</tr>";
      if (!abierto) return filaResumen;
      // Solo un convenio REGISTRADO (nunca "Particulares", un cajón que
      // agrupa órdenes de pacientes sueltos sin convenio real) puede
      // recibir un pago acá — un particular ya se cobra/abona orden por
      // orden desde la propia orden (Recibo de Pago / Agregar Abono).
      var esConvenioReal = !!g.convenioId;
      var pagos = esConvenioReal ? S.cotizador.listConvenioPagos(tenantId, g.convenioId) : [];
      var facturasConvenio = esConvenioReal ? S.facturacion.listFacturasGeneradas(tenantId).filter(function (f) { return f.tipo === "consolidada_convenio" && f.convenioId === g.convenioId; }) : [];
      var detalle = "<tr><td></td><td colspan='5' style='padding:0 0 16px'>" +
        (esConvenioReal ? '<div class="flex gap-2 wrap" style="margin-bottom:10px">' +
          (g.pendiente > 0 ? '<button type="button" class="btn btn-primary btn-sm" data-registrar-pago-convenio="' + idx + '">' + U.icon("plus") + " Registrar Pago del Convenio</button>" : "") +
          (g.pendientePorFacturar > 0.009 ? '<button type="button" class="btn btn-outline btn-sm" data-facturar-convenio="' + idx + '">🧾 Facturar (' + fmtMoneda(g.pendientePorFacturar) + ")</button>" : "") +
          "</div>" : "") +
        '<div class="table-wrap"><table><thead><tr><th>Orden</th><th>Fecha</th><th>Paciente</th><th>Moneda de Pago</th><th>Total</th><th>Abonado</th><th>Saldo</th><th></th><th></th></tr></thead><tbody>' +
        g.ordenes.map(function (o) {
          // Un cargo a crédito que ya recibió un abono PARCIAL del
          // convenio (pero todavía no se cubrió del todo) se distingue de
          // uno que sigue 100% sin tocar — para que quede claro que el
          // convenio ya empezó a pagar, sin tener que abrir cada orden.
          var estadoBadge = o.pagado ? '<span class="badge badge-validado">Pagada</span>'
            : (o.esCredito && o.valorAbonado > 0) ? '<span class="badge badge-parcial">🤝 Parcial (Convenio)</span>'
            : o.esCredito ? '<span class="badge badge-pendiente">🤝 A Crédito</span>'
            : '<span class="badge badge-pendiente">Pendiente</span>';
          var facturaBadge = o.facturaConvenioId ? '<span class="badge badge-validado" title="Incluida en la Factura N° ' + (o.facturaConvenioNumero || "—") + '">🧾 Nº ' + (o.facturaConvenioNumero || "—") + "</span>" : '<span class="text-muted" style="font-size:11px">Sin facturar</span>';
          return "<tr><td>" + o.numeroOrden + "</td><td>" + fmtFechaCorta(o.fecha) + "</td><td>" + U.esc(o.paciente) + "</td>" +
            "<td>" + monedaBadgeHtml(o) + "</td>" +
            "<td>" + fmtMoneda(o.valorTotal) + "</td><td>" + fmtMoneda(o.valorAbonado) + "</td>" +
            "<td style='font-weight:700;color:" + (o.saldoPendiente > 0 ? "#d64545" : "#0b8a4a") + "'>" + fmtMoneda(o.saldoPendiente) + "</td>" +
            "<td>" + estadoBadge + "</td><td>" + facturaBadge + "</td></tr>";
        }).join("") +
        "</tbody></table></div>" +
        (esConvenioReal && pagos.length ?
          '<p class="text-muted" style="margin:14px 0 6px;font-size:12.5px;font-weight:700;text-transform:uppercase;letter-spacing:.03em">Historial de Pagos del Convenio</p>' +
          '<div class="table-wrap"><table><thead><tr><th>Fecha</th><th>Monto</th><th>Método</th><th>Referencia</th><th>Registrado por</th></tr></thead><tbody>' +
          pagos.map(function (p) {
            return "<tr><td>" + fmtFechaCorta(p.fecha) + "</td><td>" + fmtMoneda(p.monto) + "</td><td>" + C.labelMetodoPago(tenant, p.metodoPago) + "</td><td>" + U.esc(p.referencia || "—") + "</td><td>" + U.esc(p.confirmadoPor || "—") + "</td></tr>";
          }).join("") +
          "</tbody></table></div>"
          : "") +
        (esConvenioReal && facturasConvenio.length ?
          '<p class="text-muted" style="margin:14px 0 6px;font-size:12.5px;font-weight:700;text-transform:uppercase;letter-spacing:.03em">Facturas Generadas a este Convenio</p>' +
          '<div class="table-wrap"><table><thead><tr><th>N°</th><th>Fecha</th><th># Órdenes</th><th>Total</th><th>Generó</th><th></th></tr></thead><tbody>' +
          facturasConvenio.map(function (f) {
            return "<tr><td>" + String(f.numero).padStart(6, "0") + "</td><td>" + fmtFechaCorta(f.generadoEn) + "</td><td>" + (f.ordenes ? f.ordenes.length : "—") + "</td><td>" + fmtMoneda(f.total) + "</td><td>" + U.esc(f.generadoPor || "—") + "</td>" +
              '<td><button type="button" class="btn btn-ghost btn-sm" data-redescargar-factura-convenio="' + f.id + '">' + U.icon("download") + "</button></td></tr>";
          }).join("") +
          "</tbody></table></div>"
          : "") +
        "</td></tr>";
      return filaResumen + detalle;
    }

    function buildCarteraHtml() {
      if (!tenant.mostrarPrecioOrden) {
        return '<p class="text-muted" style="margin-top:14px">Activa "Permitir indicar el valor a cobrar al crear una orden" en Configuración del Laboratorio para poder ver el estado de cartera.</p>';
      }
      if (!carteraDesde) carteraDesde = primerDiaMesCartera();
      if (!carteraHasta) carteraHasta = hoyISOCartera();
      var grupos = calcularCartera(carteraDesde, carteraHasta);
      var totalGeneral = grupos.reduce(function (a, g) { return a + g.total; }, 0);
      var abonadoGeneral = grupos.reduce(function (a, g) { return a + g.abonado; }, 0);
      var pendienteGeneral = grupos.reduce(function (a, g) { return a + g.pendiente; }, 0);

      return '<p class="text-muted" style="margin:14px 0">Cuánto se ha facturado, abonado y cuánto queda pendiente por cobrar en el periodo, agrupado por convenio (o Particulares) — para saber de un vistazo quién debe y cuánto. Haz clic en un convenio para ver el detalle de sus órdenes.</p>' +
        '<div class="form-grid" style="margin-bottom:14px">' +
        '<div class="field"><label>Desde</label><input type="date" id="cart-desde" value="' + carteraDesde + '"/></div>' +
        '<div class="field"><label>Hasta</label><input type="date" id="cart-hasta" value="' + carteraHasta + '"/></div>' +
        "</div>" +
        '<div class="flex gap-2 wrap" style="margin-bottom:16px">' +
        carteraStatCard("Total Facturado", totalGeneral, "var(--text)") +
        carteraStatCard("Total Abonado", abonadoGeneral, "#0b8a4a") +
        carteraStatCard("Saldo Pendiente", pendienteGeneral, pendienteGeneral > 0 ? "#d64545" : "#0b8a4a") +
        "</div>" +
        '<div class="flex gap-2 wrap" style="margin-bottom:14px">' +
        '<button type="button" class="btn btn-outline btn-sm" id="cart-pdf">' + U.icon("download") + " Descargar PDF</button>" +
        "</div>" +
        (grupos.length ?
          '<div class="table-wrap"><table><thead><tr><th></th><th>Convenio</th><th># Órdenes</th><th>Facturado</th><th>Abonado</th><th>Pendiente</th></tr></thead><tbody>' +
          grupos.map(carteraFilaConvenioHtml).join("") +
          "</tbody></table></div>"
          : '<p class="text-muted">No hay órdenes con valor a cobrar en este periodo.</p>');
    }

    // ---------------------------------------------------------------------
    // INFORME CASHEA — de uso EXCLUSIVO del administrador del laboratorio
    // (nunca recepción ni bacteriólogo, aunque ambos también entran al
    // Cotizador): cuánto se ha cobrado de más por el recargo de Cashea,
    // examen por examen, en cotizaciones (Recibo Directo / Registrar
    // Pago) y en órdenes — la única pantalla de todo BIOsoft donde ese
    // recargo se ve desglosado. En ningún recibo/factura que llega al
    // cliente aparece (ver generarReciboDirecto/abrirRegistrarPago en
    // este mismo archivo, y pdf-recibo-orden.js/views-orders.js).
    // ---------------------------------------------------------------------
    function esAdminVEConCashea() {
      return session.rol === "admin" && !!tenant && tenant.pais === "VE";
    }
    var casheaDesde = "", casheaHasta = "";
    function calcularInformeCashea(desde, hasta) {
      var deCotizaciones = cotizaciones.filter(function (c) {
        if (!(c.casheaRecargoValor > 0) || !c.pago) return false;
        var fecha = (c.pago.fecha || "").slice(0, 10);
        return fecha >= desde && fecha <= hasta;
      }).map(function (c) {
        return {
          fecha: c.pago.fecha, tipo: "Cotización", numero: "#" + c.id.slice(-6).toUpperCase(),
          cliente: (c.cliente && c.cliente.nombre) || "—", nExamenes: c.examenes.length,
          subtotal: c.total - c.casheaRecargoValor, recargoPct: c.casheaRecargoPorcentaje, recargoValor: c.casheaRecargoValor, total: c.total
        };
      });
      var deOrdenes = S.listOrders(tenantId).filter(function (o) {
        if (!(o.pago && o.pago.casheaRecargoValor > 0)) return false;
        var fecha = (o.pago.fecha || "").slice(0, 10);
        return fecha >= desde && fecha <= hasta;
      }).map(function (o) {
        var pac = S.getPatient(o.patientId);
        return {
          fecha: o.pago.fecha, tipo: "Orden", numero: String(o.numeroOrden),
          cliente: pac ? U.nombreCompleto(pac) : "—", nExamenes: o.examenes.length,
          subtotal: (o.valorCobrar || 0) - o.pago.casheaRecargoValor, recargoPct: o.pago.casheaRecargoPorcentaje, recargoValor: o.pago.casheaRecargoValor, total: o.valorCobrar || 0
        };
      });
      var filas = deCotizaciones.concat(deOrdenes).sort(function (a, b) { return (b.fecha || "").localeCompare(a.fecha || ""); });
      var totales = filas.reduce(function (acc, f) {
        acc.subtotal += f.subtotal; acc.recargo += f.recargoValor; acc.total += f.total; return acc;
      }, { subtotal: 0, recargo: 0, total: 0 });
      return { filas: filas, totales: totales };
    }
    function buildInformeCasheaHtml() {
      if (!casheaDesde) casheaDesde = primerDiaMesCartera();
      if (!casheaHasta) casheaHasta = hoyISOCartera();
      var r = calcularInformeCashea(casheaDesde, casheaHasta);
      return '<p class="text-muted" style="margin:14px 0">Cuánto se ha cobrado de más por el recargo de Cashea, examen por examen, en el periodo elegido — esta pantalla es de uso <b>exclusivo del administrador</b>: en ningún recibo ni factura que recibe el cliente aparece este desglose.</p>' +
        '<div class="form-grid" style="margin-bottom:14px">' +
        '<div class="field"><label>Desde</label><input type="date" id="cashea-desde" value="' + casheaDesde + '"/></div>' +
        '<div class="field"><label>Hasta</label><input type="date" id="cashea-hasta" value="' + casheaHasta + '"/></div>' +
        "</div>" +
        '<div class="flex gap-2 wrap" style="margin-bottom:16px">' +
        carteraStatCard("Subtotal (precio sin recargo)", r.totales.subtotal, "var(--text)") +
        carteraStatCard("Recargo Cobrado por Cashea", r.totales.recargo, "#0b8a4a") +
        carteraStatCard("Total Cobrado por Cashea", r.totales.total, "var(--brand-primary)") +
        "</div>" +
        '<div class="flex gap-2 wrap" style="margin-bottom:14px">' +
        '<button type="button" class="btn btn-outline btn-sm" id="cashea-pdf">' + U.icon("download") + " Descargar Informe PDF</button>" +
        "</div>" +
        (r.filas.length ?
          '<div class="table-wrap"><table><thead><tr><th>Fecha</th><th>Tipo</th><th>N°</th><th>Cliente</th><th># Exám.</th><th>Subtotal</th><th>Recargo</th><th>Recargo $</th><th>Total Cobrado</th></tr></thead><tbody>' +
          r.filas.map(function (f) {
            return "<tr><td>" + fmtFechaCorta(f.fecha) + "</td><td>" + f.tipo + "</td><td>" + U.esc(f.numero) + "</td><td>" + U.esc(f.cliente) + "</td><td>" + f.nExamenes + "</td>" +
              "<td>" + fmtMoneda(f.subtotal) + "</td><td>" + f.recargoPct + "%</td><td style='font-weight:700;color:#0b8a4a'>" + fmtMoneda(f.recargoValor) + "</td><td><b>" + fmtMoneda(f.total) + "</b></td></tr>";
          }).join("") + "</tbody></table></div>"
          : '<p class="text-muted">No hay cobros por Cashea en este periodo.</p>');
    }
    function wireInformeCashea() {
      document.getElementById("cashea-desde").addEventListener("change", function (e) { casheaDesde = e.target.value; build(); });
      document.getElementById("cashea-hasta").addEventListener("change", function (e) { casheaHasta = e.target.value; build(); });
      var btnPdf = document.getElementById("cashea-pdf");
      if (btnPdf) btnPdf.addEventListener("click", function () {
        var r = calcularInformeCashea(casheaDesde, casheaHasta);
        var bytes = BIO_PDF_INFORME_CASHEA.buildInformeCasheaPDF(r.filas, r.totales, tenant, casheaDesde, casheaHasta);
        U.downloadBytes(bytes, "Informe_Cashea_" + casheaDesde + "_a_" + casheaHasta + ".pdf");
      });
    }

    // Métodos de pago disponibles para registrar el cobro a un convenio —
    // misma fuente de verdad (C.metodosPagoEfectivos) que usa el pago de
    // una orden individual en views-orders.js, con la misma regla de que
    // "Cashea" solo aplica en Venezuela.
    function opcionesMetodoPagoConvenioHtml() {
      return C.metodosPagoEfectivos(tenant).map(function (m) { return '<option value="' + m.codigo + '">' + U.esc(m.nombre) + "</option>"; }).join("");
    }

    // Registra un pago (normalmente un solo monto grande que cubre varias
    // órdenes a la vez, tal como paga una empresa/EPS de verdad) y lo
    // aplica en orden — la orden a crédito MÁS ANTIGUA primero — hasta
    // agotar el monto recibido, exactamente como una aplicación de cobros
    // (cash application) de un sistema financiero real. Si el monto
    // recibido no alcanza a cubrir todo, la última orden que toca queda
    // con un abono PARCIAL (sigue "a crédito" por el resto); si sobra
    // dinero después de cubrir TODAS las órdenes pendientes, ese excedente
    // queda anotado en el registro del pago, sin inventar un saldo a
    // favor para una orden futura (BIOsoft todavía no maneja eso).
    function abrirRegistrarPagoConvenio(g, onDone) {
      var pendientes = g.ordenes.filter(function (o) { return o.saldoPendiente > 0.009; });
      var wrap = U.openModal(
        '<h3 class="modal-title">💰 Registrar Pago del Convenio — ' + U.esc(g.nombre) + '</h3>' +
        '<p class="text-muted" style="margin-top:0">Saldo pendiente actual: <b style="color:#d64545">' + fmtMoneda(g.pendiente) + '</b> en ' + pendientes.length + ' orden(es). El pago se aplica automáticamente empezando por la orden más antigua, hasta agotar el monto — igual que un pago real de una empresa a un proveedor.</p>' +
        '<div class="form-grid">' +
        '<div class="field"><label>Monto Recibido *</label><input type="text" inputmode="decimal" id="pc-monto" placeholder="Ej: 500 o 500.50"/></div>' +
        '<div class="field"><label>Fecha del Pago</label><input type="date" id="pc-fecha" value="' + hoyISOCartera() + '"/></div>' +
        '<div class="field"><label>Método de Pago</label><select id="pc-metodo">' + opcionesMetodoPagoConvenioHtml() + "</select></div>" +
        '<div class="field"><label>Referencia (opcional)</label><input type="text" id="pc-referencia" placeholder="Ej: N° de transferencia, cheque…"/></div>' +
        "</div>" +
        '<div id="pc-preview" class="text-muted" style="font-size:12.5px;margin-top:6px"></div>' +
        '<div class="flex gap-2 justify-between" style="margin-top:16px"><button class="btn btn-ghost" data-modal-close>Cancelar</button><button class="btn btn-primary" id="pc-guardar">' + U.icon("check") + " Registrar Pago</button></div>"
      );
      var inpMonto = wrap.querySelector("#pc-monto");
      var preview = wrap.querySelector("#pc-preview");
      function actualizarPreview() {
        var monto = U.parseMonto(inpMonto.value);
        if (monto <= 0) { preview.textContent = ""; return; }
        var restante = monto, cubiertas = 0;
        for (var i = 0; i < pendientes.length && restante > 0.009; i++) {
          var aplicado = Math.min(restante, pendientes[i].saldoPendiente);
          restante -= aplicado;
          if (aplicado >= pendientes[i].saldoPendiente - 0.009) cubiertas++;
        }
        preview.textContent = "Con este monto quedan totalmente pagadas " + cubiertas + " de " + pendientes.length + " orden(es) pendientes" +
          (restante > 0.009 ? ", y sobran " + fmtMoneda(restante) + " sin aplicar a ninguna orden." : cubiertas < pendientes.length ? ", la siguiente orden queda con abono parcial." : ".");
      }
      inpMonto.addEventListener("input", actualizarPreview);

      wrap.querySelector("#pc-guardar").addEventListener("click", function () {
        var montoTotal = U.parseMonto(inpMonto.value);
        if (montoTotal <= 0) { U.toast("Escribe el monto recibido.", "error"); return; }
        if (!pendientes.length) { U.toast("Este convenio no tiene ninguna orden pendiente en el periodo mostrado.", "error"); return; }
        var fechaPago = wrap.querySelector("#pc-fecha").value || hoyISOCartera();
        var metodoPago = wrap.querySelector("#pc-metodo").value;
        var referencia = wrap.querySelector("#pc-referencia").value.trim();

        var restante = montoTotal;
        var aplicadoA = [];
        for (var i = 0; i < pendientes.length && restante > 0.009; i++) {
          var resumen = pendientes[i];
          var ordenReal = S.getOrder(resumen.id);
          if (!ordenReal) continue;
          var montoAplicado = Math.min(restante, resumen.saldoPendiente);
          ordenReal.abonos = ordenReal.abonos || [];
          ordenReal.abonos.push({ id: S.uid("abono"), fecha: fechaPago, monto: montoAplicado, metodoPago: metodoPago, confirmadoPor: session.nombre, notaConvenio: "Pago del convenio " + g.nombre });
          // Si el abono cubre TODO lo que faltaba, la orden deja de estar
          // "a crédito" (ya se cobró) — si solo cubre una parte, sigue a
          // crédito por el resto, ahora con abono parcial visible.
          if (montoAplicado >= resumen.saldoPendiente - 0.009 && ordenReal.pago && ordenReal.pago.esCredito) ordenReal.pago.esCredito = false;
          S.saveOrder(ordenReal);
          aplicadoA.push({ orderId: resumen.id, numeroOrden: resumen.numeroOrden, monto: montoAplicado });
          restante -= montoAplicado;
        }
        var montoNoAplicado = restante > 0.009 ? restante : 0;

        S.cotizador.crearConvenioPago(tenantId, {
          convenioId: g.convenioId, convenioNombre: g.nombre, fecha: fechaPago, monto: montoTotal,
          metodoPago: metodoPago, referencia: referencia, confirmadoPor: session.nombre,
          aplicadoA: aplicadoA, montoNoAplicado: montoNoAplicado
        });
        // Asiento contable automático: cobro de la Cuenta por Cobrar -
        // Convenios (el ingreso ya se reconoció al momento de cargar cada
        // orden al convenio — ver crearAsientoVentaYCobro en
        // views-orders.js), así que esto solo mueve el dinero de esa
        // cuenta por cobrar a donde de verdad entró. El excedente sin
        // aplicar a ninguna orden (montoNoAplicado) no se contabiliza
        // aquí — queda como saldo a favor pendiente de aplicar a una
        // orden futura del convenio, fuera del alcance de este cobro.
        try {
          S.contabilidad.crearAsientoCobroCuentaPorCobrar(S.getTenant(tenantId), {
            fecha: fechaPago, concepto: "Pago del convenio " + g.nombre, referencia: g.convenioId || g.nombre,
            creadoPor: session.nombre, cuentaPorCobrar: "1306",
            lineasPago: [{ metodoPago: metodoPago, montoBase: montoTotal - montoNoAplicado }]
          }).catch(function (e) { console.warn("BIOsoft: no se pudo generar el asiento contable automático ->", e); });
        } catch (e) { console.warn("BIOsoft: no se pudo generar el asiento contable automático ->", e); }
        S.addAudit(session.tenantId, session.nombre, session.rol, "REGISTER_CONVENIO_PAYMENT", "convenio", g.convenioId || g.nombre,
          "Registró un pago de " + fmtMoneda(montoTotal) + " del convenio " + g.nombre + ", aplicado a " + aplicadoA.length + " orden(es)." + (montoNoAplicado > 0 ? " Quedó un excedente de " + fmtMoneda(montoNoAplicado) + " sin aplicar." : ""));
        U.toast("Pago del convenio registrado" + (montoNoAplicado > 0 ? " — quedó un excedente de " + fmtMoneda(montoNoAplicado) + " sin aplicar a ninguna orden." : ".") + ".", "success");
        U.closeModal(wrap);
        onDone();
      });
    }

    // "🧾 Facturar" (Cartera por Convenio): arma UNA sola factura
    // consolidada con todas las órdenes de este convenio que todavía no
    // tienen factura (una línea por orden, no por examen — ver
    // pdf-factura-convenio.js), editable igual que la Factura Clásica de
    // una orden (código/descripción/precio/cantidad, descuento, impuesto,
    // observaciones), antes de generarla. Nunca cambia Total/Abonado/
    // Pendiente de Cartera (eso sigue siendo siempre el valor real de las
    // órdenes) — solo marca cada orden incluida con facturaConvenioId/
    // facturaConvenioNumero, para que deje de contar como "por facturar" y
    // pase a "ya facturado, pendiente de pago" (ver calcularCartera).
    function abrirFacturarConvenio(g, onDone) {
      var convenio = S.cotizador.listConvenios(tenantId).filter(function (c) { return c.id === g.convenioId; })[0] || {};
      var ordenesPorFacturar = g.ordenes.filter(function (o) { return !o.facturaConvenioId; });
      if (!ordenesPorFacturar.length) { U.toast("Todas las órdenes de este convenio en el periodo ya tienen factura generada.", "error"); return; }
      var numeroSugerido = S.facturacion.nextNumeroFactura(tenantId);
      var filas = ordenesPorFacturar.map(function (o) {
        return { orderId: o.id, numeroOrden: o.numeroOrden, codigo: String(o.numeroOrden), descripcion: "Orden Nº " + o.numeroOrden + " — " + o.paciente, precio: o.valorTotal, cantidad: 1, incluir: true };
      });

      function filaHtml(f, i) {
        return "<tr><td><input type='checkbox' class='fcv-incluir' data-i='" + i + "' " + (f.incluir ? "checked" : "") + "/></td><td>" + U.esc(f.codigo) + "</td><td>" + U.esc(f.descripcion) + "</td>" +
          '<td><input type="number" step="any" min="0" class="fcv-precio" data-i="' + i + '" value="' + f.precio + '" style="width:95px"/></td>' +
          '<td class="fcv-importe" data-i="' + i + '" style="text-align:right">' + fmtMoneda(f.precio) + "</td></tr>";
      }

      var wrap = U.openModal(
        '<h3 class="modal-title">🧾 Facturar — ' + U.esc(g.nombre) + '</h3>' +
        '<p class="text-muted" style="margin-top:0">' + ordenesPorFacturar.length + ' orden(es) sin facturar en el periodo mostrado. Desmarca las que no quieras incluir en esta factura, o ajusta el valor de alguna antes de generarla.</p>' +
        '<div class="form-grid">' +
        '<div class="field" style="max-width:180px"><label>N° de Factura</label><input id="fcv-numero" type="number" min="1" value="' + numeroSugerido + '"/></div>' +
        '<div class="field"><label>Documento/NIT</label><input id="fcv-documento" value="' + U.esc(convenio.nit || "") + '"/></div>' +
        '<div class="field"><label>Dirección</label><input id="fcv-direccion" value="' + U.esc(convenio.direccion || "") + '"/></div>' +
        '<div class="field"><label>Teléfono</label><input id="fcv-telefono" value="' + U.esc(convenio.contactoCelular || "") + '"/></div>' +
        "</div>" +
        '<div class="table-wrap"><table><thead><tr><th></th><th>N° Orden</th><th>Descripción</th><th>Valor</th><th>Importe</th></tr></thead><tbody id="fcv-tbody">' +
        filas.map(filaHtml).join("") + "</tbody></table></div>" +
        '<div class="form-grid" style="margin-top:12px">' +
        '<div class="field"><label>Descuento</label><input id="fcv-descuento" type="number" step="any" min="0" value="0"/></div>' +
        '<div class="field"><label id="fcv-impuesto-label">' + (tenant.cobraIva ? U.esc(C.nombreImpuesto(tenant)) + " (" + tenant.porcentajeIva + "%)" : "Impuesto") + '</label><input id="fcv-impuesto" type="number" step="any" min="0" value="0"/></div>' +
        "</div>" +
        '<div class="field"><label>Observaciones</label><textarea id="fcv-observaciones" rows="2" placeholder="Ej. Corresponde a órdenes atendidas del 1 al 22 de diciembre"></textarea></div>' +
        '<p id="fcv-totales" class="text-muted" style="text-align:right;font-weight:700;margin-top:10px"></p>' +
        '<div class="flex justify-between" style="margin-top:16px"><button class="btn btn-ghost" data-modal-close>Cancelar</button><button class="btn btn-primary" id="fcv-generar">' + U.icon("check") + " Generar Factura</button></div>"
      );

      var impuestoEditadoManualmente = false;
      function recalcular() {
        var subtotal = filas.filter(function (f) { return f.incluir; }).reduce(function (a, f) { return a + f.precio; }, 0);
        if (tenant.cobraIva && !impuestoEditadoManualmente) {
          document.getElementById("fcv-impuesto").value = Math.round(subtotal * (tenant.porcentajeIva || 0) / 100 * 100) / 100;
        }
        var descuento = parseFloat(document.getElementById("fcv-descuento").value) || 0;
        var impuesto = parseFloat(document.getElementById("fcv-impuesto").value) || 0;
        var total = Math.max(0, subtotal - descuento + impuesto);
        document.getElementById("fcv-totales").textContent = (filas.filter(function (f) { return f.incluir; }).length) + " orden(es) incluida(s) — Subtotal: " + fmtMoneda(subtotal) + "   ·   Total a Pagar: " + fmtMoneda(total);
        filas.forEach(function (f, i) {
          var el = wrap.querySelector('.fcv-importe[data-i="' + i + '"]');
          if (el) el.textContent = fmtMoneda(f.precio);
        });
      }
      wrap.querySelectorAll(".fcv-incluir").forEach(function (chk) {
        chk.addEventListener("change", function () { filas[this.dataset.i].incluir = this.checked; recalcular(); });
      });
      wrap.querySelectorAll(".fcv-precio").forEach(function (inp) {
        inp.addEventListener("input", function () { filas[this.dataset.i].precio = parseFloat(this.value) || 0; recalcular(); });
      });
      wrap.querySelector("#fcv-descuento").addEventListener("input", recalcular);
      wrap.querySelector("#fcv-impuesto").addEventListener("input", function () { impuestoEditadoManualmente = true; recalcular(); });
      recalcular();

      wrap.querySelector("#fcv-generar").addEventListener("click", function () {
        var incluidas = filas.filter(function (f) { return f.incluir; });
        if (!incluidas.length) { U.toast("Marca al menos una orden para incluir en la factura.", "error"); return; }
        var numeroFinal = parseInt(document.getElementById("fcv-numero").value, 10) || numeroSugerido;
        var descuento = parseFloat(document.getElementById("fcv-descuento").value) || 0;
        var impuesto = parseFloat(document.getElementById("fcv-impuesto").value) || 0;
        var subtotal = incluidas.reduce(function (a, f) { return a + f.precio; }, 0);
        var totalFactura = Math.max(0, subtotal - descuento + impuesto);
        var fechasIncluidas = incluidas.map(function (f) { return (ordenesPorFacturar.filter(function (o) { return o.id === f.orderId; })[0] || {}).fecha; }).filter(Boolean).sort();
        var facturaPDF = {
          numero: numeroFinal, fecha: new Date().toISOString(),
          convenioNombre: g.nombre,
          documentoCliente: document.getElementById("fcv-documento").value.trim(),
          direccionCliente: document.getElementById("fcv-direccion").value.trim(),
          telefonoCliente: document.getElementById("fcv-telefono").value.trim(),
          desde: fechasIncluidas[0] || carteraDesde, hasta: fechasIncluidas[fechasIncluidas.length - 1] || carteraHasta,
          filas: incluidas.map(function (f) { return { codigo: f.codigo, descripcion: f.descripcion, precio: f.precio, cantidad: 1 }; }),
          descuento: descuento, impuesto: impuesto,
          porcentajeIva: tenant.cobraIva ? tenant.porcentajeIva : 0,
          nombreImpuesto: tenant.cobraIva ? C.nombreImpuesto(tenant) : "",
          observaciones: document.getElementById("fcv-observaciones").value.trim()
        };

        // El registro de la factura se crea PRIMERO (igual que
        // abrirRegistrarPagoConvenio crea su propio registro de pago
        // DESPUÉS de tocar las órdenes, mismo criterio aplicado al revés
        // aquí porque aquí sí ya se conoce todo de antemano): con el id
        // real ya en mano, cada orden se marca una sola vez, sin ningún
        // estado intermedio ambiguo.
        var factura = S.facturacion.guardarFacturaGenerada(tenantId, {
          tipo: "consolidada_convenio", numero: numeroFinal, convenioId: g.convenioId, convenioNombre: g.nombre,
          ordenes: incluidas.map(function (f) { return { orderId: f.orderId, numeroOrden: f.numeroOrden, valor: f.precio }; }),
          total: totalFactura, generadoPor: session.username,
          // Snapshot completo de lo que se imprimió (descuento/impuesto/
          // observaciones/datos del cliente incluidos) — para que volver a
          // descargar esta factura después (ver data-redescargar-factura-
          // convenio) reproduzca EXACTAMENTE el mismo documento, nunca una
          // versión recalculada con los valores que el convenio o el
          // laboratorio tengan hoy.
          facturaPDF: facturaPDF
        });
        incluidas.forEach(function (f) {
          var ordenReal = S.getOrder(f.orderId);
          if (!ordenReal) return;
          ordenReal.facturaConvenioId = factura.id;
          ordenReal.facturaConvenioNumero = numeroFinal;
          S.saveOrder(ordenReal);
        });
        var bytes = BIO_PDF_FACTURA_CONVENIO.buildFacturaConvenioPDF(tenant, facturaPDF);
        U.downloadBytes(bytes, "Factura_" + String(numeroFinal).padStart(6, "0") + "_" + g.nombre.replace(/[^a-zA-Z0-9]+/g, "_") + ".pdf");
        S.addAudit(session.tenantId, session.nombre, session.rol, "GENERATE_FACTURA_CONVENIO", "convenio", g.convenioId || g.nombre,
          "Generó la Factura N° " + numeroFinal + " del convenio " + g.nombre + " por " + fmtMoneda(totalFactura) + ", agrupando " + incluidas.length + " orden(es).");
        U.toast("Factura N° " + numeroFinal + " generada y descargada.", "success");
        U.closeModal(wrap);
        onDone();
      });
    }

    function wireCartera() {
      if (!tenant.mostrarPrecioOrden) return;
      document.getElementById("cart-desde").addEventListener("change", function (e) { carteraDesde = e.target.value; build(); });
      document.getElementById("cart-hasta").addEventListener("change", function (e) { carteraHasta = e.target.value; build(); });
      document.querySelectorAll("[data-cart-toggle]").forEach(function (tr) {
        tr.addEventListener("click", function () {
          var key = tr.dataset.cartToggle;
          carteraExpandido[key] = !carteraExpandido[key];
          build();
        });
      });
      document.querySelectorAll("[data-registrar-pago-convenio]").forEach(function (btn) {
        btn.addEventListener("click", function (e) {
          e.stopPropagation();
          var grupos = calcularCartera(carteraDesde, carteraHasta);
          var g = grupos[parseInt(btn.dataset.registrarPagoConvenio, 10)];
          if (g) abrirRegistrarPagoConvenio(g, build);
        });
      });
      document.querySelectorAll("[data-facturar-convenio]").forEach(function (btn) {
        btn.addEventListener("click", function (e) {
          e.stopPropagation();
          var grupos = calcularCartera(carteraDesde, carteraHasta);
          var g = grupos[parseInt(btn.dataset.facturarConvenio, 10)];
          if (g) abrirFacturarConvenio(g, build);
        });
      });
      document.querySelectorAll("[data-redescargar-factura-convenio]").forEach(function (btn) {
        btn.addEventListener("click", function (e) {
          e.stopPropagation();
          var factura = S.facturacion.listFacturasGeneradas(tenantId).filter(function (f) { return f.id === btn.dataset.redescargarFacturaConvenio; })[0];
          if (!factura) { U.toast("No se encontró esta factura.", "error"); return; }
          // Reusa el snapshot completo guardado al generarla (ver
          // abrirFacturarConvenio) para que el PDF re-descargado sea
          // IDÉNTICO al que se emitió — nunca una versión recalculada con
          // los valores que el convenio o el laboratorio tengan hoy.
          var bytes = BIO_PDF_FACTURA_CONVENIO.buildFacturaConvenioPDF(tenant, factura.facturaPDF);
          U.downloadBytes(bytes, "Factura_" + String(factura.numero).padStart(6, "0") + "_" + (factura.convenioNombre || "").replace(/[^a-zA-Z0-9]+/g, "_") + ".pdf");
        });
      });
      var btnPdf = document.getElementById("cart-pdf");
      if (btnPdf) btnPdf.addEventListener("click", function () {
        var grupos = calcularCartera(carteraDesde, carteraHasta);
        var filas = [];
        grupos.forEach(function (g) {
          g.ordenes.forEach(function (o) {
            filas.push({ numeroOrden: o.numeroOrden, fecha: o.fecha, paciente: o.paciente, aliado: g.nombre, valorTotal: o.valorTotal, valorAbonado: o.valorAbonado, saldoPendiente: o.saldoPendiente, moneda: o.moneda });
          });
        });
        filas.sort(function (a, b) { return a.fecha.localeCompare(b.fecha); });
        var bytes = BIO_PDF_CARTERA.buildCarteraPDF(filas, tenant, carteraDesde, carteraHasta, "aliado");
        U.downloadBytes(bytes, "Cartera_" + carteraDesde + "_a_" + carteraHasta + ".pdf");
        U.toast("Reporte de cartera descargado.", "success");
      });
    }

    // ---------------------------------------------------------------------
    // PAQUETES DE EXÁMENES — bultos de exámenes (ej. "Perfil Lipídico",
    // "Perfil 20") vendidos como una sola línea con un precio total propio,
    // en vez de sumar el precio de cada examen individual. Aparecen como
    // una sección más ("📦 Paquetes") en el selector de exámenes de Nueva
    // Cotización y Recibo Directo — ver SECCION_PAQUETES más arriba.
    // ---------------------------------------------------------------------
    function buildPaquetesHtml() {
      return '<p class="text-muted" style="margin-top:14px">Agrupa varios exámenes en un paquete con un solo precio total (ej. "Perfil Lipídico", "Perfil 20") — aparece como una sola opción, con su propio precio, en el selector de exámenes de Nueva Cotización y Recibo Directo. No se cobra examen por examen: se cobra el paquete completo.</p>' +
        (preciosRestringidos ? "" : '<button type="button" class="btn btn-primary btn-sm" id="btn-nuevo-paquete">' + U.icon("plus") + " Nuevo Paquete</button>") +
        '<div id="paquetes-grid" class="flex wrap gap-2" style="margin-top:14px;align-items:stretch">' +
        (paquetes.length ? paquetes.map(paqueteCardHtml).join("") : '<p class="text-muted">Aún no has creado ningún paquete.</p>') +
        "</div>";
    }

    function paqueteCardHtml(p) {
      var incluidos = p.examenesIds.map(function (id) { var e = resolverExamen(id); return e ? e.nombre : null; }).filter(Boolean);
      var sumaIndividual = p.examenesIds.reduce(function (a, id) { return a + precioDe(id); }, 0);
      var ahorro = sumaIndividual - (p.precio || 0);
      var convenioExclusivo = p.convenioId ? convenios.filter(function (c) { return c.id === p.convenioId; })[0] : null;
      return '<div class="card" style="width:300px' + (p.activo ? "" : ";opacity:.55") + '">' +
        '<div class="flex justify-between items-start"><h4 style="margin:0">' + U.esc(p.nombre) + "</h4>" +
        (p.activo ? '<span class="badge badge-validado">Activo</span>' : '<span class="badge badge-pendiente">Inactivo</span>') +
        "</div>" +
        (convenioExclusivo ? '<p class="text-muted" style="margin:2px 0 0;font-size:11.5px">🤝 Exclusivo de ' + U.esc(convenioExclusivo.nombre) + "</p>" : (p.convenioId ? '<p class="text-muted" style="margin:2px 0 0;font-size:11.5px">🤝 Exclusivo de un convenio ya eliminado</p>' : "")) +
        '<p class="text-muted" style="margin:8px 0 4px;font-size:12px">' + U.esc(incluidos.join(", ")) + "</p>" +
        '<p style="margin:10px 0 2px;font-size:20px;font-weight:800;color:var(--brand-primary)">' + fmtMoneda(p.precio) + "</p>" +
        (ahorro > 0 ? '<p class="text-muted" style="margin:0 0 12px;font-size:12px">Suma individual: ' + fmtMoneda(sumaIndividual) + " — ahorro de " + fmtMoneda(ahorro) + "</p>" : '<div style="margin-bottom:12px"></div>') +
        (preciosRestringidos ? "" : '<div class="flex gap-2 wrap">' +
        '<button type="button" class="btn btn-ghost btn-sm" data-editar-paquete="' + p.id + '">' + U.icon("edit") + " Editar</button>" +
        '<button type="button" class="btn btn-ghost btn-sm" data-eliminar-paquete="' + p.id + '">' + U.icon("trash") + " Eliminar</button>" +
        "</div>") + "</div>";
    }

    function wirePaquetes() {
      var btnNuevoPaquete = document.getElementById("btn-nuevo-paquete");
      if (btnNuevoPaquete) btnNuevoPaquete.addEventListener("click", function () { abrirFormPaquete(null); });
      document.querySelectorAll("[data-editar-paquete]").forEach(function (b) {
        b.addEventListener("click", function () { abrirFormPaquete(paquetes.filter(function (p) { return p.id === b.dataset.editarPaquete; })[0]); });
      });
      document.querySelectorAll("[data-eliminar-paquete]").forEach(function (b) {
        b.addEventListener("click", function () {
          var p = paquetes.filter(function (x) { return x.id === b.dataset.eliminarPaquete; })[0];
          if (!confirm('¿Eliminar el paquete "' + p.nombre + '"?')) return;
          S.cotizador.eliminarPaquete(tenantId, p.id);
          S.addAudit(session.tenantId, session.nombre, session.rol, "ELIMINAR_PAQUETE", "paquete", p.id, "Eliminó el paquete " + p.nombre + ".");
          U.toast("Paquete eliminado.", "success");
          cargar();
        });
      });
    }

    function abrirFormPaquete(paquete) {
      var isEdit = !!paquete;
      paquete = paquete || { nombre: "", precio: 0, examenesIds: [], activo: true, convenioId: "" };
      var seleccion = paquete.examenesIds.slice();
      var searchTerm = "";
      var conveniosActivosPaquete = convenios.filter(function (c) { return c.activo; });
      var wrap = U.openModal(
        '<h3 class="modal-title">' + (isEdit ? "Editar Paquete" : "Nuevo Paquete de Exámenes") + '</h3>' +
        '<p class="text-muted" style="margin-top:0">Un paquete agrupa varios exámenes (ej. "Perfil Lipídico": Colesterol Total, HDL, LDL, Triglicéridos) y se vende con UN solo precio total — no la suma de los exámenes individuales.</p>' +
        '<form id="paquete-form">' +
        '<div class="form-grid">' +
        '<div class="field"><label>Nombre del Paquete</label><input id="f_paq_nombre" value="' + U.esc(paquete.nombre) + '" placeholder="Ej. Perfil Lipídico" required/></div>' +
        '<div class="field"><label>Precio Total del Paquete</label><input type="text" inputmode="decimal" id="f_paq_precio" value="' + (paquete.precio || "") + '" placeholder="0" required/></div>' +
        '<div class="field"><label>Estado</label><select id="f_paq_activo"><option value="1" ' + (paquete.activo !== false ? "selected" : "") + '>Activo</option><option value="0" ' + (paquete.activo === false ? "selected" : "") + ">Inactivo</option></select></div>" +
        (conveniosActivosPaquete.length ?
          '<div class="field"><label>Convenio Exclusivo (opcional)</label><select id="f_paq_convenio"><option value="">Disponible para todos (general)</option>' +
          conveniosActivosPaquete.map(function (c) { return '<option value="' + c.id + '" ' + (c.id === paquete.convenioId ? "selected" : "") + '>' + U.esc(c.nombre) + "</option>"; }).join("") +
          "</select></div>" : "") +
        "</div>" +
        (conveniosActivosPaquete.length ? '<p class="text-muted" style="margin:0 0 10px;font-size:12.5px">Si eliges un convenio, este paquete solo aparecerá para seleccionar en órdenes/cotizaciones de ese convenio — nunca en precio regular ni en otro convenio.</p>' : "") +
        '<div class="field" style="margin:10px 0 6px"><label>Exámenes incluidos</label><input id="paq-search" placeholder="Buscar examen por nombre o código CUPS…"/></div>' +
        '<div class="table-wrap" style="max-height:320px;overflow-y:auto" id="paq-lista"></div>' +
        '<p class="text-muted" style="margin:6px 0 0;font-size:12.5px" id="paq-contador"></p>' +
        '<div class="flex gap-2 justify-between" style="margin-top:14px">' +
        '<button type="button" class="btn btn-ghost" data-modal-close>Cancelar</button>' +
        '<button type="submit" class="btn btn-primary">' + U.icon("check") + " Guardar Paquete</button>" +
        "</div></form>",
        { lg: true }
      );

      function renderLista() {
        var term = U.normalizar(searchTerm.trim());
        var todos = poolExamenes();
        var pool = term ? todos.filter(function (e) { return U.normalizar(e.nombre).indexOf(term) !== -1 || e.cups.indexOf(term) !== -1; }) : todos;
        wrap.querySelector("#paq-lista").innerHTML = pool.length ? pool.map(function (e) {
          var checked = seleccion.indexOf(e.id) !== -1;
          return '<label class="checkbox-row"><input type="checkbox" data-paq-exam="' + e.id + '" ' + (checked ? "checked" : "") + '/> ' + U.esc(e.nombre) +
            ' <span class="text-muted" style="font-size:11px">— ' + U.esc(resolverSeccionNombre(e.seccion)) + " · " + fmtMoneda(precioDe(e.id)) + "</span></label>";
        }).join("") : '<p class="text-muted" style="padding:10px">Sin resultados.</p>';
        wrap.querySelectorAll("[data-paq-exam]").forEach(function (chk) {
          chk.addEventListener("change", function () {
            var id = chk.dataset.paqExam;
            if (chk.checked) { if (seleccion.indexOf(id) === -1) seleccion.push(id); }
            else seleccion = seleccion.filter(function (x) { return x !== id; });
            actualizarContador();
          });
        });
        actualizarContador();
      }
      function actualizarContador() {
        var sumaIndividual = seleccion.reduce(function (a, id) { return a + precioDe(id); }, 0);
        wrap.querySelector("#paq-contador").textContent = seleccion.length + " examen(es) seleccionado(s) — suma individual: " + fmtMoneda(sumaIndividual) + " (solo de referencia, el precio del paquete lo defines arriba).";
      }
      wrap.querySelector("#paq-search").addEventListener("input", function (e) { searchTerm = e.target.value; renderLista(); });
      renderLista();

      wrap.querySelector("#paquete-form").addEventListener("submit", function (e) {
        e.preventDefault();
        var nombre = wrap.querySelector("#f_paq_nombre").value.trim();
        var precio = U.parseMonto(wrap.querySelector("#f_paq_precio").value);
        var activo = wrap.querySelector("#f_paq_activo").value === "1";
        var elConvenioPaq = wrap.querySelector("#f_paq_convenio");
        var convenioIdPaq = elConvenioPaq ? elConvenioPaq.value : "";
        if (!nombre) { U.toast("Escribe el nombre del paquete.", "error"); return; }
        if (!seleccion.length) { U.toast("Selecciona al menos un examen para el paquete.", "error"); return; }
        var data = { tenantId: tenantId, nombre: nombre, precio: precio, examenesIds: seleccion, activo: activo, convenioId: convenioIdPaq };
        if (isEdit) {
          S.cotizador.updatePaquete(paquete.id, data);
          S.addAudit(session.tenantId, session.nombre, session.rol, "UPDATE_PAQUETE", "paquete", paquete.id, "Actualizó el paquete " + nombre + ".");
        } else {
          var creado = S.cotizador.createPaquete(data);
          S.addAudit(session.tenantId, session.nombre, session.rol, "CREATE_PAQUETE", "paquete", creado.id, "Creó el paquete " + nombre + " (" + seleccion.length + " exámenes, " + fmtMoneda(precio) + ").");
        }
        U.toast("Paquete guardado.", "success");
        U.closeModal(wrap);
        cargar();
      });
    }

    var TIPOS_SOCIEDAD_CONVENIO = ["S.A.S.", "S.A.", "LTDA.", "E.U.", "Cooperativa", "Entidad Sin Ánimo de Lucro (ESAL)", "Entidad Pública", "Persona Natural", "Otra"];

    function abrirFormConvenio(convenio) {
      var isEdit = !!convenio;
      convenio = convenio || {
        nombre: "", referencia: "", tipo: TIPOS_CONVENIO[0], descuentoGeneral: 0, tipoAjuste: "descuento", activo: true,
        nit: "", direccion: "", ciudad: "", contactoNombre: "", contactoEmail: "", contactoCelular: "",
        tipoPersona: "juridica", tipoSociedad: TIPOS_SOCIEDAD_CONVENIO[0], regimenTributario: "responsable",
        granContribuyente: false, autorretenedor: false,
        tieneCopago: false, copagoTipo: "fijo", copagoValor: 0,
        mostrarNumeroAutorizacion: false, ocultarMembrete: false, bioanalistaExterno: {}
      };
      var bioExternoFirmaTemp = (convenio.bioanalistaExterno && convenio.bioanalistaExterno.firmaDataUrl) || "";
      var esCO = tenant.pais === "CO";
      var wrap = U.openModal(
        '<h3 class="modal-title">' + (isEdit ? "Editar Convenio / Tarifa" : "Nuevo Convenio / Tarifa") + '</h3>' +
        '<form id="convenio-form"><div class="form-grid">' +
        '<div class="field"><label>Nombre</label><input id="f_cnv_nombre" value="' + U.esc(convenio.nombre) + '" placeholder="Ej. Tarifa Particular, Laboratorio ABC Referencia" required/></div>' +
        '<div class="field"><label>Referencia / Código (opcional)</label><input id="f_cnv_referencia" value="' + U.esc(convenio.referencia || "") + '" placeholder="Ej. TAR-2026, ISS-2001"/></div>' +
        '<div class="field"><label>Tipo</label><select id="f_cnv_tipo">' +
        TIPOS_CONVENIO.map(function (t) { return '<option ' + (t === convenio.tipo ? "selected" : "") + ">" + t + "</option>"; }).join("") +
        "</select></div>" +
        '<div class="field"><label>Ajuste General</label><div class="flex gap-2">' +
        '<select id="f_cnv_tipoajuste" style="max-width:130px" ' + (preciosRestringidos ? "disabled" : "") + '><option value="descuento" ' + (convenio.tipoAjuste !== "recargo" ? "selected" : "") + '>Descuento</option><option value="recargo" ' + (convenio.tipoAjuste === "recargo" ? "selected" : "") + ">Recargo</option></select>" +
        '<input type="number" step="any" min="0" max="100" id="f_cnv_descuento" value="' + (convenio.descuentoGeneral || 0) + '" style="max-width:90px" ' + (preciosRestringidos ? "disabled" : "") + '/><span style="align-self:center">%</span>' +
        "</div></div>" +
        (preciosRestringidos ? '<p class="text-muted" style="margin:-10px 0 10px;font-size:12px">Solo el Administrador puede cambiar el ajuste de precio de un convenio.</p>' : "") +
        '<div class="field"><label>Estado</label><select id="f_cnv_activo"><option value="1" ' + (convenio.activo ? "selected" : "") + '>Activo</option><option value="0" ' + (!convenio.activo ? "selected" : "") + ">Inactivo</option></select></div>" +
        "</div>" +
        '<p class="text-muted" style="font-size:12.5px;margin:0 0 6px">El % elegido (descuento o recargo) se aplica a TODOS los exámenes de este convenio/tarifa, salvo que definas un precio especial puntual para alguno — a mano (desde "💲 Precios Especiales") o cargando un Excel completo (desde "📥 Excel de Precios"), ambos disponibles después de guardar.</p>' +
        // Copago solo aplica a laboratorios de Colombia — en Venezuela no se
        // usa (ahí el convenio es 100% crédito o nada), para no mezclarlo
        // nunca con Cashea (exclusivo de Venezuela) y evitar el descuadre
        // de totales que esa combinación llegó a causar.
        (esCO ?
          '<div class="checkbox-row"><input type="checkbox" id="f_cnv_tienecopago" ' + (convenio.tieneCopago ? "checked" : "") + '/><label style="margin:0" for="f_cnv_tienecopago">Este convenio maneja copago (parte la paga el paciente, el resto queda a cargo del convenio)</label></div>' +
          '<div id="cnv-copago-box" class="form-grid" style="margin-top:8px"></div>'
          : "") +
        '<fieldset><legend>Información Legal y de Contacto (para facturación)</legend><div class="form-grid">' +
        '<div class="field"><label>NIT (con dígito de verificación)</label><input id="f_cnv_nit" value="' + U.esc(convenio.nit || "") + '" placeholder="Ej. 900123456-7"/></div>' +
        '<div class="field"><label>Dirección</label><input id="f_cnv_direccion" value="' + U.esc(convenio.direccion || "") + '" placeholder="Ej. Cra 45 # 12 - 34"/></div>' +
        '<div class="field"><label>Ciudad</label><input id="f_cnv_ciudad" value="' + U.esc(convenio.ciudad || "") + '" placeholder="Ej. Barranquilla"/></div>' +
        '<div class="field"><label>Tipo de Persona</label><select id="f_cnv_tipopersona"><option value="juridica" ' + (convenio.tipoPersona !== "natural" ? "selected" : "") + '>Persona Jurídica</option><option value="natural" ' + (convenio.tipoPersona === "natural" ? "selected" : "") + ">Persona Natural</option></select></div>" +
        (esCO ? '<div class="field" id="cnv-tiposociedad-box"><label>Tipo de Sociedad</label><select id="f_cnv_tiposociedad">' +
          TIPOS_SOCIEDAD_CONVENIO.map(function (t) { return '<option ' + (t === convenio.tipoSociedad ? "selected" : "") + ">" + t + "</option>"; }).join("") +
          "</select></div>" : "") +
        '<div class="field"><label>Nombre del Contacto</label><input id="f_cnv_contactonombre" value="' + U.esc(convenio.contactoNombre || "") + '" placeholder="Ej. María Fernanda Ruiz"/></div>' +
        '<div class="field"><label>Correo Electrónico</label><input type="email" id="f_cnv_contactoemail" value="' + U.esc(convenio.contactoEmail || "") + '" placeholder="Ej. facturacion@empresa.com"/></div>' +
        '<div class="field"><label>Celular del Contacto</label><input id="f_cnv_contactocelular" value="' + U.esc(convenio.contactoCelular || "") + '" placeholder="Ej. 300 123 4567"/></div>' +
        (esCO ? '<div class="field"><label>Régimen Tributario</label><select id="f_cnv_regimen"><option value="responsable" ' + (convenio.regimenTributario !== "no_responsable" ? "selected" : "") + '>Responsable de IVA</option><option value="no_responsable" ' + (convenio.regimenTributario === "no_responsable" ? "selected" : "") + ">No Responsable de IVA</option></select></div>" : "") +
        "</div>" +
        (esCO ?
          '<div class="checkbox-row"><input type="checkbox" id="f_cnv_grancontribuyente" ' + (convenio.granContribuyente ? "checked" : "") + '/><label style="margin:0" for="f_cnv_grancontribuyente">Gran Contribuyente</label></div>' +
          '<div class="checkbox-row"><input type="checkbox" id="f_cnv_autorretenedor" ' + (convenio.autorretenedor ? "checked" : "") + '/><label style="margin:0" for="f_cnv_autorretenedor">Autorretenedor</label></div>'
          : "") +
        "</fieldset>" +
        '<fieldset><legend>Informe de Resultados para este Convenio</legend>' +
        (esCO ? '<div class="checkbox-row"><input type="checkbox" id="f_cnv_mostrarautorizacion" ' + (convenio.mostrarNumeroAutorizacion ? "checked" : "") + '/><label style="margin:0" for="f_cnv_mostrarautorizacion">Mostrar el N° de Autorización de la orden en el informe de resultados en PDF</label></div>' : "") +
        '<div class="checkbox-row"><input type="checkbox" id="f_cnv_ocultarmembrete" ' + (convenio.ocultarMembrete ? "checked" : "") + '/><label style="margin:0" for="f_cnv_ocultarmembrete">No incluir el membrete del laboratorio (logo, nombre, datos de contacto) en el informe — genera solo el PDF de resultados, limpio y ordenado, para que el convenio lo imprima sobre su propio membrete</label></div>' +
        "</fieldset>" +
        // Pensado para un convenio que en realidad es OTRO laboratorio/
        // institución que procesa bajo su propia responsabilidad (ej. un
        // laboratorio de referencia que recibe las muestras y procesa con
        // su propio bioanalista) — coherente con "No incluir el membrete"
        // de arriba: si se diligencia, el informe de TODAS las órdenes de
        // este convenio sale firmado únicamente por este Bioanalista (no
        // por quien validó internamente en BIOsoft). Déjalo vacío para un
        // convenio normal (empresa/EPS/aseguradora) — ahí el informe sigue
        // firmando quien validó en el sistema, como siempre.
        '<fieldset><legend>🧪 Bioanalista que Procesa (solo si este convenio procesa de forma externa)</legend>' +
        '<p class="text-muted" style="margin-top:0;font-size:12.5px">Si lo completas, el informe de resultados de TODAS las órdenes de este convenio saldrá firmado por este Bioanalista en vez de por quien validó en BIOsoft — útil cuando el convenio es en realidad otro laboratorio procesando bajo su propio responsable. Déjalo vacío para un convenio normal.</p>' +
        '<div class="form-grid">' +
        '<div class="field"><label>Nombre Completo</label><input id="f_cnv_bioext_nombre" value="' + U.esc((convenio.bioanalistaExterno && convenio.bioanalistaExterno.nombre) || "") + '" placeholder="Ej. Dra. Ana María Torres"/></div>' +
        '<div class="field"><label>Número de Documento</label><input id="f_cnv_bioext_documento" value="' + U.esc((convenio.bioanalistaExterno && convenio.bioanalistaExterno.numeroDocumento) || "") + '"/></div>' +
        '<div class="field"><label>Registro Profesional (Tarjeta Profesional)</label><input id="f_cnv_bioext_registro" value="' + U.esc((convenio.bioanalistaExterno && convenio.bioanalistaExterno.registroProfesional) || "") + '"/></div>' +
        '<div class="field"><label>Universidad de Grado (opcional)</label><input id="f_cnv_bioext_universidad" value="' + U.esc((convenio.bioanalistaExterno && convenio.bioanalistaExterno.universidad) || "") + '"/></div>' +
        '<div class="field"><label>Firma Escaneada (imagen)</label><input type="file" id="f_cnv_bioext_firmaFile" accept="image/*"/></div>' +
        "</div>" +
        '<div id="cnv-bioext-firma-preview" style="margin-top:8px">' + (bioExternoFirmaTemp ? '<img src="' + bioExternoFirmaTemp + '" style="height:60px;background:#fff;border:1px solid var(--border);border-radius:8px;padding:4px"/>' : '<span class="text-muted">Sin firma cargada</span>') + "</div>" +
        "</fieldset>" +
        '<div class="flex gap-2 justify-between" style="margin-top:6px">' +
        '<button type="button" class="btn btn-ghost" data-modal-close>Cancelar</button>' +
        '<button type="submit" class="btn btn-primary">' + U.icon("check") + " Guardar Convenio</button>" +
        "</div></form>",
        { lg: true }
      );
      if (esCO) {
        var actualizarTipoSociedad = function () {
          wrap.querySelector("#cnv-tiposociedad-box").classList.toggle("hidden", wrap.querySelector("#f_cnv_tipopersona").value === "natural");
        };
        wrap.querySelector("#f_cnv_tipopersona").addEventListener("change", actualizarTipoSociedad);
        actualizarTipoSociedad();
      }
      wrap.querySelector("#f_cnv_bioext_firmaFile").addEventListener("change", function (e) {
        var file = e.target.files[0];
        if (!file) return;
        var reader = new FileReader();
        reader.onload = function (ev) {
          // Comprimida ANTES de guardarla en memoria — igual que la firma
          // de un usuario (ver renderFirma en views-admin.js): sin
          // comprimir, fácilmente supera el límite de 1 MiB por documento
          // de Firestore y la escritura del convenio fallaría en silencio.
          U.recomprimirDataUrlSiHaceFalta(ev.target.result, 500, 300000).then(function (comprimida) {
            bioExternoFirmaTemp = comprimida;
            wrap.querySelector("#cnv-bioext-firma-preview").innerHTML = '<img src="' + bioExternoFirmaTemp + '" style="height:60px;background:#fff;border:1px solid var(--border);border-radius:8px;padding:4px"/>';
          });
        };
        reader.readAsDataURL(file);
      });
      // Copago: solo se le pide tipo (fijo/%) y valor cuando el checkbox
      // está marcado — se reconstruye únicamente al marcar/desmarcar (no en
      // cada tecla, así el campo de valor nunca pierde el foco mientras se
      // escribe). Solo existe para Colombia (ver checkbox arriba).
      if (esCO) {
        function renderCopagoBox() {
          var activo = wrap.querySelector("#f_cnv_tienecopago").checked;
          var box = wrap.querySelector("#cnv-copago-box");
          if (!activo) { box.innerHTML = ""; return; }
          box.innerHTML =
            '<div class="field"><label>Tipo de Copago</label><select id="f_cnv_copagotipo">' +
            '<option value="fijo" ' + (convenio.copagoTipo !== "porcentaje" ? "selected" : "") + '>Valor fijo</option>' +
            '<option value="porcentaje" ' + (convenio.copagoTipo === "porcentaje" ? "selected" : "") + ">Porcentaje del total</option>" +
            "</select></div>" +
            '<div class="field"><label>Valor del Copago</label><input type="number" step="any" min="0" id="f_cnv_copagovalor" value="' + (convenio.copagoValor || 0) + '"/></div>';
        }
        wrap.querySelector("#f_cnv_tienecopago").addEventListener("change", renderCopagoBox);
        renderCopagoBox();
      }
      wrap.querySelector("#convenio-form").addEventListener("submit", function (e) {
        e.preventDefault();
        var data = {
          tenantId: tenantId,
          nombre: wrap.querySelector("#f_cnv_nombre").value.trim(),
          referencia: wrap.querySelector("#f_cnv_referencia").value.trim(),
          tipo: wrap.querySelector("#f_cnv_tipo").value,
          tipoAjuste: wrap.querySelector("#f_cnv_tipoajuste").value,
          descuentoGeneral: parseFloat(wrap.querySelector("#f_cnv_descuento").value) || 0,
          activo: wrap.querySelector("#f_cnv_activo").value === "1",
          nit: C.normalizarDocumentoTributario(wrap.querySelector("#f_cnv_nit").value.trim(), tenant.pais),
          direccion: wrap.querySelector("#f_cnv_direccion").value.trim(),
          ciudad: wrap.querySelector("#f_cnv_ciudad").value.trim(),
          tipoPersona: wrap.querySelector("#f_cnv_tipopersona").value,
          contactoNombre: wrap.querySelector("#f_cnv_contactonombre").value.trim(),
          contactoEmail: wrap.querySelector("#f_cnv_contactoemail").value.trim(),
          contactoCelular: wrap.querySelector("#f_cnv_contactocelular").value.trim(),
          tieneCopago: wrap.querySelector("#f_cnv_tienecopago") ? wrap.querySelector("#f_cnv_tienecopago").checked : false,
          copagoTipo: wrap.querySelector("#f_cnv_copagotipo") ? wrap.querySelector("#f_cnv_copagotipo").value : "fijo",
          copagoValor: wrap.querySelector("#f_cnv_copagovalor") ? (parseFloat(wrap.querySelector("#f_cnv_copagovalor").value) || 0) : 0,
          mostrarNumeroAutorizacion: wrap.querySelector("#f_cnv_mostrarautorizacion") ? wrap.querySelector("#f_cnv_mostrarautorizacion").checked : false,
          ocultarMembrete: wrap.querySelector("#f_cnv_ocultarmembrete").checked,
          bioanalistaExterno: {
            nombre: wrap.querySelector("#f_cnv_bioext_nombre").value.trim(),
            numeroDocumento: wrap.querySelector("#f_cnv_bioext_documento").value.trim(),
            registroProfesional: wrap.querySelector("#f_cnv_bioext_registro").value.trim(),
            universidad: wrap.querySelector("#f_cnv_bioext_universidad").value.trim(),
            firmaDataUrl: bioExternoFirmaTemp
          }
        };
        if (esCO) {
          data.tipoSociedad = data.tipoPersona === "natural" ? "" : wrap.querySelector("#f_cnv_tiposociedad").value;
          data.regimenTributario = wrap.querySelector("#f_cnv_regimen").value;
          data.granContribuyente = wrap.querySelector("#f_cnv_grancontribuyente").checked;
          data.autorretenedor = wrap.querySelector("#f_cnv_autorretenedor").checked;
        }
        if (!data.nombre) { U.toast("Escribe el nombre del convenio.", "error"); return; }
        if (data.contactoEmail && data.contactoEmail.indexOf("@") === -1) { U.toast("El correo electrónico del contacto no es válido.", "error"); return; }
        if (isEdit) {
          S.cotizador.updateConvenio(convenio.id, data);
          S.addAudit(session.tenantId, session.nombre, session.rol, "UPDATE_CONVENIO", "convenio", convenio.id, "Actualizó el convenio " + data.nombre + ".");
        } else {
          var creado = S.cotizador.createConvenio(data);
          S.addAudit(session.tenantId, session.nombre, session.rol, "CREATE_CONVENIO", "convenio", creado.id, "Creó el convenio " + data.nombre + " (" + data.tipo + ").");
        }
        U.toast("Convenio guardado.", "success");
        U.closeModal(wrap);
        cargar();
      });
    }

    var preciosEspecialesSearchTerm = "";
    function abrirPreciosEspeciales(convenio) {
      var conPaquetes = paquetesActivos().length > 0;
      // El "catálogo de pruebas" de este convenio, en la práctica, es
      // justo esta lista — todo lo que tiene tarifa especial (puesta a
      // mano o cargada por Excel). Se cuenta aparte, antes de abrir el
      // modal, para que el encabezado deje clarísimo cuántas hay sin
      // tener que contarlas en la tabla.
      function totalEspecialesActual() {
        var mapa = convenioPreciosPorConvenio[convenio.id] || {};
        return Object.keys(mapa).length;
      }
      var wrap = U.openModal(
        '<h3 class="modal-title">💲 Precios Especiales — ' + U.esc(convenio.nombre) + '</h3>' +
        '<p class="text-muted" style="margin-top:0">Este es el catálogo de pruebas con tarifa especial de este convenio — agrégalas o quítalas aquí, a mano o con el botón "📥 Excel de Precios" de la tarjeta del convenio. Lo que no tenga precio especial usa el descuento general (' + (convenio.descuentoGeneral || 0) + '%, solo aplica a exámenes) o el precio regular.</p>' +
        '<p id="pe-contador" style="margin:0 0 12px;font-weight:700;font-size:13px"></p>' +
        (conPaquetes ?
          '<h4 style="margin:14px 0 6px">📦 Paquetes</h4>' +
          '<div class="table-wrap" style="max-height:220px;overflow-y:auto"><table><thead><tr><th>Paquete</th><th>Precio Base</th><th>Tipo</th><th style="min-width:120px">Valor</th><th></th></tr></thead><tbody id="pe-paq-tbody"></tbody></table></div>'
          : "") +
        '<h4 style="margin:14px 0 6px">🧪 Exámenes</h4>' +
        '<div class="field" style="margin-bottom:10px"><input id="pe-search" placeholder="Buscar examen por nombre o código CUPS para agregarlo…"/></div>' +
        '<div class="table-wrap" style="max-height:340px;overflow-y:auto"><table><thead><tr><th>Examen</th><th>Precio Base</th><th>Tipo</th><th style="min-width:120px">Valor</th><th></th></tr></thead><tbody id="pe-tbody"></tbody></table></div>' +
        '<div class="flex justify-between" style="margin-top:16px"><button type="button" class="btn btn-ghost" data-modal-close>Cerrar</button><span></span></div>',
        { lg: true }
      );
      preciosEspecialesSearchTerm = "";
      function actualizarContador() {
        var n = totalEspecialesActual();
        wrap.querySelector("#pe-contador").textContent = n
          ? "📋 " + n + " prueba(s)/paquete(s) con tarifa especial en este convenio"
          : "Aún no hay ninguna prueba con tarifa especial — búscala abajo para agregarla, o carga tu Excel de precios.";
      }
      actualizarContador();

      function renderTablaPaquetes() {
        if (!conPaquetes) return;
        wrap.querySelector("#pe-paq-tbody").innerHTML = paquetesActivos().map(function (p) {
          var especial = (convenioPreciosPorConvenio[convenio.id] || {})[p.id];
          return "<tr>" +
            "<td>" + U.esc(p.nombre) + '<div class="text-muted" style="font-size:11px">' + p.examenesIds.length + " examen(es) incluido(s)</div></td>" +
            "<td>" + fmtMoneda(p.precio || 0) + "</td>" +
            '<td><select data-pe-paq-modo="' + p.id + '"><option value="" ' + (!especial ? "selected" : "") + '>— Sin especial —</option><option value="descuento" ' + (especial && especial.modo === "descuento" ? "selected" : "") + '>% Descuento</option><option value="fijo" ' + (especial && especial.modo === "fijo" ? "selected" : "") + ">Precio Fijo</option></select></td>" +
            '<td><input type="number" step="any" min="0" data-pe-paq-valor="' + p.id + '" value="' + (especial ? especial.valor : "") + '" ' + (!especial ? 'style="display:none"' : "") + '/></td>' +
            '<td class="flex gap-2"><button type="button" class="btn btn-primary btn-sm" data-pe-paq-guardar="' + p.id + '" title="Guardar">' + U.icon("check") + "</button>" +
            (especial ? '<button type="button" class="btn btn-ghost btn-sm" data-pe-paq-quitar="' + p.id + '" title="Quitar tarifa especial">' + U.icon("trash") + "</button>" : "") + "</td>" +
            "</tr>";
        }).join("");

        wrap.querySelectorAll("[data-pe-paq-modo]").forEach(function (sel) {
          sel.addEventListener("change", function () {
            var input = wrap.querySelector('[data-pe-paq-valor="' + sel.dataset.pePaqModo + '"]');
            input.style.display = sel.value ? "" : "none";
          });
        });
        wrap.querySelectorAll("[data-pe-paq-quitar]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            var paqueteId = btn.dataset.pePaqQuitar;
            S.cotizador.quitarConvenioPrecio(tenantId, convenio.id, paqueteId);
            delete convenioPreciosPorConvenio[convenio.id][paqueteId];
            U.toast("Tarifa exclusiva del paquete quitada.", "success");
            actualizarContador();
            renderTablaPaquetes();
          });
        });
        wrap.querySelectorAll("[data-pe-paq-guardar]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            var paqueteId = btn.dataset.pePaqGuardar;
            var modo = wrap.querySelector('[data-pe-paq-modo="' + paqueteId + '"]').value;
            var valor = parseFloat(wrap.querySelector('[data-pe-paq-valor="' + paqueteId + '"]').value) || 0;
            if (!modo) {
              S.cotizador.quitarConvenioPrecio(tenantId, convenio.id, paqueteId);
              delete convenioPreciosPorConvenio[convenio.id][paqueteId];
              U.toast("Tarifa exclusiva del paquete quitada.", "success");
            } else {
              S.cotizador.setConvenioPrecio(tenantId, convenio.id, paqueteId, modo, valor);
              convenioPreciosPorConvenio[convenio.id] = convenioPreciosPorConvenio[convenio.id] || {};
              convenioPreciosPorConvenio[convenio.id][paqueteId] = { modo: modo, valor: valor };
              U.toast("Tarifa exclusiva del paquete guardada.", "success");
            }
            actualizarContador();
            renderTablaPaquetes();
          });
        });
      }

      function renderTabla() {
        var term = U.normalizar(preciosEspecialesSearchTerm.trim());
        var todos = poolExamenes();
        var pool = term
          ? todos.filter(function (e) { return U.normalizar(e.nombre).indexOf(term) !== -1 || e.cups.indexOf(term) !== -1; })
          : todos.filter(function (e) { return (convenioPreciosPorConvenio[convenio.id] || {})[e.id]; }); // sin buscar: solo muestra los que ya tienen especial, para no listar cientos de exámenes de una

        if (!term && !pool.length) {
          wrap.querySelector("#pe-tbody").innerHTML = '<tr><td colspan="5" class="text-muted">Aún no tienes precios especiales para este convenio. Busca un examen arriba para agregarle uno.</td></tr>';
          return;
        }

        wrap.querySelector("#pe-tbody").innerHTML = pool.map(function (e) {
          var especial = (convenioPreciosPorConvenio[convenio.id] || {})[e.id];
          return "<tr>" +
            "<td>" + U.esc(e.nombre) + '<div class="text-muted" style="font-size:11px">CUPS ' + e.cups + "</div></td>" +
            "<td>" + fmtMoneda(precioDe(e.id)) + "</td>" +
            '<td><select data-pe-modo="' + e.id + '"><option value="" ' + (!especial ? "selected" : "") + '>— Sin especial —</option><option value="descuento" ' + (especial && especial.modo === "descuento" ? "selected" : "") + '>% Descuento</option><option value="fijo" ' + (especial && especial.modo === "fijo" ? "selected" : "") + ">Precio Fijo</option></select></td>" +
            '<td><input type="number" step="any" min="0" data-pe-valor="' + e.id + '" value="' + (especial ? especial.valor : "") + '" ' + (!especial ? 'style="display:none"' : "") + '/></td>' +
            '<td class="flex gap-2"><button type="button" class="btn btn-primary btn-sm" data-pe-guardar="' + e.id + '" title="Guardar">' + U.icon("check") + "</button>" +
            (especial ? '<button type="button" class="btn btn-ghost btn-sm" data-pe-quitar="' + e.id + '" title="Quitar tarifa especial">' + U.icon("trash") + "</button>" : "") + "</td>" +
            "</tr>";
        }).join("");

        wrap.querySelectorAll("[data-pe-modo]").forEach(function (sel) {
          sel.addEventListener("change", function () {
            var input = wrap.querySelector('[data-pe-valor="' + sel.dataset.peModo + '"]');
            input.style.display = sel.value ? "" : "none";
          });
        });
        wrap.querySelectorAll("[data-pe-quitar]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            var examId = btn.dataset.peQuitar;
            S.cotizador.quitarConvenioPrecio(tenantId, convenio.id, examId);
            delete convenioPreciosPorConvenio[convenio.id][examId];
            U.toast("Precio especial quitado.", "success");
            actualizarContador();
            renderTabla();
          });
        });
        wrap.querySelectorAll("[data-pe-guardar]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            var examId = btn.dataset.peGuardar;
            var modo = wrap.querySelector('[data-pe-modo="' + examId + '"]').value;
            var valor = parseFloat(wrap.querySelector('[data-pe-valor="' + examId + '"]').value) || 0;
            if (!modo) {
              S.cotizador.quitarConvenioPrecio(tenantId, convenio.id, examId);
              delete convenioPreciosPorConvenio[convenio.id][examId];
              U.toast("Precio especial quitado.", "success");
            } else {
              S.cotizador.setConvenioPrecio(tenantId, convenio.id, examId, modo, valor);
              convenioPreciosPorConvenio[convenio.id] = convenioPreciosPorConvenio[convenio.id] || {};
              convenioPreciosPorConvenio[convenio.id][examId] = { modo: modo, valor: valor };
              U.toast("Precio especial guardado.", "success");
            }
            actualizarContador();
            renderTabla();
          });
        });
      }

      wrap.querySelector("#pe-search").addEventListener("input", function (e) { preciosEspecialesSearchTerm = e.target.value; renderTabla(); });
      renderTablaPaquetes();
      renderTabla();
      wrap.querySelectorAll("[data-modal-close]").forEach(function (b) { b.addEventListener("click", function () { U.closeModal(wrap); cargar(); }); });
    }

    // Sube un Excel con el listado de tarifas que te pasó una empresa/
    // convenio aliado y aplica esos precios como precios especiales FIJOS de
    // ese convenio — reutiliza el mismo detector de encabezado (columnas
    // CUPS/Código y/o Nombre/Examen + Tarifa/Precio/Valor) de la plantilla
    // de precios regular, pero solo contra los exámenes que YA existen en
    // tu catálogo (un convenio no agrega exámenes nuevos, solo les pone un
    // precio especial). Empareja primero por CUPS y, si el archivo no trae
    // uno (o no coincide), por nombre — caso real: laboratorios de
    // Venezuela que no manejan código CUPS en su lista de precios.
    function subirExcelPrecioConvenio(convenio, file) {
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function (ev) {
        try {
          var wb = XLSX.read(new Uint8Array(ev.target.result), { type: "array" });
          var examenesPool = poolExamenes();
          var examenPorCups = {};
          examenesPool.forEach(function (ex) { if (ex.cups) examenPorCups[ex.cups] = ex; });
          var matchesPorExamId = {};
          var seEncontroEncabezado = false, filasConDatos = 0;

          wb.SheetNames.forEach(function (nombreHoja) {
            var filas = XLSX.utils.sheet_to_json(wb.Sheets[nombreHoja], { header: 1, defval: "" });
            var encabezado = ubicarEncabezado(filas);
            if (!encabezado) return;
            seEncontroEncabezado = true;
            for (var i = encabezado.fila + 1; i < filas.length; i++) {
              var fila = filas[i];
              var cups = encabezado.colCups !== -1 ? normalizarCups(fila[encabezado.colCups]) : "";
              var celdaPrecio = fila[encabezado.colPrecio];
              var precio = typeof celdaPrecio === "number" ? celdaPrecio : parseFloat(String(celdaPrecio).replace(/[^0-9,.\-]/g, "").replace(/\./g, "").replace(",", "."));
              var nombreArchivo = encabezado.colNombre !== -1 ? String(fila[encabezado.colNombre] || "").trim() : "";
              if ((!cups && !nombreArchivo) || isNaN(precio)) continue;
              filasConDatos++;
              // Primero por CUPS, si el archivo trae uno y coincide con el
              // catálogo; si no, por nombre — algunos laboratorios (ej. en
              // Venezuela) no manejan CUPS y solo traen el nombre del examen.
              var exam = (cups && examenPorCups[cups]) || mejorCoincidenciaPorNombre(examenesPool, nombreArchivo);
              if (exam) {
                matchesPorExamId[exam.id] = {
                  examId: exam.id, cups: cups, nombreCatalogo: exam.nombre, nombreArchivo: nombreArchivo, precio: precio,
                  confiable: !nombreArchivo || pareceMismoExamen(exam.nombre, nombreArchivo)
                };
              }
            }
          });

          var matches = Object.keys(matchesPorExamId).map(function (k) { return matchesPorExamId[k]; });
          if (!matches.length) {
            var msg = !seEncontroEncabezado
              ? "No encontramos columnas de examen/código y precio en el archivo. Verifica que tenga encabezados como \"CUPS\"/\"Código\" o \"Nombre\"/\"Examen\", y \"Tarifa\", \"Precio\" o \"Valor\"."
              : "Encontramos " + filasConDatos + " fila(s) con examen y precio, pero ninguna coincide con exámenes de tu catálogo (ni por código ni por nombre).";
            U.toast(msg, "error");
            return;
          }
          abrirConfirmarPreciosConvenio(convenio, matches);
        } catch (err) {
          U.toast("No se pudo leer el archivo: " + err.message, "error");
        }
      };
      reader.readAsArrayBuffer(file);
    }

    function abrirConfirmarPreciosConvenio(convenio, matches) {
      matches.sort(function (a, b) { return (a.confiable === b.confiable) ? 0 : a.confiable ? 1 : -1; });
      var dudosos = matches.filter(function (m) { return !m.confiable; }).length;
      var wrap = U.openModal(
        '<h3 class="modal-title">Confirmar precios de "' + U.esc(convenio.nombre) + '" (' + matches.length + ')</h3>' +
        '<p class="text-muted" style="margin-top:0">Revisa especialmente las filas en rojo (el nombre del archivo no se parece al de tu catálogo) antes de aplicarlas como precio especial fijo de este convenio.' +
        (dudosos ? " Encontramos <b>" + dudosos + " caso(s)</b> así, ya vienen sin marcar." : "") + "</p>" +
        '<div class="flex gap-2" style="margin-bottom:8px"><button type="button" class="btn btn-ghost btn-sm" id="cnvexc-marcar-todos">Marcar todos</button><button type="button" class="btn btn-ghost btn-sm" id="cnvexc-desmarcar-todos">Desmarcar todos</button></div>' +
        '<div class="table-wrap" style="max-height:400px;overflow-y:auto"><table><thead><tr><th></th><th>CUPS</th><th>Tu catálogo</th><th>El archivo dice</th><th>Precio</th></tr></thead><tbody>' +
        matches.map(function (m) {
          return "<tr" + (m.confiable ? "" : " style='background:#fee2e2'") + ">" +
            "<td><input type='checkbox' data-cnvexc-match='" + m.examId + "' " + (m.confiable ? "checked" : "") + "/></td>" +
            "<td>" + U.esc(m.cups) + "</td><td>" + U.esc(m.nombreCatalogo) + "</td><td>" + U.esc(m.nombreArchivo || "—") + "</td><td>" + fmtMoneda(m.precio) + "</td></tr>";
        }).join("") + "</tbody></table></div>" +
        '<div class="flex gap-2 justify-between" style="margin-top:14px"><button class="btn btn-ghost" data-modal-close>Cancelar</button><button class="btn btn-primary" id="cnvexc-aplicar">' + U.icon("check") + " Aplicar como precios especiales</button></div>"
      );
      wrap.querySelector("#cnvexc-marcar-todos").addEventListener("click", function () {
        wrap.querySelectorAll("[data-cnvexc-match]").forEach(function (c) { c.checked = true; });
      });
      wrap.querySelector("#cnvexc-desmarcar-todos").addEventListener("click", function () {
        wrap.querySelectorAll("[data-cnvexc-match]").forEach(function (c) { c.checked = false; });
      });
      wrap.querySelector("#cnvexc-aplicar").addEventListener("click", function () {
        var idsMarcados = Array.prototype.slice.call(wrap.querySelectorAll("[data-cnvexc-match]:checked")).map(function (c) { return c.dataset.cnvexcMatch; });
        var aplicados = matches.filter(function (m) { return idsMarcados.indexOf(m.examId) !== -1; });
        aplicados.forEach(function (m) { S.cotizador.setConvenioPrecio(tenantId, convenio.id, m.examId, "fijo", m.precio); });
        U.toast((aplicados.length ? aplicados.length + " precio(s) especial(es) aplicados" : "Nada quedó marcado para aplicar") + ".", aplicados.length ? "success" : "error");
        U.closeModal(wrap);
        cargar();
        // Deja al laboratorio justo en la pantalla de "revisar y agregar o
        // quitar" (caso real pedido), con el catálogo recién cargado por
        // Excel ya listo para ajustar, en vez de tener que volver a buscar
        // el botón "💲 Precios Especiales" por su cuenta.
        if (aplicados.length) abrirPreciosEspeciales(convenio);
      });
    }

    // "Hoja de Trabajo" / reporte de un convenio: todos los exámenes de
    // órdenes ligadas a ese convenio en un rango de fechas, para que el
    // laboratorio pueda revisar o descargar (Excel) lo que le corresponde
    // facturar/reportar a esa empresa aliada.
    function abrirHojaTrabajoConvenio(convenio) {
      var hoy = new Date().toISOString().slice(0, 10);
      var hace30 = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
      var wrap = U.openModal(
        '<h3 class="modal-title">📋 Hoja de Trabajo — ' + U.esc(convenio.nombre) + '</h3>' +
        '<div class="form-grid">' +
        '<div class="field"><label>Desde</label><input type="date" id="hwc-desde" value="' + hace30 + '"/></div>' +
        '<div class="field"><label>Hasta</label><input type="date" id="hwc-hasta" value="' + hoy + '"/></div>' +
        "</div>" +
        '<div class="table-wrap" style="max-height:420px;overflow-y:auto;margin-top:10px"><table><thead><tr><th>N° Orden</th><th>Fecha</th><th>Paciente</th><th>Examen</th><th>Estado</th></tr></thead><tbody id="hwc-tbody"></tbody></table></div>' +
        '<div class="flex gap-2 justify-between" style="margin-top:14px"><button class="btn btn-ghost" data-modal-close>Cerrar</button><button type="button" class="btn btn-outline" id="hwc-descargar">' + U.icon("download") + " Descargar Excel</button></div>",
        { lg: true }
      );
      var filas = [];
      function itemsEnRango() {
        var desde = wrap.querySelector("#hwc-desde").value, hasta = wrap.querySelector("#hwc-hasta").value;
        var orders = S.listOrders(tenantId).filter(function (o) { return o.convenioId === convenio.id && o.fechaOrden.slice(0, 10) >= desde && o.fechaOrden.slice(0, 10) <= hasta; });
        var out = [];
        orders.forEach(function (o) {
          o.examenes.forEach(function (ex) {
            var exCat = C.examenEfectivo(ex.examId, tenant);
            out.push({
              numeroOrden: o.numeroOrden, fecha: U.fmtFechaCorta(o.fechaOrden), paciente: o.pacienteSnap ? [o.pacienteSnap.primerNombre, o.pacienteSnap.primerApellido].filter(Boolean).join(" ") : "—",
              examen: exCat ? exCat.nombre : ex.examId, estado: ex.estado
            });
          });
        });
        return out;
      }
      function renderTabla() {
        filas = itemsEnRango();
        wrap.querySelector("#hwc-tbody").innerHTML = filas.length ? filas.map(function (f) {
          return "<tr><td>" + U.esc(f.numeroOrden) + "</td><td>" + U.esc(f.fecha) + "</td><td>" + U.esc(f.paciente) + "</td><td>" + U.esc(f.examen) + "</td><td>" + window.BIO_badgeEstado(f.estado === "en_proceso" ? "pendiente" : f.estado) + "</td></tr>";
        }).join("") : '<tr><td colspan="5" class="text-muted">No hay exámenes de este convenio en el rango elegido.</td></tr>';
      }
      wrap.querySelector("#hwc-desde").addEventListener("change", renderTabla);
      wrap.querySelector("#hwc-hasta").addEventListener("change", renderTabla);
      wrap.querySelector("#hwc-descargar").addEventListener("click", function () {
        if (!filas.length) { U.toast("No hay datos para descargar.", "error"); return; }
        var ws = XLSX.utils.json_to_sheet(filas.map(function (f) { return { "N° Orden": f.numeroOrden, Fecha: f.fecha, Paciente: f.paciente, Examen: f.examen, Estado: f.estado }; }));
        var wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Hoja de Trabajo");
        XLSX.writeFile(wb, "Hoja_Trabajo_" + convenio.nombre.replace(/[^a-z0-9]+/gi, "_") + ".xlsx");
      });
      renderTabla();
      wrap.querySelectorAll("[data-modal-close]").forEach(function (b) { b.addEventListener("click", function () { U.closeModal(wrap); }); });
    }

    // ---------------------------------------------------------------------
    // LABORATORIO DE REFERENCIA — precio de compra (lo que cobra el
    // laboratorio de referencia, ej. IDIME) y precio de venta (lo que este
    // laboratorio le cobra a su paciente) de cada examen que se remite,
    // para ver la ganancia de un vistazo. Es un catálogo independiente del
    // catálogo interno de exámenes — se sube por Excel porque suele traer
    // cientos o miles de exámenes muy especializados (patología, genética)
    // que el laboratorio nunca ofrece por sí mismo.
    // ---------------------------------------------------------------------
    function fmtGanancia(compra, venta) {
      var g = (venta || 0) - (compra || 0);
      var color = g > 0 ? "#16a34a" : g < 0 ? "#dc2626" : "#6b7280";
      return '<b style="color:' + color + '">' + (g >= 0 ? "+" : "") + fmtMoneda(g) + "</b>";
    }
    // Un laboratorio puede remitir exámenes a MÁS DE UN laboratorio de
    // referencia (ej. uno de patología, otro de genética) — cada uno con su
    // propio nombre y su propia tabla de tarifas, elegible con el selector
    // de arriba. Antes solo se podía registrar uno solo.
    function buildLabReferenciaHtml() {
      if (!laboratoriosReferencia.length) {
        return '<p class="text-muted" style="margin-top:14px">Registra aquí cada laboratorio de referencia al que remites exámenes — puedes agregar varios (ej. uno de patología, otro de genética), cada uno con su propia tabla de tarifas. Precio de compra al laboratorio de referencia y precio de venta a tu paciente, para ver tu ganancia en cada uno de un vistazo.</p>' +
          '<div class="form-grid" style="align-items:end;max-width:460px">' +
          '<div class="field"><label>Nombre del Laboratorio de Referencia</label><input id="ref-nombre-nuevo" placeholder="Ej. IDIME"/></div>' +
          '<button type="button" class="btn btn-primary btn-sm" id="btn-crear-lab-ref" style="height:38px">' + U.icon("plus") + " Crear Laboratorio</button>" +
          "</div>";
      }
      var labActual = laboratoriosReferencia.filter(function (l) { return l.id === labRefSeleccionadoId; })[0];
      var nombreActual = labActual ? labActual.nombre : "";
      return '<p class="text-muted" style="margin-top:14px">Precio de compra al laboratorio de referencia y precio de venta a tu paciente de cada examen que remites — para ver tu ganancia en cada uno, de un vistazo. Sube el listado de tarifas de compra por Excel (código, examen y tarifa) y define aquí a cuánto lo vendes tú.</p>' +
        '<div class="form-grid" style="align-items:end;margin-bottom:10px">' +
        '<div class="field"><label>Laboratorio de Referencia</label><select id="ref-lab-select">' +
        laboratoriosReferencia.map(function (l) { return '<option value="' + l.id + '" ' + (l.id === labRefSeleccionadoId ? "selected" : "") + ">" + U.esc(l.nombre) + "</option>"; }).join("") +
        "</select></div>" +
        '<div class="flex gap-2">' +
        '<button type="button" class="btn btn-outline btn-sm" id="btn-nuevo-lab-ref" style="height:38px">' + U.icon("plus") + " Nuevo</button>" +
        '<button type="button" class="btn btn-ghost btn-sm" id="btn-renombrar-lab-ref" style="height:38px" title="Renombrar ' + U.esc(nombreActual) + '">' + U.icon("edit") + "</button>" +
        '<button type="button" class="btn btn-ghost btn-sm" id="btn-eliminar-lab-ref" style="height:38px" title="Eliminar ' + U.esc(nombreActual) + '">' + U.icon("trash") + "</button>" +
        "</div>" +
        "</div>" +
        '<div class="flex gap-2 wrap" style="margin-bottom:12px">' +
        '<button type="button" class="btn btn-outline btn-sm" id="btn-descargar-plantilla-ref">' + U.icon("download") + " Descargar Plantilla Excel</button>" +
        '<label class="btn btn-outline btn-sm" style="cursor:pointer">' + U.icon("plus") + ' Subir Excel de Tarifas de Compra<input type="file" id="input-excel-ref" accept=".xlsx,.xls,.csv" style="display:none"/></label>' +
        "</div>" +
        (examenesReferencia.length
          ? '<div class="field" style="margin-bottom:12px"><input id="ref-search" placeholder="Buscar por nombre, código o CUPS entre ' + examenesReferencia.length + ' exámenes de ' + U.esc(nombreActual) + '…" value="' + U.esc(refSearchTerm) + '"/></div>' +
            '<div class="table-wrap" style="max-height:520px;overflow-y:auto"><table><thead><tr><th>Examen</th><th>Código</th><th>Compra</th><th style="min-width:130px">Venta</th><th>Ganancia</th></tr></thead><tbody id="ref-tbody"></tbody></table></div>'
          : '<p class="text-muted">Aún no has cargado tarifas de ' + U.esc(nombreActual) + '. Descarga la plantilla, complétala con el código, el examen y la tarifa de compra, y súbela aquí para empezar a ver tu margen en cada examen que remites.</p>')
        ;
    }
    function renderTablaLabReferencia() {
      var tbody = document.getElementById("ref-tbody");
      if (!tbody) return;
      var term = U.normalizar(refSearchTerm.trim());
      var pool = term
        ? examenesReferencia.filter(function (e) {
            return U.normalizar(e.nombre).indexOf(term) !== -1 || U.normalizar(e.codigoRef || "").indexOf(term) !== -1 || (e.cups || "").indexOf(term) !== -1;
          })
        : examenesReferencia.filter(function (e) { return e.precioVenta > 0; }); // sin buscar: solo los ya cotizados, para no listar miles de una
      tbody.innerHTML = pool.length ? pool.map(function (e) {
        var tagCatalogo = e.examId ? ' <span class="badge badge-pendiente" title="Ya se puede pedir en una orden, en Mi Catálogo">🔬 En catálogo</span>' : "";
        return "<tr data-ref-row='" + e.id + "' style='cursor:pointer'><td>" + U.esc(e.nombre) + tagCatalogo + '<div class="text-muted" style="font-size:11px">' + U.esc(e.codigoRef || "") + (e.cups ? " · CUPS " + U.esc(e.cups) : "") + "</div></td>" +
          "<td>" + U.esc(e.codigoRef || "—") + "</td>" +
          "<td>" + fmtMoneda(e.precioCompra) + "</td>" +
          "<td><input type='number' step='any' min='0' data-ref-venta='" + e.id + "' value='" + (e.precioVenta || "") + "' placeholder='0' onclick='event.stopPropagation()' " + (preciosRestringidos ? "disabled" : "") + "/></td>" +
          "<td data-ref-ganancia='" + e.id + "'>" + fmtGanancia(e.precioCompra, e.precioVenta) + "</td></tr>";
      }).join("") : '<tr><td colspan="5" class="text-muted">' + (term ? "Sin resultados para tu búsqueda." : "Aún no le has puesto precio de venta a ningún examen — búscalo arriba para empezar.") + "</td></tr>";

      tbody.querySelectorAll("[data-ref-venta]").forEach(function (inp) {
        inp.addEventListener("change", function () {
          var id = inp.dataset.refVenta;
          var venta = parseFloat(inp.value) || 0;
          S.cotizador.setPrecioVentaReferencia(tenantId, id, venta);
          var e = examenesReferencia.filter(function (x) { return x.id === id; })[0];
          if (e) e.precioVenta = venta;
          var celdaGanancia = tbody.querySelector('[data-ref-ganancia="' + id + '"]');
          if (celdaGanancia) celdaGanancia.innerHTML = fmtGanancia(e ? e.precioCompra : 0, venta);
          U.toast("Precio de venta guardado.", "success");
        });
      });
      tbody.querySelectorAll("[data-ref-row]").forEach(function (tr) {
        tr.addEventListener("click", function () {
          abrirDetalleExamenReferencia(examenesReferencia.filter(function (e) { return e.id === tr.dataset.refRow; })[0]);
        });
      });
    }
    function abrirDetalleExamenReferencia(examen) {
      if (!examen) return;
      var wrap = U.openModal(
        '<h3 class="modal-title">' + U.esc(examen.nombre) + '</h3>' +
        '<p class="text-muted" style="margin-top:0">' + U.esc(examen.laboratorioReferencia || "Laboratorio de referencia") + " · Código " + U.esc(examen.codigoRef || "—") + (examen.cups ? " · CUPS " + U.esc(examen.cups) : "") + "</p>" +
        '<div class="form-grid">' +
        '<div class="field"><label>Precio de Compra (' + U.esc(examen.laboratorioReferencia || "laboratorio de referencia") + ')</label><input value="' + fmtMoneda(examen.precioCompra) + '" disabled/></div>' +
        '<div class="field"><label>Precio de Venta (a tu paciente)</label><input type="text" inputmode="decimal" id="rd-venta" value="' + (examen.precioVenta || "") + '" placeholder="0" ' + (preciosRestringidos ? "disabled" : "") + '/></div>' +
        "</div>" +
        '<p style="margin:10px 0 0;font-size:14px">Ganancia: <span id="rd-ganancia">' + fmtGanancia(examen.precioCompra, examen.precioVenta) + "</span></p>" +
        '<div class="flex gap-2 justify-between" style="margin-top:16px"><button class="btn btn-ghost" data-modal-close>Cerrar</button>' + (preciosRestringidos ? "" : '<button type="button" class="btn btn-primary" id="rd-guardar">' + U.icon("check") + " Guardar Precio de Venta</button>") + "</div>"
      );
      if (!preciosRestringidos) {
        wrap.querySelector("#rd-venta").addEventListener("input", function (e) {
          wrap.querySelector("#rd-ganancia").innerHTML = fmtGanancia(examen.precioCompra, U.parseMonto(e.target.value));
        });
        wrap.querySelector("#rd-guardar").addEventListener("click", function () {
          var venta = U.parseMonto(wrap.querySelector("#rd-venta").value);
          S.cotizador.setPrecioVentaReferencia(tenantId, examen.id, venta);
          examen.precioVenta = venta;
          U.toast("Precio de venta guardado.", "success");
          U.closeModal(wrap);
          cargar();
        });
      }
    }
    // Modal compartido para "Crear Laboratorio" (sin labExistente) y
    // "Renombrar" (con labExistente) — mismo formulario, un solo nombre.
    function abrirFormLaboratorioReferencia(labExistente) {
      var wrap = U.openModal(
        '<h3 class="modal-title">' + (labExistente ? "Renombrar " + U.esc(labExistente.nombre) : "Nuevo Laboratorio de Referencia") + '</h3>' +
        '<div class="field"><label>Nombre del Laboratorio</label><input id="lr-nombre" value="' + U.esc(labExistente ? labExistente.nombre : "") + '" placeholder="Ej. IDIME"/></div>' +
        '<div class="flex gap-2 justify-between" style="margin-top:16px"><button class="btn btn-ghost" data-modal-close>Cancelar</button><button type="button" class="btn btn-primary" id="lr-guardar">' + U.icon("check") + (labExistente ? " Guardar" : " Crear Laboratorio") + "</button></div>"
      );
      wrap.querySelector("#lr-guardar").addEventListener("click", function () {
        var nombre = wrap.querySelector("#lr-nombre").value.trim();
        if (!nombre) { U.toast("Escribe el nombre del laboratorio.", "error"); return; }
        if (labExistente) {
          S.cotizador.renombrarLaboratorioReferencia(tenantId, labExistente.id, nombre);
        } else {
          var nuevo = S.cotizador.crearLaboratorioReferencia(tenantId, nombre);
          labRefSeleccionadoId = nuevo.id;
        }
        U.closeModal(wrap);
        U.toast(labExistente ? "Laboratorio renombrado." : "Laboratorio creado.", "success");
        cargar();
      });
    }
    function wireLabReferencia() {
      var btnCrearInicial = document.getElementById("btn-crear-lab-ref");
      if (btnCrearInicial) btnCrearInicial.addEventListener("click", function () {
        var nombre = document.getElementById("ref-nombre-nuevo").value.trim();
        if (!nombre) { U.toast("Escribe el nombre del laboratorio.", "error"); return; }
        var nuevo = S.cotizador.crearLaboratorioReferencia(tenantId, nombre);
        labRefSeleccionadoId = nuevo.id;
        cargar();
      });
      var selLab = document.getElementById("ref-lab-select");
      if (selLab) selLab.addEventListener("change", function () {
        labRefSeleccionadoId = selLab.value;
        refSearchTerm = "";
        cargar();
      });
      var btnNuevoLab = document.getElementById("btn-nuevo-lab-ref");
      if (btnNuevoLab) btnNuevoLab.addEventListener("click", function () { abrirFormLaboratorioReferencia(null); });
      var btnRenombrarLab = document.getElementById("btn-renombrar-lab-ref");
      if (btnRenombrarLab) btnRenombrarLab.addEventListener("click", function () {
        var labActual = laboratoriosReferencia.filter(function (l) { return l.id === labRefSeleccionadoId; })[0];
        if (labActual) abrirFormLaboratorioReferencia(labActual);
      });
      var btnEliminarLab = document.getElementById("btn-eliminar-lab-ref");
      if (btnEliminarLab) btnEliminarLab.addEventListener("click", function () {
        var labActual = laboratoriosReferencia.filter(function (l) { return l.id === labRefSeleccionadoId; })[0];
        if (!labActual) return;
        if (!confirm('¿Eliminar el laboratorio de referencia "' + labActual.nombre + '"? Solo se puede si todavía no tiene tarifas cargadas.')) return;
        var res = S.cotizador.eliminarLaboratorioReferencia(tenantId, labActual.id);
        if (!res.ok) { U.toast(res.error, "error"); return; }
        labRefSeleccionadoId = "";
        U.toast("Laboratorio eliminado.", "success");
        cargar();
      });
      var btnPlantilla = document.getElementById("btn-descargar-plantilla-ref");
      if (btnPlantilla) btnPlantilla.addEventListener("click", function () {
        var ws = XLSX.utils.json_to_sheet([{ Codigo: "K503", Examen: "ACIDO FOLICO EN SUERO", CUPS: "903105", Tarifa: 17000 }]);
        var wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Tarifas");
        XLSX.writeFile(wb, "Plantilla_Tarifas_Laboratorio_Referencia.xlsx");
      });
      var inputExcel = document.getElementById("input-excel-ref");
      if (inputExcel) inputExcel.addEventListener("change", subirExcelReferencia);
      var search = document.getElementById("ref-search");
      if (search) search.addEventListener("input", function (e) { refSearchTerm = e.target.value; renderTablaLabReferencia(); });
      renderTablaLabReferencia();
    }

    function ubicarEncabezadoReferencia(filas) {
      var maxFilasABuscar = Math.min(filas.length, 15);
      for (var f = 0; f < maxFilasABuscar; f++) {
        var fila = filas[f] || [];
        var colCodigo = -1, colExamen = -1, colTarifa = -1, colCups = -1;
        for (var c = 0; c < fila.length; c++) {
          var t = U.normalizar(String(fila[c] || ""));
          if (colCodigo === -1 && t.indexOf("cod") !== -1) colCodigo = c;
          if (colExamen === -1 && (t.indexOf("examen") !== -1 || t.indexOf("nombre") !== -1 || t.indexOf("descripcion") !== -1 || t.indexOf("prueba") !== -1)) colExamen = c;
          // Cada laboratorio de referencia nombra su columna de precio a su
          // manera — algunos literalmente ponen "$" como encabezado (caso
          // real: plantilla de GENOMIK), otros "Costo"/"Monto"/"USD"/
          // "Compra" en vez de "Tarifa"/"Precio"/"Valor". Cuantas más
          // variantes reconoce, menos plantillas reales terminan rechazadas
          // con "no encontramos columnas" sin necesidad real.
          if (colTarifa === -1 && (t.indexOf("tarifa") !== -1 || t.indexOf("precio") !== -1 || t.indexOf("valor") !== -1 ||
            t.indexOf("costo") !== -1 || t.indexOf("monto") !== -1 || t.indexOf("compra") !== -1 || t.indexOf("usd") !== -1 ||
            t === "$" || t === "cop" || t === "pvp")) colTarifa = c;
          if (colCups === -1 && t.indexOf("cups") !== -1) colCups = c;
        }
        if (colCodigo !== -1 && colExamen !== -1 && colTarifa !== -1) return { fila: f, colCodigo: colCodigo, colExamen: colExamen, colTarifa: colTarifa, colCups: colCups };
      }
      return null;
    }
    function subirExcelReferencia(e) {
      var file = e.target.files[0];
      if (!file) return;
      var labActual = laboratoriosReferencia.filter(function (l) { return l.id === labRefSeleccionadoId; })[0];
      if (!labActual) { U.toast('Primero crea o elige un laboratorio de referencia arriba.', "error"); e.target.value = ""; return; }
      var nombreLab = labActual.nombre;
      var reader = new FileReader();
      reader.onload = function (ev) {
        try {
          var wb = XLSX.read(new Uint8Array(ev.target.result), { type: "array" });
          var filasValidas = [];
          wb.SheetNames.forEach(function (nombreHoja) {
            var filas = XLSX.utils.sheet_to_json(wb.Sheets[nombreHoja], { header: 1, defval: "" });
            var encabezado = ubicarEncabezadoReferencia(filas);
            if (!encabezado) return;
            for (var i = encabezado.fila + 1; i < filas.length; i++) {
              var fila = filas[i];
              var codigo = String(fila[encabezado.colCodigo] || "").trim();
              var nombre = String(fila[encabezado.colExamen] || "").trim();
              var celdaTarifa = fila[encabezado.colTarifa];
              var tarifa = typeof celdaTarifa === "number" ? celdaTarifa : parseFloat(String(celdaTarifa).replace(/[^0-9,.\-]/g, "").replace(/\./g, "").replace(",", "."));
              var cups = encabezado.colCups !== -1 ? String(fila[encabezado.colCups] || "").trim() : "";
              if (!codigo || !nombre || isNaN(tarifa)) continue;
              filasValidas.push({ codigoRef: codigo, nombre: nombre, cups: cups, precioCompra: tarifa });
            }
          });
          if (!filasValidas.length) {
            U.toast('No encontramos columnas de Código, Examen y Tarifa en el archivo. Descarga la plantilla para ver el formato esperado.', "error");
            return;
          }
          // Cada examen de la lista debe poder pedirse en una orden real, no
          // solo verse en esta pestaña de tarifas — si ya existe en el
          // catálogo (de fábrica o propio) se reutiliza tal cual; si no, se
          // crea como examen propio con su insignia de "Examen de
          // Referencia" + el laboratorio al que se remite.
          var sync = C.sincronizarCatalogoDesdeReferencia(tenant, labActual.id, nombreLab, filasValidas);
          var nuevosEnCatalogo = 0;
          filasValidas.forEach(function (f) {
            var info = sync[f.codigoRef];
            if (!info) return;
            f.examId = info.examId;
            if (info.creado) nuevosEnCatalogo++;
          });
          S.updateTenant(tenantId, { examenesPersonalizados: tenant.examenesPersonalizados, seccionesPersonalizadas: tenant.seccionesPersonalizadas });
          S.cotizador.bulkUpsertExamenesReferencia(tenantId, labActual.id, nombreLab, filasValidas);
          var msg = filasValidas.length + " examen(es) de " + nombreLab + " cargados/actualizados";
          msg += nuevosEnCatalogo ? (" (" + nuevosEnCatalogo + " nuevo(s) agregados al catálogo)." ) : " (ya estaban en el catálogo).";
          U.toast(msg, "success");
          cargar();
        } catch (err) {
          U.toast("No se pudo leer el archivo: " + err.message, "error");
        }
      };
      reader.readAsArrayBuffer(file);
    }

    // ---------------------------------------------------------------------
    // HISTORIAL
    // ---------------------------------------------------------------------
    // Resumen de ventas por vendedor (control estilo CRM) — útil para
    // laboratorios con equipo comercial, para saber quién cerró cada venta.
    // Se calcula al vuelo a partir de las cotizaciones ya pagadas, sin
    // necesidad de un reporte aparte.
    function buildResumenVendedoresHtml() {
      var pagadas = cotizaciones.filter(function (c) { return c.estado === "pagada"; });
      if (!pagadas.length) return "";
      var porVendedor = {};
      pagadas.forEach(function (c) {
        var nombre = (c.pago && c.pago.vendedorNombre) || "Sin asignar";
        porVendedor[nombre] = porVendedor[nombre] || { ventas: 0, total: 0 };
        porVendedor[nombre].ventas++;
        porVendedor[nombre].total += (c.pago && c.pago.monto != null) ? c.pago.monto : c.total;
      });
      var filas = Object.keys(porVendedor).map(function (nombre) {
        return { nombre: nombre, ventas: porVendedor[nombre].ventas, total: porVendedor[nombre].total };
      }).sort(function (a, b) { return b.total - a.total; });
      return '<div class="card" style="margin:14px 0;background:var(--bg-soft, #f8fafc)"><h4 style="margin:0 0 8px;font-size:13.5px">📊 Ventas por Vendedor (histórico)</h4>' +
        '<div class="table-wrap"><table><thead><tr><th>Vendedor</th><th>Ventas</th><th>Monto Total</th></tr></thead><tbody>' +
        filas.map(function (f) { return "<tr><td>" + U.esc(f.nombre) + "</td><td>" + f.ventas + "</td><td><b>" + fmtMoneda(f.total) + "</b></td></tr>"; }).join("") +
        "</tbody></table></div></div>";
    }

    function buildHistorialHtml() {
      if (!cotizaciones.length) return '<p class="text-muted" style="margin-top:14px">Aún no has generado ninguna cotización.</p>';
      return buildResumenVendedoresHtml() +
        '<div class="table-wrap" style="margin-top:14px"><table><thead><tr><th>Fecha</th><th>Cliente</th><th># Exámenes</th><th>Total</th><th>Estado</th><th></th></tr></thead><tbody>' +
        cotizaciones.map(function (c) {
          var cliente = c.cliente || {};
          var pagada = c.estado === "pagada";
          return "<tr><td>" + fmtFechaCorta(c.creadoEn) + "</td><td>" + U.esc(cliente.nombre || "—") + (c.convenio ? '<div class="text-muted" style="font-size:11px">🤝 ' + U.esc(c.convenio.nombre) + "</div>" : "") + "</td><td>" + c.examenes.length + "</td><td>" + fmtMoneda(c.total) + fmtMonedaExtra(c.total) + "</td>" +
            "<td>" + (pagada ? '<span class="badge badge-validado">Pagada</span>' : '<span class="badge badge-pendiente">Pendiente de pago</span>') + "</td>" +
            "<td><div class='flex gap-2 wrap'>" +
            "<button class='btn btn-ghost btn-sm' data-redescargar='" + c.id + "'>" + U.icon("download") + " Cotización</button>" +
            (pagada
              ? "<button class='btn btn-outline btn-sm' data-descargar-recibo='" + c.id + "'>" + U.icon("download") + " Recibo</button>" +
                "<button class='btn btn-primary btn-sm' data-enviar-recibo='" + c.id + "'>" + U.icon("send") + " Enviar Recibo</button>"
              : "<button class='btn btn-primary btn-sm' data-registrar-pago='" + c.id + "'>" + U.icon("check") + " Registrar Pago</button>") +
            "</div></td></tr>";
        }).join("") + "</tbody></table></div>";
    }

    function abrirRegistrarPago(cot) {
      var tenant = S.getTenant(tenantId);
      var usuarios = S.listUsers(tenantId).filter(function (u) { return u.activo; });
      var hoy = new Date().toISOString().slice(0, 10);
      var pctCashea = pctRecargoCasheaCot(tenant);
      var wrap = U.openModal(
        '<h3 class="modal-title">Registrar Pago — ' + fmtMoneda(cot.total) + fmtMonedaExtra(cot.total) + '</h3>' +
        '<p class="text-muted" style="margin-top:0">Cliente: ' + U.esc((cot.cliente && cot.cliente.nombre) || "—") + '</p>' +
        '<form id="pago-form"><div class="form-grid">' +
        '<div class="field"><label>Monto Pagado</label><input type="number" step="any" min="0" id="f_monto" value="' + cot.total + '" required/></div>' +
        '<div class="field"><label>Método de Pago</label><select id="f_metodoPago">' +
        opcionesMetodoPagoCotHtml(tenant) +
        "</select></div>" +
        '<div class="field"><label>Fecha de Pago</label><input type="date" id="f_fechaPago" value="' + hoy + '"/></div>' +
        '<div class="field"><label>Atendido por (vendedor)</label><select id="f_vendedor">' +
        (usuarios.length ? usuarios.map(function (u) { return '<option value="' + U.esc(u.nombre) + '" ' + (u.nombre === session.nombre ? "selected" : "") + ">" + U.esc(u.nombre) + "</option>"; }).join("") : '<option value="' + U.esc(session.nombre) + '">' + U.esc(session.nombre) + "</option>") +
        "</select></div>" +
        "</div>" +
        '<div class="flex gap-2 justify-between" style="margin-top:6px"><button type="button" class="btn btn-ghost" data-modal-close>Cancelar</button><button type="submit" class="btn btn-primary">' + U.icon("check") + " Registrar Pago</button></div>" +
        "</form>"
      );
      var inpMonto = wrap.querySelector("#f_monto");
      var selMetodo = wrap.querySelector("#f_metodoPago");
      var montoEditadoManualmente = false;
      if (inpMonto) inpMonto.addEventListener("input", function () { montoEditadoManualmente = true; });
      // Igual que al confirmar el pago de una Orden (ver views-orders.js):
      // elegir "Cashea" ajusta solo el Monto Pagado para incluir el
      // recargo configurado, sin pisar un monto que ya se haya escrito a
      // mano (ej. un abono parcial).
      if (selMetodo && inpMonto && pctCashea > 0) {
        selMetodo.addEventListener("change", function () {
          if (montoEditadoManualmente) return;
          inpMonto.value = selMetodo.value === "cashea" ? Math.round(cot.total * (1 + pctCashea / 100)) : cot.total;
        });
      }
      wrap.querySelector("#pago-form").addEventListener("submit", function (e) {
        e.preventDefault();
        var monto = parseFloat(wrap.querySelector("#f_monto").value) || 0;
        var metodoPago = wrap.querySelector("#f_metodoPago").value;
        var fechaPago = wrap.querySelector("#f_fechaPago").value || hoy;
        var vendedorNombre = wrap.querySelector("#f_vendedor").value;
        var patch = { estado: "pagada", pago: { fecha: fechaPago, monto: monto, metodoPago: metodoPago, vendedorNombre: vendedorNombre } };
        // Esta cotización se creó SIN recargo (nadie sabía todavía cómo
        // iba a pagar) — si ahora se paga con Cashea, el recargo se
        // reparte DENTRO del precio de cada examen recién aquí, antes de
        // guardar, con el mismo criterio de generarReciboDirecto() y de
        // una Orden: nunca como línea aparte en el recibo, y el detalle
        // exacto (% y valor) queda guardado solo para el Informe Cashea
        // del administrador.
        if (metodoPago === "cashea" && pctCashea > 0) {
          var factor = 1 + pctCashea / 100;
          patch.examenes = cot.examenes.map(function (ex) { return Object.assign({}, ex, { precio: ex.precio * factor }); });
          patch.total = cot.total * factor;
          patch.casheaRecargoPorcentaje = pctCashea;
          patch.casheaRecargoValor = patch.total - cot.total;
        }
        S.cotizador.updateCotizacion(cot.id, patch);
        S.addAudit(session.tenantId, session.nombre, session.rol, "REGISTRAR_PAGO_COTIZACION", "cotizacion", cot.id, "Registró el pago de la cotización de " + ((cot.cliente && cot.cliente.nombre) || "un cliente") + " por " + fmtMoneda(monto) + " (atendido por " + vendedorNombre + ").");
        U.toast("Pago registrado. Ya puedes enviar el recibo.", "success");
        U.closeModal(wrap);
        cargar();
      });
    }

    async function abrirEnviarRecibo(cot) {
      var tenant = S.getTenant(tenantId);
      var cliente = cot.cliente || {};
      var bytes = await BIO_PDF_RECIBO_COTIZACION.buildReciboCotizacionPDF(cot, tenant);
      var nombreArchivo = "Recibo_" + (cliente.nombre || "Cliente").replace(/\s+/g, "_") + ".pdf";
      U.downloadBytes(bytes, nombreArchivo);
      var montoRecibo = (cot.pago && cot.pago.monto) || cot.total;
      var mensaje = "Hola " + (cliente.nombre ? cliente.nombre.split(" ")[0] : "") + " 👋 Adjunto el recibo de pago de tu compra en " + tenant.nombre + " por " + fmtMoneda(montoRecibo) + textoMonedaExtra(montoRecibo) + ". ¡Gracias por tu confianza! Cualquier duda, quedamos atentos.";
      U.toast("Recibo generado y descargado.", "success");
      // Igual que en "Cotización lista": cuando el celular admite compartir
      // el archivo directamente, ese botón pasa a ser el principal (adjunta
      // el PDF de verdad) y "Enviar por WhatsApp" queda como alternativa de
      // solo texto — evita el enlace "blob:" roto que mandan algunos
      // celulares al compartir un PDF ya descargado desde Notificaciones.
      var htmlCompartirPDF = U.botonCompartirPDFHtml("rec-compartir", "btn-whatsapp btn-block");
      var wrap = U.openModal(
        '<h3 class="modal-title">Recibo listo</h3>' +
        '<p class="text-muted" style="margin-top:0">Ya se descargó el PDF. Adjúntalo antes de enviar por el canal que elijas.</p>' +
        (htmlCompartirPDF
          ? '<p class="text-muted" style="margin:0 0 8px;font-size:12.5px">Un solo clic: se abre el menú para compartir el PDF ya adjunto — puedes elegir WhatsApp ahí mismo.</p>' + htmlCompartirPDF +
            '<button class="btn btn-outline btn-block" id="rec-send-wa" style="margin-top:8px">' + U.icon("send") + " ¿No aparece WhatsApp arriba? Ábrelo tú mismo(a)</button>"
          : '<button class="btn btn-whatsapp btn-block" id="rec-send-wa">' + U.icon("send") + " Enviar por WhatsApp</button>") +
        (cliente.correo ? U.emailProviderButtonsHtml("rec-mail") : "") +
        '<div class="flex justify-between" style="margin-top:16px"><button class="btn btn-ghost" data-modal-close>Cerrar</button></div>'
      );
      wrap.querySelector("#rec-send-wa").addEventListener("click", function () { window.open(waLinkTo(cliente.whatsapp, mensaje), "_blank"); });
      var btnCompartirRecibo = wrap.querySelector("#rec-compartir");
      if (btnCompartirRecibo) btnCompartirRecibo.addEventListener("click", function () { U.compartirPDF(bytes, nombreArchivo, mensaje); });
      if (cliente.correo) U.wireEmailProviderButtons(wrap, "rec-mail", cliente.correo, "Recibo de pago — " + tenant.nombre, mensaje);
    }

    function wireHistorial() {
      root.querySelectorAll("[data-redescargar]").forEach(function (b) {
        b.addEventListener("click", async function () {
          var cot = cotizaciones.filter(function (c) { return c.id === b.dataset.redescargar; })[0];
          var tenant = S.getTenant(tenantId);
          var bytes = await BIO_PDF_COTIZACION.buildCotizacionPDF(cot, tenant);
          U.downloadBytes(bytes, "Cotizacion_" + ((cot.cliente && cot.cliente.nombre) || "Cliente").replace(/\s+/g, "_") + ".pdf");
        });
      });
      root.querySelectorAll("[data-registrar-pago]").forEach(function (b) {
        b.addEventListener("click", function () { abrirRegistrarPago(cotizaciones.filter(function (c) { return c.id === b.dataset.registrarPago; })[0]); });
      });
      root.querySelectorAll("[data-descargar-recibo]").forEach(function (b) {
        b.addEventListener("click", async function () {
          var cot = cotizaciones.filter(function (c) { return c.id === b.dataset.descargarRecibo; })[0];
          var tenant = S.getTenant(tenantId);
          var bytes = await BIO_PDF_RECIBO_COTIZACION.buildReciboCotizacionPDF(cot, tenant);
          U.downloadBytes(bytes, "Recibo_" + ((cot.cliente && cot.cliente.nombre) || "Cliente").replace(/\s+/g, "_") + ".pdf");
        });
      });
      root.querySelectorAll("[data-enviar-recibo]").forEach(function (b) {
        b.addEventListener("click", function () { abrirEnviarRecibo(cotizaciones.filter(function (c) { return c.id === b.dataset.enviarRecibo; })[0]); });
      });
    }

    cargar();
  };
})();
