/* BIOsoft — Recibo de pago de una Orden de Laboratorio, en tamaño carta
   (8.5" x 11"), con el mismo lenguaje visual premium de los demás
   documentos (membrete compartido, tarjeta de total resaltada, insignia
   de pago confirmado). Nació pensado sobre todo para laboratorios de
   Venezuela que muestran el equivalente en bolívares según la tasa del
   día (tenant.monedaAdicional), pero hoy funciona para cualquier país que
   tenga activado "Valor a Cobrar" en sus órdenes. */
(function (global) {
  "use strict";
  var C = BIO_CATALOG;
  // "cashea" (financiera de compra ahora/paga después muy usada en
  // Venezuela) solo se OFRECE como opción para elegir en laboratorios de
  // Venezuela (ver metodosPagoDisponibles() en views-orders.js) — pero su
  // etiqueta vive aquí, en el mismo diccionario que todos los demás
  // métodos, para que un pago ya guardado con "cashea" siempre se pueda
  // mostrar bien (recibo, detalle de la orden) sin importar el país.
  // "mixto": el pago se recibió combinando más de un método (y/o más de
  // una moneda) en una sola transacción — ver el componente de pago de la
  // Súper Caja en ui.js (pago.detalleMultiMoneda / abono.detalleMultiMoneda
  // trae el desglose real línea por línea).
  var METODO_PAGO_LABEL = { efectivo: "Efectivo", transferencia: "Transferencia", tarjeta: "Tarjeta Débito/Crédito", zelle: "Zelle", pago_movil: "Pago Móvil", cashea: "Cashea", mixto: "Mixto (ver detalle)", otro: "Otro" };

  function hexToRgb(hex) {
    hex = (hex || "#f97316").replace("#", "");
    return [parseInt(hex.substring(0, 2), 16), parseInt(hex.substring(2, 4), 16), parseInt(hex.substring(4, 6), 16)];
  }

  // Mismo generador de QR que pdf-codigo-consulta.js (duplicado a propósito,
  // igual que hexToRgb/fmtMoneda — cada PDF de BIOsoft vive independiente,
  // sin depender de que otro archivo haya cargado antes).
  function buildQrDataUrl(texto, sizePx) {
    if (!window.qrcode) return null;
    var qr = window.qrcode(0, "M");
    qr.addData(texto);
    qr.make();
    var count = qr.getModuleCount();
    var canvas = document.createElement("canvas");
    canvas.width = sizePx; canvas.height = sizePx;
    var ctx = canvas.getContext("2d");
    var cell = sizePx / count;
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, sizePx, sizePx);
    ctx.fillStyle = "#0f172a";
    for (var r = 0; r < count; r++) {
      for (var c = 0; c < count; c++) {
        if (qr.isDark(r, c)) ctx.fillRect(Math.round(c * cell), Math.round(r * cell), Math.ceil(cell), Math.ceil(cell));
      }
    }
    return canvas.toDataURL("image/png");
  }
  // Con decimales cuando el precio los tiene (típico en dólares, ej.
  // "$4,50") pero sin ",00" de sobra en precios redondos.
  // "$" es ambiguo en un laboratorio de Venezuela (maneja bolívares,
  // dólares y a veces pesos colombianos a la vez) — con el código de la
  // moneda base del laboratorio al lado (Bs/USD/COP, ver fmtMonedaBase en
  // catalog.js) no hay forma de confundirse. Colombia/Ecuador/México se
  // siguen viendo exactamente igual que siempre. _tenantMoneda lo fija
  // cada función build...PDF() de este archivo, como primera línea.
  var _tenantMoneda = null;
  function fmtMoneda(n) {
    return C.fmtMonedaBase(_tenantMoneda, n);
  }

  function numeroRecibo(order) {
    var fecha = new Date(order.fechaOrden);
    return "REC-" + fecha.getFullYear() + "-" + String(order.numeroOrden).slice(-6).toUpperCase();
  }

  function nombrePaciente(pac) {
    if (!pac) return "—";
    var nombre = window.BIO_UI ? window.BIO_UI.nombreCompleto(pac) : [pac.primerNombre, pac.segundoNombre, pac.primerApellido, pac.segundoApellido].filter(Boolean).join(" ");
    return nombre || "—";
  }

  /* pago: { fecha, metodoPago, confirmadoPor }. preciosPorId: mapa examId -> precio,
     para poder desglosar el cobro por examen (la Orden solo guarda el total).
     No todos los laboratorios configuran precio individual por examen en su
     Lista de Precios (muchos solo escriben un Valor a Cobrar único por
     orden) — si NINGÚN examen tiene precio conocido, la tabla se muestra
     sin la columna de Precio en vez de una fila de guiones que se ve como
     un dato faltante/roto. */
  async function buildReciboOrdenPDF(order, pac, tenant, pago, preciosPorId) {
    _tenantMoneda = tenant;
    pago = pago || {};
    preciosPorId = preciosPorId || {};
    var conMembrete = tenant.facturaConMembrete !== false;
    // Tamaño y orientación los elige el laboratorio en Configuración →
    // Facturación y Recibos ("Tamaño de la hoja"/"Orientación de
    // impresión") — aplica con o sin membrete (ej. un talonario a media
    // carta con membrete, o un papel pre-impreso de otra medida sin él).
    var papelFactura = C.formatoPapelFactura(tenant);
    var jsPDFCtor = window.jspdf ? window.jspdf.jsPDF : window.jsPDF;
    var doc = new jsPDFCtor({ unit: "pt", format: papelFactura.format, orientation: papelFactura.orientation });
    var pageW = doc.internal.pageSize.getWidth();
    var pageH = doc.internal.pageSize.getHeight();
    var margin = 48;
    var rgb = hexToRgb(tenant.colorPrimario);

    // Igual que el espacio superior: sin membrete (papel pre-impreso), el
    // laboratorio puede reservar también un espacio en blanco ABAJO para no
    // pisar un pie de página ya impreso de fábrica (términos, firma, etc.)
    // — el pie que genera BIOsoft (nota legal + "Documento generado...")
    // se recorre hacia arriba para no invadir esa franja reservada. Con
    // membrete (o sin reserva de espacio) queda a 22pt del borde inferior
    // REAL de la hoja elegida, sea cual sea su tamaño.
    var yPiePaginaLimite = pageH - ((!conMembrete && tenant.facturaMembreteEspacioInferior) ? (margin + tenant.facturaMembreteEspacioInferior * 28.3465) : 22);
    var y;
    if (conMembrete) {
      // Mismo membrete (logo, nombre, datos de contacto) que el informe de
      // resultados, la cotización y su recibo — un laboratorio que activa
      // el membrete grande en Configuración lo ve igual en todos sus
      // documentos impresos.
      y = await window.BIO_PDF.dibujarMembrete(doc, tenant, margin);
      // ---- Título + número, centrados, con línea divisoria de color debajo
      doc.setFont("helvetica", "bold"); doc.setFontSize(17); doc.setTextColor(20, 20, 20);
      doc.text("RECIBO DE PAGO", pageW / 2, y, { align: "center" });
      y += 17;
      doc.setFont("helvetica", "bold"); doc.setFontSize(10.5); doc.setTextColor(rgb[0], rgb[1], rgb[2]);
      doc.text("N° " + numeroRecibo(order), pageW / 2, y, { align: "center" });
      y += 14;
      doc.setDrawColor(rgb[0], rgb[1], rgb[2]); doc.setLineWidth(1.3);
      doc.line(margin, y, pageW - margin, y);
      y += 26;
    } else {
      // Sin membrete: NI el logo/datos del laboratorio NI ningún número
      // propio de BIOsoft — pensado para imprimir sobre un papel que ya
      // viene membretado y pre-numerado de fábrica (ej. "Forma Libre"
      // venezolana, numerada por el SENIAT); un título o número propio
      // encima duplicaría o entraría en conflicto con el de la hoja. El
      // documento arranca directo con los datos de la orden, en el
      // espacio en blanco que el laboratorio configuró para que coincida
      // con su papel (Configuración → Operación).
      y = margin + (tenant.facturaMembreteEspacioSuperior != null ? tenant.facturaMembreteEspacioSuperior : 4.5) * 28.3465;
    }

    // ---- Datos del paciente / del pago, en dos columnas ------------------
    // "Recibo detallado" (opción por laboratorio): si la orden es de un
    // convenio, arriba se nombra el convenio y no se pide/muestra método de
    // pago (todo convenio se maneja a crédito, ver pago.esCredito más
    // abajo) — un método de pago ahí no tendría sentido.
    var esCredito = !!pago.esCredito;
    // Copago: la orden es de un convenio, pero ese convenio en particular
    // tiene copago activado (ver catalog.js -> calcularCopago) — el
    // paciente sí pagó una parte con un método normal, y el resto queda a
    // crédito del convenio. No es lo mismo que "esCredito" a secas (100%
    // crédito, sin ningún pago del paciente): aquí el recibo debe mostrar
    // AMBAS partes, no una sola tarjeta de "saldo a cargo del convenio".
    var tieneCopago = !!pago.tieneCopago;
    doc.setFontSize(9.5);
    var col1 = margin, col2 = pageW / 2 + 12;
    // Mismo criterio que la Factura Clásica (ver pdf-factura-clasica.js):
    // a quién se le factura de verdad, cuando la orden no tiene convenio
    // (ver C.responsableFacturacion en catalog.js) — o bien el paciente
    // pidió explícitamente facturar a un tercero (persona o empresa
    // distinta), o es menor de edad y tiene acudiente registrado; el
    // recibo deja bien claro quién es el responsable — se agrega su
    // nombre y se usa su documento, sin ocultar en ningún momento quién es
    // el paciente real (caso real pedido: "que la factura salga con datos
    // del padre o acudiente y se aclare eso"). No aplica si la orden es de
    // un convenio: ahí quien responde por el pago es el convenio.
    var responsable = order.convenioNombre ? null : C.responsableFacturacion(pac);
    var acudiente = responsable ? responsable.datos : null;
    var left = [
      ["Paciente:", nombrePaciente(pac) + (!acudiente ? "" : responsable.tipo === "tercero" ? " (facturado a un tercero, a solicitud del paciente)" : " (menor de edad — " + (acudiente.parentesco || "Acudiente") + ")")],
      ["Documento:", acudiente ? C.documentoVisible(tenant, acudiente) : (pac ? C.documentoVisible(tenant, pac) : "—")],
      ["Orden N°:", String(order.numeroOrden)]
    ];
    if (acudiente) left.splice(1, 0, [responsable.tipo === "tercero" ? "Facturado a:" : "Acudiente:", acudiente.nombre]);
    if (tenant.reciboConvenioComoCredito && order.convenioNombre) left.unshift(["Convenio:", order.convenioNombre]);
    var right = [
      ["Fecha de Pago:", new Date(pago.fecha || order.fechaOrden).toLocaleDateString("es-CO")]
    ];
    if (!esCredito || tieneCopago) right.push([tieneCopago ? "Método de Pago del Copago:" : "Método de Pago:", C.labelMetodoPago(tenant, pago.metodoPago)]);
    // Solo aplica a laboratorios de Venezuela con la moneda de pago
    // habilitada por orden (ver "Moneda de Pago" en Nueva Orden) — deja
    // registrado en el recibo en qué moneda entregó el dinero el paciente
    // (bolívares/dólares/pesos colombianos), para poder cuadrar caja.
    if (order.monedaPago) right.push(["Moneda de Pago:", C.monedaPagoLabel(order.monedaPago)]);
    if (pago.confirmadoPor) right.push(["Confirmado por:", pago.confirmadoPor]);
    var filasInfo = Math.max(left.length, right.length);
    // El valor de cada fila arranca justo después del ancho REAL de su
    // etiqueta (medido con la misma fuente/tamaño ya aplicados), no a un
    // ancho fijo — con "Método de Pago:" cabía bien en 92pt, pero la
    // etiqueta más larga "Método de Pago del Copago:" (copago) se montaba
    // encima del valor con ese ancho fijo (bug real: mismo patrón ya
    // corregido antes en pdf.js -> dibujarBloqueInformePaciente).
    doc.setFont("helvetica", "bold");
    left.forEach(function (row, i) {
      doc.setTextColor(30, 30, 30); doc.text(row[0], col1, y + i * 15);
      var offset = Math.max(68, doc.getTextWidth(row[0]) + 8);
      doc.setFont("helvetica", "normal"); doc.text(String(row[1]), col1 + offset, y + i * 15, { maxWidth: col2 - col1 - offset - 12 });
      doc.setFont("helvetica", "bold");
    });
    right.forEach(function (row, i) {
      doc.setTextColor(30, 30, 30); doc.text(row[0], col2, y + i * 15);
      var offsetR = doc.getTextWidth(row[0]) + 8;
      doc.setFont("helvetica", "normal"); doc.text(String(row[1]), col2 + offsetR, y + i * 15, { maxWidth: pageW - margin - col2 - offsetR });
      doc.setFont("helvetica", "bold");
    });
    y += filasInfo * 15 + 20;

    // ---- Tabla de exámenes -------------------------------------------
    // La columna "Sección" (a qué área del laboratorio pertenece cada
    // examen) no le sirve de nada a quien recibe el recibo — se reemplaza
    // siempre por el valor de cada examen (cuando se conoce), que sí es lo
    // que alguien esperaría ver desglosado en un recibo de pago.
    // Recargo por pagar con Cashea (Configuración → Operación → "Cashea",
    // solo Venezuela): el valor queda congelado en el propio pago al
    // momento de confirmarlo (pago.casheaRecargoValor/casheaRecargoPorcentaje),
    // no el porcentaje actual configurado en el tenant, para que un cambio
    // posterior no altere un recibo ya emitido. A propósito NUNCA se
    // muestra como línea aparte ("Recargo Cashea") — se reparte DENTRO
    // del precio de cada examen (y de la Cuota Administrativa, si la hay),
    // para que el cliente no vea en ningún lado que el método de pago
    // elegido le subió el precio. El detalle exacto queda disponible solo
    // para el administrador en el Informe Cashea (Cotizador → Informe
    // Cashea / ver pdf-informe-cashea.js).
    var factorCashea = pago.casheaRecargoValor > 0 ? 1 + (pago.casheaRecargoPorcentaje / 100) : 1;
    var hayAlgunPrecio = order.examenes.some(function (ex) { return preciosPorId[ex.examId] != null; }) || order.cuotaAdministrativaIncluida;
    // El desglose por examen debe SUMAR EXACTO al Valor Total de la orden
    // (order.valorCobrar) — nunca imprimir el precio de la Lista de
    // Precios tal cual, porque esa lista pudo cambiar desde que se creó
    // la orden, o el Valor a Cobrar pudo ajustarse a mano (descuento
    // negociado, precio especial). Bug real detectado en un recibo real:
    // la suma de los exámenes listados daba más que el "TOTAL PAGADO" del
    // recibo, porque cada examen mostraba su precio de catálogo actual en
    // vez de lo realmente cobrado. Se calcula un factor de ajuste
    // proporcional (lista-con-Cashea -> valor real de la orden) y se
    // aplica por igual a TODAS las líneas, para que la suma de lo
    // mostrado siempre cuadre exactamente con el total de más abajo.
    var sumaListaConCashea = 0;
    order.examenes.forEach(function (ex) { if (preciosPorId[ex.examId] != null) sumaListaConCashea += preciosPorId[ex.examId] * factorCashea; });
    if (order.cuotaAdministrativaIncluida) sumaListaConCashea += (order.cuotaAdministrativaValor || 0) * factorCashea;
    var factorAjuste = (hayAlgunPrecio && sumaListaConCashea > 0 && order.valorCobrar > 0) ? order.valorCobrar / sumaListaConCashea : 1;
    var factorLinea = factorCashea * factorAjuste;
    // "Exámenes en la Factura" = "familia" (Configuración → Operación):
    // en vez de un renglón por examen, una sola línea por sección/familia
    // (ej. "Química Sanguínea") con la suma de sus exámenes, y debajo el
    // detalle de cuáles incluye — pensado para órdenes con muchos exámenes
    // (perfiles, chequeos completos), donde un renglón por examen hace la
    // tabla demasiado larga.
    var filasExamenes;
    if (tenant.facturaAgrupacion === "familia") {
      var itemsAgrupar = order.examenes.map(function (ex) {
        var precio = preciosPorId[ex.examId];
        return { examId: ex.examId, valor: precio != null ? precio * factorLinea : 0 };
      });
      filasExamenes = C.agruparPorFamilia(itemsAgrupar, tenant).map(function (g) {
        var etiqueta = g.familia + (g.examenes.length ? "\n" + g.examenes.join(", ") : "");
        if (!hayAlgunPrecio) return [etiqueta];
        return [etiqueta, fmtMoneda(g.valor)];
      });
    } else {
      filasExamenes = order.examenes.map(function (ex) {
        var exCat = C.examenEfectivo(ex.examId, tenant);
        var nombre = exCat ? exCat.nombre : ex.examId;
        if (!hayAlgunPrecio) return [nombre];
        var precio = preciosPorId[ex.examId];
        return [nombre, precio != null ? fmtMoneda(precio * factorLinea) : "—"];
      });
    }
    // Solo aparece en laboratorios que definieron un valor de Cuota
    // Administrativa (Configuración → Operación) y la incluyeron en esta
    // orden — se muestra como una línea más de la tabla, con el valor YA
    // congelado en la orden al momento de crearla
    // (order.cuotaAdministrativaValor), no el valor actual del tenant.
    if (order.cuotaAdministrativaIncluida) {
      filasExamenes.push(hayAlgunPrecio ? ["Cuota Administrativa", fmtMoneda((order.cuotaAdministrativaValor || 0) * factorLinea)] : ["Cuota Administrativa"]);
    }
    var tituloColExamen = tenant.facturaAgrupacion === "familia" ? "Sección / Exámenes Incluidos" : "Examen";
    doc.autoTable({
      startY: y, margin: { left: margin, right: margin, bottom: (!conMembrete && tenant.facturaMembreteEspacioInferior) ? (pageH - yPiePaginaLimite + 10) : 20 },
      head: hayAlgunPrecio ? [[tituloColExamen, "Valor"]] : [[tituloColExamen]],
      body: filasExamenes,
      theme: "grid", styles: { fontSize: 9, cellPadding: 6, lineColor: [226, 228, 233], lineWidth: 0.6 },
      headStyles: { fillColor: [247, 248, 250], textColor: 40, fontStyle: "bold" },
      alternateRowStyles: { fillColor: [252, 252, 253] },
      columnStyles: hayAlgunPrecio ? { 1: { halign: "right", cellWidth: 110 } } : {}
    });
    y = doc.lastAutoTable.finalY + 22;

    // ---- Línea de Descuento (solo si esta orden tuvo un descuento
    // aplicado al crearse, en el campo "Descuento" de Nueva Orden — distinto
    // del descuento por Convenio, que ya viene incluido en el precio de
    // cada examen de la tabla de arriba). A propósito SIEMPRE se muestra al
    // paciente, justo lo contrario del recargo de Cashea (ver el comentario
    // de factorCashea más arriba): aquí el objetivo es que quede clarísimo
    // cuánto se le rebajó.
    if (order.descuentoMonto > 0) {
      var etiquetaDescuentoPdf = order.descuentoTipo === "porcentaje"
        ? (order.descuentoValorIngresado || 0) + "%"
        : fmtMoneda(order.descuentoValorIngresado || 0);
      doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.setTextColor(90, 90, 90);
      doc.text("Subtotal: " + fmtMoneda(order.subtotalAntesDescuento || 0) + "   ·   Descuento (" + etiquetaDescuentoPdf + "): −" + fmtMoneda(order.descuentoMonto),
        pageW - margin, y, { align: "right" });
      y += 16;
    }

    // ---- Desglose de IVA (solo si el laboratorio activó "Cobrar IVA" en
    // Configuración → Operación → Impuestos) — siempre sobre el Valor
    // Total de la orden (nunca sobre el abono/saldo): el IVA es del valor
    // de los exámenes, no de cuánto se ha pagado hasta ahora. Nunca se
    // suma como cargo adicional (ver desgloseIva en catalog.js) — solo
    // discrimina el mismo total de siempre en Subtotal + IVA + Total.
    // Para Venezuela, por norma fiscal, el monto SIEMPRE debe verse en
    // bolívares — si hay Moneda Adicional/tasa configurada en Cotizador se
    // convierte automáticamente; si no, se avisa pequeño para que el
    // laboratorio la configure, en vez de mostrar un monto fiscalmente
    // incorrecto sin ningún aviso.
    var esVE = tenant.pais === "VE";
    var desglose = C.desgloseIva(tenant, order.valorCobrar || 0);
    if (desglose.porcentaje > 0) {
      var totalBsIva = esVE ? C.montoEnBolivares(tenant, desglose.total) : null;
      var enBsIva = totalBsIva !== null;
      var fmtParteIva = function (base) {
        return enBsIva ? C.montoEnBolivares(tenant, base).toLocaleString("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " Bs" : fmtMoneda(base);
      };
      doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.setTextColor(90, 90, 90);
      doc.text("Subtotal: " + fmtParteIva(desglose.subtotal) + "   ·   " + C.nombreImpuesto(tenant) + " (" + desglose.porcentaje + "%): " + fmtParteIva(desglose.iva) + "   ·   Total: " + fmtParteIva(desglose.total),
        pageW - margin, y, { align: "right" });
      y += 12;
      if (enBsIva || esVE) {
        doc.setFontSize(7.5); doc.setTextColor(130, 130, 130);
        var notaTasaIva = enBsIva
          ? fmtMoneda(desglose.total) + " " + C.monedaBaseLabel(tenant) + (C.textoTasaCambio(tenant) ? "   ·   " + C.textoTasaCambio(tenant) : "")
          : "Configura tu Tasa de Cambio en Cotizador para mostrar este valor en Bolívares.";
        doc.text(notaTasaIva, pageW - margin, y, { align: "right" });
        y += 14;
      } else {
        y += 6;
      }
    }

    // ---- Tarjeta de total, resaltada -----------------------------------
    // Pagos parciales (abonos): C.totalAbonado() suma TODO lo recibido
    // hasta ahora (order.abonos siempre incluye este mismo pago como su
    // primer o último elemento — ver views-orders.js), y
    // C.saldoPendienteOrden() dice cuánto le sigue debiendo el paciente en
    // efectivo (nunca la parte que quedó a crédito del convenio). Antes
    // este recibo asumía que "abono" siempre era igual al total (no
    // existían los pagos parciales de verdad) — ahora usa los montos
    // reales, para que el cliente vea siempre su saldo exacto.
    var montoAdeudado = C.montoAdeudarPaciente(order);
    var montoAbonado = C.totalAbonado(order);
    var saldo = C.saldoPendienteOrden(order);
    var extraMoneda = C.textoEquivalentesOtrasMonedas(tenant, montoAbonado);
    // El único caso que se queda con la tarjeta sencilla de un solo valor
    // es el crédito 100% al convenio SIN copago (esCredito && !tieneCopago
    // — ahí no hay ningún monto que el paciente haya puesto de su bolsillo
    // para desglosar). Con copago SIEMPRE se desglosa (aunque tieneCopago
    // también marca esCredito=true, porque el resto de la orden sí queda
    // a crédito) — igual que cuando el laboratorio activó "Recibo de Pago
    // detallado", o cuando queda un saldo pendiente por cobrar.
    var mostrarDesglose = tieneCopago || (tenant.reciboConvenioComoCredito && !esCredito) || saldo > 0;
    if (!(esCredito && !tieneCopago) && mostrarDesglose) {
      var cardW3 = 340, cardH3 = 46;
      var cardX3 = pageW - margin - cardW3, cardY3 = y;
      doc.setFillColor(250, 250, 251); doc.setDrawColor(rgb[0], rgb[1], rgb[2]); doc.setLineWidth(1.1);
      doc.roundedRect(cardX3, cardY3, cardW3, cardH3, 6, 6, "FD");
      var colW3 = cardW3 / 3;
      var etiquetas3 = tieneCopago ? ["VALOR TOTAL DE LA ORDEN", "COPAGO DEL PACIENTE", "A CARGO DEL CONVENIO"] : ["VALOR TOTAL", "ABONADO A LA FECHA", "SALDO PENDIENTE"];
      var valores3 = tieneCopago ? [order.valorCobrar, montoAdeudado, pago.valorConvenio || 0] : [order.valorCobrar, montoAbonado, saldo];
      var colores3 = tieneCopago ? [[60, 60, 60], [21, 128, 61], [37, 99, 235]] : [[60, 60, 60], [21, 128, 61], saldo > 0 ? [217, 119, 6] : [21, 128, 61]];
      // Igual que la tarjeta sencilla de abajo: en Venezuela, por norma
      // fiscal, estos montos SIEMPRE deben verse en bolívares cuando hay
      // tasa configurada (ver montoEnBolivares en catalog.js) — si no hay
      // tasa, se dejan en la moneda base como respaldo, igual que siempre.
      var hayBsParaDesglose = esVE && C.montoEnBolivares(tenant, order.valorCobrar || 0) !== null;
      for (var ci = 0; ci < 3; ci++) {
        var cx3 = cardX3 + colW3 * ci + colW3 / 2;
        doc.setFont("helvetica", "bold"); doc.setFontSize(7.5); doc.setTextColor(110, 110, 110);
        doc.text(etiquetas3[ci], cx3, cardY3 + 16, { align: "center" });
        doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.setTextColor(colores3[ci][0], colores3[ci][1], colores3[ci][2]);
        var textoValorCi = hayBsParaDesglose
          ? C.montoEnBolivares(tenant, valores3[ci]).toLocaleString("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " Bs"
          : fmtMoneda(valores3[ci]);
        doc.text(textoValorCi, cx3, cardY3 + 34, { align: "center" });
        if (ci < 2) { doc.setDrawColor(226, 228, 233); doc.line(cardX3 + colW3 * (ci + 1), cardY3 + 6, cardX3 + colW3 * (ci + 1), cardY3 + cardH3 - 6); }
      }
      y = cardY3 + cardH3 + 16;
      if (hayBsParaDesglose) {
        doc.setFont("helvetica", "normal"); doc.setFontSize(7.5); doc.setTextColor(130, 130, 130);
        doc.text("Valor Total en " + C.monedaBaseLabel(tenant) + ": " + fmtMoneda(order.valorCobrar) + (C.textoTasaCambio(tenant) ? "   ·   " + C.textoTasaCambio(tenant) : ""),
          pageW - margin, y, { align: "right" });
        y += 14;
      }
      y += 8;
    } else {
      // Un laboratorio de Venezuela suele tener sus precios cargados en
      // dólares (más estable), pero el paciente sigue pensando en
      // bolívares — así que en este recibo, SOLO para Venezuela, se
      // invierte cuál moneda se ve grande/principal: el bolívar arriba en
      // grande, el dólar abajo como referencia (con la tasa usada) — al
      // revés de cualquier otro país, donde la moneda en la que el
      // laboratorio tiene cargados sus precios sigue siendo la principal.
      var montoPrincipal = esCredito ? order.valorCobrar : montoAbonado;
      var valorBs = esVE ? C.montoEnBolivares(tenant, montoPrincipal) : null;
      var invertirVE = valorBs !== null;
      // Con la tasa de cambio ahora agregada al texto pequeño, esa línea
      // es más larga y puede partirse en dos renglones dentro del ancho
      // de la tarjeta (220pt) — se le da más alto a la tarjeta en ese
      // caso para que el segundo renglón no se salga del recuadro.
      var cardW = 220, cardH = invertirVE ? 62 : (extraMoneda ? 54 : 40);
      var cardX = pageW - margin - cardW, cardY = y;
      doc.setFillColor(250, 250, 251); doc.setDrawColor(rgb[0], rgb[1], rgb[2]); doc.setLineWidth(1.1);
      doc.roundedRect(cardX, cardY, cardW, cardH, 6, 6, "FD");
      doc.setFont("helvetica", "bold"); doc.setFontSize(8.5); doc.setTextColor(110, 110, 110);
      doc.text(esCredito ? "SALDO A CARGO DEL CONVENIO" : "TOTAL PAGADO", cardX + 14, cardY + 17);
      doc.setFont("helvetica", "bold"); doc.setFontSize(15); doc.setTextColor(rgb[0], rgb[1], rgb[2]);
      doc.text(invertirVE ? (valorBs.toLocaleString("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " Bs") : fmtMoneda(montoPrincipal), cardX + cardW - 14, cardY + 30, { align: "right" });
      var textoChico = invertirVE ? (fmtMoneda(montoPrincipal) + " " + C.monedaBaseLabel(tenant) + (C.textoTasaCambio(tenant) ? " · " + C.textoTasaCambio(tenant) : "")) : extraMoneda;
      if (textoChico) {
        doc.setFont("helvetica", "normal"); doc.setFontSize(7.5); doc.setTextColor(120, 120, 120);
        doc.text(textoChico, cardX + cardW - 14, cardY + 44, { align: "right", maxWidth: cardW - 28 });
      }
      y = cardY + cardH + 24;
    }

    // ---- Historial de abonos ---------------------------------------------
    // Solo aparece cuando de verdad hay algo que contar — más de un abono
    // registrado, o un saldo que todavía queda pendiente — para que un
    // recibo de pago normal (pagado completo, de una sola vez) se vea
    // exactamente igual que siempre, sin una tabla de más. Esto es lo que
    // hace "fácil de entender" un pago en cuotas: el cliente ve, fecha por
    // fecha, cuánto ha ido pagando y cuánto le falta.
    var abonos = order.abonos || [];
    if (abonos.length && (abonos.length > 1 || saldo > 0)) {
      doc.setFont("helvetica", "bold"); doc.setFontSize(9.5); doc.setTextColor(30, 30, 30);
      doc.text("Historial de Abonos", margin, y);
      y += 8;
      doc.autoTable({
        startY: y, margin: { left: margin, right: margin, bottom: (!conMembrete && tenant.facturaMembreteEspacioInferior) ? (pageH - yPiePaginaLimite + 10) : 20 },
        head: [["Fecha", "Monto Abonado", "Método de Pago"]],
        body: abonos.map(function (a) { return [new Date(a.fecha).toLocaleDateString("es-CO"), fmtMoneda(a.monto), C.labelMetodoPago(tenant, a.metodoPago)]; }),
        theme: "grid", styles: { fontSize: 8.5, cellPadding: 5 },
        headStyles: { fillColor: [247, 248, 250], textColor: 40, fontStyle: "bold" },
        columnStyles: { 1: { halign: "right" } }
      });
      y = doc.lastAutoTable.finalY + 14;
    }

    // ---- Consulta de resultados en línea (Página Web real del laboratorio,
    // ver "Página Web" en Configuración) — solo aparece si esta orden
    // generó código (tenant.paginaWeb.activo al momento de crearla, ver
    // views-orders.js). Recuadro grande, con QR y el código en letras
    // grandes — igual de "premium" que el documento aparte de Código de
    // Consulta (ver pdf-codigo-consulta.js), para que el laboratorio ya no
    // tenga que imprimir/enviar dos documentos distintos: con este recibo
    // solo, el paciente ya tiene todo lo que necesita para ver sus
    // resultados él mismo, sin llamar.
    if (order.codigoConsulta) {
      var externaSitio = tenant.paginaWeb && tenant.paginaWeb.urlExterna ? tenant.paginaWeb.urlExterna.trim() : "";
      var dominioSitio = tenant.paginaWeb && tenant.paginaWeb.dominio ? tenant.paginaWeb.dominio.trim().replace(/^https?:\/\//, "").replace(/\/$/, "") : "";
      var urlSitio = externaSitio ? externaSitio.replace(/^https?:\/\//i, "") : (dominioSitio ? dominioSitio : "bioauditoria.com/biosoft/sitio-web.html?t=" + tenant.id);
      var urlCompleta = "https://" + urlSitio;
      var qrLado = 76;
      var cardRW = pageW - margin * 2, cardRH = 112, cardRX = margin, cardRY = y;
      doc.setFillColor(255, 251, 243); doc.setDrawColor(rgb[0], rgb[1], rgb[2]); doc.setLineWidth(1.4);
      doc.roundedRect(cardRX, cardRY, cardRW, cardRH, 10, 10, "FD");

      var anchoTexto = cardRW - qrLado - 56;
      doc.setFont("helvetica", "bold"); doc.setFontSize(11); doc.setTextColor(rgb[0], rgb[1], rgb[2]);
      doc.text("🔐 CONSULTA TUS RESULTADOS EN LÍNEA", cardRX + 16, cardRY + 20);
      doc.setFont("helvetica", "normal"); doc.setFontSize(7.5); doc.setTextColor(100, 100, 100);
      doc.text("Escanea el código QR, o ingresa a " + urlSitio + " con tu documento y este código:", cardRX + 16, cardRY + 33, { maxWidth: anchoTexto });

      // Caja del código, en letras grandes y espaciadas (mismo lenguaje
      // visual que el documento aparte de Código de Consulta).
      var codigo = String(order.codigoConsulta);
      var codBoxW = anchoTexto, codBoxH = 36, codBoxX = cardRX + 16, codBoxY = cardRY + 42;
      doc.setFillColor(255, 255, 255); doc.setDrawColor(rgb[0], rgb[1], rgb[2]); doc.setLineWidth(1);
      doc.roundedRect(codBoxX, codBoxY, codBoxW, codBoxH, 7, 7, "FD");
      doc.setFont("helvetica", "bold"); doc.setFontSize(19); doc.setTextColor(rgb[0], rgb[1], rgb[2]);
      doc.text(codigo.split("").join(" "), codBoxX + codBoxW / 2, codBoxY + codBoxH / 2 + 6, { align: "center" });

      doc.setFont("helvetica", "normal"); doc.setFontSize(7.5); doc.setTextColor(100, 100, 100);
      doc.text("Documento: " + (pac ? pac.numeroDocumento : "—") + "   ·   Disponible apenas tu laboratorio valide tus resultados.",
        codBoxX, cardRY + cardRH - 14, { maxWidth: anchoTexto });

      var qrDataUrl = buildQrDataUrl(urlCompleta, 200);
      var qrX = cardRX + cardRW - qrLado - 16, qrY = cardRY + (cardRH - qrLado) / 2;
      if (qrDataUrl) {
        doc.addImage(qrDataUrl, "PNG", qrX, qrY, qrLado, qrLado);
        doc.setDrawColor(226, 232, 240); doc.setLineWidth(0.8);
        doc.rect(qrX - 2, qrY - 2, qrLado + 4, qrLado + 4);
      }
      y = cardRY + cardRH + 20;
    }

    // ---- Insignia de estado ---------------------------------------------
    // Nunca uses ✓/★/≈ ni ningún carácter fuera de WinAnsi dentro de
    // doc.text()/autoTable — las fuentes base de jsPDF (Helvetica) no las
    // soportan y el texto sale corrupto (ver el mismo problema ya
    // corregido con "≈" en catalog.js). El círculo relleno de abajo hace
    // el mismo trabajo visual de "insignia" sin depender de ningún glifo.
    // Un cargo a convenio (crédito) usa tono azul en vez de verde, y un
    // abono con saldo pendiente usa naranja — ninguno de los dos fue un
    // pago completo recibido, así que la insignia no debe leerse como tal.
    doc.setFont("helvetica", "bold"); doc.setFontSize(9.5);
    var badgeTxt = saldo > 0
      ? (tieneCopago ? "ABONO DEL COPAGO REGISTRADO — SALDO PENDIENTE" : "ABONO REGISTRADO — SALDO PENDIENTE")
      : tieneCopago ? "COPAGO CONFIRMADO — RESTO A CRÉDITO DEL CONVENIO"
      : esCredito ? "CARGO A CONVENIO — CRÉDITO"
      : "PAGO CONFIRMADO";
    var badgeColor = saldo > 0 ? [217, 119, 6] : esCredito ? [37, 99, 235] : [11, 138, 74];
    var badgeFill = saldo > 0 ? [253, 237, 213] : esCredito ? [224, 234, 250] : [224, 246, 234];
    var badgeW = doc.getTextWidth(badgeTxt) + 40, badgeH = 20;
    doc.setFillColor(badgeFill[0], badgeFill[1], badgeFill[2]); doc.setDrawColor(badgeColor[0], badgeColor[1], badgeColor[2]); doc.setLineWidth(0.8);
    doc.roundedRect(margin, y, badgeW, badgeH, badgeH / 2, badgeH / 2, "FD");
    doc.setFillColor(badgeColor[0], badgeColor[1], badgeColor[2]);
    doc.circle(margin + 16, y + badgeH / 2, 3, "F");
    doc.setTextColor(badgeColor[0], badgeColor[1], badgeColor[2]);
    doc.text(badgeTxt, margin + 26, y + 13.5);
    y += badgeH + 22;

    // ---- Nota legal y pie de página -------------------------------------
    doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.setTextColor(100, 100, 100);
    doc.text(saldo > 0
      ? "Este recibo certifica el abono recibido a la fecha; queda un saldo pendiente de " + fmtMoneda(saldo) + " por esta orden. Conserva este documento para cualquier reclamación relacionada."
      : tieneCopago
      ? "Este recibo certifica la recepción del copago del paciente; el saldo restante queda a cargo del convenio indicado arriba, a crédito. Conserva este documento para cualquier reclamación relacionada."
      : esCredito
      ? "Este documento certifica el cargo a crédito de los exámenes de esta orden en la cuenta del convenio indicado arriba. Conserva este documento para cualquier reclamación relacionada."
      : "Este recibo certifica la recepción del pago correspondiente a los exámenes de esta orden. Conserva este documento para cualquier reclamación relacionada con tu compra.", margin, y, { maxWidth: pageW - margin * 2 });

    doc.setFontSize(7.5); doc.setTextColor(150, 150, 150);
    doc.text("Documento generado electrónicamente por BIOsoft — " + new Date().toLocaleString("es-CO") + ".", margin, yPiePaginaLimite);

    return new Uint8Array(doc.output("arraybuffer"));
  }

  global.BIO_PDF_RECIBO_ORDEN = { buildReciboOrdenPDF: buildReciboOrdenPDF, numeroRecibo: numeroRecibo, fmtMoneda: fmtMoneda, METODO_PAGO_LABEL: METODO_PAGO_LABEL };
})(window);
