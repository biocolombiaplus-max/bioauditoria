/* BIOsoft — Control de Inventario y Reactivos: catálogo de insumos, receta de
   consumo por examen (para descuento automático de stock al validar) y
   kardex profesional de movimientos, por laboratorio. */
(function () {
  "use strict";
  window.BIO_VIEWS = window.BIO_VIEWS || {};
  var U = BIO_UI, S = BIO_STORE, C = BIO_CATALOG, F = window.BIO_formHelpers;

  var CATEGORIAS_INSUMO = ["Reactivo", "Insumo", "Control", "Material"];
  var DIAS_ALERTA_VENCIMIENTO = 30;
  var UNIDADES_MEDIDA = ["mL", "L", "mg", "g", "kg", "unidades", "tiras", "viales", "frascos", "cajas", "kits", "pruebas", "ampollas", "sobres", "rollos", "pares", "tubos"];

  // Qué pestaña/ubicación/filtro se está viendo en esta pantalla — SOBREVIVE
  // a que la pantalla se vuelva a construir desde cero, cosa que pasa más
  // seguido de lo que parece: cada cambio en tiempo real (ver
  // BIO_STORE.onRealtimeChange en router.js) repinta la ruta actual por
  // completo, perdiendo cualquier variable local. Sin esto, un
  // Administrador que elige ver el "Almacén General" y agrega un insumo (su
  // propio guardado dispara ESE mismo refresco en tiempo real) terminaba
  // viendo la pantalla saltar sola a la sede que tenga elegida como "vista"
  // en el Panel Principal — bug real reportado ("lleno el Almacén General,
  // agrego un producto, y se va para la sede de Bello Monte"). Guardado por
  // tenant (nunca mezcla la vista de un laboratorio con la de otro en la
  // misma pestaña del navegador) — ver sincronizarEstadoInventario más abajo.
  var ESTADO_INVENTARIO_POR_TENANT = {};
  function estadoInventarioDe(tenantId) {
    return ESTADO_INVENTARIO_POR_TENANT[tenantId] || (ESTADO_INVENTARIO_POR_TENANT[tenantId] = {
      vista: "insumos", sedeInventarioId: "", insumoSearchTerm: "",
      recetaSearchTerm: "", recetaActiveSection: null, recetaSedeId: "", kardexFiltroInsumo: ""
    });
  }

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
  // "2026-11-09" (sin hora, lo que deja un <input type="date">) lo
  // interpreta JS como medianoche UTC — en Colombia/VE/EC/MX (todos detrás
  // de UTC) eso muestra el día anterior. Se ancla a medianoche LOCAL antes
  // de formatear (mismo arreglo que U.fmtFechaCorta en ui.js).
  function fmtFechaCorta(iso) {
    if (!iso) return "—";
    var isoAnclado = typeof iso === "string" && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso + "T00:00:00" : iso;
    return new Date(isoAnclado).toLocaleDateString("es-CO", { day: "2-digit", month: "short", year: "numeric" });
  }
  function diasHasta(iso) {
    if (!iso) return null;
    return Math.ceil((new Date(iso + "T00:00:00") - new Date()) / 86400000);
  }

  window.BIO_VIEWS.inventario = function (root) {
    var session = BIO_AUTH.getSession();
    var tenantId = session.tenantId;
    var estado = estadoInventarioDe(tenantId);
    var vista = estado.vista;
    var insumos = [];
    var recetas = [];
    var tenant;
    // Vuelca las 7 variables de "qué se está viendo ahora mismo" al estado
    // compartido por tenant — se llama al principio de CUALQUIER función que
    // repinta algo en pantalla (build/renderInsumosTabla/renderRecSections/
    // renderRecExams/renderKardexTabla), que es siempre lo primero que pasa
    // después de cualquier cambio del usuario — así nunca hace falta
    // acordarse de sincronizar en cada sitio puntual donde se asignan.
    function sincronizarEstadoInventario() {
      estado.vista = vista; estado.sedeInventarioId = sedeInventarioId; estado.insumoSearchTerm = insumoSearchTerm;
      estado.recetaSearchTerm = recetaSearchTerm; estado.recetaActiveSection = recetaActiveSection;
      estado.recetaSedeId = recetaSedeId; estado.kardexFiltroInsumo = kardexFiltroInsumo;
    }
    // Inventario por Sede (tenant.inventarioPorSede, activado desde
    // Configuración): cada sede del laboratorio maneja su PROPIO stock,
    // separado del de las demás — el mismo insumo y la misma receta de
    // consumo sirven para todas las sedes, solo la CANTIDAD se reparte
    // aparte (ver stockPorSede en store.js). Mientras no se active, todo
    // funciona exactamente igual que siempre (un único stock compartido) —
    // sin que el bioanalista que valida resultados tenga que enterarse
    // nunca de este detalle, el descuento automático ya sabe solo de qué
    // sede restar (ver descontarInventarioPorExamenEnDB en store.js).
    var sedeInventarioId = estado.sedeInventarioId;
    var ALMACEN_ID = S.inventario.ALMACEN_GENERAL_ID;
    function usaInventarioPorSede() {
      return !!(tenant && tenant.multisede && tenant.inventarioPorSede && sedesActivasInventario().length);
    }
    function sedesActivasInventario() {
      return (tenant ? C.sedesEfectivas(tenant) : []).filter(function (s) { return s.activa !== false; });
    }
    // El Almacén General (tenant.almacenGeneralActivo) es una ubicación MÁS,
    // junto a las sedes reales — para cuando la compra de reactivos entra
    // centralizada y de ahí se reparte a cada sede (ver
    // S.inventario.trasladar). Se ofrece siempre PRIMERO en cualquier
    // selector de ubicación.
    function usaAlmacenGeneral() {
      return !!(usaInventarioPorSede() && tenant.almacenGeneralActivo);
    }
    function ubicacionesInventario() {
      var sedes = sedesActivasInventario();
      return usaAlmacenGeneral() ? [{ id: ALMACEN_ID, nombre: "Almacén General", esAlmacen: true }].concat(sedes) : sedes;
    }
    // catalog.js (sedeNombre/sedeTagHtml) no conoce el id reservado del
    // Almacén General — por eso nunca se le pasa directo, siempre a través
    // de estos dos envoltorios.
    function nombreUbicacion(id) {
      return id === ALMACEN_ID ? "Almacén General" : C.sedeNombre(tenant, id);
    }
    function tagUbicacionHtml(id) {
      if (!id) return "";
      if (id === ALMACEN_ID) return '<span class="badge-sede" style="display:inline-block;padding:2px 9px;border-radius:6px;font-size:10.5px;font-weight:700;color:#fff;background:#0f172a;white-space:nowrap;vertical-align:middle">🏭 Almacén General</span>';
      return C.sedeTagHtml(tenant, id);
    }
    // Stock que se ve/edita en pantalla: el de la sede (o el Almacén
    // General) elegida si el laboratorio usa Inventario por Sede, o el
    // único stock de siempre.
    function stockVista(i) {
      return usaInventarioPorSede() && sedeInventarioId ? S.inventario.stockDeSede(i, sedeInventarioId) : (i.stockActual || 0);
    }

    function cargar() {
      tenant = S.getTenant(tenantId);
      insumos = S.inventario.listInsumos(tenantId);
      recetas = S.inventario.listRecetas(tenantId);
      // Se fija la primera vez que se carga la vista, ya C.seccionesEfectivas()
      // necesita el tenant (para incluir también las secciones propias del
      // laboratorio) — antes de esto no existe todavía, así que no se puede
      // calcular en la declaración de recetaActiveSection más abajo.
      if (recetaActiveSection === null) recetaActiveSection = C.seccionesEfectivas(tenant)[0].id;
      // Con Inventario por Sede activo, siempre hay UNA ubicación elegida
      // (nunca "todas" — cada sede, y el almacén si está activo, es un
      // stock aparte, no hay un total editable): por defecto la sede
      // propia de quien entró (si está restringido a una), si no la
      // primera sede activa del laboratorio — nunca el almacén por
      // defecto, para no sorprender a quien entra por primera vez.
      if (usaInventarioPorSede() && (!sedeInventarioId || !ubicacionesInventario().some(function (s) { return s.id === sedeInventarioId; }))) {
        sedeInventarioId = BIO_AUTH.sedeEnUso() || sedesActivasInventario()[0].id;
      }
      build();
    }

    function insumoPorId(id) { return insumos.filter(function (i) { return i.id === id; })[0]; }

    function build() {
      sincronizarEstadoInventario();
      root.innerHTML =
        '<div class="card"><div class="card-header"><h3 class="card-title">🧪 Control de Inventario y Reactivos</h3>' +
        '<div class="flex gap-2 wrap">' +
        '<div class="crm-view-toggle">' +
        '<button type="button" class="' + (vista === "insumos" ? "active" : "") + '" data-vista="insumos">📦 Insumos</button>' +
        '<button type="button" class="' + (vista === "recetas" ? "active" : "") + '" data-vista="recetas">🧾 Recetas por Examen</button>' +
        '<button type="button" class="' + (vista === "kardex" ? "active" : "") + '" data-vista="kardex">📋 Kardex</button>' +
        (usaInventarioPorSede() ? '<button type="button" class="' + (vista === "resumen" ? "active" : "") + '" data-vista="resumen">🏢 Resumen General</button>' : "") +
        "</div>" +
        (vista === "insumos" ? '<button class="btn btn-primary btn-sm" id="btn-nuevo-insumo">' + U.icon("plus") + " Nuevo Insumo</button>" : "") +
        "</div></div>" +
        (vista === "insumos" ? buildInsumosHtml() : vista === "recetas" ? buildRecetasHtml() : vista === "kardex" ? buildKardexHtml() : buildResumenHtml()) +
        "</div>";
      root.querySelectorAll("[data-vista]").forEach(function (b) { b.addEventListener("click", function () { vista = b.dataset.vista; build(); }); });
      var btnNuevo = document.getElementById("btn-nuevo-insumo");
      if (btnNuevo) btnNuevo.addEventListener("click", function () { abrirFormInsumo(null); });
      if (vista === "insumos") wireInsumos(); else if (vista === "recetas") wireRecetas(); else if (vista === "kardex") wireKardex(); else wireResumen();
    }

    // ---------------------------------------------------------------------
    // INSUMOS Y REACTIVOS
    // ---------------------------------------------------------------------
    var insumoSearchTerm = estado.insumoSearchTerm;

    // Selector de "qué sede se está viendo" — solo aparece con Inventario
    // por Sede activo. Cambiarlo NO cambia la sede de trabajo del resto de
    // BIOsoft, solo qué stock se ve/edita en esta pantalla.
    function selectorSedeInventarioHtml() {
      if (!usaInventarioPorSede()) return "";
      var restringida = BIO_AUTH.sedeRestringida();
      return '<div class="field" style="margin-bottom:12px;max-width:320px"><label>🏢 Viendo el stock de</label><select id="sel-sede-inventario" ' + (restringida ? "disabled" : "") + ">" +
        ubicacionesInventario().map(function (s) { return '<option value="' + s.id + '" ' + (s.id === sedeInventarioId ? "selected" : "") + ">" + (s.esAlmacen ? "🏭 " : "") + U.esc(s.nombre) + "</option>"; }).join("") +
        "</select></div>";
    }
    function buildInsumosHtml() {
      var bajos = insumos.filter(function (i) { return stockVista(i) <= (i.stockMinimo || 0); }).length;
      var porVencer = insumos.filter(function (i) { var d = diasHasta(i.fechaVencimiento); return d !== null && d <= DIAS_ALERTA_VENCIMIENTO; }).length;
      var alertas = "";
      if (bajos) alertas += '<span class="badge badge-urgente" style="margin-right:8px">⚠️ ' + bajos + " con stock bajo</span>";
      if (porVencer) alertas += '<span class="badge badge-pendiente">⏳ ' + porVencer + " por vencer / vencidos</span>";
      return selectorSedeInventarioHtml() +
        (alertas ? '<p style="margin:14px 0">' + alertas + "</p>" : "") +
        '<div class="field" style="margin-bottom:12px"><input id="insumo-search" placeholder="Buscar insumo por nombre…"/></div>' +
        '<div class="table-wrap"><table><thead><tr><th>Insumo</th><th>Categoría</th><th>Stock' + (usaInventarioPorSede() ? " en esta ubicación" : "") + '</th><th>Costo Unit.</th><th>Valor en Stock</th><th>Vence</th><th></th></tr></thead><tbody id="insumos-tbody"></tbody></table></div>';
    }

    function renderInsumosTabla() {
      sincronizarEstadoInventario();
      var term = U.normalizar(insumoSearchTerm.trim());
      var pool = term ? insumos.filter(function (i) { return U.normalizar(i.nombre).indexOf(term) !== -1; }) : insumos;
      document.getElementById("insumos-tbody").innerHTML = pool.map(function (i) {
        var stock = stockVista(i);
        var bajo = stock <= (i.stockMinimo || 0);
        var dv = diasHasta(i.fechaVencimiento);
        var vencBadge = dv === null ? "—" : dv < 0 ? '<span class="badge badge-urgente">Vencido</span>' : dv <= DIAS_ALERTA_VENCIMIENTO ? '<span class="badge badge-pendiente">' + fmtFechaCorta(i.fechaVencimiento) + "</span>" : fmtFechaCorta(i.fechaVencimiento);
        return "<tr><td><b>" + U.esc(i.nombre) + '</b><div class="meta">' + (i.proveedor ? "Prov: " + U.esc(i.proveedor) : "") + (i.lote ? " · Lote " + U.esc(i.lote) : "") + "</div></td>" +
          "<td>" + i.categoria + "</td>" +
          "<td>" + (bajo ? '<span class="badge badge-urgente">' + stock + " " + U.esc(i.unidadMedida) + "</span>" : stock + " " + U.esc(i.unidadMedida)) +
          (i.stockMinimo ? '<div class="meta">Mín: ' + i.stockMinimo + "</div>" : "") + "</td>" +
          "<td>" + fmtMoneda(i.costoUnitario) + "</td><td>" + fmtMoneda(stock * (i.costoUnitario || 0)) + "</td>" +
          "<td>" + vencBadge + "</td>" +
          "<td><div class='flex gap-2 wrap'>" +
          "<button class='btn btn-outline btn-sm' data-editar-insumo='" + i.id + "'>Editar</button>" +
          "<button class='btn btn-outline btn-sm' data-entrada-insumo='" + i.id + "'>+ Entrada</button>" +
          (usaInventarioPorSede() && ubicacionesInventario().length > 1 ? "<button class='btn btn-outline btn-sm' data-trasladar-insumo='" + i.id + "'>🚚 Trasladar</button>" : "") +
          "<button class='btn btn-ghost btn-sm' data-ajustar-insumo='" + i.id + "'>Ajustar</button>" +
          "<button class='btn btn-ghost btn-sm' data-eliminar-insumo='" + i.id + "' title='Eliminar insumo' style='color:#d64545'>" + U.icon("trash") + "</button>" +
          "</div></td></tr>";
      }).join("") || '<tr><td colspan="7" class="text-muted">Aún no has registrado insumos. Crea el primero con "Nuevo Insumo".</td></tr>';

      root.querySelectorAll("[data-editar-insumo]").forEach(function (b) { b.addEventListener("click", function () { abrirFormInsumo(insumoPorId(b.dataset.editarInsumo)); }); });
      root.querySelectorAll("[data-entrada-insumo]").forEach(function (b) { b.addEventListener("click", function () { abrirFormEntrada(insumoPorId(b.dataset.entradaInsumo)); }); });
      root.querySelectorAll("[data-trasladar-insumo]").forEach(function (b) { b.addEventListener("click", function () { abrirFormTraslado(insumoPorId(b.dataset.trasladarInsumo)); }); });
      root.querySelectorAll("[data-ajustar-insumo]").forEach(function (b) { b.addEventListener("click", function () { abrirFormAjuste(insumoPorId(b.dataset.ajustarInsumo)); }); });
      root.querySelectorAll("[data-eliminar-insumo]").forEach(function (b) {
        b.addEventListener("click", function () {
          var ins = insumoPorId(b.dataset.eliminarInsumo);
          if (!ins) return;
          var enUso = recetas.some(function (r) { return r.insumoId === ins.id; });
          var aviso = '¿Eliminar el insumo "' + ins.nombre + '"? Esta acción no se puede deshacer.' +
            (ins.stockActual > 0 ? " Tiene " + ins.stockActual + " " + ins.unidadMedida + " en stock (sumando todas las sedes)." : "") +
            (enUso ? " Se usa en una o más recetas de examen — también se quitará de ellas." : "");
          if (!confirm(aviso)) return;
          S.inventario.deleteInsumo(tenantId, ins.id);
          U.toast("Insumo eliminado.", "success");
          cargar();
        });
      });
    }

    function wireInsumos() {
      renderInsumosTabla();
      document.getElementById("insumo-search").addEventListener("input", function (e) { insumoSearchTerm = e.target.value; renderInsumosTabla(); });
      var selSede = document.getElementById("sel-sede-inventario");
      if (selSede) selSede.addEventListener("change", function () { sedeInventarioId = selSede.value; build(); });
    }

    function abrirFormInsumo(insumo) {
      var isEdit = !!insumo;
      insumo = insumo || { nombre: "", categoria: "Reactivo", unidadMedida: "", stockMinimo: 0, costoUnitario: 0, proveedor: "", lote: "", fechaVencimiento: "", registroInvima: "" };
      var wrap = U.openModal(
        '<h3 class="modal-title">' + (isEdit ? "Editar Insumo" : "Nuevo Insumo o Reactivo") + '</h3>' +
        '<form id="insumo-form"><div class="form-grid">' +
        F.inp("insNombre", "Nombre del Insumo/Reactivo", insumo.nombre, true) +
        F.sel("insCategoria", "Categoría", CATEGORIAS_INSUMO.map(function (c) { return "<option value='" + c + "' " + (c === insumo.categoria ? "selected" : "") + ">" + c + "</option>"; }).join("")) +
        '<div class="field"><label>Unidad de Medida *</label><input id="f_insUnidad" list="unidades-medida-datalist" value="' + U.esc(insumo.unidadMedida || "") + '" required/>' +
        '<datalist id="unidades-medida-datalist">' + UNIDADES_MEDIDA.map(function (u) { return "<option value='" + u + "'></option>"; }).join("") + "</datalist></div>" +
        F.inp("insStockMinimo", "Stock Mínimo (alerta)", insumo.stockMinimo, false, "number") +
        F.inp("insCosto", "Costo Unitario", insumo.costoUnitario, false, "number") +
        (isEdit ? "" : F.inp("insStockInicial", "Stock Inicial (opcional)" + (usaInventarioPorSede() ? " — en " + nombreUbicacion(sedeInventarioId) : ""), 0, false, "number")) +
        F.inp("insProveedor", "Proveedor", insumo.proveedor) +
        F.inp("insLote", "Lote", insumo.lote) +
        F.inp("insVencimiento", "Fecha de Vencimiento", insumo.fechaVencimiento, false, "date") +
        // Registro sanitario INVIMA del reactivo/insumo (Resolución 3100 de
        // 2019, trazabilidad de reactivos e insumos de diagnóstico) — solo
        // aplica en Colombia; en otros países este número no existe.
        (tenant && tenant.pais === "CO" ? F.inp("insInvima", "Registro INVIMA", insumo.registroInvima) : "") +
        "</div>" +
        '<div class="flex gap-2 justify-between" style="margin-top:6px"><button type="button" class="btn btn-ghost" data-modal-close>Cancelar</button><button type="submit" class="btn btn-primary">' + U.icon("check") + " Guardar</button></div>" +
        "</form>", { lg: true }
      );
      wrap.querySelector("#insumo-form").addEventListener("submit", function (e) {
        e.preventDefault();
        var g = function (id) { return wrap.querySelector("#f_" + id).value; };
        var elInvima = wrap.querySelector("#f_insInvima");
        var data = {
          nombre: g("insNombre").trim(), categoria: g("insCategoria"), unidadMedida: g("insUnidad").trim(),
          stockMinimo: parseFloat(g("insStockMinimo")) || 0, costoUnitario: parseFloat(g("insCosto")) || 0,
          proveedor: g("insProveedor").trim(), lote: g("insLote").trim(), fechaVencimiento: g("insVencimiento"),
          registroInvima: elInvima ? elInvima.value.trim() : insumo.registroInvima
        };
        if (!data.nombre || !data.unidadMedida) { U.toast("Completa el nombre y la unidad de medida.", "error"); return; }
        if (isEdit) {
          S.inventario.updateInsumo(insumo.id, data);
        } else {
          var nuevo = S.inventario.createInsumo(Object.assign({ tenantId: tenantId }, data));
          var stockInicial = parseFloat(g("insStockInicial")) || 0;
          // Con Inventario por Sede activo, el stock inicial entra a la
          // sede que se está viendo — las demás sedes empiezan en 0 hasta
          // que registren su propia entrada.
          if (stockInicial > 0) S.inventario.registrarEntrada(tenantId, nuevo.id, stockInicial, data.costoUnitario, {
            motivo: "Stock inicial", lote: data.lote, fechaVencimiento: data.fechaVencimiento, proveedor: data.proveedor, usuario: session.nombre,
            sedeId: usaInventarioPorSede() ? sedeInventarioId : ""
          });
        }
        U.toast("Insumo guardado.", "success");
        U.closeModal(wrap);
        cargar();
      });
    }

    function abrirFormEntrada(insumo) {
      var sedeTexto = usaInventarioPorSede() ? " en " + nombreUbicacion(sedeInventarioId) : "";
      var wrap = U.openModal(
        '<h3 class="modal-title">Registrar Entrada — ' + U.esc(insumo.nombre) + '</h3>' +
        '<p class="text-muted" style="margin-top:0">Stock actual' + sedeTexto + ': <b>' + stockVista(insumo) + " " + U.esc(insumo.unidadMedida) + '</b></p>' +
        '<form id="entrada-form"><div class="form-grid">' +
        F.inp("entCantidad", "Cantidad que ingresa", "", true, "number") +
        F.inp("entCosto", "Costo unitario de esta compra", insumo.costoUnitario, false, "number") +
        F.inp("entProveedor", "Proveedor", insumo.proveedor) +
        F.inp("entLote", "Lote", insumo.lote) +
        F.inp("entVencimiento", "Fecha de Vencimiento", insumo.fechaVencimiento, false, "date") +
        "</div>" +
        '<div class="flex gap-2 justify-between" style="margin-top:6px"><button type="button" class="btn btn-ghost" data-modal-close>Cancelar</button><button type="submit" class="btn btn-primary">' + U.icon("check") + " Registrar Entrada</button></div>" +
        "</form>", { lg: true }
      );
      wrap.querySelector("#entrada-form").addEventListener("submit", function (e) {
        e.preventDefault();
        var g = function (id) { return wrap.querySelector("#f_" + id).value; };
        var cantidad = parseFloat(g("entCantidad"));
        if (!cantidad || cantidad <= 0) { U.toast("Ingresa una cantidad válida.", "error"); return; }
        S.inventario.registrarEntrada(tenantId, insumo.id, cantidad, parseFloat(g("entCosto")) || insumo.costoUnitario, {
          proveedor: g("entProveedor").trim(), lote: g("entLote").trim(), fechaVencimiento: g("entVencimiento"), usuario: session.nombre,
          sedeId: usaInventarioPorSede() ? sedeInventarioId : ""
        });
        U.toast("Entrada registrada. Stock actualizado.", "success");
        U.closeModal(wrap);
        cargar();
      });
    }

    function abrirFormAjuste(insumo) {
      var sedeTexto = usaInventarioPorSede() ? " en " + nombreUbicacion(sedeInventarioId) : "";
      var stockActualVista = stockVista(insumo);
      var wrap = U.openModal(
        '<h3 class="modal-title">Ajustar Inventario — ' + U.esc(insumo.nombre) + '</h3>' +
        '<p class="text-muted" style="margin-top:0">Stock actual en el sistema' + sedeTexto + ': <b>' + stockActualVista + " " + U.esc(insumo.unidadMedida) + '</b>. Ingresa el conteo físico real.</p>' +
        '<form id="ajuste-form"><div class="form-grid">' +
        F.inp("ajCantidad", "Cantidad real contada", stockActualVista, true, "number") +
        F.inp("ajMotivo", "Motivo del ajuste (merma, vencido, conteo físico…)", "", true) +
        "</div>" +
        '<div class="flex gap-2 justify-between" style="margin-top:6px"><button type="button" class="btn btn-ghost" data-modal-close>Cancelar</button><button type="submit" class="btn btn-primary">' + U.icon("check") + " Guardar Ajuste</button></div>" +
        "</form>"
      );
      wrap.querySelector("#ajuste-form").addEventListener("submit", function (e) {
        e.preventDefault();
        var g = function (id) { return wrap.querySelector("#f_" + id).value; };
        var nueva = parseFloat(g("ajCantidad"));
        if (isNaN(nueva) || nueva < 0) { U.toast("Ingresa una cantidad válida.", "error"); return; }
        if (!g("ajMotivo").trim()) { U.toast("Indica el motivo del ajuste.", "error"); return; }
        var mov = S.inventario.registrarAjuste(tenantId, insumo.id, nueva, g("ajMotivo").trim(), session.nombre, usaInventarioPorSede() ? sedeInventarioId : "");
        if (!mov) { U.toast("No hubo cambios en el stock.", "error"); U.closeModal(wrap); return; }
        U.toast("Ajuste registrado.", "success");
        U.closeModal(wrap);
        cargar();
      });
    }

    // Mueve stock de la ubicación que se está viendo (sedeInventarioId) a
    // otra — el caso de siempre es "Almacén General" -> una sede, pero
    // también sirve entre dos sedes, o para devolver de una sede al
    // almacén. Dos movimientos de kardex ligados (ver
    // S.inventario.trasladar en store.js), nunca uno solo "invisible".
    function abrirFormTraslado(insumo) {
      var origenId = sedeInventarioId;
      var destinos = ubicacionesInventario().filter(function (u) { return u.id !== origenId; });
      var disponible = stockVista(insumo);
      var wrap = U.openModal(
        '<h3 class="modal-title">🚚 Trasladar — ' + U.esc(insumo.nombre) + '</h3>' +
        '<p class="text-muted" style="margin-top:0">Disponible en <b>' + U.esc(nombreUbicacion(origenId)) + '</b>: <b>' + disponible + " " + U.esc(insumo.unidadMedida) + '</b></p>' +
        '<form id="traslado-form"><div class="form-grid">' +
        F.sel("trDestino", "Trasladar a", destinos.map(function (u) { return "<option value='" + u.id + "'>" + (u.esAlmacen ? "🏭 " : "") + U.esc(u.nombre) + "</option>"; }).join("")) +
        F.inp("trCantidad", "Cantidad a trasladar", "", true, "number") +
        "</div>" +
        F.inp("trMotivo", "Motivo / referencia (opcional)", "") +
        '<div class="flex gap-2 justify-between" style="margin-top:6px"><button type="button" class="btn btn-ghost" data-modal-close>Cancelar</button><button type="submit" class="btn btn-primary">' + U.icon("check") + " Confirmar Traslado</button></div>" +
        "</form>"
      );
      wrap.querySelector("#traslado-form").addEventListener("submit", function (e) {
        e.preventDefault();
        var g = function (id) { return wrap.querySelector("#f_" + id).value; };
        var cantidad = parseFloat(g("trCantidad"));
        if (!cantidad || cantidad <= 0) { U.toast("Ingresa una cantidad válida.", "error"); return; }
        var destinoId = g("trDestino");
        var res = S.inventario.trasladar(tenantId, insumo.id, origenId, destinoId, cantidad, {
          motivo: g("trMotivo").trim(),
          usuario: session.nombre
        });
        if (!res || res.error) { U.toast((res && res.error) || "No se pudo registrar el traslado.", "error"); return; }
        S.addAudit(tenantId, session.nombre, session.rol, "TRASLADO_INVENTARIO", "insumo", insumo.id,
          "Trasladó " + cantidad + " " + insumo.unidadMedida + " de " + insumo.nombre + " — " + nombreUbicacion(origenId) + " → " + nombreUbicacion(destinoId) + ".");
        U.toast("Traslado registrado.", "success");
        U.closeModal(wrap);
        cargar();
      });
    }

    // ---------------------------------------------------------------------
    // RESUMEN GENERAL — comparativo de stock lado a lado entre TODAS las
    // ubicaciones (el Almacén General, si está activo, y cada sede): el
    // "control general" complementario al "control por sede" de la
    // pestaña Insumos, que solo muestra una ubicación a la vez. Útil para
    // decidir de un vistazo a cuál sede le falta reponer.
    // ---------------------------------------------------------------------
    function buildResumenHtml() {
      if (!usaInventarioPorSede()) return '<p class="text-muted" style="margin-top:14px">Activa "Inventario por Sede" en Configuración para ver este resumen.</p>';
      var ubicaciones = ubicacionesInventario();
      return '<p class="text-muted" style="margin:14px 0">Stock de cada insumo en todas tus ubicaciones a la vez — para decidir de un vistazo a cuál sede le falta reponer.</p>' +
        '<div class="table-wrap"><table><thead><tr><th>Insumo</th>' +
        ubicaciones.map(function (u) { return "<th>" + (u.esAlmacen ? "🏭 " : "🏢 ") + U.esc(u.nombre) + "</th>"; }).join("") +
        "<th>Total</th></tr></thead><tbody>" +
        (insumos.length ? insumos.map(function (i) {
          return "<tr><td><b>" + U.esc(i.nombre) + "</b></td>" +
            ubicaciones.map(function (u) {
              var stock = S.inventario.stockDeSede(i, u.id);
              var bajo = stock <= (i.stockMinimo || 0);
              return "<td>" + (bajo ? '<span class="badge badge-urgente">' + stock + "</span>" : stock) + "</td>";
            }).join("") +
            "<td><b>" + (i.stockActual || 0) + "</b> " + U.esc(i.unidadMedida) + "</td></tr>";
        }).join("") : '<tr><td colspan="' + (ubicaciones.length + 2) + '" class="text-muted">Aún no has registrado insumos.</td></tr>') +
        "</tbody></table></div>";
    }
    function wireResumen() {}

    // ---------------------------------------------------------------------
    // RECETAS POR EXAMEN
    // ---------------------------------------------------------------------
    var recetaSearchTerm = estado.recetaSearchTerm;
    var recetaActiveSection = estado.recetaActiveSection;
    // Receta GENERAL del laboratorio (recetaSedeId === "", el caso de
    // siempre) o receta PROPIA de una sede en particular — pensado para un
    // laboratorio con varias sedes que NO usan el mismo equipo/proceso para
    // un mismo examen (ej. un químico seco en una sede, un analizador
    // automatizado en otra: el reactivo y la cantidad que gastan son
    // distintos). Si una sede no tiene su propia receta para un examen, se
    // sigue usando la General — nunca hace falta configurar las 2 si el
    // proceso es igual en todas las sedes (ver listRecetasEfectivas /
    // descontarInventarioPorExamenEnDB en store.js, que resuelven esto
    // mismo al descontar el inventario de verdad).
    var recetaSedeId = estado.recetaSedeId;

    function selectorSedeRecetaHtml() {
      if (!usaInventarioPorSede()) return "";
      return '<div class="field" style="margin-bottom:4px;max-width:380px"><label>🏢 Configurando la receta de</label><select id="sel-sede-receta">' +
        '<option value="">🧾 Receta General (todas las sedes)</option>' +
        sedesActivasInventario().map(function (s) { return '<option value="' + s.id + '" ' + (s.id === recetaSedeId ? "selected" : "") + ">" + U.esc(s.nombre) + "</option>"; }).join("") +
        "</select></div>" +
        '<p class="text-muted" style="margin:0 0 12px;font-size:12.5px">Si eliges una sede, puedes darle su propia receta para un examen puntual (ej. porque usa otro equipo) — si no se la configuras, sigue usando la Receta General. Guardar la receta de una sede sin ningún insumo vuelve a dejarla con la Receta General.</p>';
    }

    function buildRecetasHtml() {
      return '<p class="text-muted" style="margin:14px 0">Configura cuánto reactivo o insumo consume cada examen. Cada vez que se ingrese un resultado por primera vez, BIOsoft descuenta automáticamente esas cantidades del inventario.</p>' +
        selectorSedeRecetaHtml() +
        (insumos.length ? "" : '<div class="callout-ia">⚠️ Primero registra tus insumos en la pestaña "📦 Insumos" para poder asignarlos a un examen.</div>') +
        '<div class="field" style="margin:12px 0"><input id="rec-exam-search" placeholder="Buscar examen por nombre o código CUPS en todas las secciones…"/></div>' +
        '<div class="exam-picker"><div class="exam-picker-sections" id="rec-sec-list"></div><div class="exam-picker-list" id="rec-exam-list"></div></div>';
    }

    function recetasDeExamen(examId) { return recetas.filter(function (r) { return r.examId === examId; }); }
    // Lo que de verdad aplica para un examen en la sede que se está
    // configurando ahora mismo (o la Receta General si recetaSedeId está
    // vacío) — mismo criterio exacto que usa el descuento automático de
    // inventario (ver _recetasEfectivasEnDB en store.js), para que lo que
    // se ve/edita aquí sea siempre lo que de verdad se va a aplicar.
    function recetaEfectivaDeExamen(examId) {
      if (recetaSedeId) {
        var propias = recetas.filter(function (r) { return r.examId === examId && r.sedeId === recetaSedeId; });
        if (propias.length) return { lineas: propias, esPropia: true };
      }
      return { lineas: recetas.filter(function (r) { return r.examId === examId && !r.sedeId; }), esPropia: false };
    }

    function wireRecetas() {
      document.getElementById("rec-exam-search").addEventListener("input", function (e) { recetaSearchTerm = e.target.value; renderRecSections(); renderRecExams(); });
      var selSedeReceta = document.getElementById("sel-sede-receta");
      if (selSedeReceta) selSedeReceta.addEventListener("change", function () { recetaSedeId = selSedeReceta.value; renderRecExams(); });
      renderRecSections();
      renderRecExams();
    }

    function renderRecSections() {
      sincronizarEstadoInventario();
      document.getElementById("rec-sec-list").innerHTML = C.seccionesEfectivas(tenant).map(function (s) {
        return '<div class="sec-item ' + (!recetaSearchTerm && s.id === recetaActiveSection ? "active" : "") + '" data-sec="' + s.id + '">' + s.nombre + "</div>";
      }).join("");
      document.querySelectorAll("#rec-sec-list .sec-item").forEach(function (el) {
        el.addEventListener("click", function () {
          recetaActiveSection = el.dataset.sec; recetaSearchTerm = ""; document.getElementById("rec-exam-search").value = "";
          renderRecSections(); renderRecExams();
        });
      });
    }

    function renderRecExams() {
      sincronizarEstadoInventario();
      var term = U.normalizar(recetaSearchTerm.trim());
      // C.examenesDisponibles() trae el catálogo global MÁS los exámenes
      // propios que el laboratorio haya creado en Catálogo (tenant.
      // examenesPersonalizados) — antes esto solo miraba C.EXAMENES (el
      // catálogo de fábrica), así que un examen propio nunca aparecía aquí
      // y no había forma de configurarle su consumo de insumos ni de que se
      // descontara solo del inventario al validar su resultado.
      var todos = C.examenesDisponibles(tenant);
      var pool = term
        ? todos.filter(function (e) { return U.normalizar(e.nombre).indexOf(term) !== -1 || (e.cups || "").indexOf(term) !== -1; })
        : todos.filter(function (e) { return e.seccion === recetaActiveSection; });

      document.getElementById("rec-exam-list").innerHTML = pool.map(function (e) {
        var info = recetaEfectivaDeExamen(e.id);
        var n = info.lineas.length;
        // Con una sede elegida (recetaSedeId), el badge aclara si lo que
        // se ve es la receta PROPIA de esa sede o si está cayendo en la
        // General por no tener una propia todavía — para que el
        // Administrador vea de un vistazo, examen por examen, cuáles
        // sedes ya tienen su proceso particular configurado.
        var badge = !n ? '<span class="text-muted" style="font-size:12px">Sin configurar</span>'
          : (recetaSedeId && info.esPropia) ? '<span class="badge badge-validado">' + n + " insumo(s) — propia de esta sede</span>"
          : recetaSedeId ? '<span class="badge badge-rutina">' + n + " insumo(s) — Receta General</span>"
          : '<span class="badge badge-validado">' + n + " insumo(s)</span>";
        return '<button type="button" class="exam-row" data-config-receta="' + e.id + '" style="width:100%;text-align:left;border:none;background:none;cursor:pointer">' +
          '<div class="grow"><div>' + U.esc(e.nombre) + (term ? ' <span class="text-muted" style="font-size:11px">— ' + C.seccionNombre(e.seccion, tenant) + "</span>" : "") + "</div>" +
          '<div class="meta">CUPS ' + (e.cups || "—") + "</div></div>" +
          badge +
          "</button>";
      }).join("") || '<p class="text-muted" style="padding:14px">Sin resultados para tu búsqueda.</p>';

      root.querySelectorAll("[data-config-receta]").forEach(function (b) {
        b.addEventListener("click", function () { abrirFormReceta(C.examenEfectivo(b.dataset.configReceta, tenant)); });
      });
    }

    function abrirFormReceta(examen) {
      if (!insumos.length) { U.toast("Registra al menos un insumo primero.", "error"); return; }
      var sedeId = recetaSedeId;
      var nombreSede = sedeId ? nombreUbicacion(sedeId) : "";
      var info = recetaEfectivaDeExamen(examen.id);
      // Fuera de una sede concreta (receta General, el caso de siempre):
      // nada cambia, mismo formulario simple de siempre.
      var propia = !sedeId ? true : info.esPropia;

      function lineasDesde(items) {
        var l = items.map(function (r) { return { insumoId: r.insumoId, cantidad: r.cantidad }; });
        return l.length ? l : [{ insumoId: "", cantidad: "" }];
      }
      // Si la sede todavía no tiene receta propia, se parte de la General
      // como punto de partida (para no reescribir desde cero los insumos
      // que SÍ son iguales) — guardar sin tocar nada crea una receta propia
      // idéntica a la General para esta sede, lo cual es inofensivo (sigue
      // dando el mismo resultado), pero lo normal es que el Administrador
      // ajuste aquí mismo lo que cambia antes de guardar.
      var lineas = lineasDesde(info.lineas);

      var togglePropiaHtml = sedeId
        ? '<div class="checkbox-row" style="margin-bottom:10px"><input type="checkbox" id="chk-receta-propia" ' + (propia ? "checked" : "") + '/><label style="margin:0" for="chk-receta-propia">' + U.esc(nombreSede) + " usa una receta propia para este examen (distinta a la Receta General)</label></div>"
        : "";

      var wrap = U.openModal(
        '<h3 class="modal-title">Receta de Consumo — ' + U.esc(examen.nombre) + (sedeId ? " — " + U.esc(nombreSede) : "") + '</h3>' +
        '<p class="text-muted" style="margin-top:0">Indica qué insumos y cuánto se gasta cada vez que se realiza este examen.</p>' +
        togglePropiaHtml +
        '<div id="receta-lineas"></div>' +
        '<button type="button" class="btn btn-outline btn-sm" id="btn-add-linea" style="margin-top:8px">' + U.icon("plus") + " Agregar Insumo</button>" +
        '<div class="flex gap-2 justify-between" style="margin-top:16px"><button type="button" class="btn btn-ghost" data-modal-close>Cancelar</button><button type="button" class="btn btn-primary" id="btn-guardar-receta">' + U.icon("check") + " Guardar Receta</button></div>",
        { lg: true }
      );

      function opcionesInsumos(seleccionado) {
        return '<option value="">Selecciona…</option>' + insumos.map(function (i) { return "<option value='" + i.id + "' " + (i.id === seleccionado ? "selected" : "") + ">" + U.esc(i.nombre) + " (" + U.esc(i.unidadMedida) + ")</option>"; }).join("");
      }
      function interactivo() { return !sedeId || propia; }
      function renderLineas() {
        var activo = interactivo();
        wrap.querySelector("#receta-lineas").innerHTML =
          (sedeId && !activo ? '<p class="text-muted" style="font-size:12.5px;margin:0 0 8px">Mostrando la Receta General — actívala arriba para personalizarla en ' + U.esc(nombreSede) + ".</p>" : "") +
          lineas.map(function (l, i) {
            return '<div class="form-grid" style="grid-template-columns:2fr 1fr auto;align-items:end;margin-top:8px" data-linea="' + i + '">' +
              '<div class="field"><label>Insumo</label><select data-linea-insumo="' + i + '" ' + (!activo ? "disabled" : "") + '>' + opcionesInsumos(l.insumoId) + "</select></div>" +
              '<div class="field"><label>Cantidad por prueba</label><input type="number" step="any" min="0" value="' + (l.cantidad || "") + '" data-linea-cantidad="' + i + '" ' + (!activo ? "disabled" : "") + '/></div>' +
              (activo ? "<button type='button' class='btn btn-ghost btn-sm' data-quitar-linea='" + i + "'>✕</button>" : "<span></span>") +
              "</div>";
          }).join("");
        wrap.querySelectorAll("[data-linea-insumo]").forEach(function (s) { s.addEventListener("change", function () { lineas[Number(s.dataset.lineaInsumo)].insumoId = s.value; }); });
        wrap.querySelectorAll("[data-linea-cantidad]").forEach(function (inp) { inp.addEventListener("input", function () { lineas[Number(inp.dataset.lineaCantidad)].cantidad = parseFloat(inp.value) || 0; }); });
        wrap.querySelectorAll("[data-quitar-linea]").forEach(function (b) {
          b.addEventListener("click", function () { lineas.splice(Number(b.dataset.quitarLinea), 1); renderLineas(); });
        });
        wrap.querySelector("#btn-add-linea").disabled = !activo;
      }
      renderLineas();
      wrap.querySelector("#btn-add-linea").addEventListener("click", function () { lineas.push({ insumoId: "", cantidad: "" }); renderLineas(); });
      var chkPropia = wrap.querySelector("#chk-receta-propia");
      if (chkPropia) chkPropia.addEventListener("change", function () {
        propia = chkPropia.checked;
        // Al activarla recién ahora, se arranca siempre desde lo que se
        // estaba mostrando (la General) como punto de partida — nunca se
        // pierde lo ya escrito si la persona la activa y desactiva varias
        // veces mientras decide.
        renderLineas();
      });
      wrap.querySelector("#btn-guardar-receta").addEventListener("click", function () {
        // Receta General (sin sede), o sede SIN marcar "propia": en este
        // último caso se guarda vacío para esa sede — vuelve a quedar
        // usando la Receta General, sin importar qué hubiera antes.
        var validas = (!sedeId || propia) ? lineas.filter(function (l) { return l.insumoId && l.cantidad > 0; }) : [];
        S.inventario.guardarRecetaExamen(tenantId, examen.id, validas, sedeId || undefined);
        U.toast(sedeId
          ? (propia ? "Receta propia guardada para " + examen.nombre + " en " + nombreSede + "." : nombreSede + " ahora usa la Receta General para " + examen.nombre + ".")
          : "Receta General guardada para " + examen.nombre + ".", "success");
        U.closeModal(wrap);
        cargar();
      });
    }

    // ---------------------------------------------------------------------
    // KARDEX
    // ---------------------------------------------------------------------
    var kardexFiltroInsumo = estado.kardexFiltroInsumo;

    function buildKardexHtml() {
      return '<div class="field" style="margin:14px 0 12px"><label>Filtrar por insumo</label><select id="kardex-filtro">' +
        '<option value="">Todos los insumos</option>' +
        insumos.map(function (i) { return "<option value='" + i.id + "'>" + U.esc(i.nombre) + "</option>"; }).join("") +
        "</select></div>" +
        '<div class="table-wrap"><table><thead><tr><th>Fecha</th><th>Insumo</th>' + (usaInventarioPorSede() ? "<th>Sede</th>" : "") + '<th>Tipo</th><th>Cantidad</th><th>Motivo</th><th>Saldo</th><th>Usuario</th></tr></thead><tbody id="kardex-tbody"></tbody></table></div>';
    }

    function renderKardexTabla() {
      sincronizarEstadoInventario();
      var movimientos = S.inventario.listKardex(tenantId, kardexFiltroInsumo || null);
      var colspanVacio = usaInventarioPorSede() ? 8 : 7;
      document.getElementById("kardex-tbody").innerHTML = movimientos.map(function (k) {
        var insumo = insumoPorId(k.insumoId);
        // Un traslado (ver S.inventario.trasladar) deja DOS filas ligadas —
        // una salida en el origen y una entrada en el destino, cada una
        // con su propio saldo de ESA ubicación — así que aquí solo se
        // distingue con una etiqueta y un motivo claros, nunca se intenta
        // fusionar ambas filas en una sola.
        var tipoBadge = k.traslado
          ? '<span class="badge badge-rutina">🚚 Traslado</span>'
          : k.tipo === "entrada" ? '<span class="badge badge-validado">Entrada</span>' : k.tipo === "salida" ? '<span class="badge badge-urgente">Salida</span>' : '<span class="badge badge-pendiente">Ajuste</span>';
        var celdaSedeKardex = usaInventarioPorSede() ? "<td>" + (k.sedeId ? tagUbicacionHtml(k.sedeId) : '<span class="text-muted">—</span>') + "</td>" : "";
        var motivo = k.traslado
          ? U.esc((k.tipo === "salida" ? "Hacia " + nombreUbicacion(k.sedeDestinoId) : "Desde " + nombreUbicacion(k.sedeOrigenId)) + (k.motivo ? " — " + k.motivo : ""))
          : U.esc(k.motivo || "");
        return "<tr><td>" + U.fmtFecha(k.fecha) + "</td><td>" + (insumo ? U.esc(insumo.nombre) : "—") + "</td>" + celdaSedeKardex + "<td>" + tipoBadge + "</td>" +
          "<td>" + (k.tipo === "salida" ? "-" : "+") + k.cantidad + "</td><td>" + motivo + "</td>" +
          "<td>" + k.saldoAnterior + " → <b>" + k.saldoNuevo + "</b></td><td>" + U.esc(k.usuario || "—") + "</td></tr>";
      }).join("") || '<tr><td colspan="' + colspanVacio + '" class="text-muted">Sin movimientos registrados todavía.</td></tr>';
    }

    function wireKardex() {
      renderKardexTabla();
      document.getElementById("kardex-filtro").addEventListener("change", function (e) { kardexFiltroInsumo = e.target.value; renderKardexTabla(); });
    }

    cargar();
  };
})();
