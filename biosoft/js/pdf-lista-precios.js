/* BIOsoft — Lista de Precios en PDF: el catálogo de exámenes con su valor,
   ya sea la lista PARTICULAR (precio regular del laboratorio) o la de un
   CONVENIO puntual (ya con su descuento/tarifa especial aplicada) — para
   que el laboratorio la entregue impresa o por WhatsApp a quien la pida
   (un paciente, un médico remitente, el propio convenio), sin tener que
   abrir BIOsoft ni mandar una captura de pantalla. Mismo lenguaje visual
   que los demás reportes administrativos (ver pdf-cierre-caja.js): mismo
   encabezado, mismas tablas con autoTable, mismo pie de página — es un
   documento interno/comercial, no un informe clínico, así que no lleva
   firma digital ni código QR de verificación. */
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

  function encabezado(doc, tenant, titulo, subtitulo) {
    var pageW = doc.internal.pageSize.getWidth();
    var margin = 40;
    var y = margin;
    var rgb = hexToRgb(tenant.colorPrimario);

    if (tenant.logoDataUrl) {
      try { doc.addImage(tenant.logoDataUrl, "PNG", margin, y - 6, 46, 46); } catch (e) {}
    }
    doc.setFont("helvetica", "bold"); doc.setFontSize(15); doc.setTextColor(rgb[0], rgb[1], rgb[2]);
    doc.text(tenant.nombre, margin + (tenant.logoDataUrl ? 56 : 0), y + 10);
    doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.setTextColor(90, 90, 90);
    var metaLines = [C.documentoTributarioLabel(tenant.pais) + " " + (tenant.nit || "—"), (tenant.direccion || "") + (tenant.telefonos ? " · " + tenant.telefonos : "")];
    metaLines.forEach(function (line, i) { doc.text(line, margin + (tenant.logoDataUrl ? 56 : 0), y + 22 + i * 10); });

    doc.setDrawColor(rgb[0], rgb[1], rgb[2]); doc.setLineWidth(2);
    y += 62; doc.line(margin, y, pageW - margin, y); y += 20;

    doc.setFont("helvetica", "bold"); doc.setFontSize(13); doc.setTextColor(20, 20, 20);
    doc.text(titulo, margin, y);
    y += 14;
    if (subtitulo) {
      doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(60, 60, 60);
      doc.text(subtitulo, margin, y, { maxWidth: pageW - margin * 2 });
      y += 10;
    }
    return { margin: margin, pageW: pageW, y: y + 10, rgb: rgb };
  }

  function piePagina(doc, margin) {
    var totalPaginas = doc.internal.getNumberOfPages();
    for (var i = 1; i <= totalPaginas; i++) {
      doc.setPage(i);
      doc.setFont("helvetica", "normal"); doc.setFontSize(7); doc.setTextColor(140, 140, 140);
      doc.text("Documento generado electrónicamente por BIOsoft — " + new Date().toLocaleString("es-CO") + ".", margin, 770);
      doc.text("Página " + i + " de " + totalPaginas, doc.internal.pageSize.getWidth() - margin, 770, { align: "right" });
    }
  }

  /* filas: [{ seccion, nombre, cups, precio }] — ya en el orden en que se
     quieren imprimir (ver wireListaPreciosBotones en views-cotizador.js,
     que las ordena por sección y luego por nombre). "titulo" distingue la
     lista particular de la de un convenio puntual; "subtitulo" explica de
     qué lista se trata (ej. nombre del convenio y su descuento general). */
  function buildListaPreciosPDF(filas, tenant, titulo, subtitulo) {
    _tenantMoneda = tenant;
    var jsPDFCtor = window.jspdf ? window.jspdf.jsPDF : window.jsPDF;
    var doc = new jsPDFCtor({ unit: "pt", format: "letter" });
    var ctx = encabezado(doc, tenant, titulo, subtitulo);
    var margin = ctx.margin, pageW = ctx.pageW, rgb = ctx.rgb, y = ctx.y;

    if (!filas.length) {
      doc.setFont("helvetica", "normal"); doc.setFontSize(10); doc.setTextColor(120, 120, 120);
      doc.text("No hay exámenes con precio definido todavía.", margin, y);
      piePagina(doc, margin);
      return new Uint8Array(doc.output("arraybuffer"));
    }

    var seccionActual = null;
    var body = [];
    filas.forEach(function (f) {
      if (f.seccion !== seccionActual) {
        seccionActual = f.seccion;
        body.push([{ content: f.seccion.toUpperCase(), colSpan: 3, styles: { fillColor: [240, 244, 247], textColor: 40, fontStyle: "bold", fontSize: 8.5 } }]);
      }
      body.push([f.nombre, f.cups || "—", fmtMoneda(f.precio)]);
    });

    doc.autoTable({
      startY: y, margin: { left: margin, right: margin },
      head: [["Examen", "CUPS", "Precio (" + C.monedaBaseLabel(tenant) + ")"]],
      body: body,
      theme: "grid", styles: { fontSize: 8.5, cellPadding: 5 },
      headStyles: { fillColor: [240, 244, 247], textColor: 40, fontStyle: "bold" },
      columnStyles: { 1: { halign: "center", cellWidth: 70 }, 2: { halign: "right", fontStyle: "bold", textColor: rgb, cellWidth: 100 } }
    });

    piePagina(doc, margin);
    return new Uint8Array(doc.output("arraybuffer"));
  }

  global.BIO_PDF_LISTA_PRECIOS = { buildListaPreciosPDF: buildListaPreciosPDF };
})(window);
