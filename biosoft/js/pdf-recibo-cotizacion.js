/* BIOsoft — Recibo de pago para clientes de una cotización de exámenes, con
   la marca del laboratorio (distinto del recibo de pago de la suscripción
   de BIOsoft en pdf-contrato.js, que es de BIO Colombia Plus hacia el
   laboratorio). */
(function (global) {
  "use strict";
  var C = BIO_CATALOG;

  function hexToRgb(hex) {
    hex = (hex || "#f97316").replace("#", "");
    return [parseInt(hex.substring(0, 2), 16), parseInt(hex.substring(2, 4), 16), parseInt(hex.substring(4, 6), 16)];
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
  function numeroRecibo(cotizacion) {
    var fecha = new Date((cotizacion.pago && cotizacion.pago.fecha) || cotizacion.creadoEn);
    return "REC-" + fecha.getFullYear() + "-" + String(cotizacion.id).slice(-6).toUpperCase();
  }

  async function buildReciboCotizacionPDF(cotizacion, tenant) {
    _tenantMoneda = tenant;
    var jsPDFCtor = window.jspdf ? window.jspdf.jsPDF : window.jsPDF;
    var doc = new jsPDFCtor({ unit: "pt", format: "letter" });
    var pageW = doc.internal.pageSize.getWidth();
    var margin = 40;
    var rgb = hexToRgb(tenant.colorPrimario);
    var pago = cotizacion.pago || {};

    // Mismo membrete (logo, nombre, datos de contacto) que el informe de
    // resultados y la cotización — un laboratorio que activa el membrete
    // grande en Configuración lo ve igual en todos sus documentos impresos.
    var y = await window.BIO_PDF.dibujarMembrete(doc, tenant, margin);

    doc.setFont("helvetica", "bold"); doc.setFontSize(14); doc.setTextColor(20, 20, 20);
    doc.text("RECIBO DE PAGO", pageW / 2, y, { align: "center" });
    y += 15;
    doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.setTextColor(rgb[0], rgb[1], rgb[2]);
    doc.text("N° " + numeroRecibo(cotizacion), pageW / 2, y, { align: "center" });
    y += 18;

    doc.setFontSize(9); doc.setTextColor(30, 30, 30); doc.setFont("helvetica", "normal");
    var col1 = margin, col2 = pageW / 2 + 10;
    var fechaPago = new Date(pago.fecha || cotizacion.creadoEn);
    var cliente = cotizacion.cliente || {};
    var left = [
      ["Cliente:", cliente.nombre || "—"]
    ];
    if (cliente.documento) left.push(["Cédula/" + C.documentoTributarioLabel(tenant.pais) + ":", cliente.documento]);
    left.push(["WhatsApp:", cliente.whatsapp || "—"]);
    if (cotizacion.convenio) left.push(["Convenio:", cotizacion.convenio.nombre + " (" + cotizacion.convenio.tipo + ")"]);
    var right = [
      ["Fecha de Pago:", fechaPago.toLocaleDateString("es-CO")],
      ["Método de Pago:", C.labelMetodoPago(tenant, pago.metodoPago)],
      ["Atendido por:", pago.vendedorNombre || "—"]
    ];
    left.forEach(function (row, i) {
      doc.setFont("helvetica", "bold"); doc.text(row[0], col1, y + i * 14);
      doc.setFont("helvetica", "normal"); doc.text(String(row[1]), col1 + 70, y + i * 14);
    });
    right.forEach(function (row, i) {
      doc.setFont("helvetica", "bold"); doc.text(row[0], col2, y + i * 14);
      doc.setFont("helvetica", "normal"); doc.text(String(row[1]), col2 + 90, y + i * 14);
    });
    y += Math.max(left.length, right.length) * 14 + 18;

    doc.autoTable({
      startY: y, margin: { left: margin, right: margin },
      head: [["Examen", "Sección", "Precio"]],
      body: cotizacion.examenes.map(function (ex) { return [ex.nombre, ex.seccionNombre || C.seccionNombre(ex.seccion, tenant) || "", fmtMoneda(ex.precio)]; }),
      theme: "grid", styles: { fontSize: 9, cellPadding: 5 },
      headStyles: { fillColor: [240, 244, 247], textColor: 40, fontStyle: "bold" },
      columnStyles: { 2: { halign: "right" } }
    });
    y = doc.lastAutoTable.finalY + 14;

    var montoPagado = pago.monto != null ? pago.monto : cotizacion.total;
    doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.setTextColor(rgb[0], rgb[1], rgb[2]);
    doc.text("TOTAL PAGADO: " + fmtMoneda(montoPagado), pageW - margin, y, { align: "right" });
    y += 14;
    var extraMoneda = C.textoEquivalentesOtrasMonedas(tenant, montoPagado);
    if (extraMoneda) {
      doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(90, 90, 90);
      doc.text(extraMoneda, pageW - margin, y, { align: "right" });
      y += 14;
    }
    y += 12;

    doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.setTextColor(90, 90, 90);
    doc.text("Este recibo certifica la recepción del pago correspondiente a los exámenes listados. Conserva este documento para cualquier reclamación relacionada con tu compra.", margin, y, { maxWidth: pageW - margin * 2 });

    doc.setFontSize(7); doc.setTextColor(140, 140, 140);
    doc.text("Documento generado electrónicamente por BIOsoft — " + new Date().toLocaleString("es-CO") + ".", margin, 770);

    return new Uint8Array(doc.output("arraybuffer"));
  }

  global.BIO_PDF_RECIBO_COTIZACION = { buildReciboCotizacionPDF: buildReciboCotizacionPDF, numeroRecibo: numeroRecibo, fmtMoneda: fmtMoneda };
})(window);
