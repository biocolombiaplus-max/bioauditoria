/* BIOsoft — "Factura Estilo Clásico": un segundo formato de Recibo de
   Pago, opcional (tenant.formatoFactura === "clasica", ver Configuración
   → Operación), pensado para laboratorios que quieren un documento con la
   organización de una factura de venta tradicional — código, descripción,
   precio, cantidad e importe por examen, más Subtotal/Descuento/Impuesto/
   Total/Abono/Saldo y un N° de Factura consecutivo — en vez del Recibo de
   Pago normal de BIOsoft (pdf-recibo-orden.js).

   OJO: esto reproduce la ORGANIZACIÓN VISUAL de una factura de "Forma
   Libre" venezolana (RIF, N° de Factura, N° de Control), pero con los
   datos reales del laboratorio que la genera — nunca inventa un número de
   autorización de imprenta ni ninguna otra credencial fiscal que BIOsoft
   no tiene forma de verificar. El "N° de Control" que se ve aquí es solo
   el consecutivo interno de BIOsoft (S.facturacion.nextNumeroFactura),
   igual que ya usa el módulo de Facturación y RIPS de Colombia — cada
   laboratorio sigue siendo responsable de cumplir la normativa fiscal de
   su país para que este documento tenga validez tributaria. */
(function (global) {
  "use strict";
  var C = BIO_CATALOG;

  function hexToRgb(hex) {
    hex = (hex || "#f97316").replace("#", "");
    return [parseInt(hex.substring(0, 2), 16), parseInt(hex.substring(2, 4), 16), parseInt(hex.substring(4, 6), 16)];
  }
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
  function fmtFecha(iso) { return new Date(iso).toLocaleDateString("es-CO", { day: "2-digit", month: "2-digit", year: "numeric" }); }
  // Mismo generador de QR que pdf-recibo-orden.js/pdf-codigo-consulta.js
  // (duplicado a propósito — cada PDF de BIOsoft vive independiente, sin
  // depender de que otro archivo haya cargado antes).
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
  function nombrePaciente(pac) {
    if (!pac) return "—";
    return window.BIO_UI ? window.BIO_UI.nombreCompleto(pac) : [pac.primerNombre, pac.segundoNombre, pac.primerApellido, pac.segundoApellido].filter(Boolean).join(" ");
  }

  /* factura: { numero, fecha (ISO), filas: [{codigo, descripcion, precio,
     cantidad}], descuento, impuesto, abono, observaciones }. Las mismas
     filas ya traen precio y cantidad EDITADOS por quien generó la
     factura (ver abrirEditorFacturaClasica en views-orders.js) — este
     archivo solo calcula importe = precio*cantidad y los totales. */
  function buildFacturaClasicaPDF(order, pac, tenant, factura) {
    _tenantMoneda = tenant;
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
    var margin = 40;
    var rgb = hexToRgb(tenant.colorPrimario);
    var rgbNaranja = [217, 119, 6];

    // ---- Encabezado: logo/nombre a la izquierda, RIF + datos + N° de
    // Factura a la derecha, igual que una factura de imprenta tradicional
    // (nombre grande de la empresa a un lado, caja de identificación
    // fiscal y número de documento al otro). Si el laboratorio desactivó
    // "Incluir el membrete en la Factura / Recibo" (Configuración →
    // Operación), se omite TODO este bloque de identidad del laboratorio
    // (logo, nombre, eslogan, RIF, dirección, contacto) Y TAMBIÉN el N°
    // de Factura — pensado para imprimir sobre un papel que ya viene
    // membretado Y PRE-NUMERADO de fábrica (ej. "Forma Libre" venezolana,
    // numerada y controlada por el SENIAT): un N° de Factura propio de
    // BIOsoft ahí duplicaría o entraría en conflicto con el número
    // oficial que ya trae la hoja. El documento arranca directo con los
    // datos del cliente y de la orden, en el espacio en blanco que el
    // laboratorio configuró para que coincida con su papel. ------------
    var y = margin;
    if (conMembrete) {
      var colIzqW = pageW - margin * 2 - 190;
      if (tenant.logoDataUrl) {
        try { doc.addImage(tenant.logoDataUrl, "PNG", margin, y - 4, 50, 50); } catch (e) {}
      }
      var xNombre = margin + (tenant.logoDataUrl ? 62 : 0);
      doc.setFont("helvetica", "bold"); doc.setFontSize(17); doc.setTextColor(rgb[0], rgb[1], rgb[2]);
      var lineasNombre = doc.splitTextToSize(tenant.nombre || "", colIzqW - (tenant.logoDataUrl ? 62 : 0));
      doc.text(lineasNombre, xNombre, y + 14);
      var yNombre = y + 14 + (lineasNombre.length - 1) * 18;
      if (tenant.slogan) {
        doc.setFont("helvetica", "italic"); doc.setFontSize(9); doc.setTextColor(120, 120, 120);
        doc.text(tenant.slogan, xNombre, yNombre + 14);
      }

      var xCajaRif = pageW - margin - 190, wCajaRif = 190;
      doc.setDrawColor(rgb[0], rgb[1], rgb[2]); doc.setLineWidth(1);
      doc.roundedRect(xCajaRif, y - 4, wCajaRif, 20, 3, 3);
      doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.setTextColor(30, 64, 175);
      doc.text(C.documentoTributarioLabel(tenant.pais) + ": " + (tenant.nit || "—"), xCajaRif + wCajaRif / 2, y + 10, { align: "center" });

      doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(90, 90, 90);
      var lineasDireccion = doc.splitTextToSize(tenant.direccion || "", wCajaRif);
      doc.text(lineasDireccion, xCajaRif + wCajaRif, y + 26, { align: "right" });
      var yContacto = y + 26 + lineasDireccion.length * 10;
      var contacto = [tenant.telefonos ? "Telf.: " + tenant.telefonos : "", tenant.email || ""].filter(Boolean).join("  ·  ");
      if (contacto) { doc.text(contacto, xCajaRif + wCajaRif, yContacto, { align: "right" }); yContacto += 10; }

      doc.setFont("helvetica", "bold"); doc.setFontSize(13); doc.setTextColor(rgbNaranja[0], rgbNaranja[1], rgbNaranja[2]);
      doc.text("FACTURA Nº " + String(factura.numero).padStart(6, "0"), xCajaRif + wCajaRif, yContacto + 12, { align: "right" });

      y = Math.max(yNombre + 22, yContacto + 24) + 8;
      doc.setDrawColor(rgb[0], rgb[1], rgb[2]); doc.setLineWidth(1.4);
      doc.line(margin, y, pageW - margin, y);
      y += 18;
    } else {
      y = margin + (tenant.facturaMembreteEspacioSuperior != null ? tenant.facturaMembreteEspacioSuperior : 4.5) * 28.3465;
    }
    // Igual que el espacio superior: sin membrete (papel pre-impreso), el
    // laboratorio puede reservar también un espacio en blanco ABAJO para no
    // pisar un pie de página ya impreso de fábrica (términos, firma, etc.)
    // — el pie que genera BIOsoft ("Documento generado...") se recorre
    // hacia arriba para no invadir esa franja reservada. Con membrete (o
    // sin reserva de espacio) queda a 22pt del borde inferior REAL de la
    // hoja elegida, sea cual sea su tamaño.
    var yPiePaginaLimite = pageH - ((!conMembrete && tenant.facturaMembreteEspacioInferior) ? (margin + tenant.facturaMembreteEspacioInferior * 28.3465) : 22);

    // ---- Datos del cliente / de la orden, en dos columnas ----------------
    var col1 = margin, col2 = pageW / 2 + 10;
    // A quién se le factura de verdad, cuando la orden no tiene convenio
    // (que ya manda sobre cualquier otro dato del cliente) — ver
    // C.responsableFacturacion en catalog.js: o bien el paciente pidió
    // explícitamente facturar a un tercero (persona o empresa distinta),
    // o es menor de edad y tiene acudiente registrado, o se factura al
    // propio paciente. El paciente real sigue viéndose abajo en
    // "Paciente:" en los dos primeros casos, para que quede claro a quién
    // se le hizo el examen.
    var responsable = order.convenioNombre ? null : C.responsableFacturacion(pac);
    var acudiente = responsable ? responsable.datos : null;
    var nombreCliente = order.convenioNombre || (acudiente ? acudiente.nombre : nombrePaciente(pac));
    var left = [
      ["Nombre:", nombreCliente],
      ["Dirección:", (acudiente && acudiente.direccion) || (pac && pac.direccion) || "—"],
      ["Teléfono:", (acudiente && acudiente.telefono) || (pac && (pac.celular || pac.telefono)) || "—"]
    ];
    // La etiqueta de este campo es la del DOCUMENTO PERSONAL del cliente
    // (cédula/DNI/etc.), no la del RIF/NIT de una empresa — por eso no se
    // reutiliza C.documentoTributarioLabel() aquí (esa es para el RIF del
    // laboratorio, en la caja de arriba). Se deja "Cédula/RIF" tal como
    // aparece en el formato clásico venezolano porque un cliente puede
    // identificarse con cualquiera de los dos.
    var right = [
      ["Cédula/RIF:", acudiente ? C.documentoVisible(tenant, acudiente) : (pac ? C.documentoVisible(tenant, pac) : "—")],
      ["Fecha:", fmtFecha(factura.fecha)],
      ["N° de Orden:", String(order.numeroOrden)],
      ["Paciente:", nombrePaciente(pac) + (!acudiente ? "" : responsable.tipo === "tercero" ? " (facturado a un tercero, a solicitud del paciente)" : " (menor de edad — " + (acudiente.parentesco || "Acudiente") + ")")]
    ];
    doc.setFontSize(9);
    var filasInfo = Math.max(left.length, right.length);
    doc.setFont("helvetica", "bold");
    left.forEach(function (row, i) {
      doc.setTextColor(30, 30, 30); doc.text(row[0], col1, y + i * 14);
      var offset = Math.max(60, doc.getTextWidth(row[0]) + 8);
      doc.setFont("helvetica", "normal"); doc.text(String(row[1]), col1 + offset, y + i * 14, { maxWidth: col2 - col1 - offset - 12 });
      doc.setFont("helvetica", "bold");
    });
    right.forEach(function (row, i) {
      doc.setTextColor(30, 30, 30); doc.text(row[0], col2, y + i * 14);
      var offsetR = doc.getTextWidth(row[0]) + 8;
      doc.setFont("helvetica", "normal"); doc.text(String(row[1]), col2 + offsetR, y + i * 14, { maxWidth: pageW - margin - col2 - offsetR });
      doc.setFont("helvetica", "bold");
    });
    y += filasInfo * 14 + 16;

    // ---- Tabla CÓDIGO / DESCRIPCIÓN / PRECIO / CANT. / IMPORTE -----------
    var filas = factura.filas.map(function (f) {
      var importe = (f.precio || 0) * (f.cantidad || 0);
      return { codigo: f.codigo, descripcion: f.descripcion, precio: f.precio, cantidad: f.cantidad, importe: importe };
    });
    doc.autoTable({
      startY: y, margin: { left: margin, right: margin, bottom: (!conMembrete && tenant.facturaMembreteEspacioInferior) ? (pageH - yPiePaginaLimite + 10) : 20 },
      head: [["Código", "Descripción del Examen", "Precio", "Cant.", "Importe"]],
      body: filas.map(function (f) { return [f.codigo || "—", f.descripcion, fmtMoneda(f.precio), String(f.cantidad), fmtMoneda(f.importe)]; }),
      theme: "grid", styles: { font: "helvetica", fontSize: 8.5, cellPadding: 5 },
      headStyles: { fillColor: [240, 244, 247], textColor: 40, fontStyle: "bold" },
      columnStyles: { 0: { cellWidth: 55 }, 2: { halign: "right", cellWidth: 70 }, 3: { halign: "center", cellWidth: 40 }, 4: { halign: "right", cellWidth: 75 } }
    });
    y = doc.lastAutoTable.finalY + 18;

    // ---- Tira de totales: Subtotal / Descuento / Impuesto / Total a
    // Pagar / Abono / Saldo, como una factura de venta tradicional. -------
    var subtotal = filas.reduce(function (a, f) { return a + f.importe; }, 0);
    var descuento = factura.descuento || 0;
    var impuesto = factura.impuesto || 0;
    var totalPagar = Math.max(0, subtotal - descuento + impuesto);
    var abono = factura.abono != null ? factura.abono : totalPagar;
    var saldo = Math.max(0, totalPagar - abono);
    // "IVA (19%)" en vez de "Impuesto" a secas cuando el laboratorio tiene
    // el IVA activado — usa el % que quedó CONGELADO en la propia factura
    // al generarla (factura.porcentajeIva), no el que tenga el tenant hoy,
    // para que una factura ya emitida nunca cambie de rótulo sola si el
    // laboratorio ajusta su % de IVA más adelante.
    var etiquetas = ["Subtotal", "Descuento", factura.porcentajeIva ? (factura.nombreImpuesto || "IVA") + " (" + factura.porcentajeIva + "%)" : "Impuesto", "Total a Pagar", "Abono", "Saldo"];
    var valores = [subtotal, descuento, impuesto, totalPagar, abono, saldo];
    var wTotales = pageW - margin * 2, colW = wTotales / etiquetas.length, hTotales = 34;
    // Venezuela, por norma fiscal: el TOTAL A PAGAR de la factura debe verse
    // en bolívares cuando hay tasa configurada (Cotizador → Lista de
    // Precios) — igual que el Recibo de Pago, que solo convierte su total
    // final (TOTAL PAGADO), nunca cada renglón. Subtotal/Descuento/
    // Impuesto/Abono/Saldo se quedan en la moneda base del laboratorio
    // (la misma de cada examen en la tabla de arriba) — convertirlos
    // TODOS a Bs (como se hacía antes) dejaba una factura con números en
    // dos monedas distintas sin ninguna relación visible entre sí, muy
    // confusa de leer (bug real reportado por un cliente).
    var esVE_FC = tenant.pais === "VE";
    var hayBsFC = esVE_FC && C.montoEnBolivares(tenant, totalPagar) !== null;
    doc.setDrawColor(210, 210, 210); doc.setLineWidth(0.7);
    doc.rect(margin, y, wTotales, hTotales);
    for (var i = 0; i < etiquetas.length; i++) {
      var cx = margin + colW * i;
      if (i > 0) doc.line(cx, y, cx, y + hTotales);
      doc.setFont("helvetica", "normal"); doc.setFontSize(7); doc.setTextColor(120, 120, 120);
      doc.text(etiquetas[i], cx + colW / 2, y + 12, { align: "center" });
      doc.setFont("helvetica", "bold"); doc.setFontSize(9.5);
      doc.setTextColor(i === 3 ? rgb[0] : 30, i === 3 ? rgb[1] : 30, i === 3 ? rgb[2] : 30);
      var textoValorFC = (hayBsFC && i === 3)
        ? C.montoEnBolivares(tenant, valores[i]).toLocaleString("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " Bs"
        : fmtMoneda(valores[i]);
      doc.text(textoValorFC, cx + colW / 2, y + 26, { align: "center" });
    }
    y += hTotales + 14;
    if (hayBsFC) {
      doc.setFont("helvetica", "normal"); doc.setFontSize(7); doc.setTextColor(130, 130, 130);
      doc.text("Total a Pagar en " + C.monedaBaseLabel(tenant) + ": " + fmtMoneda(totalPagar) + (C.textoTasaCambio(tenant) ? "   ·   " + C.textoTasaCambio(tenant) : ""),
        pageW - margin, y, { align: "right" });
      y += 14;
    } else if (esVE_FC) {
      doc.setFont("helvetica", "normal"); doc.setFontSize(7); doc.setTextColor(130, 130, 130);
      doc.text("Configura tu Tasa de Cambio en Cotizador para mostrar este total en Bolívares.", pageW - margin, y, { align: "right" });
      y += 14;
    }
    y += 4;

    // ---- Observaciones ----------------------------------------------------
    doc.setFont("helvetica", "bold"); doc.setFontSize(8); doc.setTextColor(90, 90, 90);
    doc.text("Observaciones:", margin, y);
    doc.setFont("helvetica", "normal"); doc.setTextColor(50, 50, 50);
    var lineasObs = doc.splitTextToSize(factura.observaciones || "—", pageW - margin * 2 - 78);
    doc.text(lineasObs, margin + 78, y);
    y += Math.max(14, lineasObs.length * 11) + 10;

    // ---- Consulta de resultados en línea (solo si esta orden generó
    // código — ver "Página Web" en Configuración) — mismo recuadro premium
    // con QR que ya usa el Recibo de Pago (pdf-recibo-orden.js), para que
    // la Factura se vea igual de "pro" y el paciente no tenga que imprimir
    // un segundo documento aparte solo para consultar sus resultados.
    // Antes esto era una sola línea de texto con un emoji que, en las
    // fuentes base de jsPDF (fuera de WinAnsi), salía corrupto ("Ø=Ý" en
    // vez de "🔐") — bug real reportado por un cliente.
    if (order.codigoConsulta) {
      var externaSitioFC = tenant.paginaWeb && tenant.paginaWeb.urlExterna ? tenant.paginaWeb.urlExterna.trim() : "";
      var dominioSitioFC = tenant.paginaWeb && tenant.paginaWeb.dominio ? tenant.paginaWeb.dominio.trim().replace(/^https?:\/\//, "").replace(/\/$/, "") : "";
      var urlSitioFC = externaSitioFC ? externaSitioFC.replace(/^https?:\/\//i, "") : (dominioSitioFC ? dominioSitioFC : "bioauditoria.com/biosoft/sitio-web.html?t=" + tenant.id);
      var urlCompletaFC = "https://" + urlSitioFC;
      var qrLadoFC = 76;
      var cardRWfc = pageW - margin * 2, cardRHfc = 112, cardRXfc = margin, cardRYfc = y;
      doc.setFillColor(255, 251, 243); doc.setDrawColor(rgb[0], rgb[1], rgb[2]); doc.setLineWidth(1.4);
      doc.roundedRect(cardRXfc, cardRYfc, cardRWfc, cardRHfc, 10, 10, "FD");

      var anchoTextoFC = cardRWfc - qrLadoFC - 56;
      doc.setFont("helvetica", "bold"); doc.setFontSize(11); doc.setTextColor(rgb[0], rgb[1], rgb[2]);
      doc.text("🔐 CONSULTA TUS RESULTADOS EN LÍNEA", cardRXfc + 16, cardRYfc + 20);
      doc.setFont("helvetica", "normal"); doc.setFontSize(7.5); doc.setTextColor(100, 100, 100);
      doc.text("Escanea el código QR, o ingresa a " + urlSitioFC + " con tu documento y este código:", cardRXfc + 16, cardRYfc + 33, { maxWidth: anchoTextoFC });

      var codigoFC = String(order.codigoConsulta);
      var codBoxWfc = anchoTextoFC, codBoxHfc = 36, codBoxXfc = cardRXfc + 16, codBoxYfc = cardRYfc + 42;
      doc.setFillColor(255, 255, 255); doc.setDrawColor(rgb[0], rgb[1], rgb[2]); doc.setLineWidth(1);
      doc.roundedRect(codBoxXfc, codBoxYfc, codBoxWfc, codBoxHfc, 7, 7, "FD");
      doc.setFont("helvetica", "bold"); doc.setFontSize(19); doc.setTextColor(rgb[0], rgb[1], rgb[2]);
      doc.text(codigoFC.split("").join(" "), codBoxXfc + codBoxWfc / 2, codBoxYfc + codBoxHfc / 2 + 6, { align: "center" });

      doc.setFont("helvetica", "normal"); doc.setFontSize(7.5); doc.setTextColor(100, 100, 100);
      doc.text("Documento: " + (pac ? pac.numeroDocumento : "—") + "   ·   Disponible apenas tu laboratorio valide tus resultados.",
        codBoxXfc, cardRYfc + cardRHfc - 14, { maxWidth: anchoTextoFC });

      var qrDataUrlFC = buildQrDataUrl(urlCompletaFC, 200);
      var qrXfc = cardRXfc + cardRWfc - qrLadoFC - 16, qrYfc = cardRYfc + (cardRHfc - qrLadoFC) / 2;
      if (qrDataUrlFC) {
        doc.addImage(qrDataUrlFC, "PNG", qrXfc, qrYfc, qrLadoFC, qrLadoFC);
        doc.setDrawColor(226, 232, 240); doc.setLineWidth(0.8);
        doc.rect(qrXfc - 2, qrYfc - 2, qrLadoFC + 4, qrLadoFC + 4);
      }
      y = cardRYfc + cardRHfc + 20;
    }

    // ---- Firma y N° de Control ---------------------------------------------
    doc.setDrawColor(160, 160, 160); doc.setLineWidth(0.7);
    doc.line(margin, y, margin + 180, y);
    doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(90, 90, 90);
    doc.text("Firma y sello", margin, y + 12);

    // El N° de Control también se omite sin membrete: el papel
    // pre-impreso venezolano ya trae el suyo propio al pie (ver nota del
    // encabezado más arriba) — imprimir otro encima confundiría cuál es
    // el número fiscal válido del documento.
    if (conMembrete) {
      doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.setTextColor(60, 60, 60);
      doc.text("N° DE CONTROL " + String(factura.numero).padStart(8, "0"), pageW - margin, y - 4, { align: "right" });
    }

    doc.setFont("helvetica", "normal"); doc.setFontSize(7); doc.setTextColor(140, 140, 140);
    doc.text("Documento generado electrónicamente por BIOsoft — " + new Date().toLocaleString("es-CO") + ". Sin tachaduras ni enmiendas.", margin, yPiePaginaLimite, { maxWidth: pageW - margin * 2 });

    return new Uint8Array(doc.output("arraybuffer"));
  }

  global.BIO_PDF_FACTURA_CLASICA = { buildFacturaClasicaPDF: buildFacturaClasicaPDF, fmtMoneda: fmtMoneda };
})(window);
