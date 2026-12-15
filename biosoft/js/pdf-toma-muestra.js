/* BIOsoft — Reporte profesional en PDF de Toma de Muestra: quién tomó cada
   muestra en un periodo (ver "Tomado por" al crear/editar una orden en
   views-orders.js) — para que el laboratorio pueda confirmar, día por día,
   quién tomó una muestra determinada, o ver de un vistazo cuántas tomó
   cada persona del equipo. Sigue el mismo lenguaje visual que
   pdf-comisiones-medicos.js (encabezado, tarjetas por persona y detalle). */
(function (global) {
  "use strict";
  var C = BIO_CATALOG;
  var PAGE_BOTTOM = 730;

  function hexToRgb(hex) {
    hex = (hex || "#f97316").replace("#", "");
    return [parseInt(hex.substring(0, 2), 16), parseInt(hex.substring(2, 4), 16), parseInt(hex.substring(4, 6), 16)];
  }
  function fmtFecha(iso) { return new Date(iso).toLocaleDateString("es-CO", { day: "2-digit", month: "short", year: "numeric" }); }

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
      doc.text("Documento generado electrónicamente por BIOsoft — " + new Date().toLocaleString("es-CO") + ".", margin, 770);
      doc.text("Página " + i + " de " + totalPaginas, doc.internal.pageSize.getWidth() - margin, 770, { align: "right" });
    }
  }

  /* Una tarjeta compacta por persona, con cuántas muestras tomó en el
     periodo — el primer vistazo de "quién tomó cuántas" antes de entrar
     al detalle día por día. */
  function tarjetaPersona(doc, x, y, w, rgb, nombre, numMuestras) {
    var h = 32;
    doc.setFillColor(248, 250, 252); doc.setDrawColor(226, 232, 240); doc.setLineWidth(0.7);
    doc.roundedRect(x, y, w, h, 4, 4, "FD");
    doc.setFont("helvetica", "bold"); doc.setFontSize(10.5); doc.setTextColor(30, 30, 30);
    doc.text(nombre, x + 12, y + 20);
    doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.setTextColor(rgb[0], rgb[1], rgb[2]);
    doc.text(numMuestras + " muestra" + (numMuestras === 1 ? "" : "s"), x + w - 12, y + 20, { align: "right" });
    return y + h;
  }

  function tablaMuestras(doc, y, margin, pageW, filasPersona, conSede) {
    var head = conSede ? ["Fecha", "N° Orden", "Paciente", "Documento", "Sede"] : ["Fecha", "N° Orden", "Paciente", "Documento"];
    doc.autoTable({
      startY: y, margin: { left: margin, right: margin },
      head: [head],
      body: filasPersona.map(function (f) {
        var fila = [fmtFecha(f.fecha), f.numeroOrden, f.paciente, f.documento || "—"];
        if (conSede) fila.push(f.sedeNombre || "—");
        return fila;
      }),
      theme: "striped", styles: { fontSize: 8, cellPadding: 4 },
      headStyles: { fillColor: [240, 244, 247], textColor: 40, fontStyle: "bold" }
    });
    return doc.lastAutoTable.finalY + 20;
  }

  /* filas: [{ numeroOrden, fecha (ISO), paciente, documento, tomadoPorId,
     tomadoPorNombre, sedeNombre (opcional) }]. usuarioNombreFiltro
     (opcional): si el reporte ya viene filtrado a una sola persona, se
     muestra en el título. conSede: true si el laboratorio es Multisede
     (agrega la columna Sede al detalle). */
  function buildTomaMuestraPDF(filas, tenant, desde, hasta, usuarioNombreFiltro, conSede) {
    var jsPDFCtor = window.jspdf ? window.jspdf.jsPDF : window.jsPDF;
    var doc = new jsPDFCtor({ unit: "pt", format: "letter" });
    var ctx = encabezado(doc, tenant, "INFORME DE TOMA DE MUESTRA" + (usuarioNombreFiltro ? " — " + usuarioNombreFiltro.toUpperCase() : ""));
    var margin = ctx.margin, pageW = ctx.pageW, rgb = ctx.rgb, y = ctx.y + 14;

    doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(60, 60, 60);
    doc.text("Periodo: " + fmtFecha(desde) + " — " + fmtFecha(hasta) + "   ·   Según quién quedó registrado como \"Tomado por\" en cada orden", margin, y, { maxWidth: pageW - margin * 2 });
    y += 24;

    if (!filas.length) {
      doc.setFont("helvetica", "normal"); doc.setFontSize(10); doc.setTextColor(120, 120, 120);
      doc.text("No hay órdenes con \"Tomado por\" registrado en este periodo.", margin, y);
      piePagina(doc, margin);
      return new Uint8Array(doc.output("arraybuffer"));
    }

    var porPersona = {};
    var ordenPersonas = [];
    // A quien no se le registró "Tomado por" queda agrupado aparte, al
    // final, para no perder esas órdenes del reporte ni mezclarlas con
    // quien sí quedó identificado.
    var SIN_ESPECIFICAR = "__sin_especificar__";
    filas.forEach(function (f) {
      var clave = f.tomadoPorId || SIN_ESPECIFICAR;
      if (!porPersona[clave]) { porPersona[clave] = []; ordenPersonas.push(clave); }
      porPersona[clave].push(f);
    });
    ordenPersonas.sort(function (a, b) {
      if (a === SIN_ESPECIFICAR) return 1;
      if (b === SIN_ESPECIFICAR) return -1;
      return (porPersona[a][0].tomadoPorNombre || "").localeCompare(porPersona[b][0].tomadoPorNombre || "");
    });

    doc.setFont("helvetica", "bold"); doc.setFontSize(11.5); doc.setTextColor(rgb[0], rgb[1], rgb[2]);
    doc.text("TOTAL DE MUESTRAS EN EL PERIODO: " + filas.length, pageW - margin, y, { align: "right" });
    y += 22;

    ordenPersonas.forEach(function (clave) {
      var filasPersona = porPersona[clave];
      var nombre = clave === SIN_ESPECIFICAR ? "(Sin especificar)" : filasPersona[0].tomadoPorNombre;
      var altoEstimado = 32 + 20 + (filasPersona.length + 1) * 16;
      if (y + Math.min(altoEstimado, 200) > PAGE_BOTTOM) { doc.addPage(); y = margin; }
      y = tarjetaPersona(doc, margin, y, pageW - margin * 2, rgb, nombre, filasPersona.length) + 14;
      y = tablaMuestras(doc, y, margin, pageW, filasPersona, conSede);
    });

    piePagina(doc, margin);
    return new Uint8Array(doc.output("arraybuffer"));
  }

  global.BIO_PDF_TOMA_MUESTRA = {
    buildTomaMuestraPDF: buildTomaMuestraPDF
  };
})(window);
