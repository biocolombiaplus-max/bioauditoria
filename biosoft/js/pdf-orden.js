/* BIOsoft — Orden de Laboratorio en PDF: documento profesional con los
   datos de la orden y los exámenes solicitados (no los resultados), para
   que el laboratorio pueda imprimirla, descargarla o enviarla por
   WhatsApp/correo al paciente o al médico remitente — ej. como soporte de
   lo que se va a procesar, o para que el paciente la lleve impresa. */
(function (global) {
  "use strict";
  var C = BIO_CATALOG, U = BIO_UI, S = BIO_STORE;

  function hexToRgb(hex) {
    hex = (hex || "#f97316").replace("#", "");
    return [parseInt(hex.substring(0, 2), 16), parseInt(hex.substring(2, 4), 16), parseInt(hex.substring(4, 6), 16)];
  }
  // Con decimales cuando el precio los tiene (típico en dólares) pero sin
  // ",00" de sobra en precios redondos — mismo criterio que el resto de
  // PDFs de BIOsoft (cada uno vive independiente, sin depender de que otro
  // archivo haya cargado antes).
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

  /* order: el objeto de la orden tal cual lo guarda BIOsoft; patient: el
     paciente; tenant: el laboratorio (ya con tenantEfectivoParaSede
     aplicado si corresponde, para que el membrete salga con el logo/
     colores de la sede si así está configurado). Tamaño (página completa o
     media carta) y qué columnas mostrar (Muestra/Tubo, Precio) se eligen
     en Configuración → "Orden de Laboratorio (PDF)" — por defecto sigue
     exactamente igual que siempre: carta completa, con Muestra/Tubo, sin
     Precio. */
  function buildOrdenLaboratorioPDF(order, patient, tenant) {
    _tenantMoneda = tenant;
    var jsPDFCtor = window.jspdf ? window.jspdf.jsPDF : window.jsPDF;
    var mediaCarta = tenant.ordenLaboratorioTamano === "mediacarta";
    // Media carta = la mitad corta de una hoja carta (8.5" x 11"): 5.5" x
    // 8.5" — en puntos (72 por pulgada), 396 x 612.
    var doc = new jsPDFCtor({ unit: "pt", format: mediaCarta ? [396, 612] : "letter" });
    var pageW = doc.internal.pageSize.getWidth();
    var pageH = doc.internal.pageSize.getHeight();
    var margin = mediaCarta ? 26 : 40;
    var y = margin;
    var rgb = hexToRgb(tenant.colorPrimario);
    var mostrarMuestra = tenant.ordenLaboratorioMostrarMuestra !== false;
    var mostrarPrecio = !!tenant.ordenLaboratorioMostrarPrecio;
    var preciosPorExamen = {};
    if (mostrarPrecio) {
      S.cotizador.listPreciosEfectivos(tenant.id, order.sedeId).forEach(function (p) { preciosPorExamen[p.examId] = p.precio; });
    }

    // ---------- Membrete (igual de sencillo que en Hoja de Remisión) ----------
    if (tenant.logoDataUrl) {
      try { doc.addImage(tenant.logoDataUrl, "PNG", margin, y - 6, mediaCarta ? 34 : 46, mediaCarta ? 34 : 46); } catch (e) {}
    }
    doc.setFont("helvetica", "bold"); doc.setFontSize(mediaCarta ? 11 : 14); doc.setTextColor(rgb[0], rgb[1], rgb[2]);
    doc.text(tenant.nombre || "Laboratorio", margin + (tenant.logoDataUrl ? (mediaCarta ? 42 : 56) : 0), y + 8);
    doc.setFont("helvetica", "normal"); doc.setFontSize(mediaCarta ? 6.5 : 8); doc.setTextColor(90, 90, 90);
    var metaLines = [
      C.documentoTributarioLabel(tenant.pais) + " " + (tenant.nit || "—") + (tenant.codigoREPS && tenant.pais === "CO" ? " · Código REPS " + tenant.codigoREPS : ""),
      (tenant.direccion || "") + (tenant.telefonos ? " · " + tenant.telefonos : "")
    ];
    metaLines.forEach(function (line, i) { doc.text(line, margin + (tenant.logoDataUrl ? (mediaCarta ? 42 : 56) : 0), y + 20 + i * 10, { maxWidth: pageW - margin * 2 }); });

    doc.setFont("helvetica", "bold"); doc.setFontSize(mediaCarta ? 7.5 : 9); doc.setTextColor(rgb[0], rgb[1], rgb[2]);
    doc.text("Orden N° " + order.numeroOrden, pageW - margin, y + 8, { align: "right" });
    doc.setFont("helvetica", "normal"); doc.setFontSize(mediaCarta ? 6.5 : 8); doc.setTextColor(90, 90, 90);
    doc.text("Fecha: " + U.fmtFecha(order.fechaOrden), pageW - margin, y + 20, { align: "right" });
    if (tenant.multisede && order.sedeId) doc.text("Sede: " + C.sedeNombre(tenant, order.sedeId), pageW - margin, y + 30, { align: "right" });

    y += mediaCarta ? 46 : 58;
    doc.setDrawColor(rgb[0], rgb[1], rgb[2]); doc.setLineWidth(1.6);
    doc.line(margin, y, pageW - margin, y);
    y += mediaCarta ? 16 : 20;

    doc.setFont("helvetica", "bold"); doc.setFontSize(mediaCarta ? 10.5 : 13); doc.setTextColor(20, 20, 20);
    doc.text("ORDEN DE LABORATORIO", pageW / 2, y, { align: "center" });
    y += mediaCarta ? 18 : 24;

    // ---------- Paciente / Orden ----------
    // A media carta (página angosta) los datos van en UNA sola columna en
    // vez de dos lado a lado — con solo 396pt de ancho, dos columnas
    // dejaban el valor de cada dato casi sin espacio para escribirse
    // (ej. "Médico Remitente" cortado a los pocos caracteres).
    var pac = patient || {};
    var left = [
      ["Paciente:", U.nombreCompleto(pac) || "—"],
      ["Documento:", C.documentoVisible(tenant, pac)],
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
    doc.setFontSize(mediaCarta ? 7.5 : 9);
    var filaH = mediaCarta ? 12 : 14;
    if (mediaCarta) {
      var col1 = margin;
      left.concat(right).forEach(function (row, i) {
        doc.setFont("helvetica", "bold"); doc.setTextColor(20, 20, 20); doc.text(row[0], col1, y + i * filaH);
        doc.setFont("helvetica", "normal"); doc.setTextColor(50, 50, 50); doc.text(String(row[1]), col1 + 68, y + i * filaH, { maxWidth: pageW - margin - col1 - 68 });
      });
      y += (left.length + right.length) * filaH + 12;
    } else {
      var col1b = margin, col2 = pageW / 2 + 10;
      left.forEach(function (row, i) {
        doc.setFont("helvetica", "bold"); doc.setTextColor(20, 20, 20); doc.text(row[0], col1b, y + i * filaH);
        doc.setFont("helvetica", "normal"); doc.setTextColor(50, 50, 50); doc.text(String(row[1]), col1b + 70, y + i * filaH, { maxWidth: col2 - col1b - 80 });
      });
      right.forEach(function (row, i) {
        doc.setFont("helvetica", "bold"); doc.setTextColor(20, 20, 20); doc.text(row[0], col2, y + i * filaH);
        doc.setFont("helvetica", "normal"); doc.setTextColor(50, 50, 50); doc.text(String(row[1]), col2 + 98, y + i * filaH, { maxWidth: pageW - margin - col2 - 98 });
      });
      y += Math.max(left.length, right.length) * filaH + 16;
    }

    // ---------- Tabla de exámenes solicitados ----------
    var head = ["Examen Solicitado", "CUPS", "Sección"];
    if (mostrarMuestra) head.push("Muestra / Tubo");
    if (mostrarPrecio) head.push("Precio");
    var body = (order.examenes || []).map(function (ex) {
      var exCat = C.examenEfectivo(ex.examId, tenant);
      if (!exCat) return null;
      var fila = [exCat.nombre, exCat.cups || "—", C.seccionNombre(exCat.seccion, tenant)];
      if (mostrarMuestra) {
        var tubo = C.tuboInfo(exCat.tubo);
        fila.push((exCat.muestra || "") + (tubo.nombre ? " - " + tubo.nombre : ""));
      }
      if (mostrarPrecio) fila.push(fmtMoneda(preciosPorExamen[ex.examId] || 0));
      return fila;
    }).filter(Boolean);
    doc.autoTable({
      startY: y, margin: { left: margin, right: margin },
      head: [head], body: body, theme: "grid", styles: { fontSize: mediaCarta ? 6.8 : 8.5, cellPadding: mediaCarta ? 3 : 5 },
      headStyles: { fillColor: [240, 244, 247], textColor: 40, fontStyle: "bold" }
    });
    y = doc.lastAutoTable.finalY + (mediaCarta ? 10 : 14);

    if (order.observacionesClinicas) {
      doc.setFont("helvetica", "italic"); doc.setFontSize(mediaCarta ? 6.8 : 8.5); doc.setTextColor(80, 80, 80);
      var obsLines = doc.splitTextToSize("Observaciones Clínicas: " + order.observacionesClinicas, pageW - margin * 2);
      if (y + obsLines.length * 11 > pageH - 92) { doc.addPage(); y = margin; }
      doc.text(obsLines, margin, y);
      y += obsLines.length * 11 + 10;
    }

    doc.setFont("helvetica", "normal"); doc.setFontSize(mediaCarta ? 5.6 : 6.8); doc.setTextColor(140, 140, 140);
    doc.text(
      "Este documento certifica los exámenes solicitados en esta orden — no incluye resultados. Generado electrónicamente por BIOsoft el " + new Date().toLocaleString("es-CO") + ".",
      margin, pageH - (mediaCarta ? 14 : 17), { maxWidth: pageW - margin * 2 }
    );

    return new Uint8Array(doc.output("arraybuffer"));
  }

  global.BIO_PDF_ORDEN = { buildOrdenLaboratorioPDF: buildOrdenLaboratorioPDF };
})(window);
