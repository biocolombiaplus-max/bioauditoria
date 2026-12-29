/* BIOsoft — Vista: Médicos Remitentes (el profesional externo que remite
   pacientes al laboratorio) y la tarifa/comisión que el laboratorio le
   paga por cada uno — ver "Comisiones a Médicos Remitentes" en Reportes
   Administrativos para el cálculo de cuánto se le debe pagar a cada uno
   en un periodo. A diferencia de un Convenio (que le DEBE dinero al
   laboratorio), aquí el flujo del dinero es al revés. */
(function () {
  "use strict";
  window.BIO_VIEWS = window.BIO_VIEWS || {};
  var U = BIO_UI, S = BIO_STORE, C = BIO_CATALOG, F = window.BIO_formHelpers;

  // "$" es ambiguo en un laboratorio de Venezuela (que a diario maneja
  // bolívares, dólares y a veces pesos colombianos a la vez) — con el
  // código de la moneda base del laboratorio al lado (Bs/USD/COP, ver
  // fmtMonedaBase en catalog.js) no hay forma de confundirse. Colombia/
  // Ecuador/México se siguen viendo exactamente igual que siempre.
  function fmtMoneda(n) {
    return C.fmtMonedaBase(BIO_AUTH.currentTenant(), n);
  }

  var TIPOS_TARIFA = {
    fijo_orden: "Fijo por orden remitida",
    fijo_examen: "Fijo por examen remitido",
    porcentaje: "% del valor de la orden"
  };
  function tarifaTexto(m) {
    if (m.tipoTarifa === "porcentaje") return (m.valorTarifa || 0) + "% del valor de cada orden";
    if (m.tipoTarifa === "fijo_examen") return fmtMoneda(m.valorTarifa) + " por examen remitido";
    return fmtMoneda(m.valorTarifa) + " por orden remitida";
  }

  // -------------------------------------------------------------------
  // CARGA MASIVA DESDE EXCEL — mismo patrón ya usado en Cotizador (Lista
  // de Precios y Laboratorios de Referencia, ver views-cotizador.js):
  // plantilla descargable con un ejemplo, y al subirla se busca el
  // encabezado en las primeras filas (tolera columnas en cualquier orden,
  // y variantes razonables de cada nombre — "Teléfono"/"Celular",
  // "Correo"/"Email", etc.) en vez de exigir un formato exacto. Solo
  // "Nombre" es obligatorio; el resto, si falta, simplemente queda vacío
  // (o con el valor por defecto "Fijo por orden remitida"). Un médico que
  // ya existe (mismo nombre, sin importar mayúsculas/tildes) se ACTUALIZA
  // en vez de duplicarse — así se puede volver a subir el mismo archivo
  // después de corregirlo, o para ajustar la comisión de varios a la vez,
  // sin generar registros repetidos.
  function descargarPlantillaMedicos() {
    var ws = XLSX.utils.json_to_sheet([{
      Nombre: "Dr. Juan Pérez", Documento: "123456789", Especialidad: "Medicina General",
      "Teléfono": "3001234567", Correo: "juan.perez@email.com",
      "Tipo de Comisión": "Fijo por orden remitida", "Valor Comisión": 15000
    }]);
    var wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Médicos Remitentes");
    XLSX.writeFile(wb, "Plantilla_Medicos_Remitentes_BIOsoft.xlsx");
  }

  function ubicarEncabezadoMedicos(filas) {
    var maxFilasABuscar = Math.min(filas.length, 15);
    for (var f = 0; f < maxFilasABuscar; f++) {
      var fila = filas[f] || [];
      var col = { nombre: -1, documento: -1, especialidad: -1, telefono: -1, email: -1, tipoTarifa: -1, valorTarifa: -1 };
      for (var c = 0; c < fila.length; c++) {
        var t = U.normalizar(String(fila[c] || ""));
        if (col.nombre === -1 && t.indexOf("nombre") !== -1) col.nombre = c;
        if (col.documento === -1 && (t.indexOf("documento") !== -1 || t.indexOf("cedula") !== -1 || t.indexOf("nit") !== -1)) col.documento = c;
        if (col.especialidad === -1 && t.indexOf("especialidad") !== -1) col.especialidad = c;
        if (col.telefono === -1 && (t.indexOf("telefono") !== -1 || t.indexOf("celular") !== -1 || t.indexOf("whatsapp") !== -1)) col.telefono = c;
        if (col.email === -1 && (t.indexOf("correo") !== -1 || t.indexOf("email") !== -1 || t.indexOf("mail") !== -1)) col.email = c;
        if (col.tipoTarifa === -1 && t.indexOf("tipo") !== -1 && (t.indexOf("comision") !== -1 || t.indexOf("tarifa") !== -1)) col.tipoTarifa = c;
        if (col.valorTarifa === -1 && t.indexOf("tipo") === -1 && (t.indexOf("valor") !== -1 || t.indexOf("comision") !== -1 || t.indexOf("tarifa") !== -1)) col.valorTarifa = c;
      }
      if (col.nombre !== -1) return Object.assign({ fila: f }, col);
    }
    return null;
  }

  // Texto libre de la columna "Tipo de Comisión" -> clave interna. Tolera
  // que el laboratorio escriba exactamente la etiqueta que ve en el
  // formulario ("Fijo por orden remitida", "% del valor de la orden",
  // etc.) o algo más corto ("Por examen", "Porcentaje") — si no reconoce
  // nada, asume "Fijo por orden" (el valor por defecto de siempre).
  function tipoTarifaDesdeTexto(texto) {
    var t = U.normalizar(String(texto || ""));
    if (t.indexOf("%") !== -1 || t.indexOf("porcentaje") !== -1) return "porcentaje";
    if (t.indexOf("examen") !== -1) return "fijo_examen";
    return "fijo_orden";
  }

  function subirExcelMedicos(e, tenantId, session, onListo) {
    var file = e.target.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function (ev) {
      try {
        var wb = XLSX.read(new Uint8Array(ev.target.result), { type: "array" });
        var filasValidas = [];
        wb.SheetNames.forEach(function (nombreHoja) {
          var filas = XLSX.utils.sheet_to_json(wb.Sheets[nombreHoja], { header: 1, defval: "" });
          var col = ubicarEncabezadoMedicos(filas);
          if (!col) return;
          for (var i = col.fila + 1; i < filas.length; i++) {
            var fila = filas[i];
            var nombre = String(fila[col.nombre] || "").trim();
            if (!nombre) continue;
            filasValidas.push({
              nombre: nombre,
              documento: col.documento !== -1 ? String(fila[col.documento] || "").trim() : "",
              especialidad: col.especialidad !== -1 ? String(fila[col.especialidad] || "").trim() : "",
              telefono: col.telefono !== -1 ? String(fila[col.telefono] || "").trim() : "",
              email: col.email !== -1 ? String(fila[col.email] || "").trim() : "",
              tipoTarifa: col.tipoTarifa !== -1 ? tipoTarifaDesdeTexto(fila[col.tipoTarifa]) : "fijo_orden",
              valorTarifa: col.valorTarifa !== -1 ? (parseFloat(String(fila[col.valorTarifa]).replace(/[^0-9,.\-]/g, "").replace(/\./g, "").replace(",", ".")) || 0) : 0
            });
          }
        });
        if (!filasValidas.length) {
          U.toast('No encontramos la columna "Nombre" en el archivo. Descarga la plantilla para ver el formato esperado.', "error");
          return;
        }
        var existentesPorNombre = {};
        S.medicos.list(tenantId).forEach(function (m) { existentesPorNombre[U.normalizar(m.nombre)] = m; });
        var creados = 0, actualizados = 0;
        filasValidas.forEach(function (fila) {
          var existente = existentesPorNombre[U.normalizar(fila.nombre)];
          if (existente) {
            S.medicos.update(existente.id, fila);
            actualizados++;
          } else {
            S.medicos.create(Object.assign({ tenantId: tenantId, activo: true }, fila));
            creados++;
          }
        });
        S.addAudit(tenantId, session.nombre, session.rol, "IMPORT_MEDICOS_EXCEL", "medico", "", "Cargó médicos remitentes desde Excel: " + creados + " nuevo(s), " + actualizados + " actualizado(s).");
        U.toast(creados + " médico(s) nuevo(s) y " + actualizados + " actualizado(s) desde el Excel.", "success");
        if (onListo) onListo();
      } catch (err) {
        U.toast("No se pudo leer el archivo: " + err.message, "error");
      }
    };
    reader.readAsArrayBuffer(file);
  }

  window.BIO_VIEWS.medicos = function (root) {
    var session = BIO_AUTH.getSession();
    var tenantId = session.tenantId;
    var tenant = BIO_AUTH.currentTenant();
    var medicos = [];
    // Listas de precios "cargadas" que un médico puede usar como su lista
    // exclusiva (ver abrirFormMedico) — las MISMAS que ya existen en
    // Cotizaciones → Convenios, reutilizadas tal cual, nunca un catálogo
    // aparte: un convenio ya es, en el fondo, "una lista de precios con
    // nombre" (precio general con descuento, o precios puntuales por
    // examen), exactamente lo que un médico remitente también necesita.
    var convenios = [];

    function cargar() {
      medicos = S.medicos.list(tenantId);
      convenios = S.cotizador.listConvenios(tenantId).filter(function (c) { return c.activo; });
      build();
    }

    function build() {
      root.innerHTML =
        '<div class="card"><div class="card-header"><h3 class="card-title">Médicos Remitentes</h3>' +
        '<button class="btn btn-primary btn-sm" id="btn-nuevo-medico">' + U.icon("plus") + " Nuevo Médico</button></div>" +
        '<p class="text-muted" style="margin-top:0">Registra a cada médico externo que te remite pacientes y la comisión que le pagas — fija por orden, fija por examen, o un porcentaje del valor de la orden. Con esto ya puedes generar "Comisiones a Médicos Remitentes" en Reportes Administrativos para saber cuánto le debes pagar a cada uno en un periodo. ¿Son muchos? Descarga la plantilla, complétala y súbela de una sola vez — luego puedes seguir editando a cada uno normalmente desde aquí.</p>' +
        '<div class="flex gap-2 wrap" style="margin-bottom:14px">' +
        '<button class="btn btn-outline btn-sm" id="btn-descargar-plantilla-medicos">' + U.icon("download") + " Descargar Plantilla Excel</button>" +
        '<label class="btn btn-outline btn-sm" style="cursor:pointer">' + U.icon("plus") + ' Cargar Médicos desde Excel<input type="file" id="input-excel-medicos" accept=".xlsx,.xls,.csv" style="display:none"/></label>' +
        "</div>" +
        '<div id="medicos-grid" class="flex wrap gap-2" style="align-items:stretch">' +
        (medicos.length ? medicos.map(medicoCardHtml).join("") : '<p class="text-muted">Aún no has registrado ningún médico remitente.</p>') +
        "</div></div>";
      document.getElementById("btn-nuevo-medico").addEventListener("click", function () { abrirFormMedico(null); });
      document.getElementById("btn-descargar-plantilla-medicos").addEventListener("click", descargarPlantillaMedicos);
      document.getElementById("input-excel-medicos").addEventListener("change", function (e) {
        subirExcelMedicos(e, tenantId, session, function () { e.target.value = ""; cargar(); });
      });
      document.querySelectorAll("[data-editar-medico]").forEach(function (b) {
        b.addEventListener("click", function () { abrirFormMedico(medicos.filter(function (m) { return m.id === b.dataset.editarMedico; })[0]); });
      });
      document.querySelectorAll("[data-eliminar-medico]").forEach(function (b) {
        b.addEventListener("click", function () {
          var m = medicos.filter(function (x) { return x.id === b.dataset.eliminarMedico; })[0];
          if (!confirm('¿Eliminar al médico "' + m.nombre + '"? Las órdenes que ya lo tienen asignado conservan su nombre, pero dejarán de contar en el reporte de comisiones.')) return;
          S.medicos.eliminar(tenantId, m.id);
          U.toast("Médico eliminado.", "success");
          cargar();
        });
      });
      document.querySelectorAll("[data-tarifas-especiales]").forEach(function (b) {
        b.addEventListener("click", function () { abrirTarifasEspeciales(medicos.filter(function (m) { return m.id === b.dataset.tarifasEspeciales; })[0]); });
      });
    }

    // "Comisión activa" por defecto para no cambiarle el comportamiento a
    // ningún médico ya configurado ANTES de que existiera este interruptor
    // (todos ya traían tipoTarifa/valorTarifa listos para calcular su
    // comisión) — "Descuento" y "Lista exclusiva" sí nacen apagados por
    // defecto, son conceptos nuevos que nadie tenía configurado todavía.
    function comisionActiva(m) { return m.comisionActiva !== false; }
    function descuentoActivo(m) { return !!m.descuentoActivo && m.descuentoPorcentaje > 0; }
    function listaExclusivaActiva(m) { return !!m.listaExclusivaActiva && !!m.listaExclusivaConvenioId; }
    function nombreListaDelMedico(m) {
      if (!listaExclusivaActiva(m)) return "Lista General";
      var cv = convenios.filter(function (c) { return c.id === m.listaExclusivaConvenioId; })[0];
      return cv ? cv.nombre : "Lista General";
    }

    function medicoCardHtml(m) {
      // "Tarifas Especiales" (comisión distinta para exámenes puntuales,
      // ej. más costosos) solo tiene sentido cuando la comisión base ya es
      // "por examen remitido" — con "por orden" o "% del valor" no hay una
      // tarifa POR EXAMEN que pueda excepcionarse examen por examen.
      var numEspeciales = m.tipoTarifa === "fijo_examen" ? S.medicos.listTarifasExamen(tenantId, m.id).length : 0;
      return '<div class="card" style="width:280px' + (m.activo === false ? ";opacity:.55" : "") + '">' +
        '<div class="flex justify-between items-start"><h4 style="margin:0 0 2px">' + U.esc(m.nombre) + "</h4>" +
        (m.activo === false ? '<span class="badge badge-pendiente">Inactivo</span>' : '<span class="badge badge-validado">Activo</span>') +
        "</div>" +
        (m.especialidad ? '<p class="text-muted" style="margin:2px 0;font-size:12.5px">' + U.esc(m.especialidad) + "</p>" : "") +
        (m.documento ? '<p class="text-muted" style="margin:0 0 4px;font-size:12px">Doc. ' + U.esc(m.documento) + "</p>" : "") +
        '<div style="margin:10px 0;padding:9px 10px;background:var(--surface-2);border-radius:8px;font-size:12.5px;line-height:1.7">' +
        '<div>🤝 Comisión: <b>' + (comisionActiva(m) ? tarifaTexto(m) : "No aplica") + "</b></div>" +
        '<div>💲 Descuento a pacientes: <b>' + (descuentoActivo(m) ? m.descuentoPorcentaje + "%" : "No aplica") + "</b></div>" +
        '<div>📋 Lista de precios: <b>' + U.esc(nombreListaDelMedico(m)) + "</b></div>" +
        "</div>" +
        (numEspeciales ? '<p class="text-muted" style="margin:0 0 4px;font-size:12px">💲 ' + numEspeciales + " examen(es) con tarifa especial</p>" : "") +
        (m.telefono || m.email ? '<p class="text-muted" style="margin:0 0 10px;font-size:12px">' + [m.telefono, m.email].filter(Boolean).map(U.esc).join(" · ") + "</p>" : '<div style="margin-bottom:10px"></div>') +
        '<div class="flex gap-2 wrap">' +
        '<button type="button" class="btn btn-ghost btn-sm" data-editar-medico="' + m.id + '">' + U.icon("edit") + " Editar</button>" +
        (m.tipoTarifa === "fijo_examen" && comisionActiva(m) ? '<button type="button" class="btn btn-outline btn-sm" data-tarifas-especiales="' + m.id + '">💲 Tarifas Especiales</button>' : "") +
        '<button type="button" class="btn btn-ghost btn-sm" data-eliminar-medico="' + m.id + '">' + U.icon("trash") + " Eliminar</button>" +
        "</div></div>";
    }

    function abrirFormMedico(medico) {
      var esNuevo = !medico;
      medico = medico || {
        nombre: "", documento: "", especialidad: "", telefono: "", email: "",
        tipoTarifa: "fijo_orden", valorTarifa: 0, comisionActiva: true,
        descuentoActivo: false, descuentoPorcentaje: 0,
        listaExclusivaActiva: false, listaExclusivaConvenioId: "",
        activo: true
      };
      var wrap = U.openModal(
        '<h3 class="modal-title">' + (esNuevo ? "Nuevo Médico Remitente" : "Editar Médico Remitente") + "</h3>" +
        '<div class="form-grid">' +
        F.inp("med-nombre", "Nombre completo", medico.nombre, true) +
        F.inp("med-documento", "Documento (opcional)", medico.documento) +
        F.inp("med-especialidad", "Especialidad (opcional)", medico.especialidad) +
        F.inp("med-telefono", "Teléfono", medico.telefono) +
        F.inp("med-email", "Correo Electrónico", medico.email) +
        "</div>" +

        // ---- Comisión por remisión (lo que el laboratorio le paga a él) ----
        '<fieldset style="margin-top:14px"><legend>🤝 Comisión por Remisión</legend>' +
        '<label class="checkbox-row"><input type="checkbox" id="med-comisionActiva" ' + (medico.comisionActiva !== false ? "checked" : "") + '/> Se le paga comisión por cada paciente que remite</label>' +
        '<div id="med-comision-box" class="form-grid" style="margin-top:10px">' +
        F.sel("med-tipotarifa", "Tipo de Comisión", Object.keys(TIPOS_TARIFA).map(function (k) { return '<option value="' + k + '" ' + (medico.tipoTarifa === k ? "selected" : "") + ">" + TIPOS_TARIFA[k] + "</option>"; }).join("")) +
        '<div class="field"><label id="med-valortarifa-label">' + (medico.tipoTarifa === "porcentaje" ? "Porcentaje (%)" : "Valor") + '</label><input type="number" step="any" min="0" id="med-valortarifa" value="' + (medico.valorTarifa || 0) + '"/></div>' +
        "</div></fieldset>" +

        // ---- Descuento a sus pacientes (lo que el paciente paga de menos) ----
        '<fieldset style="margin-top:12px"><legend>💲 Descuento a sus Pacientes</legend>' +
        '<label class="checkbox-row"><input type="checkbox" id="med-descuentoActivo" ' + (medico.descuentoActivo ? "checked" : "") + '/> Los pacientes que remite reciben un descuento</label>' +
        '<div id="med-descuento-box" style="margin-top:10px;max-width:220px">' +
        '<div class="field"><label>Porcentaje de descuento (%)</label><input type="number" step="any" min="0" max="100" id="med-descuentoPorcentaje" value="' + (medico.descuentoPorcentaje || 0) + '"/></div>' +
        "</div></fieldset>" +

        // ---- Lista de precios sobre la que aplica todo lo anterior ----
        '<fieldset style="margin-top:12px"><legend>📋 Lista de Precios</legend>' +
        '<label class="checkbox-row"><input type="checkbox" id="med-listaExclusivaActiva" ' + (medico.listaExclusivaActiva ? "checked" : "") + '/> Usa una lista de precios exclusiva (no la Lista General)</label>' +
        '<div id="med-lista-box" style="margin-top:10px">' +
        (convenios.length
          ? F.sel("med-listaExclusivaConvenioId", "Lista de precios a usar", convenios.map(function (c) { return '<option value="' + c.id + '" ' + (c.id === medico.listaExclusivaConvenioId ? "selected" : "") + ">" + U.esc(c.nombre) + "</option>"; }).join(""))
          : '<p class="text-muted" style="font-size:12.5px;margin:0">Aún no tienes ninguna lista de precios creada — créala primero en Cotizaciones → 🤝 Convenios, aunque sea solo para este médico.</p>') +
        "</div>" +
        '<p class="text-muted" style="margin:10px 0 0;font-size:12px">En Nueva Orden, al elegir este médico (y sin seleccionar un convenio aparte), los exámenes se cobran según la lista elegida aquí; sin una lista exclusiva, se cobran según la <b>Lista General</b> de precios — el descuento de arriba, si está activo, siempre se calcula sobre esa misma lista.</p>' +
        "</fieldset>" +

        '<label class="checkbox-row" style="margin-top:14px"><input type="checkbox" id="med-activo" ' + (medico.activo === false ? "" : "checked") + '/> Médico activo (aparece para elegir en Nueva Orden)</label>' +
        '<div class="flex justify-between" style="margin-top:16px"><button class="btn btn-ghost" data-modal-close>Cancelar</button><button class="btn btn-primary" id="btn-guardar-medico">' + (esNuevo ? "Crear Médico" : "Guardar Cambios") + "</button></div>",
        { lg: true }
      );
      var selTipo = wrap.querySelector("#f_med-tipotarifa");
      var labelValor = wrap.querySelector("#med-valortarifa-label");
      selTipo.addEventListener("change", function () { labelValor.textContent = selTipo.value === "porcentaje" ? "Porcentaje (%)" : "Valor"; });

      // Cada interruptor muestra/oculta solo su propia caja de detalle — un
      // médico sin comisión, sin descuento y sin lista exclusiva sigue
      // siendo perfectamente válido (ej. uno que solo se registra por
      // trazabilidad, sin ningún acuerdo comercial).
      function chkBox(chkId, boxId) {
        var chk = wrap.querySelector("#" + chkId), box = wrap.querySelector("#" + boxId);
        if (!chk || !box) return;
        function actualizar() { box.style.display = chk.checked ? "" : "none"; }
        chk.addEventListener("change", actualizar);
        actualizar();
      }
      chkBox("med-comisionActiva", "med-comision-box");
      chkBox("med-descuentoActivo", "med-descuento-box");
      chkBox("med-listaExclusivaActiva", "med-lista-box");

      wrap.querySelector("#btn-guardar-medico").addEventListener("click", function () {
        var nombre = wrap.querySelector("#f_med-nombre").value.trim();
        if (!nombre) { U.toast("Escribe el nombre del médico.", "error"); return; }
        var listaExclusivaChk = wrap.querySelector("#med-listaExclusivaActiva").checked;
        var selLista = wrap.querySelector("#f_med-listaExclusivaConvenioId");
        if (listaExclusivaChk && !selLista) { U.toast("Crea primero una lista de precios (Convenio) para poder elegirla aquí.", "error"); return; }
        var data = {
          tenantId: tenantId,
          nombre: nombre,
          documento: wrap.querySelector("#f_med-documento").value.trim(),
          especialidad: wrap.querySelector("#f_med-especialidad").value.trim(),
          telefono: wrap.querySelector("#f_med-telefono").value.trim(),
          email: wrap.querySelector("#f_med-email").value.trim(),
          tipoTarifa: selTipo.value,
          // Con "% del valor de la orden" no tiene sentido más de 100% (le
          // pagaríamos al médico más de lo que cobró el laboratorio) — el
          // mismo tope que ya tiene el descuento a pacientes, abajo. Con
          // "Fijo por orden/examen" es un valor en dinero, sin tope.
          valorTarifa: selTipo.value === "porcentaje"
            ? Math.max(0, Math.min(100, parseFloat(wrap.querySelector("#med-valortarifa").value) || 0))
            : Math.max(0, parseFloat(wrap.querySelector("#med-valortarifa").value) || 0),
          comisionActiva: wrap.querySelector("#med-comisionActiva").checked,
          descuentoActivo: wrap.querySelector("#med-descuentoActivo").checked,
          descuentoPorcentaje: Math.max(0, Math.min(100, parseFloat(wrap.querySelector("#med-descuentoPorcentaje").value) || 0)),
          listaExclusivaActiva: listaExclusivaChk,
          listaExclusivaConvenioId: listaExclusivaChk && selLista ? selLista.value : "",
          activo: wrap.querySelector("#med-activo").checked
        };
        if (esNuevo) {
          S.medicos.create(data);
          S.addAudit(tenantId, session.nombre, session.rol, "CREATE_MEDICO_REMITENTE", "medico", nombre, "Registró al médico remitente " + nombre + ".");
          U.toast("Médico registrado.", "success");
        } else {
          S.medicos.update(medico.id, data);
          S.addAudit(tenantId, session.nombre, session.rol, "UPDATE_MEDICO_REMITENTE", "medico", medico.id, "Editó al médico remitente " + nombre + ".");
          U.toast("Médico actualizado.", "success");
        }
        U.closeModal(wrap);
        cargar();
      });
    }

    var tarifasEspecialesSearchTerm = "";
    function abrirTarifasEspeciales(medico) {
      var wrap = U.openModal(
        '<h3 class="modal-title">💲 Tarifas Especiales — ' + U.esc(medico.nombre) + "</h3>" +
        '<p class="text-muted" style="margin-top:0">A la mayoría de exámenes se les paga la comisión fija de siempre (' + fmtMoneda(medico.valorTarifa) + '). Para exámenes puntuales más costosos, define aquí un valor especial que reemplaza esa tarifa base solo para ese examen.</p>' +
        '<div class="field" style="margin-bottom:10px"><input id="te-search" placeholder="Buscar examen por nombre o código CUPS…"/></div>' +
        '<div class="table-wrap" style="max-height:380px;overflow-y:auto"><table><thead><tr><th>Examen</th><th>Tarifa Base</th><th style="min-width:140px">Tarifa Especial</th><th></th></tr></thead><tbody id="te-tbody"></tbody></table></div>' +
        '<div class="flex justify-between" style="margin-top:16px"><button type="button" class="btn btn-ghost" data-modal-close>Cerrar</button><span></span></div>',
        { lg: true }
      );
      tarifasEspecialesSearchTerm = "";

      function tarifasDeEsteMedico() {
        var lista = S.medicos.listTarifasExamen(tenantId, medico.id);
        var porExamen = {};
        lista.forEach(function (t) { porExamen[t.examId] = t; });
        return porExamen;
      }

      function renderTabla() {
        var term = U.normalizar(tarifasEspecialesSearchTerm.trim());
        var especiales = tarifasDeEsteMedico();
        var todos = C.examenesDisponibles(tenant);
        var pool = term
          ? todos.filter(function (e) { return U.normalizar(e.nombre).indexOf(term) !== -1 || (e.cups || "").indexOf(term) !== -1; })
          : todos.filter(function (e) { return especiales[e.id]; }); // sin buscar: solo muestra los que ya tienen tarifa especial

        if (!term && !pool.length) {
          wrap.querySelector("#te-tbody").innerHTML = '<tr><td colspan="4" class="text-muted">Aún no tienes tarifas especiales para este médico. Busca un examen arriba para agregarle una.</td></tr>';
          return;
        }

        wrap.querySelector("#te-tbody").innerHTML = pool.map(function (e) {
          var especial = especiales[e.id];
          return "<tr>" +
            "<td>" + U.esc(e.nombre) + '<div class="text-muted" style="font-size:11px">CUPS ' + U.esc(e.cups || "—") + "</div></td>" +
            "<td>" + fmtMoneda(medico.valorTarifa) + "</td>" +
            '<td><input type="number" step="any" min="0" data-te-valor="' + e.id + '" placeholder="Sin especial" value="' + (especial ? especial.valorTarifa : "") + '"/></td>' +
            '<td><div class="flex gap-2">' +
            '<button type="button" class="btn btn-primary btn-sm" data-te-guardar="' + e.id + '">' + U.icon("check") + "</button>" +
            (especial ? '<button type="button" class="btn btn-ghost btn-sm" data-te-quitar="' + e.id + '">' + U.icon("trash") + "</button>" : "") +
            "</div></td>" +
            "</tr>";
        }).join("");

        wrap.querySelectorAll("[data-te-guardar]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            var examId = btn.dataset.teGuardar;
            var valor = parseFloat(wrap.querySelector('[data-te-valor="' + examId + '"]').value);
            if (!valor || valor <= 0) { U.toast("Escribe un valor mayor a cero.", "error"); return; }
            S.medicos.setTarifaExamen(tenantId, medico.id, examId, valor);
            U.toast("Tarifa especial guardada.", "success");
            renderTabla();
          });
        });
        wrap.querySelectorAll("[data-te-quitar]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            S.medicos.quitarTarifaExamen(tenantId, medico.id, btn.dataset.teQuitar);
            U.toast("Tarifa especial quitada.", "success");
            renderTabla();
          });
        });
      }

      wrap.querySelector("#te-search").addEventListener("input", function (e) { tarifasEspecialesSearchTerm = e.target.value; renderTabla(); });
      renderTabla();
      wrap.querySelectorAll("[data-modal-close]").forEach(function (b) { b.addEventListener("click", function () { U.closeModal(wrap); cargar(); }); });
    }

    cargar();
  };
})();
