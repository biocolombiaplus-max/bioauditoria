/* BIOsoft — Lógica de sitio-web.html: página web REAL (producción) de un
   laboratorio cliente, activada desde Configuración > "Página Web" por su
   propio administrador (tenant.paginaWeb.activo). A diferencia de
   demo-sitio.js (que es solo una vitrina de ventas con datos falsos), esta
   página consulta datos reales:
   - Branding / secciones / mapa: colección pública "demoSitioWeb" (mismo
     documento que usa la demo, con real:true — ver abrirResolverLimiteUsuarios
     y el guardado de Configuración en views-admin.js).
   - Resultados: colección pública "resultadosPublicos/{codigo}", escrita
     automáticamente apenas se valida/remite un examen (o manualmente desde
     Reportes) — ver publicarAutomaticamenteSiCorresponde() en
     views-reports.js. Puede quedar "parcial" (solo los exámenes ya
     validados, con el resto marcado como pendiente) mientras falten
     exámenes por validar, ej. cultivos de varios días. Solo permite
     consulta de UN resultado por código + documento — nunca una lista — para
     que nadie pueda enumerar resultados de otro paciente adivinando su cédula.

   Resolución del laboratorio: si la URL trae ?t=<tenantId> se usa directo
   (caso bioauditoria.com/biosoft/sitio-web.html?t=XXX); si no, se busca por
   el dominio propio del laboratorio (caso dominio personalizado, p.ej.
   laboratoriodivinamisericordia.com, apuntado por DNS a este mismo archivo). */
(function () {
  "use strict";

  // En Venezuela el paciente casi siempre escribe su cédula con el prefijo
  // "V-" (venezolano) o "E-" (extranjero) delante del número — igual que
  // aparece impreso en su cédula física — pero ese prefijo puede o no
  // haber quedado guardado en su ficha, según cómo lo haya digitado quien
  // registró al paciente. Sin esto, "V-27521402" (lo que escribe el
  // paciente en la Página Web) nunca calzaba con "27521402" (lo que quedó
  // guardado), y el paciente veía "no encontrado" aunque su resultado SÍ
  // estuviera publicado — bug real reportado, confirmado verificando
  // directo en la base de datos que el resultado sí existía bien publicado.
  // Se quita ese prefijo ANTES de comparar, solo cuando le siguen varios
  // dígitos seguidos — nunca a un documento tipo CURP/INE mexicano, que sí
  // puede empezar por esas letras pero seguido de más letras, no de puros
  // dígitos, así que nunca se ve afectado.
  function normalizarDocumento(v) {
    var s = (v || "").toString().trim().replace(/^[veVE][-.\s]?(?=\d{4,})/, "");
    return s.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  }

  // ---------------------------------------------------------------------
  // Contenido genérico de respaldo — se usa mientras carga la personalización
  // real, o si un laboratorio no ha llenado aún sus servicios/testimonios.
  // La página NUNCA se rompe por falta de datos (mismo criterio que demo-sitio.js).
  // ---------------------------------------------------------------------
  // Cubre a propósito tanto exámenes de RUTINA (primer nivel) como
  // ESPECIALIZADOS (segundo nivel) — así el sitio nunca se ve "vacío" ni
  // limitado mientras el laboratorio no cargue su propio catálogo.
  var SERVICIOS_GENERICOS = [
    { nombre: "Hematología", desc: "Cuadro hemático, VSG, frotis de sangre periférica y más." },
    { nombre: "Química Sanguínea", desc: "Glicemia, perfil lipídico, función renal y hepática." },
    { nombre: "Uroanálisis", desc: "Examen general de orina y urocultivo." },
    { nombre: "Coprológico", desc: "Detección de parásitos y sangre oculta." },
    { nombre: "Serología e Inmunología", desc: "VIH, hepatitis, dengue, PCR, ASTO y más." },
    { nombre: "Perfil Hormonal", desc: "Tiroideas, reproductivas y seguimiento prenatal." },
    { nombre: "Microbiología y Cultivos", desc: "Urocultivo, coprocultivo, antibiogramas." },
    { nombre: "Pruebas Especializadas", desc: "Marcadores tumorales y perfiles de segundo nivel." }
  ];
  // Iconos de línea (en vez de emoji) para que la cuadrícula de servicios
  // se vea consistente y premium sin depender del set de emoji de cada
  // sistema operativo/navegador (que además varía mucho de tamaño y
  // estilo entre Android, iPhone y Windows).
  var ICONOS_SERVICIO = [
    '<svg viewBox="0 0 24 24"><path d="M12 2s6 7.5 6 12a6 6 0 1 1-12 0c0-4.5 6-12 6-12Z"/></svg>',
    '<svg viewBox="0 0 24 24"><path d="M9 2v6.5L4.5 17a3 3 0 0 0 2.6 4.5h9.8a3 3 0 0 0 2.6-4.5L15 8.5V2"/><path d="M9 2h6M8.5 14h7"/></svg>',
    '<svg viewBox="0 0 24 24"><path d="M5 9h14l-1.2 9.2A2 2 0 0 1 15.8 20H8.2a2 2 0 0 1-2-1.8L5 9Z"/><path d="M9 9V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v4"/></svg>',
    '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="9" cy="10" r="1" fill="currentColor" stroke="none"/><circle cx="14" cy="13" r="1" fill="currentColor" stroke="none"/><circle cx="11" cy="15" r="1" fill="currentColor" stroke="none"/></svg>',
    '<svg viewBox="0 0 24 24"><path d="M12 2s7 4 7 8a7 7 0 1 1-14 0c0-4 7-8 7-8Z"/><path d="M9.5 12a2.5 2.5 0 0 0 5 0"/></svg>',
    '<svg viewBox="0 0 24 24"><path d="M12 22s8-4.5 8-11V5l-8-3-8 3v6c0 6.5 8 11 8 11Z"/><path d="M12 8v4l2.5 2.5"/></svg>',
    '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    '<svg viewBox="0 0 24 24"><path d="M12 2l2.6 5.3 5.9.8-4.3 4.1 1 5.8L12 15.2 6.8 18l1-5.8L3.5 8.1l5.9-.8Z"/></svg>'
  ];
  var TESTIMONIOS_GENERICOS = [
    { texto: "Un laboratorio serio, rápido y con resultados confiables.", nombre: "Paciente" },
    { texto: "Excelente atención y resultados a tiempo.", nombre: "Paciente" },
    { texto: "Encontré hasta los exámenes especializados que en otros lados tocaba remitir.", nombre: "Paciente" }
  ];
  // A diferencia de servicios/testimonios, estos NUNCA inventan una cifra
  // sin respaldo (ej. "15 años de experiencia") — son cualidades ciertas
  // para cualquier laboratorio con BIOsoft activo, así que sirven de
  // respaldo seguro mientras el administrador no cargue sus propias cifras
  // reales (tenant.paginaWeb.stats, mismo formato "valor | etiqueta" que
  // servicios/testimonios).
  var STATS_GENERICOS = [
    { valor: "✅", etiqueta: "Resultados validados por Bacteriólogo" },
    { valor: "🔐", etiqueta: "Consulta tus resultados en línea" },
    { valor: "💬", etiqueta: "Atención directa por WhatsApp" }
  ];

  var FAQS = [
    { p: "¿Necesito estar en ayunas?", r: "Depende del examen: pruebas como glicemia, perfil lipídico o química sanguínea suelen requerir entre 8 y 12 horas de ayuno. Exámenes como el hemograma o el examen de orina generalmente no lo requieren. Confirma siempre con tu laboratorio cuál aplica al tuyo." },
    { p: "¿Puedo tomar agua antes del examen?", r: "Sí — el agua normalmente no rompe el ayuno. Evita café, jugos, gaseosas o cualquier bebida con calorías antes de la toma de muestra." },
    { p: "¿Qué NO debo hacer antes de un examen de sangre?", r: "Evita el alcohol 24 horas antes, el ejercicio intenso el día anterior, y fumar justo antes de la toma de muestra — pueden alterar los resultados." },
    { p: "¿Qué debo llevar el día de la toma de muestra?", r: "Tu documento de identidad, la orden médica (si la tienes) y, si es un seguimiento, tus resultados anteriores." },
    { p: "¿Cuánto tiempo toma recibir mis resultados?", r: "La mayoría de los exámenes de rutina (hemograma, química sanguínea) están listos en 24 horas; algunos exámenes especializados pueden tardar un poco más." },
    { p: "¿Debo suspender algún medicamento antes del examen?", r: "Algunos exámenes (como los perfiles hormonales) pueden verse afectados por ciertos medicamentos. Consulta siempre con tu médico antes de suspender cualquier tratamiento." },
    { p: "¿Puedo hacerme un examen de orina en mi periodo menstrual?", r: "Es preferible evitarlo o informarlo al laboratorio al momento de la toma, ya que puede alterar el resultado." },
    { p: "¿Los niños también deben estar en ayunas?", r: "Depende de la edad y del examen — en bebés y niños pequeños el ayuno prolongado no siempre es recomendable. Consulta con el pediatra o con el laboratorio antes de la toma." }
  ];

  function numeroWhatsapp(texto) {
    var n = (texto || "").replace(/\D/g, "");
    if (!n) return "";
    if (n.length > 13) n = n.slice(0, 10);
    if (n.length === 10 && n.charAt(0) === "3") n = "57" + n;
    return n;
  }
  function waLink(numero, mensaje) { return "https://wa.me/" + numero + "?text=" + encodeURIComponent(mensaje); }

  function renderGenericos() {
    pintarServicios(SERVICIOS_GENERICOS);
    pintarTestimonios(TESTIMONIOS_GENERICOS);
    pintarStats(STATS_GENERICOS);
    document.getElementById("orientador-lista").innerHTML = FAQS.map(function (f, i) {
      return '<div class="faq-item" id="faq-' + i + '"><button type="button" class="faq-pregunta" data-faq="' + i + '">' + f.p + '<span class="faq-flecha">▾</span></button><div class="faq-respuesta">' + f.r + '</div></div>';
    }).join("");
  }

  function pintarServicios(lista) {
    document.getElementById("grid-servicios").innerHTML = (lista || []).map(function (s, i) {
      return '<div class="card-servicio"><div class="ic">' + (ICONOS_SERVICIO[i % ICONOS_SERVICIO.length]) + '</div><b>' + (s.nombre || "") +
        '</b><span class="desc">' + (s.desc || "") + '</span><a href="#" class="cotizar" data-cotizar="' + (s.nombre || "") + '">💲 Cotizar este examen →</a></div>';
    }).join("");
  }

  function pintarTestimonios(lista) {
    document.getElementById("grid-testimonios").innerHTML = (lista || []).map(function (t) {
      var nombre = t.nombre || "Paciente";
      return '<div class="card-testimonio"><div class="estrellas">★★★★★</div><div style="font-size:13px;color:#334155;line-height:1.55">"' + (t.texto || "") + '"</div>' +
        '<div style="display:flex;align-items:center;gap:8px;margin-top:4px"><div class="avatar-ph">' + nombre.trim().slice(0, 2).toUpperCase() + '</div><span style="font-size:12px;font-weight:700">' + nombre + '</span></div></div>';
    }).join("");
  }

  function pintarStats(lista) {
    document.getElementById("stats-row").innerHTML = (lista || []).slice(0, 4).map(function (s) {
      return '<div class="stat"><b>' + (s.valor || "") + '</b><span>' + (s.etiqueta || "") + '</span></div>';
    }).join("");
  }

  function pintarRedesSociales(d) {
    var redes = { facebook: (d.facebook || "").trim(), instagram: (d.instagram || "").trim(), tiktok: (d.tiktok || "").trim() };
    var hayRedes = false;
    Object.keys(redes).forEach(function (key) {
      var url = redes[key];
      document.querySelectorAll('[data-social="' + key + '"]').forEach(function (a) {
        if (url) { a.href = url; a.classList.remove("hidden"); hayRedes = true; }
        else a.classList.add("hidden");
      });
    });
    return hayRedes;
  }

  // Banner publicitario arriba del todo (ej. una promoción del mes) — solo
  // aparece si el laboratorio escribió un texto; el clic abre WhatsApp con
  // ese mismo texto, igual que el resto de los botones de cotizar.
  function actualizarBanner(d, numeroLab) {
    var texto = (d.bannerTexto || "").trim();
    var banner = document.getElementById("banner-promo");
    if (!texto || banner.dataset.cerrado === "1") { banner.classList.add("hidden"); return; }
    var link = document.getElementById("banner-promo-texto");
    link.textContent = texto;
    if (numeroLab) link.href = waLink(numeroLab, texto);
    else { link.removeAttribute("href"); link.style.cursor = "default"; }
    banner.classList.remove("hidden");
  }

  function wireBannerPromo() {
    var banner = document.getElementById("banner-promo");
    document.getElementById("banner-promo-cerrar").addEventListener("click", function () {
      banner.dataset.cerrado = "1";
      banner.classList.add("hidden");
    });
  }

  // La barra superior (horario + redes) solo aparece si hay algo real que
  // mostrar ahí — nunca una barra vacía, que se vería descuidado.
  function actualizarTopbar(d) {
    var hayRedes = pintarRedesSociales(d);
    var horario = (d.horario || "").trim();
    var topbar = document.getElementById("topbar");
    document.getElementById("topbar-horario").textContent = horario ? "🕒 " + horario.split("\n")[0] : "";
    topbar.classList.toggle("hidden", !(hayRedes || horario));
  }

  function actualizarFooter(d, nombre, direccionTxt, contactoTxt) {
    document.getElementById("footer-marca-nombre").textContent = nombre;
    document.getElementById("footer-copyright").textContent = "© " + new Date().getFullYear() + " " + nombre;
    if (direccionTxt) document.getElementById("footer-direccion").textContent = direccionTxt;
    if (contactoTxt) document.getElementById("footer-contacto").textContent = contactoTxt;
    var horario = (d.horario || "").trim();
    var col = document.getElementById("footer-horario-col");
    if (horario) {
      col.classList.remove("hidden");
      document.getElementById("footer-horario").textContent = horario;
    } else col.classList.add("hidden");
  }

  function wireOrientador() {
    var backdrop = document.getElementById("orientador-backdrop");
    function abrir() { backdrop.style.display = "flex"; }
    function cerrar() { backdrop.style.display = "none"; }
    document.querySelectorAll("[data-abrir-orientador]").forEach(function (b) { b.addEventListener("click", function (e) { e.preventDefault(); abrir(); }); });
    document.getElementById("btn-cerrar-orientador").addEventListener("click", cerrar);
    backdrop.addEventListener("click", function (e) { if (e.target === backdrop) cerrar(); });
    document.addEventListener("click", function (e) {
      var btn = e.target.closest && e.target.closest("[data-faq]");
      if (btn) document.getElementById("faq-" + btn.dataset.faq).classList.toggle("abierto");
    });
  }

  function wireCotizarWhatsapp(numero, nombreLab) {
    if (!numero) return;
    document.addEventListener("click", function (e) {
      var a = e.target.closest && e.target.closest("[data-cotizar]");
      if (!a) return;
      e.preventDefault();
      window.open(waLink(numero, "Hola, quiero cotizar el examen \"" + a.dataset.cotizar + "\" en " + nombreLab + " 🙌"), "_blank");
    });
    var mensajeHero = "Hola, quiero cotizar mis exámenes en " + nombreLab + " 🙌";
    ["btn-cotizar-hero", "btn-wa-header", "btn-wa-ubicacion", "boton-whatsapp-flotante"].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.href = waLink(numero, mensajeHero);
    });
  }

  // ---------------------------------------------------------------------
  // Consulta REAL de resultados — un solo código + documento, nunca una
  // lista (ver nota de seguridad al inicio del archivo).
  // ---------------------------------------------------------------------
  function wireResultados(db) {
    var form = document.getElementById("resultado-form");
    var exito = document.getElementById("resultado-exito");
    var error = document.getElementById("resultado-error");
    var btn = document.getElementById("btn-consultar-resultado");
    var btnTextoOriginal = btn.textContent;

    function reiniciar() {
      form.style.display = "block"; exito.style.display = "none"; error.style.display = "none";
      document.getElementById("r-documento").value = ""; document.getElementById("r-clave").value = "";
    }
    function mostrarError(msg) {
      document.getElementById("rw-error-titulo").textContent = msg || "⚠️ No encontramos un resultado con esos datos.";
      form.style.display = "none"; exito.style.display = "none"; error.style.display = "flex";
    }
    // "2026-11-09" (sin hora) lo interpreta JS como medianoche UTC — en
    // Colombia/VE/EC/MX (todos detrás de UTC) eso muestra el día anterior.
    // Se ancla a medianoche LOCAL antes de formatear (mismo arreglo que
    // U.fmtFechaCorta en ui.js). Una fecha con hora (ej. fechaOrden,
    // guardada con new Date().toISOString()) se deja tal cual.
    function fmtFechaCorta(iso) {
      if (!iso) return "—";
      var isoAnclado = typeof iso === "string" && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso + "T00:00:00" : iso;
      var d = new Date(isoAnclado);
      if (isNaN(d.getTime())) return iso;
      return d.toLocaleDateString("es-CO", { day: "2-digit", month: "short", year: "numeric" });
    }

    // El PDF puede venir de dos formas: pdfUrl (subido a Firebase Storage,
    // el camino nuevo — ver resultadoPublicoSubirPdf en store.js, sin el
    // límite de 1 MiB de Firestore) o pdfDataUrl (embebido en el propio
    // documento de Firestore, el camino de siempre) — para que un
    // resultado publicado ANTES de este cambio se siga viendo exactamente
    // igual. Se prefiere pdfUrl cuando existen ambos.
    function pdfHref(entrada) { return entrada.pdfUrl || entrada.pdfDataUrl || null; }

    // Descarga puntual de un resultado del historial — SIEMPRE una lectura
    // por código (nunca una lista), igual que la consulta principal.
    function descargarEntradaHistorial(entrada, btnFila) {
      var href = pdfHref(entrada);
      if (href) {
        var a = document.createElement("a");
        a.href = href; a.download = "Resultado-" + (entrada.numeroOrden || entrada.codigo) + ".pdf";
        document.body.appendChild(a); a.click(); a.remove();
        return;
      }
      var original = btnFila.textContent;
      btnFila.disabled = true; btnFila.textContent = "Cargando…";
      db.collection("resultadosPublicos").doc(entrada.codigo).get().then(function (doc) {
        var dd = doc.exists ? doc.data() : null;
        if (!dd || !pdfHref(dd)) throw new Error("sin_pdf");
        entrada.pdfUrl = dd.pdfUrl; entrada.pdfDataUrl = dd.pdfDataUrl;
        descargarEntradaHistorial(entrada, btnFila);
      }).catch(function () {
        alert("No se pudo descargar este resultado. Intenta de nuevo.");
      }).finally(function () { btnFila.disabled = false; btnFila.textContent = original; });
    }

    function renderHistorial(entradas) {
      var wrap = document.getElementById("rw-historial-wrap");
      var lista = document.getElementById("rw-historial-list");
      if (!entradas.length) { wrap.classList.add("hidden"); return; }
      wrap.classList.remove("hidden");
      lista.innerHTML = entradas.map(function (e, i) {
        return '<div class="rw-historial-row"><div><b>Orden ' + (e.numeroOrden || e.codigo) + '</b><span>' + fmtFechaCorta(e.fechaOrden) + '</span></div>' +
          '<button type="button" data-hist="' + i + '">⬇ Descargar</button></div>';
      }).join("");
      lista.querySelectorAll("[data-hist]").forEach(function (b) {
        b.addEventListener("click", function () { descargarEntradaHistorial(entradas[parseInt(b.dataset.hist, 10)], b); });
      });
    }

    // El resultado que el paciente consultó siempre se ve junto con el
    // historial completo de sus demás resultados — el más reciente de
    // TODOS (no necesariamente el que acaba de consultar) sale resaltado
    // arriba, y el resto debajo en orden cronológico. Si el más reciente
    // no es el que trae el PDF ya cargado, se resuelve con UNA lectura
    // puntual más por su propio código (nunca una lista/consulta).
    function mostrarExito(d, codigo) {
      var propio = { codigo: codigo, numeroOrden: d.numeroOrden, fechaOrden: d.fechaOrden, pdfUrl: d.pdfUrl, pdfDataUrl: d.pdfDataUrl, estadoGeneral: d.estadoGeneral, examenes: d.examenes };
      var todas = [propio].concat((d.historial || []).map(function (h) {
        return { codigo: h.codigo, numeroOrden: h.numeroOrden, fechaOrden: h.fechaOrden, pdfUrl: null, pdfDataUrl: null };
      }));
      todas.sort(function (a, b) { return (b.fechaOrden || "").localeCompare(a.fechaOrden || ""); });
      var masReciente = todas[0];
      var resto = todas.slice(1);

      // Estado por examen (ver publicarAutomaticamenteSiCorresponde en
      // views-reports.js) — ausente en resultados publicados antes de este
      // cambio, así que el bloque simplemente no se muestra en ese caso.
      function pintarEstadoExamenes(info) {
        var pill = document.getElementById("rw-estado-pill");
        var lista = document.getElementById("rw-examenes-wrap");
        if (!info.examenes || !info.examenes.length) { pill.classList.add("hidden"); lista.classList.add("hidden"); return; }
        var esParcial = info.estadoGeneral === "parcial";
        pill.className = "rw-estado-pill " + (esParcial ? "parcial" : "completo");
        var listos = info.examenes.filter(function (ex) { return ex.listo; }).length;
        pill.textContent = esParcial
          ? "⏳ Resultado parcial — " + listos + " de " + info.examenes.length + " exámenes listos"
          : "✅ Resultado completo";
        lista.innerHTML = info.examenes.map(function (ex) {
          return '<div class="rw-examen-row ' + (ex.listo ? "listo" : "pendiente") + '"><span>' + (ex.nombre || "Examen") + '</span><span class="tag">' + (ex.listo ? "✅ Listo" : "⏳ En proceso") + "</span></div>";
        }).join("");
        lista.classList.remove("hidden");
      }

      function pintar() {
        document.getElementById("rw-nombre-paciente").textContent = d.nombrePaciente || "Paciente";
        document.getElementById("rw-datos-orden").textContent = "Orden No. " + (masReciente.numeroOrden || "—") + (masReciente.fechaOrden ? " · " + fmtFechaCorta(masReciente.fechaOrden) : "");
        pintarEstadoExamenes(masReciente);
        var link = document.getElementById("rw-btn-descargar");
        link.href = pdfHref(masReciente) || "#";
        link.setAttribute("download", "Resultado-" + (masReciente.numeroOrden || masReciente.codigo) + ".pdf");
        renderHistorial(resto);
        form.style.display = "none"; error.style.display = "none"; exito.style.display = "flex";
      }

      if (pdfHref(masReciente) || masReciente.codigo === codigo) { pintar(); return; }
      db.collection("resultadosPublicos").doc(masReciente.codigo).get().then(function (doc) {
        if (doc.exists) {
          var dd = doc.data();
          masReciente.pdfUrl = dd.pdfUrl; masReciente.pdfDataUrl = dd.pdfDataUrl; masReciente.estadoGeneral = dd.estadoGeneral; masReciente.examenes = dd.examenes;
        }
        pintar();
      }).catch(function () { pintar(); });
    }

    btn.addEventListener("click", function () {
      var documento = (document.getElementById("r-documento").value || "").trim();
      var codigo = (document.getElementById("r-clave").value || "").trim().toUpperCase();
      if (!documento || !codigo) { mostrarError("⚠️ Ingresa tu número de documento y tu código de consulta."); return; }
      if (!db) { mostrarError("⚠️ El portal de resultados no está disponible en este momento. Escríbenos por WhatsApp."); return; }

      btn.disabled = true; btn.innerHTML = '<span class="spinner-rw"></span> Consultando…';
      db.collection("resultadosPublicos").doc(codigo).get().then(function (doc) {
        btn.disabled = false; btn.textContent = btnTextoOriginal;
        if (!doc.exists) { mostrarError(); return; }
        var d = doc.data();
        if (normalizarDocumento(d.numeroDocumento) !== normalizarDocumento(documento)) { mostrarError(); return; }
        mostrarExito(d, codigo);
      }).catch(function () {
        btn.disabled = false; btn.textContent = btnTextoOriginal;
        mostrarError("⚠️ No pudimos consultar tu resultado en este momento. Intenta de nuevo en unos minutos.");
      });
    });
    document.getElementById("btn-reiniciar-resultado").addEventListener("click", reiniciar);
    document.getElementById("btn-reiniciar-error").addEventListener("click", reiniciar);
  }

  function hexToRgb(hex) {
    hex = (hex || "").replace("#", "");
    if (hex.length !== 6) return null;
    var r = parseInt(hex.substring(0, 2), 16), g = parseInt(hex.substring(2, 4), 16), b = parseInt(hex.substring(4, 6), 16);
    if ([r, g, b].some(isNaN)) return null;
    return [r, g, b];
  }

  function aplicarFoto(id, dataUrl, nombre) {
    if (!dataUrl) return;
    var el = document.getElementById(id);
    if (!el) return;
    el.classList.add("con-foto");
    el.innerHTML = '<img src="' + dataUrl + '" alt="' + nombre + '"/>';
  }

  function aplicarMapa(mapsQuery) {
    var cont = document.getElementById("mapa-contenedor");
    if (!mapsQuery) return;
    cont.innerHTML = '<iframe src="https://www.google.com/maps?q=' + encodeURIComponent(mapsQuery) + '&output=embed" loading="lazy" referrerpolicy="no-referrer-when-downgrade" allowfullscreen></iframe>';
  }

  function aplicarPersonalizacion(d) {
    var nombre = d.nombre || "Laboratorio Clínico";
    var color = d.colorPrimario || "#f97316";
    var rgb = hexToRgb(color);
    document.documentElement.style.setProperty("--accent", color);
    if (rgb) document.documentElement.style.setProperty("--accent-rgb", rgb.join(","));

    if (d.logoDataUrl) document.getElementById("marca-logo").innerHTML = '<img src="' + d.logoDataUrl + '" alt="Logo de ' + nombre + '"/>';
    else document.getElementById("marca-logo").textContent = nombre.trim().slice(0, 2).toUpperCase();
    document.getElementById("marca-nombre").textContent = nombre;
    document.getElementById("marca-eyebrow").textContent = "LABORATORIO CLÍNICO";
    document.title = nombre + " — Resultados y Citas";

    if (d.heroTitulo) document.getElementById("hero-titulo").textContent = d.heroTitulo;
    if (d.heroSubtitulo) document.getElementById("hero-subtitulo").textContent = d.heroSubtitulo;
    if (d.sobreNosotros) document.getElementById("sobre-nosotros").textContent = d.sobreNosotros;
    aplicarFoto("foto-hero", d.fotoHero, nombre);
    aplicarFoto("foto-nosotros", d.fotoNosotros, nombre);

    if (d.direccion) document.getElementById("dato-direccion").textContent = d.direccion;
    var contactoTxt = [d.telefonos, d.email].filter(Boolean).join(" · ");
    if (contactoTxt) document.getElementById("dato-contacto").textContent = contactoTxt;

    if (d.servicios && d.servicios.length) pintarServicios(d.servicios);
    if (d.testimonios && d.testimonios.length) pintarTestimonios(d.testimonios);
    if (d.stats && d.stats.length) pintarStats(d.stats);

    actualizarTopbar(d);
    actualizarFooter(d, nombre, d.direccion, contactoTxt);

    aplicarMapa(d.mapsQuery);

    var numeroLab = numeroWhatsapp(d.telefonos);
    if (numeroLab) wireCotizarWhatsapp(numeroLab, nombre);
    actualizarBanner(d, numeroLab);
  }

  function resolverTenantId(db, cb) {
    var t = new URLSearchParams(location.search).get("t");
    if (t) { cb(t); return; }
    if (!db) { cb(null); return; }
    var host = (location.hostname || "").replace(/^www\./, "");
    if (!host) { cb(null); return; }
    db.collection("demoSitioWeb").where("dominio", "==", host).limit(1).get().then(function (snap) {
      cb(snap.empty ? null : snap.docs[0].id);
    }).catch(function () { cb(null); });
  }

  function personalizar(db) {
    if (!db) return;
    resolverTenantId(db, function (tenantId) {
      if (!tenantId) return;
      db.collection("demoSitioWeb").doc(tenantId).get().then(function (doc) {
        // real !== true cubre dos casos: un documento que SOLO existe por
        // la demo de ventas (nunca se autorizó la Página Web real), y uno
        // al que el superadmin le quitó la autorización después (ver
        // abrirEditarPlan en views-admin.js, que apaga este flag sin
        // borrar el resto — así que si se reactiva, todo vuelve a
        // aparecer tal cual). En cualquiera de los dos, esta página se
        // queda con la marca genérica de BIOsoft en vez de mostrar el
        // logo/colores/contenido de un laboratorio que no pagó (o dejó de
        // pagar) por este servicio.
        if (doc.exists && doc.data().real === true) aplicarPersonalizacion(doc.data());
      }).catch(function (e) {
        console.warn("BIOsoft: no se pudo cargar la personalización del sitio ->", e && (e.code || e.message));
      });
    });
  }

  function init() {
    renderGenericos();
    wireOrientador();
    wireBannerPromo();
    wireResultados((window.BIO_FB && window.BIO_FB.db) || null);
    personalizar((window.BIO_FB && window.BIO_FB.db) || null);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
