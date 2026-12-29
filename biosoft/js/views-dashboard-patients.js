/* BIOsoft — Vistas: Dashboard y Pacientes */
(function () {
  "use strict";
  window.BIO_VIEWS = window.BIO_VIEWS || {};
  var U = BIO_UI, S = BIO_STORE, C = BIO_CATALOG;

  // ------------------------------------------------------------------
  // DASHBOARD
  // ------------------------------------------------------------------
  window.BIO_VIEWS.dashboard = function (root) {
    var session = BIO_AUTH.getSession();

    if (session.rol === "superadmin") {
      buildSuperadminDashboard(root);
      return;
    }

    var tenantId = session.tenantId;
    var tenant = S.getTenant(tenantId);
    var orders = BIO_AUTH.filtrarPorSedeActual(S.listOrders(tenantId));
    // El paciente es único por laboratorio (nunca se duplica por sede, ver
    // catalog.js), así que para un usuario con sede asignada "Pacientes
    // Registrados" cuenta los pacientes que SÍ tienen al menos una orden
    // en su sede — no el total del laboratorio completo, que incluiría
    // pacientes atendidos solo en otras sedes.
    var patients = BIO_AUTH.sedeEnUso()
      ? (function () {
          var idsConOrdenEnSede = {};
          orders.forEach(function (o) { idsConOrdenEnSede[o.patientId] = true; });
          return S.listPatients(tenantId).filter(function (p) { return idsConOrdenEnSede[p.id]; });
        })()
      : S.listPatients(tenantId);
    var todayStr = new Date().toISOString().slice(0, 10);
    var ordersToday = orders.filter(function (o) { return o.fechaOrden.slice(0, 10) === todayStr; });

    var pendItems = [];
    orders.forEach(function (o) {
      o.examenes.forEach(function (ex) {
        if (ex.estado === "pendiente" || ex.estado === "en_proceso") {
          if (session.rol !== "bacteriologo" || session.secciones.indexOf(ex.seccion) !== -1) {
            pendItems.push({ order: o, ex: ex });
          }
        }
      });
    });
    var validadosHoy = 0;
    orders.forEach(function (o) { o.examenes.forEach(function (ex) { if (ex.estado === "validado" && ex.fechaValidacion && ex.fechaValidacion.slice(0, 10) === todayStr) validadosHoy++; }); });

    var html = (tenant && tenant.multisede && BIO_AUTH.puedeElegirVistaSede(session) ? selectorSedeHtml(tenant) : "") + '<div class="kpi-grid">';
    if (session.rol !== "bacteriologo") {
      html += kpi(patients.length, "Pacientes Registrados") + kpi(ordersToday.length, "Órdenes de Hoy");
    }
    html += kpi(pendItems.length, session.rol === "bacteriologo" ? "Pendientes en Mis Secciones" : "Exámenes Pendientes por Validar") + kpi(validadosHoy, "Validados Hoy");
    html += "</div>";

    // Herramientas de banco de trabajo — no guardan nada en ninguna orden,
    // son apoyo mientras se trabaja en el microscopio o se cronometra un
    // reactivo, así que se ofrecen a cualquier rol (no solo bacteriólogo),
    // igual que tener un contador y un cronómetro físicos sobre el mesón.
    html += '<div class="lab-tools-row">' +
      '<button type="button" class="lab-tool-card lab-tool-cellcounter" id="lab-tool-cellcounter">' +
      '<span class="lab-tool-icon">🔬</span>' +
      '<span><span class="lab-tool-title" style="display:block">Contador de Células</span>' +
      '<span class="lab-tool-sub">Conteo diferencial con teclado y sonido — muy pro</span></span>' +
      "</button>" +
      '<button type="button" class="lab-tool-card lab-tool-timer" id="lab-tool-timer">' +
      '<span class="lab-tool-icon">⏱️</span>' +
      '<span><span class="lab-tool-title" style="display:block">Cronómetro de Laboratorio</span>' +
      '<span class="lab-tool-sub">Prográmalo y sigue trabajando mientras suena</span></span>' +
      "</button>" +
      "</div>";

    html += '<div class="card">' +
      '<div class="card-header"><h3 class="card-title">' + (session.rol === "bacteriologo" ? "Mi bandeja de trabajo" : "Órdenes recientes") + '</h3>' +
      '<a class="btn btn-outline btn-sm" data-route="resultados">Ir a Resultados</a></div>' +
      '<div class="table-wrap"><table><thead><tr><th>N° Orden</th><th>Paciente</th><th>Examen</th><th>Sección</th><th>Estado</th><th>Fecha</th></tr></thead><tbody>';

    var rows = session.rol === "bacteriologo" ? pendItems.slice(0, 8) : orders.slice(0, 8).map(function (o) { return { order: o, ex: o.examenes[0] }; });
    if (!rows.length) html += '<tr><td colspan="6" class="text-muted">Sin registros por ahora.</td></tr>';
    rows.forEach(function (r) {
      var pac = S.getPatient(r.order.patientId);
      html += "<tr><td>" + r.order.numeroOrden + "</td><td>" + (pac ? U.esc(U.nombreCompleto(pac)) : "—") + "</td><td>" + (r.ex ? U.esc(C.examenEfectivo(r.ex.examId, tenant).nombre) : "Varios") + "</td><td>" + (r.ex ? C.seccionNombre(r.ex.seccion, tenant) : "") + "</td><td>" + badgeEstado(r.order.estadoGeneral) + "</td><td>" + U.fmtFechaCorta(r.order.fechaOrden) + "</td></tr>";
    });
    html += "</tbody></table></div></div>";

    root.innerHTML = html;
    root.querySelectorAll("[data-route]").forEach(function (a) { a.addEventListener("click", function () { location.hash = "#/" + a.dataset.route; }); });
    root.querySelector("#lab-tool-cellcounter").addEventListener("click", function () { window.BIO_TOOLS.abrirContadorCelulas(); });
    root.querySelector("#lab-tool-timer").addEventListener("click", function () { window.BIO_TOOLS.abrirCronometro(); });
    var selSedeVista = root.querySelector("#selector-sede-vista");
    if (selSedeVista) selSedeVista.addEventListener("change", function () {
      BIO_AUTH.setSedeVistaAdmin(selSedeVista.value);
      U.toast(selSedeVista.value ? "Ahora viendo solo: " + (C.sedeNombre(tenant, selSedeVista.value) || "esa sede") + "." : "Ahora viendo todas las sedes juntas.", "success");
      // Si la sede tiene su propio diseño, el menú/colores de toda la app
      // deben reflejarlo de inmediato al cambiar aquí, sin esperar a salir
      // y volver a entrar a otra pantalla (ver renderShell en router.js).
      if (window.BIO_ROUTER) window.BIO_ROUTER.renderShell();
      window.BIO_VIEWS.dashboard(root);
    });
  };

  // Botón llamativo (para el Administrador, y para cualquier usuario al que
  // se le haya marcado "Permitir que vea todas las sedes" al editarlo — ver
  // BIO_AUTH.puedeElegirVistaSede —, y solo si el laboratorio tiene
  // Multisede activado) para "pararse" en una sede en particular: todas las
  // pantallas que ya filtran por BIO_AUTH.filtrarPorSedeActual() (Órdenes,
  // Resultados, Reportes, Hojas de Trabajo, este mismo Panel) quedan
  // mostrando solo esa sede hasta que se vuelva a elegir "Todas las sedes"
  // — una preferencia de este navegador/aparato (ver BIO_AUTH.sedeVistaAdmin),
  // nunca una restricción permanente como la de un usuario con sede
  // asignada sin este permiso.
  function selectorSedeHtml(tenant) {
    var sedes = C.sedesEfectivas(tenant).filter(function (s) { return s.activa !== false; });
    if (!sedes.length) return "";
    var vista = BIO_AUTH.sedeVistaAdmin();
    var nombreVista = vista ? (C.sedeNombre(tenant, vista) || "Sede desconocida") : "Todas las sedes";
    return '<div class="selector-sede-banner">' +
      '<div class="selector-sede-info"><span class="selector-sede-icono">🏢</span>' +
      '<div><div class="selector-sede-label">Viendo ahora</div>' +
      '<div class="selector-sede-actual">' + U.esc(nombreVista) + "</div></div></div>" +
      '<select id="selector-sede-vista" class="selector-sede-select" title="Elegir qué sede ver en todo BIOsoft">' +
      '<option value="">🔗 Todas las sedes (consolidado)</option>' +
      sedes.map(function (s) { return '<option value="' + s.id + '" ' + (s.id === vista ? "selected" : "") + ">" + U.esc(s.nombre) + "</option>"; }).join("") +
      "</select></div>";
  }

  function hoyISO() { return new Date().toISOString().slice(0, 10); }
  function haceDiasISO(dias) { var d = new Date(); d.setDate(d.getDate() - dias); return d.toISOString().slice(0, 10); }
  function textoSegundos(seg) {
    if (seg < 60) return seg + " seg";
    var min = Math.round(seg / 60);
    return min + " min";
  }

  function buildSuperadminDashboard(root) {
    var tenants = [];
    var cargando = true;
    var ultimaActualizacion = null;
    // Últimos 30 días (incluye hoy) por defecto — el laboratorio y el
    // superadmin pueden cambiarlo a cualquier rango.
    var rangoDesde = haceDiasISO(29);
    var rangoHasta = hoyISO();
    // "" = gráficas combinadas de todos los laboratorios (comportamiento de
    // siempre); un id puntual muestra la tendencia diaria de ESE
    // laboratorio solo — así el superadmin puede ver tanto el pulso general
    // de BIOsoft como, cuando lo necesite, el de un cliente específico.
    var labSeleccionado = "";
    root.innerHTML = '<div class="card"><p class="text-muted">Cargando resumen…</p></div>';

    function cargar(silencioso) {
      return S.tenantsGlobal.list().then(function (list) {
        tenants = list;
        cargando = false;
        ultimaActualizacion = new Date();
        render();
      }).catch(function (err) {
        cargando = false;
        console.error("BIOsoft: no se pudo cargar el resumen global ->", err.code, err.message);
        if (!silencioso) root.innerHTML = '<div class="card"><p class="text-muted">No se pudo cargar el resumen: ' + U.esc(err.message || String(err)) + '</p></div>';
      });
    }

    // Refresca solo (sin tapar la pantalla con "Cargando…") cada 60
    // segundos mientras este panel siga abierto, para que las cifras se
    // vean actualizadas sin que el superadmin tenga que recargar la
    // página a mano. Este router no tiene un gancho de "salir de la
    // vista", así que el propio temporizador se autocancela apenas "root"
    // ya no está conectado al documento (el siguiente cambio de pantalla
    // lo desconecta al reemplazar #content) — evita dejar temporizadores
    // corriendo de fondo, leyendo Firestore, en pantallas que ya no se ven.
    var pollTimer = setInterval(function () {
      if (!document.body.contains(root)) { clearInterval(pollTimer); return; }
      cargar(true);
    }, 60000);

    function enRango(fechaISO) {
      var f = (fechaISO || "").slice(0, 10);
      return !!f && f >= rangoDesde && f <= rangoHasta;
    }

    function diasDelRango() {
      var dias = [];
      var d = new Date(rangoDesde + "T00:00:00");
      var fin = new Date(rangoHasta + "T00:00:00");
      // Un rango invertido o absurdamente largo (varios años, por un typo
      // en la fecha) no debe intentar dibujar miles de barras — se limita
      // a 366 días y, si el rango no tiene sentido, se muestra vacío en
      // vez de trabar el navegador.
      var limite = 366;
      while (d <= fin && dias.length < limite) { dias.push(d.toISOString().slice(0, 10)); d.setDate(d.getDate() + 1); }
      return dias;
    }

    function chartHtml(fechas, etiquetaUnidad, degradado) {
      etiquetaUnidad = etiquetaUnidad || "paciente(s)";
      degradado = degradado || "linear-gradient(180deg,var(--brand-primary),var(--brand-secondary))";
      var dias = diasDelRango();
      if (!dias.length) return '<p class="text-muted" style="margin:0">Elige un rango de fechas válido.</p>';
      var porDia = {};
      fechas.forEach(function (f) { if (enRango(f)) { var d = f.slice(0, 10); porDia[d] = (porDia[d] || 0) + 1; } });
      var max = Math.max.apply(null, dias.map(function (d) { return porDia[d] || 0; }).concat([1]));
      // Con muchos días mostrar la fecha bajo CADA barra se ve saturado —
      // se reparten como mucho ~9 etiquetas a lo largo del rango.
      var paso = Math.max(1, Math.ceil(dias.length / 9));
      var barras = dias.map(function (d, i) {
        var val = porDia[d] || 0;
        var alturaPct = Math.max(3, Math.round((val / max) * 100));
        var mostrarEtiqueta = i % paso === 0 || i === dias.length - 1;
        return '<div style="flex:1 0 auto;min-width:5px;max-width:26px;display:flex;flex-direction:column;align-items:center;gap:4px">' +
          '<div style="width:100%;height:96px;display:flex;align-items:flex-end">' +
          '<div style="width:100%;height:' + alturaPct + '%;background:' + degradado + ';border-radius:3px 3px 0 0" title="' + U.fmtFechaCorta(d) + ': ' + val + ' ' + etiquetaUnidad + '"></div>' +
          "</div>" +
          '<div style="font-size:9px;color:var(--text-muted);white-space:nowrap">' + (mostrarEtiqueta ? U.fmtFechaCorta(d).slice(0, 5) : "") + "</div>" +
          "</div>";
      }).join("");
      return '<div style="display:flex;align-items:flex-end;gap:3px;overflow-x:auto;padding-bottom:2px">' + barras + "</div>";
    }

    function render() {
      if (cargando) return;
      var porEstado = { activo: [], por_vencer: [], vencido: [], suspendido: [], sin_fecha: [] };
      tenants.forEach(function (t) {
        var e = BIO_PLANES.estadoCuenta(t);
        (porEstado[e] || porEstado.sin_fecha).push(t);
      });
      var totalPacientes = tenants.reduce(function (a, t) { return a + (t._pacientes || 0); }, 0);
      var totalOrdenes = tenants.reduce(function (a, t) { return a + (t._ordenes || 0); }, 0);
      var totalUsuarios = tenants.reduce(function (a, t) { return a + (t._usuarios || 0); }, 0);
      var urgentes = porEstado.vencido.concat(porEstado.por_vencer);

      var todasFechasPacientes = [];
      var todasFechasOrdenes = [];
      tenants.forEach(function (t) {
        (t._pacientesFechas || []).forEach(function (f) { todasFechasPacientes.push(f); });
        (t._ordenesFechas || []).forEach(function (f) { todasFechasOrdenes.push(f); });
      });
      var laboratoriosNuevosEnRango = tenants.filter(function (t) { return enRango(t.creadoEn); }).length;

      // Las gráficas y los KPIs del periodo son del conjunto de TODOS los
      // laboratorios por defecto, pero el superadmin puede elegir uno
      // puntual (select más abajo) para ver SU tendencia diaria exacta —
      // mismo chartHtml, distinta fuente de fechas, y los KPIs de arriba
      // cambian con él para no mostrar un número combinado junto a una
      // gráfica de un solo laboratorio.
      var labElegido = labSeleccionado ? tenants.filter(function (t) { return t.id === labSeleccionado; })[0] : null;
      var fechasPacientesGrafica = labElegido ? (labElegido._pacientesFechas || []) : todasFechasPacientes;
      var fechasOrdenesGrafica = labElegido ? (labElegido._ordenesFechas || []) : todasFechasOrdenes;
      var pacientesEnRango = fechasPacientesGrafica.filter(enRango).length;
      var ordenesEnRango = fechasOrdenesGrafica.filter(enRango).length;
      var tenantsOrdenados = tenants.slice().sort(function (a, b) { return (a.nombre || "").localeCompare(b.nombre || ""); });

      // Ranking de laboratorios por actividad EN EL PERIODO elegido — el
      // dato que realmente le interesa a BIOsoft para saber quién está
      // usando de verdad el sistema (no solo quién tiene más pacientes
      // acumulados históricamente).
      var ranking = tenants.map(function (t) {
        return {
          t: t,
          pacientesRango: (t._pacientesFechas || []).filter(enRango).length,
          ordenesRango: (t._ordenesFechas || []).filter(enRango).length
        };
      }).sort(function (a, b) { return b.pacientesRango - a.pacientesRango || b.ordenesRango - a.ordenesRango; });

      var segsDesdeUltima = ultimaActualizacion ? Math.round((Date.now() - ultimaActualizacion.getTime()) / 1000) : null;

      root.innerHTML =
        '<div class="flex gap-2" style="align-items:center;justify-content:flex-end;flex-wrap:wrap;margin-bottom:14px">' +
        '<span class="text-muted" style="font-size:11.5px">' + (segsDesdeUltima != null ? "🟢 Actualizado hace " + textoSegundos(segsDesdeUltima) + " · se refresca solo" : "") + "</span>" +
        '<button type="button" class="btn btn-outline btn-sm" id="btn-resumen-refrescar">🔄 Actualizar ahora</button>' +
        "</div>" +
        '<div class="kpi-grid">' +
        kpi(tenants.length, "Laboratorios Cliente") +
        kpi(totalPacientes, "Pacientes (todos los clientes)") +
        kpi(totalOrdenes, "Órdenes Totales") +
        kpi(totalUsuarios, "Usuarios del Sistema") +
        "</div>" +
        '<div class="kpi-grid">' +
        kpi(porEstado.activo.length, "Al Día") +
        kpi(porEstado.por_vencer.length, "Por Vencer (≤" + BIO_PLANES.DIAS_AVISO_VENCIMIENTO + " días)") +
        kpi(porEstado.vencido.length, "Vencidos") +
        kpi(porEstado.suspendido.length, "Suspendidos") +
        "</div>" +
        '<div class="card">' +
        '<div class="card-header"><h3 class="card-title">📈 Actividad por Periodo</h3></div>' +
        '<div class="form-grid" style="max-width:640px;margin-bottom:14px">' +
        '<div class="field"><label>Desde</label><input type="date" id="resumen-desde" value="' + rangoDesde + '"/></div>' +
        '<div class="field"><label>Hasta</label><input type="date" id="resumen-hasta" value="' + rangoHasta + '"/></div>' +
        '<div class="field"><label>Laboratorio</label><select id="resumen-lab"><option value="">Todos los laboratorios (combinado)</option>' +
        tenantsOrdenados.map(function (t) { return '<option value="' + t.id + '" ' + (t.id === labSeleccionado ? "selected" : "") + ">" + U.esc(t.nombre) + "</option>"; }).join("") +
        "</select></div>" +
        "</div>" +
        '<div class="kpi-grid" style="margin-bottom:18px">' +
        kpi(pacientesEnRango, "Pacientes Registrados en el Periodo") +
        kpi(ordenesEnRango, "Órdenes Creadas en el Periodo") +
        kpi(laboratoriosNuevosEnRango, "Laboratorios Nuevos en el Periodo") +
        "</div>" +
        '<div class="form-grid" style="align-items:start">' +
        '<div><h4 style="margin:0 0 8px;font-size:13px;color:var(--text-muted)">👥 Pacientes registrados por día' + (labElegido ? " — " + U.esc(labElegido.nombre) : " (todos los laboratorios)") + '</h4>' +
        chartHtml(fechasPacientesGrafica, "paciente(s)", "linear-gradient(180deg,var(--brand-primary),var(--brand-secondary))") +
        "</div>" +
        '<div><h4 style="margin:0 0 8px;font-size:13px;color:var(--text-muted)">🧪 Órdenes registradas por día' + (labElegido ? " — " + U.esc(labElegido.nombre) : " (todos los laboratorios)") + '</h4>' +
        chartHtml(fechasOrdenesGrafica, "orden(es)", "linear-gradient(180deg,#f97316,#c2410c)") +
        "</div>" +
        "</div>" +
        "</div>" +
        '<div class="card"><div class="card-header"><h3 class="card-title">🏆 Laboratorios Más Activos en el Periodo</h3></div>' +
        '<div class="table-wrap"><table><thead><tr><th>Laboratorio</th><th>Plan</th><th>Estado</th><th>Pacientes (periodo)</th><th>Órdenes (periodo)</th><th>Usuarios</th><th>Total histórico</th><th>Cliente desde</th></tr></thead><tbody>' +
        (ranking.length ? ranking.map(function (r) {
          var t = r.t;
          var plan = BIO_PLANES.porId(t.planId);
          var info = BIO_PLANES.ESTADOS_CUENTA[BIO_PLANES.estadoCuenta(t)];
          return "<tr><td><b>" + U.esc(t.nombre) + "</b></td><td>" + (plan ? U.esc(plan.nombre) : "—") + "</td>" +
            "<td><span class='badge " + info.badge + "'>" + info.label + "</span></td>" +
            "<td style='text-align:center;font-weight:700;color:var(--brand-secondary)'>" + r.pacientesRango + "</td>" +
            "<td style='text-align:center'>" + r.ordenesRango + "</td>" +
            "<td style='text-align:center'>" + (t._usuarios || 0) + "</td>" +
            "<td style='text-align:center' class='text-muted'>" + (t._pacientes || 0) + " pac. · " + (t._ordenes || 0) + " ord.</td>" +
            "<td class='text-muted'>" + (t.creadoEn ? U.fmtFechaCorta(t.creadoEn) : "—") + "</td></tr>";
        }).join("") : '<tr><td colspan="8" class="text-muted">Sin laboratorios registrados.</td></tr>') +
        "</tbody></table></div></div>" +
        (urgentes.length ?
          '<div class="card"><div class="card-header"><h3 class="card-title">⚠️ Requieren seguimiento de pago (' + urgentes.length + ')</h3>' +
          '<a class="btn btn-outline btn-sm" data-route="tenants">Ir a Laboratorios Cliente</a></div>' +
          '<div class="table-wrap"><table><thead><tr><th>Laboratorio</th><th>Plan</th><th>Estado</th><th>Próximo pago</th><th></th></tr></thead><tbody>' +
          urgentes.map(function (t) {
            var plan = BIO_PLANES.porId(t.planId);
            var info = BIO_PLANES.ESTADOS_CUENTA[BIO_PLANES.estadoCuenta(t)];
            return "<tr><td><b>" + U.esc(t.nombre) + "</b></td><td>" + (plan ? U.esc(plan.nombre) : "—") + "</td>" +
              "<td><span class='badge " + info.badge + "'>" + info.label + "</span></td>" +
              "<td>" + (t.fechaProximoPago ? U.fmtFechaCorta(t.fechaProximoPago) : "—") + "</td>" +
              "<td><button class='btn btn-whatsapp btn-sm' data-recordar='" + t.id + "'>" + U.icon("send") + " Recordar</button></td></tr>";
          }).join("") + "</tbody></table></div></div>"
          : '<div class="card"><h3 class="card-title">✅ Todos tus laboratorios cliente están al día con el pago</h3></div>');

      root.querySelectorAll("[data-route]").forEach(function (a) { a.addEventListener("click", function () { location.hash = "#/" + a.dataset.route; }); });
      root.querySelectorAll("[data-recordar]").forEach(function (b) {
        b.addEventListener("click", function () {
          var t = tenants.filter(function (x) { return x.id === b.dataset.recordar; })[0];
          var plan = BIO_PLANES.porId(t.planId);
          var numero = (t.telefonos || "").replace(/\D/g, "");
          if (!numero) { U.toast("Este laboratorio no tiene un número de WhatsApp registrado.", "error"); return; }
          var msg = "Hola 👋 Te escribimos de BIOsoft: la mensualidad de " + (plan ? "tu Plan " + plan.nombre : "tu plan") + " en " + t.nombre +
            (t.fechaProximoPago ? " vence el " + U.fmtFechaCorta(t.fechaProximoPago) : " está próxima a vencer") + ". ¿Te ayudamos a coordinar el pago?";
          window.open("https://wa.me/" + numero + "?text=" + encodeURIComponent(msg), "_blank");
        });
      });
      var btnRefrescar = document.getElementById("btn-resumen-refrescar");
      if (btnRefrescar) btnRefrescar.addEventListener("click", function () { root.innerHTML = '<div class="card"><p class="text-muted">Actualizando…</p></div>'; cargando = true; cargar(false); });
      var inpDesde = document.getElementById("resumen-desde");
      var inpHasta = document.getElementById("resumen-hasta");
      var selLab = document.getElementById("resumen-lab");
      if (inpDesde) inpDesde.addEventListener("change", function () { rangoDesde = inpDesde.value; render(); });
      if (inpHasta) inpHasta.addEventListener("change", function () { rangoHasta = inpHasta.value; render(); });
      if (selLab) selLab.addEventListener("change", function () { labSeleccionado = selLab.value; render(); });
    }

    cargar(false);
  }

  function kpi(value, label) {
    return '<div class="kpi"><div class="kpi-value">' + value + '</div><div class="kpi-label">' + label + '</div></div>';
  }

  function badgeEstado(estado) {
    var labels = { pendiente: "Pendiente", parcial: "Parcial", preliminar: "Preliminar", validado: "Validado", remitido: "Remitido" };
    var clases = { remitido: "enviado" };
    return '<span class="badge badge-' + (clases[estado] || estado) + '">' + (labels[estado] || estado) + "</span>";
  }
  window.BIO_badgeEstado = badgeEstado;

  // ------------------------------------------------------------------
  // PACIENTES
  // ------------------------------------------------------------------
  window.BIO_VIEWS.pacientes = function (root) {
    var session = BIO_AUTH.getSession();
    var tenant = BIO_AUTH.currentTenant();
    renderList("");

    function renderList(filter) {
      // Mismo criterio que el KPI "Pacientes Registrados" del dashboard: un
      // usuario con sede asignada solo ve en esta lista a los pacientes que
      // tienen al menos una orden en SU sede (el paciente en sí es único
      // por laboratorio, nunca se duplica por sede — ver catalog.js).
      var idsConOrdenEnSede = null;
      if (BIO_AUTH.sedeEnUso()) {
        idsConOrdenEnSede = {};
        BIO_AUTH.filtrarPorSedeActual(S.listOrders(session.tenantId)).forEach(function (o) { idsConOrdenEnSede[o.patientId] = true; });
      }
      var patients = S.listPatients(session.tenantId).filter(function (p) {
        if (idsConOrdenEnSede && !idsConOrdenEnSede[p.id]) return false;
        if (!filter) return true;
        var f = filter.toLowerCase();
        return U.nombreCompleto(p).toLowerCase().indexOf(f) !== -1 || p.numeroDocumento.indexOf(f) !== -1;
      });
      root.innerHTML =
        '<div class="card">' +
          '<div class="card-header"><h3 class="card-title">Pacientes (' + patients.length + ')</h3>' +
          '<div class="flex gap-2"><input id="pac-search" placeholder="Buscar por nombre o documento…" style="width:260px" value="' + U.esc(filter) + '"/>' +
          '<button class="btn btn-primary" id="btn-new-pac">' + U.icon("plus") + ' Nuevo Paciente</button></div></div>' +
          '<div class="table-wrap"><table><thead><tr><th>Documento</th><th>Nombre</th><th>Edad</th><th>Sexo</th>' + (tenant.pais === "CO" ? "<th>EPS / Seguro</th>" : "") + '<th>Ciudad</th><th>Acciones</th></tr></thead><tbody>' +
          (patients.length ? patients.map(rowPatient).join("") : '<tr><td colspan="' + (tenant.pais === "CO" ? 7 : 6) + '" class="text-muted">No hay pacientes registrados. Crea el primero con "Nuevo Paciente".</td></tr>') +
          "</tbody></table></div></div>";

      document.getElementById("btn-new-pac").addEventListener("click", function () { openPatientForm(null, function () { renderList(); }); });
      var inputBuscar = document.getElementById("pac-search");
      inputBuscar.addEventListener("input", function (e) { renderList(e.target.value); });
      // El foco se pierde en cada re-render (innerHTML rehace el input desde
      // cero) — se lo devolvemos y dejamos el cursor al final, para poder
      // seguir escribiendo sin que cada tecla obligue a hacer clic de nuevo
      // (mismo bug real ya resuelto para el buscador de Órdenes).
      inputBuscar.focus();
      inputBuscar.setSelectionRange(inputBuscar.value.length, inputBuscar.value.length);
      root.querySelectorAll("[data-historial]").forEach(function (b) { b.addEventListener("click", function () { abrirHistorialPaciente(S.getPatient(b.dataset.historial)); }); });
      root.querySelectorAll("[data-edit]").forEach(function (b) { b.addEventListener("click", function () { openPatientForm(S.getPatient(b.dataset.edit), function () { renderList(filter); }); }); });
      root.querySelectorAll("[data-neworden]").forEach(function (b) { b.addEventListener("click", function () { location.hash = "#/ordenes/nueva-" + b.dataset.neworden; }); });
      // Solo el Administrador puede eliminar un paciente — pensado para
      // corregir un error de digitación (persona equivocada, duplicado),
      // no como una acción de uso diario. Además, solo se puede borrar si
      // el paciente todavía no tiene ninguna orden asociada (ver
      // deletePatient en store.js), para no dejar órdenes/resultados
      // huérfanos apuntando a un paciente que ya no existe.
      root.querySelectorAll("[data-eliminar-pac]").forEach(function (b) {
        b.addEventListener("click", function () {
          var p = S.getPatient(b.dataset.eliminarPac);
          if (!p) return;
          var tieneOrdenes = S.listOrders(session.tenantId).some(function (o) { return o.patientId === p.id; });
          if (tieneOrdenes) { U.toast("Este paciente ya tiene órdenes registradas — no se puede eliminar.", "error"); return; }
          if (!confirm('¿Eliminar al paciente "' + U.nombreCompleto(p) + '" (' + p.tipoDocumento + " " + p.numeroDocumento + ')? Esta acción no se puede deshacer.')) return;
          var res = S.deletePatient(p.id);
          if (!res.ok) { U.toast(res.error, "error"); return; }
          S.addAudit(session.tenantId, session.nombre, session.rol, "DELETE_PATIENT", "paciente", p.id, "Eliminó al paciente " + U.nombreCompleto(p) + ".");
          U.toast("Paciente eliminado.", "success");
          renderList(filter);
        });
      });
    }

    function rowPatient(p) {
      var esAdmin = session.rol === "admin";
      return "<tr><td>" + p.tipoDocumento + " " + U.esc(p.numeroDocumento) + "</td><td>" + U.esc(U.nombreCompleto(p)) +
        (p.tipoPaciente === "animal" ? ' <span class="badge badge-preliminar" title="' + U.esc([p.especie, p.raza].filter(Boolean).join(" · ")) + '">🐾 ' + U.esc(p.especie || "Animal") + "</span>" : "") +
        "</td><td>" + U.edadTexto(p) + "</td><td>" + p.sexo + "</td>" +
        (tenant.pais === "CO" ? "<td>" + (p.pais === "CO" ? U.esc(p.eps || "—") : "—") + "</td>" : "") +
        "<td>" + U.esc(p.ciudad || "—") + "</td>" +
        '<td><div class="flex gap-2 wrap"><button class="btn btn-outline btn-sm" data-historial="' + p.id + '">' + U.icon("history") + " Historial</button>" +
        '<button class="btn btn-ghost btn-sm" data-edit="' + p.id + '">' + U.icon("edit") + " Editar</button>" +
        (session.rol !== "bacteriologo" || BIO_AUTH.tienePermisoExtra("ordenes") ? '<button class="btn btn-outline btn-sm" data-neworden="' + p.id + '">' + U.icon("plus") + " Orden</button>" : "") +
        (esAdmin ? '<button class="btn btn-ghost btn-sm" data-eliminar-pac="' + p.id + '" title="Eliminar paciente (solo si aún no tiene órdenes)">' + U.icon("trash") + "</button>" : "") +
        "</div></td></tr>";
    }
  };

  // ------------------------------------------------------------------
  // HISTORIAL CLÍNICO DEL PACIENTE — se busca al paciente por cédula o
  // nombre en "Pacientes" (el buscador que ya existía ahí) y desde su fila
  // se abre este historial completo: todas sus órdenes en el tiempo, con
  // su estado, exámenes y (si el laboratorio cobra por orden) lo
  // facturado — para poder resolver de un vistazo "¿qué se le ha hecho a
  // este paciente y cuándo?" sin tener que ir orden por orden buscando en
  // la lista general de "Órdenes de Laboratorio".
  // ------------------------------------------------------------------
  // "$" es ambiguo en un laboratorio de Venezuela (que a diario maneja
  // bolívares, dólares y a veces pesos colombianos a la vez) — con el
  // código de la moneda base del laboratorio al lado (Bs/USD/COP, ver
  // fmtMonedaBase en catalog.js) no hay forma de confundirse. Colombia/
  // Ecuador/México se siguen viendo exactamente igual que siempre.
  function fmtMoneda(n) {
    return C.fmtMonedaBase(BIO_AUTH.currentTenant(), n);
  }

  function abrirHistorialPaciente(patient) {
    if (!patient) return;
    var session = BIO_AUTH.getSession();
    var tenant = BIO_AUTH.currentTenant();
    var ordenes = BIO_AUTH.filtrarPorSedeActual(S.listOrders(session.tenantId))
      .filter(function (o) { return o.patientId === patient.id; })
      .sort(function (a, b) { return (b.fechaOrden || "").localeCompare(a.fechaOrden || ""); });

    var primeraVisita = ordenes.length ? ordenes[ordenes.length - 1].fechaOrden : null;
    var ultimaVisita = ordenes.length ? ordenes[0].fechaOrden : null;
    var totalFacturado = ordenes.reduce(function (a, o) { return a + (o.valorCobrar || 0); }, 0);

    function chip(label, value) {
      return '<div class="card" style="flex:1;min-width:140px;text-align:center;padding:12px"><div class="text-muted" style="font-size:11px;margin-bottom:4px">' + label + '</div><div style="font-size:16px;font-weight:800">' + value + "</div></div>";
    }

    function filaOrden(o) {
      var exCatalogo = o.examenes.map(function (ex) { return C.examenEfectivo(ex.examId, tenant); }).filter(Boolean);
      var nombresExamenes = exCatalogo.map(function (e) { return e.nombre; }).join(", ");
      var tienePdf = o.examenes.some(function (ex) { return ex.estado === "validado" || ex.estado === "remitido" || ex.estado === "preliminar"; });
      return "<tr>" +
        "<td>" + U.fmtFecha(o.fechaOrden) + "</td>" +
        "<td><b>" + U.esc(o.numeroOrden) + "</b>" + (o.convenioNombre ? '<div class="text-muted" style="font-size:11px">🤝 ' + U.esc(o.convenioNombre) + "</div>" : "") + "</td>" +
        "<td style='max-width:280px'>" + o.examenes.length + " examen" + (o.examenes.length === 1 ? "" : "es") + '<div class="text-muted" style="font-size:11px" title="' + U.esc(nombresExamenes) + '">' + U.esc(nombresExamenes.length > 70 ? nombresExamenes.slice(0, 70) + "…" : nombresExamenes) + "</div></td>" +
        "<td>" + window.BIO_badgeEstado(o.estadoGeneral) + "</td>" +
        (tenant.mostrarPrecioOrden ? "<td>" + (o.valorCobrar ? fmtMoneda(o.valorCobrar) : "—") + "</td>" : "") +
        '<td><div class="flex gap-2 wrap">' +
        '<button class="btn btn-outline btn-sm" data-hist-ver="' + o.id + '">' + U.icon("file") + " Ver Orden</button>" +
        (tienePdf ? '<button class="btn btn-ghost btn-sm" data-hist-pdf="' + o.id + '">' + U.icon("download") + " PDF</button>" : "") +
        "</div></td></tr>";
    }

    var wrap = U.openModal(
      '<h3 class="modal-title">🕓 Historial Clínico — ' + U.esc(U.nombreCompleto(patient)) + "</h3>" +
      '<p class="text-muted" style="margin:0 0 12px">' + patient.tipoDocumento + " " + U.esc(patient.numeroDocumento) + " · " + U.edadTexto(patient) + " · " + U.esc(patient.sexo) + (patient.pais === "CO" && patient.eps ? " · " + U.esc(patient.eps) : "") + "</p>" +
      '<div class="flex gap-2 wrap" style="margin-bottom:16px">' +
      chip("Órdenes Totales", ordenes.length) +
      chip("Primera Visita", primeraVisita ? U.fmtFechaCorta(primeraVisita) : "—") +
      chip("Última Visita", ultimaVisita ? U.fmtFechaCorta(ultimaVisita) : "—") +
      (tenant.mostrarPrecioOrden ? chip("Total Facturado", fmtMoneda(totalFacturado)) : "") +
      "</div>" +
      (ordenes.length
        ? '<div class="table-wrap" style="max-height:420px;overflow-y:auto"><table><thead><tr><th>Fecha</th><th>Orden</th><th>Exámenes</th><th>Estado</th>' + (tenant.mostrarPrecioOrden ? "<th>Valor</th>" : "") + "<th></th></tr></thead><tbody>" +
          ordenes.map(filaOrden).join("") + "</tbody></table></div>"
        : '<p class="text-muted">Este paciente todavía no tiene ninguna orden registrada.</p>') +
      '<div class="flex justify-between" style="margin-top:16px"><button class="btn btn-ghost" data-modal-close>Cerrar</button>' +
      (session.rol !== "bacteriologo" || BIO_AUTH.tienePermisoExtra("ordenes") ? '<button class="btn btn-primary" id="hist-nueva-orden">' + U.icon("plus") + " Nueva Orden para este Paciente</button>" : "") +
      "</div>",
      { lg: true }
    );

    wrap.querySelectorAll("[data-hist-ver]").forEach(function (b) {
      b.addEventListener("click", function () { U.closeModal(wrap); location.hash = "#/ordenes/" + b.dataset.histVer; });
    });
    wrap.querySelectorAll("[data-hist-pdf]").forEach(function (b) {
      b.addEventListener("click", function () {
        var o = S.getOrder(b.dataset.histPdf);
        window.BIO_PDF.previewOrModal(o, patient, tenant);
      });
    });
    var btnNuevaOrden = wrap.querySelector("#hist-nueva-orden");
    if (btnNuevaOrden) btnNuevaOrden.addEventListener("click", function () { U.closeModal(wrap); location.hash = "#/ordenes/nueva-" + patient.id; });
  }

  // Separa un nombre completo escrito de una sola vez (ej. "Juan Carlos
  // Pérez Gómez") en los 4 campos que BIOsoft guarda internamente
  // (primerNombre/segundoNombre/primerApellido/segundoApellido) — ver
  // tenant.ingresoNombrePaciente === "completo" en openPatientForm. El
  // dato guardado es SIEMPRE el mismo sin importar cuál modo de ingreso
  // eligió el laboratorio, así que cambiar esta opción más adelante nunca
  // afecta a los pacientes ya registrados.
  //
  // Convención usada con nombres ambiguos (siempre se le muestra el
  // resultado a quien registra, para que lo corrija si hace falta —ver
  // "#pac-nombre-preview"):
  //   1 palabra  -> solo primer nombre (sin apellido; el formulario exige
  //                 al menos 2 palabras, igual que exige primer apellido
  //                 en modo "Por partes").
  //   2 palabras -> Nombre Apellido.
  //   3 palabras -> Nombre Apellido1 Apellido2 (la persona tiene un solo
  //                 nombre pero dos apellidos — lo más común en Colombia/
  //                 Venezuela/Ecuador cuando solo hay 3 palabras).
  //   4+ palabras -> las 2 últimas son Apellido1 y Apellido2; todo lo
  //                 demás son nombres (Primer Nombre + Segundo Nombre,
  //                 uniendo cualquier palabra extra al segundo nombre).
  function dividirNombreCompleto(texto) {
    var palabras = (texto || "").trim().replace(/\s+/g, " ").split(" ").filter(Boolean);
    if (!palabras.length) return { primerNombre: "", segundoNombre: "", primerApellido: "", segundoApellido: "" };
    if (palabras.length === 1) return { primerNombre: palabras[0], segundoNombre: "", primerApellido: "", segundoApellido: "" };
    if (palabras.length === 2) return { primerNombre: palabras[0], segundoNombre: "", primerApellido: palabras[1], segundoApellido: "" };
    if (palabras.length === 3) return { primerNombre: palabras[0], segundoNombre: "", primerApellido: palabras[1], segundoApellido: palabras[2] };
    var n = palabras.length;
    return {
      primerNombre: palabras[0], segundoNombre: palabras.slice(1, n - 2).join(" "),
      primerApellido: palabras[n - 2], segundoApellido: palabras[n - 1]
    };
  }

  function openPatientForm(patient, onSaved) {
    var session = BIO_AUTH.getSession();
    var isEdit = !!patient;
    // Para un paciente nuevo, el país por defecto es el del propio
    // laboratorio (un laboratorio en Venezuela normalmente registra
    // pacientes venezolanos) — solo si es uno de los que este formulario
    // maneja (CO/VE/EC); cualquier otro país de tenant cae a Colombia, que
    // sigue siendo el valor por defecto de siempre.
    var tenant = BIO_AUTH.currentTenant();
    // "Un solo campo" (Configuración → Operación) no cambia el dato
    // guardado (sigue siendo primerNombre/segundoNombre/primerApellido/
    // segundoApellido) — solo cómo se captura en este formulario. Ver
    // dividirNombreCompleto() más arriba.
    var ingresoNombreCompleto = tenant && tenant.ingresoNombrePaciente === "completo";
    var paisPorDefecto = tenant && ["CO", "VE", "EC", "MX"].indexOf(tenant.pais) !== -1 ? tenant.pais : "CO";
    // El tipo de documento y el tipo de afiliación por defecto también
    // dependen del país: "CC"/"Contributivo" no existen en las listas de
    // Venezuela ni Ecuador, así que se toma el primero de la lista de cada
    // país (la cédula local y la afiliación más común, respectivamente).
    var tipoDocumentoPorDefecto = (C.TIPOS_DOCUMENTO[paisPorDefecto] || [])[0];
    var tipoAfiliacionPorDefecto = (C.TIPOS_AFILIACION[paisPorDefecto] || [])[0];
    // El selector de indicativo del campo de celular (ver
    // U.telefonoInputHtml más abajo) ya arranca con el indicativo del país
    // del laboratorio elegido de una vez — así, cuando más adelante se
    // envíe un resultado por WhatsApp, el número ya trae el indicativo
    // correcto sin que quien registra el paciente tenga que acordarse de
    // escribirlo a mano, pero sigue pudiendo elegir otro país si el
    // paciente es extranjero o migrante.
    patient = patient || {
      pais: paisPorDefecto, tipoDocumento: tipoDocumentoPorDefecto ? tipoDocumentoPorDefecto.v : "CC",
      sexo: "Femenino", tipoAfiliacion: tipoAfiliacionPorDefecto || "Contributivo", procedencia: "Ambulatorio",
      celular: ""
    };

    var docOptions = function (pais, current) {
      return (C.TIPOS_DOCUMENTO[pais] || []).map(function (d) { return '<option value="' + d.v + '" ' + (d.v === current ? "selected" : "") + ">" + d.t + "</option>"; }).join("");
    };
    var afilOptions = function (pais, current) {
      return (C.TIPOS_AFILIACION[pais] || []).map(function (a) { return '<option ' + (a === current ? "selected" : "") + ">" + a + "</option>"; }).join("");
    };
    // Departamento/Estado/Provincia → Municipio/Cantón en cascada, con el
    // nombre correcto de cada nivel según el país (ver
    // DIVISION_ADMINISTRATIVA_LABEL/SUBDIVISION_LABEL en catalog.js). Bogotá
    // es un caso especial: no tiene "municipios" propios (es un único
    // distrito), así que en vez de municipio se pide la localidad — el
    // nivel que de verdad sirve para ubicar al paciente dentro de la ciudad.
    var depsDe = function (pais) { return Object.keys(C.DEPARTAMENTOS_MUNICIPIOS[pais] || {}).sort(); };
    var esBogota = function (pais, departamento) { return pais === "CO" && departamento === "Bogotá D.C."; };
    var depOptions = function (pais, current) {
      var deps = depsDe(pais);
      return deps.map(function (d) { return '<option ' + (d === current ? "selected" : "") + ">" + U.esc(d) + "</option>"; }).join("");
    };
    var OTRO_MUNICIPIO = "__otro__";
    var munOptions = function (pais, departamento, current) {
      var municipios = (C.DEPARTAMENTOS_MUNICIPIOS[pais] || {})[departamento] || [];
      var esOtro = current && municipios.indexOf(current) === -1;
      return municipios.map(function (m) { return '<option ' + (m === current ? "selected" : "") + ">" + U.esc(m) + "</option>"; }).join("") +
        '<option value="' + OTRO_MUNICIPIO + '" ' + (esOtro ? "selected" : "") + '>Otro (escribir)</option>';
    };
    var localidadOptions = function (current) {
      return C.LOCALIDADES_BOGOTA.map(function (l) { return '<option ' + (l === current ? "selected" : "") + ">" + U.esc(l) + "</option>"; }).join("");
    };
    var epsOptions = function (current) {
      return C.EPS_COLOMBIA.map(function (e) { return '<option ' + (e === current ? "selected" : "") + ">" + e + "</option>"; }).join("");
    };
    // Lista al personal activo del laboratorio para elegir quién tomó la
    // muestra — no siempre es la misma persona que digita el registro del
    // paciente en el sistema. Si el paciente ya tenía guardado un nombre que
    // ya no está entre el personal activo (por ejemplo, alguien que ya no
    // trabaja ahí), se conserva esa opción para no perder el dato histórico.
    var auxOptions = function (current) {
      var elegido = current || session.nombre;
      var staff = S.listUsers(session.tenantId).filter(function (u) { return u.activo !== false; })
        .sort(function (a, b) { return (a.nombre || "").localeCompare(b.nombre || ""); });
      var opciones = staff.map(function (u) { return '<option ' + (u.nombre === elegido ? "selected" : "") + ">" + U.esc(u.nombre) + "</option>"; }).join("");
      if (elegido && staff.every(function (u) { return u.nombre !== elegido; })) {
        opciones = '<option selected>' + U.esc(elegido) + "</option>" + opciones;
      }
      return opciones;
    };

    // Departamento efectivo para el render inicial: el guardado en el
    // paciente, o el primero de la lista de su país si nunca lo tuvo (ej.
    // un paciente registrado antes de que este campo existiera) — se usa
    // igual tanto para armar el select de municipio como para decidir si
    // el valor guardado de "ciudad" va en la lista o en el campo "Otro".
    var depInicial = patient.departamento || depsDe(patient.pais)[0];
    // Paciente Animal (ver Configuración → Veterinaria): el laboratorio
    // registra la mascota como paciente (Nombre/Fecha de Nacimiento o
    // Edad/Sexo se reutilizan tal cual, ahora referidos al animal), pero
    // el Número de Documento sigue siendo el del DUEÑO/responsable (así
    // cualquier mascota se puede encontrar buscando por el documento de su
    // dueño) — por eso, a diferencia de un paciente humano, el mismo
    // documento puede repetirse en varias mascotas sin que sea un error
    // (ver buscarPacienteExistente más abajo, que no aplica para animales).
    var tipoPacienteActual = patient.tipoPaciente || "humano";
    var ESPECIES_VETERINARIA = ["Perro", "Gato", "Equino", "Bovino", "Porcino", "Ave", "Otro"];
    // Todo lo de Veterinaria (selector Humano/Animal, Datos del Animal,
    // Dueño/Responsable) solo se arma si el laboratorio lo activó (ver
    // Configuración → superadmin → "Laboratorios Cliente" →
    // abrirConfigurarMultisede) — apagado por defecto, un laboratorio que
    // nunca lo active no ve NADA nuevo en este formulario, exactamente
    // como antes de que existiera esta función. Aun así, siempre se
    // renderiza #f_tipoPaciente (visible o, si está apagado, oculto y
    // fijo en "humano") para que el resto del código pueda leerlo sin
    // tener que revisar en cada punto si existe.
    var veterinariaOn = !!(tenant && tenant.veterinariaHabilitada);

    var wrap = U.openModal(
      '<h3 class="modal-title">' + (isEdit ? "Editar Paciente" : "Nuevo Paciente") + '</h3>' +
      '<p class="text-muted" style="margin-top:0">Registro completo según normativa de habilitación (Colombia / Venezuela / Ecuador / México).</p>' +
      (veterinariaOn
        ? '<div class="field" style="max-width:300px"><label>Tipo de Paciente</label><select id="f_tipoPaciente">' +
          '<option value="humano" ' + (tipoPacienteActual === "humano" ? "selected" : "") + '>🧑 Humano</option>' +
          '<option value="animal" ' + (tipoPacienteActual === "animal" ? "selected" : "") + '>🐾 Animal (Veterinaria)</option>' +
          "</select></div>"
        : '<input type="hidden" id="f_tipoPaciente" value="humano"/>') +
      '<div id="pac-existente-banner" class="hidden" style="background:var(--surface-2);border:1px solid var(--border);border-radius:8px;padding:10px 12px;margin-bottom:12px;font-size:13px"></div>' +
      '<form id="pac-form">' +
        (veterinariaOn ? '<fieldset id="pac-animal-fieldset" style="display:none">' +
        '<legend>🐾 Datos del Animal</legend><div class="form-grid">' +
        sel("especie", "Especie", ESPECIES_VETERINARIA.map(function (e) { return '<option ' + (e === patient.especie ? "selected" : "") + ">" + e + "</option>"; }).join("")) +
        inp("raza", "Raza", patient.raza) +
        inp("colorSenas", "Color / Señas Particulares (opcional)", patient.colorSenas) +
        "</div></fieldset>" : "") +
        (veterinariaOn ? '<fieldset id="pac-dueno-fieldset" style="display:none">' +
        '<legend>Dueño / Responsable</legend>' +
        '<p class="text-muted" style="margin-top:0">El documento de identidad de más abajo (País e Identificación) es el del dueño/responsable — con él se busca a la mascota la próxima vez. El informe de resultados sale a nombre de la mascota; estos otros datos son del propietario.</p>' +
        '<div class="form-grid">' +
        // Sin "required" aquí a propósito (aunque el campo esté oculto
        // mientras no sea un paciente Animal, un navegador viejo podría no
        // excluir de la validación un campo requerido con display:none) —
        // se valida en el envío del formulario, en JS, en su lugar.
        inp("duenoNombre", "Nombre Completo del Dueño", patient.dueno && patient.dueno.nombre) +
        U.telefonoInputHtml("duenoTelefono", "Teléfono / WhatsApp", patient.dueno && patient.dueno.telefono, patient.pais) +
        inp("duenoDireccion", "Dirección", patient.dueno && patient.dueno.direccion) +
        "</div></fieldset>" : "") +
        '<fieldset><legend>País e Identificación</legend><div class="form-grid">' +
          sel("pais", "País", ["CO", "VE", "EC", "MX"].map(function (p) { return '<option value="' + p + '" ' + (p === patient.pais ? "selected" : "") + ">" + (p === "CO" ? "Colombia" : p === "VE" ? "Venezuela" : p === "EC" ? "Ecuador" : "México") + "</option>"; }).join("")) +
          '<div class="field"><label id="lbl-tipoDocumento">Tipo de Documento</label><select id="f_tipoDocumento">' + docOptions(patient.pais, patient.tipoDocumento) + "</select></div>" +
          '<div class="field"><label id="lbl-numeroDocumento">Número de Documento *</label><input id="f_numeroDocumento" type="text" value="' + U.esc(patient.numeroDocumento || "") + '" required/></div>' +
          '<div class="field"><label>Fecha de Nacimiento</label><input id="f_fechaNacimiento" type="date" value="' + U.esc(patient.fechaNacimiento || "") + '"/>' +
          '<span id="pac-edad-calculada" class="text-muted" style="font-size:11.5px;display:block;margin-top:3px">' + (patient.fechaNacimiento ? U.calcEdad(patient.fechaNacimiento) : "") + "</span></div>" +
          inp("edadAnios", "Edad Aproximada en Años (si no conoce la fecha de nacimiento)", patient.edadAnios, false, "number") +
          sel("sexo", "Sexo Biológico", ["Femenino", "Masculino", "Indeterminado"].map(function (s) { return '<option ' + (s === patient.sexo ? "selected" : "") + ">" + s + "</option>"; }).join("")) +
        "</div>" +
        '<p class="text-muted" style="margin:0 0 8px">Ingresa la fecha de nacimiento o, si no se conoce, al menos la edad aproximada — no hace falta llenar los dos.</p></fieldset>' +
        '<fieldset id="pac-acudiente-fieldset" style="display:none">' +
        '<legend>Padre, Madre, Acudiente o Razón Social (para facturar)</legend>' +
        '<p class="text-muted" style="margin-top:0">A un paciente menor de edad no se le puede facturar directamente — completa estos datos para que la factura (nunca el informe de resultados, que siempre sale a nombre del paciente) se genere a nombre de quien sí responde por el pago: el padre, la madre, un acudiente/tutor legal, o la razón social de la empresa/convenio que cubre el gasto.</p>' +
        '<div class="form-grid">' +
        sel("acudienteParentesco", "Parentesco", ["Padre", "Madre", "Acudiente / Tutor legal", "Razón Social / Empresa"].map(function (p) { return '<option ' + (p === (patient.acudiente && patient.acudiente.parentesco) ? "selected" : "") + ">" + p + "</option>"; }).join("")) +
        inp("acudienteNombre", "Nombre Completo (o Razón Social, si aplica)", patient.acudiente && patient.acudiente.nombre) +
        sel("acudienteTipoDocumento", "Tipo de Documento", docOptions(patient.pais, patient.acudiente && patient.acudiente.tipoDocumento)) +
        inp("acudienteNumeroDocumento", "Número de Documento", patient.acudiente && patient.acudiente.numeroDocumento) +
        U.telefonoInputHtml("acudienteTelefono", "Teléfono / WhatsApp", patient.acudiente && patient.acudiente.telefono, patient.pais) +
        inp("acudienteDireccion", "Dirección (si es distinta a la del paciente)", patient.acudiente && patient.acudiente.direccion) +
        "</div></fieldset>" +
        '<fieldset><legend id="pac-nombres-legend">Nombres</legend>' +
        // Aviso bien visible, SOLO mientras el paciente sea menor de edad
        // (se muestra/oculta junto con el fieldset del acudiente, ver
        // actualizarVisibilidadAcudiente) — el riesgo real reportado es
        // que, con el acudiente justo arriba, quien digita la orden
        // termine escribiendo por error el nombre del padre/madre AQUÍ en
        // vez del nombre del menor, o viceversa. Un color fuerte (no el
        // texto-muted gris de siempre) para que de verdad llame la
        // atención en vez de perderse entre el resto de la ayuda del
        // formulario.
        '<div id="pac-nombres-alerta-menor" style="display:none;margin:0 0 12px;padding:8px 12px;border-radius:8px;background:#fef3c7;border:1.5px solid #f59e0b;color:#92400e;font-weight:700;font-size:13px">⚠️ Estos son los datos del PACIENTE (el menor de edad) — NO los del padre, madre o acudiente de arriba.</div>' +
        // Para una mascota, un solo renglón con su nombre basta — los 4
        // campos de nombre/apellidos de un paciente humano no tienen
        // sentido para un animal (bug real reportado: se veían igual,
        // pidiendo "Primer Apellido" a una mascota).
        (veterinariaOn ? '<div id="pac-nombre-animal-row" class="form-grid" style="display:none">' + inp("nombreMascota", "Nombre de la Mascota", patient.tipoPaciente === "animal" ? patient.primerNombre : "") + "</div>" : "") +
        '<div id="pac-nombre-humano-row">' +
        (ingresoNombreCompleto
          ? '<div class="form-grid">' + inp("nombreCompleto", "Nombre Completo", U.nombreCompleto(patient), true) + "</div>" +
            '<p id="pac-nombre-preview" class="text-muted" style="margin:0 0 4px;font-size:12.5px"></p>'
          : '<div class="form-grid">' +
            inp("primerNombre", "Primer Nombre", patient.primerNombre, true) + inp("segundoNombre", "Segundo Nombre", patient.segundoNombre) +
            inp("primerApellido", "Primer Apellido", patient.primerApellido, true) + inp("segundoApellido", "Segundo Apellido", patient.segundoApellido) +
            "</div>") +
        "</div>" +
        "</fieldset>" +
        '<fieldset><legend>Contacto</legend><div class="form-grid">' +
          inp("direccion", "Dirección de Residencia", patient.direccion) +
          '<div class="field"><label id="lbl-departamento">' + C.DIVISION_ADMINISTRATIVA_LABEL[patient.pais] + '</label><select id="f_departamento">' + depOptions(patient.pais, depInicial) + "</select></div>" +
          '<div class="field" id="municipio-field"><label id="lbl-municipio">' + C.SUBDIVISION_LABEL[patient.pais] + '</label><select id="f_municipio">' + munOptions(patient.pais, depInicial, patient.ciudad) + "</select></div>" +
          '<div class="field" id="municipio-otro-field" style="display:none"><label>Escribe el ' + C.SUBDIVISION_LABEL[patient.pais].toLowerCase() + '</label><input id="f_municipio_otro" value="' + U.esc((patient.ciudad && (C.DEPARTAMENTOS_MUNICIPIOS[patient.pais][depInicial] || []).indexOf(patient.ciudad) === -1) ? patient.ciudad : "") + '"/></div>' +
          '<div class="field" id="localidad-field" style="display:none"><label>Localidad (para ubicar mejor al paciente dentro de Bogotá)</label><select id="f_localidad">' + localidadOptions(patient.localidad) + "</select></div>" +
          inp("telefono", "Teléfono Fijo", patient.telefono) + U.telefonoInputHtml("celular", "Celular / WhatsApp", patient.celular, patient.pais) +
          inp("email", "Correo Electrónico", patient.email, false, "email") +
        "</div>" +
        '<p class="text-muted" style="margin:0 0 8px">Elige el ' + C.SUBDIVISION_LABEL[patient.pais].toLowerCase() + ' de la lista, o "Otro (escribir)" si no aparece. En Bogotá, en vez de municipio se pide la localidad, para ubicar mejor al paciente dentro de la ciudad.</p>' +
        '<div class="form-grid" id="co-rips-fields" style="display:' + (patient.pais === "CO" ? "grid" : "none") + '">' +
          sel("zonaResidencial", "Zona de Residencia (RIPS)", C.RIPS_ZONA_RESIDENCIAL.map(function (z) { return '<option value="' + z.v + '" ' + (z.v === patient.zonaResidencial ? "selected" : "") + ">" + z.t + "</option>"; }).join("")) +
          '<div class="field"><label>Código DANE del Municipio (RIPS)</label><input list="dane-list" id="f_codigoMunicipioDane" value="' + U.esc(patient.codigoMunicipioDane || "") + '" placeholder="Ej. 11001 = Bogotá D.C."/><datalist id="dane-list">' +
            C.MUNICIPIOS_DANE_COMUNES.map(function (m) { return '<option value="' + m.cod + '">' + U.esc(m.nombre) + "</option>"; }).join("") +
          '</datalist></div>' +
        "</div></fieldset>" +
        '<fieldset id="pac-aseguramiento-fieldset"><legend>Aseguramiento y Remisión</legend><div class="form-grid">' +
          sel("tipoAfiliacion", "Tipo de Afiliación", afilOptions(patient.pais, patient.tipoAfiliacion)) +
          '<div class="field" id="eps-field" style="display:' + (patient.pais === "CO" ? "block" : "none") + '"><label>EPS / Asegurador / Entidad Responsable de Pago</label><input list="eps-list" id="f_eps" value="' + U.esc(patient.eps || "") + '"/><datalist id="eps-list">' + epsOptions() + "</datalist></div>" +
          inp("medicoRemitente", "Médico que Remite", patient.medicoRemitente) +
          sel("procedencia", "Procedencia", C.PROCEDENCIAS.map(function (p) { return '<option ' + (p === patient.procedencia ? "selected" : "") + ">" + p + "</option>"; }).join("")) +
          inp("ocupacion", "Ocupación", patient.ocupacion) +
        "</div></fieldset>" +
        '<fieldset><legend>Toma de Muestra</legend><div class="form-grid">' +
          sel("auxiliarTomaMuestra", "Auxiliar que Tomó la Muestra", auxOptions(patient.auxiliarTomaMuestra)) +
        "</div></fieldset>" +
        // Opt-in y colapsado por defecto a propósito: solo debe aparecer
        // activo cuando el PACIENTE (de cualquier edad, no solo un menor)
        // pide expresamente que la factura salga a nombre de otra persona
        // o empresa — para no enredar ni confundir a la inmensa mayoría
        // que no necesita esto. Independiente del fieldset de Acudiente de
        // arriba (ese sigue siendo automático según la edad); los dos
        // nunca aplican a la vez (ver C.responsableFacturacion en
        // catalog.js, que resuelve la prioridad al generar la factura).
        '<fieldset id="pac-tercero-fieldset"><legend>🧾 Facturar a Nombre de un Tercero</legend>' +
        '<label class="checkbox-row"><input type="checkbox" id="f_facturarTerceroActivo" ' + (patient.facturarTerceroActivo ? "checked" : "") + '/> El paciente pidió que la factura salga a nombre de otra persona o empresa (no a su propio nombre)</label>' +
        '<p class="text-muted" style="margin:6px 0 10px">Actívalo <b>solo si el paciente lo solicita</b>. El informe de resultados siempre sale a nombre del paciente — esto únicamente cambia a quién se le factura el cobro.</p>' +
        '<div id="pac-tercero-box" class="form-grid" style="margin-top:4px">' +
        sel("terceroTipo", "Tipo de Tercero", ["Persona Natural", "Empresa / Razón Social"].map(function (t) { return '<option ' + (t === (patient.facturarTercero && patient.facturarTercero.tipo) ? "selected" : "") + ">" + t + "</option>"; }).join("")) +
        inp("terceroNombre", "Nombre Completo o Razón Social", patient.facturarTercero && patient.facturarTercero.nombre) +
        sel("terceroTipoDocumento", "Tipo de Documento", docOptions(patient.pais, patient.facturarTercero && patient.facturarTercero.tipoDocumento)) +
        inp("terceroNumeroDocumento", "Número de Documento", patient.facturarTercero && patient.facturarTercero.numeroDocumento) +
        U.telefonoInputHtml("terceroTelefono", "Teléfono / WhatsApp", patient.facturarTercero && patient.facturarTercero.telefono, patient.pais) +
        inp("terceroDireccion", "Dirección (si es distinta a la del paciente)", patient.facturarTercero && patient.facturarTercero.direccion) +
        "</div></fieldset>" +
        '<fieldset><legend>Observaciones</legend><textarea id="f_observaciones">' + U.esc(patient.observaciones || "") + "</textarea></fieldset>" +
        '<div class="flex gap-2 justify-between" style="margin-top:6px">' +
          '<button type="button" class="btn btn-ghost" data-modal-close>Cancelar</button>' +
          '<button type="submit" class="btn btn-primary">' + U.icon("check") + " Guardar Paciente</button>" +
        "</div>" +
      "</form>",
      { lg: true }
    );

    // Paciente Animal: muestra "Datos del Animal" y "Dueño/Responsable", y
    // oculta lo que solo aplica a un paciente humano (Acudiente de un
    // menor, Aseguramiento/EPS) — relabela Documento/Sexo/Nombres para que
    // quede claro que, en este modo, se refieren al dueño o a la mascota
    // según corresponda. Se llama al abrir el formulario y cada vez que se
    // cambia el Tipo de Paciente.
    function actualizarVisibilidadTipoPaciente() {
      if (!veterinariaOn) { actualizarVisibilidadAcudiente(); return; }
      var animal = wrap.querySelector("#f_tipoPaciente").value === "animal";
      wrap.querySelector("#pac-animal-fieldset").style.display = animal ? "" : "none";
      wrap.querySelector("#pac-dueno-fieldset").style.display = animal ? "" : "none";
      wrap.querySelector("#pac-aseguramiento-fieldset").style.display = animal ? "none" : "";
      // El fieldset de Acudiente lo controla también
      // actualizarVisibilidadAcudiente() según la edad — en modo Animal
      // debe quedar oculto siempre, sin importar la edad de la mascota.
      if (animal) wrap.querySelector("#pac-acudiente-fieldset").style.display = "none";
      else actualizarVisibilidadAcudiente();
      // Los ids propios de estas dos etiquetas (en vez de buscarlas con
      // .closest(), que algún navegador viejo de recepción podía no
      // soportar y romper en silencio TODA la inicialización del
      // formulario — bug real reportado: el botón "Guardar Paciente"
      // dejaba de funcionar en varios laboratorios) las hacen más simples
      // y más seguras de encontrar.
      var lblTipoDoc = wrap.querySelector("#lbl-tipoDocumento");
      lblTipoDoc.textContent = animal ? "Tipo de Documento del Dueño" : "Tipo de Documento";
      actualizarRequeridoDocumento();
      wrap.querySelector("#pac-nombres-legend").textContent = animal ? "Nombre de la Mascota" : "Nombres";
      // Una mascota solo necesita un renglón con su nombre — los 4 campos
      // de nombre/apellidos de un humano (y el "required" de Primer
      // Nombre/Apellido) no aplican y quedan ocultos por completo.
      wrap.querySelector("#pac-nombre-animal-row").style.display = animal ? "" : "none";
      wrap.querySelector("#pac-nombre-humano-row").style.display = animal ? "none" : "";
      var elNombreMascota = wrap.querySelector("#f_nombreMascota");
      if (elNombreMascota) elNombreMascota.required = animal;
      var selSexo = wrap.querySelector("#f_sexo");
      var sexoActual = selSexo.value;
      selSexo.innerHTML = animal
        ? ["Hembra", "Macho", "Indeterminado"].map(function (s) { return '<option ' + (s === sexoActual || (s === "Hembra" && sexoActual === "Femenino") || (s === "Macho" && sexoActual === "Masculino") ? "selected" : "") + ">" + s + "</option>"; }).join("")
        : ["Femenino", "Masculino", "Indeterminado"].map(function (s) { return '<option ' + (s === sexoActual || (s === "Femenino" && sexoActual === "Hembra") || (s === "Masculino" && sexoActual === "Macho") ? "selected" : "") + ">" + s + "</option>"; }).join("");
    }
    if (veterinariaOn) wrap.querySelector("#f_tipoPaciente").addEventListener("change", actualizarVisibilidadTipoPaciente);

    // Muestra/oculta el municipio, la localidad (solo Bogotá) y el campo
    // "otro" de escribir a mano, según el departamento/municipio elegidos
    // en este momento — se llama tanto al iniciar el formulario como en
    // cada cambio de país, departamento o municipio.
    function actualizarVisibilidadUbicacion() {
      var pais = wrap.querySelector("#f_pais").value;
      var departamento = wrap.querySelector("#f_departamento").value;
      var bogota = esBogota(pais, departamento);
      wrap.querySelector("#municipio-field").style.display = bogota ? "none" : "";
      wrap.querySelector("#localidad-field").style.display = bogota ? "" : "none";
      var esOtro = !bogota && wrap.querySelector("#f_municipio").value === OTRO_MUNICIPIO;
      wrap.querySelector("#municipio-otro-field").style.display = esOtro ? "" : "none";
    }
    // Al cambiar el departamento/estado/provincia, la lista de municipios
    // disponibles cambia por completo — siempre arranca sin ninguno
    // seleccionado a mano (nunca arrastra el municipio del departamento
    // anterior, que ya no aplica).
    function onDepartamentoChange() {
      var pais = wrap.querySelector("#f_pais").value;
      var departamento = wrap.querySelector("#f_departamento").value;
      wrap.querySelector("#f_municipio").innerHTML = munOptions(pais, departamento, null);
      actualizarVisibilidadUbicacion();
    }
    wrap.querySelector("#f_departamento").addEventListener("change", onDepartamentoChange);
    wrap.querySelector("#f_municipio").addEventListener("change", actualizarVisibilidadUbicacion);
    // Arranca con la visibilidad correcta según los datos ya guardados del
    // paciente (ej. al editar uno que ya vivía en Bogotá).
    actualizarVisibilidadUbicacion();

    // Con "Un solo campo" (ver dividirNombreCompleto() más arriba), se le
    // muestra a quien registra CÓMO quedó dividido el nombre apenas
    // termina de escribirlo — así puede corregirlo ahí mismo (ej.
    // agregando una coma mental: "escribe dos palabras más") si la
    // separación automática no da lo que esperaba, antes de guardar.
    if (ingresoNombreCompleto) {
      var inpNombreCompleto = wrap.querySelector("#f_nombreCompleto");
      var previewNombre = wrap.querySelector("#pac-nombre-preview");
      function actualizarPreviewNombre() {
        var partes = dividirNombreCompleto(inpNombreCompleto.value);
        if (!partes.primerNombre) { previewNombre.textContent = ""; return; }
        if (!partes.primerApellido) { previewNombre.textContent = "Escribe también el apellido — por ahora solo se reconoce el nombre \"" + partes.primerNombre + "\"."; previewNombre.style.color = "var(--danger, #b91c1c)"; return; }
        previewNombre.style.color = "";
        previewNombre.innerHTML = "Se guardará como — Nombre: <b>" + U.esc([partes.primerNombre, partes.segundoNombre].filter(Boolean).join(" ")) +
          "</b> · Apellidos: <b>" + U.esc([partes.primerApellido, partes.segundoApellido].filter(Boolean).join(" ")) + "</b>";
      }
      inpNombreCompleto.addEventListener("input", actualizarPreviewNombre);
      actualizarPreviewNombre();
    }

    // Venezuela, Tipo de Documento "Documento de Identidad (Menor)" (ver
    // TIPOS_DOCUMENTO.VE en catalog.js): pensado para un paciente menor de
    // edad, cuyo número casi nunca se conoce de memoria al tomar la
    // muestra — con este tipo elegido, el Número de Documento deja de ser
    // obligatorio. Ningún otro país ni ningún otro tipo de documento de
    // Venezuela (Cédula/Pasaporte/RIF) se ve afectado; siguen exigiendo su
    // número exactamente como siempre. Se revisa en vivo (país, tipo de
    // documento, y en modo Animal el documento es del dueño, nunca opcional).
    function actualizarRequeridoDocumento() {
      var pais = wrap.querySelector("#f_pais").value;
      var tipoDoc = wrap.querySelector("#f_tipoDocumento").value;
      var elTipoPaciente = wrap.querySelector("#f_tipoPaciente");
      var animal = veterinariaOn && elTipoPaciente && elTipoPaciente.value === "animal";
      var opcionalVE = !animal && pais === "VE" && tipoDoc === "DI";
      wrap.querySelector("#f_numeroDocumento").required = !opcionalVE;
      wrap.querySelector("#lbl-numeroDocumento").textContent = animal
        ? "Número de Documento del Dueño *"
        : opcionalVE ? "Número de Documento (opcional)" : "Número de Documento *";
    }
    wrap.querySelector("#f_tipoDocumento").addEventListener("change", actualizarRequeridoDocumento);

    function refreshDependentSelects() {
      var pais = wrap.querySelector("#f_pais").value;
      wrap.querySelector("#f_tipoDocumento").innerHTML = docOptions(pais, patient.tipoDocumento);
      wrap.querySelector("#f_acudienteTipoDocumento").innerHTML = docOptions(pais, patient.acudiente && patient.acudiente.tipoDocumento);
      wrap.querySelector("#f_tipoAfiliacion").innerHTML = afilOptions(pais, patient.tipoAfiliacion);
      wrap.querySelector("#co-rips-fields").style.display = pais === "CO" ? "grid" : "none";
      // La EPS es una figura exclusivamente colombiana — para pacientes de
      // otros países ni se pide ni se guarda, para no confundir con un
      // concepto que no aplica ahí.
      var epsField = wrap.querySelector("#eps-field");
      epsField.style.display = pais === "CO" ? "block" : "none";
      if (pais !== "CO") wrap.querySelector("#f_eps").value = "";
      // El departamento/estado/provincia y su etiqueta también dependen del
      // país — arranca siempre desde el primero de la lista del país recién
      // elegido, y de ahí se recalcula el municipio en cascada.
      wrap.querySelector("#lbl-departamento").textContent = C.DIVISION_ADMINISTRATIVA_LABEL[pais];
      wrap.querySelector("#lbl-municipio").textContent = C.SUBDIVISION_LABEL[pais];
      wrap.querySelector("#f_departamento").innerHTML = depOptions(pais, depsDe(pais)[0]);
      onDepartamentoChange();
      // Si todavía no se ha escrito ningún número de celular, el indicativo
      // se actualiza al del país recién elegido — pero nunca toca un
      // indicativo que la persona ya cambió a mano (ej. para un paciente
      // extranjero), ni un número que ya empezó a digitar.
      if (!isEdit) {
        var celInput = wrap.querySelector("#f_celular");
        if (celInput && !celInput.value.trim()) {
          var celCod = wrap.querySelector("#f_celular_cod");
          if (celCod) celCod.value = U.indicativoPais(pais);
        }
      }
      actualizarRequeridoDocumento();
    }
    wrap.querySelector("#f_pais").addEventListener("change", refreshDependentSelects);

    // Muestra la sección del acudiente apenas la fecha de nacimiento o la
    // edad aproximada que se va escribiendo indiquen un menor de edad — se
    // revisa en vivo (no solo al abrir el formulario) para que, si estaban
    // registrando a un adulto y corrigen la fecha de nacimiento, el campo
    // aparezca sin tener que cerrar y volver a abrir el formulario.
    function actualizarVisibilidadAcudiente() {
      var esMenor = C.esMenorDeEdad({
        fechaNacimiento: wrap.querySelector("#f_fechaNacimiento").value,
        edadAnios: wrap.querySelector("#f_edadAnios").value
      });
      wrap.querySelector("#pac-acudiente-fieldset").style.display = esMenor ? "" : "none";
      var elAlertaMenor = wrap.querySelector("#pac-nombres-alerta-menor");
      if (elAlertaMenor) elAlertaMenor.style.display = esMenor ? "" : "none";
    }
    wrap.querySelector("#f_fechaNacimiento").addEventListener("input", actualizarVisibilidadAcudiente);
    wrap.querySelector("#f_edadAnios").addEventListener("input", actualizarVisibilidadAcudiente);
    actualizarVisibilidadAcudiente();
    // Facturar a Tercero: independiente de la edad, solo se despliega la
    // caja de detalle si el checkbox está marcado — colapsada por defecto
    // para no distraer al que llena el formulario sin necesitarla.
    (function () {
      var chk = wrap.querySelector("#f_facturarTerceroActivo"), box = wrap.querySelector("#pac-tercero-box");
      function actualizar() { box.style.display = chk.checked ? "" : "none"; }
      chk.addEventListener("change", actualizar);
      actualizar();
    })();
    // Se llama al final, ya con todo lo demás wireado — en modo Animal
    // vuelve a ocultar el Acudiente (sin importar la edad) y aplica las
    // demás etiquetas/campos propios de ese modo.
    actualizarVisibilidadTipoPaciente();

    // La edad se calcula automáticamente a partir de la fecha de nacimiento
    // en cuanto se digita o cambia — así el usuario no tiene que calcularla
    // ni llenar el campo de "edad aproximada" si ya tiene la fecha.
    function actualizarEdadCalculada() {
      var fecha = wrap.querySelector("#f_fechaNacimiento").value;
      wrap.querySelector("#pac-edad-calculada").textContent = fecha ? U.calcEdad(fecha) : "";
    }
    wrap.querySelector("#f_fechaNacimiento").addEventListener("input", actualizarEdadCalculada);

    // Si el paciente ya asistió antes, no hace falta volver a digitar todo:
    // al escribir un número de documento que ya existe en este laboratorio,
    // se precargan sus datos y, al guardar, se actualiza ese mismo registro
    // en vez de crear uno duplicado. Solo aplica en "Nuevo Paciente" — al
    // editar uno ya abierto, esto no se activa.
    var pacienteExistenteId = null;
    function buscarPacienteExistente() {
      if (isEdit) return;
      // Para un paciente Animal, el documento es el del DUEÑO y es normal
      // que se repita entre varias mascotas suyas — nunca se auto-detecta
      // como "ya existe" (eso terminaría sobrescribiendo una mascota
      // distinta con el mismo dueño, en vez de registrar una nueva).
      if (wrap.querySelector("#f_tipoPaciente").value === "animal") { pacienteExistenteId = null; wrap.querySelector("#pac-existente-banner").classList.add("hidden"); return; }
      var tipoDoc = wrap.querySelector("#f_tipoDocumento").value;
      var numDoc = wrap.querySelector("#f_numeroDocumento").value.trim();
      var banner = wrap.querySelector("#pac-existente-banner");
      if (!numDoc) { pacienteExistenteId = null; banner.classList.add("hidden"); return; }
      var encontrado = S.listPatients(session.tenantId).filter(function (p) { return p.numeroDocumento === numDoc && p.tipoDocumento === tipoDoc && p.tipoPaciente !== "animal"; })[0];
      if (!encontrado) { pacienteExistenteId = null; banner.classList.add("hidden"); return; }
      pacienteExistenteId = encontrado.id;
      var campos = ["pais", "tipoDocumento", "fechaNacimiento", "edadAnios", "sexo", "primerNombre", "segundoNombre", "primerApellido", "segundoApellido",
        "direccion", "telefono", "email", "tipoAfiliacion", "eps", "medicoRemitente", "procedencia", "ocupacion",
        "observaciones", "zonaResidencial", "codigoMunicipioDane"];
      campos.forEach(function (c) {
        var el = wrap.querySelector("#f_" + c);
        if (el && encontrado[c] != null) el.value = encontrado[c];
      });
      // Con "Un solo campo" los 4 campos de arriba no existen en este
      // formulario (ver fieldset "Nombres") — se precarga en cambio el
      // nombre completo reconstruido, y se refresca su vista previa.
      var inpNombreCompletoExistente = wrap.querySelector("#f_nombreCompleto");
      if (inpNombreCompletoExistente) {
        inpNombreCompletoExistente.value = U.nombreCompleto(encontrado);
        inpNombreCompletoExistente.dispatchEvent(new Event("input"));
      }
      // El celular es un campo compuesto (indicativo + número, ver
      // U.telefonoInputHtml) — no un solo <input>, así que se separa antes
      // de precargarlo.
      var celPrevio = U.parsearTelefono(encontrado.celular, encontrado.pais || wrap.querySelector("#f_pais").value);
      var celCodPrevio = wrap.querySelector("#f_celular_cod");
      var celInputPrevio = wrap.querySelector("#f_celular");
      if (celCodPrevio) celCodPrevio.value = celPrevio.codigo;
      if (celInputPrevio) celInputPrevio.value = celPrevio.local;
      // Datos del acudiente (ver fieldset "Padre, Madre o Acudiente") —
      // también se precargan si ya los tenía guardados de una visita
      // anterior, con el mismo cuidado del teléfono compuesto.
      var acudientePrevio = encontrado.acudiente || {};
      var acuTelPrevio = U.parsearTelefono(acudientePrevio.telefono, encontrado.pais || wrap.querySelector("#f_pais").value);
      var acuCodPrevio = wrap.querySelector("#f_acudienteTelefono_cod");
      var acuInputPrevio = wrap.querySelector("#f_acudienteTelefono");
      if (acuCodPrevio) acuCodPrevio.value = acuTelPrevio.codigo;
      if (acuInputPrevio) acuInputPrevio.value = acuTelPrevio.local;
      [["acudienteParentesco", "parentesco"], ["acudienteNombre", "nombre"], ["acudienteNumeroDocumento", "numeroDocumento"], ["acudienteDireccion", "direccion"]].forEach(function (par) {
        var el = wrap.querySelector("#f_" + par[0]);
        if (el && acudientePrevio[par[1]] != null) el.value = acudientePrevio[par[1]];
      });
      // Facturar a Tercero: si el paciente encontrado ya lo tenía
      // configurado de una visita anterior, se precarga igual que el
      // acudiente de arriba (y se despliega la caja de detalle).
      var terceroPrevio = encontrado.facturarTercero || {};
      var terTelPrevio = U.parsearTelefono(terceroPrevio.telefono, encontrado.pais || wrap.querySelector("#f_pais").value);
      var terCodPrevio = wrap.querySelector("#f_terceroTelefono_cod");
      var terInputPrevio = wrap.querySelector("#f_terceroTelefono");
      if (terCodPrevio) terCodPrevio.value = terTelPrevio.codigo;
      if (terInputPrevio) terInputPrevio.value = terTelPrevio.local;
      [["terceroTipo", "tipo"], ["terceroNombre", "nombre"], ["terceroTipoDocumento", "tipoDocumento"], ["terceroNumeroDocumento", "numeroDocumento"], ["terceroDireccion", "direccion"]].forEach(function (par) {
        var el = wrap.querySelector("#f_" + par[0]);
        if (el && terceroPrevio[par[1]] != null) el.value = terceroPrevio[par[1]];
      });
      var chkTerceroPrevio = wrap.querySelector("#f_facturarTerceroActivo");
      if (chkTerceroPrevio && encontrado.facturarTerceroActivo) {
        chkTerceroPrevio.checked = true;
        chkTerceroPrevio.dispatchEvent(new Event("change"));
      }
      // La toma de muestra es un evento nuevo cada vez que el paciente
      // vuelve, así que aquí NO se precarga el auxiliar de su registro
      // anterior — se deja en el valor por defecto (quien tiene la sesión
      // abierta ahora mismo).
      refreshDependentSelects();
      wrap.querySelector("#f_tipoDocumento").value = tipoDoc;
      var acuTipoDocPrevio = wrap.querySelector("#f_acudienteTipoDocumento");
      if (acuTipoDocPrevio && acudientePrevio.tipoDocumento) acuTipoDocPrevio.value = acudientePrevio.tipoDocumento;
      actualizarVisibilidadAcudiente();
      wrap.querySelector("#f_tipoAfiliacion").value = encontrado.tipoAfiliacion || "";
      // Departamento/municipio/localidad se recargan en cascada para el
      // país ya elegido — si el paciente es de antes de que este campo
      // existiera (solo tiene "ciudad" en texto libre, sin departamento),
      // se conserva ese texto en "Otro" en vez de perderlo silenciosamente.
      var paisEncontrado = wrap.querySelector("#f_pais").value;
      var depEncontrado = encontrado.departamento || wrap.querySelector("#f_departamento").value;
      wrap.querySelector("#f_departamento").value = depEncontrado;
      wrap.querySelector("#f_municipio").innerHTML = munOptions(paisEncontrado, depEncontrado, encontrado.ciudad || "");
      actualizarVisibilidadUbicacion();
      if (wrap.querySelector("#f_municipio").value === OTRO_MUNICIPIO && encontrado.ciudad) {
        wrap.querySelector("#f_municipio_otro").value = encontrado.ciudad;
      }
      var localidadSel = wrap.querySelector("#f_localidad");
      if (localidadSel && encontrado.localidad) localidadSel.value = encontrado.localidad;
      banner.classList.remove("hidden");
      banner.innerHTML = "✅ <b>" + U.esc(U.nombreCompleto(encontrado)) + "</b> ya está registrado(a) — se cargaron sus datos. Si guardas, se actualiza este mismo registro (no se crea uno duplicado). Revisa que sea la misma persona antes de guardar.";
    }
    wrap.querySelector("#f_numeroDocumento").addEventListener("blur", buscarPacienteExistente);
    wrap.querySelector("#f_tipoDocumento").addEventListener("change", buscarPacienteExistente);

    wrap.querySelector("#pac-form").addEventListener("submit", function (e) {
      e.preventDefault();
      var g = function (id) { return wrap.querySelector("#f_" + id).value.trim(); };
      // El municipio puede venir de la lista o, si eligieron "Otro
      // (escribir)", del campo de texto libre de al lado. La localidad solo
      // aplica (y solo se guarda) para pacientes de Bogotá D.C.
      var departamento = g("departamento");
      var esBogotaSel = esBogota(g("pais"), departamento);
      var municipioSel = wrap.querySelector("#f_municipio").value;
      var ciudad = municipioSel === OTRO_MUNICIPIO ? g("municipio_otro") : municipioSel;
      // El dato guardado (primerNombre/segundoNombre/primerApellido/
      // segundoApellido) es siempre el mismo, sin importar cuál de los dos
      // modos de captura eligió el laboratorio (ver dividirNombreCompleto
      // y tenant.ingresoNombrePaciente más arriba).
      var esAnimal = g("tipoPaciente") === "animal";
      var nombrePartes = esAnimal
        ? { primerNombre: g("nombreMascota"), segundoNombre: "", primerApellido: "", segundoApellido: "" }
        : ingresoNombreCompleto
          ? dividirNombreCompleto(g("nombreCompleto"))
          : { primerNombre: g("primerNombre"), segundoNombre: g("segundoNombre"), primerApellido: g("primerApellido"), segundoApellido: g("segundoApellido") };
      var data = {
        tenantId: session.tenantId, pais: g("pais"), tipoDocumento: g("tipoDocumento"), numeroDocumento: g("numeroDocumento"),
        tipoPaciente: esAnimal ? "animal" : "humano",
        primerNombre: nombrePartes.primerNombre, segundoNombre: nombrePartes.segundoNombre, primerApellido: nombrePartes.primerApellido, segundoApellido: nombrePartes.segundoApellido,
        fechaNacimiento: g("fechaNacimiento"), edadAnios: g("edadAnios"), sexo: g("sexo"), direccion: g("direccion"),
        departamento: departamento, ciudad: ciudad, localidad: esBogotaSel ? g("localidad") : "", telefono: g("telefono"),
        celular: U.leerTelefonoCompuesto(wrap, "celular"), email: g("email"), tipoAfiliacion: g("tipoAfiliacion"), eps: g("eps"), medicoRemitente: g("medicoRemitente"),
        procedencia: g("procedencia"), ocupacion: g("ocupacion"), observaciones: g("observaciones"),
        zonaResidencial: g("zonaResidencial"), codigoMunicipioDane: g("codigoMunicipioDane"), auxiliarTomaMuestra: g("auxiliarTomaMuestra"),
        // Solo tiene sentido para un paciente menor de edad (ver
        // esMenorDeEdad/el fieldset "Padre, Madre o Acudiente" más arriba) —
        // se guarda igual aunque quede vacío (un adulto simplemente nunca lo
        // llena), para no tener que revisar la edad en cada lectura.
        acudiente: esAnimal ? {} : {
          parentesco: g("acudienteParentesco"), nombre: g("acudienteNombre"),
          tipoDocumento: g("acudienteTipoDocumento"), numeroDocumento: g("acudienteNumeroDocumento"),
          telefono: U.leerTelefonoCompuesto(wrap, "acudienteTelefono"), direccion: g("acudienteDireccion")
        },
        // Paciente Animal (ver Configuración → Veterinaria): especie/raza
        // de la mascota y los datos del dueño/responsable, que es a quien
        // identifica tipoDocumento/numeroDocumento de arriba.
        especie: esAnimal ? g("especie") : "", raza: esAnimal ? g("raza") : "", colorSenas: esAnimal ? g("colorSenas") : "",
        dueno: esAnimal ? {
          nombre: g("duenoNombre"), telefono: U.leerTelefonoCompuesto(wrap, "duenoTelefono"), direccion: g("duenoDireccion")
        } : {},
        // Facturar a Tercero (ver fieldset "🧾 Facturar a Nombre de un
        // Tercero" más arriba): a diferencia de "acudiente", esto aplica a
        // CUALQUIER paciente (no solo menores) y es 100% opt-in — se guarda
        // igual aunque quede vacío, pero solo se usa en la factura si
        // facturarTerceroActivo quedó en true (ver C.responsableFacturacion
        // en catalog.js, que decide la prioridad entre este y acudiente).
        facturarTerceroActivo: wrap.querySelector("#f_facturarTerceroActivo").checked,
        facturarTercero: {
          tipo: g("terceroTipo"), nombre: g("terceroNombre"),
          tipoDocumento: g("terceroTipoDocumento"), numeroDocumento: g("terceroNumeroDocumento"),
          telefono: U.leerTelefonoCompuesto(wrap, "terceroTelefono"), direccion: g("terceroDireccion")
        }
      };
      // Venezuela, "Documento de Identidad (Menor)" (ver
      // actualizarRequeridoDocumento más arriba): único caso donde el
      // Número de Documento del paciente puede quedar vacío — el resto de
      // países y tipos de documento lo siguen exigiendo como siempre.
      var numeroDocumentoOpcional = !esAnimal && data.pais === "VE" && data.tipoDocumento === "DI";
      if ((!data.numeroDocumento && !numeroDocumentoOpcional) || !data.primerNombre || (!esAnimal && !data.primerApellido)) {
        U.toast(esAnimal ? "Completa el documento del dueño y el nombre de la mascota." : ingresoNombreCompleto ? "Completa el documento y escribe al menos el nombre y el apellido del paciente." : "Completa los campos obligatorios: documento, primer nombre y primer apellido.", "error");
        return;
      }
      if (esAnimal && !data.dueno.nombre) {
        U.toast("Completa el nombre del dueño/responsable.", "error");
        return;
      }
      if (!esAnimal && !data.fechaNacimiento && !data.edadAnios) {
        U.toast("Ingresa la fecha de nacimiento o, si no se conoce, al menos la edad aproximada del paciente.", "error");
        return;
      }
      // Advertencia suave (no bloquea el guardado): sin los datos del
      // acudiente, la factura de este paciente saldría a su propio nombre,
      // que es justo lo que no se puede hacer con un menor de edad. No
      // aplica a un paciente Animal (factura siempre al dueño).
      if (!esAnimal && C.esMenorDeEdad(data) && !data.acudiente.nombre && !confirm("Este paciente es menor de edad y no completaste los datos del padre/madre/acudiente — si no se registran, la factura saldría a nombre del paciente (que no se le puede facturar directamente). ¿Guardar de todas formas sin esos datos?")) return;
      if (data.facturarTerceroActivo && !data.facturarTercero.nombre) {
        U.toast("Activaste 'Facturar a Nombre de un Tercero' pero no escribiste el nombre del tercero.", "error");
        return;
      }
      if (isEdit || pacienteExistenteId) {
        var idAActualizar = isEdit ? patient.id : pacienteExistenteId;
        S.updatePatient(idAActualizar, data);
        S.addAudit(session.tenantId, session.nombre, session.rol, "UPDATE_PATIENT", "paciente", idAActualizar, "Actualizó datos del paciente " + U.nombreCompleto(data));
        U.toast(pacienteExistenteId && !isEdit ? "Ya estaba registrado(a) — se actualizaron sus datos." : "Paciente actualizado.", "success");
        U.closeModal(wrap);
        onSaved(S.getPatient(idAActualizar));
      } else {
        var created = S.createPatient(Object.assign(data, { creadoPor: session.username }));
        S.addAudit(session.tenantId, session.nombre, session.rol, "CREATE_PATIENT", "paciente", created.id, "Registró al paciente " + U.nombreCompleto(data));
        U.toast("Paciente registrado.", "success");
        U.closeModal(wrap);
        onSaved(created);
        if (created.email) ofrecerCorreoRegistro(created);
      }
    });
  }
  window.BIO_openPatientForm = openPatientForm;

  function ofrecerCorreoRegistro(patient) {
    var session = BIO_AUTH.getSession();
    var tenant = BIO_AUTH.currentTenant();
    var asunto = "Confirmación de Registro — " + tenant.nombre;
    var cuerpo =
      "Estimado(a) " + U.nombreCompleto(patient) + ",\n\n" +
      "Le confirmamos que su registro en " + tenant.nombre + " se realizó exitosamente el " + U.fmtFechaCorta(patient.creadoEn) + ".\n\n" +
      "Datos registrados:\n" +
      "- Documento: " + patient.tipoDocumento + " " + patient.numeroDocumento + "\n" +
      (patient.pais === "CO" ? "- EPS / Asegurador: " + (patient.eps || "Particular") + "\n" : "") +
      "- Médico remitente: " + (patient.medicoRemitente || "—") + "\n\n" +
      "Si su información es correcta, no necesita hacer nada más. Si detecta algún error, por favor respóndanos a este correo o comuníquese con nosotros.\n\n" +
      "Gracias por confiar en " + tenant.nombre + " para el cuidado de su salud.\n\n" +
      "Atentamente,\n" + tenant.nombre + "\n" +
      (tenant.direccion || "") + (tenant.telefonos ? " · " + tenant.telefonos : "") + "\n" +
      (tenant.email || "") + (tenant.sitioWeb ? " · " + tenant.sitioWeb : "");

    var wrap = U.openModal(
      '<h3 class="modal-title">' + U.icon("send") + " Enviar Correo de Confirmación de Registro</h3>" +
      '<p class="text-muted">Elige con qué correo enviar este mensaje profesional ya redactado para <b>' + U.esc(patient.email) + "</b>, confirmando el registro de " + U.esc(U.nombreCompleto(patient)) + " en " + U.esc(tenant.nombre) + ".</p>" +
      '<div class="card" style="background:var(--surface-2);box-shadow:none;font-size:12.5px;white-space:pre-wrap;max-height:260px;overflow-y:auto">' + U.esc(cuerpo) + "</div>" +
      U.emailProviderButtonsHtml("regmail") +
      '<div class="flex gap-2 justify-between" style="margin-top:14px">' +
      '<button class="btn btn-ghost" data-modal-close>Omitir</button>' +
      "</div>",
      { lg: true }
    );
    U.wireEmailProviderButtons(wrap, "regmail", patient.email, asunto, cuerpo);
    wrap.querySelectorAll('[id^="regmail-"]').forEach(function (btn) {
      btn.addEventListener("click", function () {
        S.addAudit(session.tenantId, session.nombre, session.rol, "SEND_REGISTRATION_EMAIL", "paciente", patient.id, "Envió correo de confirmación de registro a " + patient.email + ".");
        U.toast("Correo abierto para enviar la confirmación.", "success");
        U.closeModal(wrap);
      });
    });
  }

  function inp(id, label, value, required, type) {
    return '<div class="field"><label>' + label + (required ? ' *' : '') + '</label><input id="f_' + id + '" type="' + (type || "text") + '" value="' + U.esc(value || "") + '" ' + (type === "number" ? 'step="any"' : "") + " " + (required ? "required" : "") + "/></div>";
  }
  function sel(id, label, optionsHtml) {
    return '<div class="field"><label>' + label + '</label><select id="f_' + id + '">' + optionsHtml + "</select></div>";
  }
  window.BIO_formHelpers = { inp: inp, sel: sel };
})();
