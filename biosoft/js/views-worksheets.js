/* BIOsoft — Vista: Hojas de Trabajo Diarias (impresión y diligenciamiento en pantalla) */
(function () {
  "use strict";
  window.BIO_VIEWS = window.BIO_VIEWS || {};
  var U = BIO_UI, S = BIO_STORE, C = BIO_CATALOG;

  function kpi(value, label) {
    return '<div class="kpi"><div class="kpi-value">' + value + '</div><div class="kpi-label">' + label + '</div></div>';
  }

  window.BIO_VIEWS["hojas-trabajo"] = function (root) {
    var session = BIO_AUTH.getSession();
    var tenant = BIO_AUTH.currentTenant();
    var todasLasSecciones = C.seccionesEfectivas(tenant);
    var seccionesDisponibles = session.rol === "bacteriologo" && session.secciones.length ? todasLasSecciones.filter(function (s) { return session.secciones.indexOf(s.id) !== -1; }) : todasLasSecciones;
    var fecha = new Date().toISOString().slice(0, 10);
    var seccion = seccionesDisponibles[0] ? seccionesDisponibles[0].id : "hematologia";
    var modoPantalla = false;
    // "resumen": panorama de TODAS las secciones a la vez, con lo que hace
    // falta ingresar y lo que hace falta validar en cada una (caso real
    // pedido: "que diga todas las secciones... y se pueda ver de manera
    // clara qué hace falta incluir, qué hace falta validar"); "hoja": la
    // hoja de una sola sección de siempre, para imprimir o diligenciar en
    // pantalla; "imprimir-todas": la salida combinada de varias hojas
    // (una por sección pendiente), generada desde el botón del Resumen.
    var vista = "resumen";

    function itemsFor(fechaSel, seccionId) {
      var orders = BIO_AUTH.filtrarPorSedeActual(S.listOrders(session.tenantId));
      var out = [];
      orders.forEach(function (o) {
        if (o.fechaOrden.slice(0, 10) !== fechaSel) return;
        o.examenes.forEach(function (ex, idx) {
          // "remitido" (examen de referencia ya reportado por el laboratorio
          // de referencia — ver "Varios Laboratorios de Referencia") ya
          // está terminado localmente, igual que "validado": antes se
          // seguía mostrando como pendiente de trabajar en esta hoja.
          if (ex.seccion === seccionId && ex.estado !== "validado" && ex.estado !== "remitido") out.push({ order: o, ex: ex, idx: idx });
        });
      });
      return out;
    }

    // Para el Resumen de Todas las Secciones: cuántos exámenes de CADA
    // sección, en la fecha elegida, están sin ingresar ("pendiente"),
    // ingresados pero sin validar ("en_proceso"/"preliminar", según se
    // hayan guardado desde esta misma hoja en pantalla o desde Resultados)
    // y ya terminados ("validado"/"remitido") — lo que de verdad hace
    // falta hacer hoy, sección por sección, de un vistazo.
    function resumenPorSeccion(fechaSel) {
      var orders = BIO_AUTH.filtrarPorSedeActual(S.listOrders(session.tenantId));
      var map = {};
      seccionesDisponibles.forEach(function (s) { map[s.id] = { porIngresar: 0, porValidar: 0, terminados: 0, urgentes: 0 }; });
      orders.forEach(function (o) {
        if (o.fechaOrden.slice(0, 10) !== fechaSel) return;
        o.examenes.forEach(function (ex) {
          var m = map[ex.seccion];
          if (!m) return; // sección no visible para este usuario (bacteriólogo con secciones limitadas)
          if (ex.estado === "validado" || ex.estado === "remitido") { m.terminados++; return; }
          if (ex.estado === "pendiente") m.porIngresar++; else m.porValidar++;
          if (o.prioridad === "Urgente") m.urgentes++;
        });
      });
      return map;
    }

    function seccionesConPendientes(mapa) {
      return seccionesDisponibles.filter(function (s) { return mapa[s.id].porIngresar + mapa[s.id].porValidar > 0; });
    }

    function headerHtml(seccionId, fechaSel) {
      var seccionNombre = C.seccionNombre(seccionId, tenant);
      return '<div class="report-header"><div>' +
          '<div class="report-lab-name">' + U.esc(tenant.nombre) + '</div>' +
          '<div class="report-lab-meta">' + U.esc(C.documentoTributarioLabel(tenant.pais)) + " " + U.esc(tenant.nit) + " · " + U.esc(tenant.direccion) + "<br/>" + U.esc(tenant.telefonos) + " · " + U.esc(tenant.email) + "</div></div>" +
          (tenant.logoDataUrl ? '<img src="' + tenant.logoDataUrl + '"/>' : "") +
        "</div>" +
        "<h2 style='margin:14px 0 2px'>Hoja de Trabajo Diaria</h2>" +
        "<p class='text-muted' style='margin:0 0 16px'>Sección: <b>" + seccionNombre + "</b> · Fecha: <b>" + U.fmtFechaCorta(fechaSel + "T00:00:00") + "</b> · Generada por: " + U.esc(session.nombre) + "</p>";
    }

    // Hoja imprimible de UNA sección — la reutilizan tanto la "Hoja de una
    // Sección" (modo impresión) como "Imprimir Todas las Hojas Pendientes".
    function tablaSeccionHtml(seccionId, fechaSel) {
      var items = itemsFor(fechaSel, seccionId);
      var header = headerHtml(seccionId, fechaSel);
      if (!items.length) return header + '<p class="text-muted">No hay exámenes pendientes de esta sección para la fecha seleccionada.</p>';
      return header +
        '<div class="table-wrap"><table><thead><tr><th>N° Orden</th><th>Paciente</th><th>Edad/Sexo</th><th>Examen</th>' +
        '<th>Resultado(s)</th><th>Observaciones</th></tr></thead><tbody>' +
        items.map(function (it) {
          var pac = S.getPatient(it.order.patientId);
          var exCat = C.examenEfectivo(it.ex.examId, tenant);
          return "<tr><td>" + it.order.numeroOrden + (it.order.prioridad === "Urgente" ? ' <span class="badge badge-urgente">URG</span>' : "") + "</td><td>" + (pac ? U.esc(U.nombreCompleto(pac)) : "—") + "</td><td>" + (pac ? U.edadTexto(pac) + "/" + pac.sexo[0] : "") + "</td><td>" + U.esc(exCat.nombre) + '<div class="text-muted" style="font-size:11px">' + exCat.parametros.map(function (p) { return p.nombre; }).join(", ") + "</div></td>" +
            '<td style="min-width:160px;border-left:1px dashed #cbd5e1">&nbsp;</td><td style="min-width:140px">&nbsp;</td></tr>';
        }).join("") + "</tbody></table></div>" +
        '<p style="margin-top:26px" class="text-muted">Firma del Bacteriólogo(a) responsable: _______________________________</p>';
    }

    function tabsHtml() {
      return '<div class="tabs no-print" style="margin-bottom:16px">' +
        '<button type="button" class="' + (vista === "resumen" ? "active" : "") + '" data-vista="resumen">📊 Resumen de Todas las Secciones</button>' +
        '<button type="button" class="' + (vista === "hoja" ? "active" : "") + '" data-vista="hoja">📋 Hoja de una Sección</button>' +
        "</div>";
    }

    function wireTabs() {
      root.querySelectorAll("[data-vista]").forEach(function (b) { b.addEventListener("click", function () { vista = b.dataset.vista; build(); }); });
    }

    // ------------------------------------------------------------------
    // RESUMEN DE TODAS LAS SECCIONES — lo primero que ve quien entra:
    // qué tan al día está cada sección hoy, y un botón para imprimir de
    // una sola vez todas las hojas de las secciones con pendientes.
    // ------------------------------------------------------------------
    function buildResumen() {
      var mapa = resumenPorSeccion(fecha);
      var totalPorIngresar = 0, totalPorValidar = 0, totalUrgentes = 0;
      seccionesDisponibles.forEach(function (s) { totalPorIngresar += mapa[s.id].porIngresar; totalPorValidar += mapa[s.id].porValidar; totalUrgentes += mapa[s.id].urgentes; });
      var pendientesSecciones = seccionesConPendientes(mapa);

      root.innerHTML =
        '<div class="card no-print"><div class="card-header"><h3 class="card-title">Hojas de Trabajo</h3></div>' +
        tabsHtml() +
        '<div class="form-grid" style="max-width:260px"><div class="field"><label>Fecha</label><input type="date" id="hw-fecha-resumen" value="' + fecha + '"/></div></div>' +
        "</div>" +
        '<div class="kpi-grid no-print" style="margin-top:14px">' +
          kpi(totalPorIngresar, "Exámenes por Ingresar") +
          kpi(totalPorValidar, "Exámenes por Validar") +
          kpi(totalUrgentes, "Urgentes Pendientes") +
          kpi(pendientesSecciones.length, "Secciones con Pendientes") +
        "</div>" +
        '<div class="card no-print" style="margin-top:14px">' +
          '<div class="card-header"><h3 class="card-title">Panorama por Sección — ' + U.fmtFechaCorta(fecha + "T00:00:00") + '</h3>' +
          '<button type="button" class="btn btn-primary" id="hw-imprimir-todas" ' + (pendientesSecciones.length ? "" : "disabled") + '>' + U.icon("printer") + ' Imprimir Todas las Hojas Pendientes</button>' +
          "</div>" +
          '<div class="table-wrap"><table><thead><tr><th>Sección</th><th>Por Ingresar</th><th>Por Validar</th><th>Terminados</th><th>Acciones</th></tr></thead><tbody>' +
          seccionesDisponibles.map(function (s) {
            var m = mapa[s.id];
            var total = m.porIngresar + m.porValidar + m.terminados;
            var alDia = total > 0 && m.porIngresar + m.porValidar === 0;
            return "<tr><td>" + U.esc(s.nombre) + (m.urgentes ? ' <span class="badge badge-urgente">' + m.urgentes + ' urg.</span>' : "") + "</td>" +
              "<td>" + (m.porIngresar ? '<span class="badge badge-pendiente">' + m.porIngresar + '</span>' : '<span class="text-muted">0</span>') + "</td>" +
              "<td>" + (m.porValidar ? '<span class="badge badge-preliminar">' + m.porValidar + '</span>' : '<span class="text-muted">0</span>') + "</td>" +
              "<td>" + (m.terminados ? '<span class="badge badge-validado">' + m.terminados + '</span>' : '<span class="text-muted">0</span>') + "</td>" +
              "<td>" + (total === 0 ? '<span class="text-muted">Sin exámenes hoy</span>' : alDia ? '<span class="text-muted">✅ Al día</span>' : '<button type="button" class="btn btn-outline btn-sm" data-ver-seccion="' + s.id + '">Ver / Generar Hoja</button>') + "</td></tr>";
          }).join("") + "</tbody></table></div>" +
          (pendientesSecciones.length ? "" : '<p class="text-muted" style="margin:10px 0 0">🎉 No hay exámenes pendientes de ingresar ni de validar en ninguna sección para esta fecha.</p>') +
        "</div>";

      wireTabs();
      document.getElementById("hw-fecha-resumen").addEventListener("change", function (e) { fecha = e.target.value; build(); });
      root.querySelectorAll("[data-ver-seccion]").forEach(function (b) { b.addEventListener("click", function () { seccion = b.dataset.verSeccion; vista = "hoja"; build(); }); });
      var btnTodas = document.getElementById("hw-imprimir-todas");
      if (btnTodas) btnTodas.addEventListener("click", function () {
        if (!pendientesSecciones.length) return;
        vista = "imprimir-todas";
        build();
      });
    }

    // ------------------------------------------------------------------
    // IMPRIMIR TODAS LAS HOJAS PENDIENTES — una hoja por sección (con su
    // propio membrete/encabezado), cada una en su propia página impresa.
    // ------------------------------------------------------------------
    function buildImprimirTodas() {
      var mapa = resumenPorSeccion(fecha);
      var pendientesSecciones = seccionesConPendientes(mapa);
      if (!pendientesSecciones.length) { vista = "resumen"; build(); return; }

      root.innerHTML =
        '<div class="card no-print"><div class="card-header"><h3 class="card-title">' + pendientesSecciones.length + ' hoja(s) de trabajo — ' + U.fmtFechaCorta(fecha + "T00:00:00") + '</h3></div>' +
        '<div class="flex gap-2"><button type="button" class="btn btn-ghost" id="hw-volver">← Volver al Resumen</button><button type="button" class="btn btn-primary" id="hw-print-todas">' + U.icon("printer") + ' Imprimir</button></div></div>' +
        pendientesSecciones.map(function (s) { return '<div class="card print-sheet hw-pagina-seccion" style="margin-top:16px">' + tablaSeccionHtml(s.id, fecha) + "</div>"; }).join("");

      document.getElementById("hw-volver").addEventListener("click", function () { vista = "resumen"; build(); });
      document.getElementById("hw-print-todas").addEventListener("click", function () { window.print(); });
    }

    // ------------------------------------------------------------------
    // HOJA DE UNA SECCIÓN — la de siempre: imprimir en papel o
    // diligenciar en pantalla, una sección y una fecha a la vez.
    // ------------------------------------------------------------------
    function buildHoja() {
      var items = itemsFor(fecha, seccion);
      root.innerHTML =
        '<div class="card no-print"><div class="card-header"><h3 class="card-title">Hojas de Trabajo</h3></div>' +
        tabsHtml() +
        '<div class="form-grid">' +
          '<div class="field"><label>Fecha</label><input type="date" id="hw-fecha" value="' + fecha + '"/></div>' +
          '<div class="field"><label>Sección del Laboratorio</label><select id="hw-seccion">' + seccionesDisponibles.map(function (s) { return '<option value="' + s.id + '" ' + (s.id === seccion ? "selected" : "") + ">" + s.nombre + "</option>"; }).join("") + "</select></div>" +
          '<div class="field"><label>Modo</label><div class="checkbox-row" style="margin-top:9px"><input type="checkbox" id="hw-modo" ' + (modoPantalla ? "checked" : "") + '/><label style="margin:0" for="hw-modo">Diligenciar en pantalla (en vez de imprimir en papel)</label></div></div>' +
        "</div>" +
        '<div class="flex gap-2"><button class="btn btn-outline" id="hw-print">' + U.icon("printer") + ' Imprimir Hoja</button></div></div>' +
        '<div class="card print-sheet" id="hw-sheet" style="margin-top:16px"></div>';

      var sheet = document.getElementById("hw-sheet");
      if (!items.length) {
        sheet.innerHTML = headerHtml(seccion, fecha) + '<p class="text-muted">No hay exámenes pendientes de esta sección para la fecha seleccionada.</p>';
      } else if (!modoPantalla) {
        sheet.innerHTML = tablaSeccionHtml(seccion, fecha);
      } else {
        sheet.innerHTML = headerHtml(seccion, fecha) + '<div id="hw-cards"></div>' +
          '<div class="flex justify-between no-print" style="margin-top:14px"><div></div><button class="btn btn-primary" id="hw-guardar">' + U.icon("check") + " Guardar todo como borrador</button></div>";
        var host = sheet.querySelector("#hw-cards");
        items.forEach(function (it) {
          var pac = S.getPatient(it.order.patientId);
          var exCat = C.examenEfectivo(it.ex.examId, tenant);
          var valuesMap = {};
          it.ex.valores.forEach(function (v) { valuesMap[v.codigo] = v.valor; });
          var div = document.createElement("div");
          div.style.borderTop = "1px solid var(--border)";
          div.style.padding = "12px 0";
          div.innerHTML = "<b>" + it.order.numeroOrden + " — " + (pac ? U.esc(U.nombreCompleto(pac)) : "") + "</b> · " + U.esc(exCat.nombre) +
            '<div class="form-grid" style="margin-top:8px">' +
            exCat.parametros.map(function (p) {
              var val = valuesMap[p.codigo] || "";
              var inputHtml = p.tipo === "cualitativo"
                ? '<select data-hwparam="' + it.order.id + "|" + it.idx + "|" + p.codigo + '"><option value="">—</option>' + p.opciones.map(function (o) { return '<option ' + (o === val ? "selected" : "") + ">" + o + "</option>"; }).join("") + "</select>"
                : '<input data-hwparam="' + it.order.id + "|" + it.idx + "|" + p.codigo + '" value="' + U.esc(val) + '"/>';
              return '<div class="field"><label>' + p.nombre + " (" + (p.unidad || "-") + ")</label>" + inputHtml + "</div>";
            }).join("") + "</div>";
          host.appendChild(div);
        });
      }

      wireTabs();
      document.getElementById("hw-fecha").addEventListener("change", function (e) { fecha = e.target.value; build(); });
      document.getElementById("hw-seccion").addEventListener("change", function (e) { seccion = e.target.value; build(); });
      document.getElementById("hw-modo").addEventListener("change", function (e) { modoPantalla = e.target.checked; build(); });
      document.getElementById("hw-print").addEventListener("click", function () { window.print(); });
      var btnGuardar = document.getElementById("hw-guardar");
      if (btnGuardar) btnGuardar.addEventListener("click", function () {
        var count = 0;
        document.querySelectorAll("[data-hwparam]").forEach(function (el) {
          var parts = el.dataset.hwparam.split("|");
          var order = S.getOrder(parts[0]);
          var ex = order.examenes[parseInt(parts[1], 10)];
          if (!el.value) return;
          var v = ex.valores.filter(function (x) { return x.codigo === parts[2]; })[0];
          if (v) v.valor = el.value; else ex.valores.push({ codigo: parts[2], valor: el.value });
          if (ex.estado === "pendiente") ex.estado = "en_proceso";
          ex.ingresadoPor = session.username; ex.fechaIngreso = S.nowISO();
          S.recalcEstadoGeneral(order); S.saveOrder(order);
          count++;
        });
        S.addAudit(session.tenantId, session.nombre, session.rol, "BULK_SAVE_WORKSHEET", "hoja_trabajo", seccion, "Guardó " + count + " valor(es) desde la hoja de trabajo en pantalla de la sección " + C.seccionNombre(seccion, tenant) + ".");
        U.toast("Se guardaron los valores diligenciados como borrador.", "success");
        build();
      });
    }

    function build() {
      if (vista === "imprimir-todas") { buildImprimirTodas(); return; }
      if (vista === "hoja") { buildHoja(); return; }
      buildResumen();
    }
    build();
  };
})();
