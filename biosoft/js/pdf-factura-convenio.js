/* BIOsoft — Factura consolidada de un CONVENIO (empresa aliada, EPS, etc.):
   una sola factura que agrupa VARIAS órdenes de ese convenio en un periodo
   (una línea por orden), en vez de una factura por cada orden suelta — así
   un laboratorio puede facturarle de una vez a su convenio todo lo
   pendiente del mes, igual que hacen los laboratorios de referencia
   grandes. Reutiliza la misma organización visual de pdf-factura-clasica.js
   (Factura Estilo Clásico), adaptada para un cliente que es un CONVENIO
   (no un paciente) y VARIAS órdenes (no una sola) — ver
   abrirFacturarConvenio en views-cotizador.js, que es quien arma el
   objeto "factura" y llama a este archivo.

   OJO: mismo criterio que pdf-factura-clasica.js — esto reproduce la
   organización visual de una factura de venta tradicional, pero nunca
   inventa un número de autorización de imprenta ni ninguna otra
   credencial fiscal que BIOsoft no tiene forma de verificar. El "N° de
   Control" es solo el consecutivo interno de BIOsoft
   (S.facturacion.nextNumeroFactura, el mismo contador que ya comparten
   la Factura Clásica y la FV Borrador) — cada laboratorio sigue siendo
   responsable de cumplir la normativa fiscal de su país. */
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

  /* factura: { numero, fecha (ISO), convenioNombre, documentoCliente,
     direccionCliente, telefonoCliente, desde, hasta (ISO, rango facturado),
     filas: [{codigo (N° de orden), descripcion, precio, cantidad}],
     descuento, impuesto, porcentajeIva, nombreImpuesto, observaciones }.
     Las filas ya traen precio/cantidad EDITADOS por quien generó la
     factura (ver abrirFacturarConvenio en views-cotizador.js) — este
     archivo solo calcula importe = precio*cantidad y los totales. Sin
     "abono"/"saldo" (a diferencia de la Factura Clásica de una orden): el
     pago de una factura de convenio se sigue registrando aparte, en
     "Registrar Pago del Convenio" — mezclar los dos conceptos en el mismo
     documento confundiría cuánto se le cobró al convenio con cuánto ya
     pagó. */
  function buildFacturaConvenioPDF(tenant, factura) {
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

    // ---- Encabezado: igual que la Factura Clásica de una orden (logo,
    // nombre, RIF/NIT, N° de Factura) — ver esa misma nota ahí sobre
    // "Incluir el membrete en la Factura/Recibo" y el papel pre-numerado. --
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

    // ---- Datos del CONVENIO (no de un paciente) + periodo facturado -------
    var col1 = margin, col2 = pageW / 2 + 10;
    var left = [
      ["Facturar a:", factura.convenioNombre || "—"],
      ["Documento/NIT:", factura.documentoCliente || "—"],
      ["Dirección:", factura.direccionCliente || "—"]
    ];
    var right = [
      ["Fecha:", fmtFecha(factura.fecha)],
      ["Periodo Facturado:", fmtFecha(factura.desde) + " – " + fmtFecha(factura.hasta)],
      ["N° de Órdenes:", String(factura.filas.length)],
      ["Teléfono:", factura.telefonoCliente || "—"]
    ];
    // El nombre de un convenio/empresa aliada puede ser bastante largo
    // (ej. "JACKSON DANIEL DEPABLOS NIETO/LABORATORIO CLINICO BIOCLINIC")
    // y partirse en 2 o más líneas — si cada fila avanza un alto FIJO
    // (como hace pdf-factura-clasica.js con los datos, siempre más
    // cortos, de un solo paciente), la fila de abajo ("Documento/NIT")
    // queda montada encima del segundo renglón del nombre (bug real
    // visto al probar con un convenio de nombre largo). Aquí cada fila
    // avanza lo que de verdad ocupó su valor (1 línea o varias), nunca un
    // alto fijo — como el bloque de datos de paciente/orden de pdf.js.
    doc.setFontSize(9);
    function imprimirColumna(filasCol, xEtiqueta, xValorMin, anchoDisponible) {
      var yCol = y;
      filasCol.forEach(function (row) {
        doc.setFont("helvetica", "bold"); doc.setTextColor(30, 30, 30);
        doc.text(row[0], xEtiqueta, yCol);
        var offset = Math.max(xValorMin, doc.getTextWidth(row[0]) + 8);
        doc.setFont("helvetica", "normal");
        var lineas = doc.splitTextToSize(String(row[1]), anchoDisponible - offset);
        doc.text(lineas, xEtiqueta + offset, yCol);
        yCol += Math.max(14, lineas.length * 11);
      });
      return yCol;
    }
    var yFinLeft = imprimirColumna(left, col1, 72, col2 - col1 - 12);
    var yFinRight = imprimirColumna(right, col2, 0, pageW - margin - col2);
    y = Math.max(yFinLeft, yFinRight) + 10;

    // ---- Tabla N° DE ORDEN / DESCRIPCIÓN / PRECIO / CANT. / IMPORTE ------
    // Una línea por orden (no por examen): la factura consolida el valor
    // total de cada orden, para que no quede larguísima con laboratorios
    // que facturan decenas de órdenes a un mismo convenio de una sola vez.
    var filas = factura.filas.map(function (f) {
      var importe = (f.precio || 0) * (f.cantidad || 0);
      return { codigo: f.codigo, descripcion: f.descripcion, precio: f.precio, cantidad: f.cantidad, importe: importe };
    });
    doc.autoTable({
      startY: y, margin: { left: margin, right: margin, bottom: (!conMembrete && tenant.facturaMembreteEspacioInferior) ? (pageH - yPiePaginaLimite + 10) : 20 },
      head: [["N° Orden", "Descripción", "Precio", "Cant.", "Importe"]],
      body: filas.map(function (f) { return [f.codigo || "—", f.descripcion, fmtMoneda(f.precio), String(f.cantidad), fmtMoneda(f.importe)]; }),
      theme: "grid", styles: { font: "helvetica", fontSize: 8.5, cellPadding: 5 },
      headStyles: { fillColor: [240, 244, 247], textColor: 40, fontStyle: "bold" },
      columnStyles: { 0: { cellWidth: 60 }, 2: { halign: "right", cellWidth: 70 }, 3: { halign: "center", cellWidth: 40 }, 4: { halign: "right", cellWidth: 75 } }
    });
    y = doc.lastAutoTable.finalY + 18;

    // ---- Tira de totales: Subtotal / Descuento / Impuesto / Total a Pagar.
    // Sin Abono/Saldo (a diferencia de la Factura Clásica de una orden): el
    // pago de esta factura se registra aparte en "Registrar Pago del
    // Convenio", para no mezclar en un mismo documento cuánto se facturó
    // con cuánto ya se ha pagado hasta ahora.
    var subtotal = filas.reduce(function (a, f) { return a + f.importe; }, 0);
    var descuento = factura.descuento || 0;
    var impuesto = factura.impuesto || 0;
    var totalPagar = Math.max(0, subtotal - descuento + impuesto);
    var etiquetas = ["Subtotal", "Descuento", factura.porcentajeIva ? (factura.nombreImpuesto || "IVA") + " (" + factura.porcentajeIva + "%)" : "Impuesto", "Total a Pagar"];
    var valores = [subtotal, descuento, impuesto, totalPagar];
    var wTotales = pageW - margin * 2, colW = wTotales / etiquetas.length, hTotales = 34;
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
    y += Math.max(14, lineasObs.length * 11) + 20;

    // ---- Firma y N° de Control ---------------------------------------------
    doc.setDrawColor(160, 160, 160); doc.setLineWidth(0.7);
    doc.line(margin, y, margin + 180, y);
    doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(90, 90, 90);
    doc.text("Firma y sello", margin, y + 12);

    if (conMembrete) {
      doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.setTextColor(60, 60, 60);
      doc.text("N° DE CONTROL " + String(factura.numero).padStart(8, "0"), pageW - margin, y - 4, { align: "right" });
    }

    doc.setFont("helvetica", "normal"); doc.setFontSize(7); doc.setTextColor(140, 140, 140);
    doc.text("Documento generado electrónicamente por BIOsoft — " + new Date().toLocaleString("es-CO") + ". Sin tachaduras ni enmiendas.", margin, yPiePaginaLimite, { maxWidth: pageW - margin * 2 });

    return new Uint8Array(doc.output("arraybuffer"));
  }

  global.BIO_PDF_FACTURA_CONVENIO = { buildFacturaConvenioPDF: buildFacturaConvenioPDF };
})(window);
