/* BIOsoft — Vistas: Órdenes de Laboratorio */
(function () {
  "use strict";
  window.BIO_VIEWS = window.BIO_VIEWS || {};
  var U = BIO_UI, S = BIO_STORE, C = BIO_CATALOG, F = window.BIO_formHelpers;
  // Con decimales cuando el precio los tiene (típico en dólares, ej.
  // "$4,50") pero sin ",00" de sobra en precios redondos.
  // "$" es ambiguo en un laboratorio de Venezuela (que a diario maneja
  // bolívares, dólares y a veces pesos colombianos a la vez) — con el
  // código de la moneda base del laboratorio al lado (Bs/USD/COP, ver
  // fmtMonedaBase en catalog.js) no hay forma de confundirse. Colombia/
  // Ecuador/México se siguen viendo exactamente igual que siempre.
  function fmtMoneda(n) {
    return C.fmtMonedaBase(BIO_AUTH.currentTenant(), n);
  }
  // Igual que en Caja/Súper Caja: el equivalente de un monto en TODAS las
  // monedas configuradas para recibir pago (tenant.monedasCaja), no solo
  // en una — se usa en todos los textos de ayuda alrededor de un cobro
  // (Valor a Cobrar, saldo pendiente, copago, etc.) para que un laboratorio
  // con varias monedas vea siempre la misma información en Caja y en
  // Orden, sin tener que adivinar ni sacar cuentas.
  function fmtMonedaEquiv(tenant, n) {
    var extra = equivalentesTodasMonedasTexto(tenant, n);
    return extra ? ' <span class="text-muted" style="font-size:11px">(' + U.esc(extra) + ')</span>' : "";
  }
  // Mismo criterio que la Súper Caja (ver monedasDisponiblesPago en ui.js):
  // el equivalente de un monto en TODAS las monedas configuradas para
  // recibir pago, no solo en una — así "Valor a Cobrar" en Nueva Orden se
  // ve exactamente igual que lo que el cajero va a ver después al cobrar
  // esa misma orden en Caja, y no hay sorpresas de "¿y los pesos?".
  function equivalentesTodasMonedasTexto(tenant, montoBase) {
    return C.textoEquivalentesOtrasMonedas(tenant, montoBase, "≈");
  }
  // Igual estilo que Caja (ver lineasAbono en views-caja.js): cuánto se
  // recibió realmente en CADA moneda a lo largo de todos los abonos de
  // esta orden (el pago inicial también queda como el primer abono — ver
  // abrirReciboOrden), en SU moneda original, no ya convertido a la
  // moneda base — para que la pantalla de la orden muestre el mismo
  // desglose por moneda que ya ve el cajero en Caja. Si un abono tuvo
  // vuelto (se recibió más de lo que quedó aplicado), cada línea se
  // escala proporcionalmente para que la suma siga cuadrando exacto.
  function recibidoPorMonedaOrden(tenant, order) {
    var porMoneda = {};
    (order.abonos || []).forEach(function (abono) {
      var detalle = (abono.detalleMultiMoneda && abono.detalleMultiMoneda.length)
        ? abono.detalleMultiMoneda
        : [{ moneda: C.monedaBaseLabel(tenant), monto: abono.monto, montoBase: abono.monto }];
      var recibidoTotalBase = detalle.reduce(function (a, d) { return a + (d.montoBase != null ? d.montoBase : d.monto || 0); }, 0);
      var factor = (recibidoTotalBase > 0 && (abono.monto || 0) < recibidoTotalBase - 0.009) ? (abono.monto / recibidoTotalBase) : 1;
      detalle.forEach(function (d) {
        var moneda = d.moneda || C.monedaBaseLabel(tenant);
        var monto = Math.round((d.monto || 0) * factor * 100) / 100;
        if (monto > 0.009) porMoneda[moneda] = Math.round(((porMoneda[moneda] || 0) + monto) * 100) / 100;
      });
    });
    return porMoneda;
  }
  function fmtPorMonedaTexto(porMoneda) {
    var monedas = Object.keys(porMoneda);
    if (!monedas.length) return "";
    return monedas.map(function (m) { return m + " " + porMoneda[m].toLocaleString("es-CO", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }).join("  ·  ");
  }
  // Los de siempre (Efectivo, Transferencia, Tarjeta, Pago Móvil, Zelle,
  // Cashea solo en Venezuela) MÁS los que el propio laboratorio haya
  // agregado (ver "Métodos de Pago" en Configuración → Operación, y
  // C.metodosPagoEfectivos en catalog.js) — un solo lugar para toda la
  // lista, en vez de repetirla distinta en cada archivo.
  function metodosPagoDisponibles(tenant) {
    return C.metodosPagoEfectivos(tenant).map(function (m) { return m.codigo; });
  }
  // Recargo configurable por laboratorio (Configuración → Operación →
  // "Cashea") que se le suma al valor a pagar cuando el cliente elige
  // pagar con Cashea — exclusivo de laboratorios de Venezuela, igual que
  // el propio método de pago. 0 (o sin configurar) significa "sin recargo".
  function pctRecargoCashea(tenant) {
    return (tenant && tenant.pais === "VE" && tenant.casheaRecargoPorcentaje > 0) ? tenant.casheaRecargoPorcentaje : 0;
  }
  function opcionesMetodoPagoHtml(tenant) {
    var pct = pctRecargoCashea(tenant);
    return C.metodosPagoEfectivos(tenant).map(function (m) {
      var label = m.nombre + (m.codigo === "cashea" && pct > 0 ? " (+" + pct + "% de recargo)" : "");
      return '<option value="' + m.codigo + '">' + U.esc(label) + "</option>";
    }).join("");
  }

  // Se mantiene a nivel de módulo (no dentro de renderList) para que el
  // término de búsqueda sobreviva entre un re-render y otro (ej. al
  // registrar un pago desde la misma lista) — mismo patrón que el
  // buscador del catálogo en views-admin.js.
  var ordenesSearchTerm = "";
  // Mismo criterio que ordenesSearchTerm: a nivel de módulo para que el
  // filtro elegido (convenio y/o fecha) se mantenga al registrar un pago,
  // expandir una orden, o cualquier otra acción que vuelva a pintar la
  // lista — nadie quiere perder el filtro de "Convenio X, hoy" por hacer
  // clic en "Registrar Pago" de una fila.
  var ordenesFiltroConvenio = "";
  var ordenesFiltroFecha = "";
  // Igual que en la Bandeja de Resultados: qué filas de orden están
  // desplegadas mostrando sus exámenes, a nivel de módulo para que no se
  // cierren solas al registrar un pago u otra acción que vuelva a pintar
  // la lista.
  var ordenesExpandidas = {};

  // Fecha de la orden en formato "YYYY-MM-DD" EN HORA LOCAL del navegador
  // (igual que el valor que entrega un <input type="date">), para poder
  // comparar directo contra el filtro de fecha sin líos de zona horaria —
  // mismo criterio de "día" que ya usa la Bandeja de Resultados (claveDia).
  function fechaInputDe(fechaIso) {
    var d = new Date(fechaIso);
    var mm = String(d.getMonth() + 1).padStart(2, "0");
    var dd = String(d.getDate()).padStart(2, "0");
    return d.getFullYear() + "-" + mm + "-" + dd;
  }

  // Convenios para el filtro: se arman a partir de las órdenes que YA
  // existen (no del catálogo vigente de convenios activos) para que un
  // convenio desactivado o renombrado después siga apareciendo y
  // filtrando bien las órdenes viejas que quedaron con su nombre.
  function conveniosParaFiltro(ordenes) {
    var vistos = {};
    var lista = [];
    ordenes.forEach(function (o) {
      if (!o.convenioId || vistos[o.convenioId]) return;
      vistos[o.convenioId] = true;
      lista.push({ id: o.convenioId, nombre: o.convenioNombre || "Convenio" });
    });
    lista.sort(function (a, b) { return a.nombre.localeCompare(b.nombre); });
    return lista;
  }

  window.BIO_VIEWS.ordenes = function (root, param) {
    if (param && (param === "nueva" || param.indexOf("nueva-") === 0)) {
      var prefillId = param.indexOf("nueva-") === 0 ? param.replace("nueva-", "") : null;
      return renderNewOrder(root, prefillId);
    }
    if (param) return renderOrderDetail(root, param);
    renderList(root);
  };

  function renderList(root) {
    var session = BIO_AUTH.getSession();
    var tenant = BIO_AUTH.currentTenant();
    var todasLasOrdenes = BIO_AUTH.filtrarPorSedeActual(S.listOrders(session.tenantId));
    var mostrarSede = !!(tenant && tenant.multisede);
    var conPrecio = !!(tenant && tenant.mostrarPrecioOrden);
    // El estado de pago (Pagado / Pago pendiente) solo aplica donde se
    // genera Recibo de Pago (ver puedeReciboOrden más abajo) — así el
    // laboratorio ve de un vistazo, sin entrar a cada orden, cuáles
    // órdenes con cobro ya se pagaron y cuáles siguen pendientes, con un
    // botón directo para registrar el pago apenas el cliente pague — igual
    // que ya funciona en Cotizaciones (pestaña Historial).
    var conEstadoPago = conPrecio && puedeReciboOrden(tenant);
    // Buscador por nombre o cédula del paciente (también matchea el N° de
    // orden, de paso) — carga los pacientes UNA vez en un mapa por id, en
    // vez de llamar S.getPatient() por cada orden en cada tecla, para que
    // la búsqueda se sienta instantánea incluso con muchas órdenes.
    var pacientesPorId = {};
    S.listPatients(session.tenantId).forEach(function (p) { pacientesPorId[p.id] = p; });
    var term = U.normalizar(ordenesSearchTerm.trim());
    var convenios = conveniosParaFiltro(todasLasOrdenes);
    var hayFiltrosActivos = !!(term || ordenesFiltroConvenio || ordenesFiltroFecha);
    var orders = todasLasOrdenes.filter(function (o) {
      if (term) {
        var pac = pacientesPorId[o.patientId];
        var nombre = pac ? U.normalizar(U.nombreCompleto(pac)) : "";
        var documento = pac ? U.normalizar(String(pac.numeroDocumento || "")) : "";
        if (nombre.indexOf(term) === -1 && documento.indexOf(term) === -1 && U.normalizar(o.numeroOrden || "").indexOf(term) === -1) return false;
      }
      if (ordenesFiltroConvenio === "__particular" ? !!o.convenioId : (ordenesFiltroConvenio && o.convenioId !== ordenesFiltroConvenio)) return false;
      if (ordenesFiltroFecha && fechaInputDe(o.fechaOrden) !== ordenesFiltroFecha) return false;
      return true;
    });
    var colspanVacio = 7 + (conPrecio ? 1 : 0) + (conEstadoPago ? 1 : 0) + (mostrarSede ? 1 : 0);
    root.innerHTML =
      '<div class="card"><div class="card-header"><h3 class="card-title">Órdenes de Laboratorio (' + orders.length + (hayFiltrosActivos ? " de " + todasLasOrdenes.length : "") + ')</h3>' +
      '<div class="flex gap-2"><button class="btn btn-ghost btn-sm" id="btn-verificar-duplicados" title="Revisa que ningún número de orden esté repetido entre dos pacientes distintos">' + U.icon("history") + ' Verificar duplicados</button>' +
      '<button class="btn btn-ghost btn-sm" id="btn-restaurar-numeros" title="Restaura el número original de órdenes a las que el verificador de duplicados les cambió el número por error (falso positivo), confirmado por el historial de Auditoría">' + U.icon("history") + ' Restaurar números afectados</button>' +
      '<button class="btn btn-primary" id="btn-new-ord">' + U.icon("plus") + ' Nueva Orden</button></div></div>' +
      '<div class="flex gap-2 wrap items-center" style="margin-bottom:14px">' +
        '<div class="field" style="max-width:320px;margin-bottom:0"><input type="text" id="ord-buscar" placeholder="🔎 Buscar por nombre o cédula del paciente…" value="' + U.esc(ordenesSearchTerm) + '"/></div>' +
        '<div class="field" style="max-width:260px;margin-bottom:0"><select id="ord-filtro-convenio">' +
          '<option value="">🤝 Todos los convenios</option>' +
          '<option value="__particular">Particular (sin convenio)</option>' +
          convenios.map(function (c) { return '<option value="' + c.id + '">' + U.esc(c.nombre) + "</option>"; }).join("") +
        "</select></div>" +
        '<div class="field" style="margin-bottom:0"><input type="date" id="ord-filtro-fecha" title="Filtrar por fecha de la orden" value="' + U.esc(ordenesFiltroFecha) + '"/></div>' +
        (hayFiltrosActivos ? '<button type="button" class="btn btn-ghost btn-sm" id="ord-limpiar-filtros">' + U.icon("x") + " Limpiar filtros</button>" : "") +
      "</div>" +
      '<div class="table-wrap"><table><thead><tr><th>N° Orden</th><th>Paciente</th>' + (mostrarSede ? "<th>Sede</th>" : "") + '<th>Fecha</th><th>Prioridad</th><th># Exámenes</th>' + (conPrecio ? "<th>Valor a Cobrar</th>" : "") + (conEstadoPago ? "<th>Pago</th>" : "") + '<th>Estado</th><th></th></tr></thead><tbody>' +
      (orders.length ? orders.map(function (o) { return rowOrder(o, conPrecio, conEstadoPago, tenant, mostrarSede); }).join("") : '<tr><td colspan="' + colspanVacio + '" class="text-muted">' + (hayFiltrosActivos ? "Ninguna orden coincide con los filtros aplicados." : "No hay órdenes registradas.") + "</td></tr>") +
      "</tbody></table></div></div>";
    document.getElementById("ord-filtro-convenio").value = ordenesFiltroConvenio;
    document.getElementById("ord-filtro-convenio").addEventListener("change", function (e) { ordenesFiltroConvenio = e.target.value; renderList(root); });
    document.getElementById("ord-filtro-fecha").addEventListener("change", function (e) { ordenesFiltroFecha = e.target.value; renderList(root); });
    var btnLimpiarFiltros = document.getElementById("ord-limpiar-filtros");
    if (btnLimpiarFiltros) btnLimpiarFiltros.addEventListener("click", function () {
      ordenesSearchTerm = ""; ordenesFiltroConvenio = ""; ordenesFiltroFecha = "";
      renderList(root);
    });
    root.querySelectorAll("[data-toggle-orden]").forEach(function (el) {
      el.addEventListener("click", function () {
        var id = el.dataset.toggleOrden;
        ordenesExpandidas[id] = !ordenesExpandidas[id];
        renderList(root);
      });
    });
    // Marcar/quitar "muestra pendiente" por examen — para exámenes donde el
    // paciente debe traer la muestra después (ej. orina, coprológico,
    // esputo, semen): un botón simple para quien recibe muestras, sin clave
    // ni confirmación, porque no borra ni cambia ningún resultado.
    root.querySelectorAll("[data-toggle-muestra]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var partes = btn.dataset.toggleMuestra.split("|");
        var o = orders.filter(function (x) { return x.id === partes[0]; })[0];
        var ex = o && o.examenes[parseInt(partes[1], 10)];
        if (!ex) return;
        var exCat = C.examenEfectivo(ex.examId, tenant);
        ex.muestraPendiente = !ex.muestraPendiente;
        S.saveOrder(o);
        var session2 = BIO_AUTH.getSession();
        S.addAudit(session2.tenantId, session2.nombre, session2.rol, ex.muestraPendiente ? "MARK_SAMPLE_PENDING" : "CLEAR_SAMPLE_PENDING", "orden", o.id,
          (ex.muestraPendiente ? "Marcó como pendiente la muestra de " : "Registró que ya llegó la muestra de ") + exCat.nombre + " en la orden " + o.numeroOrden + ".");
        U.toast(ex.muestraPendiente ? "Muestra marcada como pendiente." : "Muestra registrada — ya no aparece como pendiente.", "success");
        renderList(root);
      });
    });
    document.getElementById("btn-new-ord").addEventListener("click", function () { location.hash = "#/ordenes/nueva"; });
    var btnVerificarDuplicados = document.getElementById("btn-verificar-duplicados");
    if (btnVerificarDuplicados) btnVerificarDuplicados.addEventListener("click", function () {
      var textoOriginal = btnVerificarDuplicados.innerHTML;
      btnVerificarDuplicados.disabled = true; btnVerificarDuplicados.innerHTML = "Verificando…";
      setTimeout(function () {
        try {
          var detectados = S.verificarYCorregirNumerosOrdenDuplicados(session.tenantId);
          if (!detectados.length) {
            U.toast("Todo en orden: ningún número de orden está repetido.", "success");
          } else {
            U.toast(detectados.length + " número(s) de orden duplicado(s) ENTRE PACIENTES DISTINTOS: " +
              detectados.map(function (d) { return d.numeroOrden; }).join(", ") +
              ". No se cambió nada automáticamente — revisa Trazabilidad y renumera a mano la que corresponda.", "error");
          }
        } catch (err) {
          console.error("BIOsoft: error al verificar números de orden duplicados ->", err);
          U.toast("No se pudo completar la verificación. Intenta de nuevo.", "error");
        } finally {
          btnVerificarDuplicados.disabled = false; btnVerificarDuplicados.innerHTML = textoOriginal;
        }
      }, 50);
    });
    var btnRestaurarNumeros = document.getElementById("btn-restaurar-numeros");
    if (btnRestaurarNumeros) btnRestaurarNumeros.addEventListener("click", function () {
      var textoOriginal = btnRestaurarNumeros.innerHTML;
      btnRestaurarNumeros.disabled = true; btnRestaurarNumeros.innerHTML = "Restaurando…";
      S.repararNumerosOrdenRevertidosPorFalsoPositivo(session.tenantId).then(function (restauradas) {
        if (!restauradas.length) {
          U.toast("No hay órdenes pendientes de restaurar.", "success");
        } else {
          U.toast(restauradas.length + " orden(es) restaurada(s) a su número original: " +
            restauradas.map(function (r) { return r.numeroQueTenia + " → " + r.numeroRestaurado; }).join(", "), "success");
          build();
        }
      }).catch(function (err) {
        console.error("BIOsoft: error al restaurar números de orden ->", err);
        U.toast("No se pudo completar la restauración. Intenta de nuevo.", "error");
      }).finally(function () {
        btnRestaurarNumeros.disabled = false; btnRestaurarNumeros.innerHTML = textoOriginal;
      });
    });
    var inputBuscar = document.getElementById("ord-buscar");
    inputBuscar.addEventListener("input", function (e) {
      ordenesSearchTerm = e.target.value;
      renderList(root);
    });
    // El foco se pierde en cada re-render (innerHTML rehace el input desde
    // cero) — se lo devolvemos y dejamos el cursor al final, para poder
    // seguir escribiendo sin que cada tecla obligue a hacer clic de nuevo.
    inputBuscar.focus();
    inputBuscar.setSelectionRange(inputBuscar.value.length, inputBuscar.value.length);
    root.querySelectorAll("[data-view]").forEach(function (b) { b.addEventListener("click", function () { location.hash = "#/ordenes/" + b.dataset.view; }); });
    root.querySelectorAll("[data-registrar-pago-orden]").forEach(function (b) {
      b.addEventListener("click", function () {
        var o = orders.filter(function (x) { return x.id === b.dataset.registrarPagoOrden; })[0];
        if (o) abrirReciboOrden(o, tenant, function () { renderList(root); });
      });
    });
    root.querySelectorAll("[data-reenviar-recibo-orden]").forEach(function (b) {
      b.addEventListener("click", function () {
        var o = orders.filter(function (x) { return x.id === b.dataset.reenviarReciboOrden; })[0];
        if (o) abrirReciboOrden(o, tenant, function () { renderList(root); });
      });
    });
    root.querySelectorAll("[data-agregar-abono-orden]").forEach(function (b) {
      b.addEventListener("click", function () {
        var o = orders.filter(function (x) { return x.id === b.dataset.agregarAbonoOrden; })[0];
        if (o) abrirAgregarAbono(o, tenant, function () { renderList(root); });
      });
    });
    // Para cuando una orden se creó de más por error (ej. dos veces
    // seguidas para el mismo paciente) — borra la orden completa, sin
    // dejar ningún rastro "cancelado" a la vista. No toca al paciente ni
    // a ningún otro dato. El botón ya no aparece para quien no tenga
    // permiso (ver BIO_AUTH.puedeEliminarOrdenes en la fila de arriba),
    // pero aun con permiso (o siendo Administrador) se exige la MISMA
    // clave de administrador que corregir/editar un resultado ya
    // validado, más el motivo — doble candado real, no solo un confirm()
    // de navegador que cualquiera podía aceptar sin pensar (caso real
    // pedido: "que sea todo muy pro para que haya seguridad").
    root.querySelectorAll("[data-eliminar-orden]").forEach(function (b) {
      b.addEventListener("click", function () {
        var o = orders.filter(function (x) { return x.id === b.dataset.eliminarOrden; })[0];
        if (!o) return;
        abrirConfirmacionEliminarOrden(o, root);
      });
    });
  }

  // Mismo patrón que abrirCorreccion() en views-results.js para corregir un
  // resultado ya validado: pide la clave de administrador del laboratorio
  // (BIO_AUTH.verificarClaveAdmin — ya es "sí" automático para el
  // superadmin) y el motivo, dejando trazabilidad completa en la
  // auditoría. Reemplaza al antiguo confirm() del navegador, que cualquiera
  // con el botón visible podía aceptar sin ninguna verificación real.
  function abrirConfirmacionEliminarOrden(o, root) {
    var pac = S.getPatient(o.patientId);
    var wrap = U.openModal(
      '<h3 class="modal-title">' + U.icon("lock") + " Eliminar Orden " + U.esc(o.numeroOrden) + "</h3>" +
      '<p class="text-muted">Vas a eliminar por completo la orden de <b>' + (pac ? U.esc(U.nombreCompleto(pac)) : "este paciente") + '</b>. Esta acción no se puede deshacer. Para continuar se requiere la clave de administrador del laboratorio y el motivo, dejando trazabilidad completa (usuario, fecha y hora).</p>' +
      '<div class="field"><label>Clave de administrador *</label><div class="password-field-wrap"><input type="password" id="eo-clave"/>' + U.passwordToggleBtnHtml() + "</div></div>" +
      '<div class="field"><label>Motivo de la eliminación *</label><textarea id="eo-motivo" placeholder="Ej: Orden duplicada por error, se creó dos veces para el mismo paciente."></textarea></div>' +
      '<div class="flex gap-2 justify-between"><button class="btn btn-ghost" data-modal-close>Cancelar</button><button class="btn btn-danger" id="eo-continuar">' + U.icon("trash") + " Eliminar Orden</button></div>"
    );
    wrap.querySelector("#eo-continuar").addEventListener("click", function () {
      var clave = wrap.querySelector("#eo-clave").value;
      var motivo = wrap.querySelector("#eo-motivo").value.trim();
      if (!motivo) { U.toast("Describe el motivo de la eliminación.", "error"); return; }
      if (!BIO_AUTH.verificarClaveAdmin(clave)) { U.toast("Clave de administrador incorrecta.", "error"); return; }
      S.deleteOrder(o.id);
      var session2 = BIO_AUTH.getSession();
      S.addAudit(session2.tenantId, session2.nombre, session2.rol, "DELETE_ORDER", "orden", o.id, "Eliminó la orden " + o.numeroOrden + ". Motivo: " + motivo);
      U.closeModal(wrap);
      U.toast("Orden eliminada.", "success");
      renderList(root);
    });
  }

  function rowOrder(o, conPrecio, conEstadoPago, tenant, mostrarSede) {
    var pac = S.getPatient(o.patientId);
    var celdaPago = "";
    if (conEstadoPago) {
      if (!o.valorCobrar) {
        celdaPago = "<td>—</td>";
      } else if (o.pago) {
        var saldoFila = C.saldoPendienteOrden(o);
        var esCreditoFila = o.pago.esCredito && !o.pago.tieneCopago;
        celdaPago = saldoFila > 0
          ? '<td><span class="badge badge-parcial">Parcial — Saldo ' + fmtMoneda(saldoFila) + '</span> <button class="btn btn-ghost btn-sm" style="margin-top:4px" data-agregar-abono-orden="' + o.id + '">' + U.icon("plus") + " Agregar Abono</button></td>"
          : esCreditoFila
          ? '<td><span class="badge badge-pendiente">🤝 A Crédito — Pendiente del Convenio</span> <button class="btn btn-ghost btn-sm" style="margin-top:4px" data-reenviar-recibo-orden="' + o.id + '" title="Reenviar el recibo de pago">' + U.icon("send") + " Recibo</button></td>"
          : '<td><span class="badge badge-validado">Pagado</span> <button class="btn btn-ghost btn-sm" style="margin-top:4px" data-reenviar-recibo-orden="' + o.id + '" title="Reenviar el recibo de pago">' + U.icon("send") + " Recibo</button></td>";
      } else {
        celdaPago = '<td><span class="badge badge-pendiente">Pago pendiente</span> <button class="btn btn-outline btn-sm" style="margin-top:4px" data-registrar-pago-orden="' + o.id + '">' + U.icon("check") + " Registrar Pago</button></td>";
      }
    }
    var abierto = !!ordenesExpandidas[o.id];
    var muestrasPendientes = o.examenes.filter(function (ex) { return ex.muestraPendiente; }).length;
    var colspanTotal = 7 + (conPrecio ? 1 : 0) + (conEstadoPago ? 1 : 0) + (mostrarSede ? 1 : 0);
    var celdaSede = mostrarSede ? "<td>" + (o.sedeId ? C.sedeTagHtml(tenant, o.sedeId) : '<span class="text-muted">—</span>') + "</td>" : "";
    var filaPrincipal = "<tr><td><b>" + o.numeroOrden + "</b>" + (o.convenioNombre ? '<div class="text-muted" style="font-size:11px">🤝 ' + U.esc(o.convenioNombre) + "</div>" : "") +
      (o.descuentoMonto > 0 ? '<div style="font-size:11px;color:var(--brand-primary);font-weight:600">🏷️ Descuento ' + (o.descuentoTipo === "porcentaje" ? (o.descuentoValorIngresado + "%") : fmtMoneda(o.descuentoValorIngresado)) + " (−" + fmtMoneda(o.descuentoMonto) + ")</div>" : "") +
      (muestrasPendientes ? '<div class="badge-muestra-pendiente-mini">🧪 Muestra pendiente' + (muestrasPendientes > 1 ? " (" + muestrasPendientes + ")" : "") + "</div>" : "") +
      "</td><td><span class=\"orden-paciente-toggle\" data-toggle-orden=\"" + o.id + "\">" + U.icon("chevron-down", "fila-grupo-chevron" + (abierto ? " abierto" : "")) + " " + (pac ? U.esc(U.nombreCompleto(pac)) : "—") + "</span></td>" + celdaSede + "<td>" + U.fmtFecha(o.fechaOrden) + "</td>" +
      '<td><span class="badge badge-' + (o.prioridad === "Urgente" ? "urgente" : "rutina") + '">' + o.prioridad + "</span></td>" +
      "<td>" + o.examenes.length + "</td>" + (conPrecio ? "<td>" + (o.valorCobrar ? fmtMoneda(o.valorCobrar) + fmtMonedaEquiv(tenant, o.valorCobrar) + (o.monedaPago ? ' <span class="text-muted" style="font-size:11px">· ' + o.monedaPago + "</span>" : "") : "—") + "</td>" : "") + celdaPago +
      "<td>" + window.BIO_badgeEstado(o.estadoGeneral) + '</td><td class="flex gap-2 wrap"><button class="btn btn-outline btn-sm" data-view="' + o.id + '">Ver</button>' +
      (BIO_AUTH.puedeEliminarOrdenes() ? '<button class="btn btn-ghost btn-sm" data-eliminar-orden="' + o.id + '" title="Eliminar esta orden (ej. se creó de más por error) — pide clave de administrador">' + U.icon("trash") + "</button>" : "") + "</td></tr>";
    if (!abierto) return filaPrincipal;
    return filaPrincipal + '<tr class="fila-examen-detalle"><td colspan="' + colspanTotal + '"><div class="orden-examenes-lista">' +
      o.examenes.map(function (ex, idx) {
        var exCat = C.examenEfectivo(ex.examId, tenant);
        var pendiente = !!ex.muestraPendiente;
        return '<div class="orden-examen-item">' +
          '<div class="orden-examen-info"><span class="orden-examen-nombre">' + U.esc(exCat.nombre) + "</span>" + window.BIO_badgeEstado(ex.estado === "en_proceso" ? "pendiente" : ex.estado) +
          (pendiente ? ' <span class="badge badge-muestra-pendiente">🧪 Muestra Pendiente</span>' : "") + "</div>" +
          '<div class="orden-examen-acciones">' + (pendiente
            ? '<button class="btn btn-primary btn-sm" data-toggle-muestra="' + o.id + "|" + idx + '">' + U.icon("check") + " Ya trajo la muestra</button>"
            : '<button class="btn btn-ghost btn-sm" data-toggle-muestra="' + o.id + "|" + idx + '" title="Márcalo si el paciente aún debe traer esta muestra (ej. orina, coprológico, esputo, semen)">🧪 Marcar muestra pendiente</button>') +
          "</div></div>";
      }).join("") +
      "</div></td></tr>";
  }

  // Paquetes de exámenes (ej. "Perfil Lipídico"): se crean en Cotizaciones
  // → "📦 Paquetes" — aquí solo se seleccionan y se EXPANDEN a sus exámenes
  // individuales al crear la orden (ver btn-save-order más abajo), porque
  // una orden necesita un renglón real por examen para captura de
  // resultados, permisos por sección y validación — un paquete es solo un
  // atajo de selección + precio con descuento, no puede quedar como un
  // solo "examen" opaco en la orden como sí se permite en una cotización.
  var SECCION_PAQUETES_ORDEN = { id: "paquetes-virtual", nombre: "📦 Paquetes" };

  function renderNewOrder(root, prefillId) {
    var session = BIO_AUTH.getSession();
    var tenant = BIO_AUTH.currentTenant();
    // La sede en uso ahora mismo (la propia de quien está restringido a
    // una, o la que un Administrador esté "viendo" — ver BIO_AUTH.sedeEnUso),
    // si hay alguna: con ella fija, el selector de Sede de esta orden queda
    // bloqueado en esa sede (ver el campo "Sede" más abajo).
    var sedeFijaOrden = BIO_AUTH.sedeEnUso();
    // Exámenes "🐾 Veterinaria" (ver C.duplicarExamenVeterinario en
    // catalog.js) solo tiene sentido ofrecerlos cuando el paciente de esta
    // orden es un Animal, y nunca mezclados con los exámenes humanos — ver
    // aplicarFiltroVeterinario(), que recalcula examenes/seccionesReales
    // cada vez que se elige un paciente distinto (mostrarSeleccionadoFinal
    // más abajo).
    var examenesTodos = C.examenesDisponibles(tenant);
    var examenes = examenesTodos;
    var paquetes = S.cotizador.listPaquetes(session.tenantId).filter(function (p) { return p.activo !== false && p.examenesIds && p.examenesIds.length; });
    var seccionesTodas = C.seccionesEfectivas(tenant);
    var seccionesReales = seccionesTodas;
    // Un paquete puede quedar "exclusivo" de un convenio en particular (se
    // define en Cotizaciones → 📦 Paquetes) — aquí solo debe verse cuando
    // ESE convenio esté seleccionado como convenio de la orden, nunca sin
    // convenio ni con otro. Un paquete sin convenio asignado es general y
    // siempre se ve, igual que antes.
    function paquetesVisibles() {
      return paquetes.filter(function (p) { return !p.convenioId || p.convenioId === convenioIdSel; });
    }
    function seccionesActuales() {
      return paquetesVisibles().length ? [SECCION_PAQUETES_ORDEN].concat(seccionesReales) : seccionesReales;
    }
    var patients = S.listPatients(session.tenantId);
    // Recalcula examenes/seccionesReales según si el paciente de la orden
    // es Animal (solo exámenes/sección "Veterinaria") u Humano (todo
    // menos "Veterinaria") — sin paciente aún elegido, por defecto se
    // asume Humano. Se llama al abrir el formulario (con el paciente
    // prefijado, si lo hay) y cada vez que se elige uno distinto.
    var filtroVeterinarioEsAnimal = false;
    function aplicarFiltroVeterinario(pacienteId) {
      // Si el laboratorio no activó Veterinaria (ver Configuración →
      // superadmin → "Laboratorios Cliente"), todo queda exactamente
      // igual que siempre — ni siquiera se evalúa esto.
      if (!tenant.veterinariaHabilitada) { examenes = examenesTodos; seccionesReales = seccionesTodas; filtroVeterinarioEsAnimal = false; return; }
      var pac = pacienteId ? S.getPatient(pacienteId) : null;
      filtroVeterinarioEsAnimal = !!(pac && pac.tipoPaciente === "animal");
      examenes = examenesTodos.filter(function (e) { return filtroVeterinarioEsAnimal ? e.seccion === "veterinaria" : e.seccion !== "veterinaria"; });
      seccionesReales = seccionesTodas.filter(function (s) { return filtroVeterinarioEsAnimal ? s.id === "veterinaria" : s.id !== "veterinaria"; });
    }
    aplicarFiltroVeterinario(prefillId);
    var selectedExams = []; // {examId}
    var selectedPaquetes = []; // {paqueteId}
    var seccionesInicio = seccionesActuales();
    var activeSection = seccionesInicio.length ? seccionesInicio[0].id : null;
    var searchTerm = "";
    // Precios ya configurados por el laboratorio (Cotizador → Lista de
    // Precios), para sugerir el "Valor a Cobrar" automáticamente según los
    // exámenes que se van marcando, en vez de dejarlo siempre en blanco para
    // digitarlo a mano. Sigue siendo editable: si quien registra la orden lo
    // cambia manualmente, ya no se vuelve a recalcular solo.
    var preciosPorId = {};
    // Si el laboratorio usa Multisede y esta sede tiene su propia lista de
    // precios (ver "Lista de Precios por Sede" en Cotizador), el "Valor a
    // Cobrar" sugerido debe salir de ESA lista, no de la general — se
    // recalcula también cada vez que cambia la sede elegida (ver
    // selSedeOrden más abajo). Al abrir el formulario se usa la sede fija
    // (sedeFijaOrden) como mejor estimado hasta que se elija una
    // explícitamente en el propio formulario.
    function cargarPreciosDeSede(sedeId) {
      preciosPorId = {};
      if (!tenant.mostrarPrecioOrden) return;
      S.cotizador.listPreciosEfectivos(session.tenantId, sedeId).forEach(function (p) { preciosPorId[p.examId] = p.precio; });
    }
    cargarPreciosDeSede(tenant.multisede ? sedeFijaOrden : "");
    var precioEditadoManualmente = false;
    // Convenio/aliado (empresa con precios especiales — ver "🤝 Convenios"
    // en Cotizaciones): opcional, para dejar la orden ligada a esa empresa.
    // Sirve tanto para sugerir el "Valor a Cobrar" con su precio especial
    // como para que, si más adelante se le crea un acceso de solo consulta
    // a esa empresa (rol "aliado"), esta orden aparezca en su portal.
    // Médicos Remitentes registrados (ver "Médicos Remitentes" en
    // Administración) — quedan disponibles para elegir aquí, pero nunca
    // obligan: quien registra la orden siempre puede escribir un nombre
    // libre para un médico que aún no está registrado. Solo cuando se
    // elige uno del catálogo la orden queda ligada a él (order.
    // medicoRemitenteId) para poder calcular su comisión más adelante en
    // "Comisiones a Médicos Remitentes" (Reportes Administrativos).
    var medicosRemitentes = S.medicos.list(session.tenantId).filter(function (m) { return m.activo !== false; });
    // Quién tomó la muestra: cualquier usuario activo del laboratorio
    // (nunca un "aliado", que es solo un acceso externo de consulta) — se
    // preselecciona a quien está registrando la orden ahora mismo, porque
    // en la mayoría de laboratorios es la misma persona, pero queda libre
    // para cambiarlo cuando sea otra (ej. recepción registra, bacteriólogo
    // toma la muestra). Dato opcional, solo informativo.
    var usuariosParaToma = S.listUsers(session.tenantId).filter(function (u) { return u.activo && u.rol !== "aliado"; })
      .sort(function (a, b) { return (a.nombre || "").localeCompare(b.nombre || ""); });
    var convenios = S.cotizador.listConvenios(session.tenantId).filter(function (c) { return c.activo; });
    var convenioPreciosPorConvenio = {};
    convenios.forEach(function (cv) {
      var mapa = {};
      S.cotizador.listConvenioPrecios(session.tenantId, cv.id).forEach(function (p) { mapa[p.examId] = p; });
      convenioPreciosPorConvenio[cv.id] = mapa;
    });
    var convenioIdSel = "";
    // Médico Remitente con "lista de precios exclusiva" o "descuento a sus
    // pacientes" configurado (ver "Médicos Remitentes" en Administración)
    // — funciona EXACTAMENTE como elegir un convenio, pero a través del
    // médico en vez de un convenio aparte: si el laboratorio ya eligió un
    // convenio explícito para esta orden, ESE manda siempre (es la
    // elección más específica de quien está registrando la orden); el
    // médico solo entra a jugar cuando no hay convenio elegido.
    function medicoSeleccionado() {
      if (!selMedicoRemitente || !selMedicoRemitente.value) return null;
      return medicosRemitentes.filter(function (m) { return m.id === selMedicoRemitente.value; })[0] || null;
    }
    function convenioEfectivoId() {
      if (convenioIdSel) return convenioIdSel;
      var m = medicoSeleccionado();
      if (m && m.listaExclusivaActiva && m.listaExclusivaConvenioId && convenioPreciosPorConvenio[m.listaExclusivaConvenioId]) return m.listaExclusivaConvenioId;
      return "";
    }
    // El descuento del médico (si no tiene lista exclusiva, o además de
    // ella) se calcula siempre sobre el precio YA resuelto por la lista
    // vigente (la Lista General, o la lista exclusiva del médico si
    // aplica) — nunca se combina con el descuento general de un CONVENIO
    // explícito, porque ese caso ya está resuelto por el convenio mismo.
    function descuentoMedicoPorcentaje() {
      if (convenioIdSel) return 0;
      var m = medicoSeleccionado();
      return (m && m.descuentoActivo && m.descuentoPorcentaje > 0) ? m.descuentoPorcentaje : 0;
    }
    function precioConConvenio(examId) {
      var base = preciosPorId[examId] || 0;
      var convenioEfectivo = convenioEfectivoId();
      var precio = base;
      if (convenioEfectivo) {
        var convenio = convenios.filter(function (c) { return c.id === convenioEfectivo; })[0];
        var especial = (convenioPreciosPorConvenio[convenioEfectivo] || {})[examId];
        if (especial) precio = especial.modo === "fijo" ? especial.valor : Math.max(0, base * (1 - especial.valor / 100));
        else if (convenio && convenio.descuentoGeneral > 0) precio = Math.max(0, base * (1 - convenio.descuentoGeneral / 100));
      }
      var descMedico = descuentoMedicoPorcentaje();
      if (descMedico > 0) precio = Math.max(0, precio * (1 - descMedico / 100));
      return precio;
    }
    // Igual que precioConConvenio(), pero para un PAQUETE: el descuento/
    // recargo general del convenio (o del médico) no se le aplica solo (ya
    // trae su propio precio total curado por el laboratorio), pero una
    // tarifa exclusiva puntual definida para ESE paquete en ESA lista
    // (Cotizador → Convenios → 💲 Precios Especiales) sí tiene prioridad.
    function precioPaqueteConConvenio(paqueteId) {
      var paquete = paquetes.filter(function (p) { return p.id === paqueteId; })[0];
      var base = paquete ? (paquete.precio || 0) : 0;
      var convenioEfectivo = convenioEfectivoId();
      if (!convenioEfectivo) return base;
      var especial = (convenioPreciosPorConvenio[convenioEfectivo] || {})[paqueteId];
      if (!especial) return base;
      return especial.modo === "fijo" ? especial.valor : Math.max(0, base * (1 - especial.valor / 100));
    }

    root.innerHTML =
      '<div class="card">' +
        '<div class="card-header"><h3 class="card-title">Nueva Orden de Laboratorio</h3>' +
        '<a class="btn btn-ghost btn-sm" id="btn-cancel">Cancelar</a></div>' +
        '<div class="form-grid">' +
          '<div class="field" style="position:relative;grid-column:1/-1;max-width:420px">' +
            '<label>Paciente *</label>' +
            '<input type="text" id="patient-search" placeholder="Buscar por nombre o número de documento…" autocomplete="off"/>' +
            '<input type="hidden" id="f_patient_id" value="' + (prefillId || "") + '"/>' +
            '<div id="patient-results" class="hidden" style="position:absolute;z-index:15;top:100%;left:0;right:0;background:#fff;border:1px solid #cbd5e1;border-radius:8px;box-shadow:0 10px 24px rgba(15,23,42,.12);max-height:260px;overflow-y:auto;margin-top:4px"></div>' +
            '<div id="patient-selected" class="hidden" style="margin-top:8px;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:9px 12px">' +
              '<span id="patient-selected-txt" style="font-weight:600;font-size:13.5px"></span>' +
              '<span style="display:flex;gap:14px">' +
                '<button type="button" class="btn btn-ghost btn-sm" id="btn-edit-selected-patient" style="padding:2px 8px;font-size:11.5px">' + U.icon("edit") + ' Editar datos</button>' +
                '<button type="button" class="btn btn-ghost btn-sm" id="btn-change-selected-patient" style="padding:2px 8px;font-size:11.5px">✕ Cambiar</button>' +
              "</span>" +
            "</div>" +
            // Aviso cuando este paciente YA tiene una orden creada hoy
            // mismo (ver ordenesHoyDelPaciente más abajo) — pensado para
            // pacientes que vuelven varias veces el mismo día (ej. una
            // muestra en ayunas en la mañana y otra en la tarde): en vez de
            // crear dos órdenes sueltas sin darse cuenta, se puede agregar
            // el examen nuevo directo a la orden de hoy que ya existe.
            '<div id="patient-orden-hoy-banner" class="hidden" style="margin-top:8px;background:#fff7ed;border:1px solid #fdba74;border-radius:8px;padding:10px 12px;font-size:12.5px;color:#7c2d12"></div>' +
          "</div>" +
          F.sel("prioridad", "Prioridad", C.PRIORIDADES.map(function (p) { return "<option>" + p + "</option>"; }).join("")) +
          '<div class="field"><label>Médico Remitente</label><select id="f_medicoRemitenteId">' +
            '<option value="">✏️ Escribir un nombre (no registrado)</option>' +
            medicosRemitentes.map(function (m) { return '<option value="' + m.id + '">' + U.esc(m.nombre) + "</option>"; }).join("") +
            "</select>" +
            '<input id="f_medicoRemitenteTexto" placeholder="Nombre del médico" style="margin-top:6px"/></div>' +
          '<div class="field"><label>Tomado por (opcional)</label><select id="f_tomadoPorId">' +
            '<option value="">Sin especificar</option>' +
            usuariosParaToma.map(function (u) { return '<option value="' + u.id + '" ' + (u.id === session.userId ? "selected" : "") + ">" + U.esc(u.nombre) + "</option>"; }).join("") +
            "</select></div>" +
          F.sel("procedencia", "Procedencia", C.PROCEDENCIAS.map(function (p) { return "<option>" + p + "</option>"; }).join("")) +
          // Sede/Toma de Muestra (ver tenant.multisede/tomasMuestraHabilitado
          // en catalog.js): dónde se tomó ESTA muestra en particular — queda
          // fijo desde que se crea la orden, igual que el convenio o el
          // médico remitente. Si quien registra la orden está "parado" en
          // una sede puntual (ya sea porque tiene esa sede asignada —
          // session.sedeId, ver "Sede a la que pertenece" en Usuarios — o
          // porque es un Administrador "viendo" una en particular, ver
          // BIO_AUTH.sedeVistaAdmin en el selector del Panel Principal), el
          // selector queda bloqueado en esa sede y no se puede cambiar: así
          // nunca se crea por error una orden "de" otra sede a la que luego
          // ni siquiera se podría volver a entrar (ver
          // BIO_AUTH.filtrarPorSedeActual, que aísla los listados de cada
          // vista — órdenes, resultados, hojas de trabajo, dashboard). Solo
          // viendo "Todas las sedes" el selector queda libre para elegir.
          (tenant.multisede ? '<div class="field"><label>Sede</label><select id="f_sedeId" ' + (sedeFijaOrden ? "disabled" : "") + '>' +
            (sedeFijaOrden ? "" : '<option value="">Selecciona la sede…</option>') +
            C.sedesEfectivas(tenant).filter(function (s) { return s.activa !== false || s.id === sedeFijaOrden; }).map(function (s) {
              var preseleccionada = s.id === sedeFijaOrden;
              return '<option value="' + s.id + '" ' + (preseleccionada ? "selected" : "") + ">" + U.esc(s.nombre) + "</option>";
            }).join("") + "</select></div>" : "") +
          (tenant.tomasMuestraHabilitado ? '<div class="field"><label>Toma de Muestra</label><select id="f_tomaMuestraId"><option value="">Sin especificar</option></select></div>' : "") +
          F.inp("diagnostico", "Diagnóstico / Motivo", "") +
          (tenant.pais === "CO" ? F.inp("numAutorizacion", "N° de Autorización (si aplica, para RIPS)", "") + F.inp("diagnosticoCIE10", "Código CIE-10 (opcional, para RIPS)", "") : "") +
          '<div class="field" style="grid-column:1/-1"><label>Observaciones Clínicas (opcional)</label>' +
            '<textarea id="f_observacionesClinicas" rows="2" placeholder="Ej: Paciente en ayuno de 10h, antecedente de diabetes, sospecha de…"></textarea>' +
            '<span class="text-muted" style="font-size:11px">El bioanalista las verá al ingresar los resultados — útil para orientar el resultado sin tener que llamar al médico.</span></div>' +
          (convenios.length ? '<div class="field"><label>Convenio / Empresa Aliada (opcional)</label><select id="f_convenio"><option value="">Sin convenio (particular)</option>' +
            convenios.map(function (c) { return '<option value="' + c.id + '">' + U.esc(c.nombre) + "</option>"; }).join("") + "</select></div>" : "") +
          // Solo tiene sentido para una orden de convenio: si el paciente
          // paga de contado, sigue el flujo normal de siempre (Recibo de
          // Pago pide confirmar cuánto pagó). Si es a crédito, la orden
          // queda marcada como cargo al convenio desde ya — sin pedir pago
          // al paciente — y aparece como PENDIENTE en Cartera por Convenio
          // y demás reportes, hasta que se le cobre al convenio.
          (convenios.length && tenant.mostrarPrecioOrden ? '<div class="field" id="campo-forma-pago-convenio" style="display:none"><label>Forma de Pago del Convenio</label><select id="f_formaPagoConvenio">' +
            '<option value="contado">Contado (el paciente paga ahora)</option>' +
            '<option value="credito">Crédito (queda pendiente — se le cobra al convenio después)</option>' +
            "</select></div>" : "") +
          // Descuento puntual de la orden (distinto del descuento por
          // Convenio, que ya viene incluido en el precio de cada examen —
          // ver precioConConvenio): este es para un cliente particular, o
          // para un extra sobre un convenio, decidido aquí mismo al crear
          // la orden. Se resta del total calculado y queda visible tanto
          // en el resumen de abajo como en el recibo que se le entrega al
          // paciente (ver pdf-recibo-orden.js) — a propósito nunca se
          // esconde, al contrario del recargo de Cashea.
          (tenant.mostrarPrecioOrden ? campoDescuentoHtml() : "") +
          (tenant.mostrarPrecioOrden ? '<div class="field"><label>Valor a Cobrar</label>' +
            '<div id="resumen-cobro"></div>' +
            '<input id="f_valorCobrar" type="text" inputmode="decimal" value=""/>' +
            '<span class="text-muted" style="font-size:11px" id="valorCobrar-hint">Se calcula solo según los exámenes que selecciones y el descuento indicado — puedes ajustarlo a mano.</span>' +
            '<span class="text-muted" style="font-size:11px;display:block" id="valorCobrar-equiv"></span></div>' : "") +
          // Solo aparece en laboratorios que definieron un valor en
          // Configuración → Operación → "Valor de la Cuota Administrativa"
          // — un cargo adicional fijo, opcional, que se suma al Valor a
          // Cobrar y queda como línea aparte en el Recibo/Factura.
          (tenant.mostrarPrecioOrden && tenant.cuotaAdministrativaValor > 0
            ? '<div class="field"><label class="flex gap-2" style="align-items:center;font-weight:400"><input type="checkbox" id="f_cuotaAdmin" style="width:auto"/> Incluir Cuota Administrativa (' + fmtMoneda(tenant.cuotaAdministrativaValor) + ')</label></div>'
            : "") +
          // Cuando el laboratorio recibe pago en más de una moneda (ver
          // "Monedas para la Súper Caja" en Cotizador — tenant.monedasCaja
          // — y/o la Moneda Adicional clásica), se deja elegir por orden en
          // cuál piensa pagar el paciente, para poder cuadrar caja al final
          // del día. Usa SIEMPRE la misma lista que ya ve el cajero en Caja
          // / Recibo de Pago (C.monedasPagoEfectivas), nunca una lista fija
          // aparte, para que esta pantalla y Caja jamás se vean distintas.
          // Por defecto se preselecciona la moneda base del laboratorio.
          (tenant.mostrarPrecioOrden && C.monedasPagoEfectivas(tenant).length > 1 ? F.sel("monedaPago", "Moneda de Pago",
            C.monedasPagoEfectivas(tenant).map(function (m) {
              var base = C.monedaBaseLabel(tenant);
              return '<option value="' + m.codigo + '" ' + (m.codigo === base ? "selected" : "") + ">" + m.codigo + "</option>";
            }).join("")) : "") +
        "</div>" +
        '<div style="margin:6px 0 10px"><a class="btn btn-outline btn-sm" id="btn-new-patient-inline">' + U.icon("plus") + ' Registrar paciente nuevo</a></div>' +
      "</div>" +

      '<div class="card" style="margin-top:16px">' +
        '<div class="card-header"><h3 class="card-title">Selección de Exámenes</h3><span class="text-muted" id="sel-count">0 seleccionados</span></div>' +
        '<div class="field" style="margin-bottom:12px"><input id="exam-search" placeholder="Buscar examen por nombre o código CUPS en todas las secciones…"/></div>' +
        '<div class="exam-picker">' +
          '<div class="exam-picker-sections" id="sec-list"></div>' +
          '<div class="exam-picker-list" id="exam-list"></div>' +
        "</div>" +
        '<p class="text-muted" style="font-size:11.5px;margin:10px 0 0">' + U.esc(C.catalogoDisclaimer(tenant.pais)) + "</p>" +
        '<div class="flex wrap gap-2" id="chips" style="margin-top:14px"></div>' +
      "</div>" +

      '<div style="height:64px"></div>' +
      '<div class="barra-acciones-flotante">' +
        '<button class="btn btn-ghost" id="btn-cancel-bottom">Cancelar</button>' +
        '<button class="btn btn-primary" id="btn-save-order">' + U.icon("check") + " Crear Orden</button>" +
      "</div>";

    document.getElementById("btn-cancel").addEventListener("click", function () { location.hash = "#/ordenes"; });
    document.getElementById("btn-cancel-bottom").addEventListener("click", function () { location.hash = "#/ordenes"; });
    document.getElementById("exam-search").addEventListener("input", function (e) { searchTerm = e.target.value; renderSections(); renderExams(); });

    // Buscador de paciente (por nombre o documento) en vez de una lista
    // desplegable con TODOS los pacientes del laboratorio — con miles de
    // pacientes registrados, ese <select> único se volvía lentísimo de
    // abrir y casi imposible de usar a mano. El paciente elegido SIGUE
    // editable desde aquí mismo (reutiliza el mismo formulario de
    // Pacientes → Editar, window.BIO_openPatientForm), para no tener que
    // salir a otra pantalla si hace falta corregirle algo antes de crear
    // la orden.
    (function () {
      var inpBusqueda = document.getElementById("patient-search");
      var elResultados = document.getElementById("patient-results");
      var elIdOculto = document.getElementById("f_patient_id");
      var elSeleccionado = document.getElementById("patient-selected");
      var elSeleccionadoTxt = document.getElementById("patient-selected-txt");
      var elOrdenHoyBanner = document.getElementById("patient-orden-hoy-banner");

      function normalizar(txt) {
        return (txt || "").toString().normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
      }
      function textoPaciente(p) {
        return p.tipoDocumento + " " + p.numeroDocumento + " — " + U.nombreCompleto(p);
      }
      // Las órdenes de HOY de este paciente (comparando solo la fecha, en
      // la misma sede que esta orden nueva va a quedar) — más reciente
      // primero, para ofrecer la de hoy más obvia si llega a tener más de
      // una.
      function ordenesHoyDelPaciente(patientId) {
        var hoy = new Date().toISOString().slice(0, 10);
        return BIO_AUTH.filtrarPorSedeActual(S.listOrders(session.tenantId)).filter(function (o) {
          return o.patientId === patientId && (o.fechaOrden || "").slice(0, 10) === hoy;
        }).sort(function (a, b) { return (b.fechaOrden || "").localeCompare(a.fechaOrden || ""); });
      }
      function actualizarAvisoOrdenHoy(p) {
        var ordenesHoy = ordenesHoyDelPaciente(p.id);
        if (!ordenesHoy.length) { elOrdenHoyBanner.classList.add("hidden"); elOrdenHoyBanner.innerHTML = ""; return; }
        var ordenHoy = ordenesHoy[0];
        elOrdenHoyBanner.classList.remove("hidden");
        elOrdenHoyBanner.innerHTML = "🔔 <b>" + U.esc(U.nombreCompleto(p).split(" ")[0]) + "</b> ya tiene la orden <b>" + ordenHoy.numeroOrden + "</b> creada hoy a las " +
          new Date(ordenHoy.fechaOrden).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" }) +
          ". ¿Quieres agregar los exámenes de esta vez a esa misma orden, o de verdad es una orden aparte (ej. una muestra distinta en otro momento del día)?" +
          '<div class="flex gap-2 wrap" style="margin-top:8px">' +
          '<button type="button" class="btn btn-primary btn-sm" id="btn-ir-orden-hoy" data-orden="' + ordenHoy.id + '">' + U.icon("plus") + " Agregar a la Orden " + ordenHoy.numeroOrden + "</button>" +
          '<button type="button" class="btn btn-ghost btn-sm" id="btn-ignorar-orden-hoy">Sí, es una orden aparte — continuar aquí</button>' +
          "</div>";
        var btnIr = document.getElementById("btn-ir-orden-hoy");
        if (btnIr) btnIr.addEventListener("click", function () {
          var pac = S.getPatient(p.id);
          abrirAgregarExamenesOrden(ordenHoy, pac, tenant, function () { location.hash = "#/ordenes/" + ordenHoy.id; });
        });
        var btnIgnorar = document.getElementById("btn-ignorar-orden-hoy");
        if (btnIgnorar) btnIgnorar.addEventListener("click", function () { elOrdenHoyBanner.classList.add("hidden"); });
      }
      function mostrarSeleccionadoFinal(p) {
        elIdOculto.value = p.id;
        elSeleccionadoTxt.textContent = (p.tipoPaciente === "animal" ? "🐾 " : "") + textoPaciente(p);
        elSeleccionado.classList.remove("hidden");
        inpBusqueda.classList.add("hidden");
        elResultados.classList.add("hidden");
        actualizarAvisoOrdenHoy(p);
        // El examen/sección "Veterinaria" solo se ofrece para un paciente
        // Animal — si se cambia de paciente (ej. "✕ Cambiar") y el
        // tipo cambia, el examen elegido de la lista anterior ya no
        // aplicaría, así que de paso se limpia la selección de exámenes.
        var eraAnimal = filtroVeterinarioEsAnimal;
        aplicarFiltroVeterinario(p.id);
        if (eraAnimal !== filtroVeterinarioEsAnimal) { selectedExams = []; selectedPaquetes = []; }
        activeSection = seccionesActuales().length ? seccionesActuales()[0].id : null;
        searchTerm = ""; var elBuscadorExam = document.getElementById("exam-search"); if (elBuscadorExam) elBuscadorExam.value = "";
        renderSections(); renderExams(); renderChips();
      }
      // "Registrar paciente nuevo" (ver más arriba, junto al buscador de
      // paciente): antes esto recargaba toda la pantalla (location.hash +
      // BIO_ROUTER.renderRoute()) para "refrescar" con el paciente recién
      // creado — pero eso reconstruye Nueva Orden desde cero, y cualquier
      // examen que ya se hubiera marcado ANTES de notar que el paciente no
      // existía se perdía en silencio (bug real reportado: "a veces no deja
      // crear la orden" — se volvía a ver la pantalla en blanco con la
      // lista de exámenes vacía, y al darle "Crear Orden" sin volver a
      // marcar nada salía "Selecciona al menos un examen o paquete"). Ahora
      // se agrega el paciente recién creado a la lista local y se
      // selecciona directo con mostrarSeleccionadoFinal, exactamente igual
      // que "✏️ Editar" un poco más abajo — la selección de exámenes que ya
      // llevaba queda intacta.
      var btnNewPatientInline = document.getElementById("btn-new-patient-inline");
      if (btnNewPatientInline) btnNewPatientInline.addEventListener("click", function () {
        window.BIO_openPatientForm(null, function (creado) {
          if (!creado) return;
          patients.push(creado);
          mostrarSeleccionadoFinal(creado);
        });
      });
      // Paso de confirmación "muy pro" al reconocer a un paciente que YA
      // existe (vuelve al laboratorio): antes de seguir armando la orden,
      // se le pregunta de una vez si su teléfono/correo siguen igual (el
      // dato que más cambia entre una visita y otra) y se le pide elegir
      // quién toma la muestra ESTA VEZ — nunca se asume en silencio que es
      // la misma persona de la última orden. Si nada cambió, "Continuar" es
      // un solo clic; si algo cambió, se corrige ahí mismo sin salir a otra
      // pantalla. "Editar otros datos" abre el formulario completo solo
      // para lo que no sea teléfono/correo (dirección, EPS, etc.).
      function mostrarSeleccionado(p) {
        var wrapConf = U.openModal(
          '<h3 class="modal-title">👤 ' + U.esc(U.nombreCompleto(p)) + ' ya está registrado</h3>' +
          '<p class="text-muted" style="margin-top:0">Confirma que su teléfono y correo sigan igual (o corrígelos de una vez) y elige quién toma la muestra esta vez.</p>' +
          '<div class="form-grid">' +
          U.telefonoInputHtml("confPacTelefono", "Teléfono / WhatsApp", p.celular, p.pais) +
          F.inp("confPacCorreo", "Correo Electrónico", p.email, false, "email") +
          "</div>" +
          '<div style="margin:0 0 14px"><button type="button" class="btn btn-ghost btn-sm" id="btn-conf-editar-otros">' + U.icon("edit") + " Editar otros datos del paciente (dirección, EPS, etc.)</button></div>" +
          '<div class="field"><label>🧪 Tomado por</label><select id="confPacTomadoPor">' +
          '<option value="">Sin especificar</option>' +
          usuariosParaToma.map(function (u) { return '<option value="' + u.id + '" ' + (u.id === session.userId ? "selected" : "") + ">" + U.esc(u.nombre) + "</option>"; }).join("") +
          "</select></div>" +
          '<div class="flex gap-2 justify-between" style="margin-top:16px">' +
          '<button type="button" class="btn btn-ghost" id="btn-conf-cambiar-paciente">✕ No es este paciente</button>' +
          '<button type="button" class="btn btn-primary" id="btn-conf-continuar">' + U.icon("check") + " Continuar</button>" +
          "</div>",
          {}
        );
        wrapConf.querySelector("#btn-conf-cambiar-paciente").addEventListener("click", function () { U.closeModal(wrapConf); mostrarBuscador(); });
        wrapConf.querySelector("#btn-conf-editar-otros").addEventListener("click", function () {
          U.closeModal(wrapConf);
          window.BIO_openPatientForm(p, function () {
            var actualizado = S.getPatient(p.id);
            if (actualizado) {
              var idx = patients.findIndex(function (x) { return x.id === p.id; });
              if (idx >= 0) patients[idx] = actualizado;
              mostrarSeleccionado(actualizado);
            }
          });
        });
        wrapConf.querySelector("#btn-conf-continuar").addEventListener("click", function () {
          var telefonoNuevo = U.leerTelefonoCompuesto(wrapConf, "confPacTelefono");
          var correoNuevo = wrapConf.querySelector("#f_confPacCorreo").value.trim();
          var patch = {};
          if (telefonoNuevo !== (p.celular || "")) patch.celular = telefonoNuevo;
          if (correoNuevo !== (p.email || "")) patch.email = correoNuevo;
          var pFinal = p;
          if (Object.keys(patch).length) {
            pFinal = S.updatePatient(p.id, patch) || p;
            var idxPatch = patients.findIndex(function (x) { return x.id === p.id; });
            if (idxPatch >= 0) patients[idxPatch] = pFinal;
          }
          var selTomadoPorConf = wrapConf.querySelector("#confPacTomadoPor");
          var elTomadoPorForm = document.getElementById("f_tomadoPorId");
          if (elTomadoPorForm && selTomadoPorConf) elTomadoPorForm.value = selTomadoPorConf.value;
          U.closeModal(wrapConf);
          mostrarSeleccionadoFinal(pFinal);
        });
      }
      function mostrarBuscador() {
        elIdOculto.value = "";
        elSeleccionado.classList.add("hidden");
        elOrdenHoyBanner.classList.add("hidden");
        inpBusqueda.classList.remove("hidden");
        inpBusqueda.value = "";
        inpBusqueda.focus();
      }
      function renderResultados(termino) {
        var t = normalizar(termino);
        if (!t) { elResultados.classList.add("hidden"); elResultados.innerHTML = ""; return; }
        var encontrados = patients.filter(function (p) {
          return normalizar(U.nombreCompleto(p)).indexOf(t) !== -1 || normalizar(p.numeroDocumento).indexOf(t) !== -1;
        }).slice(0, 20);
        if (!encontrados.length) {
          elResultados.innerHTML = '<div class="text-muted" style="padding:12px;font-size:12.5px">Sin coincidencias — puedes "Registrar paciente nuevo" abajo.</div>';
        } else {
          elResultados.innerHTML = encontrados.map(function (p) {
            return '<div class="patient-result-item" data-pid="' + p.id + '" style="padding:9px 12px;cursor:pointer;border-bottom:1px solid #f1f5f9;font-size:13px">' + U.esc(textoPaciente(p)) + "</div>";
          }).join("");
          elResultados.querySelectorAll("[data-pid]").forEach(function (el) {
            el.addEventListener("mouseenter", function () { el.style.background = "#f8fafc"; });
            el.addEventListener("mouseleave", function () { el.style.background = ""; });
            el.addEventListener("click", function () {
              var p = patients.filter(function (x) { return x.id === el.dataset.pid; })[0];
              if (p) mostrarSeleccionado(p);
            });
          });
        }
        elResultados.classList.remove("hidden");
      }
      inpBusqueda.addEventListener("input", function (e) { renderResultados(e.target.value); });
      inpBusqueda.addEventListener("focus", function () { if (inpBusqueda.value) renderResultados(inpBusqueda.value); });
      document.addEventListener("click", function (e) {
        if (!elResultados.contains(e.target) && e.target !== inpBusqueda) elResultados.classList.add("hidden");
      });
      document.getElementById("btn-change-selected-patient").addEventListener("click", mostrarBuscador);
      document.getElementById("btn-edit-selected-patient").addEventListener("click", function () {
        var p = patients.filter(function (x) { return x.id === elIdOculto.value; })[0];
        if (!p) return;
        window.BIO_openPatientForm(p, function () {
          var actualizado = S.getPatient(p.id);
          if (actualizado) {
            var idx = patients.findIndex(function (x) { return x.id === p.id; });
            if (idx >= 0) patients[idx] = actualizado;
            mostrarSeleccionadoFinal(actualizado);
          }
        });
      });

      // Un paciente que llega PREELEGIDO (ej. botón "Nueva Orden" desde su
      // propio perfil) sigue siendo un paciente que ya existe — se le pide
      // la misma confirmación rápida de datos y "Tomado por" que a uno
      // elegido por el buscador, nunca se salta ese paso solo porque ya
      // venía preseleccionado.
      var prefillPaciente = prefillId ? patients.filter(function (p) { return p.id === prefillId; })[0] : null;
      if (prefillPaciente) mostrarSeleccionado(prefillPaciente); else mostrarBuscador();
    })();

    var selMedicoRemitente = document.getElementById("f_medicoRemitenteId");
    var inpMedicoRemitenteTexto = document.getElementById("f_medicoRemitenteTexto");
    function actualizarCampoMedicoRemitente() { inpMedicoRemitenteTexto.style.display = selMedicoRemitente.value ? "none" : ""; }
    selMedicoRemitente.addEventListener("change", function () {
      actualizarCampoMedicoRemitente();
      // Un médico con lista de precios exclusiva o descuento propio (ver
      // "Médicos Remitentes" en Administración) cambia el precio mostrado
      // en cuanto se elige, igual que elegir un convenio — solo si no hay
      // un convenio explícito ya elegido en esta orden (ver
      // convenioEfectivoId()).
      precioEditadoManualmente = false;
      renderExams();
      renderChips();
      sugerirValorCobrar();
    });
    actualizarCampoMedicoRemitente();

    // Sede / Toma de Muestra: la lista de tomas de muestra depende de la
    // sede elegida (si el laboratorio usa Multisede) — se repinta cada vez
    // que cambia la sede, para no ofrecer una toma de otra sede distinta.
    var selSedeOrden = document.getElementById("f_sedeId");
    var selTomaMuestra = document.getElementById("f_tomaMuestraId");
    function renderTomasMuestraOrden() {
      if (!selTomaMuestra) return;
      var sedeElegida = selSedeOrden ? selSedeOrden.value : undefined;
      var tomas = C.tomasMuestraEfectivas(tenant, tenant.multisede ? sedeElegida : undefined).filter(function (t) { return t.activa !== false; });
      selTomaMuestra.innerHTML = '<option value="">Sin especificar</option>' +
        tomas.map(function (t) { return '<option value="' + t.id + '">' + U.esc(t.nombre) + "</option>"; }).join("");
    }
    if (selSedeOrden) selSedeOrden.addEventListener("change", renderTomasMuestraOrden);
    if (selSedeOrden) selSedeOrden.addEventListener("change", function () {
      cargarPreciosDeSede(selSedeOrden.value);
      precioEditadoManualmente = false;
      renderSections(); renderExams(); renderChips(); sugerirValorCobrar();
    });
    renderTomasMuestraOrden();

    function renderSections() {
      document.getElementById("sec-list").innerHTML = seccionesActuales().map(function (s) {
        var count = s.id === SECCION_PAQUETES_ORDEN.id ? selectedPaquetes.length : selectedExams.filter(function (id) { return C.examenEfectivo(id, tenant).seccion === s.id; }).length;
        return '<div class="sec-item ' + (!searchTerm && s.id === activeSection ? "active" : "") + '" data-sec="' + s.id + '">' + s.nombre + (count ? ' <span class="badge badge-validado" style="margin-left:4px">' + count + "</span>" : "") + "</div>";
      }).join("");
      document.querySelectorAll(".sec-item").forEach(function (el) {
        el.addEventListener("click", function () {
          activeSection = el.dataset.sec; searchTerm = ""; document.getElementById("exam-search").value = "";
          renderSections(); renderExams();
        });
      });
    }

    function renderExams() {
      var term = U.normalizar(searchTerm.trim());
      // "📦 Paquetes" es una sección propia con su propia lista de
      // casillas (una por paquete, no por examen) — no se mezcla con la
      // búsqueda general de exámenes individuales, igual que en el
      // Cotizador.
      if (!term && activeSection === SECCION_PAQUETES_ORDEN.id) {
        var visibles = paquetesVisibles();
        document.getElementById("exam-list").innerHTML = visibles.length ? visibles.map(function (p) {
          var checked = selectedPaquetes.indexOf(p.id) !== -1;
          var cant = p.examenesIds.length;
          var incluidos = p.examenesIds.map(function (id) { var e = C.examenPorId(id) || C.examenEfectivo(id, tenant); return e ? e.nombre : null; }).filter(Boolean).join(", ");
          var precioRegular = p.precio || 0;
          var precio = precioPaqueteConConvenio(p.id);
          var tieneDescuento = precio !== precioRegular;
          return '<label class="exam-row"><input type="checkbox" data-paquete="' + p.id + '" ' + (checked ? "checked" : "") + '/>' +
            '<div class="grow"><div>' + U.esc(p.nombre) + "</div>" +
            '<div class="meta">' + cant + " examen" + (cant === 1 ? "" : "es") + " incluido" + (cant === 1 ? "" : "s") + (incluidos ? " — " + U.esc(incluidos) : "") + "</div></div>" +
            (tenant.mostrarPrecioOrden ? '<div style="text-align:right;white-space:nowrap">' +
              (tieneDescuento ? '<div class="text-muted" style="font-size:11px;text-decoration:line-through">' + fmtMoneda(precioRegular) + "</div>" : "") +
              '<div style="font-weight:700;font-size:13px;' + (tieneDescuento ? "color:var(--brand-primary)" : "") + '">' + (precio ? fmtMoneda(precio) : '<span class="text-muted">Sin precio</span>') + "</div>" +
              "</div>" : "") +
            "</label>";
        }).join("") : '<p class="text-muted" style="padding:14px">Aún no has creado ningún paquete. Ve a Cotizaciones → "📦 Paquetes" para crear el primero.</p>';
        document.querySelectorAll("[data-paquete]").forEach(function (chk) {
          chk.addEventListener("change", function () {
            var id = chk.dataset.paquete;
            if (chk.checked) selectedPaquetes.push(id); else selectedPaquetes = selectedPaquetes.filter(function (x) { return x !== id; });
            renderChips(); renderSections(); sugerirValorCobrar();
          });
        });
        return;
      }
      var pool = term
        ? examenes.filter(function (e) { return U.normalizar(e.nombre).indexOf(term) !== -1 || e.cups.indexOf(term) !== -1; })
        : examenes.filter(function (e) { return e.seccion === activeSection; });
      var allChecked = pool.length > 0 && pool.every(function (e) { return selectedExams.indexOf(e.id) !== -1; });

      var rowsHtml = pool.map(function (e) {
        var checked = selectedExams.indexOf(e.id) !== -1;
        var tubo = C.tuboInfo(e.tubo);
        // El precio de cada examen, visible de una vez al elegirlo — igual
        // que ya se veía en "📦 Paquetes" más arriba — para que quien arma
        // la orden (a veces un auxiliar sin acceso al Cotizador) sepa
        // cuánto cobrar sin tener que salir de esta pantalla. Respeta el
        // mismo interruptor "Mostrar precio en la orden" que ya existe, y
        // el descuento/tarifa especial del convenio elegido, si hay uno.
        var precioRegularExamen = preciosPorId[e.id] || 0;
        var precioExamen = precioConConvenio(e.id);
        var tieneDescuentoExamen = precioExamen !== precioRegularExamen;
        var tagReferencia = e.examenReferencia ? ' <span class="badge badge-pendiente" title="Se envía a ' + U.esc(e.laboratorioReferencia || "un laboratorio de referencia") + ' para su procesamiento">🔬 Ref. ' + U.esc(e.laboratorioReferencia || "") + "</span>" : "";
        return '<label class="exam-row"><input type="checkbox" data-exam="' + e.id + '" ' + (checked ? "checked" : "") + '/>' +
          '<div class="grow"><div>' + U.esc(e.nombre) + tagReferencia + (term ? ' <span class="text-muted" style="font-size:11px">— ' + C.seccionNombre(e.seccion, tenant) + "</span>" : "") + "</div>" +
          '<div class="meta"><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:' + tubo.color + ';margin-right:5px;vertical-align:middle"></span>CUPS ' + e.cups + " · Nivel " + e.nivel + " · " + U.esc(tubo.nombre) + "</div></div>" +
          (tenant.mostrarPrecioOrden ? '<div style="text-align:right;white-space:nowrap;padding-left:10px">' +
            (tieneDescuentoExamen ? '<div class="text-muted" style="font-size:10.5px;text-decoration:line-through">' + fmtMoneda(precioRegularExamen) + "</div>" : "") +
            '<div style="font-weight:700;font-size:13px;' + (tieneDescuentoExamen ? "color:var(--brand-primary)" : "") + '">' + (precioExamen ? fmtMoneda(precioExamen) : '<span class="text-muted" style="font-weight:400;font-size:11.5px">Sin precio</span>') + "</div>" +
            "</div>" : "") +
          "</label>";
      }).join("") || '<p class="text-muted" style="padding:14px">Sin resultados para tu búsqueda.</p>';

      document.getElementById("exam-list").innerHTML =
        '<div class="flex justify-between items-center" style="padding:4px 10px 10px">' +
        '<span class="text-muted" style="font-size:11.5px">' + pool.length + " examen(es)</span>" +
        (pool.length ? '<button class="btn btn-ghost btn-sm" id="btn-select-all">' + (allChecked ? "Quitar todos" : "Seleccionar todos") + "</button>" : "") +
        "</div>" + rowsHtml;

      document.querySelectorAll("[data-exam]").forEach(function (chk) {
        chk.addEventListener("change", function () {
          var id = chk.dataset.exam;
          if (chk.checked) selectedExams.push(id); else selectedExams = selectedExams.filter(function (x) { return x !== id; });
          renderChips(); renderSections(); sugerirValorCobrar();
        });
      });
      var btnAll = document.getElementById("btn-select-all");
      if (btnAll) btnAll.addEventListener("click", function () {
        if (allChecked) selectedExams = selectedExams.filter(function (id) { return !pool.some(function (e) { return e.id === id; }); });
        else pool.forEach(function (e) { if (selectedExams.indexOf(e.id) === -1) selectedExams.push(e.id); });
        renderExams(); renderChips(); renderSections(); sugerirValorCobrar();
      });
    }

    // El precio de un paquete es el precio TOTAL que se le fijó al
    // crearlo (con su descuento ya incluido) — no la suma de sus
    // exámenes individuales, igual que en el Cotizador — salvo que el
    // convenio seleccionado tenga una tarifa exclusiva puntual para ese
    // paquete (ver precioPaqueteConConvenio).
    function calcularSubtotalSeleccion() {
      var totalPaquetes = selectedPaquetes.reduce(function (sum, id) { return sum + precioPaqueteConConvenio(id); }, 0);
      // Un examen ya cubierto por un paquete seleccionado no se vuelve a
      // sumar por separado, aunque también esté marcado a mano — su costo
      // ya está incluido en el precio del paquete.
      var idsEnPaquetes = {};
      selectedPaquetes.forEach(function (id) {
        var p = paquetes.filter(function (x) { return x.id === id; })[0];
        if (p) p.examenesIds.forEach(function (exId) { idsEnPaquetes[exId] = true; });
      });
      var total = selectedExams.filter(function (id) { return !idsEnPaquetes[id]; }).reduce(function (sum, id) { return sum + precioConConvenio(id); }, 0) + totalPaquetes;
      var chkCuotaAdmin = document.getElementById("f_cuotaAdmin");
      if (chkCuotaAdmin && chkCuotaAdmin.checked) total += (tenant.cuotaAdministrativaValor || 0);
      return total;
    }
    // Un cajero/auxiliar con "Solo puede elegir entre los descuentos
    // preestablecidos" activado (ver "Usuarios del Laboratorio" → Editar)
    // ya no ve el selector libre de Porcentaje/Valor fijo + el campo para
    // escribir cualquier número — en su lugar ve un <select> con solo los
    // descuentos que el Administrador ya creó (Configuración → Operación
    // → "Descuentos Preestablecidos"), o ningún descuento en absoluto si
    // el Administrador todavía no programó ninguno. Por dentro sigue
    // usando los mismos #f_descuentoTipo/#f_descuentoValor de siempre
    // (aquí ocultos), así calcularDescuentoSeleccion() no tiene que
    // cambiar nada. Solo el Administrador puede aplicar un descuento
    // libre, cualquiera — esta es una regla general, no algo que se
    // configure por usuario.
    function campoDescuentoHtml() {
      var presets = tenant.descuentosPreestablecidos || [];
      var restringido = session.rol !== "admin";
      if (!restringido) {
        return '<div class="field"><label>Descuento (opcional)</label>' +
          '<div class="flex gap-2">' +
            '<select id="f_descuentoTipo" style="max-width:170px">' +
              '<option value="">Sin descuento</option>' +
              '<option value="porcentaje">Porcentaje (%)</option>' +
              '<option value="valor">Valor fijo</option>' +
            "</select>" +
            '<input id="f_descuentoValor" type="number" step="any" min="0" value="0" style="display:none;max-width:150px" placeholder="0"/>' +
          "</div></div>";
      }
      if (!presets.length) {
        return '<div class="field"><label>Descuento (opcional)</label>' +
          '<p class="text-muted" style="margin:0;font-size:12.5px">Tu laboratorio todavía no tiene descuentos preestablecidos — pídele al Administrador que cree uno en Configuración si necesitas aplicar alguno.</p>' +
          '<input type="hidden" id="f_descuentoTipo" value=""/><input type="hidden" id="f_descuentoValor" value="0"/>' +
          "</div>";
      }
      return '<div class="field"><label>Descuento (opcional)</label><select id="f_descuentoPreset">' +
        '<option value="">Sin descuento</option>' +
        presets.map(function (d) { return '<option value="' + d.id + '">' + U.esc(d.nombre) + " (" + (d.tipo === "porcentaje" ? d.valor + "%" : fmtMoneda(d.valor)) + ")</option>"; }).join("") +
        "</select>" +
        '<input type="hidden" id="f_descuentoTipo" value=""/><input type="hidden" id="f_descuentoValor" value="0"/>' +
        "</div>";
    }
    // Descuento puntual de la orden (campo "Descuento" del formulario),
    // calculado sobre el subtotal YA con convenio/cuota administrativa
    // aplicados. Un % se topa en 100 y un valor fijo nunca pasa del
    // subtotal, para que el total nunca pueda quedar negativo.
    function calcularDescuentoSeleccion(subtotal) {
      var tipoEl = document.getElementById("f_descuentoTipo");
      var valorEl = document.getElementById("f_descuentoValor");
      if (!tipoEl || !valorEl || !tipoEl.value) return { tipo: "", valorIngresado: 0, monto: 0 };
      var valorIngresado = Math.max(0, parseFloat(valorEl.value) || 0);
      if (!valorIngresado) return { tipo: tipoEl.value, valorIngresado: 0, monto: 0 };
      var monto = tipoEl.value === "porcentaje" ? subtotal * (Math.min(valorIngresado, 100) / 100) : Math.min(valorIngresado, subtotal);
      return { tipo: tipoEl.value, valorIngresado: valorIngresado, monto: Math.max(0, monto) };
    }
    function renderResumenCobro(subtotal, desc) {
      var el = document.getElementById("resumen-cobro");
      if (!el) return;
      if (!desc.monto) { el.innerHTML = ""; return; }
      var etiquetaDesc = desc.tipo === "porcentaje" ? desc.valorIngresado + "%" : fmtMoneda(desc.valorIngresado);
      el.innerHTML =
        '<div class="flex justify-between" style="font-size:12px;padding:1px 0"><span class="text-muted">Subtotal</span><span class="text-muted" style="text-decoration:line-through">' + fmtMoneda(subtotal) + "</span></div>" +
        '<div class="flex justify-between" style="font-size:12px;padding:1px 0 4px;color:var(--brand-primary);font-weight:700"><span>🏷️ Descuento (' + etiquetaDesc + ")</span><span>−" + fmtMoneda(desc.monto) + "</span></div>";
    }
    function sugerirValorCobrar() {
      if (!tenant.mostrarPrecioOrden) return;
      var subtotal = calcularSubtotalSeleccion();
      var desc = calcularDescuentoSeleccion(subtotal);
      var total = Math.max(0, subtotal - desc.monto);
      renderResumenCobro(subtotal, desc);
      var equiv = document.getElementById("valorCobrar-equiv");
      if (precioEditadoManualmente) {
        if (equiv) equiv.textContent = equivalentesTodasMonedasTexto(tenant, U.parseMonto(document.getElementById("f_valorCobrar").value));
        return;
      }
      var input = document.getElementById("f_valorCobrar");
      if (!input) return;
      input.value = total || "";
      if (equiv) equiv.textContent = equivalentesTodasMonedasTexto(tenant, total);
    }

    function renderChips() {
      document.getElementById("sel-count").textContent = (selectedExams.length + selectedPaquetes.length) + " seleccionados";
      // Mientras haya al menos un examen/paquete marcado, le avisa al
      // router que esta pantalla tiene cambios sin guardar — así un
      // refresco en tiempo real disparado por OTRO usuario del laboratorio
      // (ej. alguien más registrando un paciente) no borra de golpe todo
      // lo que se lleva seleccionado, sin importar dónde esté el foco en
      // ese instante (bug real: en un laboratorio con varios usuarios
      // activos, las casillas marcadas podían "perderse" solas, sintiéndose
      // como que el formulario no dejaba seleccionar nada).
      BIO_ROUTER.marcarFormularioSucio((selectedExams.length + selectedPaquetes.length) > 0);
      var chipsExamenes = selectedExams.map(function (id) {
        var e = C.examenEfectivo(id, tenant);
        return '<span class="chip">' + U.esc(e.nombre) + ' <button data-remove="' + id + '">' + U.icon("x") + "</button></span>";
      });
      var chipsPaquetes = selectedPaquetes.map(function (id) {
        var p = paquetes.filter(function (x) { return x.id === id; })[0];
        return '<span class="chip" style="border-color:var(--brand-primary)">📦 ' + U.esc(p ? p.nombre : id) + ' <button data-remove-paquete="' + id + '">' + U.icon("x") + "</button></span>";
      });
      document.getElementById("chips").innerHTML = chipsPaquetes.join("") + chipsExamenes.join("");
      document.querySelectorAll("[data-remove]").forEach(function (b) {
        b.addEventListener("click", function () {
          selectedExams = selectedExams.filter(function (x) { return x !== b.dataset.remove; });
          renderChips(); renderExams(); renderSections(); sugerirValorCobrar();
        });
      });
      document.querySelectorAll("[data-remove-paquete]").forEach(function (b) {
        b.addEventListener("click", function () {
          selectedPaquetes = selectedPaquetes.filter(function (x) { return x !== b.dataset.removePaquete; });
          renderChips(); renderExams(); renderSections(); sugerirValorCobrar();
        });
      });
    }
    var campoFormaPagoConvenio = document.getElementById("campo-forma-pago-convenio");
    function actualizarCampoFormaPagoConvenio() { if (campoFormaPagoConvenio) campoFormaPagoConvenio.style.display = convenioIdSel ? "" : "none"; }
    var selConvenioEl = document.getElementById("f_convenio");
    if (selConvenioEl) {
      selConvenioEl.addEventListener("change", function (e) {
        convenioIdSel = e.target.value;
        actualizarCampoFormaPagoConvenio();
        precioEditadoManualmente = false;
        // Un paquete exclusivo de OTRO convenio (o de ninguno, si venía
        // marcado antes de elegir convenio) deja de ser válido al cambiar
        // de convenio — se quita de la selección para no dejar en la
        // orden un paquete que ya no debería verse ni cobrarse así.
        var idsVisibles = paquetesVisibles().map(function (p) { return p.id; });
        selectedPaquetes = selectedPaquetes.filter(function (id) { return idsVisibles.indexOf(id) !== -1; });
        if (activeSection === SECCION_PAQUETES_ORDEN.id && !idsVisibles.length) {
          activeSection = seccionesReales.length ? seccionesReales[0].id : null;
        }
        renderSections();
        renderExams();
        renderChips();
        sugerirValorCobrar();
      });
    }
    renderSections(); renderExams(); renderChips();
    if (tenant.mostrarPrecioOrden) {
      document.getElementById("f_valorCobrar").addEventListener("input", function (e) {
        precioEditadoManualmente = true;
        var hint = document.getElementById("valorCobrar-hint");
        if (hint) hint.textContent = "Ajustado manualmente.";
        var equiv = document.getElementById("valorCobrar-equiv");
        if (equiv) equiv.textContent = equivalentesTodasMonedasTexto(tenant, U.parseMonto(e.target.value));
      });
      sugerirValorCobrar();
      var chkCuotaAdminNueva = document.getElementById("f_cuotaAdmin");
      if (chkCuotaAdminNueva) chkCuotaAdminNueva.addEventListener("change", sugerirValorCobrar);
      var selDescuentoTipo = document.getElementById("f_descuentoTipo");
      var inpDescuentoValor = document.getElementById("f_descuentoValor");
      function actualizarCampoDescuentoValor() {
        if (!inpDescuentoValor || !selDescuentoTipo) return;
        var activo = !!selDescuentoTipo.value;
        inpDescuentoValor.style.display = activo ? "" : "none";
        inpDescuentoValor.placeholder = selDescuentoTipo.value === "porcentaje" ? "Ej: 10" : "Ej: 5000";
      }
      if (selDescuentoTipo) {
        selDescuentoTipo.addEventListener("change", function () {
          actualizarCampoDescuentoValor();
          if (!selDescuentoTipo.value) inpDescuentoValor.value = "0";
          precioEditadoManualmente = false;
          sugerirValorCobrar();
        });
        actualizarCampoDescuentoValor();
      }
      if (inpDescuentoValor) {
        inpDescuentoValor.addEventListener("input", function () {
          precioEditadoManualmente = false;
          sugerirValorCobrar();
        });
      }
      // Modo "solo descuentos preestablecidos" (ver campoDescuentoHtml más
      // arriba): #f_descuentoTipo/#f_descuentoValor son campos OCULTOS
      // aquí, así que asignarles .value a mano (como se hace abajo) nunca
      // dispara su propio evento "change" — por eso este selector tiene su
      // propio wiring aparte, en vez de depender del de selDescuentoTipo.
      var selDescuentoPreset = document.getElementById("f_descuentoPreset");
      if (selDescuentoPreset) selDescuentoPreset.addEventListener("change", function () {
        var preset = (tenant.descuentosPreestablecidos || []).filter(function (d) { return d.id === selDescuentoPreset.value; })[0];
        document.getElementById("f_descuentoTipo").value = preset ? preset.tipo : "";
        document.getElementById("f_descuentoValor").value = preset ? preset.valor : "0";
        precioEditadoManualmente = false;
        sugerirValorCobrar();
      });
    }

    document.getElementById("btn-save-order").addEventListener("click", function () {
      var patientId = document.getElementById("f_patient_id").value;
      if (!patientId) { U.toast("Selecciona un paciente.", "error"); return; }
      if (!selectedExams.length && !selectedPaquetes.length) { U.toast("Selecciona al menos un examen o paquete.", "error"); return; }
      // La sede es obligatoria cuando el laboratorio la activó: toda orden
      // nueva debe quedar marcada con dónde se tomó, igual que ya pasa con
      // el paciente o el examen — sin esto no se podría filtrar nada por
      // sede más adelante (ver el aislamiento en store.js).
      if (tenant.multisede && !selSedeOrden.value) { U.toast("Selecciona la sede donde se está tomando esta muestra.", "error"); return; }
      // Un paquete no es un "examen" real del catálogo — es un atajo de
      // selección (varios exámenes con un precio con descuento). La orden
      // necesita un renglón real por examen para poder capturar
      // resultados, así que aquí se EXPANDE cada paquete elegido a sus
      // exámenes individuales, sin duplicar uno que ya esté incluido a
      // mano o en dos paquetes distintos.
      var idsExamenesFinal = selectedExams.slice();
      selectedPaquetes.forEach(function (paqId) {
        var p = paquetes.filter(function (x) { return x.id === paqId; })[0];
        if (!p) return;
        p.examenesIds.forEach(function (exId) { if (idsExamenesFinal.indexOf(exId) === -1) idsExamenesFinal.push(exId); });
      });
      var pacSel = S.getPatient(patientId);
      var convenioSel = convenioIdSel ? convenios.filter(function (c) { return c.id === convenioIdSel; })[0] : null;
      var formaPagoConvenioEl = document.getElementById("f_formaPagoConvenio");
      var esCreditoConvenio = !!(convenioIdSel && formaPagoConvenioEl && formaPagoConvenioEl.value === "credito");
      var medicoRemitenteSel = selMedicoRemitente.value ? medicosRemitentes.filter(function (m) { return m.id === selMedicoRemitente.value; })[0] : null;
      var selTomadoPor = document.getElementById("f_tomadoPorId");
      var tomadoPorSel = selTomadoPor && selTomadoPor.value ? usuariosParaToma.filter(function (u) { return u.id === selTomadoPor.value; })[0] : null;
      // El descuento (si se indicó alguno en "Descuento") se congela aquí,
      // en pesos/dólares ya calculados — igual que cuotaAdministrativaValor
      // más abajo — para que un cambio posterior al catálogo de precios no
      // altere retroactivamente cuánto descuento tuvo esta orden ya creada.
      var subtotalSel = tenant.mostrarPrecioOrden ? calcularSubtotalSeleccion() : 0;
      var descuentoSel = tenant.mostrarPrecioOrden ? calcularDescuentoSeleccion(subtotalSel) : { tipo: "", valorIngresado: 0, monto: 0 };
      var order = {
        tenantId: session.tenantId,
        numeroOrden: S.nextOrderNumber(session.tenantId),
        patientId: patientId,
        // Copia mínima de los datos del paciente que necesita el PDF de
        // resultados (ver pdf.js -> buildResultadosPDF), para que un acceso
        // de "aliado" (solo consulta de un convenio) pueda ver y descargar
        // el resultado sin que sus reglas de Firestore necesiten darle
        // lectura de la colección patients completa (ver firestore.rules).
        pacienteSnap: pacSel ? {
          primerNombre: pacSel.primerNombre, segundoNombre: pacSel.segundoNombre, primerApellido: pacSel.primerApellido, segundoApellido: pacSel.segundoApellido,
          tipoDocumento: pacSel.tipoDocumento, numeroDocumento: pacSel.numeroDocumento, fechaNacimiento: pacSel.fechaNacimiento, sexo: pacSel.sexo, pais: pacSel.pais, eps: pacSel.eps || ""
        } : null,
        convenioId: convenioIdSel || "",
        convenioNombre: convenioSel ? convenioSel.nombre : "",
        sedeId: tenant.multisede ? selSedeOrden.value : "",
        tomaMuestraId: tenant.tomasMuestraHabilitado && selTomaMuestra ? selTomaMuestra.value : "",
        fechaOrden: new Date().toISOString(),
        prioridad: document.getElementById("f_prioridad").value,
        procedencia: document.getElementById("f_procedencia").value,
        medicoRemitente: medicoRemitenteSel ? medicoRemitenteSel.nombre : document.getElementById("f_medicoRemitenteTexto").value.trim(),
        medicoRemitenteId: selMedicoRemitente.value || "",
        tomadoPor: tomadoPorSel ? tomadoPorSel.nombre : "",
        tomadoPorId: tomadoPorSel ? tomadoPorSel.id : "",
        diagnostico: document.getElementById("f_diagnostico").value,
        observacionesClinicas: document.getElementById("f_observacionesClinicas").value.trim(),
        numAutorizacion: tenant.pais === "CO" ? document.getElementById("f_numAutorizacion").value : "",
        diagnosticoCIE10: tenant.pais === "CO" ? document.getElementById("f_diagnosticoCIE10").value : "",
        valorCobrar: tenant.mostrarPrecioOrden ? U.parseMonto(document.getElementById("f_valorCobrar").value) : null,
        subtotalAntesDescuento: subtotalSel,
        descuentoTipo: descuentoSel.tipo,
        descuentoValorIngresado: descuentoSel.valorIngresado,
        descuentoMonto: descuentoSel.monto,
        // Se guarda el valor YA cobrado en este momento (no una referencia
        // viva a tenant.cuotaAdministrativaValor), para que si el
        // laboratorio cambia después el valor de su Cuota Administrativa,
        // las órdenes/recibos ya emitidos no cambien retroactivamente.
        cuotaAdministrativaIncluida: !!(document.getElementById("f_cuotaAdmin") && document.getElementById("f_cuotaAdmin").checked),
        cuotaAdministrativaValor: (document.getElementById("f_cuotaAdmin") && document.getElementById("f_cuotaAdmin").checked) ? (tenant.cuotaAdministrativaValor || 0) : 0,
        monedaPago: (document.getElementById("f_monedaPago") ? document.getElementById("f_monedaPago").value : ""),
        examenes: idsExamenesFinal.map(function (id) {
          var exCat = C.examenEfectivo(id, tenant);
          return {
            examId: id, seccion: exCat.seccion, estado: "pendiente", valores: [], observaciones: "",
            validadoPor: "", validadoPorUserId: "", fechaValidacion: "", ingresadoPor: "", fechaIngreso: "", version: 1, correcciones: [],
            remitido: false, laboratorioRemision: "", pdfRemitidoDataUrl: "", pdfRemitidoNombre: ""
          };
        }),
        estadoGeneral: "pendiente", creadoPor: session.username,
        // Empieza vacío siempre — ver la reserva en segundo plano más
        // abajo. Antes se esperaba aquí mismo a que
        // S.reservarCodigoConsulta() confirmara contra Firestore (una
        // transacción, con viaje de ida y vuelta al servidor) ANTES de
        // crear la orden — eso volvía lento "Crear Orden" para cualquier
        // laboratorio con la Página Web activa (bug real reportado: "le
        // doy en crear orden y se demora"). La orden ahora se crea de
        // inmediato, igual de rápido que siempre.
        codigoConsulta: ""
      };
      // A crédito de convenio: se marca el pago desde ya (sin pedirle nada
      // al paciente) para que "Recibo de Pago" genere directo el cargo a
      // convenio de una vez, y para que el saldo quede como PENDIENTE en
      // Cartera por Convenio y demás reportes hasta que se le cobre al
      // convenio — ver calcularCartera() en views-cotizador.js.
      if (esCreditoConvenio) {
        order.pago = { fecha: order.fechaOrden, monto: order.valorCobrar || 0, confirmadoPor: session.nombre, esCredito: true };
      }
      var created = S.createOrder(order);
      var detallePaquetes = selectedPaquetes.length ? " (incluye " + selectedPaquetes.length + " paquete(s))" : "";
      S.addAudit(session.tenantId, session.nombre, session.rol, "CREATE_ORDER", "orden", created.id, "Creó la orden " + created.numeroOrden + " con " + idsExamenesFinal.length + " examen(es)" + detallePaquetes +
        (esCreditoConvenio ? " a crédito del convenio " + (convenioSel ? convenioSel.nombre : "—") + "." : "."));
      U.toast("Orden " + created.numeroOrden + " creada.", "success");
      ofrecerStickers(created);

      // El código de consulta se reserva DESPUÉS, en segundo plano, sin
      // que nadie lo espere — si este laboratorio no tiene activa su
      // Página Web real, ni siquiera se intenta. Si el botón "Enviar
      // código por WhatsApp" del modal de arriba no alcanza a mostrarse
      // porque la reserva no llegó a tiempo, el código igual queda
      // guardado en la orden apenas resuelve, listo para el recibo
      // impreso o para "Enviar Resultados" más adelante.
      if (tenant.paginaWeb && tenant.paginaWeb.activo) {
        S.reservarCodigoConsulta(session.tenantId, created.numeroOrden).then(function (codigo) {
          created.codigoConsulta = codigo;
          S.saveOrder(created);
        }).catch(function (err) {
          console.warn("BIOsoft: no se pudo reservar un código de consulta único ->", err);
        });
      }
    });
  }

  // Enlace público de la Página Web real de este laboratorio — usa su
  // propio dominio si ya lo tiene configurado (ver "Página Web" en
  // Configuración), o mientras tanto el enlace alojado por BIOsoft (misma
  // página, funciona igual de bien), para que el paciente nunca se quede
  // sin forma de consultar su resultado solo porque el DNS del dominio
  // propio todavía no está listo.
  function urlSitioWeb(tenant) {
    // Un laboratorio puede tener su propio sitio hecho por fuera de BIOsoft
    // (ej. en Vercel, mientras compra su dominio propio) — esa URL completa
    // tiene prioridad sobre el dominio propio y sobre el sitio alojado por
    // BIOsoft, porque es literalmente donde vive su portal de consulta de
    // resultados (ver "Página Web" en Configuración).
    var externa = tenant.paginaWeb && tenant.paginaWeb.urlExterna ? tenant.paginaWeb.urlExterna.trim() : "";
    if (externa) return /^https?:\/\//i.test(externa) ? externa : ("https://" + externa);
    var dominio = tenant.paginaWeb && tenant.paginaWeb.dominio ? tenant.paginaWeb.dominio.trim().replace(/^https?:\/\//, "").replace(/\/$/, "") : "";
    return dominio ? "https://" + dominio : "https://bioauditoria.com/biosoft/sitio-web.html?t=" + tenant.id;
  }

  // Mensaje + envío del código de consulta por WhatsApp — compartido entre
  // el modal que sale justo al crear la orden y el botón para reenviarlo
  // desde el detalle de la orden, para no mantener el mismo texto
  // duplicado en dos lugares. En celular/tablet (navegadores con Web Share
  // API de archivos) adjunta el PDF de media carta CON el logo del
  // laboratorio al mensaje — así "el logo" sí viaja al chat de WhatsApp,
  // algo que un enlace wa.me normal (solo texto) nunca puede hacer, por
  // una limitación del propio WhatsApp, no de BIOsoft. En computador de
  // escritorio (sin esa API) se abre el wa.me normal, solo con el texto.
  function enviarCodigoConsultaWhatsApp(order, pac, tenant, numeroPacienteWA, parrafoIntro) {
    var nombrePac = pac ? U.nombreCompleto(pac).split(" ")[0] : "";
    var mensaje = "Hola " + nombrePac + " 👋\n\n" + parrafoIntro + "\n\n" +
      "🔗 " + urlSitioWeb(tenant) + "\n\n" +
      "Solo necesitas estos 2 datos:\n" +
      "📄 Documento: *" + (pac && pac.numeroDocumento ? pac.numeroDocumento : "—") + "*\n" +
      "🔑 Código: *" + order.codigoConsulta + "*\n\n" +
      "Guarda este mensaje — lo vas a necesitar para descargar tu resultado.";
    var numero = numeroPacienteWA.replace(/\D/g, "");
    if (U.soportaCompartirArchivos()) {
      try {
        var bytes = BIO_PDF_CODIGO_CONSULTA.buildCodigoConsultaPDF(order, pac, tenant, urlSitioWeb(tenant));
        U.compartirPDF(bytes, "Codigo_Consulta_" + order.numeroOrden + ".pdf", mensaje);
        return;
      } catch (e) { /* si falla, sigue con el enlace de texto de abajo */ }
    }
    window.open("https://wa.me/" + numero + "?text=" + encodeURIComponent(mensaje), "_blank");
  }

  function ofrecerStickers(order) {
    var pac = S.getPatient(order.patientId);
    var tenant = BIO_AUTH.currentTenant();
    var numeroPacienteWA = pac ? (pac.celular || pac.telefono || "") : "";
    var puedeEnviarCodigo = !!(order.codigoConsulta && numeroPacienteWA);
    // Cuando el laboratorio cobra en el momento (tenant.mostrarPrecioOrden),
    // el auxiliar que creó la orden casi siempre es el mismo que cobra —
    // así que "Cobrar y Generar Recibo" pasa a ser la acción PRINCIPAL y
    // el primer botón del modal, en vez de quedar como una opción más
    // debajo de los stickers (bug real reportado: el cajero tenía que
    // buscarlo entre varias opciones, sintiendo que debía "ir de un lado a
    // otro"). Los stickers siguen disponibles, solo que como opción
    // secundaria — y también quedan a un clic desde la propia pantalla del
    // recibo/factura (ver generarYEnviar más abajo), para no tener que
    // volver aquí ni a ningún otro lado después de cobrar.
    var cobraYa = puedeReciboOrden(tenant);
    var wrap = U.openModal(
      '<h3 class="modal-title">Orden ' + order.numeroOrden + " creada</h3>" +
      (cobraYa
        ? '<p class="text-muted">Ya puedes cobrar esta orden ahora mismo.</p>' +
          '<button class="btn btn-primary btn-block" id="btn-recibo-orden" style="margin-bottom:12px">' + U.icon("send") + " Cobrar y Generar " + (tenant.pais === "VE" ? "Recibo / Factura" : "Recibo") + "</button>"
        : '<p class="text-muted">¿Deseas imprimir ahora los stickers para rotular los tubos de esta orden?</p>') +
      (puedeEnviarCodigo ? '<button class="btn btn-whatsapp btn-block" id="btn-enviar-codigo-resultado" style="margin-bottom:12px">' + U.icon("send") + " Enviar código de resultados por WhatsApp</button>" : "") +
      '<div class="flex gap-2 justify-between">' +
      '<button class="btn btn-ghost" id="btn-skip">Continuar sin imprimir</button>' +
      '<div class="flex gap-2">' +
      '<button class="btn btn-outline btn-sm" id="btn-stickers-preview" title="Ver antes de imprimir o elegir otra impresora">Vista previa</button>' +
      '<button class="btn ' + (cobraYa ? "btn-outline" : "btn-primary") + '" id="btn-stickers-now">' + U.icon("printer") + " Imprimir Stickers</button>" +
      "</div></div>"
    );
    // Las otras 3 opciones de este modal (Continuar sin imprimir, Vista
    // previa, Imprimir Stickers) SÍ llevaban a la orden recién creada
    // (#/ordenes/:id) apenas se hacía clic — esta era la única que se
    // quedaba sin navegar a ningún lado. La orden en sí quedaba bien
    // creada (por eso el recibo se generaba perfecto), pero como el
    // usuario seguía viendo detrás la MISMA pantalla de "Nueva Orden"
    // (con el buscador de exámenes vacío), parecía que la orden nunca
    // había terminado de crearse — bug real reportado. Se agrega la
    // misma navegación que ya tienen las otras 3 opciones.
    if (puedeEnviarCodigo) wrap.querySelector("#btn-enviar-codigo-resultado").addEventListener("click", function () {
      var parrafo = "Ya quedó registrada tu orden *" + order.numeroOrden + "* en *" + (tenant.nombre || "nuestro laboratorio") + "*. Apenas tus resultados estén listos, podrás verlos y descargarlos tú mismo(a) aquí:";
      enviarCodigoConsultaWhatsApp(order, pac, tenant, numeroPacienteWA, parrafo);
    });
    if (puedeReciboOrden(tenant)) wrap.querySelector("#btn-recibo-orden").addEventListener("click", function () {
      U.closeModal(wrap);
      abrirReciboOrden(order, tenant);
      location.hash = "#/ordenes/" + order.id;
    });
    wrap.querySelector("#btn-skip").addEventListener("click", function () { U.closeModal(wrap); location.hash = "#/ordenes/" + order.id; });
    wrap.querySelector("#btn-stickers-preview").addEventListener("click", function () {
      U.closeModal(wrap);
      window.BIO_PDF.previewStickers(order, pac, tenant);
      location.hash = "#/ordenes/" + order.id;
    });
    wrap.querySelector("#btn-stickers-now").addEventListener("click", function () {
      U.closeModal(wrap);
      window.BIO_PDF.imprimirStickersRapido(order, pac, tenant);
      location.hash = "#/ordenes/" + order.id;
    });
  }

  // -------------------------------------------------------------------
  // RECIBO DE PAGO DE LA ORDEN — nació pensado sobre todo para laboratorios
  // de Venezuela, que cobran con un equivalente en bolívares según la tasa
  // del día (tenant.monedaAdicional), pero el PDF en sí (pdf-recibo-orden.js)
  // no tiene nada específico de ningún país — solo necesita que el
  // laboratorio use "Valor a Cobrar" en sus órdenes. Se generalizó a
  // cualquier país (antes exigía tenant.pais === "VE") a pedido de un
  // laboratorio de Colombia que también lo necesitaba. Antes de generar/
  // enviar el recibo siempre se pide confirmar que el cliente ya pagó,
  // para no emitir un recibo sin respaldo.
  // -------------------------------------------------------------------
  function puedeReciboOrden(tenant) {
    return !!tenant && !!tenant.mostrarPrecioOrden;
  }

  /* "Factura Estilo Clásico" (Configuración → Operación → Formato de
     Factura / Recibo): antes de generarla la PRIMERA vez para una orden,
     se abre este formulario para revisar/ajustar el código, precio y
     cantidad de cada examen (por si hay que facturar más de una unidad
     de un mismo examen — ej. dos pacientes atendidos con el mismo
     paquete, como pasa en la práctica en algunos laboratorios), y agregar
     descuento, impuesto y observaciones libres — igual que armar una
     factura de venta tradicional. Lo que quede aquí se guarda en
     order.facturaClasica para que reenviar la factura más adelante no
     vuelva a pedir todo esto (ver abrirReciboOrden). */
  function abrirEditorFacturaClasica(order, pac, tenant, precios, onListo) {
    var numeroSugerido = S.facturacion.nextNumeroFactura(order.tenantId);
    // Si la orden se pagó con Cashea (Configuración → Operación →
    // "Cashea", solo Venezuela), el recargo ya congelado en order.pago al
    // confirmar el pago se reparte DENTRO del precio de cada examen —
    // NUNCA como una línea aparte "Recargo Cashea" — para que la factura
    // no revele que el método de pago elegido subió el precio. Mismo
    // criterio que pdf-recibo-orden.js; el detalle exacto solo lo ve el
    // administrador en el Informe Cashea (pestaña del Cotizador).
    var factorCashea = (order.pago && order.pago.casheaRecargoValor > 0) ? 1 + (order.pago.casheaRecargoPorcentaje / 100) : 1;
    // "Exámenes en la Factura" = "familia" (Configuración → Operación):
    // una sola línea editable por sección/familia (ej. "Química
    // Sanguínea"), con la suma de sus exámenes, en vez de un renglón por
    // cada uno — pensado para órdenes con muchos exámenes (perfiles,
    // chequeos completos), donde revisar precio y cantidad examen por
    // examen se vuelve largo. El administrador puede seguir editando el
    // precio/cantidad de cada sección agrupada antes de generar la
    // factura, igual que hoy con cada examen.
    var filas;
    if (tenant.facturaAgrupacion === "familia") {
      var itemsAgrupar = order.examenes.map(function (ex) {
        return { examId: ex.examId, valor: (precios[ex.examId] || 0) * factorCashea };
      });
      filas = C.agruparPorFamilia(itemsAgrupar, tenant).map(function (g) {
        return { examId: "", codigo: "", descripcion: g.familia + " (" + g.examenes.join(", ") + ")", precio: g.valor, cantidad: 1 };
      });
    } else {
      filas = order.examenes.map(function (ex) {
        var exCat = C.examenEfectivo(ex.examId, tenant);
        return { examId: ex.examId, codigo: exCat ? exCat.cups : "", descripcion: exCat ? exCat.nombre : ex.examId, precio: (precios[ex.examId] || 0) * factorCashea, cantidad: 1 };
      });
    }
    // Línea aparte y editable (igual que cualquier examen) para la Cuota
    // Administrativa, si esta orden la incluyó (ver Nueva/Editar Orden) —
    // así el admin puede ajustar su precio o cantidad aquí mismo antes de
    // emitir la factura, igual que con cualquier otro renglón.
    if (order.cuotaAdministrativaIncluida) {
      filas.push({ examId: "", codigo: "", descripcion: "Cuota Administrativa", precio: (order.cuotaAdministrativaValor || 0) * factorCashea, cantidad: 1 });
    }

    function filaHtml(f, i) {
      return "<tr><td>" + U.esc(f.codigo || "—") + "</td><td>" + U.esc(f.descripcion) + "</td>" +
        '<td><input type="number" step="any" min="0" class="fc-precio" data-i="' + i + '" value="' + f.precio + '" style="width:95px"/></td>' +
        '<td><input type="number" step="1" min="0" class="fc-cant" data-i="' + i + '" value="' + f.cantidad + '" style="width:60px"/></td>' +
        '<td class="fc-importe" data-i="' + i + '" style="text-align:right">' + fmtMoneda(f.precio * f.cantidad) + "</td></tr>";
    }

    var wrap = U.openModal(
      '<h3 class="modal-title">Factura — Orden ' + order.numeroOrden + '</h3>' +
      '<p class="text-muted" style="margin-top:0">Revisa el código, precio y cantidad de cada examen antes de generar la factura. Esto solo se pide una vez por orden — al reenviarla se reutiliza lo que armes aquí.</p>' +
      '<div class="field" style="max-width:180px"><label>N° de Factura</label><input id="fc-numero" type="number" min="1" value="' + numeroSugerido + '"/></div>' +
      '<div class="table-wrap"><table><thead><tr><th>Código</th><th>Descripción</th><th>Precio</th><th>Cant.</th><th>Importe</th></tr></thead><tbody id="fc-tbody">' +
      filas.map(filaHtml).join("") + "</tbody></table></div>" +
      '<div class="form-grid" style="margin-top:12px">' +
      '<div class="field"><label>Descuento</label><input id="fc-descuento" type="number" step="any" min="0" value="0"/></div>' +
      '<div class="field"><label id="fc-impuesto-label">' + (tenant.cobraIva ? U.esc(C.nombreImpuesto(tenant)) + " (" + tenant.porcentajeIva + "%)" : "Impuesto") + '</label><input id="fc-impuesto" type="number" step="any" min="0" value="0"/></div>' +
      '<div class="field"><label>Abono</label><input id="fc-abono" type="number" step="any" min="0" value="' + (order.valorCobrar || 0) + '"/></div>' +
      "</div>" +
      (tenant.cobraIva ? '<p class="text-muted" style="margin:-6px 0 10px;font-size:12px">El ' + U.esc(C.nombreImpuesto(tenant)) + ' se calcula solo sobre el Subtotal según el ' + tenant.porcentajeIva + '% configurado en Configuración → Facturación y Recibos — puedes ajustarlo a mano si este caso es distinto.</p>' : "") +
      '<div class="field"><label>Observaciones</label><textarea id="fc-observaciones" rows="2" placeholder="Ej. 2do paciente atendido: Nombre — Documento"></textarea></div>' +
      '<p id="fc-totales" class="text-muted" style="text-align:right;font-weight:700;margin-top:10px"></p>' +
      '<div class="flex justify-between" style="margin-top:16px"><button class="btn btn-ghost" data-modal-close>Cancelar</button><button class="btn btn-primary" id="fc-generar">Generar Factura</button></div>'
    );

    // Igual que el "Valor a Cobrar" sugerido de Nueva Orden: el IVA se
    // recalcula solo (subtotal × % de IVA) cada vez que cambia un precio
    // o una cantidad, PERO deja de recalcularse en automático apenas el
    // administrador toca el campo a mano — para no pisarle un ajuste
    // manual (ej. una exención puntual) con el valor sugerido en el
    // siguiente recálculo.
    var impuestoEditadoManualmente = false;
    function recalcular() {
      var subtotal = filas.reduce(function (a, f) { return a + f.precio * f.cantidad; }, 0);
      if (tenant.cobraIva && !impuestoEditadoManualmente) {
        document.getElementById("fc-impuesto").value = Math.round(subtotal * (tenant.porcentajeIva || 0) / 100 * 100) / 100;
      }
      var descuento = parseFloat(document.getElementById("fc-descuento").value) || 0;
      var impuesto = parseFloat(document.getElementById("fc-impuesto").value) || 0;
      var total = Math.max(0, subtotal - descuento + impuesto);
      document.getElementById("fc-totales").textContent = "Subtotal: " + fmtMoneda(subtotal) + "   ·   Total a Pagar: " + fmtMoneda(total);
      filas.forEach(function (f, i) {
        var el = wrap.querySelector('.fc-importe[data-i="' + i + '"]');
        if (el) el.textContent = fmtMoneda(f.precio * f.cantidad);
      });
    }
    wrap.querySelectorAll(".fc-precio").forEach(function (inp) {
      inp.addEventListener("input", function () { filas[this.dataset.i].precio = parseFloat(this.value) || 0; recalcular(); });
    });
    wrap.querySelectorAll(".fc-cant").forEach(function (inp) {
      inp.addEventListener("input", function () { filas[this.dataset.i].cantidad = parseFloat(this.value) || 0; recalcular(); });
    });
    wrap.querySelector("#fc-descuento").addEventListener("input", recalcular);
    wrap.querySelector("#fc-impuesto").addEventListener("input", function () { impuestoEditadoManualmente = true; recalcular(); });
    recalcular();

    wrap.querySelector("#fc-generar").addEventListener("click", function () {
      var session = BIO_AUTH.getSession();
      var numeroFinal = parseInt(document.getElementById("fc-numero").value, 10) || numeroSugerido;
      var descuento = parseFloat(document.getElementById("fc-descuento").value) || 0;
      var impuesto = parseFloat(document.getElementById("fc-impuesto").value) || 0;
      var subtotal = filas.reduce(function (a, f) { return a + f.precio * f.cantidad; }, 0);
      var factura = {
        numero: numeroFinal, fecha: new Date().toISOString(),
        filas: filas.map(function (f) { return { codigo: f.codigo, descripcion: f.descripcion, precio: f.precio, cantidad: f.cantidad }; }),
        descuento: descuento, impuesto: impuesto,
        // Se congela el % y el nombre realmente usados al generar la
        // factura (no los que tenga el tenant en el futuro) — solo para
        // ROTULAR bien el recuadro de totales ("IVA (19%)" en vez de
        // "Impuesto"); el valor en dinero de arriba siempre manda, sin
        // importar este rótulo.
        porcentajeIva: tenant.cobraIva ? tenant.porcentajeIva : 0,
        nombreImpuesto: tenant.cobraIva ? C.nombreImpuesto(tenant) : "",
        abono: parseFloat(document.getElementById("fc-abono").value) || 0,
        observaciones: document.getElementById("fc-observaciones").value.trim()
      };
      S.facturacion.guardarFacturaGenerada(order.tenantId, {
        numero: numeroFinal, numeroOrden: order.numeroOrden, patientId: order.patientId,
        pacienteNombre: pac ? U.nombreCompleto(pac) : "—", total: Math.max(0, subtotal - descuento + impuesto),
        estilo: "clasica", generadoPor: session.username
      });
      S.addAudit(order.tenantId, session.nombre, session.rol, "GENERATE_FACTURA_CLASICA", "orden", order.id, "Generó la Factura Clásica N° " + numeroFinal + " para la orden " + order.numeroOrden + ".");
      U.closeModal(wrap);
      onListo(factura);
    });
  }

  async function abrirReciboOrden(order, tenant, onDone) {
    var pac = S.getPatient(order.patientId);
    var precios = {};
    S.cotizador.listPreciosEfectivos(order.tenantId, order.sedeId).forEach(function (p) { precios[p.examId] = p.precio; });
    // En Venezuela, el cajero elige por ORDEN si este cobro sale como
    // Recibo o como Factura (ver el selector en el modal de abajo) — en
    // vez de depender de un único formato fijo para todo el laboratorio
    // (tenant.formatoFactura, Configuración → Operación). La elección
    // queda guardada en order.tipoDocumentoVE para que reimprimir/reenviar
    // más adelante use siempre la misma, sin volver a preguntar. El resto
    // de países sigue exactamente con el formato fijo de siempre.
    function formatoClasicoElegido() {
      if (tenant.pais === "VE" && order.tipoDocumentoVE) return order.tipoDocumentoVE === "factura";
      return tenant.formatoFactura === "clasica";
    }

    async function generarYEnviar(pago) {
      var esFacturaClasica = formatoClasicoElegido() && order.facturaClasica;
      var bytes = esFacturaClasica
        ? await BIO_PDF_FACTURA_CLASICA.buildFacturaClasicaPDF(order, pac, tenant, order.facturaClasica)
        : await BIO_PDF_RECIBO_ORDEN.buildReciboOrdenPDF(order, pac, tenant, pago, precios);
      var nombreArchivo = (esFacturaClasica ? "Factura_" : "Recibo_") + "Orden_" + order.numeroOrden + ".pdf";
      U.downloadBytes(bytes, nombreArchivo);
      U.toast((esFacturaClasica ? "Factura" : "Recibo") + " generado y descargado.", "success");
      // Con Factura Estilo Clásico el monto que de verdad cobra la factura
      // (con su propio descuento/impuesto) puede no ser igual al Valor a
      // Cobrar de la orden — se usa el Total a Pagar real de la factura
      // para que el mensaje de envío no diga un monto distinto al del PDF.
      var monto = esFacturaClasica
        ? Math.max(0, order.facturaClasica.filas.reduce(function (a, f) { return a + f.precio * f.cantidad; }, 0) - (order.facturaClasica.descuento || 0) + (order.facturaClasica.impuesto || 0))
        : (pago.monto != null ? pago.monto : order.valorCobrar);
      var extra = equivalentesTodasMonedasTexto(tenant, monto);
      var mensaje = "Hola " + (pac ? U.nombreCompleto(pac).split(" ")[0] : "") + " 👋 Adjunto " + (esFacturaClasica ? "la factura" : "el recibo de pago") + " de tu orden " + order.numeroOrden + " en " + tenant.nombre + " por " + fmtMoneda(monto) + (extra ? " (" + extra + ")" : "") + ". ¡Gracias por tu confianza!";
      var wrapEnvio = U.openModal(
        '<h3 class="modal-title">' + (esFacturaClasica ? "Factura lista" : "Recibo listo") + '</h3>' +
        '<p class="text-muted" style="margin-top:0">Ya se descargó el PDF. Adjúntalo antes de enviar por el canal que elijas, o imprímelo directamente.</p>' +
        '<div class="flex gap-2 wrap">' +
        '<button class="btn btn-outline btn-sm" id="rec-ord-print">' + U.icon("printer") + " Imprimir</button>" +
        // "Compartir con PDF Adjunto" (cuando el celular lo admite) es el
        // único que de verdad adjunta el archivo — se deja con el color de
        // WhatsApp para que se note que es la forma recomendada de enviar.
        // "Enviar por WhatsApp" manda solo el texto y exige adjuntar el PDF
        // a mano después, que es justo el paso donde algunos celulares (al
        // compartir el archivo ya descargado desde Notificaciones/Descargas)
        // terminan mandando un enlace "blob:" roto en vez del PDF real.
        U.botonCompartirPDFHtml("rec-ord-compartir", "btn-whatsapp btn-sm") +
        (pac && pac.celular ? '<button class="btn btn-outline btn-sm" id="rec-ord-wa" title="Manda solo el texto — tendrás que adjuntar el PDF a mano">' + U.icon("send") + " ¿No aparece WhatsApp arriba? Ábrelo tú</button>" : "") +
        // Para que el mismo cajero pueda rotular los tubos sin salir de
        // esta pantalla — justo después de cobrar, sin tener que volver a
        // la orden ni a ningún otro lado a buscar el botón de stickers.
        '<button class="btn btn-outline btn-sm" id="rec-ord-stickers">' + U.icon("printer") + " Imprimir Stickers</button>" +
        "</div>" +
        (pac && pac.email ? U.emailProviderButtonsHtml("rec-ord-mail") : '<p class="text-muted" style="font-size:12px;margin-top:10px">Este paciente no tiene correo ni WhatsApp guardados para enviarlo directo — descarga e imprime, o agrégalos a su ficha.</p>') +
        '<div class="flex justify-between" style="margin-top:16px"><button class="btn btn-ghost" data-modal-close>Cerrar</button></div>'
      );
      wrapEnvio.querySelector("#rec-ord-print").addEventListener("click", function () {
        var blob = new Blob([bytes], { type: "application/pdf" });
        var url = URL.createObjectURL(blob);
        var w = window.open(url, "_blank");
        if (w) w.addEventListener("load", function () { w.print(); });
      });
      wrapEnvio.querySelector("#rec-ord-stickers").addEventListener("click", function () {
        window.BIO_PDF.imprimirStickersRapido(order, pac, tenant);
      });
      var btnWa = wrapEnvio.querySelector("#rec-ord-wa");
      if (btnWa) btnWa.addEventListener("click", function () {
        var numero = U.numeroWhatsapp(pac.celular, tenant.pais);
        window.open("https://wa.me/" + numero + "?text=" + encodeURIComponent(mensaje), "_blank");
      });
      var btnCompartir = wrapEnvio.querySelector("#rec-ord-compartir");
      if (btnCompartir) btnCompartir.addEventListener("click", function () { U.compartirPDF(bytes, nombreArchivo, mensaje); });
      if (pac && pac.email) U.wireEmailProviderButtons(wrapEnvio, "rec-ord-mail", pac.email, (esFacturaClasica ? "Factura" : "Recibo de pago") + " — " + tenant.nombre, mensaje);
      if (onDone) onDone();
    }

    // Con Factura Estilo Clásico, antes de generar (pagado ya o recién
    // confirmado) hace falta armar la factura (código/precio/cantidad de
    // cada examen, descuento, impuesto, observaciones) — pero solo la
    // PRIMERA vez para esta orden; si ya se armó antes (order.facturaClasica),
    // se reutiliza tal cual, igual que order.pago ya se reutiliza siempre.
    function continuarConPago(pago) {
      if (formatoClasicoElegido() && !order.facturaClasica) {
        abrirEditorFacturaClasica(order, pac, tenant, precios, function (factura) {
          order.facturaClasica = factura;
          S.saveOrder(order);
          generarYEnviar(pago);
        });
        return;
      }
      generarYEnviar(pago);
    }

    if (order.pago) { await continuarConPago(order.pago); return; }

    // Con "Recibo de Pago detallado" activo, una orden que pertenece a un
    // convenio se trata como lo que es — un cargo a crédito, no un pago
    // recibido en el momento — así que no tiene sentido pedir "¿ya pagó?"
    // ni un método de pago; se genera directo el cargo a la cuenta del
    // convenio. Sin esta opción (o para órdenes particulares), el flujo de
    // siempre sigue igual.
    var esCargoConvenio = !!(tenant.reciboConvenioComoCredito && order.convenioId);
    // Si el convenio de esta orden tiene copago activado (ver "Nuevo
    // Convenio / Tarifa" -> "Este convenio maneja copago"), el paciente sí
    // paga una parte de su bolsillo — solo esa parte necesita método de
    // pago y confirmación; el resto sigue yendo a crédito del convenio
    // exactamente igual que antes.
    var convenio = order.convenioId ? S.cotizador.listConvenios(order.tenantId).filter(function (c) { return c.id === order.convenioId; })[0] : null;
    // Copago solo existe para laboratorios de Colombia (ver "Nuevo Convenio
    // / Tarifa" en views-cotizador.js) — se vuelve a comprobar aquí por si
    // un convenio de otro país quedó con tieneCopago=true de antes de esta
    // restricción. Así nunca se mezcla con Cashea (exclusivo de Venezuela),
    // que es justo la combinación que causaba descuadres en el total.
    var valorCopago = (esCargoConvenio && tenant.pais === "CO") ? C.calcularCopago(convenio, order.valorCobrar) : 0;
    var tieneCopago = valorCopago > 0;
    var valorConvenio = order.valorCobrar - valorCopago;
    // El paciente puede pagar menos de lo que debe (abono parcial) — el
    // monto a pagar (valorCopago o el valor completo) sale prellenado,
    // pero es editable. Si lo que se recibe es menor, la orden queda
    // "Parcial" con un saldo pendiente que se puede ir completando
    // después con "Agregar Abono" (ver el botón en el detalle de la
    // orden), en vez de forzar a elegir entre "pagó todo" o "no pagó
    // nada" — así funciona un sistema financiero de verdad.
    var montoDebido = tieneCopago ? valorCopago : order.valorCobrar;
    // Recargo configurable por laboratorio (Configuración → Operación →
    // "Cashea", solo Venezuela) que se le suma al monto a pagar cuando se
    // elige Cashea como método de pago — se calcula SIEMPRE sobre
    // montoDebido (el valor original, sin recargo), nunca sobre lo que el
    // usuario haya terminado escribiendo a mano en "Monto Recibido" (un
    // abono parcial no cambia cuánto se le debe en total por el recargo).
    var pctCashea = pctRecargoCashea(tenant);
    // Solo Venezuela: elegir por ORDEN si este cobro sale como Recibo o
    // como Factura — ver formatoClasicoElegido() más arriba. El resto de
    // países no ve este selector y sigue con el formato fijo de siempre
    // (tenant.formatoFactura).
    var selectorTipoDocVE = tenant.pais === "VE"
      ? '<div class="field" style="max-width:220px;margin:10px 0"><label>Tipo de Documento</label>' +
        '<select id="rec-ord-tipo-doc">' +
        '<option value="recibo"' + (formatoClasicoElegido() ? "" : " selected") + '>🧾 Recibo de Pago</option>' +
        '<option value="factura"' + (formatoClasicoElegido() ? " selected" : "") + '>📄 Factura</option>' +
        "</select></div>"
      : "";
    var wrapConfirm = U.openModal(
      tieneCopago
        ? '<h3 class="modal-title">Copago — Orden ' + order.numeroOrden + '</h3>' +
          '<p class="text-muted" style="margin-top:0">El convenio <b>' + U.esc(order.convenioNombre || "—") + "</b> maneja copago: el paciente paga <b>" + fmtMoneda(valorCopago) + fmtMonedaEquiv(tenant, valorCopago) + "</b> y el resto (<b>" + fmtMoneda(valorConvenio) + fmtMonedaEquiv(tenant, valorConvenio) + "</b>) queda a crédito del convenio.</p>" +
          selectorTipoDocVE +
          '<div style="margin:10px 0">' + U.htmlPagoMultiMoneda("rec-ord") + "</div>" +
          '<label class="checkbox-row" style="margin-top:10px"><input type="checkbox" id="rec-ord-confirmo"/> Confirmo que el paciente pagó lo indicado arriba y se genera el cargo a crédito del resto al convenio ' + U.esc(order.convenioNombre || "—") + "</label>" +
          '<div class="flex justify-between" style="margin-top:16px"><button class="btn btn-ghost" data-modal-close>Cancelar</button><button class="btn btn-primary" id="rec-ord-confirmar" disabled>Confirmar y Generar Recibo</button></div>'
        : esCargoConvenio
        ? '<h3 class="modal-title">Cargo a Convenio — Orden ' + order.numeroOrden + '</h3>' +
          '<p class="text-muted" style="margin-top:0">Esta orden pertenece al convenio <b>' + U.esc(order.convenioNombre || "—") + "</b> — todo convenio se maneja a crédito, así que este recibo queda como cargo a su cuenta, sin método de pago ni confirmación de pago recibido.</p>" +
          selectorTipoDocVE +
          '<label class="checkbox-row" style="margin-top:10px"><input type="checkbox" id="rec-ord-confirmo"/> Confirmo generar el cargo a crédito de ' + fmtMoneda(order.valorCobrar) + fmtMonedaEquiv(tenant, order.valorCobrar) + " al convenio " + U.esc(order.convenioNombre || "—") + "</label>" +
          '<div class="flex justify-between" style="margin-top:16px"><button class="btn btn-ghost" data-modal-close>Cancelar</button><button class="btn btn-primary" id="rec-ord-confirmar" disabled>Generar Cargo a Convenio</button></div>'
        : '<h3 class="modal-title">Recibo de Pago — Orden ' + order.numeroOrden + '</h3>' +
          '<p class="text-muted" style="margin-top:0">Antes de generar el recibo, confirma cuánto pagó el cliente. Si paga menos del valor total, la orden queda con saldo pendiente y podrás agregar el resto más adelante desde "Agregar Abono". Valor total: ' + fmtMoneda(order.valorCobrar) + fmtMonedaEquiv(tenant, order.valorCobrar) + "</p>" +
          selectorTipoDocVE +
          '<div style="margin:10px 0">' + U.htmlPagoMultiMoneda("rec-ord") + "</div>" +
          '<label class="checkbox-row" style="margin-top:10px"><input type="checkbox" id="rec-ord-confirmo"/> Confirmo que el cliente pagó el monto indicado arriba</label>' +
          '<div class="flex justify-between" style="margin-top:16px"><button class="btn btn-ghost" data-modal-close>Cancelar</button><button class="btn btn-primary" id="rec-ord-confirmar" disabled>Confirmar Pago y Generar Recibo</button></div>'
    );
    var chk = wrapConfirm.querySelector("#rec-ord-confirmo");
    var btnConfirmar = wrapConfirm.querySelector("#rec-ord-confirmar");
    chk.addEventListener("change", function () { btnConfirmar.disabled = !chk.checked; });
    // La Súper Caja (varias monedas/métodos en un solo cobro) no aplica en
    // el cargo 100% a crédito de un convenio (sin copago): ahí no se
    // recibe ningún pago, nada que registrar.
    var pagoMulti = (esCargoConvenio && !tieneCopago) ? null : U.wirePagoMultiMoneda("rec-ord", {
      tenant: tenant,
      metodosHtml: opcionesMetodoPagoHtml(tenant),
      montoObjetivoBase: function () { return montoDebido; },
      pctRecargoCashea: pctCashea,
      montoInicial: montoDebido,
      fmtMonto: function (n) { return fmtMoneda(n) + fmtMonedaEquiv(tenant, n); }
    });
    btnConfirmar.addEventListener("click", async function () {
      var session = BIO_AUTH.getSession();
      var selTipoDoc = wrapConfirm.querySelector("#rec-ord-tipo-doc");
      if (selTipoDoc) order.tipoDocumentoVE = selTipoDoc.value;
      var resultadoPago = pagoMulti ? pagoMulti.obtenerResultado() : { montoAplicadoBase: order.valorCobrar, metodoPago: "", detalle: [], casheaRecargoValor: 0 };
      var montoRecibido = resultadoPago.montoAplicadoBase;
      // El recargo se calcula SIEMPRE sobre montoDebido (el valor original
      // antes del recargo), sin importar qué haya terminado escribiendo el
      // usuario en la Súper Caja — es un monto fijo que se le suma a lo
      // que la orden realmente vale al elegir Cashea, no algo que dependa
      // de si el pago fue parcial.
      var recargoAplicado = resultadoPago.casheaRecargoValor;
      // El recargo SIEMPRE debe terminar reflejado en order.valorCobrar (el
      // valor total de la orden) — si no, "VALOR TOTAL DE LA ORDEN" en el
      // recibo (y en el Informe Cashea) queda por debajo de la suma real de
      // "COPAGO DEL PACIENTE" + "A CARGO DEL CONVENIO", que sí incluye el
      // recargo a través de valorCopago. Bug real detectado y corregido:
      // antes, con copago, solo se le sumaba a valorCopago y nunca a
      // order.valorCobrar, dejando el total $recargoAplicado por debajo de
      // lo que de verdad suman sus dos partes.
      if (!esCargoConvenio || tieneCopago) order.valorCobrar += recargoAplicado;
      if (tieneCopago) valorCopago += recargoAplicado;
      var pago = tieneCopago
        ? { fecha: new Date().toISOString(), metodoPago: resultadoPago.metodoPago, monto: montoRecibido, valorCopago: valorCopago, valorConvenio: valorConvenio, tieneCopago: true, esCredito: true, confirmadoPor: session.nombre, casheaRecargoPorcentaje: recargoAplicado > 0 ? pctCashea : 0, casheaRecargoValor: recargoAplicado, detalleMultiMoneda: resultadoPago.detalle }
        : esCargoConvenio
        ? { fecha: new Date().toISOString(), monto: order.valorCobrar, confirmadoPor: session.nombre, esCredito: true }
        : { fecha: new Date().toISOString(), metodoPago: resultadoPago.metodoPago, monto: montoRecibido, confirmadoPor: session.nombre, casheaRecargoPorcentaje: recargoAplicado > 0 ? pctCashea : 0, casheaRecargoValor: recargoAplicado, detalleMultiMoneda: resultadoPago.detalle };
      order.pago = pago;
      // El primer abono es este mismo pago recién confirmado — de aquí en
      // adelante order.abonos es la fuente de verdad de cuánto se ha
      // recibido en total (ver C.totalAbonado), sin importar si se pagó
      // de una sola vez o en varias partes. Un cargo 100% a crédito de
      // convenio (sin copago) no genera ningún abono: ese día no entró
      // nada de efectivo, todo queda pendiente de cobrarle al convenio.
      if (!esCargoConvenio || tieneCopago) {
        order.abonos = [{ id: S.uid("abono"), fecha: pago.fecha, monto: montoRecibido, metodoPago: pago.metodoPago, confirmadoPor: session.nombre, detalleMultiMoneda: pago.detalleMultiMoneda }];
      }
      // Asiento contable automático: reconoce el ingreso por el valor
      // TOTAL de la orden (order.valorCobrar) en este mismo momento —
      // nunca solo por lo que entró en efectivo — repartiendo el Débito
      // entre lo recibido ahora y lo que quede pendiente (a crédito del
      // convenio, si esCargoConvenio/tieneCopago, o del propio paciente si
      // quedó con abono parcial). cuentaPorCobrarContable queda guardada
      // en la orden para que un abono posterior (ver abrirAgregarAbono y
      // Cartera->abrirRegistrarPagoConvenio) sepa a cuál cuenta aplicar el
      // cobro, sin volver a acreditar Ingresos otra vez. Módulo Contable:
      // solo si el laboratorio lo tiene autorizado (ver S.contabilidad) —
      // nunca debe poder afectar el pago real ya recibido ni el recibo que
      // se genera abajo, así que va envuelto en try/catch y sin esperar su
      // resultado (fire-and-forget, igual que fbWrite).
      order.cuentaPorCobrarContable = esCargoConvenio ? "1306" : "1305";
      S.saveOrder(order);
      try {
        S.contabilidad.crearAsientoVentaYCobro(tenant, {
          fecha: pago.fecha, concepto: "Venta orden " + order.numeroOrden + (pac ? " (" + U.nombreCompleto(pac) + ")" : ""),
          referencia: order.numeroOrden, creadoPor: session.nombre, valorTotal: order.valorCobrar,
          cuentaPorCobrar: order.cuentaPorCobrarContable, sedeId: order.sedeId,
          lineasPago: (!esCargoConvenio || tieneCopago)
            ? ((pago.detalleMultiMoneda && pago.detalleMultiMoneda.length) ? pago.detalleMultiMoneda : [{ metodoPago: pago.metodoPago, montoBase: montoRecibido }])
            : []
        }).catch(function (e) { console.warn("BIOsoft: no se pudo generar el asiento contable automático ->", e); });
      } catch (e) { console.warn("BIOsoft: no se pudo generar el asiento contable automático ->", e); }
      S.addAudit(order.tenantId, session.nombre, session.rol, "CONFIRMAR_PAGO_ORDEN", "orden", order.id,
        tieneCopago ? "Confirmó un pago de " + fmtMoneda(montoRecibido) + " del copago (" + fmtMoneda(valorCopago) + " en total) y generó el cargo a crédito de " + fmtMoneda(valorConvenio) + " al convenio " + (order.convenioNombre || "—") + " para la orden " + order.numeroOrden + "."
        : esCargoConvenio ? "Generó el cargo a crédito del convenio " + (order.convenioNombre || "—") + " para la orden " + order.numeroOrden + "."
        : "Confirmó un pago de " + fmtMoneda(montoRecibido) + " de la orden " + order.numeroOrden + (montoRecibido < order.valorCobrar ? " (abono parcial)" : "") + " y generó el recibo.");
      U.closeModal(wrapConfirm);
      continuarConPago(pago);
    });
  }

  /* Agregar un abono adicional a una orden que ya quedó con saldo
     pendiente (ver "Monto Recibido" en abrirReciboOrden, más arriba) —
     así es como un sistema financiero de verdad maneja pagos en cuotas:
     cada abono queda registrado con su propia fecha, monto y método, se
     suma al historial (order.abonos) y se entrega un recibo actualizado
     mostrando cuánto se ha pagado en total y cuánto sigue faltando, para
     que el cliente lo entienda de un vistazo. */
  function abrirAgregarAbono(order, tenant, onDone) {
    var pac = S.getPatient(order.patientId);
    var saldo = C.saldoPendienteOrden(order);
    var wrap = U.openModal(
      '<h3 class="modal-title">Agregar Abono — Orden ' + order.numeroOrden + '</h3>' +
      '<p class="text-muted" style="margin-top:0">Saldo pendiente actual: <b>' + fmtMoneda(saldo) + fmtMonedaEquiv(tenant, saldo) + '</b>.</p>' +
      '<div style="margin:10px 0">' + U.htmlPagoMultiMoneda("ab") + "</div>" +
      '<div class="flex justify-between" style="margin-top:16px"><button class="btn btn-ghost" data-modal-close>Cancelar</button><button class="btn btn-primary" id="ab-confirmar">Registrar Abono y Generar Recibo</button></div>'
    );
    var btnConfirmar = wrap.querySelector("#ab-confirmar");
    // El recargo Cashea no aplica aquí (ya se fijó, si correspondía, en el
    // pago original de la orden — un abono posterior no recalcula nada de
    // eso, igual que antes de la Súper Caja). Lo que SÍ cambia respecto a
    // antes: ya no se rechaza un abono que exceda el saldo — si el cliente
    // entrega más de lo que debe (ej. paga con un billete grande), se
    // registra como abono solo el saldo y el resto queda como vuelto a
    // entregar (ver obtenerResultado().vueltoBase), tal como funciona una
    // caja de verdad.
    var pagoMulti = U.wirePagoMultiMoneda("ab", {
      tenant: tenant,
      metodosHtml: opcionesMetodoPagoHtml(tenant),
      montoObjetivoBase: function () { return saldo; },
      pctRecargoCashea: 0,
      montoInicial: saldo,
      fmtMonto: function (n) { return fmtMoneda(n) + fmtMonedaEquiv(tenant, n); },
      onChange: function (info) { btnConfirmar.disabled = !info || info.recibidoBase <= 0; }
    });
    btnConfirmar.addEventListener("click", async function () {
      var session = BIO_AUTH.getSession();
      var resultado = pagoMulti.obtenerResultado();
      var monto = resultado.montoAplicadoBase;
      if (monto <= 0) return;
      var metodoPago = resultado.metodoPago;
      var fecha = new Date().toISOString();
      order.abonos = order.abonos || [];
      order.abonos.push({ id: S.uid("abono"), fecha: fecha, monto: monto, metodoPago: metodoPago, confirmadoPor: session.nombre, detalleMultiMoneda: resultado.detalle });
      S.saveOrder(order);
      // Asiento contable automático: este abono YA estaba a crédito (se
      // reconoció el ingreso completo al confirmar la venta — ver
      // abrirReciboOrden más arriba), así que aquí solo se mueve de la
      // cuenta por cobrar hacia donde de verdad entró el dinero, nunca se
      // vuelve a acreditar Ingresos. Una orden de antes de que existiera
      // cuentaPorCobrarContable usa "1305" (Clientes) por defecto.
      try {
        S.contabilidad.crearAsientoCobroCuentaPorCobrar(tenant, {
          fecha: fecha, concepto: "Abono orden " + order.numeroOrden + (pac ? " (" + U.nombreCompleto(pac) + ")" : ""),
          referencia: order.numeroOrden, creadoPor: session.nombre, cuentaPorCobrar: order.cuentaPorCobrarContable || "1305", sedeId: order.sedeId,
          lineasPago: (resultado.detalle && resultado.detalle.length) ? resultado.detalle : [{ metodoPago: metodoPago, montoBase: monto }]
        }).catch(function (e) { console.warn("BIOsoft: no se pudo generar el asiento contable automático ->", e); });
      } catch (e) { console.warn("BIOsoft: no se pudo generar el asiento contable automático ->", e); }
      var nuevoSaldo = C.saldoPendienteOrden(order);
      S.addAudit(order.tenantId, session.nombre, session.rol, "AGREGAR_ABONO_ORDEN", "orden", order.id,
        "Registró un abono de " + fmtMoneda(monto) + " para la orden " + order.numeroOrden + " (" + (nuevoSaldo > 0 ? "saldo pendiente: " + fmtMoneda(nuevoSaldo) : "queda totalmente pagada") + ").");
      U.closeModal(wrap);
      var precios = {};
      S.cotizador.listPreciosEfectivos(order.tenantId, order.sedeId).forEach(function (p) { precios[p.examId] = p.precio; });
      var bytes = await BIO_PDF_RECIBO_ORDEN.buildReciboOrdenPDF(order, pac, tenant, order.pago, precios);
      U.downloadBytes(bytes, "Recibo_Abono_Orden_" + order.numeroOrden + ".pdf");
      U.toast("Abono registrado" + (nuevoSaldo > 0 ? " — saldo pendiente: " + fmtMoneda(nuevoSaldo) : " — orden totalmente pagada") + ".", "success");
      var extra = equivalentesTodasMonedasTexto(tenant, monto);
      var mensaje = "Hola " + (pac ? U.nombreCompleto(pac).split(" ")[0] : "") + " 👋 Adjunto el recibo de tu abono de " + fmtMoneda(monto) + (extra ? " (" + extra + ")" : "") + " a la orden " + order.numeroOrden + " en " + tenant.nombre + "." + (nuevoSaldo > 0 ? " Saldo pendiente: " + fmtMoneda(nuevoSaldo) + fmtMonedaEquiv(tenant, nuevoSaldo) + "." : " ¡Con esto tu orden queda totalmente pagada!");
      var wrapEnvio = U.openModal(
        '<h3 class="modal-title">Recibo de abono listo</h3>' +
        '<p class="text-muted" style="margin-top:0">Ya se descargó el PDF. Adjúntalo antes de enviar por el canal que elijas, o imprímelo directamente.</p>' +
        '<div class="flex gap-2 wrap">' +
        '<button class="btn btn-outline btn-sm" id="ab-print">' + U.icon("printer") + " Imprimir</button>" +
        // Ver nota en abrirReciboOrden: "Compartir con PDF Adjunto" adjunta
        // el archivo de verdad y se prioriza; "Enviar por WhatsApp" es solo
        // texto (exige adjuntar el PDF a mano después).
        U.botonCompartirPDFHtml("ab-compartir", "btn-whatsapp btn-sm") +
        (pac && pac.celular ? '<button class="btn btn-outline btn-sm" id="ab-wa" title="Manda solo el texto — tendrás que adjuntar el PDF a mano">' + U.icon("send") + " ¿No aparece WhatsApp arriba? Ábrelo tú</button>" : "") +
        "</div>" +
        (pac && pac.email ? U.emailProviderButtonsHtml("ab-mail") : '<p class="text-muted" style="font-size:12px;margin-top:10px">Este paciente no tiene correo ni WhatsApp guardados para enviarlo directo — descarga e imprime, o agrégalos a su ficha.</p>') +
        '<div class="flex justify-between" style="margin-top:16px"><button class="btn btn-ghost" data-modal-close>Cerrar</button></div>'
      );
      wrapEnvio.querySelector("#ab-print").addEventListener("click", function () {
        var blob = new Blob([bytes], { type: "application/pdf" });
        var url = URL.createObjectURL(blob);
        var w = window.open(url, "_blank");
        if (w) w.addEventListener("load", function () { w.print(); });
      });
      var btnWa = wrapEnvio.querySelector("#ab-wa");
      if (btnWa) btnWa.addEventListener("click", function () {
        var numero = U.numeroWhatsapp(pac.celular, tenant.pais);
        window.open("https://wa.me/" + numero + "?text=" + encodeURIComponent(mensaje), "_blank");
      });
      var btnCompartirAbono = wrapEnvio.querySelector("#ab-compartir");
      if (btnCompartirAbono) btnCompartirAbono.addEventListener("click", function () { U.compartirPDF(bytes, "Recibo_Abono_Orden_" + order.numeroOrden + ".pdf", mensaje); });
      if (pac && pac.email) U.wireEmailProviderButtons(wrapEnvio, "ab-mail", pac.email, "Recibo de abono — " + tenant.nombre, mensaje);
      if (onDone) onDone();
    });
  }

  // Corrige el monto de un pago YA CONFIRMADO (ej. se digitó $4.000 en vez
  // de $4 por error) — exige la clave de administrador y el motivo, igual
  // que corregir un resultado ya validado (ver abrirCorreccion() en
  // views-results.js), para dejar trazabilidad completa de quién, cuándo y
  // por qué se tocó un monto ya cobrado. order.abonos es la fuente de
  // verdad de cuánto se ha recibido (ver totalAbonado() en catalog.js), así
  // que la corrección se hace ahí; si el abono corregido es el primero
  // (el pago inicial de la orden), también se actualiza order.pago.monto
  // para que ambos queden sincronizados.
  function abrirCorregirMontoPago(order, tenant, onDone) {
    var session = BIO_AUTH.getSession();
    var abonos = order.abonos || [];
    if (!abonos.length) { U.toast("Esta orden no tiene ningún pago registrado para corregir.", "error"); return; }

    function pasoClaveMotivo() {
      var wrap = U.openModal(
        '<h3 class="modal-title">' + U.icon("lock") + ' Corregir Monto de un Pago</h3>' +
        '<p class="text-muted">Ya se confirmó un pago para la orden ' + order.numeroOrden + '. Para corregir el monto (ej. un error de digitación) se requiere la clave de administrador del laboratorio y el motivo, dejando trazabilidad completa (usuario, fecha y hora).</p>' +
        '<div class="field"><label>Clave de administrador *</label><div class="password-field-wrap"><input type="password" id="cp-clave"/>' + U.passwordToggleBtnHtml() + "</div></div>" +
        '<div class="field"><label>Motivo de la corrección *</label><textarea id="cp-motivo" placeholder="Ej: Se digitó $4.000 por error, el paciente pagó $4."></textarea></div>' +
        '<div class="flex gap-2 justify-between"><button class="btn btn-ghost" data-modal-close>Cancelar</button><button class="btn btn-danger" id="cp-continuar">Verificar y Continuar</button></div>'
      );
      wrap.querySelector("#cp-continuar").addEventListener("click", function () {
        var clave = wrap.querySelector("#cp-clave").value;
        var motivo = wrap.querySelector("#cp-motivo").value.trim();
        if (!motivo) { U.toast("Describe el motivo de la corrección.", "error"); return; }
        if (!BIO_AUTH.verificarClaveAdmin(clave)) { U.toast("Clave de administrador incorrecta.", "error"); return; }
        U.closeModal(wrap);
        pasoElegirYCorregir(motivo);
      });
    }

    function pasoElegirYCorregir(motivo) {
      var wrap = U.openModal(
        '<h3 class="modal-title">Corregir Monto — Orden ' + order.numeroOrden + '</h3>' +
        (abonos.length > 1
          ? '<div class="field"><label>¿Cuál de los pagos registrados quieres corregir?</label><select id="cp-abono">' +
            abonos.map(function (a, i) { return '<option value="' + i + '">' + U.fmtFecha(a.fecha) + " — " + fmtMoneda(a.monto) + " (" + C.labelMetodoPago(tenant, a.metodoPago) + ")</option>"; }).join("") +
            "</select></div>"
          : "") +
        '<div id="cp-actual-box"></div>' +
        '<div class="field"><label>Monto correcto *</label><input type="text" inputmode="decimal" id="cp-nuevo-monto" placeholder="Ej: 4 o 4.50"/></div>' +
        '<div class="flex gap-2 justify-between" style="margin-top:10px"><button class="btn btn-ghost" data-modal-close>Cancelar</button><button class="btn btn-primary" id="cp-guardar">' + U.icon("check") + " Guardar Corrección</button></div>"
      );
      var sel = wrap.querySelector("#cp-abono");
      function actualizarActual() {
        var idx = sel ? parseInt(sel.value, 10) : 0;
        var a = abonos[idx];
        wrap.querySelector("#cp-actual-box").innerHTML = '<p class="text-muted" style="margin:0 0 10px">Monto actual (a corregir): <b style="color:var(--danger,#b91c1c)">' + fmtMoneda(a.monto) + fmtMonedaEquiv(tenant, a.monto) + "</b></p>";
      }
      if (sel) sel.addEventListener("change", actualizarActual);
      actualizarActual();

      wrap.querySelector("#cp-guardar").addEventListener("click", function () {
        var idx = sel ? parseInt(sel.value, 10) : 0;
        var nuevoMonto = U.parseMonto(wrap.querySelector("#cp-nuevo-monto").value);
        if (nuevoMonto <= 0) { U.toast("Escribe el monto correcto.", "error"); return; }
        var abono = abonos[idx];
        var montoAnterior = abono.monto;
        abono.monto = nuevoMonto;
        if (idx === 0 && order.pago) order.pago.monto = nuevoMonto;
        order.correccionesPago = order.correccionesPago || [];
        order.correccionesPago.push({ fecha: S.nowISO(), usuario: session.nombre, rol: session.rol, motivo: motivo, abonoId: abono.id, montoAnterior: montoAnterior, montoNuevo: nuevoMonto });
        S.saveOrder(order);
        S.addAudit(session.tenantId, session.nombre, session.rol, "CORRECT_PAYMENT_AMOUNT", "orden", order.id,
          "Corrigió el monto de un pago de la orden " + order.numeroOrden + " de " + fmtMoneda(montoAnterior) + " a " + fmtMoneda(nuevoMonto) + ". Motivo: " + motivo + ".");
        U.toast("Monto corregido correctamente.", "success");
        U.closeModal(wrap);
        onDone();
      });
    }

    pasoClaveMotivo();
  }

  // Solo un Administrador o un Bacteriólogo con el permiso explícito puede
  // generar y enviar Hojas de Remisión — se activa por usuario desde
  // "Usuarios del Laboratorio" (ver views-admin.js), para no dar este
  // manejo a todo el equipo por defecto.
  function puedeGestionarRemision(session) {
    return session.rol === "admin" || session.rol === "superadmin" || !!session.puedeGestionarRemisiones;
  }

  function renderOrderDetail(root, orderId, intento) {
    intento = intento || 0;
    var session = BIO_AUTH.getSession();
    var order = S.getOrder(orderId);
    if (!order) {
      // Reintenta un rato antes de declarar "no encontrada": justo después
      // de crear una orden (ej. al elegir "Continuar sin imprimir" en el
      // modal de stickers, que navega directo a #/ordenes/:id), la copia
      // local (realCache) en modo real puede tardar un instante en reflejar
      // el dato recién escrito a Firestore — sin este reintento, ese
      // instante se veía como un error permanente ("Orden no encontrada",
      // bug real reportado por un auxiliar justo al terminar de crear una
      // orden) aunque la orden sí existiera, obligando a recargar la
      // página a mano para verla.
      if (intento < 10) {
        setTimeout(function () {
          if (document.getElementById("content") !== root) return; // se navegó a otra pantalla mientras tanto
          if (location.hash !== "#/ordenes/" + orderId) return;
          renderOrderDetail(root, orderId, intento + 1);
        }, 300);
        root.innerHTML = '<div class="card"><p class="text-muted">Cargando la orden…</p></div>';
        return;
      }
      root.innerHTML = '<div class="card">Orden no encontrada.</div>';
      return;
    }
    // Un usuario con sede asignada (o un Administrador que eligió "ver"
    // una sede en particular) no puede entrar a una orden de otra sede ni
    // adivinando el enlace a mano (#/ordenes/:id) — mismo criterio que ya
    // oculta esa orden en el listado (BIO_AUTH.filtrarPorSedeActual).
    var sedeEnUso = BIO_AUTH.sedeEnUso();
    if (sedeEnUso && order.sedeId !== sedeEnUso) {
      root.innerHTML = '<div class="card">Orden no encontrada.</div>';
      return;
    }
    var pac = S.getPatient(order.patientId);
    var tenant = BIO_STORE.getTenant(order.tenantId);

    function build() {
      var remisiones = order.remisiones || [];
      var saldoOrden = C.saldoPendienteOrden(order);
      // Antes había hasta 10 botones sueltos en una sola fila — "Editar" y
      // "Agregar Exámenes" son con diferencia los más usados, así que se
      // quedan visibles; el resto (imprimir, documentos, pagos,
      // consentimiento) se agrupa en "Más acciones" (mismo patrón ya
      // usado en Laboratorios Cliente/CRM) para que la cabecera se vea
      // ordenada en vez de amontonada.
      root.innerHTML =
        '<div class="card">' +
          '<div class="card-header"><h3 class="card-title">Orden ' + order.numeroOrden + " — " + window.BIO_badgeEstado(order.estadoGeneral) + '</h3>' +
          '<div class="flex gap-2 wrap"><a class="btn btn-ghost btn-sm" id="btn-back">Volver</a>' +
          '<button class="btn btn-outline btn-sm" id="btn-editar-orden">' + U.icon("edit") + " Editar Orden</button>" +
          '<button class="btn btn-primary btn-sm" id="btn-agregar-examenes">' + U.icon("plus") + " Agregar Exámenes</button>" +
          '<button class="btn btn-outline btn-sm" id="btn-mas-acciones-orden">' + U.icon("more") + " Más acciones</button>" +
          "</div></div>" +
          '<div class="orden-resumen-grid">' +
          seccionBoxHtml("🧑 Paciente y Datos Clínicos",
            field("Paciente", pac ? U.nombreCompleto(pac) : "—") +
            field("Documento", pac ? pac.tipoDocumento + " " + pac.numeroDocumento : "—") +
            field("Edad / Sexo", (pac ? U.edadTexto(pac) : "—") + " · " + (pac ? pac.sexo : "")) +
            field("Fecha de Nacimiento", pac && pac.fechaNacimiento ? new Date(pac.fechaNacimiento + "T00:00:00").toLocaleDateString("es-CO", { day: "2-digit", month: "short", year: "numeric" }) : "—") +
            (pac && pac.pais === "CO" ? field("EPS / Seguro", pac.eps || "—") : "") +
            field("Médico Remitente", order.medicoRemitente || "—") +
            field("Procedencia", order.procedencia) +
            field("Tomado por", order.tomadoPor || "—") +
            field("Prioridad", order.prioridad) +
            field("Fecha de Orden", U.fmtFecha(order.fechaOrden)) +
            field("Diagnóstico", order.diagnostico || "—") +
            field("Observaciones Clínicas", order.observacionesClinicas || "—")
          ) +
          seccionBoxHtml("💳 Facturación", "orden-seccion-facturacion",
            field("Convenio / Empresa Aliada", order.convenioNombre || "Sin convenio (particular)") +
            (tenant.mostrarPrecioOrden ? fieldHtml("Valor a Cobrar", order.valorCobrar ? U.esc(fmtMoneda(order.valorCobrar)) + fmtMonedaEquiv(tenant, order.valorCobrar) : "—") : "") +
            (tenant.mostrarPrecioOrden && order.descuentoMonto > 0 ? fieldHtml("🏷️ Descuento Aplicado",
              U.esc(fmtMoneda(order.subtotalAntesDescuento || 0)) + " → −" + U.esc(fmtMoneda(order.descuentoMonto)) +
              " (" + U.esc(order.descuentoTipo === "porcentaje" ? order.descuentoValorIngresado + "%" : fmtMoneda(order.descuentoValorIngresado)) + ")") : "") +
            (order.monedaPago ? field("Moneda de Pago", C.monedaPagoLabel(order.monedaPago)) : "") +
            (puedeReciboOrden(tenant) ? field("Estado de Pago", !order.pago ? "Pendiente de confirmar"
              : (order.pago.esCredito && !order.pago.tieneCopago) ? "🤝 A Crédito de Convenio — Pendiente de cobrar a " + (order.convenioNombre || "—")
              : saldoOrden > 0 ? "Parcial — Abonado " + fmtMoneda(C.totalAbonado(order)) + " de " + fmtMoneda(C.montoAdeudarPaciente(order)) + " — Saldo " + fmtMoneda(saldoOrden)
              : "✓ Pagado (" + C.labelMetodoPago(tenant, order.pago.metodoPago) + ") — " + U.fmtFecha(order.pago.fecha)) : "") +
            // Igual que en Caja: si el laboratorio maneja varias monedas,
            // aquí se ve de un vistazo cuánto falta por cobrar en cada una
            // (con la tasa del día) y cuánto se recibió ya, moneda por
            // moneda — para no tener que ir a Caja solo para saberlo.
            (puedeReciboOrden(tenant) && saldoOrden > 0.009 && equivalentesTodasMonedasTexto(tenant, saldoOrden)
              ? field("💱 Saldo Pendiente en otras monedas", equivalentesTodasMonedasTexto(tenant, saldoOrden)) : "") +
            (puedeReciboOrden(tenant) && Object.keys(recibidoPorMonedaOrden(tenant, order)).length > 1
              ? field("💱 Recibido por Moneda", fmtPorMonedaTexto(recibidoPorMonedaOrden(tenant, order))) : "")
          ) +
          "</div>" +
          (order.correccionesPago && order.correccionesPago.length ? '<p class="text-muted" style="font-size:12px;margin-top:10px">' + U.icon("history") + " Este pago tiene " + order.correccionesPago.length + " corrección(es) de monto registrada(s) en la trazabilidad." : "") +
          "</div>" +

        codigoConsultaCardHtml(order, pac, tenant) +

        '<div class="card" style="margin-top:16px"><div class="card-header"><h3 class="card-title">Exámenes de la Orden</h3></div>' +
          '<div class="table-wrap"><table><thead><tr><th>Examen</th><th>Sección</th><th>Tubo</th><th>Estado</th><th>Validado / Remitido por</th><th>Fecha</th><th></th></tr></thead><tbody>' +
          order.examenes.map(function (ex, idx) {
            var exCat = C.examenEfectivo(ex.examId, tenant);
            // Un examen que ya no existe en el catálogo (se eliminó o
            // renombró desde Configuración → Catálogo después de crear
            // esta orden) hacía que examenEfectivo() devolviera undefined
            // — exCat.tubo reventaba ahí mismo, con TODA la pantalla de la
            // orden quedando en blanco sin ningún aviso (bug real
            // reportado: "le da en Ver y se queda en blanco", ni siquiera
            // los demás exámenes de esa misma orden se alcanzaban a ver).
            // Mismo criterio ya usado en Resultados (ver "Examen no
            // disponible" en views-results.js): se aísla SOLO esta fila,
            // el resto de la orden (y sus demás exámenes) se sigue viendo
            // y editando con total normalidad.
            if (!exCat) {
              return "<tr><td colspan='6' class='text-danger'>" + U.icon("lock") + " Examen no disponible (código " + U.esc(ex.examId) + ") — se eliminó o renombró del catálogo. Contacta a soporte de BIOsoft para revisarlo.</td>" +
                '<td><div class="flex gap-1 wrap">' + (order.examenes.length > 1 ? '<button class="btn btn-ghost btn-sm" data-quitar-examen="' + idx + '" title="Quitar este examen de la orden">' + U.icon("trash") + "</button>" : "") + "</div></td></tr>";
            }
            var tubo = C.tuboInfo(exCat.tubo);
            return "<tr><td>" + U.esc(exCat.nombre) + "</td><td>" + C.seccionNombre(ex.seccion, tenant) + "</td>" +
              '<td><span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:' + tubo.color + ';margin-right:5px;vertical-align:middle"></span>' + U.esc(tubo.nombre) + "</td>" +
              "<td>" + window.BIO_badgeEstado(ex.estado === "en_proceso" ? "pendiente" : ex.estado) + "</td>" +
              "<td>" + (ex.validadoPor || "—") + "</td><td>" + (ex.fechaValidacion ? U.fmtFecha(ex.fechaValidacion) : "—") + "</td>" +
              '<td><div class="flex gap-1 wrap"><button class="btn btn-outline btn-sm" data-goresult="' + idx + '">Ir a captura</button>' +
              (order.examenes.length > 1 ? '<button class="btn btn-ghost btn-sm" data-quitar-examen="' + idx + '" title="Quitar este examen de la orden">' + U.icon("trash") + "</button>" : "") +
              "</div></td></tr>";
          }).join("") +
          "</tbody></table></div></div>" +

        (remisiones.length ? '<div class="card" style="margin-top:16px"><div class="card-header"><h3 class="card-title">Hojas de Remisión Generadas (' + remisiones.length + ')</h3></div>' +
          '<div class="table-wrap"><table><thead><tr><th>N°</th><th>Fecha</th><th>Laboratorio de Referencia</th><th># Exámenes</th><th>Generó</th><th></th></tr></thead><tbody>' +
          remisiones.map(function (r, i) {
            return "<tr><td>" + U.esc(r.numero) + "</td><td>" + U.fmtFecha(r.fecha) + "</td><td>" + U.esc(r.laboratorioDestino.nombre) + "</td><td>" + r.examenes.length + "</td><td>" + U.esc(r.generadoPor || "—") + "</td>" +
              '<td><button class="btn btn-ghost btn-sm" data-redescargar-remision="' + i + '">' + U.icon("download") + " PDF</button></td></tr>";
          }).join("") + "</tbody></table></div></div>" : "");

      document.getElementById("btn-back").addEventListener("click", function () { location.hash = "#/ordenes"; });
      document.getElementById("btn-editar-orden").addEventListener("click", function () { abrirEditarOrden(order, tenant, build); });
      document.getElementById("btn-agregar-examenes").addEventListener("click", function () { abrirAgregarExamenesOrden(order, pac, tenant, build); });
      document.getElementById("btn-mas-acciones-orden").addEventListener("click", function () { abrirMasAccionesOrden(order, pac, tenant, saldoOrden, remisiones, build); });
      var btnEnviarCodigoWa = document.getElementById("btn-enviar-codigo-wa");
      if (btnEnviarCodigoWa) btnEnviarCodigoWa.addEventListener("click", function () {
        var numeroPacienteWA = pac ? (pac.celular || pac.telefono || "") : "";
        if (!numeroPacienteWA) { U.toast("Este paciente no tiene un número de WhatsApp registrado — edítalo desde Pacientes.", "error"); return; }
        var parrafo = "Aquí tienes de nuevo el acceso a tus resultados de *" + (tenant.nombre || "nuestro laboratorio") + "* (Orden *" + order.numeroOrden + "*):";
        // El mensaje se manda YA MISMO, sin esperar ninguna confirmación
        // primero: retrasarlo arriesgaría que el navegador bloquee la
        // ventana de WhatsApp por no abrirse ya dentro del propio clic (el
        // mismo motivo por el que la descarga de PDF en el portal del
        // paciente abre su ventana de forma síncrona). Pero si todavía no
        // hay confirmación de que este resultado quedó publicado de verdad
        // en la Página Web (la publicación puede tardar unos segundos:
        // generar el PDF, subirlo y verificarlo contra el servidor), se
        // dispara esa publicación en paralelo y, si de verdad falla, se
        // avisa con un error que no se puede pasar por alto — para que el
        // laboratorio lo sepa de inmediato y pueda usar "Actualizar en la
        // Página Web" o llamar al paciente, en vez de enterarse solo
        // cuando el paciente reclame que no le aparece nada (caso real
        // reportado).
        enviarCodigoConsultaWhatsApp(order, pac, tenant, numeroPacienteWA, parrafo);
        var yaPublicado = (order.canalesEnvio || []).some(function (c) { return c.canal === "Página Web"; });
        if (!yaPublicado && window.BIO_REPORTS) {
          window.BIO_REPORTS.publicarAutomaticamenteSiCorresponde(order).then(function (r) {
            if (!(r && r.publicado) && tenant && tenant.paginaWeb && tenant.paginaWeb.activo) {
              U.toast("⚠ Le acabas de enviar el enlace al paciente, pero el resultado AÚN NO quedó publicado en la Página Web" + (r && r.razon ? " (" + r.razon + ")" : "") + ". Usa \"Actualizar en la Página Web\" antes de que el paciente intente consultarlo.", "error");
            }
          }).catch(function (err) {
            console.warn("BIOsoft: no se pudo confirmar la publicación justo después de enviar el código por WhatsApp ->", err);
            U.toast("⚠ Le acabas de enviar el enlace al paciente, pero no se pudo confirmar que el resultado ya esté disponible en la Página Web. Usa \"Actualizar en la Página Web\" para asegurarte.", "error");
          });
        }
      });
      var btnImprimirCodigo = document.getElementById("btn-imprimir-codigo");
      if (btnImprimirCodigo) btnImprimirCodigo.addEventListener("click", function () { imprimirCodigoConsulta(order, pac, tenant); });
      var btnRepublicarResultado = document.getElementById("btn-republicar-resultado");
      if (btnRepublicarResultado) btnRepublicarResultado.addEventListener("click", function () {
        if (!window.BIO_REPORTS) { U.toast("No se pudo cargar el módulo de Reportes — recarga la página e intenta de nuevo.", "error"); return; }
        var textoOriginal = btnRepublicarResultado.innerHTML;
        btnRepublicarResultado.disabled = true; btnRepublicarResultado.innerHTML = "Publicando…";
        window.BIO_REPORTS.publicarAutomaticamenteSiCorresponde(order).then(function (r) {
          if (r && r.publicado && r.sinAnexoEquipo) {
            U.toast("Resultado actualizado en la Página Web (sin el PDF anexado del equipo, que es muy pesado) — ya se puede consultar con el código " + order.codigoConsulta + ".", "success");
          } else if (r && r.publicado) {
            U.toast("Resultado actualizado en la Página Web — ya se puede consultar con el código " + order.codigoConsulta + ".", "success");
          } else {
            U.toast("No se publicó: " + (r && r.razon ? r.razon : "motivo desconocido") + ".", "error");
          }
        }).catch(function (err) {
          console.warn("BIOsoft: no se pudo republicar el resultado en la Página Web ->", err);
          U.toast("No se pudo publicar el resultado: " + (err && (err.message || err.code) || "revisa tu conexión e intenta de nuevo") + ".", "error");
        }).finally(function () {
          btnRepublicarResultado.disabled = false; btnRepublicarResultado.innerHTML = textoOriginal;
        });
      });
      var btnGenerarCodigoAhora = document.getElementById("btn-generar-codigo-ahora");
      if (btnGenerarCodigoAhora) btnGenerarCodigoAhora.addEventListener("click", function () {
        // Reintento manual + error VISIBLE: la reserva en segundo plano de
        // Nueva Orden solo deja un console.warn si falla (para no
        // interrumpir a nadie con un error de algo que no bloquea crear la
        // orden) — eso significa que un fallo real y persistente (no un
        // simple choque de código, que ya reintenta solo 10 veces) se
        // queda invisible para siempre, sin ninguna pista de qué pasó.
        // Este botón reintenta a mano Y muestra el error real con un
        // toast, para poder diagnosticarlo con certeza en vez de adivinar.
        btnGenerarCodigoAhora.disabled = true;
        btnGenerarCodigoAhora.textContent = "Generando…";
        S.reservarCodigoConsulta(session.tenantId, order.numeroOrden).then(function (codigo) {
          order.codigoConsulta = codigo;
          S.saveOrder(order);
          U.toast("Código generado.", "success");
          build();
        }).catch(function (err) {
          console.error("BIOsoft: fallo al generar el código de consulta ->", err && err.code, err && err.message, err);
          var msg = (err && err.message === "tiempo_agotado")
            ? "La conexión está tardando demasiado para generar el código. Verifica tu internet e inténtalo de nuevo."
            : "No se pudo generar el código (" + ((err && err.code) || (err && err.message) || "error desconocido") + "). Si vuelve a pasar, escríbenos con este mensaje.";
          U.toast(msg, "error");
          btnGenerarCodigoAhora.disabled = false;
          btnGenerarCodigoAhora.textContent = "Generar código ahora";
        });
      });
      root.querySelectorAll("[data-goresult]").forEach(function (b) {
        b.addEventListener("click", function () { location.hash = "#/resultados/" + order.id; });
      });
      root.querySelectorAll("[data-quitar-examen]").forEach(function (b) {
        b.addEventListener("click", function () {
          var idx = parseInt(b.dataset.quitarExamen, 10);
          var ex = order.examenes[idx];
          // Mismo caso que en la tabla de arriba: un examen ya eliminado
          // del catálogo no tiene exCat — se usa un nombre genérico en su
          // lugar para poder quitarlo igual, en vez de que este modal
          // también reviente al leer exCat.nombre.
          var exCat = C.examenEfectivo(ex.examId, tenant) || { nombre: "Examen no disponible (código " + ex.examId + ")", tubo: "" };
          abrirQuitarExamen(order, ex, exCat, idx, tenant, build);
        });
      });
      root.querySelectorAll("[data-redescargar-remision]").forEach(function (b) {
        b.addEventListener("click", function () {
          var r = remisiones[parseInt(b.dataset.redescargarRemision, 10)];
          var bytes = BIO_PDF_REMISION.buildHojaRemisionPDF(Object.assign({}, r, { fecha: new Date(r.fecha) }), tenant);
          U.downloadBytes(bytes, "Hoja_Remision_" + r.numero + ".pdf");
        });
      });
    }
    build();
  }

  // Menú compacto de "Más acciones" del detalle de una orden — reemplaza
  // la fila de hasta 10 botones sueltos (imprimir, documentos, pagos,
  // consentimiento) que antes salían amontonados en la cabecera; mismo
  // patrón ya usado en Laboratorios Cliente y el CRM (ver
  // abrirMenuAcciones en views-admin.js).
  function abrirMenuAccionesOrden(titulo, grupos) {
    var acciones = [];
    var bodyHtml = grupos.map(function (g) {
      var itemsHtml = g.acciones.map(function (a) {
        var idx = acciones.length;
        acciones.push(a);
        return '<button type="button" class="action-menu-row" data-accion-idx="' + idx + '">' +
          '<span class="action-menu-icon">' + U.icon(a.icon || "file") + '</span><span>' + U.esc(a.label) + '</span></button>';
      }).join("");
      return (g.titulo ? '<div class="action-menu-group-title">' + U.esc(g.titulo) + '</div>' : "") + itemsHtml;
    }).join("");
    var wrap = U.openModal(
      '<h3 class="modal-title">' + U.esc(titulo) + '</h3><div class="action-menu-list">' + bodyHtml + "</div>" +
      '<div class="flex justify-between" style="margin-top:14px"><button class="btn btn-ghost" data-modal-close>Cerrar</button><span></span></div>'
    );
    wrap.querySelectorAll("[data-accion-idx]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var accion = acciones[parseInt(btn.dataset.accionIdx, 10)];
        U.closeModal(wrap);
        accion.onClick();
      });
    });
    return wrap;
  }

  // Orden de Laboratorio en PDF (ver pdf-orden.js): los datos de la orden
  // y los exámenes SOLICITADOS (no los resultados) — para imprimirla,
  // descargarla o enviarla por WhatsApp, ej. como soporte de lo que se va
  // a procesar o para que el paciente/médico remitente la reciba de una
  // vez al crear la orden.
  function imprimirOrdenLaboratorio(order, pac, tenant) {
    var bytes = BIO_PDF_ORDEN.buildOrdenLaboratorioPDF(order, pac, tenant);
    var blobUrl = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
    var iframe = document.createElement("iframe");
    // 1x1px (no 0x0): algunos navegadores no renderizan el visor de PDF
    // dentro de un iframe de área cero, y entonces print() no hace nada
    // (mismo bug real ya resuelto en imprimirStickersRapido).
    iframe.style.cssText = "position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0";
    iframe.src = blobUrl;
    var yaImprimio = false;
    function lanzarImpresion() {
      if (yaImprimio) return;
      yaImprimio = true;
      try { iframe.contentWindow.focus(); iframe.contentWindow.print(); } catch (e) { window.open(blobUrl, "_blank"); }
    }
    iframe.onload = function () { setTimeout(lanzarImpresion, 150); };
    document.body.appendChild(iframe);
    setTimeout(lanzarImpresion, 1200);
    setTimeout(function () { iframe.remove(); URL.revokeObjectURL(blobUrl); }, 60000);
  }
  function descargarOrdenLaboratorio(order, pac, tenant) {
    var bytes = BIO_PDF_ORDEN.buildOrdenLaboratorioPDF(order, pac, tenant);
    U.downloadBytes(bytes, "Orden_" + order.numeroOrden + ".pdf");
  }
  function abrirEnviarOrdenWhatsapp(order, pac, tenant) {
    var bytes = BIO_PDF_ORDEN.buildOrdenLaboratorioPDF(order, pac, tenant);
    U.downloadBytes(bytes, "Orden_" + order.numeroOrden + ".pdf");
    var mensaje = "Hola " + (pac ? U.nombreCompleto(pac).split(" ")[0] : "") + " 👋 Adjuntamos tu Orden de Laboratorio N° " + order.numeroOrden + " de " + tenant.nombre + ".";
    var numero = pac && pac.celular ? pac.celular.replace(/\D/g, "") : "";
    var wrap = U.openModal(
      '<h3 class="modal-title">📲 Enviar Orden por WhatsApp</h3>' +
      '<p class="text-muted" style="margin-top:0">El PDF ya se descargó — adjúntalo manualmente en la conversación que se va a abrir (WhatsApp no deja adjuntar archivos desde un enlace).</p>' +
      (numero
        ? '<a class="btn btn-whatsapp btn-block" target="_blank" rel="noopener" href="https://wa.me/' + numero + '?text=' + encodeURIComponent(mensaje) + '">' + U.icon("send") + " Abrir WhatsApp de " + U.esc(U.nombreCompleto(pac)) + "</a>"
        : '<p class="text-muted">Este paciente no tiene celular registrado — puedes compartir el PDF ya descargado por cualquier otro medio.</p>') +
      (U.soportaCompartirArchivos() ? '<div style="margin-top:10px">' + U.botonCompartirPDFHtml("orden-compartir", "btn-outline btn-block") + "</div>" : "") +
      '<div class="flex justify-between" style="margin-top:16px"><button class="btn btn-ghost" data-modal-close>Cerrar</button><span></span></div>'
    );
    var btnCompartir = wrap.querySelector("#orden-compartir");
    if (btnCompartir) btnCompartir.addEventListener("click", function () { U.compartirPDF(bytes, "Orden_" + order.numeroOrden + ".pdf", mensaje); });
  }

  // Confirma (una sola vez) el Valor a Cobrar de una orden que nunca lo
  // trajo porque el laboratorio no activó "Permitir indicar el valor a
  // cobrar al crear una orden" — sugerido según el precio efectivo de
  // cada examen de la orden (el mismo precio que usa el Cotizador),
  // editable a mano. Al continuar, queda guardado en la orden como
  // cualquier otro Valor a Cobrar y se entra directo al flujo de siempre
  // de Recibo/Factura (abrirReciboOrden) — no duplica esa lógica.
  function abrirConfirmarValorCobrarOrden(order, tenant, onDone) {
    var precios = {};
    S.cotizador.listPreciosEfectivos(order.tenantId, order.sedeId).forEach(function (p) { precios[p.examId] = p.precio; });
    var sugerido = order.examenes.reduce(function (sum, ex) { return sum + (precios[ex.examId] || 0); }, 0);
    var wrap = U.openModal(
      '<h3 class="modal-title">Valor a Cobrar — Orden ' + order.numeroOrden + '</h3>' +
      '<p class="text-muted" style="margin-top:0">Tu laboratorio no indica el valor a cobrar al crear la orden — confírmalo aquí una sola vez para darle su recibo de caja o factura. Sugerido según el precio de sus exámenes, puedes ajustarlo.</p>' +
      '<div class="field"><label>Valor a Cobrar</label><input id="conf-valor-cobrar" type="text" inputmode="decimal" value="' + (sugerido || "") + '"/></div>' +
      '<div class="flex justify-between" style="margin-top:16px"><button class="btn btn-ghost" data-modal-close>Cancelar</button><button class="btn btn-primary" id="conf-valor-continuar">' + U.icon("check") + " Continuar</button></div>"
    );
    wrap.querySelector("#conf-valor-continuar").addEventListener("click", function () {
      var valor = U.parseMonto(wrap.querySelector("#conf-valor-cobrar").value);
      if (!valor || valor <= 0) { U.toast("Ingresa un valor mayor a cero.", "error"); return; }
      order.valorCobrar = valor;
      S.saveOrder(order);
      U.closeModal(wrap);
      abrirReciboOrden(order, tenant, onDone);
    });
  }

  function abrirMasAccionesOrden(order, pac, tenant, saldoOrden, remisiones, onDone) {
    var session = BIO_AUTH.getSession();
    var grupos = [
      { titulo: "Imprimir y Documentos", acciones: [
        { label: "Imprimir Stickers", icon: "printer", onClick: function () { window.BIO_PDF.imprimirStickersRapido(order, pac, tenant); } },
        { label: "Vista previa de stickers", icon: "printer", onClick: function () { window.BIO_PDF.previewStickers(order, pac, tenant); } },
        { label: "Ver / Descargar PDF", icon: "file", onClick: function () { window.BIO_PDF.previewOrModal(order, pac, tenant); } }
      ].concat(puedeGestionarRemision(session) ? [{ label: "Hoja de Remisión", icon: "send", onClick: function () { abrirGenerarRemision(order, pac, tenant, onDone); } }] : []) },
      { titulo: "Orden de Laboratorio", acciones: [
        { label: "Imprimir Orden", icon: "printer", onClick: function () { imprimirOrdenLaboratorio(order, pac, tenant); } },
        { label: "Descargar Orden (PDF)", icon: "download", onClick: function () { descargarOrdenLaboratorio(order, pac, tenant); } },
        { label: "Enviar Orden por WhatsApp", icon: "send", onClick: function () { abrirEnviarOrdenWhatsapp(order, pac, tenant); } }
      ]}
    ];
    if (puedeReciboOrden(tenant)) {
      var accionesPago = [{ label: order.pago ? "Reenviar Recibo de Pago" : "Recibo de Pago", icon: "send", onClick: function () { abrirReciboOrden(order, tenant, onDone); } }];
      if (order.pago && saldoOrden > 0) accionesPago.push({ label: "Agregar Abono", icon: "plus", onClick: function () { abrirAgregarAbono(order, tenant, onDone); } });
      if (order.pago && (order.abonos || []).length) accionesPago.push({ label: "Corregir Monto de Pago", icon: "lock", onClick: function () { abrirCorregirMontoPago(order, tenant, onDone); } });
      grupos.push({ titulo: "Pagos", acciones: accionesPago });
    } else {
      // El laboratorio no activó "Permitir indicar el valor a cobrar al
      // crear una orden" (Configuración → Operación → Facturación), así
      // que esta orden nunca llegó con un Valor a Cobrar propio — pero
      // eso no debería significar que nunca se le pueda dar un recibo de
      // caja o una factura a este cliente. Se le pide confirmar el valor
      // una sola vez (sugerido según el precio de sus propios exámenes,
      // editable) y desde ahí se reutiliza EXACTAMENTE el mismo flujo de
      // Recibo/Factura de siempre (ver abrirReciboOrden) — mismo PDF,
      // mismo botón de WhatsApp/correo, misma lógica de Cashea/copago si
      // aplica. Si ya se generó antes, se reenvía directo sin volver a
      // preguntar (order.pago ya queda guardado).
      grupos.push({ titulo: "Cobro y Facturación", acciones: [
        { label: order.pago ? "Reenviar Recibo de Pago" : "Generar Recibo de Caja / Factura", icon: "send", onClick: function () {
          if (order.valorCobrar > 0) { abrirReciboOrden(order, tenant, onDone); return; }
          abrirConfirmarValorCobrarOrden(order, tenant, onDone);
        } }
      ]});
    }
    if (tenant.pais === "CO") {
      grupos.push({ titulo: "Consentimiento Informado", acciones: [
        { label: "Consentimiento Informado", icon: "file", onClick: function () { window.BIO_VIEWS_CONSENTIMIENTOS.abrir(order, pac, tenant, onDone); } },
        { label: "Firmar Consentimiento Aquí", icon: "check", onClick: function () { window.BIO_VIEWS_CONSENTIMIENTOS.abrirFirmarAqui(order, pac, tenant, onDone); } }
      ]});
    }
    abrirMenuAccionesOrden("Más acciones — Orden " + order.numeroOrden, grupos);
  }

  // -------------------------------------------------------------------
  // AGREGAR EXÁMENES A UNA ORDEN YA EXISTENTE — para cuando el médico pide
  // un examen adicional después de creada la orden (incluso ya validada):
  // se agregan como renglones NUEVOS, pendientes de captura, sin tocar ni
  // reabrir los exámenes que ya están validados/remitidos. La orden vuelve
  // a quedar "parcial" hasta que también se capture y valide lo nuevo —
  // recalcEstadoGeneral() ya maneja esa mezcla de estados sola.
  // -------------------------------------------------------------------
  function abrirAgregarExamenesOrden(order, pac, tenant, onDone) {
    var session = BIO_AUTH.getSession();
    var examenes = C.examenesDisponibles(tenant);
    var idsExistentes = {};
    order.examenes.forEach(function (ex) { idsExistentes[ex.examId] = true; });
    var precios = {};
    S.cotizador.listPreciosEfectivos(tenant.id, order.sedeId).forEach(function (p) { precios[p.examId] = p.precio; });
    // Paquetes del laboratorio (📦, ver Cotizaciones → Paquetes): se
    // ofrecen aquí también, igual que en "Nueva Orden", para poder agregar
    // de una sola vez varios exámenes con su precio ya definido, en vez de
    // marcarlos uno por uno. Un paquete "exclusivo" de un convenio (ver
    // paquetesVisibles en renderNewOrder) solo se ofrece si esta orden es
    // de ESE convenio. Uno cuyos exámenes YA están TODOS en la orden no
    // aporta nada — se oculta, igual que un examen individual ya agregado.
    var paquetes = S.cotizador.listPaquetes(tenant.id).filter(function (p) {
      return p.activo !== false && p.examenesIds && p.examenesIds.length &&
        (!p.convenioId || p.convenioId === order.convenioId) &&
        p.examenesIds.some(function (exId) { return !idsExistentes[exId]; });
    });
    var seleccionados = [];
    var seleccionadosPaquetes = [];
    var searchTerm = "";

    var wrap = U.openModal(
      '<h3 class="modal-title">Agregar Exámenes — Orden ' + order.numeroOrden + '</h3>' +
      '<p class="text-muted" style="margin-top:0">' + (pac ? U.esc(U.nombreCompleto(pac)) + " — " : "") + 'se agregan como exámenes nuevos, pendientes de captura, sin tocar los que ya están validados o remitidos en esta orden.</p>' +
      '<input id="agex-buscar" placeholder="Buscar examen por nombre o CUPS…" style="margin-bottom:10px"/>' +
      '<div id="agex-lista" style="max-height:360px;overflow-y:auto;border:1px solid var(--border);border-radius:8px;padding:4px"></div>' +
      '<div class="flex gap-2 justify-between" style="margin-top:14px;align-items:center">' +
      '<span id="agex-contador" class="text-muted" style="font-size:12.5px">0 seleccionados</span>' +
      '<div class="flex gap-2"><button type="button" class="btn btn-ghost" data-modal-close>Cancelar</button>' +
      '<button type="button" class="btn btn-primary" id="agex-guardar">' + U.icon("check") + " Agregar a la Orden</button></div></div>",
      { lg: true }
    );

    function renderLista() {
      var term = U.normalizar(searchTerm.trim());
      var disponibles = examenes.filter(function (e) { return !idsExistentes[e.id]; });
      var pool = term ? disponibles.filter(function (e) { return U.normalizar(e.nombre).indexOf(term) !== -1 || (e.cups || "").indexOf(term) !== -1; }) : disponibles;
      var porSeccion = {};
      pool.forEach(function (e) { (porSeccion[e.seccion] = porSeccion[e.seccion] || []).push(e); });
      var seccionesConExamenes = C.seccionesEfectivas(tenant).filter(function (s) { return porSeccion[s.id] && porSeccion[s.id].length; });

      var paquetesFiltrados = term ? paquetes.filter(function (p) { return U.normalizar(p.nombre).indexOf(term) !== -1; }) : paquetes;
      // Los paquetes van primero, como su propia "sección" — al guardar se
      // EXPANDEN a sus exámenes componentes (ver #agex-guardar), la orden
      // necesita un renglón real por examen para poder capturar resultados.
      var htmlPaquetes = !paquetesFiltrados.length ? "" :
        '<div style="margin-bottom:2px"><div style="font-weight:700;font-size:11.5px;color:var(--text-muted);text-transform:uppercase;letter-spacing:.02em;padding:8px 8px 2px">' + U.esc(SECCION_PAQUETES_ORDEN.nombre) + "</div>" +
        paquetesFiltrados.map(function (p) {
          var checked = seleccionadosPaquetes.indexOf(p.id) !== -1;
          var cant = p.examenesIds.length;
          var incluidos = p.examenesIds.map(function (id) { var e = C.examenPorId(id) || C.examenEfectivo(id, tenant); return e ? e.nombre : null; }).filter(Boolean).join(", ");
          return '<label class="exam-row"><input type="checkbox" data-agex-paquete="' + p.id + '" ' + (checked ? "checked" : "") + '/>' +
            '<div class="grow"><div>' + U.esc(p.nombre) + "</div>" +
            '<div class="meta">' + cant + " examen" + (cant === 1 ? "" : "es") + " incluido" + (cant === 1 ? "" : "s") + (incluidos ? " — " + U.esc(incluidos) : "") + "</div></div>" +
            (tenant.mostrarPrecioOrden && p.precio ? '<div style="font-weight:700;font-size:13px;white-space:nowrap">' + fmtMoneda(p.precio) + "</div>" : "") +
            "</label>";
        }).join("") + "</div>";

      var html = htmlPaquetes + seccionesConExamenes.map(function (s) {
        return '<div style="margin-bottom:2px"><div style="font-weight:700;font-size:11.5px;color:var(--text-muted);text-transform:uppercase;letter-spacing:.02em;padding:8px 8px 2px">' + U.esc(s.nombre) + "</div>" +
          porSeccion[s.id].map(function (e) {
            var checked = seleccionados.indexOf(e.id) !== -1;
            return '<label class="exam-row"><input type="checkbox" data-agex="' + e.id + '" ' + (checked ? "checked" : "") + '/>' +
              '<div class="grow"><div>' + U.esc(e.nombre) + '</div><div class="meta">CUPS ' + U.esc(e.cups || "—") + "</div></div>" +
              (tenant.mostrarPrecioOrden && precios[e.id] ? '<div style="font-weight:700;font-size:13px;white-space:nowrap">' + fmtMoneda(precios[e.id]) + "</div>" : "") +
              "</label>";
          }).join("") + "</div>";
      }).join("");
      wrap.querySelector("#agex-lista").innerHTML = html || '<p class="text-muted" style="padding:14px;margin:0">' + (disponibles.length || paquetesFiltrados.length ? "Sin resultados para esa búsqueda." : "Ya están todos los exámenes del catálogo agregados a esta orden.") + "</p>";
      wrap.querySelectorAll("[data-agex]").forEach(function (chk) {
        chk.addEventListener("change", function () {
          var id = chk.dataset.agex;
          if (chk.checked) seleccionados.push(id); else seleccionados = seleccionados.filter(function (x) { return x !== id; });
          actualizarContador();
        });
      });
      wrap.querySelectorAll("[data-agex-paquete]").forEach(function (chk) {
        chk.addEventListener("change", function () {
          var id = chk.dataset.agexPaquete;
          if (chk.checked) seleccionadosPaquetes.push(id); else seleccionadosPaquetes = seleccionadosPaquetes.filter(function (x) { return x !== id; });
          actualizarContador();
        });
      });
    }
    function actualizarContador() {
      var total = seleccionados.length + seleccionadosPaquetes.length;
      wrap.querySelector("#agex-contador").textContent = total + " seleccionado" + (total === 1 ? "" : "s");
    }
    wrap.querySelector("#agex-buscar").addEventListener("input", function (e) { searchTerm = e.target.value; renderLista(); });
    renderLista();

    wrap.querySelector("#agex-guardar").addEventListener("click", function () {
      if (!seleccionados.length && !seleccionadosPaquetes.length) { U.toast("Selecciona al menos un examen o paquete.", "error"); return; }
      var totalAgregado = 0;
      var idsExamenesFinal = seleccionados.slice();
      seleccionados.forEach(function (id) { totalAgregado += precios[id] || 0; });
      // Un paquete se cobra por su precio TOTAL fijo (con su descuento ya
      // incluido), no por la suma de sus exámenes — igual que en "Nueva
      // Orden". Sus exámenes componentes se agregan igual que uno elegido
      // a mano, sin duplicar si ya estaba en la orden o en otro paquete.
      seleccionadosPaquetes.forEach(function (paqId) {
        var paquete = paquetes.filter(function (p) { return p.id === paqId; })[0];
        if (!paquete) return;
        totalAgregado += paquete.precio || 0;
        paquete.examenesIds.forEach(function (exId) {
          if (!idsExistentes[exId] && idsExamenesFinal.indexOf(exId) === -1) idsExamenesFinal.push(exId);
        });
      });
      idsExamenesFinal.forEach(function (id) {
        var exCat = C.examenEfectivo(id, tenant);
        order.examenes.push({
          examId: id, seccion: exCat.seccion, estado: "pendiente", valores: [], observaciones: "",
          validadoPor: "", validadoPorUserId: "", fechaValidacion: "", ingresadoPor: "", fechaIngreso: "", version: 1, correcciones: [],
          remitido: false, laboratorioRemision: "", pdfRemitidoDataUrl: "", pdfRemitidoNombre: ""
        });
      });
      // El precio de lista se suma directo al valor a cobrar como
      // sugerencia — si esta orden tiene un descuento de convenio, el
      // laboratorio puede ajustarlo a mano desde aquí mismo (el campo
      // sigue siendo editable), igual que ya pasa hoy con "Nueva Orden".
      if (tenant.mostrarPrecioOrden && totalAgregado) order.valorCobrar = (order.valorCobrar || 0) + totalAgregado;
      S.recalcEstadoGeneral(order);
      S.saveOrder(order);
      var detallePrecio = totalAgregado ? " (+" + fmtMoneda(totalAgregado) + " al valor a cobrar, precio de lista)" : "";
      var detalleTexto = idsExamenesFinal.length + " examen(es)" + (seleccionadosPaquetes.length ? " (incluye " + seleccionadosPaquetes.length + " paquete(s))" : "");
      S.addAudit(session.tenantId, session.nombre, session.rol, "ADD_EXAMS_TO_ORDER", "orden", order.id,
        "Agregó " + detalleTexto + " nuevo(s) a la orden " + order.numeroOrden + detallePrecio + ".");
      U.toast(detalleTexto + " agregado(s) a la orden.", "success");
      U.closeModal(wrap);
      onDone();
    });
  }

  // -------------------------------------------------------------------
  // QUITAR UN EXAMEN DE UNA ORDEN — el complemento de "Agregar Exámenes":
  // corregir una orden con un examen de más (agregado por error, el
  // paciente no lo pidió, etc.), no solo agregar. Un examen aún sin
  // resultado se quita con solo confirmar; uno ya validado o remitido
  // exige la misma clave de administrador + motivo que ya usa la
  // corrección de resultados, para no borrar un resultado finalizado sin
  // dejar rastro.
  // -------------------------------------------------------------------
  function abrirQuitarExamen(order, ex, exCat, idx, tenant, onDone) {
    var session = BIO_AUTH.getSession();
    var esFinal = ex.estado === "validado" || ex.estado === "remitido";
    // Simétrico a "Agregar Exámenes" (que SÍ suma el precio de lista del
    // examen agregado a order.valorCobrar): antes, quitar un examen borraba
    // el renglón pero dejaba el valor a cobrar intacto, así que la orden
    // quedaba cobrando de más por un examen que ya no tiene. Se sugiere el
    // nuevo valor restando el precio de lista de este examen — igual que
    // "Agregar", queda editable a mano (por convenios, paquetes con
    // descuento, etc. donde el precio de lista no es exacto).
    var ajustaValor = tenant.mostrarPrecioOrden && order.valorCobrar != null && order.valorCobrar > 0;
    var precioExamen = 0;
    if (ajustaValor) {
      var precios = {};
      S.cotizador.listPreciosEfectivos(tenant.id, order.sedeId).forEach(function (p) { precios[p.examId] = p.precio; });
      precioExamen = precios[ex.examId] || 0;
    }
    var sugerido = ajustaValor ? Math.max(0, order.valorCobrar - precioExamen) : 0;
    var yaPagada = !!order.pago;
    var wrap = U.openModal(
      '<h3 class="modal-title">' + U.icon("trash") + " Quitar Examen — " + U.esc(exCat.nombre) + "</h3>" +
      '<p class="text-muted">' + (esFinal
        ? "Este examen ya está <b>" + ex.estado + "</b>. Quitar un resultado finalizado es una acción sensible — requiere la clave de administrador del laboratorio y el motivo, dejando trazabilidad completa (usuario, fecha y hora)."
        : "Se va a quitar <b>" + U.esc(exCat.nombre) + "</b> de la orden " + order.numeroOrden + ". Esta acción no se puede deshacer.") + "</p>" +
      (ex.reactivosDescontados ? '<p class="text-muted" style="font-size:12px">⚠️ El inventario de reactivos de este examen ya se descontó — al quitarlo, ese descuento NO se revierte automáticamente; ajústalo a mano en Inventario si hace falta.</p>' : "") +
      (esFinal ? '<div class="field"><label>Clave de administrador *</label><div class="password-field-wrap"><input type="password" id="qe-clave"/>' + U.passwordToggleBtnHtml() + "</div></div>" : "") +
      '<div class="field"><label>Motivo *</label><textarea id="qe-motivo" placeholder="Ej: Examen agregado por error, el paciente no lo solicitó."></textarea></div>' +
      (ajustaValor ? '<div class="field"><label>Nuevo Valor a Cobrar de la Orden</label><input id="qe-nuevo-valor" type="text" inputmode="decimal" value="' + sugerido + '"/>' +
        '<span class="text-muted" style="font-size:11px">Valor actual ' + fmtMoneda(order.valorCobrar) + (precioExamen ? " − precio de lista de este examen (" + fmtMoneda(precioExamen) + ")" : " (este examen no tiene precio de lista configurado)") + " = sugerido " + fmtMoneda(sugerido) + '. Ajústalo a mano si la orden tenía un descuento de convenio o venía de un paquete.</span></div>'
        + (yaPagada ? '<p class="text-muted" style="font-size:12px">⚠️ Esta orden ya tiene un pago/cargo registrado de ' + fmtMoneda(order.pago.monto != null ? order.pago.monto : order.valorCobrar) + (order.pago.esCredito ? " (a crédito de convenio)" : "") + '. Si el nuevo valor queda por debajo de eso, quedaría un saldo a favor — usa "Corregir Monto de Pago" desde la orden si corresponde ajustarlo o devolverlo.</p>' : "")
        : "") +
      '<div class="flex gap-2 justify-between" style="margin-top:10px"><button class="btn btn-ghost" data-modal-close>Cancelar</button><button class="btn btn-danger" id="qe-confirmar">' + U.icon("trash") + " Quitar Examen</button></div>"
    );
    wrap.querySelector("#qe-confirmar").addEventListener("click", function () {
      var motivo = wrap.querySelector("#qe-motivo").value.trim();
      if (!motivo) { U.toast("Describe el motivo.", "error"); return; }
      if (esFinal) {
        var clave = wrap.querySelector("#qe-clave").value;
        if (!BIO_AUTH.verificarClaveAdmin(clave)) { U.toast("Clave de administrador incorrecta.", "error"); return; }
      }
      var detalleValor = "";
      if (ajustaValor) {
        var nuevoValor = U.parseMonto(wrap.querySelector("#qe-nuevo-valor").value);
        if (isNaN(nuevoValor) || nuevoValor < 0) { U.toast("Ingresa un Nuevo Valor a Cobrar válido.", "error"); return; }
        if (nuevoValor !== order.valorCobrar) {
          detalleValor = " Valor a Cobrar ajustado de " + fmtMoneda(order.valorCobrar) + " a " + fmtMoneda(nuevoValor) + ".";
          order.valorCobrar = nuevoValor;
        }
      }
      order.examenes.splice(idx, 1);
      S.recalcEstadoGeneral(order);
      S.saveOrder(order);
      S.addAudit(session.tenantId, session.nombre, session.rol, "REMOVE_EXAM_FROM_ORDER", "orden", order.id,
        'Quitó el examen "' + exCat.nombre + '" (estaba ' + ex.estado + ") de la orden " + order.numeroOrden + ". Motivo: " + motivo + "." + detalleValor);
      U.toast("Examen quitado de la orden.", "success");
      U.closeModal(wrap);
      onDone();
    });
  }

  // -------------------------------------------------------------------
  // HOJA DE REMISIÓN A LABORATORIO DE REFERENCIA
  // -------------------------------------------------------------------
  function abrirGenerarRemision(order, pac, tenant, onDone) {
    var session = BIO_AUTH.getSession();
    var examenesInfo = order.examenes.map(function (ex, idx) {
      var exCat = C.examenEfectivo(ex.examId, tenant);
      var tubo = C.tuboInfo(exCat.tubo);
      return { idx: idx, ex: ex, exCat: exCat, tubo: tubo };
    });
    // Los Laboratorios de Referencia que el administrador ya tiene creados
    // (Cotizador → "Lab. Referencia", para las tarifas de compra/venta) —
    // reutilizarlos aquí deja elegir de una lista desplegable en vez de
    // tener que escribir el nombre a mano cada vez que un cajero/auxiliar
    // hace una Hoja de Remisión (caso real pedido). Si todavía no hay
    // ninguno creado, el desplegable no aparece y el campo sigue siendo
    // 100% manual, como antes.
    var labsRegistrados = S.cotizador.listLaboratoriosReferencia(tenant.id);

    var wrap = U.openModal(
      '<h3 class="modal-title">Generar Hoja de Remisión — Orden ' + order.numeroOrden + '</h3>' +
      '<p class="text-muted" style="margin-top:0">Para exámenes que tu laboratorio solo toma la muestra y remite a un laboratorio externo. Genera un documento profesional de trazabilidad (con cadena de custodia y código de verificación) para enviar junto con la muestra, o por correo/WhatsApp.</p>' +
      '<div class="field"><label>Selecciona los exámenes a remitir</label><div class="form-grid">' +
      examenesInfo.map(function (info) {
        var checked = info.ex.estado === "remitido";
        return '<div class="checkbox-row"><input type="checkbox" data-remex="' + info.idx + '" ' + (checked ? "checked" : "") + '/><label style="margin:0">' + U.esc(info.exCat.nombre) + "</label></div>";
      }).join("") + "</div></div>" +
      '<fieldset><legend>Laboratorio de Referencia (destino)</legend>' +
      (labsRegistrados.length
        ? '<div class="field"><label>Elige uno de tus laboratorios de referencia</label><select id="rem-lab-select">' +
          '<option value="">— Elige uno, o escribe el nombre abajo si no está en la lista —</option>' +
          labsRegistrados.map(function (l) { return '<option value="' + U.esc(l.nombre) + '">' + U.esc(l.nombre) + "</option>"; }).join("") +
          "</select></div>"
        : "") +
      '<div class="form-grid">' +
      F.inp("labNombre", "Nombre del Laboratorio", "", true) +
      F.inp("labDireccion", "Dirección", "") +
      F.inp("labTelefono", "Teléfono / WhatsApp del laboratorio", "") +
      "</div></fieldset>" +
      '<div class="checkbox-row" style="margin:10px 0"><input type="checkbox" id="rem-incluir-valores"/><label style="margin:0" for="rem-incluir-valores">Incluir el valor de cada examen (funciona como recibo, para control de costos de remisión)</label></div>' +
      '<div id="rem-valores-box"></div>' +
      '<div class="field"><label>Observaciones (opcional)</label><textarea id="rem-observaciones" placeholder="Ej: Muestra refrigerada, prioridad urgente…"></textarea></div>' +
      '<fieldset><legend>Enviar por (opcional)</legend><div class="form-grid">' +
      F.inp("remCorreo", "Correo del laboratorio de referencia", "", false, "email") +
      F.inp("remWhatsapp", "WhatsApp del laboratorio de referencia", "") +
      "</div></fieldset>" +
      '<div class="flex gap-2 justify-between" style="margin-top:6px"><button type="button" class="btn btn-ghost" data-modal-close>Cancelar</button><button type="button" class="btn btn-primary" id="rem-generar">' + U.icon("file") + " 1. Generar PDF</button></div>" +
      '<div id="rem-step2" class="hidden" style="margin-top:16px;border-top:1px solid var(--border);padding-top:14px">' +
      '<p style="margin:0 0 4px"><b>2. Elige dónde enviarlo</b></p>' +
      U.emailProviderButtonsHtml("rem") +
      // Ver nota en abrirReciboOrden: se prioriza "Compartir con PDF
      // Adjunto" (adjunta el archivo real) sobre el enlace de WhatsApp de
      // solo texto, que exige adjuntar el PDF a mano después.
      (U.botonCompartirPDFHtml("rem-compartir", "btn-whatsapp btn-block")
        ? '<p class="text-muted" style="margin:8px 0;font-size:12.5px">Un solo clic: se abre el menú para compartir el PDF ya adjunto — puedes elegir WhatsApp ahí mismo.</p>' +
          '<div>' + U.botonCompartirPDFHtml("rem-compartir", "btn-whatsapp btn-block") + "</div>"
        : "") +
      '<a class="btn btn-outline btn-block" id="rem-wa" target="_blank" rel="noopener" style="margin-top:8px">' + U.icon("send") + " ¿No aparece WhatsApp arriba? Ábrelo tú mismo(a)</a>" +
      "</div>",
      { lg: true }
    );

    var selectLab = wrap.querySelector("#rem-lab-select");
    if (selectLab) {
      selectLab.addEventListener("change", function () {
        if (selectLab.value) wrap.querySelector("#f_labNombre").value = selectLab.value;
      });
    }

    function renderValoresBox() {
      var incluir = wrap.querySelector("#rem-incluir-valores").checked;
      var box = wrap.querySelector("#rem-valores-box");
      if (!incluir) { box.innerHTML = ""; return; }
      var seleccionados = Array.prototype.slice.call(wrap.querySelectorAll("[data-remex]:checked")).map(function (c) { return parseInt(c.dataset.remex, 10); });
      if (!seleccionados.length) { box.innerHTML = '<p class="text-muted" style="font-size:12.5px">Selecciona primero los exámenes a remitir.</p>'; return; }
      box.innerHTML = '<div class="field"><label>Valor de cada examen (' + U.esc(C.monedaBaseLabel(tenant)) + ')</label><div class="form-grid">' +
        seleccionados.map(function (idx) {
          var info = examenesInfo[idx];
          return '<div class="field"><label style="font-weight:400">' + U.esc(info.exCat.nombre) + '</label><input type="number" min="0" step="1000" data-remval="' + idx + '" value="0"/></div>';
        }).join("") + "</div></div>";
    }
    wrap.querySelector("#rem-incluir-valores").addEventListener("change", renderValoresBox);
    wrap.querySelectorAll("[data-remex]").forEach(function (chk) { chk.addEventListener("change", renderValoresBox); });

    wrap.querySelector("#rem-generar").addEventListener("click", function () {
      var seleccionados = Array.prototype.slice.call(wrap.querySelectorAll("[data-remex]:checked")).map(function (c) { return parseInt(c.dataset.remex, 10); });
      if (!seleccionados.length) { U.toast("Selecciona al menos un examen a remitir.", "error"); return; }
      var labNombre = wrap.querySelector("#f_labNombre").value.trim();
      if (!labNombre) { U.toast("Ingresa el nombre del laboratorio de referencia.", "error"); return; }
      var incluirValores = wrap.querySelector("#rem-incluir-valores").checked;

      var examenesRemision = seleccionados.map(function (idx) {
        var info = examenesInfo[idx];
        var valInput = wrap.querySelector('[data-remval="' + idx + '"]');
        return {
          examId: info.ex.examId, nombre: info.exCat.nombre, cups: info.exCat.cups,
          seccionNombre: C.seccionNombre(info.ex.seccion, tenant), muestra: info.exCat.muestra, tuboNombre: info.tubo.nombre,
          valor: incluirValores && valInput ? (parseFloat(valInput.value) || 0) : 0
        };
      });

      var fecha = new Date();
      var numero = BIO_PDF_REMISION.numeroRemision(fecha, order.id);
      var remision = {
        numero: numero, fecha: fecha,
        laboratorioDestino: { nombre: labNombre, direccion: wrap.querySelector("#f_labDireccion").value.trim(), telefono: wrap.querySelector("#f_labTelefono").value.trim() },
        paciente: { nombre: pac ? U.nombreCompleto(pac) : "—", tipoDocumento: pac ? pac.tipoDocumento : "", numeroDocumento: pac ? pac.numeroDocumento : "", edadTexto: pac ? U.edadTexto(pac) : "", sexo: pac ? pac.sexo : "", fechaNacimiento: pac ? pac.fechaNacimiento : "" },
        numeroOrden: order.numeroOrden, medicoRemitente: order.medicoRemitente, procedencia: order.procedencia,
        examenes: examenesRemision, incluirValores: incluirValores,
        observaciones: wrap.querySelector("#rem-observaciones").value.trim()
      };

      var bytes = BIO_PDF_REMISION.buildHojaRemisionPDF(remision, tenant);
      U.downloadBytes(bytes, "Hoja_Remision_" + numero + ".pdf");

      order.remisiones = order.remisiones || [];
      order.remisiones.push(Object.assign({}, remision, { fecha: fecha.toISOString(), generadoPor: session.nombre }));
      S.saveOrder(order);
      S.addAudit(session.tenantId, session.nombre, session.rol, "CREATE_REMISION", "orden", order.id,
        "Generó la Hoja de Remisión " + numero + " a " + labNombre + " (" + examenesRemision.length + " examen(es), Orden " + order.numeroOrden + ").");

      var correo = wrap.querySelector("#f_remCorreo").value.trim();
      var whatsapp = wrap.querySelector("#f_remWhatsapp").value.trim();
      var mensaje = "Hola 👋 Adjuntamos la Hoja de Remisión N° " + numero + " de " + tenant.nombre + " (Orden " + order.numeroOrden + ", paciente " + (pac ? U.nombreCompleto(pac) : "—") + ") con " + examenesRemision.length + " examen(es). Quedamos atentos a los resultados.";
      wrap.querySelector("#rem-step2").classList.remove("hidden");
      U.wireEmailProviderButtons(wrap, "rem", correo, "Hoja de Remisión " + numero + " — " + tenant.nombre, mensaje + "\n\n(Adjunte el PDF que se acaba de descargar)");
      var waBtn = wrap.querySelector("#rem-wa");
      if (whatsapp) {
        waBtn.href = "https://wa.me/" + whatsapp.replace(/\D/g, "") + "?text=" + encodeURIComponent(mensaje + "\n\n(Adjunte el PDF que se acaba de descargar antes de enviar)");
      } else {
        waBtn.classList.add("hidden");
      }
      var btnCompartirRem = wrap.querySelector("#rem-compartir");
      if (btnCompartirRem) btnCompartirRem.addEventListener("click", function () { U.compartirPDF(bytes, "Hoja_Remision_" + numero + ".pdf", mensaje); });
      U.toast("Hoja de Remisión generada y descargada.", "success");
      onDone();
    });
  }

  // -------------------------------------------------------------------
  // EDITAR ORDEN — para corregir o completar datos después de creada (ej.
  // asignarle un convenio que no se eligió al momento de crearla, corregir
  // el médico remitente, la procedencia, el diagnóstico, etc.). A
  // propósito NO toca los exámenes de la orden (eso ya lo resuelven
  // "Agregar Exámenes" / el botón de quitar examen) ni el pago ya
  // registrado (eso lo resuelve "Corregir Monto de Pago") — así cada botón
  // sigue siendo responsable de una sola cosa, sin pisarse entre sí.
  // -------------------------------------------------------------------
  function abrirEditarOrden(order, tenant, onDone) {
    var session = BIO_AUTH.getSession();
    var medicosRemitentes = S.medicos.list(session.tenantId).filter(function (m) { return m.activo !== false; });
    var usuariosParaToma = S.listUsers(session.tenantId).filter(function (u) { return u.activo && u.rol !== "aliado"; })
      .sort(function (a, b) { return (a.nombre || "").localeCompare(b.nombre || ""); });
    var convenios = S.cotizador.listConvenios(session.tenantId).filter(function (c) { return c.activo; });
    var tienePago = !!order.pago;
    var wrap = U.openModal(
      '<h3 class="modal-title">Editar Orden ' + order.numeroOrden + '</h3>' +
      '<form id="edit-orden-form"><div class="form-grid">' +
        F.sel("eo_prioridad", "Prioridad", C.PRIORIDADES.map(function (p) { return "<option " + (p === order.prioridad ? "selected" : "") + ">" + p + "</option>"; }).join("")) +
        '<div class="field"><label>Médico Remitente</label><select id="eo_medicoRemitenteId">' +
          '<option value="">✏️ Escribir un nombre (no registrado)</option>' +
          medicosRemitentes.map(function (m) { return '<option value="' + m.id + '" ' + (m.id === order.medicoRemitenteId ? "selected" : "") + '>' + U.esc(m.nombre) + "</option>"; }).join("") +
          "</select>" +
          '<input id="eo_medicoRemitenteTexto" placeholder="Nombre del médico" value="' + U.esc(order.medicoRemitenteId ? "" : (order.medicoRemitente || "")) + '" style="margin-top:6px' + (order.medicoRemitenteId ? ";display:none" : "") + '"/></div>' +
        '<div class="field"><label>Tomado por (opcional)</label><select id="eo_tomadoPorId">' +
          '<option value="">Sin especificar</option>' +
          usuariosParaToma.map(function (u) { return '<option value="' + u.id + '" ' + (u.id === order.tomadoPorId ? "selected" : "") + ">" + U.esc(u.nombre) + "</option>"; }).join("") +
          "</select></div>" +
        F.sel("eo_procedencia", "Procedencia", C.PROCEDENCIAS.map(function (p) { return "<option " + (p === order.procedencia ? "selected" : "") + ">" + p + "</option>"; }).join("")) +
        F.inp("eo_diagnostico", "Diagnóstico / Motivo", order.diagnostico || "") +
        (tenant.pais === "CO" ? F.inp("eo_numAutorizacion", "N° de Autorización (si aplica, para RIPS)", order.numAutorizacion || "") + F.inp("eo_diagnosticoCIE10", "Código CIE-10 (opcional, para RIPS)", order.diagnosticoCIE10 || "") : "") +
        '<div class="field" style="grid-column:1/-1"><label>Observaciones Clínicas (opcional)</label>' +
          '<textarea id="f_eo_observacionesClinicas" rows="2" placeholder="Ej: Paciente en ayuno de 10h, antecedente de diabetes, sospecha de…">' + U.esc(order.observacionesClinicas || "") + "</textarea>" +
          '<span class="text-muted" style="font-size:11px">El bioanalista las verá al ingresar los resultados.</span></div>' +
        '<div class="field"><label>Convenio / Empresa Aliada</label><select id="eo_convenio"><option value="">Sin convenio (particular)</option>' +
          convenios.map(function (c) { return '<option value="' + c.id + '" ' + (c.id === order.convenioId ? "selected" : "") + '>' + U.esc(c.nombre) + "</option>"; }).join("") + "</select>" +
          '<span class="text-muted" style="font-size:11px">Cambiar el convenio NO recalcula el valor a cobrar — ajústalo abajo si hace falta.</span></div>' +
        (tenant.mostrarPrecioOrden ? (tienePago
          ? '<div class="field"><label>Valor a Cobrar</label><div style="padding:9px 0;font-weight:600">' + fmtMoneda(order.valorCobrar || 0) + '</div><span class="text-muted" style="font-size:11px">Esta orden ya tiene un pago registrado — usa "Corregir Monto de Pago" desde la orden para cambiarlo.</span></div>'
          : '<div class="field"><label>Valor a Cobrar</label><input id="eo_valorCobrar" type="text" inputmode="decimal" value="' + (order.valorCobrar || "") + '"/></div>') : "") +
        (tenant.mostrarPrecioOrden && tenant.cuotaAdministrativaValor > 0 && !tienePago
          ? '<div class="field"><label class="flex gap-2" style="align-items:center;font-weight:400"><input type="checkbox" id="eo_cuotaAdmin" style="width:auto" ' + (order.cuotaAdministrativaIncluida ? "checked" : "") + '/> Incluir Cuota Administrativa (' + fmtMoneda(tenant.cuotaAdministrativaValor || 0) + ')</label>' +
            '<span class="text-muted" style="font-size:11px">Cambiar esto NO ajusta el Valor a Cobrar automáticamente — ajústalo arriba si hace falta.</span></div>'
          : "") +
      "</div>" +
      '<div class="flex gap-2 justify-between" style="margin-top:6px"><button type="button" class="btn btn-ghost" data-modal-close>Cancelar</button><button type="submit" class="btn btn-primary">' + U.icon("check") + " Guardar Cambios</button></div>" +
      "</form>",
      { lg: true }
    );
    var selMedico = wrap.querySelector("#eo_medicoRemitenteId");
    var inpMedicoTexto = wrap.querySelector("#eo_medicoRemitenteTexto");
    selMedico.addEventListener("change", function () { inpMedicoTexto.style.display = selMedico.value ? "none" : ""; });
    wrap.querySelector("#edit-orden-form").addEventListener("submit", function (e) {
      e.preventDefault();
      var medicoSel = selMedico.value ? medicosRemitentes.filter(function (m) { return m.id === selMedico.value; })[0] : null;
      var selTomadoPorEdit = wrap.querySelector("#eo_tomadoPorId");
      var tomadoPorSelEdit = selTomadoPorEdit && selTomadoPorEdit.value ? usuariosParaToma.filter(function (u) { return u.id === selTomadoPorEdit.value; })[0] : null;
      var convenioIdNuevo = wrap.querySelector("#eo_convenio").value;
      var convenioSel = convenioIdNuevo ? convenios.filter(function (c) { return c.id === convenioIdNuevo; })[0] : null;
      var cambios = {
        prioridad: wrap.querySelector("#f_eo_prioridad").value,
        procedencia: wrap.querySelector("#f_eo_procedencia").value,
        medicoRemitente: medicoSel ? medicoSel.nombre : inpMedicoTexto.value.trim(),
        medicoRemitenteId: selMedico.value || "",
        tomadoPor: tomadoPorSelEdit ? tomadoPorSelEdit.nombre : "",
        tomadoPorId: tomadoPorSelEdit ? tomadoPorSelEdit.id : "",
        diagnostico: wrap.querySelector("#f_eo_diagnostico").value,
        observacionesClinicas: wrap.querySelector("#f_eo_observacionesClinicas").value.trim(),
        convenioId: convenioIdNuevo || "",
        convenioNombre: convenioSel ? convenioSel.nombre : ""
      };
      if (tenant.pais === "CO") {
        cambios.numAutorizacion = wrap.querySelector("#f_eo_numAutorizacion").value;
        cambios.diagnosticoCIE10 = wrap.querySelector("#f_eo_diagnosticoCIE10").value;
      }
      var inpValor = wrap.querySelector("#eo_valorCobrar");
      if (inpValor) cambios.valorCobrar = U.parseMonto(inpValor.value);
      var chkCuotaAdminEdit = wrap.querySelector("#eo_cuotaAdmin");
      if (chkCuotaAdminEdit) {
        cambios.cuotaAdministrativaIncluida = chkCuotaAdminEdit.checked;
        cambios.cuotaAdministrativaValor = chkCuotaAdminEdit.checked ? (tenant.cuotaAdministrativaValor || 0) : 0;
      }
      Object.assign(order, cambios);
      S.saveOrder(order);
      S.addAudit(session.tenantId, session.nombre, session.rol, "EDIT_ORDER", "orden", order.id,
        "Editó datos de la orden " + order.numeroOrden + (convenioSel ? " — asignó el convenio " + convenioSel.nombre : (!convenioIdNuevo && order.convenioId ? " — quitó el convenio" : "")) + ".");
      U.toast("Orden actualizada.", "success");
      U.closeModal(wrap);
      onDone();
    });
  }

  // Tarjeta destacada con el código de consulta de resultados (ver
  // generarCodigoConsulta en catalog.js) — pensada para que el
  // bacteriólogo/auxiliar la vea de un vistazo al abrir la orden, sin
  // tener que ir al PDF o al recibo a buscarla, y pueda reenviársela al
  // paciente por WhatsApp o imprimirla en el momento (ej. si el paciente
  // perdió el mensaje original). Solo aparece si este laboratorio tiene
  // activa su Página Web real (ver "Página Web" en Configuración).
  function codigoConsultaCardHtml(order, pac, tenant) {
    if (!tenant.paginaWeb || !tenant.paginaWeb.activo) return "";
    if (!order.codigoConsulta) {
      return '<div class="card" style="margin-top:16px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">' +
        '<p class="text-muted" style="margin:0;font-size:12.5px">' + U.icon("history") + " El código de consulta de resultados aún no se ha generado.</p>" +
        '<button type="button" class="btn btn-outline btn-sm" id="btn-generar-codigo-ahora">' + U.icon("key") + " Generar código ahora</button>" +
      "</div>";
    }
    return '<div class="card codigo-consulta-card" style="margin-top:16px">' +
      '<div style="display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap">' +
        '<div>' +
          '<h3 class="card-title" style="margin:0 0 4px">🔐 Código de Consulta de Resultados</h3>' +
          '<p class="text-muted" style="margin:0;font-size:12.5px;max-width:420px">Dáselo al paciente junto a su número de documento — con eso descarga su resultado solo, sin llamar, en ' + U.esc(urlSitioWeb(tenant)) + '</p>' +
        "</div>" +
        '<div class="codigo-consulta-box">' + order.codigoConsulta.split("").join('<span class="codigo-consulta-sep"></span>') + "</div>" +
      "</div>" +
      '<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-top:14px;padding-top:12px;border-top:1px solid #f1f5f9">' +
        '<div style="font-size:12.5px;color:#475569"><b>Documento del paciente:</b> ' + U.esc(pac ? pac.numeroDocumento : "—") + "</div>" +
        '<div class="flex gap-2 wrap">' +
          '<button class="btn btn-whatsapp btn-sm" id="btn-enviar-codigo-wa">' + U.icon("send") + " Enviar por WhatsApp</button>" +
          '<button class="btn btn-outline btn-sm" id="btn-imprimir-codigo">' + U.icon("printer") + " Imprimir</button>" +
          // Botón de respaldo manual: el resultado se publica solo apenas se
          // valida un examen (ver publicarAutomaticamenteSiCorresponde en
          // views-reports.js), pero una orden validada ANTES de que esa
          // función existiera nunca disparó esa publicación — este botón
          // deja republicarla (o cualquier otra, por si acaso) con un clic,
          // sin tener que ir hasta Reportes y Envíos a buscarla.
          (order.examenes.some(function (ex) { return ex.estado === "validado" || ex.estado === "remitido"; })
            ? '<button class="btn btn-ghost btn-sm" id="btn-republicar-resultado">' + U.icon("history") + " Actualizar en la Página Web</button>"
            : "") +
        "</div>" +
      "</div>" +
    "</div>";
  }

  // Antes era una ventana HTML simple (sin logo, tamaño carta completa
  // para 4 líneas de texto) — ahora es un PDF de verdad (con el logo del
  // laboratorio y QR), igual de profesional que el resto de documentos de
  // BIOsoft, impreso con el mismo mecanismo ya probado que usan los
  // stickers (iframe oculto + print()). Usa la versión de 2 copias lado a
  // lado en una sola hoja carta (ver buildCodigoConsultaPDFImpresion) —
  // una impresora normal no tiene bandeja de media carta, así que esto
  // aprovecha la hoja completa en vez de desperdiciar la mitad.
  function imprimirCodigoConsulta(order, pac, tenant) {
    var bytes = BIO_PDF_CODIGO_CONSULTA.buildCodigoConsultaPDFImpresion(order, pac, tenant, urlSitioWeb(tenant));
    var blobUrl = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
    var iframe = document.createElement("iframe");
    iframe.style.cssText = "position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0";
    iframe.src = blobUrl;
    var yaImprimio = false;
    function lanzarImpresion() {
      if (yaImprimio) return;
      yaImprimio = true;
      try { iframe.contentWindow.focus(); iframe.contentWindow.print(); } catch (e) { window.open(blobUrl, "_blank"); }
    }
    iframe.onload = function () { setTimeout(lanzarImpresion, 150); };
    document.body.appendChild(iframe);
    setTimeout(lanzarImpresion, 1200);
    setTimeout(function () { iframe.remove(); }, 60000);
    U.toast("Abriendo el diálogo de impresión de tu navegador…", "success");
  }

  // Antes los ~14 campos de la orden salían todos en una sola rejilla
  // plana, sin ningún orden visual — "revisa que se vea más ordenado,
  // más bonito, que los datos del paciente resalten" (queja real
  // reportada). Cada grupo (Paciente / Datos Clínicos / Facturación)
  // ahora vive dentro de su propia caja clara con un rótulo arriba, sin
  // cambiar ni un dato de los que ya se mostraban.
  function seccionBoxHtml(titulo, claseExtraOCampos, camposHtml) {
    // "claseExtraOCampos" puede ser el HTML de los campos (uso normal, 2
    // argumentos) o una clase CSS adicional para esta caja en particular
    // (ej. "orden-seccion-facturacion", para destacarla distinto a las
    // demás) cuando se llama con 3 argumentos.
    var claseExtra = camposHtml !== undefined ? claseExtraOCampos : "";
    var campos = camposHtml !== undefined ? camposHtml : claseExtraOCampos;
    return '<div class="orden-seccion-box' + (claseExtra ? " " + claseExtra : "") + '"><div class="orden-seccion-titulo">' + titulo + '</div><div class="form-grid">' + campos + "</div></div>";
  }

  function field(label, value) {
    return '<div class="field"><label>' + label + "</label><div style='padding:3px 0;font-weight:600'>" + U.esc(value) + "</div></div>";
  }
  function fieldHtml(label, html) {
    return '<div class="field"><label>' + label + "</label><div style='padding:3px 0;font-weight:600'>" + html + "</div></div>";
  }

  // Se expone para que views-results.js (la Bandeja de Resultados, donde
  // realmente trabaja el bacteriólogo) también pueda ofrecer "Hoja de
  // Remisión" sin duplicar el modal — la ruta "ordenes" no está permitida
  // para el rol bacteriologo, así que ese es su único punto de acceso real.
  window.BIO_REMISION = { puedeGestionar: puedeGestionarRemision, abrir: abrirGenerarRemision };

  // Se expone para que views-caja.js (el módulo de Caja, único punto de
  // acceso del rol "cajero" — ver router.js) pueda cobrar una orden sin
  // duplicar toda la lógica de recibos/facturas/Cashea/convenios que ya
  // vive aquí — "ordenes" tampoco está permitida para ese rol.
  window.BIO_ORDER_PAGOS = { abrirReciboOrden: abrirReciboOrden, abrirAgregarAbono: abrirAgregarAbono, opcionesMetodoPagoHtml: opcionesMetodoPagoHtml };
})();
