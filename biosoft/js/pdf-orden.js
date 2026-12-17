/* BIOsoft — Orden de Laboratorio en PDF: documento profesional con los
   datos de la orden y los exámenes solicitados (no los resultados), para
   que el laboratorio pueda imprimirla, descargarla o enviarla por
   WhatsApp/correo al paciente o al médico remitente — ej. como soporte de
   lo que se va a procesar, o para que el paciente la lleve impresa. */
(function (global) {
  "use strict";
  var C = BIO_CATALOG, U = BIO_UI;

  function hexToRgb(hex) {
    hex = (hex || "#f97316").replace("#", "");
    return [parseInt(hex.substring(0, 2), 16), parseInt(hex.substring(2, 4), 16), parseInt(hex.substring(4, 6), 16)];
  }

  /* order: el objeto de la orden tal cual lo guarda BIOsoft; patient: el
     paciente; tenant: el laboratorio (ya con tenantEfectivoParaSede
     aplicado si corresponde, para que el membrete salga con el logo/
     colores de la sede si así está configurado). */
  function buildOrdenLaboratorioPDF(order, patient, tenant) {
    var jsPDFCtor = window.jspdf ? window.jspdf.jsPDF : window.jsPDF;
    var doc = new jsPDFCtor({ unit: "pt", format: "letter" });
    var pageW = doc.internal.pageSize.getWidth();
    var margin = 40;
    var y = margin;
    var rgb = hexToRgb(tenant.colorPrimario);

    // ---------- Membrete (igual de sencillo que en Hoja de Remisión) ----------
    if (tenant.logoDataUrl) {
      try { doc.addImage(tenant.logoDataUrl, "PNG", margin, y - 6, 46, 46); } catch (e) {}
    }
    doc.setFont("helvetica", "bold"); doc.setFontSize(14); doc.setTextColor(rgb[0], rgb[1], rgb[2]);
    doc.text(tenant.nombre || "Laboratorio", margin + (tenant.logoDataUrl ? 56 : 0), y + 8);
    doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(90, 90, 90);
    var metaLines = [
      C.documentoTributarioLabel(tenant.pais) + " " + (tenant.nit || "—") + (tenant.codigoREPS && tenant.pais === "CO" ? " · Código REPS " + tenant.codigoREPS : ""),
      (tenant.direccion || "") + (tenant.telefonos ? " · " + tenant.telefonos : "")
    ];
    metaLines.forEach(function (line, i) { doc.text(line, margin + (tenant.logoDataUrl ? 56 : 0), y + 20 + i * 10); });

    doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.setTextColor(rgb[0], rgb[1], rgb[2]);
    doc.text("Orden N° " + order.numeroOrden, pageW - margin, y + 8, { align: "right" });
    doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(90, 90, 90);
    doc.text("Fecha: " + U.fmtFecha(order.fechaOrden), pageW - margin, y + 20, { align: "right" });
    if (tenant.multisede && order.sedeId) doc.text("Sede: " + C.sedeNombre(tenant, order.sedeId), pageW - margin, y + 30, { align: "right" });

    y += 58;
    doc.setDrawColor(rgb[0], rgb[1], rgb[2]); doc.setLineWidth(1.6);
    doc.line(margin, y, pageW - margin, y);
    y += 20;

    doc.setFont("helvetica", "bold"); doc.setFontSize(13); doc.setTextColor(20, 20, 20);
    doc.text("ORDEN DE LABORATORIO", pageW / 2, y, { align: "center" });
    y += 24;

    // ---------- Paciente / Orden ----------
    var col1 = margin, col2 = pageW / 2 + 10;
    var pac = patient || {};
    var left = [
      ["Paciente:", U.nombreCompleto(pac) || "—"],
      ["Documento:", (pac.tipoDocumento || "") + " " + (pac.numeroDocumento || "")],
      ["Edad / Sexo:", (U.edadTexto(pac) || "—") + " / " + (pac.sexo || "—")],
      ["Teléfono:", pac.celular || pac.telefono || "—"]
    ];
    var right = [
      ["Prioridad:", order.prioridad || "Rutina"],
      ["Médico Remitente:", order.medicoRemitente || "—"],
      ["Procedencia:", order.procedencia || "—"]
    ];
    if (order.convenioNombre) right.push(["Convenio:", order.convenioNombre]);
    if (order.diagnostico) right.push(["Diagnóstico / Motivo:", order.diagnostico]);
    if (tenant.pais === "CO" && order.numAutorizacion) right.push(["N° de Autorización:", order.numAutorizacion]);
    if (order.tomadoPor) right.push(["Tomado por:", order.tomadoPor]);
    doc.setFontSize(9);
    left.forEach(function (row, i) {
      doc.setFont("helvetica", "bold"); doc.setTextColor(20, 20, 20); doc.text(row[0], col1, y + i * 14);
      doc.setFont("helvetica", "normal"); doc.setTextColor(50, 50, 50); doc.text(String(row[1]), col1 + 70, y + i * 14, { maxWidth: col2 - col1 - 80 });
    });
    right.forEach(function (row, i) {
      doc.setFont("helvetica", "bold"); doc.setTextColor(20, 20, 20); doc.text(row[0], col2, y + i * 14);
      doc.setFont("helvetica", "normal"); doc.setTextColor(50, 50, 50); doc.text(String(row[1]), col2 + 98, y + i * 14, { maxWidth: pageW - margin - col2 - 98 });
    });
    y += Math.max(left.length, right.length) * 14 + 16;

    // ---------- Tabla de exámenes solicitados ----------
    var body = (order.examenes || []).map(function (ex) {
      var exCat = C.examenEfectivo(ex.examId, tenant);
      if (!exCat) return null;
      var tubo = C.tuboInfo(exCat.tubo);
      return [exCat.nombre, exCat.cups || "—", C.seccionNombre(exCat.seccion, tenant), (exCat.muestra || "") + (tubo.nombre ? " - " + tubo.nombre : "")];
    }).filter(Boolean);
    doc.autoTable({
      startY: y, margin: { left: margin, right: margin },
      head: [["Examen Solicitado", "CUPS", "Sección", "Muestra / Tubo"]], body: body, theme: "grid", styles: { fontSize: 8.5, cellPadding: 5 },
      headStyles: { fillColor: [240, 244, 247], textColor: 40, fontStyle: "bold" }
    });
    y = doc.lastAutoTable.finalY + 14;

    if (order.observacionesClinicas) {
      doc.setFont("helvetica", "italic"); doc.setFontSize(8.5); doc.setTextColor(80, 80, 80);
      var obsLines = doc.splitTextToSize("Observaciones Clínicas: " + order.observacionesClinicas, pageW - margin * 2);
      if (y + obsLines.length * 11 > 700) { doc.addPage(); y = margin; }
      doc.text(obsLines, margin, y);
      y += obsLines.length * 11 + 10;
    }

    doc.setFont("helvetica", "normal"); doc.setFontSize(6.8); doc.setTextColor(140, 140, 140);
    doc.text(
      "Este documento certifica los exámenes solicitados en esta orden — no incluye resultados. Generado electrónicamente por BIOsoft el " + new Date().toLocaleString("es-CO") + ".",
      margin, 775, { maxWidth: pageW - margin * 2 }
    );

    return new Uint8Array(doc.output("arraybuffer"));
  }

  global.BIO_PDF_ORDEN = { buildOrdenLaboratorioPDF: buildOrdenLaboratorioPDF };
})(window);
