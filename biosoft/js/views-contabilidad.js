/* BIOsoft — Vista: Módulo Contable (función premium — ver tenant.
   moduloContableAutorizado, router.js y views-admin.js -> abrirEditarPlan).
   Plan de Cuentas, Libro Diario (asientos manuales + el "Gasto Rápido"),
   Libro Mayor, Balance de Comprobación, Estado de Resultados y Balance
   General — todos calculados en vivo por BIO_CONTABILIDAD a partir de lo
   que ya guardó S.contabilidad (store.js). Los ingresos reales (Caja,
   Agregar Abono, Cartera->Pago de Convenio) ya llegan solos como asientos
   "ingreso_automatico" — aquí el administrador/contador solo necesita
   registrar gastos y demás movimientos. */
(function () {
  "use strict";
  window.BIO_VIEWS = window.BIO_VIEWS || {};
  var U = BIO_UI, S = BIO_STORE, C = BIO_CATALOG, K = BIO_CONTABILIDAD, F = window.BIO_formHelpers;

  // "$" es ambiguo en un laboratorio de Venezuela (que a diario maneja
  // bolívares, dólares y a veces pesos colombianos a la vez) — con el
  // código de la moneda base del laboratorio al lado (Bs/USD/COP, ver
  // fmtMonedaBase en catalog.js) no hay forma de confundirse. Colombia/
  // Ecuador/México se siguen viendo exactamente igual que siempre.
  function fmtMoneda(n) {
    return C.fmtMonedaBase(BIO_AUTH.currentTenant(), n);
  }
  function fmtFechaCorta(iso) {
    if (!iso) return "—";
    return new Date((iso || "").slice(0, 10) + "T12:00:00").toLocaleDateString("es-CO", { year: "numeric", month: "short", day: "numeric" });
  }
  function hoyISO() { return new Date().toISOString().slice(0, 10); }
  function primerDiaMes() { var d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-01"; }
  function primerDiaAnio() { return new Date().getFullYear() + "-01-01"; }
  function kpi(value, label, color) {
    return '<div class="kpi"><div class="kpi-value"' + (color ? ' style="color:' + color + '"' : "") + '>' + value + '</div><div class="kpi-label">' + label + '</div></div>';
  }

  // --------------------------------------------------------------------
  // Pantalla de "no autorizado" — no debería poder llegarse aquí nunca
  // (router.js ya bloquea la ruta), pero se deja como última línea de
  // defensa con el mismo mensaje y CTA de WhatsApp que el candado del menú.
  // --------------------------------------------------------------------
  function renderNoAutorizado(root, tenant) {
    var msg = "Hola 👋 soy de " + (tenant && tenant.nombre ? tenant.nombre : "mi laboratorio") + " y quiero activar el Módulo Contable. ¿Me cuentan cómo lo contrato?";
    root.innerHTML =
      '<div class="card" style="max-width:560px;margin:0 auto;text-align:center">' +
      '<div style="font-size:34px;margin-bottom:6px">🔒</div>' +
      '<h3 style="margin:0 0 8px">Módulo Contable — función premium</h3>' +
      '<p class="text-muted" style="margin:0 0 16px">Este laboratorio todavía no tiene el Módulo Contable autorizado. Escríbenos para activarlo.</p>' +
      '<a class="btn btn-whatsapp" href="https://wa.me/573505457420?text=' + encodeURIComponent(msg) + '" target="_blank" rel="noopener">' + U.icon("send") + " Quiero activarlo</a>" +
      "</div>";
  }

  window.BIO_VIEWS.contabilidad = function (root) {
    var session = BIO_AUTH.getSession();
    var tenant = BIO_AUTH.currentTenant();
    if (!tenant || !tenant.moduloContableAutorizado || !K.paisTieneContabilidad(tenant.pais)) { renderNoAutorizado(root, tenant); return; }

    var vista = "resumen"; // resumen | diario | plan | mayor | comprobacion | resultados | balance
    var cuentas = [], asientos = [];
    var rangoDesde = primerDiaMes(), rangoHasta = hoyISO();
    var mayorCuentaSel = "", mayorDesde = primerDiaMes(), mayorHasta = hoyISO();
    var bgFechaCorte = hoyISO();

    function cargar() {
      cuentas = S.contabilidad.listCuentas(tenant.id);
      // Igual que Productividad Mensual y el resto de reportes (ver
      // views-reports.js): solo se filtran los ASIENTOS por la sede en uso
      // ahora mismo (ver BIO_AUTH.sedeEnUso/filtrarPorSedeActual) — el Plan
      // de Cuentas sigue siendo uno solo para todo el laboratorio, nunca se
      // duplica por sede. Un asiento sin sedeId (ej. un cobro de convenio
      // que abarcó varias sedes a la vez) solo aparece viendo "Todas las
      // sedes", nunca se cuela en una sede puntual.
      asientos = BIO_AUTH.filtrarPorSedeActual(S.contabilidad.listAsientos(tenant.id));
    }
    function cuentasActivas() { return cuentas.filter(function (c) { return c.activa !== false; }); }
    function cuentaPorCodigo(codigo) { return cuentas.filter(function (c) { return c.codigo === codigo; })[0]; }
    function opcionesCuentas(filtroTipos) {
      return cuentasActivas().filter(function (c) { return !filtroTipos || filtroTipos.indexOf(c.tipo) !== -1; })
        .map(function (c) { return '<option value="' + c.codigo + '">' + c.codigo + " — " + U.esc(c.nombre) + "</option>"; }).join("");
    }

    // Mismo selector y mismas clases CSS que el del Panel Principal (ver
    // selectorSedeHtml en views-dashboard-patients.js) — es la MISMA
    // preferencia global (BIO_AUTH.setSedeVistaAdmin), así que cambiarla
    // aquí también cambia lo que se ve en el resto de BIOsoft, y viceversa.
    // Se repite el selector en esta pantalla para que el administrador/
    // contador no tenga que ir hasta el Panel Principal solo para alternar
    // entre sedes mientras revisa la contabilidad.
    function selectorSedeContabilidadHtml() {
      if (!(tenant.multisede && BIO_AUTH.puedeElegirVistaSede(session))) return "";
      var sedes = C.sedesEfectivas(tenant).filter(function (s) { return s.activa !== false; });
      if (!sedes.length) return "";
      var vistaSede = BIO_AUTH.sedeVistaAdmin();
      var nombreVista = vistaSede ? (C.sedeNombre(tenant, vistaSede) || "Sede desconocida") : "Todas las sedes";
      return '<div class="selector-sede-banner">' +
        '<div class="selector-sede-info"><span class="selector-sede-icono">🏢</span>' +
        '<div><div class="selector-sede-label">Viendo ahora</div>' +
        '<div class="selector-sede-actual">' + U.esc(nombreVista) + "</div></div></div>" +
        '<select id="selector-sede-contabilidad" class="selector-sede-select" title="Elegir qué sede ver en todo BIOsoft">' +
        '<option value="">🔗 Todas las sedes (consolidado)</option>' +
        sedes.map(function (s) { return '<option value="' + s.id + '" ' + (s.id === vistaSede ? "selected" : "") + ">" + U.esc(s.nombre) + "</option>"; }).join("") +
        "</select></div>";
    }

    function tabsHtml() {
      var tabs = [
        ["resumen", "📊 Resumen"], ["diario", "🧾 Libro Diario"], ["plan", "📘 Plan de Cuentas"],
        ["mayor", "📒 Libro Mayor"], ["comprobacion", "⚖️ Balance de Comprobación"],
        ["resultados", "📈 Estado de Resultados"], ["balance", "🏦 Balance General"]
      ];
      return '<div class="tabs" style="margin-bottom:16px">' + tabs.map(function (t) {
        return '<button type="button" class="' + (vista === t[0] ? "active" : "") + '" data-vista="' + t[0] + '">' + t[1] + "</button>";
      }).join("") + "</div>";
    }

    // ------------------------------------------------------------------
    // RESUMEN — lo primero que ve el administrador/contador al entrar:
    // 4 cifras clave del mes en curso y los atajos más usados, sin tener
    // que entender todavía qué es un Libro Mayor o un Balance.
    // ------------------------------------------------------------------
    function buildResumenHtml() {
      var mayorMes = K.calcularLibroMayor(cuentas, asientos, primerDiaMes(), hoyISO());
      var er = K.calcularEstadoResultados(mayorMes);
      var cashea = mayorMes.filter(function (f) { return f.cuenta.codigo === "1307"; })[0];
      var clientes = mayorMes.filter(function (f) { return f.cuenta.codigo === "1305"; })[0];
      var convenios = mayorMes.filter(function (f) { return f.cuenta.codigo === "1306"; })[0];
      var mayorTodo = K.calcularLibroMayor(cuentas, asientos, "", hoyISO());
      var casheaTodo = mayorTodo.filter(function (f) { return f.cuenta.codigo === "1307"; })[0];
      var clientesTodo = mayorTodo.filter(function (f) { return f.cuenta.codigo === "1305"; })[0];
      var conveniosTodo = mayorTodo.filter(function (f) { return f.cuenta.codigo === "1306"; })[0];
      return '<div class="card">' +
        '<div class="card-header"><h3 class="card-title">Este mes (' + fmtFechaCorta(primerDiaMes()) + " — " + fmtFechaCorta(hoyISO()) + ")</h3></div>" +
        '<div class="flex gap-2 wrap" style="margin-bottom:6px">' +
        kpi(fmtMoneda(er.ingresos.total), "Ingresos del mes", "#0b8a4a") +
        kpi(fmtMoneda(er.costos.total + er.gastos.total), "Costos y Gastos del mes", "#d64545") +
        kpi(fmtMoneda(er.utilidadNeta), "Utilidad del mes", er.utilidadNeta >= 0 ? "#0b8a4a" : "#d64545") +
        "</div></div>" +
        '<div class="card">' +
        '<div class="card-header"><h3 class="card-title">Por cobrar, a hoy</h3></div>' +
        '<p class="text-muted" style="margin-top:0">Lo que todavía no ha entrado en efectivo/transferencia — ya se reconoció como ingreso, pero sigue pendiente de cobrar.</p>' +
        '<div class="flex gap-2 wrap">' +
        kpi(fmtMoneda(clientesTodo ? clientesTodo.saldoFinal : 0), "Clientes particulares") +
        kpi(fmtMoneda(conveniosTodo ? conveniosTodo.saldoFinal : 0), "Convenios y Aliados") +
        kpi(fmtMoneda(casheaTodo ? casheaTodo.saldoFinal : 0), "Cashea (pendiente de liquidar)", "#9333ea") +
        "</div></div>" +
        '<div class="card">' +
        '<div class="card-header"><h3 class="card-title">Accesos rápidos</h3></div>' +
        '<div class="flex gap-2 wrap">' +
        '<button type="button" class="btn btn-primary" id="btn-gasto-rapido">' + U.icon("plus") + " Registrar Gasto Rápido</button>" +
        '<button type="button" class="btn btn-outline" id="btn-asiento-manual">' + U.icon("edit") + " Nuevo Asiento Manual</button>" +
        "</div></div>";
    }

    // ------------------------------------------------------------------
    // LIBRO DIARIO — todos los asientos, más recientes primero, con su
    // origen (manual vs. generado solo por un pago real).
    // ------------------------------------------------------------------
    function buildDiarioHtml() {
      var filas = asientos.filter(function (a) { return (a.fecha || "").slice(0, 10) >= rangoDesde && (a.fecha || "").slice(0, 10) <= rangoHasta; });
      return '<div class="card">' +
        '<div class="card-header"><h3 class="card-title">Libro Diario</h3></div>' +
        '<div class="form-grid" style="margin-bottom:10px">' +
        '<div class="field"><label>Desde</label><input type="date" id="dia-desde" value="' + rangoDesde + '"/></div>' +
        '<div class="field"><label>Hasta</label><input type="date" id="dia-hasta" value="' + rangoHasta + '"/></div>' +
        "</div>" +
        '<div class="flex gap-2 wrap" style="margin-bottom:14px">' +
        '<button type="button" class="btn btn-primary btn-sm" id="btn-gasto-rapido-2">' + U.icon("plus") + " Registrar Gasto Rápido</button>" +
        '<button type="button" class="btn btn-outline btn-sm" id="btn-asiento-manual-2">' + U.icon("edit") + " Nuevo Asiento Manual</button>" +
        "</div>" +
        (filas.length ? '<div class="table-wrap"><table><thead><tr><th>N°</th><th>Fecha</th><th>Concepto</th><th>Origen</th><th>Total</th><th></th></tr></thead><tbody>' +
          filas.map(function (a) {
            var total = (a.lineas || []).reduce(function (s, l) { return s + (l.debito || 0); }, 0);
            var origenBadge = a.origen === "manual" ? '<span class="badge badge-rutina">Manual</span>' : '<span class="badge badge-validado">Automático</span>';
            return "<tr><td>" + a.numero + "</td><td>" + fmtFechaCorta(a.fecha) + "</td><td>" + U.esc(a.concepto || "") + "</td><td>" + origenBadge + "</td><td><b>" + fmtMoneda(total) + "</b></td>" +
              '<td><div class="flex gap-2">' +
              '<button type="button" class="btn btn-ghost btn-sm" data-ver-asiento="' + a.id + '" title="Ver detalle">' + U.icon("eye") + "</button>" +
              (a.origen === "manual" ? '<button type="button" class="btn btn-ghost btn-sm" data-borrar-asiento="' + a.id + '" title="Eliminar">' + U.icon("trash") + "</button>" : "") +
              "</div></td></tr>";
          }).join("") + "</tbody></table></div>"
          : '<p class="text-muted">No hay asientos en este periodo.</p>');
    }

    // ------------------------------------------------------------------
    // PLAN DE CUENTAS — todas las cuentas, agrupadas por clase, con
    // edición de nombre y activo/inactivo, más "Agregar Cuenta" libre.
    // ------------------------------------------------------------------
    var NOMBRES_TIPO = { activo: "1 · Activo", pasivo: "2 · Pasivo", patrimonio: "3 · Patrimonio", ingreso: "4 · Ingreso", gasto: "5 · Gasto", costo: "6 · Costo" };
    function buildPlanHtml() {
      var grupos = {};
      cuentas.forEach(function (c) { (grupos[c.tipo] = grupos[c.tipo] || []).push(c); });
      var orden = ["activo", "pasivo", "patrimonio", "ingreso", "gasto", "costo"];
      return '<div class="card">' +
        '<div class="card-header"><h3 class="card-title">Plan de Cuentas</h3><button type="button" class="btn btn-outline btn-sm" id="btn-agregar-cuenta">' + U.icon("plus") + " Agregar Cuenta</button></div>" +
        '<p class="text-muted" style="margin-top:0">Plantilla de referencia para ' + (tenant.pais === "VE" ? "Venezuela" : "Colombia") + ', ajustable a tu gusto — confírmala con tu contador antes de confiar en ella para una decisión oficial.</p>' +
        orden.filter(function (t) { return grupos[t] && grupos[t].length; }).map(function (t) {
          return '<h4 style="margin:14px 0 6px">' + NOMBRES_TIPO[t] + '</h4><div class="table-wrap"><table><thead><tr><th>Código</th><th>Nombre</th><th>Naturaleza</th><th>Estado</th><th></th></tr></thead><tbody>' +
            grupos[t].sort(function (a, b) { return a.codigo.localeCompare(b.codigo); }).map(function (c) {
              return "<tr" + (c.activa === false ? ' style="opacity:.55"' : "") + "><td>" + c.codigo + "</td><td>" + U.esc(c.nombre) + "</td><td>" + (c.naturaleza === "debito" ? "Débito" : "Crédito") + "</td>" +
                "<td>" + (c.activa === false ? '<span class="badge badge-urgente">Inactiva</span>' : '<span class="badge badge-validado">Activa</span>') + "</td>" +
                '<td><button type="button" class="btn btn-ghost btn-sm" data-editar-cuenta="' + c.id + '">' + U.icon("edit") + "</button></td></tr>";
            }).join("") + "</tbody></table></div>";
        }).join("") + "</div>";
    }

    // ------------------------------------------------------------------
    // LIBRO MAYOR — movimiento detallado de UNA cuenta en un periodo.
    // ------------------------------------------------------------------
    function buildMayorHtml() {
      if (!mayorCuentaSel && cuentasActivas().length) mayorCuentaSel = cuentasActivas()[0].codigo;
      var mayor = K.calcularLibroMayor(cuentas, asientos, mayorDesde, mayorHasta);
      var fila = mayor.filter(function (f) { return f.cuenta.codigo === mayorCuentaSel; })[0];
      return '<div class="card">' +
        '<div class="card-header"><h3 class="card-title">Libro Mayor</h3></div>' +
        '<div class="form-grid" style="margin-bottom:12px">' +
        '<div class="field" style="grid-column:span 2"><label>Cuenta</label><select id="mayor-cuenta">' + opcionesCuentas(null).replace('value="' + mayorCuentaSel + '"', 'value="' + mayorCuentaSel + '" selected') + "</select></div>" +
        '<div class="field"><label>Desde</label><input type="date" id="mayor-desde" value="' + mayorDesde + '"/></div>' +
        '<div class="field"><label>Hasta</label><input type="date" id="mayor-hasta" value="' + mayorHasta + '"/></div>' +
        "</div>" +
        (fila ? '<div class="flex gap-2 wrap" style="margin-bottom:14px">' +
          kpi(fmtMoneda(fila.saldoInicial), "Saldo Inicial") + kpi(fmtMoneda(fila.debitos), "Movimiento Débito") +
          kpi(fmtMoneda(fila.creditos), "Movimiento Crédito") + kpi(fmtMoneda(fila.saldoFinal), "Saldo Final", "var(--brand-primary)") +
          "</div>" +
          (fila.movimientos.length ? '<div class="table-wrap"><table><thead><tr><th>Fecha</th><th>N°</th><th>Concepto</th><th>Débito</th><th>Crédito</th></tr></thead><tbody>' +
            fila.movimientos.map(function (m) {
              return "<tr><td>" + fmtFechaCorta(m.fecha) + "</td><td>" + m.numero + "</td><td>" + U.esc(m.concepto || "") + "</td><td>" + (m.debito ? fmtMoneda(m.debito) : "") + "</td><td>" + (m.credito ? fmtMoneda(m.credito) : "") + "</td></tr>";
            }).join("") + "</tbody></table></div>"
            : '<p class="text-muted">Esta cuenta no tiene movimientos en el periodo.</p>')
          : '<p class="text-muted">Agrega cuentas en "Plan de Cuentas" primero.</p>') +
        "</div>";
    }

    // ------------------------------------------------------------------
    // BALANCE DE COMPROBACIÓN
    // ------------------------------------------------------------------
    function buildComprobacionHtml() {
      var mayor = K.calcularLibroMayor(cuentas, asientos, rangoDesde, rangoHasta);
      var bc = K.calcularBalanceComprobacion(mayor);
      return '<div class="card">' +
        '<div class="card-header"><h3 class="card-title">Balance de Comprobación</h3><button type="button" class="btn btn-outline btn-sm" id="btn-pdf-comprobacion">' + U.icon("download") + " PDF</button></div>" +
        '<div class="form-grid" style="margin-bottom:12px">' +
        '<div class="field"><label>Desde</label><input type="date" id="bc-desde" value="' + rangoDesde + '"/></div>' +
        '<div class="field"><label>Hasta</label><input type="date" id="bc-hasta" value="' + rangoHasta + '"/></div>' +
        "</div>" +
        (bc.filas.length ? '<div class="table-wrap"><table><thead><tr><th>Código</th><th>Cuenta</th><th>Saldo Inicial Db</th><th>Saldo Inicial Cr</th><th>Mov. Débito</th><th>Mov. Crédito</th><th>Saldo Final Db</th><th>Saldo Final Cr</th></tr></thead><tbody>' +
          bc.filas.map(function (f) {
            return "<tr><td>" + f.cuenta.codigo + "</td><td>" + U.esc(f.cuenta.nombre) + "</td>" +
              "<td>" + (f.saldoInicial.debito ? fmtMoneda(f.saldoInicial.debito) : "") + "</td><td>" + (f.saldoInicial.credito ? fmtMoneda(f.saldoInicial.credito) : "") + "</td>" +
              "<td>" + (f.movDebito ? fmtMoneda(f.movDebito) : "") + "</td><td>" + (f.movCredito ? fmtMoneda(f.movCredito) : "") + "</td>" +
              "<td>" + (f.saldoFinal.debito ? fmtMoneda(f.saldoFinal.debito) : "") + "</td><td>" + (f.saldoFinal.credito ? fmtMoneda(f.saldoFinal.credito) : "") + "</td></tr>";
          }).join("") + "</tbody>" +
          "<tfoot><tr style='font-weight:700'><td colspan='2'>Totales</td><td>" + fmtMoneda(bc.totales.siDebito) + "</td><td>" + fmtMoneda(bc.totales.siCredito) + "</td>" +
          "<td>" + fmtMoneda(bc.totales.movDebito) + "</td><td>" + fmtMoneda(bc.totales.movCredito) + "</td><td>" + fmtMoneda(bc.totales.sfDebito) + "</td><td>" + fmtMoneda(bc.totales.sfCredito) + "</td></tr></tfoot>" +
          "</table></div>" +
          '<p style="margin-top:10px">' + (bc.cuadra ? '<span class="badge badge-validado">✓ Cuadra</span>' : '<span class="badge badge-urgente">⚠ No cuadra — revisa tus asientos manuales</span>') + "</p>"
          : '<p class="text-muted">No hay movimientos en este periodo.</p>') +
        "</div>";
    }

    // ------------------------------------------------------------------
    // ESTADO DE RESULTADOS
    // ------------------------------------------------------------------
    function tablaGrupoER(titulo, grupo, signo) {
      if (!grupo.filas.length) return "";
      return "<h4 style='margin:14px 0 6px'>" + titulo + "</h4><div class='table-wrap'><table><thead><tr><th>Cuenta</th><th>Valor</th></tr></thead><tbody>" +
        grupo.filas.map(function (f) { return "<tr><td>" + f.cuenta.codigo + " — " + U.esc(f.cuenta.nombre) + "</td><td>" + fmtMoneda(f.valor) + "</td></tr>"; }).join("") +
        "</tbody><tfoot><tr style='font-weight:700'><td>Total</td><td>" + fmtMoneda(grupo.total) + "</td></tr></tfoot></table></div>";
    }
    function buildResultadosHtml() {
      var mayor = K.calcularLibroMayor(cuentas, asientos, rangoDesde, rangoHasta);
      var er = K.calcularEstadoResultados(mayor);
      return '<div class="card">' +
        '<div class="card-header"><h3 class="card-title">Estado de Resultados</h3><button type="button" class="btn btn-outline btn-sm" id="btn-pdf-resultados">' + U.icon("download") + " PDF</button></div>" +
        '<div class="form-grid" style="margin-bottom:12px">' +
        '<div class="field"><label>Desde</label><input type="date" id="er-desde" value="' + rangoDesde + '"/></div>' +
        '<div class="field"><label>Hasta</label><input type="date" id="er-hasta" value="' + rangoHasta + '"/></div>' +
        "</div>" +
        tablaGrupoER("Ingresos", er.ingresos) + tablaGrupoER("Costos", er.costos) + tablaGrupoER("Gastos", er.gastos) +
        '<div class="flex gap-2 wrap" style="margin-top:16px">' +
        kpi(fmtMoneda(er.utilidadBruta), "Utilidad Bruta") + kpi(fmtMoneda(er.utilidadNeta), "Utilidad Neta del Periodo", er.utilidadNeta >= 0 ? "#0b8a4a" : "#d64545") +
        "</div></div>";
    }

    // ------------------------------------------------------------------
    // BALANCE GENERAL — a una fecha de corte, con TODO el historial hasta
    // esa fecha (no solo un periodo) y la Utilidad del Ejercicio en curso
    // (desde el 1 de enero del año de la fecha de corte) sumada al
    // Patrimonio — ver la nota en contabilidad.js -> calcularBalanceGeneral.
    // ------------------------------------------------------------------
    function tablaGrupoBG(titulo, grupo) {
      if (!grupo.filas.length) return "<p class='text-muted' style='margin:4px 0 10px'>" + titulo + ": sin saldo.</p>";
      return "<h4 style='margin:14px 0 6px'>" + titulo + "</h4><div class='table-wrap'><table><thead><tr><th>Cuenta</th><th>Saldo</th></tr></thead><tbody>" +
        grupo.filas.map(function (f) { return "<tr><td>" + f.cuenta.codigo + " — " + U.esc(f.cuenta.nombre) + "</td><td>" + fmtMoneda(f.valor) + "</td></tr>"; }).join("") +
        "</tbody><tfoot><tr style='font-weight:700'><td>Total</td><td>" + fmtMoneda(grupo.total) + "</td></tr></tfoot></table></div>";
    }
    function buildBalanceHtml() {
      var anioInicio = bgFechaCorte.slice(0, 4) + "-01-01";
      var mayorAnio = K.calcularLibroMayor(cuentas, asientos, anioInicio, bgFechaCorte);
      var er = K.calcularEstadoResultados(mayorAnio);
      var mayorTotal = K.calcularLibroMayor(cuentas, asientos, "", bgFechaCorte);
      var bg = K.calcularBalanceGeneral(mayorTotal, er.utilidadNeta);
      return '<div class="card">' +
        '<div class="card-header"><h3 class="card-title">Balance General</h3><button type="button" class="btn btn-outline btn-sm" id="btn-pdf-balance">' + U.icon("download") + " PDF</button></div>" +
        '<div class="form-grid" style="margin-bottom:12px;max-width:260px"><div class="field"><label>A la fecha de corte</label><input type="date" id="bg-fecha" value="' + bgFechaCorte + '"/></div></div>' +
        tablaGrupoBG("Activo", bg.activo) +
        tablaGrupoBG("Pasivo", bg.pasivo) +
        tablaGrupoBG("Patrimonio", bg.patrimonio) +
        "<p style='margin:4px 0 10px'>Utilidad del Ejercicio (" + fmtFechaCorta(anioInicio) + " — " + fmtFechaCorta(bgFechaCorte) + "): <b>" + fmtMoneda(bg.utilidadDelEjercicio) + "</b></p>" +
        '<div class="flex gap-2 wrap" style="margin-top:10px">' +
        kpi(fmtMoneda(bg.totalActivo), "Total Activo") + kpi(fmtMoneda(bg.totalPasivoPatrimonio), "Total Pasivo + Patrimonio") +
        "</div>" +
        '<p style="margin-top:10px">' + (bg.cuadra ? '<span class="badge badge-validado">✓ Cuadra</span>' : '<span class="badge badge-urgente">⚠ No cuadra — revisa tus asientos manuales</span>') + "</p>" +
        "</div>";
    }

    // ==================================================================
    // MODALES: Gasto Rápido, Asiento Manual, Editar/Agregar Cuenta, Ver
    // Asiento.
    // ==================================================================
    // Campo "Sede" para un gasto/asiento manual — solo si el laboratorio
    // tiene varias sedes (tenant.multisede); se preselecciona la sede en
    // uso ahora mismo (ver selectorSedeContabilidadHtml) para no obligar a
    // elegirla cada vez, pero se puede cambiar puntualmente (ej. el
    // administrador, parado en "Todas las sedes", registrando un gasto que
    // sí es propio de una sede en particular). Dejar "— Sin sede
    // puntual —" solo tiene sentido para un gasto que de verdad es
    // compartido por todo el laboratorio (ej. un software o una suscripción
    // pagada una sola vez para todas las sedes).
    function campoSedeHtml(idSelect) {
      if (!tenant.multisede) return "";
      var sedes = C.sedesEfectivas(tenant).filter(function (s) { return s.activa !== false; });
      if (!sedes.length) return "";
      var sedeActual = BIO_AUTH.sedeEnUso();
      return '<div class="field"><label>Sede</label><select id="' + idSelect + '">' +
        '<option value="">— Sin sede puntual (todo el laboratorio) —</option>' +
        sedes.map(function (s) { return '<option value="' + s.id + '" ' + (s.id === sedeActual ? "selected" : "") + ">" + U.esc(s.nombre) + "</option>"; }).join("") +
        "</select></div>";
    }
    function leerSedeSeleccionada(wrap, idSelect) {
      var sel = wrap.querySelector("#" + idSelect);
      return sel ? sel.value : "";
    }

    function abrirGastoRapido() {
      var cuentasGasto = cuentasActivas().filter(function (c) { return c.tipo === "gasto" || c.tipo === "costo"; });
      var cuentasPago = cuentasActivas().filter(function (c) { return c.tipo === "activo"; });
      if (!cuentasGasto.length || !cuentasPago.length) { U.toast("Agrega primero tus cuentas de Gasto y de Caja/Bancos en Plan de Cuentas.", "error"); return; }
      var wrap = U.openModal(
        '<h3 class="modal-title">Registrar Gasto Rápido</h3>' +
        '<p class="text-muted" style="margin-top:0">Elige la categoría, el monto y de dónde salió — BIOsoft arma el asiento contable completo por ti.</p>' +
        '<div class="field"><label>Categoría del Gasto</label><select id="gr-categoria">' + cuentasGasto.map(function (c) { return '<option value="' + c.codigo + '">' + U.esc(c.nombre) + "</option>"; }).join("") + "</select></div>" +
        '<div class="form-grid">' +
        '<div class="field"><label>Monto</label><input type="text" inputmode="decimal" id="gr-monto" placeholder="Ej: 150000"/></div>' +
        '<div class="field"><label>Fecha</label><input type="date" id="gr-fecha" value="' + hoyISO() + '"/></div>' +
        "</div>" +
        '<div class="field"><label>Pagado con</label><select id="gr-cuenta-pago">' + cuentasPago.map(function (c) { return '<option value="' + c.codigo + '"' + (c.codigo === "1105" ? " selected" : "") + ">" + U.esc(c.nombre) + "</option>"; }).join("") + "</select></div>" +
        campoSedeHtml("gr-sede") +
        '<div class="field"><label>Descripción (opcional)</label><input type="text" id="gr-desc" placeholder="Ej: Arriendo de diciembre"/></div>' +
        '<div class="flex gap-2 justify-between" style="margin-top:12px"><button class="btn btn-ghost" data-modal-close>Cancelar</button><button class="btn btn-primary" id="gr-guardar">' + U.icon("check") + " Registrar Gasto</button></div>"
      );
      wrap.querySelector("#gr-guardar").addEventListener("click", function () {
        var monto = U.parseMonto(wrap.querySelector("#gr-monto").value);
        if (monto <= 0) { U.toast("Escribe el monto del gasto.", "error"); return; }
        var cuentaGasto = wrap.querySelector("#gr-categoria").value;
        var cuentaPago = wrap.querySelector("#gr-cuenta-pago").value;
        var fecha = wrap.querySelector("#gr-fecha").value || hoyISO();
        var desc = wrap.querySelector("#gr-desc").value.trim();
        var nombreCategoria = (cuentaPorCodigo(cuentaGasto) || {}).nombre || "Gasto";
        S.contabilidad.crearAsiento(tenant.id, {
          fecha: fecha, concepto: nombreCategoria + (desc ? " — " + desc : ""), origen: "manual", creadoPor: session.nombre,
          sedeId: leerSedeSeleccionada(wrap, "gr-sede"),
          lineas: [{ cuentaCodigo: cuentaGasto, debito: monto, credito: 0 }, { cuentaCodigo: cuentaPago, debito: 0, credito: monto }]
        }).then(function () {
          U.closeModal(wrap);
          U.toast("Gasto registrado.", "success");
          S.addAudit(tenant.id, session.nombre, session.rol, "REGISTRAR_GASTO_CONTABLE", "asiento_contable", "", "Registró un gasto de " + fmtMoneda(monto) + " (" + nombreCategoria + ").");
          build();
        }).catch(function (err) { U.toast("No se pudo guardar: " + err.message, "error"); });
      });
    }

    function abrirAsientoManual() {
      var seq = 0;
      var lineasForm = [{ id: seq++ }, { id: seq++ }];
      var wrap = U.openModal(
        '<h3 class="modal-title">Nuevo Asiento Manual</h3>' +
        '<div class="form-grid">' +
        '<div class="field"><label>Fecha</label><input type="date" id="am-fecha" value="' + hoyISO() + '"/></div>' +
        '<div class="field" style="grid-column:span 2"><label>Concepto</label><input type="text" id="am-concepto" placeholder="Ej: Aporte de capital del propietario"/></div>' +
        "</div>" +
        campoSedeHtml("am-sede") +
        '<div id="am-filas" style="margin:10px 0"></div>' +
        '<button type="button" class="btn btn-outline btn-sm" id="am-agregar-linea">' + U.icon("plus") + " Agregar línea</button>" +
        '<div id="am-resumen" class="text-muted" style="font-size:12.5px;margin:10px 0"></div>' +
        '<div class="flex gap-2 justify-between" style="margin-top:12px"><button class="btn btn-ghost" data-modal-close>Cancelar</button><button class="btn btn-primary" id="am-guardar">' + U.icon("check") + " Guardar Asiento</button></div>",
        { lg: true }
      );
      function renderFilas() {
        var host = wrap.querySelector("#am-filas");
        host.innerHTML = lineasForm.map(function (f) {
          return '<div class="flex gap-2 wrap" style="align-items:end;margin-bottom:6px" data-fila="' + f.id + '">' +
            '<div class="field" style="flex:2 1 220px"><label>Cuenta</label><select data-f-cuenta>' + opcionesCuentas(null) + "</select></div>" +
            '<div class="field" style="flex:1 1 130px"><label>Débito</label><input type="text" inputmode="decimal" data-f-debito placeholder="0"/></div>' +
            '<div class="field" style="flex:1 1 130px"><label>Crédito</label><input type="text" inputmode="decimal" data-f-credito placeholder="0"/></div>' +
            (lineasForm.length > 2 ? '<button type="button" class="btn btn-ghost btn-sm" data-f-quitar>' + U.icon("x") + "</button>" : "") +
            "</div>";
        }).join("");
        lineasForm.forEach(function (f) {
          var row = host.querySelector('[data-fila="' + f.id + '"]');
          row.querySelector("[data-f-debito]").addEventListener("input", actualizarResumen);
          row.querySelector("[data-f-credito]").addEventListener("input", actualizarResumen);
          var btnQuitar = row.querySelector("[data-f-quitar]");
          if (btnQuitar) btnQuitar.addEventListener("click", function () { lineasForm = lineasForm.filter(function (x) { return x.id !== f.id; }); renderFilas(); });
        });
        actualizarResumen();
      }
      function leerLineas() {
        return lineasForm.map(function (f) {
          var row = wrap.querySelector('[data-fila="' + f.id + '"]');
          return { cuentaCodigo: row.querySelector("[data-f-cuenta]").value, debito: U.parseMonto(row.querySelector("[data-f-debito]").value), credito: U.parseMonto(row.querySelector("[data-f-credito]").value) };
        });
      }
      function actualizarResumen() {
        var v = K.validarLineasAsiento(leerLineas());
        wrap.querySelector("#am-resumen").innerHTML = v.valido
          ? '<span style="color:#0b8a4a">✓ Cuadra — Total ' + fmtMoneda(v.total) + "</span>"
          : '<span style="color:#d64545">⚠ ' + U.esc(v.error) + "</span>";
      }
      renderFilas();
      wrap.querySelector("#am-agregar-linea").addEventListener("click", function () { lineasForm.push({ id: seq++ }); renderFilas(); });
      wrap.querySelector("#am-guardar").addEventListener("click", function () {
        var concepto = wrap.querySelector("#am-concepto").value.trim();
        if (!concepto) { U.toast("Escribe el concepto del asiento.", "error"); return; }
        var fecha = wrap.querySelector("#am-fecha").value || hoyISO();
        S.contabilidad.crearAsiento(tenant.id, { fecha: fecha, concepto: concepto, origen: "manual", creadoPor: session.nombre, sedeId: leerSedeSeleccionada(wrap, "am-sede"), lineas: leerLineas() })
          .then(function () {
            U.closeModal(wrap);
            U.toast("Asiento guardado.", "success");
            S.addAudit(tenant.id, session.nombre, session.rol, "CREAR_ASIENTO_CONTABLE", "asiento_contable", "", "Creó un asiento manual: " + concepto + ".");
            build();
          }).catch(function (err) { U.toast("No se pudo guardar: " + err.message, "error"); });
      });
    }

    function abrirVerAsiento(asiento) {
      U.openModal(
        '<h3 class="modal-title">Asiento #' + asiento.numero + '</h3>' +
        '<p class="text-muted" style="margin-top:0">' + fmtFechaCorta(asiento.fecha) + " · " + U.esc(asiento.concepto || "") + "</p>" +
        '<div class="table-wrap"><table><thead><tr><th>Cuenta</th><th>Débito</th><th>Crédito</th></tr></thead><tbody>' +
        (asiento.lineas || []).map(function (l) {
          var c = cuentaPorCodigo(l.cuentaCodigo);
          return "<tr><td>" + l.cuentaCodigo + " — " + U.esc(c ? c.nombre : "—") + "</td><td>" + (l.debito ? fmtMoneda(l.debito) : "") + "</td><td>" + (l.credito ? fmtMoneda(l.credito) : "") + "</td></tr>";
        }).join("") + "</tbody></table></div>" +
        '<div class="flex justify-between" style="margin-top:16px"><button class="btn btn-ghost" data-modal-close>Cerrar</button></div>'
      );
    }

    function abrirEditarCuenta(cuenta) {
      var esNueva = !cuenta;
      cuenta = cuenta || { tipo: "gasto", naturaleza: "debito", activa: true };
      var wrap = U.openModal(
        '<h3 class="modal-title">' + (esNueva ? "Agregar Cuenta" : "Editar Cuenta") + '</h3>' +
        '<div class="form-grid">' +
        '<div class="field"><label>Código</label><input type="text" id="ec-codigo" value="' + U.esc(cuenta.codigo || "") + '" ' + (esNueva ? "" : "disabled") + "/></div>" +
        '<div class="field" style="grid-column:span 2"><label>Nombre</label><input type="text" id="ec-nombre" value="' + U.esc(cuenta.nombre || "") + '"/></div>' +
        '<div class="field"><label>Clase</label><select id="ec-tipo">' + Object.keys(NOMBRES_TIPO).map(function (t) { return '<option value="' + t + '"' + (t === cuenta.tipo ? " selected" : "") + ">" + NOMBRES_TIPO[t] + "</option>"; }).join("") + "</select></div>" +
        '<div class="field"><label>Naturaleza</label><select id="ec-naturaleza"><option value="debito"' + (cuenta.naturaleza === "debito" ? " selected" : "") + '>Débito</option><option value="credito"' + (cuenta.naturaleza === "credito" ? " selected" : "") + ">Crédito</option></select></div>" +
        "</div>" +
        (esNueva ? "" : '<div class="checkbox-row"><input type="checkbox" id="ec-activa" ' + (cuenta.activa !== false ? "checked" : "") + '/><label style="margin:0" for="ec-activa">Cuenta activa</label></div>') +
        '<div class="flex gap-2 justify-between" style="margin-top:16px"><button class="btn btn-ghost" data-modal-close>Cancelar</button><button class="btn btn-primary" id="ec-guardar">' + U.icon("check") + " Guardar</button></div>"
      );
      wrap.querySelector("#ec-tipo").addEventListener("change", function () {
        wrap.querySelector("#ec-naturaleza").value = K.naturalezaSugerida(this.value);
      });
      wrap.querySelector("#ec-guardar").addEventListener("click", function () {
        var codigo = wrap.querySelector("#ec-codigo").value.trim();
        var nombre = wrap.querySelector("#ec-nombre").value.trim();
        if (!codigo || !nombre) { U.toast("Escribe el código y el nombre de la cuenta.", "error"); return; }
        if (esNueva && cuentaPorCodigo(codigo)) { U.toast("Ya existe una cuenta con ese código.", "error"); return; }
        var datos = {
          codigo: codigo, nombre: nombre, tipo: wrap.querySelector("#ec-tipo").value, naturaleza: wrap.querySelector("#ec-naturaleza").value
        };
        if (!esNueva) { datos.id = cuenta.id; datos.activa = wrap.querySelector("#ec-activa").checked; }
        S.contabilidad.upsertCuenta(tenant.id, datos).then(function () {
          U.closeModal(wrap);
          U.toast("Cuenta guardada.", "success");
          build();
        }).catch(function (err) { U.toast("No se pudo guardar: " + err.message, "error"); });
      });
    }

    // ------------------------------------------------------------------
    function wirePDFs() {
      var btnBC = root.querySelector("#btn-pdf-comprobacion");
      if (btnBC) btnBC.addEventListener("click", function () {
        var mayor = K.calcularLibroMayor(cuentas, asientos, rangoDesde, rangoHasta);
        var bc = K.calcularBalanceComprobacion(mayor);
        var bytes = BIO_PDF_CONTABILIDAD.buildBalanceComprobacionPDF(tenant, bc, rangoDesde, rangoHasta);
        U.downloadBytes(bytes, "Balance_Comprobacion_" + rangoDesde + "_a_" + rangoHasta + ".pdf");
      });
      var btnER = root.querySelector("#btn-pdf-resultados");
      if (btnER) btnER.addEventListener("click", function () {
        var mayor = K.calcularLibroMayor(cuentas, asientos, rangoDesde, rangoHasta);
        var er = K.calcularEstadoResultados(mayor);
        var bytes = BIO_PDF_CONTABILIDAD.buildEstadoResultadosPDF(tenant, er, rangoDesde, rangoHasta);
        U.downloadBytes(bytes, "Estado_Resultados_" + rangoDesde + "_a_" + rangoHasta + ".pdf");
      });
      var btnBG = root.querySelector("#btn-pdf-balance");
      if (btnBG) btnBG.addEventListener("click", function () {
        var anioInicio = bgFechaCorte.slice(0, 4) + "-01-01";
        var mayorAnio = K.calcularLibroMayor(cuentas, asientos, anioInicio, bgFechaCorte);
        var er = K.calcularEstadoResultados(mayorAnio);
        var mayorTotal = K.calcularLibroMayor(cuentas, asientos, "", bgFechaCorte);
        var bg = K.calcularBalanceGeneral(mayorTotal, er.utilidadNeta);
        var bytes = BIO_PDF_CONTABILIDAD.buildBalanceGeneralPDF(tenant, bg, bgFechaCorte);
        U.downloadBytes(bytes, "Balance_General_" + bgFechaCorte + ".pdf");
      });
    }

    function wire() {
      var selSede = root.querySelector("#selector-sede-contabilidad");
      if (selSede) selSede.addEventListener("change", function () {
        BIO_AUTH.setSedeVistaAdmin(selSede.value);
        U.toast(selSede.value ? "Ahora viendo solo: " + (C.sedeNombre(tenant, selSede.value) || "esa sede") + "." : "Ahora viendo todas las sedes juntas.", "success");
        if (window.BIO_ROUTER) window.BIO_ROUTER.renderShell();
        build();
      });
      root.querySelectorAll("[data-vista]").forEach(function (b) { b.addEventListener("click", function () { vista = b.dataset.vista; build(); }); });
      var btnGasto1 = root.querySelector("#btn-gasto-rapido"), btnGasto2 = root.querySelector("#btn-gasto-rapido-2");
      if (btnGasto1) btnGasto1.addEventListener("click", abrirGastoRapido);
      if (btnGasto2) btnGasto2.addEventListener("click", abrirGastoRapido);
      var btnAsiento1 = root.querySelector("#btn-asiento-manual"), btnAsiento2 = root.querySelector("#btn-asiento-manual-2");
      if (btnAsiento1) btnAsiento1.addEventListener("click", abrirAsientoManual);
      if (btnAsiento2) btnAsiento2.addEventListener("click", abrirAsientoManual);
      var btnAgregarCuenta = root.querySelector("#btn-agregar-cuenta");
      if (btnAgregarCuenta) btnAgregarCuenta.addEventListener("click", function () { abrirEditarCuenta(null); });
      root.querySelectorAll("[data-editar-cuenta]").forEach(function (b) { b.addEventListener("click", function () {
        abrirEditarCuenta(cuentas.filter(function (c) { return c.id === b.dataset.editarCuenta; })[0]);
      }); });
      root.querySelectorAll("[data-ver-asiento]").forEach(function (b) { b.addEventListener("click", function () {
        abrirVerAsiento(asientos.filter(function (a) { return a.id === b.dataset.verAsiento; })[0]);
      }); });
      root.querySelectorAll("[data-borrar-asiento]").forEach(function (b) { b.addEventListener("click", function () {
        if (!confirm("¿Eliminar este asiento manual? Esta acción no se puede deshacer.")) return;
        S.contabilidad.eliminarAsiento(tenant.id, b.dataset.borrarAsiento).then(function () {
          U.toast("Asiento eliminado.", "success");
          build();
        }).catch(function (err) { U.toast("No se pudo eliminar: " + err.message, "error"); });
      }); });
      var diaDesde = root.querySelector("#dia-desde"), diaHasta = root.querySelector("#dia-hasta");
      if (diaDesde) diaDesde.addEventListener("change", function () { rangoDesde = this.value; build(); });
      if (diaHasta) diaHasta.addEventListener("change", function () { rangoHasta = this.value; build(); });
      var bcDesde = root.querySelector("#bc-desde"), bcHasta = root.querySelector("#bc-hasta");
      if (bcDesde) bcDesde.addEventListener("change", function () { rangoDesde = this.value; build(); });
      if (bcHasta) bcHasta.addEventListener("change", function () { rangoHasta = this.value; build(); });
      var erDesde = root.querySelector("#er-desde"), erHasta = root.querySelector("#er-hasta");
      if (erDesde) erDesde.addEventListener("change", function () { rangoDesde = this.value; build(); });
      if (erHasta) erHasta.addEventListener("change", function () { rangoHasta = this.value; build(); });
      var mayorCuenta = root.querySelector("#mayor-cuenta"), mDesde = root.querySelector("#mayor-desde"), mHasta = root.querySelector("#mayor-hasta");
      if (mayorCuenta) mayorCuenta.addEventListener("change", function () { mayorCuentaSel = this.value; build(); });
      if (mDesde) mDesde.addEventListener("change", function () { mayorDesde = this.value; build(); });
      if (mHasta) mHasta.addEventListener("change", function () { mayorHasta = this.value; build(); });
      var bgFecha = root.querySelector("#bg-fecha");
      if (bgFecha) bgFecha.addEventListener("change", function () { bgFechaCorte = this.value; build(); });
      wirePDFs();
    }

    function build() {
      cargar();
      var html = selectorSedeContabilidadHtml() + tabsHtml();
      if (vista === "resumen") html += buildResumenHtml();
      else if (vista === "diario") html += buildDiarioHtml();
      else if (vista === "plan") html += buildPlanHtml();
      else if (vista === "mayor") html += buildMayorHtml();
      else if (vista === "comprobacion") html += buildComprobacionHtml();
      else if (vista === "resultados") html += buildResultadosHtml();
      else if (vista === "balance") html += buildBalanceHtml();
      root.innerHTML = html;
      wire();
    }

    // Si el laboratorio recién fue autorizado y todavía no se le sembró
    // el Plan de Cuentas (ej. se activó desde el superadmin mientras este
    // usuario ya tenía la pantalla abierta), se siembra sola al entrar —
    // sembrarPlanPorDefecto ya revisa que no haya cuentas antes de crear
    // nada, así que nunca duplica.
    if (!S.contabilidad.listCuentas(tenant.id).length) {
      S.contabilidad.sembrarPlanPorDefecto(tenant.id, tenant.pais).then(build).catch(function () { build(); });
    } else {
      build();
    }
  };
})();
