/* BIOsoft — Módulo Contable: PDF profesional de Balance de Comprobación,
   Estado de Resultados y Balance General. Mismo lenguaje visual que
   pdf-cierre-caja.js/pdf-cartera.js (encabezado con logo/RIF, tarjetas de
   totales, tablas con autoTable, pie de página) — documentos de uso
   interno de administración, sin QR de verificación. */
(function (global) {
  "use strict";
  var C = BIO_CATALOG;
  var PAGE_BOTTOM = 730;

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
  function fmtFecha(iso) { return new Date((iso || "").slice(0, 10) + "T12:00:00").toLocaleDateString("es-CO", { day: "2-digit", month: "short", year: "numeric" }); }

  function encabezado(doc, tenant, titulo) {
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
    y += 10;
    return { margin: margin, pageW: pageW, y: y, rgb: rgb };
  }
  function piePagina(doc, margin) {
    var totalPaginas = doc.internal.getNumberOfPages();
    for (var i = 1; i <= totalPaginas; i++) {
      doc.setPage(i);
      doc.setFont("helvetica", "normal"); doc.setFontSize(7); doc.setTextColor(140, 140, 140);
      doc.text("Documento generado electrónicamente por BIOsoft — " + new Date().toLocaleString("es-CO") + ". Uso interno de administración — confírmalo con tu contador antes de una decisión oficial.", margin, 770, { maxWidth: doc.internal.pageSize.getWidth() - margin * 2 });
      doc.text("Página " + i + " de " + totalPaginas, doc.internal.pageSize.getWidth() - margin, 758, { align: "right" });
    }
  }
  function tarjetasTotales(doc, x, y, w, rgb, grupos) {
    var n = grupos.length;
    var gap = 10;
    var chipW = (w - gap * (n - 1)) / n;
    var h = 42;
    grupos.forEach(function (g, i) {
      var cx = x + i * (chipW + gap);
      doc.setFillColor(248, 250, 252); doc.setDrawColor(226, 232, 240); doc.setLineWidth(0.7);
      doc.roundedRect(cx, y, chipW, h, 4, 4, "FD");
      doc.setFont("helvetica", "normal"); doc.setFontSize(7.5); doc.setTextColor(120, 120, 120);
      doc.text(g.label, cx + chipW / 2, y + 15, { align: "center", maxWidth: chipW - 10 });
      doc.setFont("helvetica", "bold"); doc.setFontSize(12.5); doc.setTextColor(g.color ? g.color[0] : rgb[0], g.color ? g.color[1] : rgb[1], g.color ? g.color[2] : rgb[2]);
      doc.text(fmtMoneda(g.total), cx + chipW / 2, y + 33, { align: "center" });
    });
    return y + h;
  }

  // -------------------- BALANCE DE COMPROBACIÓN --------------------
  function buildBalanceComprobacionPDF(tenant, bc, desde, hasta) {
    _tenantMoneda = tenant;
    var jsPDFCtor = window.jspdf ? window.jspdf.jsPDF : window.jsPDF;
    var doc = new jsPDFCtor({ unit: "pt", format: "letter" });
    var ctx = encabezado(doc, tenant, "BALANCE DE COMPROBACIÓN");
    var margin = ctx.margin, pageW = ctx.pageW, y = ctx.y + 14;
    doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(60, 60, 60);
    doc.text("Periodo: " + fmtFecha(desde) + " — " + fmtFecha(hasta), margin, y);
    y += 20;
    if (!bc.filas.length) {
      doc.setFont("helvetica", "normal"); doc.setFontSize(10); doc.setTextColor(120, 120, 120);
      doc.text("No hay movimientos en este periodo.", margin, y);
      piePagina(doc, margin);
      return new Uint8Array(doc.output("arraybuffer"));
    }
    doc.autoTable({
      startY: y, margin: { left: margin, right: margin },
      head: [["Código", "Cuenta", "Saldo Inicial Db", "Saldo Inicial Cr", "Mov. Débito", "Mov. Crédito", "Saldo Final Db", "Saldo Final Cr"]],
      body: bc.filas.map(function (f) {
        return [f.cuenta.codigo, f.cuenta.nombre,
          f.saldoInicial.debito ? fmtMoneda(f.saldoInicial.debito) : "", f.saldoInicial.credito ? fmtMoneda(f.saldoInicial.credito) : "",
          f.movDebito ? fmtMoneda(f.movDebito) : "", f.movCredito ? fmtMoneda(f.movCredito) : "",
          f.saldoFinal.debito ? fmtMoneda(f.saldoFinal.debito) : "", f.saldoFinal.credito ? fmtMoneda(f.saldoFinal.credito) : ""];
      }),
      foot: [["", "Totales", fmtMoneda(bc.totales.siDebito), fmtMoneda(bc.totales.siCredito), fmtMoneda(bc.totales.movDebito), fmtMoneda(bc.totales.movCredito), fmtMoneda(bc.totales.sfDebito), fmtMoneda(bc.totales.sfCredito)]],
      theme: "striped", styles: { fontSize: 7.5, cellPadding: 4 },
      headStyles: { fillColor: [240, 244, 247], textColor: 40, fontStyle: "bold" },
      footStyles: { fillColor: [255, 255, 255], textColor: 20, fontStyle: "bold", lineWidth: 0.5 },
      columnStyles: { 2: { halign: "right" }, 3: { halign: "right" }, 4: { halign: "right" }, 5: { halign: "right" }, 6: { halign: "right" }, 7: { halign: "right" } }
    });
    y = doc.lastAutoTable.finalY + 16;
    doc.setFont("helvetica", "bold"); doc.setFontSize(10.5);
    doc.setTextColor(bc.cuadra ? 11 : 214, bc.cuadra ? 138 : 69, bc.cuadra ? 74 : 69);
    // Sin "✓"/"⚠": no son WinAnsi, las fuentes base de jsPDF los imprimen
    // corruptos (mismo bug ya documentado en pdf-contrato.js).
    doc.text(bc.cuadra ? "El balance cuadra." : "El balance NO cuadra — revisa los asientos manuales.", margin, y);
    piePagina(doc, margin);
    return new Uint8Array(doc.output("arraybuffer"));
  }

  // -------------------- ESTADO DE RESULTADOS --------------------
  function tablaGrupoER(doc, y, margin, pageW, titulo, grupo) {
    if (!grupo.filas.length) return y;
    doc.setFont("helvetica", "bold"); doc.setFontSize(10.5); doc.setTextColor(30, 30, 30);
    doc.text(titulo, margin, y);
    y += 8;
    doc.autoTable({
      startY: y, margin: { left: margin, right: margin },
      head: [["Cuenta", "Valor"]],
      body: grupo.filas.map(function (f) { return [f.cuenta.codigo + " — " + f.cuenta.nombre, fmtMoneda(f.valor)]; }),
      foot: [["Total " + titulo, fmtMoneda(grupo.total)]],
      theme: "grid", styles: { fontSize: 8, cellPadding: 4 },
      headStyles: { fillColor: [240, 244, 247], textColor: 40, fontStyle: "bold" },
      footStyles: { fillColor: [255, 255, 255], textColor: 20, fontStyle: "bold" },
      columnStyles: { 1: { halign: "right" } }
    });
    return doc.lastAutoTable.finalY + 16;
  }
  function buildEstadoResultadosPDF(tenant, er, desde, hasta) {
    _tenantMoneda = tenant;
    var jsPDFCtor = window.jspdf ? window.jspdf.jsPDF : window.jsPDF;
    var doc = new jsPDFCtor({ unit: "pt", format: "letter" });
    var ctx = encabezado(doc, tenant, "ESTADO DE RESULTADOS");
    var margin = ctx.margin, pageW = ctx.pageW, rgb = ctx.rgb, y = ctx.y + 14;
    doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(60, 60, 60);
    doc.text("Periodo: " + fmtFecha(desde) + " — " + fmtFecha(hasta), margin, y);
    y += 20;
    y = tarjetasTotales(doc, margin, y, pageW - margin * 2, rgb, [
      { label: "Ingresos", total: er.ingresos.total, color: [11, 138, 74] },
      { label: "Costos", total: er.costos.total, color: [214, 69, 69] },
      { label: "Gastos", total: er.gastos.total, color: [214, 69, 69] },
      { label: "Utilidad Neta", total: er.utilidadNeta, color: er.utilidadNeta >= 0 ? [11, 138, 74] : [214, 69, 69] }
    ]) + 20;
    if (!er.ingresos.filas.length && !er.costos.filas.length && !er.gastos.filas.length) {
      doc.setFont("helvetica", "normal"); doc.setFontSize(10); doc.setTextColor(120, 120, 120);
      doc.text("No hay movimientos en este periodo.", margin, y);
      piePagina(doc, margin);
      return new Uint8Array(doc.output("arraybuffer"));
    }
    y = tablaGrupoER(doc, y, margin, pageW, "Ingresos", er.ingresos);
    if (y > PAGE_BOTTOM - 80) { doc.addPage(); y = margin; }
    y = tablaGrupoER(doc, y, margin, pageW, "Costos", er.costos);
    if (y > PAGE_BOTTOM - 80) { doc.addPage(); y = margin; }
    y = tablaGrupoER(doc, y, margin, pageW, "Gastos", er.gastos);
    piePagina(doc, margin);
    return new Uint8Array(doc.output("arraybuffer"));
  }

  // -------------------- BALANCE GENERAL --------------------
  function tablaGrupoBG(doc, y, margin, pageW, titulo, grupo) {
    if (!grupo.filas.length) return y;
    doc.setFont("helvetica", "bold"); doc.setFontSize(10.5); doc.setTextColor(30, 30, 30);
    doc.text(titulo, margin, y);
    y += 8;
    doc.autoTable({
      startY: y, margin: { left: margin, right: margin },
      head: [["Cuenta", "Saldo"]],
      body: grupo.filas.map(function (f) { return [f.cuenta.codigo + " — " + f.cuenta.nombre, fmtMoneda(f.valor)]; }),
      foot: [["Total " + titulo, fmtMoneda(grupo.total)]],
      theme: "grid", styles: { fontSize: 8, cellPadding: 4 },
      headStyles: { fillColor: [240, 244, 247], textColor: 40, fontStyle: "bold" },
      footStyles: { fillColor: [255, 255, 255], textColor: 20, fontStyle: "bold" },
      columnStyles: { 1: { halign: "right" } }
    });
    return doc.lastAutoTable.finalY + 16;
  }
  function buildBalanceGeneralPDF(tenant, bg, fechaCorte) {
    _tenantMoneda = tenant;
    var jsPDFCtor = window.jspdf ? window.jspdf.jsPDF : window.jsPDF;
    var doc = new jsPDFCtor({ unit: "pt", format: "letter" });
    var ctx = encabezado(doc, tenant, "BALANCE GENERAL");
    var margin = ctx.margin, pageW = ctx.pageW, rgb = ctx.rgb, y = ctx.y + 14;
    doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(60, 60, 60);
    doc.text("A la fecha de corte: " + fmtFecha(fechaCorte), margin, y);
    y += 20;
    y = tarjetasTotales(doc, margin, y, pageW - margin * 2, rgb, [
      { label: "Total Activo", total: bg.totalActivo },
      { label: "Total Pasivo + Patrimonio", total: bg.totalPasivoPatrimonio },
      { label: "Utilidad del Ejercicio", total: bg.utilidadDelEjercicio, color: bg.utilidadDelEjercicio >= 0 ? [11, 138, 74] : [214, 69, 69] }
    ]) + 20;
    y = tablaGrupoBG(doc, y, margin, pageW, "Activo", bg.activo);
    if (y > PAGE_BOTTOM - 80) { doc.addPage(); y = margin; }
    y = tablaGrupoBG(doc, y, margin, pageW, "Pasivo", bg.pasivo);
    if (y > PAGE_BOTTOM - 80) { doc.addPage(); y = margin; }
    y = tablaGrupoBG(doc, y, margin, pageW, "Patrimonio", bg.patrimonio);
    doc.setFont("helvetica", "bold"); doc.setFontSize(10.5);
    doc.setTextColor(bg.cuadra ? 11 : 214, bg.cuadra ? 138 : 69, bg.cuadra ? 74 : 69);
    doc.text(bg.cuadra ? "El balance cuadra." : "El balance NO cuadra — revisa los asientos manuales.", margin, y + 10);
    piePagina(doc, margin);
    return new Uint8Array(doc.output("arraybuffer"));
  }

  global.BIO_PDF_CONTABILIDAD = {
    buildBalanceComprobacionPDF: buildBalanceComprobacionPDF,
    buildEstadoResultadosPDF: buildEstadoResultadosPDF,
    buildBalanceGeneralPDF: buildBalanceGeneralPDF
  };
})(window);
