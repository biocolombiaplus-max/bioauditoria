/* BIOsoft — Vista: Caja (apertura, movimientos de caja menor y cierre con
   arqueo). Único módulo visible para el rol "cajero" (ver router.js): ese
   usuario puede abrir/cerrar la caja, cobrar órdenes con saldo pendiente
   (reusando BIO_ORDER_PAGOS, expuesto por views-orders.js) y registrar
   ingresos/egresos manuales de caja menor — nunca ve pacientes, resultados
   clínicos, catálogo ni configuración. El Administrador también puede
   entrar aquí para supervisar/operar la caja de cualquier sede.

   El dinero recibido por pagos de órdenes NUNCA se guarda dentro del turno
   de caja — sigue viviendo en order.pago/order.abonos, igual que siempre
   (ver pdf-cierre-caja.js). Un turno de caja solo guarda la base inicial
   con la que se abrió, los movimientos manuales (que no vienen de ninguna
   orden, ej. un domicilio pagado en efectivo) y el resultado del arqueo al
   cerrar — lo "esperado en efectivo" se calcula sumando ambas fuentes cada
   vez que se necesita, nunca se duplica el dato. */
(function () {
  "use strict";
  window.BIO_VIEWS = window.BIO_VIEWS || {};
  var U = BIO_UI, S = BIO_STORE, C = BIO_CATALOG;

  // "$" es ambiguo en un laboratorio de Venezuela (que a diario maneja
  // bolívares, dólares y a veces pesos colombianos a la vez) — con el
  // código de la moneda base del laboratorio al lado (Bs/USD/COP, ver
  // fmtMonedaBase en catalog.js) no hay forma de confundirse. Colombia/
  // Ecuador/México se siguen viendo exactamente igual que siempre.
  function fmtMoneda(n) {
    return C.fmtMonedaBase(BIO_AUTH.currentTenant(), n);
  }
  // Para montos en una moneda específica (no necesariamente la base del
  // laboratorio) — se antepone el código de la moneda en vez de "$", para
  // no sugerir que todo está en la moneda base cuando se mezclan varias
  // (ej. "USD 65.00", "VES 2.340,00"). Vive centralizada en catalog.js
  // (C.fmtEnMoneda) para que también respete, moneda por moneda, los
  // decimales que cada laboratorio haya configurado (ver
  // decimalesConfigurados en catalog.js) — y así la Caja "cuadre" exacto.
  function fmtEnMoneda(codigo, n) {
    return C.fmtEnMoneda(BIO_AUTH.currentTenant(), codigo, n);
  }
  function round2(n) { return Math.round((n || 0) * 100) / 100; }
  var METODO_PAGO_LABEL = window.BIO_PDF_RECIBO_ORDEN ? window.BIO_PDF_RECIBO_ORDEN.METODO_PAGO_LABEL : {};

  window.BIO_VIEWS.caja = function (root) {
    var session = BIO_AUTH.getSession();
    var tenant = BIO_AUTH.currentTenant();
    // Un cajero/admin con sede asignada siempre opera SU sede, sin poder
    // elegir otra (igual que el resto del aislamiento por sede — ver
    // BIO_AUTH.sedeRestringida). Un Administrador sin sede asignada, en un
    // laboratorio con Multisede, elige con cuál caja trabajar — arranca en
    // la sede que tenga elegida como "vista" desde el Panel Principal (ver
    // BIO_AUTH.sedeEnUso), para no tener que volver a elegirla aquí aparte,
    // pero puede cambiarla libremente solo en esta pantalla sin que afecte
    // esa vista global. Si el laboratorio no usa Multisede, hay una sola
    // caja para todo el laboratorio (sedeId siempre "").
    var puedeElegirSede = !!(tenant && tenant.multisede) && !BIO_AUTH.sedeRestringida();
    var sedeId = BIO_AUTH.sedeEnUso();

    function sedesDisponibles() {
      return C.sedesEfectivas(tenant).filter(function (s) { return s.activa !== false; });
    }

    function monedaObj(codigo) {
      return C.monedasPagoEfectivas(tenant).filter(function (m) { return m.codigo === codigo; })[0] || null;
    }

    // Ahora vive en catalog.js (C.lineasAbono) para que "Reportes
    // Administrativos → Cierre de Caja" (ver views-reports.js) use
    // exactamente la misma lógica de desglose, en vez de su propio cálculo
    // viejo que ignoraba abono.detalleMultiMoneda.
    function lineasAbono(abono) { return C.lineasAbono(tenant, abono); }

    // Todos los pagos (abonos) realmente recibidos en órdenes de esta sede
    // entre "desde" y "hasta" (ISO completos) — la MISMA fuente de verdad
    // que ya usa "Cierre de Caja" en Reportes Administrativos (ver
    // views-reports.js), aquí acotada a la ventana exacta de un turno. Una
    // fila por cada línea de moneda/método (un solo abono mixto, ej. 1 USD
    // + 100 COP + 200 Bs, genera 3 filas), con "monto" en SU moneda
    // original y "montoBase" ya convertido a la moneda base del
    // laboratorio (esta última es la que cuadra la caja).
    function pagosOrdenesEnVentana(desde, hasta) {
      var filas = [];
      var ordenes = BIO_AUTH.filtrarPorSedeActual(S.listOrders(tenant.id));
      if (sedeId) ordenes = ordenes.filter(function (o) { return (o.sedeId || "") === sedeId; });
      ordenes.forEach(function (o) {
        (o.abonos || []).forEach(function (abono) {
          if (abono.fecha < desde || (hasta && abono.fecha > hasta)) return;
          var pac = S.getPatient(o.patientId);
          lineasAbono(abono).forEach(function (linea) {
            filas.push({
              numeroOrden: o.numeroOrden, fecha: abono.fecha, paciente: pac ? U.nombreCompleto(pac) : "—",
              metodoPago: C.labelMetodoPago(tenant, linea.metodoPago),
              moneda: linea.moneda,
              monto: linea.monto,
              montoBase: linea.montoBase
            });
          });
        });
      });
      return filas;
    }

    function resumenTurno(turno) {
      var filas = pagosOrdenesEnVentana(turno.fechaApertura, turno.fechaCierre || new Date().toISOString());
      var porMetodo = {}, porMoneda = {}, efectivoPorMoneda = {};
      var etqEfectivo = METODO_PAGO_LABEL.efectivo || "Efectivo";
      filas.forEach(function (f) {
        porMetodo[f.metodoPago] = (porMetodo[f.metodoPago] || 0) + f.montoBase;
        porMoneda[f.moneda] = (porMoneda[f.moneda] || 0) + f.monto;
        if (f.metodoPago === etqEfectivo) efectivoPorMoneda[f.moneda] = (efectivoPorMoneda[f.moneda] || 0) + f.monto;
      });
      var efectivoOrdenes = porMetodo[etqEfectivo] || 0;
      var ingresosManual = 0, egresosManual = 0;
      // Por moneda: un ingreso/egreso manual puede haber salido en
      // cualquiera de las monedas programadas en la Súper Caja, no solo en
      // la moneda base (ver abrirModalMovimiento) — se usa el monto
      // ORIGINAL de esa moneda (m.montoOriginal) para que el arqueo de ESA
      // moneda cuadre con lo que de verdad entró/salió físicamente en ella;
      // m.monto (el equivalente ya convertido a la moneda base) sigue
      // siendo lo único que se usa para el total general en la moneda base.
      var ingresosManualPorMoneda = {}, egresosManualPorMoneda = {};
      (turno.movimientos || []).forEach(function (m) {
        if (m.tipo === "ingreso") ingresosManual += m.monto; else egresosManual += m.monto;
        var cod = m.moneda || C.monedaBaseLabel(tenant);
        var montoEnEsaMoneda = m.moneda ? (m.montoOriginal || 0) : m.monto;
        if (m.tipo === "ingreso") ingresosManualPorMoneda[cod] = (ingresosManualPorMoneda[cod] || 0) + montoEnEsaMoneda;
        else egresosManualPorMoneda[cod] = (egresosManualPorMoneda[cod] || 0) + montoEnEsaMoneda;
      });
      var esperado = (turno.baseInicial || 0) + efectivoOrdenes + ingresosManual - egresosManual;
      // Monedas en las que puede haber quedado efectivo físico en la caja:
      // siempre la moneda base del laboratorio, más cualquier otra moneda
      // en la que se recibió efectivo este turno, se dejó parte de la base
      // inicial al abrir (ver turno.baseInicialPorMoneda y
      // abrirModalApertura), o se registró un ingreso/egreso manual —
      // típico en Venezuela, donde el cajero puede empezar el turno con
      // cambio en varias monedas a la vez y pagar un domicilio en
      // cualquiera de ellas. Un turno abierto antes de que existiera el
      // desglose por moneda (baseInicialPorMoneda vacío) se sigue tratando
      // como "toda la base inicial estaba en la moneda base", exactamente
      // como funcionaba siempre.
      var monedaBase = C.monedaBaseLabel(tenant);
      var baseInicialPorMoneda = turno.baseInicialPorMoneda || {};
      var monedasEfectivo = [monedaBase].concat(
        Object.keys(efectivoPorMoneda).concat(Object.keys(baseInicialPorMoneda))
          .concat(Object.keys(ingresosManualPorMoneda)).concat(Object.keys(egresosManualPorMoneda))
          .filter(function (m, i, arr) { return m !== monedaBase && arr.indexOf(m) === i; })
      );
      var esperadoPorMoneda = {};
      monedasEfectivo.forEach(function (m) {
        var baseDeEstaMoneda = (m === monedaBase)
          ? (baseInicialPorMoneda[monedaBase] != null ? baseInicialPorMoneda[monedaBase] : (turno.baseInicial || 0))
          : (baseInicialPorMoneda[m] || 0);
        esperadoPorMoneda[m] = baseDeEstaMoneda + (efectivoPorMoneda[m] || 0) + (ingresosManualPorMoneda[m] || 0) - (egresosManualPorMoneda[m] || 0);
      });
      return {
        filas: filas, porMetodo: porMetodo, porMoneda: porMoneda, efectivoPorMoneda: efectivoPorMoneda,
        monedasEfectivo: monedasEfectivo, esperadoPorMoneda: esperadoPorMoneda,
        efectivoOrdenes: efectivoOrdenes, ingresosManual: ingresosManual, egresosManual: egresosManual, esperado: esperado
      };
    }

    function ordenesConCobroPendiente() {
      if (!tenant.mostrarPrecioOrden) return [];
      var ordenes = BIO_AUTH.filtrarPorSedeActual(S.listOrders(tenant.id));
      if (sedeId) ordenes = ordenes.filter(function (o) { return (o.sedeId || "") === sedeId; });
      return ordenes.filter(function (o) {
        if (!o.valorCobrar) return false;
        if (!o.pago) return true;
        var esCreditoPuro = o.pago.esCredito && !o.pago.tieneCopago;
        if (esCreditoPuro) return false; // a cargo del convenio, no se cobra en caja
        return C.saldoPendienteOrden(o) > 0.009;
      }).sort(function (a, b) { return (a.fechaOrden || "").localeCompare(b.fechaOrden || ""); });
    }

    function build() {
      var turno = S.caja.turnoAbierto(tenant.id, sedeId);
      root.innerHTML =
        '<div class="card">' +
        '<div class="card-header"><h3 class="card-title">' + U.icon("wallet") + " Caja" + "</h3>" +
        '<div class="flex gap-2 wrap" style="align-items:center">' +
        (puedeElegirSede ? sedeSelectorHtml() : "") +
        '<button type="button" class="btn btn-outline btn-sm" id="btn-calculadora-cambio">🧮 Calculadora de Cambio</button>' +
        "</div>" +
        "</div>" +
        (turno ? htmlTurnoAbierto(turno) : htmlTurnoCerrado()) +
        "</div>" +
        (turno && tenant.mostrarPrecioOrden ? htmlCobrosPendientes() : "") +
        htmlHistorial();

      wireEvents(turno);
    }

    function sedeSelectorHtml() {
      return '<div class="field" style="max-width:260px;margin-bottom:0"><select id="caja-sede">' +
        '<option value="">Caja General (sin sede)</option>' +
        sedesDisponibles().map(function (s) { return '<option value="' + s.id + '" ' + (s.id === sedeId ? "selected" : "") + ">" + U.esc(s.nombre) + "</option>"; }).join("") +
        "</select></div>";
    }

    function htmlTurnoCerrado() {
      return '<div style="text-align:center;padding:36px 18px">' +
        '<div style="font-size:14px;color:var(--text-muted);margin-bottom:14px">La caja' + (sedeId ? " de esta sede" : "") + ' está cerrada.</div>' +
        '<button class="btn btn-primary" id="btn-abrir-caja">' + U.icon("plus") + " Abrir Caja</button>" +
        "</div>";
    }

    function htmlTurnoAbierto(turno) {
      var r = resumenTurno(turno);
      return '<p class="text-muted" style="margin:0 0 14px">Abierta por <b>' + U.esc(turno.abiertoPor) + "</b> desde " + new Date(turno.fechaApertura).toLocaleString("es-CO") + "</p>" +
        '<div class="kpi-grid" style="margin-bottom:16px">' +
        kpi(fmtMoneda(turno.baseInicial), "Base Inicial", baseInicialTexto(turno)) +
        kpi(fmtMoneda(r.efectivoOrdenes), "Efectivo de Órdenes", equivTexto(r.efectivoOrdenes)) +
        kpi(fmtMoneda(r.ingresosManual - r.egresosManual), "Movimientos Manuales (neto)", equivTexto(r.ingresosManual - r.egresosManual)) +
        kpi(fmtMoneda(r.esperado), "Esperado en Caja Ahora", equivTexto(r.esperado)) +
        "</div>" +
        htmlChipsMoneda(r) +
        htmlChipsMetodo(r.porMetodo, { titulo: "Recibido en el turno por método de pago" }) +
        '<div class="flex gap-2 wrap" style="margin-bottom:18px">' +
        '<button class="btn btn-outline btn-sm" id="btn-mov-ingreso">' + U.icon("plus") + " Ingreso Manual</button>" +
        '<button class="btn btn-outline btn-sm" id="btn-mov-egreso">' + U.icon("plus") + " Egreso Manual</button>" +
        '<button class="btn btn-primary btn-sm" id="btn-cerrar-caja" style="margin-left:auto">' + U.icon("check") + " Cerrar Caja</button>" +
        "</div>" +
        '<h4 style="margin-bottom:8px">Movimientos de Caja Menor</h4>' +
        '<div class="table-wrap"><table><thead><tr><th>Hora</th><th>Tipo</th><th>Concepto</th><th>Monto</th><th>Usuario</th></tr></thead><tbody>' +
        ((turno.movimientos || []).length
          ? turno.movimientos.slice().reverse().map(function (m) {
              return "<tr><td>" + new Date(m.fecha).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" }) + "</td>" +
                "<td>" + (m.tipo === "ingreso" ? '<span class="badge badge-validado">Ingreso</span>' : '<span class="badge badge-pendiente">Egreso</span>') + "</td>" +
                "<td>" + U.esc(m.concepto || "—") + "</td><td>" + (m.moneda ? fmtEnMoneda(m.moneda, m.montoOriginal) + ' <span class="text-muted" style="font-size:11px">(' + fmtMoneda(m.monto) + ")</span>" : fmtMoneda(m.monto)) + "</td><td>" + U.esc(m.usuario || "—") + "</td></tr>";
            }).join("")
          : '<tr><td colspan="5" class="text-muted">Sin movimientos manuales todavía.</td></tr>') +
        "</tbody></table></div>";
    }

    function kpi(valor, etiqueta, equivTexto) {
      return '<div class="kpi"><div class="kpi-value">' + valor + "</div>" +
        (equivTexto ? '<div class="text-muted" style="font-size:11px;margin-top:-2px">' + equivTexto + "</div>" : "") +
        '<div class="kpi-label">' + etiqueta + "</div></div>";
    }
    // Equivalente en la moneda adicional del laboratorio (ej. bolívares,
    // si el laboratorio tiene sus precios en dólares) — "" si no hay
    // ninguna moneda adicional configurada (ver tenant.monedaAdicional en
    // catalog.js/Cotizador), para que el resto de BIOsoft (laboratorios
    // fuera de Venezuela, o que no activaron esto) nunca vea nada distinto.
    function equivTexto(n) {
      return C.textoEquivalentesOtrasMonedas(tenant, n || 0, "≈");
    }
    // Para el KPI de "Base Inicial": si se abrió con más de una moneda
    // (ver abrirModalApertura), muestra el desglose real que contó el
    // cajero (ej. "Bs 37.958,22 · USD 20,00") en vez del equivalente en
    // una sola moneda adicional — mucho más claro para quien abrió así.
    function baseInicialTexto(turno) {
      var desglose = turno.baseInicialPorMoneda;
      if (!desglose) return equivTexto(turno.baseInicial);
      var partes = Object.keys(desglose).filter(function (m) { return desglose[m] > 0; }).map(function (m) { return fmtEnMoneda(m, desglose[m]); });
      return partes.length > 1 ? partes.join("   ·   ") : equivTexto(turno.baseInicial);
    }

    // Tarjetas "muy pro" con lo recibido en CADA moneda durante el turno
    // (todos los métodos juntos) — solo aparecen si de verdad se usó más
    // de una moneda; un laboratorio con una sola moneda sigue viendo la
    // pantalla de siempre, sin nada nuevo que le estorbe.
    function htmlChipsMoneda(r) {
      var monedas = Object.keys(r.porMoneda);
      if (monedas.length <= 1) return "";
      monedas.sort();
      return '<div class="flex gap-2 wrap" style="margin:0 0 14px">' +
        monedas.map(function (m) {
          return '<div style="background:linear-gradient(135deg,var(--surface-2),var(--surface));border:1px solid var(--border,#e2e8f0);border-radius:12px;padding:10px 16px;min-width:130px">' +
            '<div class="text-muted" style="font-size:10.5px;letter-spacing:.04em;text-transform:uppercase">' + U.esc(m) + " recibidos</div>" +
            '<div style="font-weight:800;font-size:16px;margin-top:2px">' + fmtEnMoneda(m, r.porMoneda[m]) + "</div>" +
            "</div>";
        }).join("") +
        "</div>";
    }

    // Tarjetas "muy pro" con lo recibido por CADA método de pago (mismo
    // estilo visual que htmlChipsMoneda) — reemplaza la antigua línea de
    // texto plano "Recibido en el turno por método: Efectivo $X · ...".
    // Debajo de cada monto, chiquito, el equivalente en la moneda
    // adicional del laboratorio a la tasa del día (mismo "≈" que ya usan
    // los KPIs de arriba vía equivTexto) — caso real pedido: un laboratorio
    // que cobra en USD quería ver también el equivalente en bolívares ahí
    // mismo, sin tener que calcularlo aparte. Si el laboratorio no tiene
    // moneda adicional configurada, equivTexto() devuelve "" y el chip se
    // ve exactamente igual que antes.
    function htmlChipsMetodo(porMetodo, opts) {
      opts = opts || {};
      var metodos = Object.keys(porMetodo);
      if (opts.excluir) metodos = metodos.filter(function (m) { return m !== opts.excluir; });
      if (!metodos.length) return "";
      metodos.sort();
      return '<div style="margin:0 0 14px">' +
        (opts.titulo ? '<div class="text-muted" style="font-size:10.5px;letter-spacing:.04em;text-transform:uppercase;margin-bottom:6px">' + U.esc(opts.titulo) + "</div>" : "") +
        '<div class="flex gap-2 wrap">' +
        metodos.map(function (m) {
          var equiv = equivTexto(porMetodo[m]);
          return '<div style="background:linear-gradient(135deg,var(--surface-2),var(--surface));border:1px solid var(--border,#e2e8f0);border-radius:12px;padding:10px 16px;min-width:130px">' +
            '<div class="text-muted" style="font-size:10.5px;letter-spacing:.04em;text-transform:uppercase">' + U.esc(m) + "</div>" +
            '<div style="font-weight:800;font-size:16px;margin-top:2px">' + fmtMoneda(porMetodo[m]) + "</div>" +
            (equiv ? '<div class="text-muted" style="font-size:11px;margin-top:1px">' + equiv + "</div>" : "") +
            "</div>";
        }).join("") +
        "</div></div>";
    }

    function htmlCobrosPendientes() {
      var ordenes = ordenesConCobroPendiente();
      return '<div class="card"><div class="card-header"><h3 class="card-title">Cobros Pendientes (' + ordenes.length + ")</h3></div>" +
        '<div class="table-wrap"><table><thead><tr><th>N° Orden</th><th>Paciente</th><th>Valor Total</th><th>Saldo Pendiente</th><th></th></tr></thead><tbody>' +
        (ordenes.length ? ordenes.map(rowCobro).join("") : '<tr><td colspan="5" class="text-muted">No hay órdenes con saldo pendiente por cobrar.</td></tr>') +
        "</tbody></table></div></div>";
    }

    function rowCobro(o) {
      var pac = S.getPatient(o.patientId);
      var saldo = o.pago ? C.saldoPendienteOrden(o) : o.valorCobrar;
      var esPagoNuevo = !o.pago;
      return "<tr><td><b>" + o.numeroOrden + "</b></td><td>" + (pac ? U.esc(U.nombreCompleto(pac)) : "—") + "</td>" +
        "<td>" + fmtMoneda(o.valorCobrar) + "</td><td>" + fmtMoneda(saldo) + (equivTexto(saldo) ? ' <span class="text-muted" style="font-size:11px">(' + equivTexto(saldo) + ")</span>" : "") + "</td>" +
        '<td class="flex gap-2 wrap"><button class="btn btn-primary btn-sm" data-cobrar="' + o.id + '">' + U.icon("check") + (esPagoNuevo ? " Registrar Pago" : " Agregar Abono") + "</button>" +
        '<button class="btn btn-ghost btn-sm" data-calcular-cambio="' + saldo + '" title="Calcular cuánto recibir/devolver si paga en varias monedas">🧮</button></td></tr>';
    }

    function htmlHistorial() {
      var turnos = S.caja.listTurnos(tenant.id, sedeId).filter(function (t) { return t.estado === "cerrada"; }).slice(0, 20);
      return '<div class="card"><div class="card-header"><h3 class="card-title">Historial de Cierres</h3></div>' +
        '<div class="table-wrap"><table><thead><tr><th>Apertura</th><th>Cierre</th><th>Abierta/Cerrada por</th><th>Esperado</th><th>Contado</th><th>Diferencia</th><th>Por Moneda</th><th></th></tr></thead><tbody>' +
        (turnos.length ? turnos.map(rowHistorial).join("") : '<tr><td colspan="8" class="text-muted">Todavía no hay ningún cierre de caja registrado.</td></tr>') +
        "</tbody></table></div></div>";
    }

    function rowHistorial(t) {
      var dif = t.diferencia || 0;
      var badge = Math.abs(dif) < 0.01 ? '<span class="badge badge-validado">Cuadrada</span>'
        : dif > 0 ? '<span class="badge badge-preliminar">Sobrante ' + fmtMoneda(dif) + "</span>"
        : '<span class="badge badge-pendiente">Faltante ' + fmtMoneda(Math.abs(dif)) + "</span>";
      var monedas = t.desglosePorMoneda ? Object.keys(t.desglosePorMoneda) : [];
      var porMoneda = monedas.length > 1
        ? monedas.map(function (m) {
            var d = t.desglosePorMoneda[m];
            var dm = d.diferencia || 0;
            var color = Math.abs(dm) < 0.01 ? "var(--success,#0b8a4a)" : (dm > 0 ? "var(--warning,#c97d0d)" : "var(--danger,#b91c1c)");
            return '<div style="font-size:11px"><b>' + U.esc(m) + "</b> " + fmtEnMoneda(m, d.contado) + ' <span style="color:' + color + '">(' + (dm >= 0 ? "+" : "") + round2(dm) + ")</span></div>";
          }).join("")
        : '<span class="text-muted" style="font-size:12px">—</span>';
      return "<tr><td>" + new Date(t.fechaApertura).toLocaleString("es-CO") + "</td><td>" + new Date(t.fechaCierre).toLocaleString("es-CO") + "</td>" +
        "<td>" + U.esc(t.abiertoPor) + " / " + U.esc(t.cerradoPor) + "</td>" +
        "<td>" + fmtMoneda(t.montoEsperadoEfectivo) + "</td><td>" + fmtMoneda(t.montoContado) + "</td><td>" + badge + "</td><td>" + porMoneda + "</td>" +
        '<td><button type="button" class="btn btn-ghost btn-sm" data-reimprimir-cierre="' + t.id + '" title="Volver a descargar el PDF de este cierre">' + U.icon("download") + "</button></td></tr>";
    }

    // Reimprime el PDF "muy pro" de un cierre YA cerrado, sin depender de
    // ningún dato guardado aparte del turno mismo: pagosOrdenesEnVentana()
    // es una función pura de las órdenes reales (nunca cambia aunque pasen
    // meses), así que el PDF sale idéntico al que se descargó al momento
    // del cierre — útil cuando el laboratorio perdió ese PDF y lo necesita
    // de nuevo como soporte.
    function reimprimirCierre(turnoId) {
      var t = S.caja.getTurno(turnoId);
      if (!t) { U.toast("No se encontró ese cierre.", "error"); return; }
      var filas = pagosOrdenesEnVentana(t.fechaApertura, t.fechaCierre);
      var bytes = window.BIO_PDF_CIERRE_CAJA.buildCierreCajaPDF(filas, tenant, t.fechaApertura, t.fechaCierre, null,
        { baseInicial: t.baseInicial, porMoneda: t.desglosePorMoneda || {}, observaciones: t.observacionesCierre || "" },
        { abiertoPor: t.abiertoPor, cerradoPor: t.cerradoPor });
      U.downloadBytes(bytes, "Cierre_Caja_" + new Date(t.fechaCierre).toISOString().slice(0, 10) + ".pdf");
      U.toast("PDF del cierre descargado.", "success");
    }

    function wireEvents(turno) {
      var selSede = document.getElementById("caja-sede");
      if (selSede) selSede.addEventListener("change", function () { sedeId = selSede.value; build(); });

      var btnAbrir = document.getElementById("btn-abrir-caja");
      if (btnAbrir) btnAbrir.addEventListener("click", abrirModalApertura);

      var btnIngreso = document.getElementById("btn-mov-ingreso");
      if (btnIngreso) btnIngreso.addEventListener("click", function () { abrirModalMovimiento(turno, "ingreso"); });
      var btnEgreso = document.getElementById("btn-mov-egreso");
      if (btnEgreso) btnEgreso.addEventListener("click", function () { abrirModalMovimiento(turno, "egreso"); });

      var btnCerrar = document.getElementById("btn-cerrar-caja");
      if (btnCerrar) btnCerrar.addEventListener("click", function () { abrirModalCierre(turno); });

      root.querySelectorAll("[data-cobrar]").forEach(function (b) {
        b.addEventListener("click", function () {
          var o = S.getOrder(b.dataset.cobrar);
          if (!o) return;
          if (!o.pago) window.BIO_ORDER_PAGOS.abrirReciboOrden(o, tenant, build);
          else window.BIO_ORDER_PAGOS.abrirAgregarAbono(o, tenant, build);
        });
      });

      root.querySelectorAll("[data-reimprimir-cierre]").forEach(function (b) {
        b.addEventListener("click", function () { reimprimirCierre(b.dataset.reimprimirCierre); });
      });

      var btnCalculadora = document.getElementById("btn-calculadora-cambio");
      if (btnCalculadora) btnCalculadora.addEventListener("click", function () { abrirCalculadoraCambio(0); });
      root.querySelectorAll("[data-calcular-cambio]").forEach(function (b) {
        b.addEventListener("click", function () { abrirCalculadoraCambio(parseFloat(b.dataset.calcularCambio) || 0); });
      });
    }

    // Calculadora de cambio/vuelto: cuánto cobrar y cuánto devolver cuando
    // el paciente paga en efectivo con más de una moneda a la vez (ej.
    // parte en dólares, parte en bolívares) — muy común en laboratorios de
    // Venezuela. NO registra ningún pago ni toca ninguna orden: es solo
    // una herramienta de apoyo para el cajero, igual que una calculadora
    // de mano — el pago real se sigue registrando con "Registrar Pago" /
    // "Agregar Abono" de siempre. Si el laboratorio no tiene una Moneda
    // Adicional configurada (Cotizador → Lista de Precios), el segundo
    // campo de moneda no aparece y la calculadora solo suma/resta en la
    // moneda base, igual de útil para cualquier país.
    // Usa el mismo componente de la Súper Caja que "Registrar Pago" /
    // "Agregar Abono" (ver BIO_UI.pagoMultiMoneda en ui.js), así que admite
    // TODAS las monedas que el laboratorio configuró en Cotizador -> Lista
    // de Precios -> "Monedas para la Súper Caja" (no solo una moneda
    // adicional) — útil en zona de frontera donde un mismo cliente paga
    // combinando, por ejemplo, dólares + bolívares + pesos colombianos.
    // Sigue siendo solo una calculadora: no registra ningún pago.
    function abrirCalculadoraCambio(montoInicial) {
      var monedaBase = C.monedaBaseLabel(tenant);
      var wrap = U.openModal(
        '<h3 class="modal-title">🧮 Calculadora de Cambio</h3>' +
        '<p class="text-muted" style="margin-top:0">Solo calcula — no registra ningún pago. Para eso, usa "Registrar Pago" / "Agregar Abono" como siempre.</p>' +
        '<div class="field"><label>Total a Cobrar (' + U.esc(monedaBase) + ")</label><input type='text' inputmode='decimal' id='cc-total' value='" + (montoInicial || 0) + "'/></div>" +
        U.htmlPagoMultiMoneda("cc") +
        '<div class="flex justify-between" style="margin-top:16px"><button class="btn btn-primary" data-modal-close>Listo</button></div>',
        { lg: true }
      );
      var inpTotal = wrap.querySelector("#cc-total");
      var pagoMulti = U.wirePagoMultiMoneda("cc", {
        tenant: tenant,
        metodosHtml: window.BIO_ORDER_PAGOS.opcionesMetodoPagoHtml(tenant),
        montoObjetivoBase: function () { return U.parseMonto(inpTotal.value) || 0; },
        pctRecargoCashea: 0,
        fmtMonto: function (n) { return fmtMoneda(n) + (equivTexto(n) ? ' <span class="text-muted" style="font-size:11px">(' + equivTexto(n) + ")</span>" : ""); }
      });
      inpTotal.addEventListener("input", function () { pagoMulti.refrescar(); });
    }

    // El cajero puede dejar cambio/vueltos en varias monedas a la vez al
    // empezar el turno (típico en Venezuela: Bs + USD + COP) — si el
    // laboratorio configuró más de una moneda en la Súper Caja (Cotizador
    // → Lista de Precios → "Monedas para la Súper Caja"), aquí se declara
    // cuánto hay en CADA una, no un solo monto en la moneda base como
    // antes. Con una sola moneda configurada, se ve exactamente igual que
    // siempre (un solo campo).
    function abrirModalApertura() {
      var monedas = C.monedasPagoEfectivas(tenant);
      var monedaBase = C.monedaBaseLabel(tenant);
      var multiMoneda = monedas.length > 1;
      var wrap = U.openModal(
        '<h3 class="modal-title">Abrir Caja</h3>' +
        '<p class="text-muted" style="margin-top:0">Cuenta el efectivo que vas a dejar en la caja para empezar el turno (vueltos/cambio)' + (multiMoneda ? ", en cada moneda que vayas a manejar" : "") + '.</p>' +
        (multiMoneda
          ? monedas.map(function (m) {
              return '<div class="field"><label>Base Inicial en <b>' + U.esc(m.codigo) + "</b></label><input type='text' inputmode='decimal' data-ap-moneda='" + U.esc(m.codigo) + "' value='0'/></div>";
            }).join("") + '<p id="ap-equivalente" class="text-muted" style="font-size:12.5px;margin-top:4px"></p>'
          : '<div class="field"><label>Base Inicial (efectivo)</label><input type="text" inputmode="decimal" data-ap-moneda="' + U.esc(monedaBase) + '" value="0"/></div>') +
        '<div class="flex justify-between" style="margin-top:16px"><button class="btn btn-ghost" data-modal-close>Cancelar</button><button class="btn btn-primary" id="ap-confirmar">Abrir Caja</button></div>'
      );
      var inputsMoneda = wrap.querySelectorAll("[data-ap-moneda]");
      function leerPorMoneda() {
        var out = {};
        inputsMoneda.forEach(function (inp) { out[inp.dataset.apMoneda] = U.parseMonto(inp.value) || 0; });
        return out;
      }
      function totalEnBase(porMoneda) {
        return monedas.reduce(function (acc, m) {
          var monto = porMoneda[m.codigo] || 0;
          if (!monto) return acc;
          var enBase = m.codigo === monedaBase ? monto : C.convertirMonedaCajaABase(tenant, m, monto);
          return acc + (enBase === null || isNaN(enBase) ? 0 : enBase);
        }, 0);
      }
      var elEquivalente = wrap.querySelector("#ap-equivalente");
      function actualizarEquivalente() {
        if (!elEquivalente) return;
        elEquivalente.textContent = "Equivale en total a " + fmtMoneda(round2(totalEnBase(leerPorMoneda()))) + " (" + monedaBase + ").";
      }
      inputsMoneda.forEach(function (inp) { inp.addEventListener("input", actualizarEquivalente); });
      actualizarEquivalente();
      wrap.querySelector("#ap-confirmar").addEventListener("click", function () {
        var porMoneda = leerPorMoneda();
        var base = round2(totalEnBase(porMoneda));
        var res = S.caja.abrirTurno(tenant.id, sedeId, session.nombre, session.userId || session.id, base, multiMoneda ? porMoneda : null);
        if (res.error) { U.toast(res.error, "error"); return; }
        var detalleMonedas = multiMoneda
          ? " (" + Object.keys(porMoneda).filter(function (k) { return porMoneda[k]; }).map(function (k) { return fmtEnMoneda(k, porMoneda[k]); }).join(", ") + ")"
          : "";
        S.addAudit(session.tenantId, session.nombre, session.rol, "ABRIR_CAJA", "caja", res.turno.id,
          "Abrió la caja" + (sedeId ? " de " + (C.sedePorId(tenant, sedeId) ? C.sedePorId(tenant, sedeId).nombre : sedeId) : "") + " con una base de " + fmtMoneda(base) + detalleMonedas + ".");
        U.closeModal(wrap);
        U.toast("Caja abierta.", "success");
        build();
      });
    }

    function abrirModalMovimiento(turno, tipo) {
      var titulo = tipo === "ingreso" ? "Ingreso Manual de Caja" : "Egreso Manual de Caja (Caja Menor)";
      var monedasPago = C.monedasPagoEfectivas(tenant);
      var monedaBase = C.monedaBaseLabel(tenant);
      // Selector de moneda solo si el laboratorio programó más de una en
      // la Súper Caja (ver "Monedas para la Súper Caja" en Cotizador ->
      // Precios) — un ingreso/egreso manual (ej. un domicilio pagado en
      // efectivo) puede salir en cualquiera de esas monedas, no solo en la
      // moneda base (caso real reportado: "solo deja dólares" cuando el
      // laboratorio sí programó varias monedas para su caja).
      var selectorMonedaHtml = monedasPago.length > 1
        ? '<div class="field"><label>Moneda</label><select id="mv-moneda">' +
          monedasPago.map(function (m) { return '<option value="' + U.esc(m.codigo) + '" ' + (m.codigo === monedaBase ? "selected" : "") + ">" + U.esc(m.codigo) + "</option>"; }).join("") +
          "</select></div>"
        : "";
      var wrap = U.openModal(
        '<h3 class="modal-title">' + titulo + "</h3>" +
        '<p class="text-muted" style="margin-top:0">' + (tipo === "ingreso" ? "Dinero que entró a caja y que NO viene del pago de una orden (ej. venta de un producto suelto)." : "Dinero que salió de caja en efectivo (ej. un domicilio, papelería, un gasto menor).") + "</p>" +
        '<div class="field"><label>Concepto</label><input type="text" id="mv-concepto" placeholder="Ej. Domicilio de papelería"/></div>' +
        '<div class="form-grid">' +
        '<div class="field"><label>Monto</label><input type="text" inputmode="decimal" id="mv-monto" value="0"/></div>' +
        selectorMonedaHtml +
        "</div>" +
        '<div class="flex justify-between" style="margin-top:16px"><button class="btn btn-ghost" data-modal-close>Cancelar</button><button class="btn btn-primary" id="mv-confirmar">Registrar</button></div>'
      );
      wrap.querySelector("#mv-confirmar").addEventListener("click", function () {
        var concepto = wrap.querySelector("#mv-concepto").value.trim();
        var montoOriginal = U.parseMonto(wrap.querySelector("#mv-monto").value) || 0;
        if (!concepto) { U.toast("Escribe el concepto del movimiento.", "error"); return; }
        if (montoOriginal <= 0) { U.toast("El monto debe ser mayor a cero.", "error"); return; }
        var selMoneda = wrap.querySelector("#mv-moneda");
        var codigoMoneda = selMoneda ? selMoneda.value : monedaBase;
        var esBase = codigoMoneda === monedaBase;
        var montoBase = montoOriginal;
        if (!esBase) {
          var mo = monedaObj(codigoMoneda);
          var convertido = mo ? C.convertirMonedaCajaABase(tenant, mo, montoOriginal) : null;
          if (convertido === null || isNaN(convertido)) { U.toast("Esa moneda no tiene tasa configurada — revisa la Súper Caja en Precios.", "error"); return; }
          montoBase = round2(convertido);
        }
        S.caja.agregarMovimiento(turno.id, {
          tipo: tipo, concepto: concepto, monto: montoBase, usuario: session.nombre,
          moneda: esBase ? "" : codigoMoneda, montoOriginal: esBase ? 0 : montoOriginal
        });
        S.addAudit(session.tenantId, session.nombre, session.rol, tipo === "ingreso" ? "CAJA_INGRESO_MANUAL" : "CAJA_EGRESO_MANUAL", "caja", turno.id,
          (tipo === "ingreso" ? "Registró un ingreso manual de " : "Registró un egreso manual de ") +
          (esBase ? fmtMoneda(montoBase) : fmtEnMoneda(codigoMoneda, montoOriginal) + " (" + fmtMoneda(montoBase) + ")") + " en caja (" + concepto + ").");
        U.closeModal(wrap);
        U.toast("Movimiento registrado.", "success");
        build();
      });
    }

    function abrirModalCierre(turno) {
      var r = resumenTurno(turno);
      var monedaBase = C.monedaBaseLabel(tenant);
      var multiMoneda = r.monedasEfectivo.length > 1;

      function enBase(moneda, monto) {
        if (moneda === monedaBase) return monto || 0;
        var mo = monedaObj(moneda);
        var v = mo ? C.convertirMonedaCajaABase(tenant, mo, monto || 0) : null;
        return v === null || isNaN(v) ? 0 : v;
      }

      var filasContadoHtml = multiMoneda
        ? '<h4 style="margin:4px 0 6px">Conteo físico por moneda</h4>' +
          '<p class="text-muted" style="margin:0 0 10px;font-size:12px">Se recibió efectivo en más de una moneda este turno — cuenta cada una por separado y el sistema calcula la diferencia total en ' + U.esc(monedaBase) + " con la tasa del día.</p>" +
          r.monedasEfectivo.map(function (m) {
            return '<div class="flex gap-2 wrap" style="align-items:end;margin-bottom:8px">' +
              '<div class="field" style="flex:1 1 220px;margin-bottom:0"><label>Contado en <b>' + U.esc(m) + '</b> <span class="text-muted">(esperado ' + fmtEnMoneda(m, r.esperadoPorMoneda[m]) + ")</span></label>" +
              '<input type="text" inputmode="decimal" data-ci-moneda="' + U.esc(m) + '" value="' + round2(r.esperadoPorMoneda[m]) + '"/></div>' +
              '<div class="text-muted" style="font-size:12.5px;padding-bottom:9px;min-width:160px;font-weight:700" data-ci-dif-moneda="' + U.esc(m) + '"></div>' +
              "</div>";
          }).join("")
        : '<div class="field"><label>Monto Contado en Efectivo (conteo físico)</label><input type="text" inputmode="decimal" data-ci-moneda="' + U.esc(monedaBase) + '" value="' + round2(r.esperado) + '"/></div>';

      var wrap = U.openModal(
        '<h3 class="modal-title">Cerrar Caja — Arqueo</h3>' +
        '<div class="table-wrap" style="margin-bottom:12px"><table><tbody>' +
        "<tr><td>Base Inicial</td><td style='text-align:right'>" + fmtMoneda(turno.baseInicial) + (turno.baseInicialPorMoneda ? '<div class="text-muted" style="font-size:11px">' + baseInicialTexto(turno) + "</div>" : "") + "</td></tr>" +
        "<tr><td>+ Efectivo recibido en órdenes</td><td style='text-align:right'>" + fmtMoneda(r.efectivoOrdenes) + "</td></tr>" +
        "<tr><td>+ Ingresos manuales</td><td style='text-align:right'>" + fmtMoneda(r.ingresosManual) + "</td></tr>" +
        "<tr><td>− Egresos manuales</td><td style='text-align:right'>" + fmtMoneda(r.egresosManual) + "</td></tr>" +
        "<tr style='font-weight:700'><td>= Esperado en Efectivo" + (multiMoneda ? " (equivalente en " + U.esc(monedaBase) + ")" : "") + "</td><td style='text-align:right'>" + fmtMoneda(r.esperado) + "</td></tr>" +
        "</tbody></table></div>" +
        htmlChipsMetodo(r.porMetodo, { titulo: "Recibido por otros métodos (no afecta el efectivo)", excluir: METODO_PAGO_LABEL.efectivo || "Efectivo" }) +
        filasContadoHtml +
        '<p id="ci-diferencia" class="text-muted" style="margin:8px 0 10px;font-weight:700"></p>' +
        '<div class="field"><label>Observaciones (opcional)</label><textarea id="ci-observaciones" rows="2" placeholder="Ej. Faltante por vuelto mal dado en la mañana"></textarea></div>' +
        '<div class="flex justify-between" style="margin-top:16px"><button class="btn btn-ghost" data-modal-close>Cancelar</button><button class="btn btn-primary" id="ci-confirmar">Cerrar Caja y Descargar PDF</button></div>',
        { lg: true }
      );
      var inputsMoneda = wrap.querySelectorAll("[data-ci-moneda]");
      var elDif = wrap.querySelector("#ci-diferencia");

      function leerContados() {
        var contados = {};
        inputsMoneda.forEach(function (inp) { contados[inp.dataset.ciMoneda] = U.parseMonto(inp.value) || 0; });
        return contados;
      }
      function actualizarDiferencia() {
        var contados = leerContados();
        var totalDifBase = 0;
        r.monedasEfectivo.forEach(function (m) {
          var contado = contados[m] || 0;
          var esperadoM = r.esperadoPorMoneda[m] || 0;
          var dif = round2(contado - esperadoM);
          totalDifBase += enBase(m, dif);
          if (multiMoneda) {
            var elLinea = wrap.querySelector('[data-ci-dif-moneda="' + m + '"]');
            if (elLinea) {
              if (Math.abs(dif) < 0.01) { elLinea.textContent = "Cuadra exacto."; elLinea.style.color = "var(--success, #0b8a4a)"; }
              else if (dif > 0) { elLinea.textContent = "Sobrante de " + fmtEnMoneda(m, dif); elLinea.style.color = "var(--warning, #c97d0d)"; }
              else { elLinea.textContent = "Faltante de " + fmtEnMoneda(m, Math.abs(dif)); elLinea.style.color = "var(--danger, #b91c1c)"; }
            }
          }
        });
        totalDifBase = round2(totalDifBase);
        var prefijo = multiMoneda ? "Diferencia total (equivalente en " + monedaBase + "): " : "";
        if (Math.abs(totalDifBase) < 0.01) { elDif.textContent = prefijo + "La caja cuadra exacto."; elDif.style.color = "var(--success, #0b8a4a)"; }
        else if (totalDifBase > 0) { elDif.textContent = prefijo + "Sobrante de " + fmtMoneda(totalDifBase) + "."; elDif.style.color = "var(--warning, #c97d0d)"; }
        else { elDif.textContent = prefijo + "Faltante de " + fmtMoneda(Math.abs(totalDifBase)) + "."; elDif.style.color = "var(--danger, #b91c1c)"; }
        return totalDifBase;
      }
      inputsMoneda.forEach(function (inp) { inp.addEventListener("input", actualizarDiferencia); });
      actualizarDiferencia();

      wrap.querySelector("#ci-confirmar").addEventListener("click", function () {
        var contados = leerContados();
        var observaciones = wrap.querySelector("#ci-observaciones").value.trim();
        var desglosePorMoneda = {};
        var montoContadoBaseTotal = 0;
        r.monedasEfectivo.forEach(function (m) {
          var contado = contados[m] || 0;
          var esperadoM = r.esperadoPorMoneda[m] || 0;
          desglosePorMoneda[m] = { esperado: round2(esperadoM), contado: round2(contado), diferencia: round2(contado - esperadoM) };
          montoContadoBaseTotal += enBase(m, contado);
        });
        montoContadoBaseTotal = round2(montoContadoBaseTotal);
        var cerrado = S.caja.cerrarTurno(turno.id, {
          usuario: session.nombre, usuarioId: session.userId || session.id, montoContado: montoContadoBaseTotal,
          montoEsperadoEfectivo: r.esperado, desglosePorMetodoPago: r.porMetodo, desglosePorMoneda: desglosePorMoneda, observaciones: observaciones
        });
        if (!cerrado) { U.toast("No se pudo cerrar la caja — intenta de nuevo.", "error"); return; }
        S.addAudit(session.tenantId, session.nombre, session.rol, "CERRAR_CAJA", "caja", turno.id,
          "Cerró la caja — esperado " + fmtMoneda(r.esperado) + ", contado " + fmtMoneda(montoContadoBaseTotal) + (cerrado.diferencia ? ", diferencia " + fmtMoneda(cerrado.diferencia) : ", sin diferencia") + ".");
        var bytes = window.BIO_PDF_CIERRE_CAJA.buildCierreCajaPDF(r.filas, tenant, turno.fechaApertura, turno.fechaCierre, null,
          { baseInicial: turno.baseInicial, porMoneda: desglosePorMoneda, observaciones: observaciones },
          { abiertoPor: turno.abiertoPor, cerradoPor: session.nombre });
        U.downloadBytes(bytes, "Cierre_Caja_" + new Date(turno.fechaCierre).toISOString().slice(0, 10) + ".pdf");
        U.closeModal(wrap);
        U.toast("Caja cerrada.", "success");
        build();
      });
    }

    build();
  };
})();
