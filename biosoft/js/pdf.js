/* BIOsoft — Generación de reportes PDF profesionales, fusión de informes remitidos y stickers de muestra */
(function (global) {
  "use strict";
  var U = BIO_UI, C = BIO_CATALOG, S = BIO_STORE;

  // La fuente estándar que usa jsPDF (Helvetica, sin incrustar un archivo de
  // fuente aparte) solo sabe dibujar los caracteres de Windows-1252 — fuera
  // de esa lista, cualquier símbolo matemático de comparación (≥, ≤ y sus
  // variantes visualmente idénticas ≧, ≦, ⩾, ⩽, ≠, ≈, además de flechas
  // como → y ←) sale convertido en un carácter sin sentido en vez de
  // dibujarse o simplemente omitirse. Caso real reportado: un rango de
  // referencia escrito como "Alto: ≥190 mg/dL" salía en el PDF como
  // 'Alto: "e190 mg/dL', un texto ilegible para el médico que lee el
  // informe — comprobado dibujando cada símbolo por separado y viendo
  // exactamente en qué se convierte cada uno. ± ° µ ³ × ÷ • – — y las
  // comillas tipográficas SÍ están en Windows-1252 y se dibujan bien, así
  // que esos se dejan tal cual. Se reemplazan los símbolos problemáticos
  // por su equivalente en texto plano ANTES de que jsPDF los reciba — se
  // usa en cualquier texto libre que un laboratorio haya escrito a mano
  // (rangos de referencia, nombres de examen/parámetro, observaciones).
  var REEMPLAZOS_TEXTO_PDF = [
    [/[≥≧⩾]/g, ">="], [/[≤≦⩽]/g, "<="], [/≠/g, "!="], [/≈/g, "~"],
    [/→/g, "->"], [/←/g, "<-"], [/↔/g, "<->"]
  ];
  // Seguro final: además de los símbolos ya nombrados arriba, CUALQUIER
  // variante menos común de flecha u operador matemático (rangos Unicode
  // "Arrows" 2190-21FF, "Mathematical Operators" 2200-22FF y "Supplemental
  // Mathematical Operators" 2A00-2AFF — TODOS fuera de Windows-1252, todos
  // con el mismo problema) se elimina en vez de dejar pasar un carácter sin
  // sentido — un símbolo raro desaparecido se nota menos que uno mostrado
  // como basura ilegible justo en el dato clínico más importante.
  var RANGO_SIMBOLOS_NO_SOPORTADOS = /[←-⇿∀-⋿⨀-⫿]/g;
  function sanitizarTextoPDF(s) {
    var texto = String(s || "");
    REEMPLAZOS_TEXTO_PDF.forEach(function (par) { texto = texto.replace(par[0], par[1]); });
    return texto.replace(RANGO_SIMBOLOS_NO_SOPORTADOS, "");
  }

  /* Cuando un parámetro tiene varios rangos de interpretación (ej. un perfil
     lipídico con Óptimo/Intermedio/Alto/Muy Alto, o valores distintos para
     niños), C.textoReferenciaRangos() los junta en un solo texto separado
     por " · " para mostrarlo compacto en la pantalla de captura. En el PDF
     ese mismo texto, todo en una sola línea corrida, se ve amontonado y no
     se distingue un rango de otro — aquí se parte cada rango en su propia
     línea dentro de la celda para que se lea como una lista clara. */
  function formatearValorReferencia(refText) {
    return sanitizarTextoPDF(refText).split(" · ").join("\n");
  }

  // Nombre del paciente listo para usarse en el nombre de un archivo
  // descargado (ej. "Resultados_2026090902_GABRIEL_ARIAS_DELGADO_Final.pdf")
  // — sin tildes/ñ (no todos los sistemas de archivos las manejan bien) ni
  // caracteres que puedan romper el nombre del archivo, con espacios como
  // guion bajo para que quede legible de un vistazo en la carpeta de
  // descargas, sin tener que abrir cada PDF para saber de quién es.
  function nombreParaArchivo(patient) {
    return (U.nombreCompleto(patient) || "")
      .normalize("NFD").replace(/[̀-ͯ]/g, "")
      .replace(/[^a-zA-Z0-9 ]/g, "")
      .trim().replace(/\s+/g, "_");
  }

  function hexToRgb(hex) {
    hex = (hex || "#f97316").replace("#", "");
    return [parseInt(hex.substring(0, 2), 16), parseInt(hex.substring(2, 4), 16), parseInt(hex.substring(4, 6), 16)];
  }

  // Un salto de línea (o varios espacios seguidos) colado en un dato del
  // laboratorio (nombre, dirección, etc. — ej. pegado desde un Word o PDF)
  // hace que doc.text() lo dibuje como VARIAS líneas en vez de una sola,
  // montándose sobre el texto que sigue debajo a una posición Y fija (bug
  // real reportado: el membrete salía con los datos superpuestos). Se
  // limpia aquí, en un solo lugar, antes de dibujar cualquier línea del
  // membrete.
  function lineaSegura(s) {
    return String(s || "").replace(/[\r\n]+/g, " ").replace(/\s{2,}/g, " ").trim();
  }

  function dataUrlToUint8Array(dataUrl) {
    var base64 = dataUrl.split(",")[1];
    var binary = atob(base64);
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }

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

  function firmantesDe(order, tenant, examsToShow) {
    // Convenio de "procesamiento externo" (ver "🧪 Bioanalista que Procesa"
    // en Cotizaciones → Convenios): si este convenio tiene su propio
    // Bioanalista configurado, el informe sale firmado SOLO por esa
    // persona (nunca por quien validó internamente en BIOsoft) — pensado
    // para un convenio que en realidad es otro laboratorio/institución
    // procesando bajo su propio responsable, coherente con "No incluir el
    // membrete" del mismo convenio.
    var convenioOrdenFirma = order.convenioId ? S.cotizador.listConvenios(tenant.id).filter(function (c) { return c.id === order.convenioId; })[0] : null;
    if (convenioOrdenFirma && convenioOrdenFirma.bioanalistaExterno && convenioOrdenFirma.bioanalistaExterno.nombre) {
      var be = convenioOrdenFirma.bioanalistaExterno;
      return [{ nombre: be.nombre, registroProfesional: be.registroProfesional || "", universidad: be.universidad || "", firmaDataUrl: be.firmaDataUrl || "" }];
    }
    var ids = [];
    examsToShow.forEach(function (ex) {
      if (ex.estado === "validado" && ex.validadoPorUserId && ids.indexOf(ex.validadoPorUserId) === -1) ids.push(ex.validadoPorUserId);
    });
    var users = S.listUsers(tenant.id);
    var firmantes = ids.map(function (id) { return users.filter(function (u) { return u.id === id; })[0]; }).filter(Boolean);
    // Un mismo bacteriólogo(a) no debe salir firmando dos veces el mismo
    // informe — puede pasar si validó exámenes distintos de la orden bajo
    // dos cuentas de usuario diferentes (ej. una cuenta duplicada por
    // error), lo que antes producía dos IDs distintos y, con ellos, dos
    // bloques de firma repitiendo el mismo nombre. Se deduplica también
    // por nombre (no solo por ID de usuario) para blindar este caso — y al
    // fusionar los duplicados se completan los datos que falten (firma
    // cargada, registro profesional) tomándolos de CUALQUIERA de las
    // cuentas repetidas, en vez de quedarse solo con los de la primera que
    // aparezca (que podía ser justo la cuenta sin firma ni registro
    // cargados, dejando el informe sin esos datos aunque sí estuvieran
    // guardados en la otra cuenta).
    var nombresVistos = {}; // clave normalizada -> índice en 'fusionados'
    var fusionados = [];
    firmantes.forEach(function (f) {
      var clave = String(f.nombre || "").trim().toLowerCase();
      if (nombresVistos.hasOwnProperty(clave)) {
        var existente = fusionados[nombresVistos[clave]];
        if (!existente.firmaDataUrl && f.firmaDataUrl) existente.firmaDataUrl = f.firmaDataUrl;
        if (!existente.registroProfesional && f.registroProfesional) existente.registroProfesional = f.registroProfesional;
        if (!existente.universidad && f.universidad) existente.universidad = f.universidad;
        return;
      }
      nombresVistos[clave] = fusionados.length;
      fusionados.push(Object.assign({}, f));
    });
    firmantes = fusionados;
    if (!firmantes.length) {
      firmantes = [{
        nombre: tenant.bacteriologoResponsable ? tenant.bacteriologoResponsable.nombre : "Bacteriólogo(a) Responsable",
        registroProfesional: tenant.bacteriologoResponsable ? tenant.bacteriologoResponsable.registro : "",
        firmaDataUrl: ""
      }];
    }
    return firmantes;
  }

  /* Las firmas escaneadas/fotografiadas, y los logos exportados desde un
     editor de diseño, suelen traer bastante espacio en blanco/transparente
     alrededor del trazo o el gráfico real — una firma "flota" lejos de la
     línea, y un logo "ancho completo" (ver logoAnchoCompleto más abajo)
     hereda ese espacio en blanco ampliado proporcionalmente al estirarlo,
     dejando un membrete que se ve más vacío/alto de lo necesario aunque el
     archivo en sí no cambió. Esta función recorta ese margen sobrante
     (detectando el rectángulo real del contenido visible) para que tanto la
     firma como el logo queden ajustados a su contenido real, sin importar
     cómo se haya exportado el archivo original — aplica por igual a lo ya
     cargado de cualquier cliente y a lo que se suba de ahora en adelante. */
  function recortarEspacioSobrante(dataUrl) {
    return new Promise(function (resolve) {
      if (!dataUrl) { resolve(null); return; }
      var yaResolvio = false;
      var resolverUnaVez = function (valor) { if (!yaResolvio) { yaResolvio = true; resolve(valor); } };
      // Si dataUrl no es un "data:" embebido sino una URL remota (ej. un
      // logo viejo apuntando a Firebase Storage), la carga puede quedarse
      // sin disparar onload NI onerror con la conexión mala — sin este
      // límite, eso trababa para siempre cualquier PDF (incluido el envío
      // automático y el relleno masivo de Página Web) que necesitara
      // dibujar el membrete/firma.
      setTimeout(function () { resolverUnaVez({ url: dataUrl, w: 200, h: 80 }); }, 8000);
      var img = new Image();
      img.onload = function () {
        try {
          var canvas = document.createElement("canvas");
          canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
          var ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0);
          var data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
          var step = Math.max(1, Math.round(Math.sqrt((canvas.width * canvas.height) / 500000)));
          var minX = canvas.width, minY = canvas.height, maxX = 0, maxY = 0, encontrado = false;
          for (var yy = 0; yy < canvas.height; yy += step) {
            for (var xx = 0; xx < canvas.width; xx += step) {
              var idx = (yy * canvas.width + xx) * 4;
              if (data[idx + 3] < 12) continue;
              if (data[idx] > 245 && data[idx + 1] > 245 && data[idx + 2] > 245) continue;
              encontrado = true;
              if (xx < minX) minX = xx;
              if (xx > maxX) maxX = xx;
              if (yy < minY) minY = yy;
              if (yy > maxY) maxY = yy;
            }
          }
          if (!encontrado) { resolverUnaVez({ url: dataUrl, w: canvas.width, h: canvas.height }); return; }
          var pad = Math.max(2, Math.round(canvas.width * 0.015));
          minX = Math.max(0, minX - pad); minY = Math.max(0, minY - pad);
          maxX = Math.min(canvas.width - 1, maxX + pad); maxY = Math.min(canvas.height - 1, maxY + pad);
          var w = maxX - minX + 1, h = maxY - minY + 1;
          // El recorte SIEMPRE se exporta a una resolución razonable (tope
          // de 300px de lado, el mismo límite que ya se aplica al subir un
          // logo desde Configuración), nunca a la del archivo original —
          // un logo o firma subido hace tiempo (de antes de que existiera
          // ese límite) o llegado por cualquier otra vía puede venir a
          // miles de píxeles de lado; jsPDF embebe la imagen TAL CUAL en
          // el PDF sin volver a comprimirla, sin importar en qué tamaño
          // tan chico se vaya a imprimir (ej. un logo de 821×436px
          // mostrado en apenas 63×34pt) — eso es lo que puede inflar el
          // PDF final muy por encima del límite de 1 MiB de Firestore
          // (bug real: una orden no se podía publicar en la Página Web
          // porque su PDF pesaba casi 1.8 MB, casi todo por un solo logo
          // embebido así de grande). 300px de lado sigue siendo de sobra
          // para imprimirse nítido en cualquier tamaño de logo real de un
          // informe.
          var LADO_MAX_RECORTE = 300;
          var factorEscala = Math.min(1, LADO_MAX_RECORTE / Math.max(w, h));
          var outW = Math.max(1, Math.round(w * factorEscala)), outH = Math.max(1, Math.round(h * factorEscala));
          var out = document.createElement("canvas");
          out.width = outW; out.height = outH;
          out.getContext("2d").drawImage(canvas, minX, minY, w, h, 0, 0, outW, outH);
          resolverUnaVez({ url: out.toDataURL("image/png"), w: outW, h: outH });
        } catch (e) {
          resolverUnaVez({ url: dataUrl, w: img.naturalWidth || 200, h: img.naturalHeight || 80 });
        }
      };
      img.onerror = function () { resolverUnaVez({ url: dataUrl, w: 200, h: 80 }); };
      img.src = dataUrl;
    });
  }

  /* Encabezado "membrete" compartido por TODOS los documentos imprimibles
     con la marca del laboratorio (resultados, cotizaciones, recibos) — así
     un laboratorio que activa el membrete grande y centrado (Configuración
     → "Diseño del Reporte de Resultados") lo ve igual en cualquier PDF que
     genere, en vez de que cada generador tenga su propio encabezado
     independiente con un logo chico fijo. Dibuja el logo, el nombre del
     laboratorio y los datos de contacto, y devuelve el nuevo valor de "y"
     (justo debajo de la línea divisoria) para que el resto del documento
     continúe desde ahí. */
  async function dibujarMembrete(doc, tenant, margin) {
    var pageW = doc.internal.pageSize.getWidth();
    var y = margin;
    var rgb = hexToRgb(tenant.colorPrimario);
    // La línea divisoria bajo el membrete usa el mismo "Color de las
    // Barras de Sección" que ya se puede cambiar en Configuración → Diseño
    // del Reporte — antes quedaba fija en el Color Primario de la marca,
    // así que si el laboratorio personalizaba solo el color de las barras
    // de sección (dejando el Color Primario tal cual, para el nombre y
    // demás textos de marca), esta línea seguía saliendo con el color
    // viejo y no combinaba con las barras ya cambiadas.
    var rgbBanda = hexToRgb(tenant.colorBandaSeccion || tenant.colorPrimario);
    // Tipografía elegida en Configuración (Helvetica/Times/Courier — las
    // 3 fuentes base que jsPDF sabe dibujar sin tener que incrustar un
    // archivo de fuente aparte). "helvetica" si el laboratorio nunca lo
    // ha tocado, para no cambiar nada a quien no pidió esto.
    var fontFam = tenant.fuenteReporte || "helvetica";

    // Prepara un logo para dibujarlo dentro de una caja de ancho "boxW":
    // recorta su espacio en blanco/transparente sobrante (ver
    // recortarEspacioSobrante) y calcula el alto según sus proporciones
    // reales, con un tope de altura para que un logo muy vertical no se
    // desborde. La usan tanto el logo propio como el "logo secundario"
    // (tenant.logoSecundarioDataUrl) — algunos laboratorios necesitan dos
    // logos en el membrete, ej. el propio y el del laboratorio aliado que
    // procesa la muestra, uno junto al otro.
    async function prepararLogo(url, boxW, alturaMaxima) {
      var w = boxW, h = boxW, urlFinal = url;
      try {
        var r = await recortarEspacioSobrante(url);
        if (r && r.w && r.h) {
          urlFinal = r.url;
          h = boxW * (r.h / r.w);
          if (alturaMaxima && h > alturaMaxima) { h = alturaMaxima; w = h * (r.w / r.h); }
        }
      } catch (e) {}
      return { url: urlFinal, w: w, h: h };
    }

    // Se agrupan los datos de contacto en 2 líneas densas en vez de 4 (una
    // por dato) — nunca se pierde ningún dato, solo se juntan con " · " —
    // para que el encabezado (sobre todo el membrete grande, ver
    // logoGrandeReporte más abajo) no gaste una línea entera completa en un
    // solo campo, muchas veces vacío (ej. "Resolución de Habilitación" casi
    // nunca aplica fuera de Colombia).
    // El "Código REPS" es un registro exclusivo de Colombia (Registro
    // Especial de Prestadores de Servicios de Salud) — no aplica a
    // laboratorios de otros países aunque el campo tenga un valor guardado
    // (ej. de una migración de datos), así que solo se imprime para CO.
    var metaLineA = lineaSegura(C.documentoTributarioLabel(tenant.pais) + " " + tenant.nit +
      (tenant.codigoREPS && tenant.pais === "CO" ? " · Código REPS " + tenant.codigoREPS : "") +
      (tenant.resolucionHabilitacion ? " · " + tenant.resolucionHabilitacion : ""));
    // La Dirección va en su(s) propio(s) renglón(es), separada del
    // teléfono/correo/sitio web: antes todo iba junto en una sola línea
    // (metaLineB) y una dirección larga desbordaba la hoja y además
    // aplastaba el teléfono/correo contra el borde. El laboratorio puede
    // escribir la dirección en hasta 2 líneas desde Configuración (ahora es
    // un textarea) y aquí se respeta ese salto de línea tal cual.
    var lineasDireccion = String(tenant.direccion || "").split(/\r?\n/).map(lineaSegura).filter(Boolean);
    var metaLineContacto = lineaSegura([tenant.telefonos, tenant.email, tenant.sitioWeb].filter(Boolean).join(" · "));
    var metaLines = [metaLineA].concat(lineasDireccion).concat([metaLineContacto]).filter(Boolean);

    if (tenant.logoGrandeReporte) {
      // Membrete centrado (activado en Configuración → "Diseño del Reporte
      // de Resultados", pedido puntual de un cliente): el logo centrado
      // arriba y, justo debajo, el nombre del laboratorio también
      // centrado — cada elemento se centra con su propio ancho conocido
      // (la imagen) o con el centrado nativo de jsPDF (el texto, vía
      // align:"center"), en vez de calcular a mano dónde empieza el
      // nombre según el ancho medido del logo — ese cálculo manual es lo
      // que se veía mal (el nombre quedaba lejos del logo y se desalineaba
      // con el resto del membrete).
      var cx = pageW / 2;
      // El logo "a todo el ancho" es un membrete deliberadamente compacto
      // (pedido puntual, ej. Yamdan): arranca mucho más pegado al borde
      // superior que el resto del informe (22pt en vez del margen general
      // de 40pt) — hay margen de sobra para imprimirse bien en cualquier
      // impresora normal, y así no se desperdicia espacio arriba del logo.
      if (tenant.logoAnchoCompleto) y = 22;
      if (tenant.logoDataUrl) {
        // "Logo a todo el ancho": el logo ya trae el nombre del
        // laboratorio dibujado adentro, así que se estira a todo el ancho
        // de contenido de la hoja EN VEZ del cuadrado fijo de 76pt.
        // Primero se recorta el espacio en blanco/transparente sobrante
        // del archivo (ver recortarEspacioSobrante) — muchos logos
        // exportados traen bastante margen alrededor del gráfico real, y
        // al estirarlos a todo el ancho ese margen se amplía
        // proporcionalmente, dejando un membrete más alto y "vacío" de lo
        // necesario aunque el logo en sí se vea bien. Con el recorte, las
        // proporciones que se usan son las del contenido visible real,
        // nunca se fuerza a cuadrado. Se limita además una altura máxima
        // (deliberadamente baja, para un membrete discreto) para que un
        // logo genuinamente vertical no desborde la hoja.
        if (tenant.logoAnchoCompleto) {
          // El ancho lo controla el propio laboratorio con un control
          // deslizante en Configuración (tenant.logoAnchoPorcentaje, 20-100%
          // del ancho de contenido de la hoja — 55% si nunca lo ha tocado),
          // en vez de un tamaño fijo calculado a ciegas — así se ajusta
          // directo, sin ir y venir probando valores. La altura sale
          // siempre de las proporciones reales del archivo ya recortado
          // (nunca se fuerza a cuadrado), con un tope de seguridad solo
          // para el caso extremo de un logo genuinamente vertical.
          var porcentaje = (tenant.logoAnchoPorcentaje || 55) / 100;
          var anchoDisponible = (pageW - margin * 2) * porcentaje;
          if (tenant.logoSecundarioDataUrl) {
            // Dos logos lado a lado (ej. el propio y el de un laboratorio
            // aliado que procesa la muestra) — cada uno se recorta y
            // escala dentro de la mitad del espacio que le toca, y se
            // alinean por el centro vertical de la fila más alta.
            var gapLogos = 14;
            var mitad = (anchoDisponible - gapLogos) / 2;
            var logoIzq = await prepararLogo(tenant.logoDataUrl, mitad, 90);
            var logoDer = await prepararLogo(tenant.logoSecundarioDataUrl, mitad, 90);
            var altoFila = Math.max(logoIzq.h, logoDer.h);
            var startX = cx - anchoDisponible / 2;
            try { doc.addImage(logoIzq.url, "PNG", startX, y + (altoFila - logoIzq.h) / 2, logoIzq.w, logoIzq.h); } catch (e) {}
            try { doc.addImage(logoDer.url, "PNG", startX + anchoDisponible - logoDer.w, y + (altoFila - logoDer.h) / 2, logoDer.w, logoDer.h); } catch (e) {}
            y += altoFila + 2;
          } else {
            var logoW = anchoDisponible;
            var logoH = logoW;
            var logoParaDibujar = tenant.logoDataUrl;
            try {
              var recorteLogo = await recortarEspacioSobrante(tenant.logoDataUrl);
              if (recorteLogo && recorteLogo.w && recorteLogo.h) {
                logoParaDibujar = recorteLogo.url;
                logoH = logoW * (recorteLogo.h / recorteLogo.w);
                var alturaMaxima = 140;
                if (logoH > alturaMaxima) { logoH = alturaMaxima; logoW = logoH * (recorteLogo.w / recorteLogo.h); }
              }
            } catch (e) {}
            try { doc.addImage(logoParaDibujar, "PNG", cx - logoW / 2, y, logoW, logoH); } catch (e) {}
            y += logoH + 2;
          }
        } else if (tenant.logoSecundarioDataUrl) {
          var gapPar = 10, boxPar = 64;
          var parIzq = await prepararLogo(tenant.logoDataUrl, boxPar, boxPar);
          var parDer = await prepararLogo(tenant.logoSecundarioDataUrl, boxPar, boxPar);
          var altoPar = Math.max(parIzq.h, parDer.h);
          var totalPar = parIzq.w + gapPar + parDer.w;
          var startPar = cx - totalPar / 2;
          try { doc.addImage(parIzq.url, "PNG", startPar, y - 4 + (altoPar - parIzq.h) / 2, parIzq.w, parIzq.h); } catch (e) {}
          try { doc.addImage(parDer.url, "PNG", startPar + parIzq.w + gapPar, y - 4 + (altoPar - parDer.h) / 2, parDer.w, parDer.h); } catch (e) {}
          y += altoPar + 12;
        } else {
          var logoCentradoSize = 76;
          try { doc.addImage(tenant.logoDataUrl, "PNG", cx - logoCentradoSize / 2, y - 4, logoCentradoSize, logoCentradoSize); } catch (e) {}
          y += logoCentradoSize + 12;
        }
      } else {
        y += tenant.logoAnchoCompleto ? 40 + 2 : 76 + 12;
      }
      // Si el logo ya trae el nombre del laboratorio dibujado (como el de
      // Yamdan), mostrar además el nombre en texto debajo queda repetido —
      // se puede ocultar desde Configuración.
      if (!tenant.ocultarNombreEncabezado) {
        doc.setFont(fontFam, "bold"); doc.setFontSize(16); doc.setTextColor(rgb[0], rgb[1], rgb[2]);
        doc.text(lineaSegura(tenant.nombre), cx, y, { align: "center" });
        y += 13;
      }
      if (tenant.slogan) {
        doc.setFont(fontFam, "italic"); doc.setFontSize(10.5); doc.setTextColor(rgb[0], rgb[1], rgb[2]);
        doc.text(lineaSegura(tenant.slogan), cx, y, { align: "center" });
        y += 11;
      }
      // "A lo largo": los datos de contacto van en UNA sola línea horizontal
      // (en vez de apiladas una debajo de otra) — el membrete queda mucho
      // más bajo. Nada se pierde, solo se separa con " · " en una sola
      // fila, centrada como el resto del membrete.
      doc.setFont(fontFam, "normal"); doc.setFontSize(8);
      if (tenant.datosPacienteEstiloDiscreto) doc.setTextColor(0, 0, 0); else doc.setTextColor(90, 90, 90);
      // Cada línea se parte si no cabe en el ancho de la hoja (ej. una
      // dirección larga en una sola línea) en vez de salirse del borde.
      var anchoDisponibleMetaC = pageW - margin * 2;
      metaLines.forEach(function (line) {
        doc.splitTextToSize(line, anchoDisponibleMetaC).forEach(function (parte) { doc.text(parte, cx, y, { align: "center" }); y += 8.5; });
      });
      y += 2;
      doc.setDrawColor(rgbBanda[0], rgbBanda[1], rgbBanda[2]); doc.setLineWidth(2);
      doc.line(margin, y, pageW - margin, y); y += 14;
    } else {
      // El logo se ve grande y premium (70pt en una hoja carta completa)
      // pero ya no ocupa tanto encabezado como antes (llegó a subir hasta
      // 100pt) — entre el membrete y los datos del paciente se estaba
      // yendo demasiada hoja en blanco (queja real reportada, ajustada más
      // de una vez hasta comprimirlo lo suficiente). El nombre y los datos
      // del laboratorio se recorren proporcionalmente para que el
      // encabezado se vea equilibrado. Esta función también la usan
      // documentos en hojas más angostas (ej. el recibo de pago en media
      // carta), así que el tope real es relativo al ancho de la página —
      // en una hoja carta da exactamente 70pt como siempre, pero en una
      // más angosta se achica en proporción en vez de quedar desbordado.
      var logoSize = Math.min(70, (pageW - margin * 2) * 0.155);
      if (tenant.logoDataUrl) {
        try { doc.addImage(tenant.logoDataUrl, "PNG", margin, y - 9, logoSize, logoSize); } catch (e) {}
      }
      // Logo secundario (ej. un laboratorio aliado que procesa la
      // muestra) arriba a la derecha, con el mismo tope de tamaño que el
      // logo propio pero respetando sus proporciones reales — el patrón
      // clásico de "nuestro logo a la izquierda, el del laboratorio que
      // procesa a la derecha" que usan varios laboratorios clínicos.
      if (tenant.logoSecundarioDataUrl) {
        var logoDerDefault = await prepararLogo(tenant.logoSecundarioDataUrl, logoSize, logoSize);
        try { doc.addImage(logoDerDefault.url, "PNG", pageW - margin - logoDerDefault.w, y - 9, logoDerDefault.w, logoDerDefault.h); } catch (e) {}
      }
      var textX = margin + (tenant.logoDataUrl ? logoSize + 14 : 0);
      // El nombre del laboratorio se dibuja en una sola línea (nunca varias
      // — ver lineaSegura) y, si es muy largo, se reduce el tamaño de letra
      // lo necesario para que quepa antes del logo secundario o del borde
      // de la hoja, en vez de desbordarse sin control.
      var anchoDisponibleNombre = (tenant.logoSecundarioDataUrl ? pageW - margin - logoSize - 14 : pageW - margin) - textX;
      var nombreLab = lineaSegura(tenant.nombre);
      var fsNombreLab = 15;
      doc.setFont(fontFam, "bold"); doc.setFontSize(fsNombreLab);
      while (doc.getTextWidth(nombreLab) > anchoDisponibleNombre && fsNombreLab > 9) {
        fsNombreLab -= 0.5;
        doc.setFontSize(fsNombreLab);
      }
      doc.setTextColor(rgb[0], rgb[1], rgb[2]);
      // Los datos del laboratorio (nombre, eslogan, dirección/contacto) se
      // dibujan 2mm más abajo que el logo (ajuste puntual pedido por un
      // cliente) — antes ese bloque de texto quedaba visualmente pegado
      // justo al lado del logo, sin nada de aire entre ambos. Solo se mueve
      // el TEXTO; el logo, la línea divisoria de abajo y el alto total que
      // ocupa el membrete quedan exactamente igual que antes.
      var offsetTextoLab = 5.7;
      doc.text(nombreLab, textX, y + 12 + offsetTextoLab);
      var metaStartOffset = 25;
      if (tenant.slogan) {
        doc.setFont(fontFam, "italic"); doc.setFontSize(9); doc.setTextColor(rgb[0], rgb[1], rgb[2]);
        doc.text(lineaSegura(tenant.slogan), textX, y + 23 + offsetTextoLab);
        metaStartOffset = 35;
      }
      doc.setFont(fontFam, "normal"); doc.setFontSize(8.5);
      if (tenant.datosPacienteEstiloDiscreto) doc.setTextColor(0, 0, 0); else doc.setTextColor(90, 90, 90);
      // Cada línea se parte si no cabe en el ancho disponible (desde el
      // texto hasta el borde derecho, o hasta el logo secundario si lo
      // hay) — una dirección larga en una sola línea ya no se sale de la
      // hoja, se reparte en varios renglones.
      var anchoDisponibleMeta = (tenant.logoSecundarioDataUrl ? pageW - margin - logoSize - 14 : pageW - margin) - textX;
      var metaRenglonesTotal = 0;
      metaLines.forEach(function (line) {
        doc.splitTextToSize(line, anchoDisponibleMeta).forEach(function (parte) {
          doc.text(parte, textX, y + metaStartOffset + offsetTextoLab + metaRenglonesTotal * 10);
          metaRenglonesTotal++;
        });
      });

      doc.setDrawColor(rgbBanda[0], rgbBanda[1], rgbBanda[2]); doc.setLineWidth(2);
      // El alto reservado para este bloque asumía siempre exactamente 2
      // líneas de datos (metaLines). Ahora que la dirección puede ocupar su
      // propio renglón (o 2, si el laboratorio la partió en Configuración),
      // metaLines puede tener más de 2 líneas — se suma 10pt extra por cada
      // línea adicional (el mismo paso vertical que usa el forEach de
      // arriba) para que la línea divisoria no quede pisando el texto.
      y += (tenant.slogan ? 74 : 64) + Math.max(0, metaRenglonesTotal - 2) * 10;
      doc.line(margin, y, pageW - margin, y); y += 12;
    }
    return y;
  }

  // Recorta el espacio en blanco/transparente sobrante de un logo UNA sola
  // vez (async) para poder reutilizar ese resultado más adelante de forma
  // síncrona (ver prepararLogoSync/dibujarMembreteSync) — necesario para
  // poder repetir el membrete completo en cada hoja adicional del informe
  // sin volver a esperar un recorte async en medio de un bucle.
  async function precargarLogoCache(url) {
    if (!url) return null;
    try {
      var r = await recortarEspacioSobrante(url);
      return (r && r.w && r.h) ? r : { url: url, w: 1, h: 1 };
    } catch (e) { return { url: url, w: 1, h: 1 }; }
  }
  // Versión síncrona de prepararLogo() (adentro de dibujarMembrete): la
  // misma matemática de escalado, pero a partir de un recorte YA resuelto
  // (ver precargarLogoCache) en vez de esperar recortarEspacioSobrante().
  function prepararLogoSync(cache, boxW, alturaMaxima) {
    if (!cache) return { url: null, w: boxW, h: boxW };
    var w = boxW, h = boxW * (cache.h / cache.w);
    if (alturaMaxima && h > alturaMaxima) { h = alturaMaxima; w = h * (cache.w / cache.h); }
    return { url: cache.url, w: w, h: h };
  }
  /* Versión síncrona de dibujarMembrete(), que reproduce EXACTAMENTE la
     misma lógica/medidas — a propósito duplicada en vez de compartida, para
     poder repetir el membrete completo (tal cual la primera hoja) en cada
     hoja adicional del informe de resultados sin volver a esperar el
     recorte async del logo en medio de un bucle (ver nuevaPagina en
     buildResultadosPDF). logoCache/logoSecCache vienen de
     precargarLogoCache(), calculados una sola vez antes del bucle. */
  function dibujarMembreteSync(doc, tenant, margin, logoCache, logoSecCache) {
    var pageW = doc.internal.pageSize.getWidth();
    var y = margin;
    var rgb = hexToRgb(tenant.colorPrimario);
    var rgbBanda = hexToRgb(tenant.colorBandaSeccion || tenant.colorPrimario);
    var fontFam = tenant.fuenteReporte || "helvetica";

    var metaLineA = lineaSegura(C.documentoTributarioLabel(tenant.pais) + " " + tenant.nit +
      (tenant.codigoREPS && tenant.pais === "CO" ? " · Código REPS " + tenant.codigoREPS : "") +
      (tenant.resolucionHabilitacion ? " · " + tenant.resolucionHabilitacion : ""));
    // La Dirección va en su(s) propio(s) renglón(es), separada del
    // teléfono/correo/sitio web: antes todo iba junto en una sola línea
    // (metaLineB) y una dirección larga desbordaba la hoja y además
    // aplastaba el teléfono/correo contra el borde. El laboratorio puede
    // escribir la dirección en hasta 2 líneas desde Configuración (ahora es
    // un textarea) y aquí se respeta ese salto de línea tal cual.
    var lineasDireccion = String(tenant.direccion || "").split(/\r?\n/).map(lineaSegura).filter(Boolean);
    var metaLineContacto = lineaSegura([tenant.telefonos, tenant.email, tenant.sitioWeb].filter(Boolean).join(" · "));
    var metaLines = [metaLineA].concat(lineasDireccion).concat([metaLineContacto]).filter(Boolean);

    if (tenant.logoGrandeReporte) {
      var cx = pageW / 2;
      if (tenant.logoAnchoCompleto) y = 22;
      if (tenant.logoDataUrl) {
        if (tenant.logoAnchoCompleto) {
          var porcentaje = (tenant.logoAnchoPorcentaje || 55) / 100;
          var anchoDisponible = (pageW - margin * 2) * porcentaje;
          if (tenant.logoSecundarioDataUrl) {
            var gapLogos = 14;
            var mitad = (anchoDisponible - gapLogos) / 2;
            var logoIzq = prepararLogoSync(logoCache, mitad, 90);
            var logoDer = prepararLogoSync(logoSecCache, mitad, 90);
            var altoFila = Math.max(logoIzq.h, logoDer.h);
            var startX = cx - anchoDisponible / 2;
            try { doc.addImage(logoIzq.url, "PNG", startX, y + (altoFila - logoIzq.h) / 2, logoIzq.w, logoIzq.h); } catch (e) {}
            try { doc.addImage(logoDer.url, "PNG", startX + anchoDisponible - logoDer.w, y + (altoFila - logoDer.h) / 2, logoDer.w, logoDer.h); } catch (e) {}
            y += altoFila + 2;
          } else {
            var logoW = anchoDisponible;
            var logoH = logoW;
            var logoParaDibujar = tenant.logoDataUrl;
            if (logoCache && logoCache.w && logoCache.h) {
              logoParaDibujar = logoCache.url;
              logoH = logoW * (logoCache.h / logoCache.w);
              var alturaMaxima = 140;
              if (logoH > alturaMaxima) { logoH = alturaMaxima; logoW = logoH * (logoCache.w / logoCache.h); }
            }
            try { doc.addImage(logoParaDibujar, "PNG", cx - logoW / 2, y, logoW, logoH); } catch (e) {}
            y += logoH + 2;
          }
        } else if (tenant.logoSecundarioDataUrl) {
          var gapPar = 10, boxPar = 64;
          var parIzq = prepararLogoSync(logoCache, boxPar, boxPar);
          var parDer = prepararLogoSync(logoSecCache, boxPar, boxPar);
          var altoPar = Math.max(parIzq.h, parDer.h);
          var totalPar = parIzq.w + gapPar + parDer.w;
          var startPar = cx - totalPar / 2;
          try { doc.addImage(parIzq.url, "PNG", startPar, y - 4 + (altoPar - parIzq.h) / 2, parIzq.w, parIzq.h); } catch (e) {}
          try { doc.addImage(parDer.url, "PNG", startPar + parIzq.w + gapPar, y - 4 + (altoPar - parDer.h) / 2, parDer.w, parDer.h); } catch (e) {}
          y += altoPar + 12;
        } else {
          var logoCentradoSize = 76;
          try { doc.addImage(tenant.logoDataUrl, "PNG", cx - logoCentradoSize / 2, y - 4, logoCentradoSize, logoCentradoSize); } catch (e) {}
          y += logoCentradoSize + 12;
        }
      } else {
        y += tenant.logoAnchoCompleto ? 40 + 2 : 76 + 12;
      }
      if (!tenant.ocultarNombreEncabezado) {
        doc.setFont(fontFam, "bold"); doc.setFontSize(16); doc.setTextColor(rgb[0], rgb[1], rgb[2]);
        doc.text(lineaSegura(tenant.nombre), cx, y, { align: "center" });
        y += 13;
      }
      if (tenant.slogan) {
        doc.setFont(fontFam, "italic"); doc.setFontSize(10.5); doc.setTextColor(rgb[0], rgb[1], rgb[2]);
        doc.text(lineaSegura(tenant.slogan), cx, y, { align: "center" });
        y += 11;
      }
      doc.setFont(fontFam, "normal"); doc.setFontSize(8);
      if (tenant.datosPacienteEstiloDiscreto) doc.setTextColor(0, 0, 0); else doc.setTextColor(90, 90, 90);
      // Cada línea se parte si no cabe en el ancho de la hoja (ej. una
      // dirección larga en una sola línea) en vez de salirse del borde.
      var anchoDisponibleMetaC = pageW - margin * 2;
      metaLines.forEach(function (line) {
        doc.splitTextToSize(line, anchoDisponibleMetaC).forEach(function (parte) { doc.text(parte, cx, y, { align: "center" }); y += 8.5; });
      });
      y += 2;
      doc.setDrawColor(rgbBanda[0], rgbBanda[1], rgbBanda[2]); doc.setLineWidth(2);
      doc.line(margin, y, pageW - margin, y); y += 14;
    } else {
      var logoSize = Math.min(70, (pageW - margin * 2) * 0.155);
      if (tenant.logoDataUrl) {
        try { doc.addImage(tenant.logoDataUrl, "PNG", margin, y - 9, logoSize, logoSize); } catch (e) {}
      }
      if (tenant.logoSecundarioDataUrl) {
        var logoDerDefault = prepararLogoSync(logoSecCache, logoSize, logoSize);
        try { doc.addImage(logoDerDefault.url, "PNG", pageW - margin - logoDerDefault.w, y - 9, logoDerDefault.w, logoDerDefault.h); } catch (e) {}
      }
      var textX = margin + (tenant.logoDataUrl ? logoSize + 14 : 0);
      var anchoDisponibleNombre = (tenant.logoSecundarioDataUrl ? pageW - margin - logoSize - 14 : pageW - margin) - textX;
      var nombreLab = lineaSegura(tenant.nombre);
      var fsNombreLab = 15;
      doc.setFont(fontFam, "bold"); doc.setFontSize(fsNombreLab);
      while (doc.getTextWidth(nombreLab) > anchoDisponibleNombre && fsNombreLab > 9) {
        fsNombreLab -= 0.5;
        doc.setFontSize(fsNombreLab);
      }
      doc.setTextColor(rgb[0], rgb[1], rgb[2]);
      // Los datos del laboratorio (nombre, eslogan, dirección/contacto) se
      // dibujan 2mm más abajo que el logo (ajuste puntual pedido por un
      // cliente, ver mismo cambio en dibujarMembrete) — antes ese bloque de
      // texto quedaba visualmente pegado justo al lado del logo, sin nada
      // de aire entre ambos. Solo se mueve el TEXTO; el logo, la línea
      // divisoria de abajo y el alto total que ocupa el membrete quedan
      // exactamente igual que antes.
      var offsetTextoLab = 5.7;
      doc.text(nombreLab, textX, y + 12 + offsetTextoLab);
      var metaStartOffset = 25;
      if (tenant.slogan) {
        doc.setFont(fontFam, "italic"); doc.setFontSize(9); doc.setTextColor(rgb[0], rgb[1], rgb[2]);
        doc.text(lineaSegura(tenant.slogan), textX, y + 23 + offsetTextoLab);
        metaStartOffset = 35;
      }
      doc.setFont(fontFam, "normal"); doc.setFontSize(8.5);
      if (tenant.datosPacienteEstiloDiscreto) doc.setTextColor(0, 0, 0); else doc.setTextColor(90, 90, 90);
      // Cada línea se parte si no cabe en el ancho disponible (desde el
      // texto hasta el borde derecho, o hasta el logo secundario si lo
      // hay) — una dirección larga en una sola línea ya no se sale de la
      // hoja, se reparte en varios renglones.
      var anchoDisponibleMeta = (tenant.logoSecundarioDataUrl ? pageW - margin - logoSize - 14 : pageW - margin) - textX;
      var metaRenglonesTotal = 0;
      metaLines.forEach(function (line) {
        doc.splitTextToSize(line, anchoDisponibleMeta).forEach(function (parte) {
          doc.text(parte, textX, y + metaStartOffset + offsetTextoLab + metaRenglonesTotal * 10);
          metaRenglonesTotal++;
        });
      });

      doc.setDrawColor(rgbBanda[0], rgbBanda[1], rgbBanda[2]); doc.setLineWidth(2);
      // El alto reservado para este bloque asumía siempre exactamente 2
      // líneas de datos (metaLines). Ahora que la dirección puede ocupar su
      // propio renglón (o 2, si el laboratorio la partió en Configuración),
      // metaLines puede tener más de 2 líneas — se suma 10pt extra por cada
      // línea adicional (el mismo paso vertical que usa el forEach de
      // arriba) para que la línea divisoria no quede pisando el texto.
      y += (tenant.slogan ? 74 : 64) + Math.max(0, metaRenglonesTotal - 2) * 10;
      doc.line(margin, y, pageW - margin, y); y += 12;
    }
    return y;
  }

  // opts.omitirAnexosEquipo (opcional): true para construir el informe SIN
  // fusionar los "PDF del equipo" anexados (ver "Adjuntar PDF del equipo"
  // en views-results.js) — nunca se omiten los resultados REMITIDOS a un
  // laboratorio externo, que sí son parte sustancial del resultado. Se usa
  // cuando el PDF completo quedó demasiado pesado para publicarse en la
  // Página Web (límite de Firestore): un PDF del equipo puede pesar varios
  // MB (un escaneo/foto sin comprimir del propio analizador) muy por
  // encima de lo que cabe en un documento de Firestore, y ese anexo es
  // solo un respaldo opcional — nunca el resultado en sí, que ya quedó
  // capturado normalmente en la tabla del examen. Publicar esta versión
  // liviana es mejor que no publicar nada: el paciente sigue viendo sus
  // resultados reales en la Página Web (ver publicarResultadoPublico en
  // views-reports.js).
  async function buildResultadosPDF(order, patient, tenant, modo, opts) {
    // Si el laboratorio le configuró su propio diseño (colores/tipografía)
    // a la sede donde se tomó esta orden, el informe se dibuja con ESE
    // diseño en vez del general — ver tenantEfectivoParaSede en
    // catalog.js. Sin diseño propio en esa sede, es el mismo tenant de
    // siempre, sin ningún cambio.
    tenant = C.tenantEfectivoParaSede(tenant, order.sedeId);
    var jsPDFCtor = window.jspdf ? window.jspdf.jsPDF : window.jsPDF;
    var doc = new jsPDFCtor({ unit: "pt", format: "letter" });
    var pageW = doc.internal.pageSize.getWidth();
    var pageH = doc.internal.pageSize.getHeight();
    var margin = 40;
    var y = margin;
    // Espacio reservado en la parte de abajo de CADA hoja para el pie de
    // página fijo (insignia de QR de verificación, pie de página
    // personalizado/eslogan del laboratorio, aviso legal y "Página X/Y" —
    // ver dibujarPiePagina() más abajo). Antes ese cierre solo se dibujaba
    // una vez, al final de la última hoja; ahora se repite igual en TODAS,
    // como en los informes de los laboratorios de referencia grandes —
    // así que el límite inferior del contenido normal (tablas de
    // resultados, firmas) tiene que subir para nunca invadir esa franja.
    var footerReserva = 100;
    // Límite inferior para el contenido de las tablas de resultados, y
    // estimación (deliberadamente generosa) de cuánto ocupa cada fila —
    // se usan para decidir CON ANTICIPACIÓN si un examen completo cabe en
    // lo que queda de página, en vez de dejar que se corte a la mitad.
    var pageBottom = pageH - footerReserva;
    var ROW_H = 17, HEAD_H = 18;
    var rgb = hexToRgb(tenant.colorPrimario);
    // Color de las barras de sección: por defecto es el mismo Color
    // Primario de la marca, pero el laboratorio puede darle un color propio
    // e independiente (ej. mantener su marca en azul pero las barras de
    // sección en un tono más neutro), sin afectar el resto del informe.
    var rgbBanda = hexToRgb(tenant.colorBandaSeccion || tenant.colorPrimario);
    // Tipografía elegida en Configuración (Helvetica/Times/Courier) —
    // "helvetica" si el laboratorio nunca lo ha tocado.
    var fontFam = tenant.fuenteReporte || "helvetica";
    // Tamaño de letra elegido en Configuración para el cuerpo del informe
    // (la tabla de parámetro/resultado/referencia/interpretación, y las
    // tablas de paneles y de exámenes remitidos) — 8pt si el laboratorio
    // nunca lo ha tocado (el tamaño que siempre usó el sistema). El título
    // del método y de cada grupo de examen se ajustan proporcionalmente
    // para conservar la jerarquía visual sin importar el tamaño elegido.
    var tamanoBase = tenant.tamanoFuenteReporte || 8;

    // Un convenio puede pedir que su informe de resultados NO lleve el
    // membrete del laboratorio (logo, nombre, datos de contacto) — ej.
    // porque lo va a imprimir sobre su propio papel membretado — dejado en
    // "Convenios/Tarifas → Informe de Resultados para este Convenio" al
    // crear o editar el convenio. Se busca por order.convenioId (no todas
    // las órdenes tienen convenio, ahí sinMembrete queda en false y el
    // informe sale exactamente como siempre).
    var convenioOrden = order.convenioId ? S.cotizador.listConvenios(tenant.id).filter(function (c) { return c.id === order.convenioId; })[0] : null;
    var sinMembrete = !!(convenioOrden && convenioOrden.ocultarMembrete);

    y = sinMembrete ? margin : await dibujarMembrete(doc, tenant, margin);

    // Si el laboratorio activó "Repetir el encabezado en todas las hojas"
    // (Configuración → Diseño del Reporte de Resultados), cada hoja
    // adicional repite EXACTAMENTE el mismo membrete y el mismo bloque de
    // datos del paciente que la primera hoja — nunca una versión reducida.
    // El logo (y el secundario, si tiene) se recorta UNA sola vola aquí,
    // de forma async, para que dibujarMembreteSync() pueda reproducir el
    // membrete de forma síncrona en cada salto de página sin repetir ese
    // recorte async en medio de un bucle.
    var logoCache = null, logoSecCache = null;
    if (tenant.membreteEnTodasLasHojas && !sinMembrete) {
      logoCache = await precargarLogoCache(tenant.logoDataUrl);
      logoSecCache = await precargarLogoCache(tenant.logoSecundarioDataUrl);
    }
    // Dibuja el membrete + bloque de datos del paciente en la página actual
    // (sin agregar una página nueva) — lo usan tanto nuevaPagina() como el
    // "seguro" que se le pasa a doc.autoTable() más abajo (willDrawPage),
    // para el caso en que una tabla larga (ej. una sección con muchísimos
    // exámenes) decida por su cuenta pasar de página mientras se dibuja,
    // sin pasar por nuevaPagina(). Sin este seguro, esa página quedaría sin
    // encabezado — justo lo que el laboratorio pidió evitar siempre. Con
    // sinMembrete, el "encabezado" que se repite es solo el bloque de datos
    // del paciente/orden, nunca el logo ni los datos del laboratorio.
    function dibujarEncabezadoRepetido() {
      var yy = sinMembrete ? margin : dibujarMembreteSync(doc, tenant, margin, logoCache, logoSecCache);
      return dibujarBloqueInformePaciente(yy);
    }
    function nuevaPagina() {
      doc.addPage();
      if (!tenant.membreteEnTodasLasHojas) return margin;
      return dibujarEncabezadoRepetido();
    }

    // Bloque compacto de firma, dibujado justo debajo de cada sección (o
    // examen) con los datos de quien lo validó — así el paciente ve, junto
    // a cada resultado, exactamente quién lo procesó y firmó, en vez de
    // una sola lista de firmas al final que no dice cuál bacteriólogo(a)
    // hizo cuál examen. Es el mismo formato de firma que se usaba antes al
    // cierre del informe, solo que más compacto (se repite varias veces)
    // y con la etiqueta "Validado por" para dejar clara su relación con lo
    // que aparece justo arriba. Devuelve el nuevo valor de "y" tras dibujarlo.
    async function dibujarBloqueFirmaSeccion(f, yInicio) {
      var lineW = 170;
      var yy = yInicio;
      doc.setFont(fontFam, "italic"); doc.setFontSize(7);
      if (estiloDiscreto) doc.setTextColor(0, 0, 0); else doc.setTextColor(140, 140, 140);
      doc.text("Validado por:", margin, yy);
      // Se mide la firma ANTES de decidir cuánto espacio reservar debajo de
      // "Validado por:" (ver yy += 25 + extra, más abajo) — el laboratorio
      // ajusta este tamaño desde Configuración → Diseño del Reporte de
      // Resultados → "Tamaño de la firma" (50% a 200%, 100% = el tamaño de
      // siempre de 110x28pt). El Math.min(..., 1) sigue evitando ampliarla
      // más allá de su resolución real (para no pixelarla), así que una
      // firma ya pequeña/de baja resolución no se ve peor aunque se suba
      // el porcentaje — solo agranda el recuadro disponible para ella.
      var recorte = null, dw = 0, dh = 0;
      if (f.firmaDataUrl) {
        try {
          recorte = await recortarEspacioSobrante(f.firmaDataUrl);
          var escalaTenant = (tenant.firmaTamanoPorcentaje || 100) / 100;
          var maxW = 110 * escalaTenant, maxH = 28 * escalaTenant;
          var escala = Math.min(maxW / recorte.w, maxH / recorte.h, 1);
          dw = recorte.w * escala; dh = recorte.h * escala;
        } catch (e) { recorte = null; }
      }
      // Caso real reportado ("Validado por:" saliendo tapado por la firma):
      // una firma ancha/alta (hasta 110x28, el tamaño por defecto) centrada
      // en las 170pt de la línea se monta sobre la etiqueta "Validado por:"
      // cuando el espacio vertical entre la etiqueta y la línea es muy
      // chico (antes solo 15pt en total, menos que los 28pt de alto máximo
      // permitido). Los 25pt de siempre ya cubren ese caso por defecto; si
      // el laboratorio agranda la firma más allá de eso (más de 28pt de
      // alto), se reserva el espacio EXTRA exacto que le haga falta, para
      // que nunca tape la etiqueta, sin importar qué tan grande la pida.
      yy += 25 + Math.max(0, dh - 28);
      if (recorte) {
        // Con el tamaño de firma ahora permitido hasta 400% (antes 200%),
        // una firma ya ancha puede terminar más ancha que la propia línea
        // decorativa (170pt) — está bien que la sobrepase un poco (así se
        // ve en documentos reales), pero nunca debe empezar ANTES del
        // margen izquierdo de la página, donde se vería cortada o montada
        // sobre otro contenido.
        var xImgFirma = Math.max(margin, margin + (lineW - dw) / 2);
        try { doc.addImage(recorte.url, "PNG", xImgFirma, yy + 6 - dh, dw, dh); } catch (e) {}
      }
      doc.setDrawColor(180, 180, 180); doc.line(margin, yy + 8, margin + lineW, yy + 8);
      doc.setFont(fontFam, estiloDiscreto ? "normal" : "bold"); doc.setFontSize(8.5);
      if (estiloDiscreto) doc.setTextColor(0, 0, 0); else doc.setTextColor(20, 20, 20);
      doc.text(f.nombre, margin, yy + 19);
      doc.setFont(fontFam, "normal"); doc.setFontSize(7.5);
      if (estiloDiscreto) doc.setTextColor(0, 0, 0); else doc.setTextColor(90, 90, 90);
      doc.text(C.tituloFirmaProfesional(tenant.pais), margin, yy + 29);
      // La Universidad va en su propia línea, debajo del Registro
      // Profesional (antes iban juntas en una sola línea separadas por
      // "·" — con nombres largos de universidad quedaba apretado y poco
      // prolijo). Cada credencial presente sube el alto del bloque para
      // que la firma del siguiente firmante nunca quede encima.
      var credenciales = [];
      if (f.registroProfesional) credenciales.push("Registro Profesional: " + f.registroProfesional);
      if (f.universidad) credenciales.push("Universidad: " + f.universidad);
      var alto = 42;
      if (credenciales.length) {
        doc.setFont(fontFam, "italic"); doc.setFontSize(7);
        if (estiloDiscreto) doc.setTextColor(0, 0, 0); else doc.setTextColor(120, 120, 120);
        credenciales.forEach(function (linea, i) { doc.text(linea, margin, yy + 39 + i * 9); });
        alto = 42 + credenciales.length * 9;
      }
      return yy + alto;
    }

    // Estilo "discreto" del encabezado de datos del paciente (opción en
    // Configuración → Diseño del Reporte de Resultados, pedida puntual por
    // un cliente): sin el título "Informe de Resultados…", y el aviso de
    // "Informe Parcial" no sale arriba sino debajo de la firma del
    // bacteriólogo(a) en la última hoja (ver más abajo, junto al bloque de
    // firmas), indicando qué examen específico sigue pendiente. El aviso
    // de "Resultado Preliminar" sí se queda arriba en ambos estilos.
    var estiloDiscreto = !!tenant.datosPacienteEstiloDiscreto;
    // Algunos laboratorios prefieren no mostrarle al paciente la columna
    // "Interpretación" (Normal/Alto/Bajo, etc.) — opción en Configuración
    // → Diseño del Reporte de Resultados. Los resultados fuera de rango
    // se siguen viendo igual: solo cambia negrita/tamaño en la columna
    // "Resultado", ya no hay una columna aparte que lo repita en palabras.
    var ocultarInterpretacion = !!tenant.ocultarInterpretacion;
    // Igual que "Interpretación": algunos laboratorios prefieren no
    // mostrar la columna "Valor de Referencia" en la tabla de resultados.
    var ocultarValorReferencia = !!tenant.ocultarValorReferencia;
    // Índices de columna calculados según cuáles de las dos columnas
    // opcionales queden activas — "Parámetro" y "Resultado" siempre están,
    // en ese orden; las demás se agregan solo si el laboratorio las dejó
    // activas, y sus índices se recorren para que didParseCell (más abajo)
    // sepa siempre a qué columna aplicar cada estilo, sin importar cuáles
    // de las dos estén presentes.
    var colValorReferencia = ocultarValorReferencia ? -1 : 2;
    var colInterpretacion = ocultarInterpretacion ? -1 : (ocultarValorReferencia ? 2 : 3);
    var numColumnasTabla = 2 + (ocultarValorReferencia ? 0 : 1) + (ocultarInterpretacion ? 0 : 1);
    // Título del informe + aviso de preliminar/parcial + bloque de datos
    // del paciente (nombre, documento, edad/sexo/EPS a la izquierda; N° de
    // orden, convenio, fechas, médico remitente y procedencia a la
    // derecha). Se extrae a su propia función para poder repetirlo TAL
    // CUAL en cada hoja adicional cuando el laboratorio activa "Repetir el
    // encabezado en todas las hojas" (ver nuevaPagina más arriba) — antes
    // esa repetición era una versión reducida y distinta a la de la
    // primera hoja.
    function dibujarBloqueInformePaciente(yInicial) {
      var y = yInicial;
      // El título "INFORME DE RESULTADOS DE LABORATORIO CLÍNICO" que iba
      // aquí se quitó a pedido explícito: es información obvia por sí sola
      // (el paciente ya sabe qué documento está viendo, y el membrete de
      // arriba ya identifica al laboratorio) y solo restaba espacio/se
      // veía recargado — un informe más limpio y premium no lo necesita.
      // El aviso de preliminar/parcial va en su PROPIA línea debajo del
      // título (antes iba a la derecha, en la misma línea que el título, y
      // con textos largos las dos frases se montaban una sobre la otra).
      // Paciente Animal (ver "🐾 Duplicar para Veterinaria" en Catálogo y
      // tipoPaciente en el paciente): el informe lleva un sello bien
      // visible para que nunca se confunda con uno humano, aunque use la
      // misma plantilla/colores del laboratorio.
      var esAnimalPdf = patient.tipoPaciente === "animal";
      if (esAnimalPdf) {
        doc.setFont(fontFam, "bold"); doc.setFontSize(9.5); doc.setTextColor(5, 150, 105);
        doc.text("🐾 INFORME VETERINARIO", margin, y);
        y += 11;
      }
      if (modo === "preliminar") {
        doc.setFont(fontFam, "bold"); doc.setFontSize(9.5); doc.setTextColor(201, 126, 13);
        doc.text("RESULTADO PRELIMINAR — SUJETO A VALIDACIÓN FINAL", margin, y);
        y += 11;
      } else if (order.estadoGeneral !== "validado" && !estiloDiscreto) {
        doc.setFont(fontFam, "bold"); doc.setFontSize(9.5); doc.setTextColor(201, 126, 13);
        doc.text("INFORME PARCIAL — HAY EXÁMENES EN PROCESO", margin, y);
        y += 11;
      } else {
        y += 3;
      }

      // El nombre y el documento del paciente van destacados, cada uno en
      // su propia línea, más grandes y en negrita — son los dos datos que
      // primero se buscan al leer el informe — en vez de mezclados en la
      // misma cuadrícula chica que el resto de los datos. La columna
      // derecha (N° de orden, fecha, médico, procedencia) arranca desde el
      // mismo punto de partida que el nombre, no desde abajo del documento
      // — si no, queda un hueco vacío arriba a la derecha y el bloque se ve
      // descuadrado.
      var yInfoStart = y;
      var col1 = margin, col2 = pageW / 2 + 10;

      // Estilo discreto: el nombre lleva su propia etiqueta "Nombre:" (antes
      // salía suelto, sin decir qué dato es) y, junto con el documento, se
      // imprime en negro puro y peso normal — no negrita — igual que el
      // resto del bloque de datos del paciente, pedido puntual de un cliente
      // para que el informe se lea bien incluso con una impresora floja.
      // Un nombre muy largo (varios nombres/apellidos) podía desbordarse
      // hasta montarse encima de la columna derecha (N° de Orden) — se
      // reduce el tamaño de letra lo necesario para que siempre quepa en el
      // ancho disponible antes de esa columna, en vez de dibujarse sin
      // límite de ancho.
      var nombreTexto = (estiloDiscreto ? "Nombre: " : "") + U.nombreCompleto(patient);
      var anchoDisponibleNombre = col2 - col1 - 10;
      var fsNombre = 12.5;
      doc.setFont(fontFam, estiloDiscreto ? "normal" : "bold");
      doc.setFontSize(fsNombre);
      while (doc.getTextWidth(nombreTexto) > anchoDisponibleNombre && fsNombre > 8) {
        fsNombre -= 0.5;
        doc.setFontSize(fsNombre);
      }
      if (estiloDiscreto) doc.setTextColor(0, 0, 0); else doc.setTextColor(20, 20, 20);
      doc.text(nombreTexto, col1, y);
      y += 12;
      doc.setFont(fontFam, estiloDiscreto ? "normal" : "bold"); doc.setFontSize(10.5);
      if (estiloDiscreto) doc.setTextColor(0, 0, 0); else doc.setTextColor(50, 50, 50);
      doc.text(C.documentoVisible(tenant, patient), col1, y);
      y += 11;

      doc.setFont(fontFam, "normal");
      doc.setFontSize(estiloDiscreto ? 9 : 9.5);
      if (estiloDiscreto) doc.setTextColor(0, 0, 0); else doc.setTextColor(30, 30, 30);
      var edad = U.edadTexto(patient);
      // Qué datos adicionales van en el reporte, elegido en Configuración
      // → "Diseño del Reporte de Resultados". Nombre, documento, N° de
      // orden y fecha son siempre obligatorios (son los identificadores
      // básicos de cualquier informe clínico); estos 4 son opcionales —
      // "true" salvo que el laboratorio los haya apagado explícitamente,
      // para no cambiar nada a quien nunca tocó esta configuración.
      var campos = tenant.camposReporte || {};
      var left = [];
      // Estilo discreto: "Edad:" y "Sexo:" en su propia fila cada uno (en
      // vez de "Edad / Sexo: 52 años / Masculino" en una sola), pedido
      // puntual de un cliente.
      if (campos.edadSexo !== false) {
        if (estiloDiscreto) { left.push(["Edad:", edad]); left.push(["Sexo:", patient.sexo]); }
        else left.push(["Edad / Sexo:", edad + " / " + patient.sexo]);
      }
      if (patient.fechaNacimiento) {
        left.push(["Fecha de Nacimiento:", new Date(patient.fechaNacimiento + "T00:00:00").toLocaleDateString("es-CO", { day: "2-digit", month: "short", year: "numeric" })]);
      }
      if (esAnimalPdf) {
        if (patient.especie) left.push(["Especie:", patient.especie]);
        if (patient.raza) left.push(["Raza:", patient.raza]);
        if (patient.colorSenas) left.push(["Color / Señas:", patient.colorSenas]);
        if (patient.dueno && patient.dueno.nombre) left.push(["Dueño/Responsable:", patient.dueno.nombre]);
      } else if (patient.pais === "CO" && campos.eps !== false) left.push(["EPS / Asegurador:", patient.eps || "Particular"]);
      var right = [["N° de Orden:", order.numeroOrden]];
      // El convenio/empresa aliada va como un dato más de la orden, en la
      // misma cuadrícula y con el mismo formato que el resto (nunca una
      // insignia aparte) — así nunca queda flotando por encima de estos
      // otros campos (bug real reportado: se montaba sobre "N° de Orden" y
      // las fechas).
      if (order.convenioNombre) right.push(["Convenio:", order.convenioNombre]);
      // Solo se imprime si el convenio de esta orden lo activó
      // explícitamente ("Mostrar el N° de Autorización…" en su formulario)
      // Y la orden de verdad tiene uno capturado — la mayoría de órdenes
      // (particulares, o un convenio que no lo pidió) nunca lo muestran.
      if (convenioOrden && convenioOrden.mostrarNumeroAutorizacion && order.numAutorizacion) right.push(["N° de Autorización:", order.numAutorizacion]);
      right.push(["Fecha de Orden:", U.fmtFecha(order.fechaOrden)]);
      right.push(["Fecha de Impresión:", U.fmtFecha(new Date().toISOString())]);
      if (campos.medico !== false) right.push(["Médico Remitente:", order.medicoRemitente || "—"]);
      if (campos.procedencia !== false) right.push(["Procedencia:", order.procedencia || "—"]);
      if (campos.tomadoPor !== false && order.tomadoPor) right.push(["Tomado por:", order.tomadoPor]);
      // Los datos del paciente van en negrita (etiqueta y valor) para un
      // informe con más carácter profesional, en vez de valores en fuente
      // normal más discretos. El valor arranca a un ancho fijo desde el
      // inicio de la etiqueta — con etiquetas cortas ("Edad / Sexo:") se ve
      // bien alineado, pero una más larga ("EPS / Asegurador:", "Fecha de
      // Impresión:") no cabía en ese ancho fijo y el valor quedaba montado
      // encima del final de la etiqueta (bug real reportado). Ahora el valor
      // arranca justo después del ancho real de CADA etiqueta (medido con la
      // misma fuente/tamaño ya aplicados), con un margen fijo, así nunca se
      // solapan sin importar qué tan larga sea.
      doc.setFont(fontFam, estiloDiscreto ? "normal" : "bold");
      left.forEach(function (row, i) {
        doc.text(row[0], col1, y + i * 11);
        doc.text(String(row[1]), col1 + doc.getTextWidth(row[0]) + 6, y + i * 11);
      });
      right.forEach(function (row, i) {
        doc.text(row[0], col2, yInfoStart + i * 11);
        doc.text(String(row[1]), col2 + doc.getTextWidth(row[0]) + 6, yInfoStart + i * 11);
      });
      return Math.max(y + left.length * 11, yInfoStart + right.length * 11) + 8;
    }
    y = dibujarBloqueInformePaciente(y);
    // Alto fijo del bloque membrete + datos del paciente, tal como se ve en
    // esta misma página — es idéntico en cualquier otra hoja (mismo tenant,
    // mismo paciente, misma orden), así que sirve como margen superior fijo
    // para las tablas de abajo (ver "margin: { top: ... }" en los
    // doc.autoTable() de esta función), reservando exactamente ese espacio
    // cuando una tabla decide, por su cuenta, pasar de página.
    var alturaEncabezadoPagina = y;
    // Mismo seguro que nuevaPagina(), pero para cuando es doc.autoTable() —
    // no el código de esta función — quien decide agregar la página: se le
    // pasa como margin.top (para que reserve el espacio) y willDrawPage
    // (para que de verdad se dibuje el encabezado ahí). Sin repetir
    // encabezado, se deja el margen tal como estaba siempre (sin "top").
    var autoTableMargin = tenant.membreteEnTodasLasHojas ? { top: alturaEncabezadoPagina, left: margin, right: margin, bottom: footerReserva } : { left: margin, right: margin, bottom: footerReserva };
    function willDrawPageSeguro(data) {
      if (data.pageNumber > 1 && tenant.membreteEnTodasLasHojas) dibujarEncabezadoRepetido();
    }

    var examsToShow = order.examenes.filter(function (ex) {
      var listos = ex.estado === "validado" || ex.estado === "remitido";
      if (modo === "preliminar") return listos || ex.estado === "preliminar";
      return listos;
    });

    var referidos = examsToShow.filter(function (ex) { return ex.estado === "remitido"; });
    var procesados = examsToShow.filter(function (ex) { return ex.estado !== "remitido"; });

    var bySeccion = {};
    procesados.forEach(function (ex) { (bySeccion[ex.seccion] = bySeccion[ex.seccion] || []).push(ex); });
    // Respeta el orden de exámenes que el laboratorio haya personalizado
    // (tenant.ordenExamenes), en vez del orden en que se agregaron a la orden.
    Object.keys(bySeccion).forEach(function (seccionId) {
      bySeccion[seccionId] = C.ordenarPorExamen(bySeccion[seccionId], tenant, function (ex) { return ex.examId; });
    });

    // Antes, un examen de la MISMA sección que todavía no estaba listo
    // simplemente desaparecía del informe sin dejar ningún rastro — si la
    // sección ya tenía al menos un examen validado, el PDF se generaba con
    // esa sección "incompleta" sin ninguna señal de que faltaba algo, salvo
    // un aviso genérico al final del informe (sin decir de qué sección).
    // Ahora, solo dentro de una sección que YA tiene algo para mostrar, se
    // agrega una fila "EN PROCESO" por cada examen suyo que aún no está
    // listo — bien visible, como hacen los laboratorios de referencia
    // grandes — para que el bacteriólogo(a) vea de un vistazo qué le falta
    // a esa sección exacta. Una sección que todavía no tiene NADA validado
    // sigue sin aparecer del todo (no tendría sentido mostrar un banner de
    // sección vacío). Un examen remitido a un externo no entra aquí: ya
    // tiene su propio manejo aparte (ver "referidos").
    var pendientesPorSeccion = {};
    order.examenes.forEach(function (ex) {
      if (examsToShow.indexOf(ex) !== -1 || ex.estado === "remitido") return;
      if (!bySeccion[ex.seccion]) return;
      (pendientesPorSeccion[ex.seccion] = pendientesPorSeccion[ex.seccion] || []).push(ex);
    });

    // Firmar sección por sección solo tiene sentido cuando el laboratorio
    // tiene MÁS DE UN Bacteriólogo(a)/Bioanalista — ahí sí hace falta dejar
    // claro cuál de ellos validó cuál sección. Con uno solo (o ninguno
    // registrado con ese rol, ej. lo valida el mismo Administrador), repetir
    // su firma debajo de cada sección es puro ruido: el respaldo de más
    // abajo ya deja UNA sola firma general al final de todo el informe.
    var totalBacteriologos = S.listUsers(tenant.id).filter(function (u) { return u.rol === "bacteriologo" && u.activo !== false; }).length;
    var firmaUnicaAlFinal = totalBacteriologos <= 1;

    // Se recorre con un "for" normal (no .forEach) porque, al final de cada
    // sección, hay que dibujar el bloque de firma de quien la validó, y eso
    // requiere "await" (recortarEspacioSobrante es async) — .forEach no
    // espera callbacks async, así que las firmas quedarían fuera de orden.
    var huboFirmaPorSeccion = false;
    // Respeta el orden de secciones que el laboratorio haya personalizado
    // (tenant.ordenSecciones, ver Configuración → Diseño del Reporte de
    // Resultados) — antes salían en el orden en que esta orden en
    // particular las fue acumulando (Object.keys de un objeto armado
    // sobre la marcha), que depende de en qué secuencia se agregó cada
    // examen y por eso dos órdenes con las mismas secciones podían salir
    // en un orden distinto cada vez.
    var seccionIds = C.ordenarSecciones(Object.keys(bySeccion), tenant);
    for (var seccionIdx = 0; seccionIdx < seccionIds.length; seccionIdx++) {
      var seccionId = seccionIds[seccionIdx];
      // Los parámetros tipo "panel" (antibiograma/alergia) no encajan en la
      // tabla de un solo valor por fila — se recogen aparte para armarles su
      // propia tabla, justo después de la tabla principal de la sección.
      var panelesDeSeccion = [];
      // Se agrupan los parámetros por examen. Ya no hay una columna "Examen"
      // aparte de "Parámetro": con exámenes de un solo parámetro (la mayoría
      // en Química) esas dos columnas mostraban casi el mismo texto una al
      // lado de la otra y se veía redundante. Ahora el nombre del examen (y
      // su método, si lo tiene) van como una fila-título en negrita que
      // abarca todo el ancho de la tabla — el mismo formato que usan los
      // laboratorios de referencia grandes para reportes de panel — y debajo
      // van sus parámetros, cada uno con su propio nombre en la columna
      // "Parámetro". Todo esto se calcula ANTES de dibujar el banner de la
      // sección para poder decidir si hace falta pasar de página antes de
      // empezar — así nunca queda el banner solo, sin ninguna fila debajo,
      // al fondo de una página.
      var grupos = [];
      var examIdsConGrupo = {};
      bySeccion[seccionId].forEach(function (ex) {
        var exCat = C.examenParaPaciente(ex.examId, tenant, patient, C.categoriasDeValores(ex.valores));
        var metodoTexto = C.examenEfectivo(ex.examId, tenant).metodo || "";
        var filas = [];
        // Un parámetro puede traer un "grupo" (ej. "1. Examen Macroscópico")
        // para organizar un examen con muchos campos en subsecciones claras
        // dentro de su propia tabla — ver el campo "Grupo / Subsección"
        // opcional al agregar un Campo Personalizado, y la Plantilla
        // Profesional de Coprológico. Un examen sin ningún parámetro
        // agrupado (la gran mayoría) se sigue viendo exactamente igual que
        // siempre, sin ninguna fila de más.
        var grupoAnteriorPdf = null;
        exCat.parametros.forEach(function (p) {
          // Un parámetro puramente AUXILIAR (ej. el Control o el ISI de un
          // Tiempo de Protrombina, que solo sirven para calcular el I.N.R.
          // y no son en sí mismos un resultado clínico para el paciente)
          // puede marcarse para no aparecer en el informe EN ABSOLUTO —
          // ni su nombre ni su valor — a diferencia de "No mostrar en el
          // informe"/"No mostrar la interpretación", que solo ocultan esas
          // dos columnas puntuales pero siguen mostrando la fila. El valor
          // capturado sigue existiendo y sigue usándose con normalidad en
          // cualquier Valor Calculado que lo necesite (ver recalcularCalculados
          // en views-results.js) — solo desaparece del PDF.
          if (p.ocultarFilaEnInforme) return;
          if (p.tipo === "panel") {
            var entry = ex.valores.filter(function (v) { return v.codigo === p.codigo; })[0];
            var items = C.parsePanelValor(entry ? entry.valor : "");
            // Un cultivo con 2 o más microorganismos aislados (ej. una
            // infección mixta) necesita su propio antibiograma por germen —
            // ver "ANTIBIOGRAMA POR MICROORGANISMO" en catalog.js. Con 0 o 1
            // germen (la gran mayoría de cultivos) la tabla sale exactamente
            // igual que siempre, sin ninguna columna de más.
            var organismosPanel = p.panelTipo === "antibiograma" ? C.organismosDeExamen(exCat, ex.valores) : [];
            if (items.length) panelesDeSeccion.push({ exNombre: exCat.nombre, exId: ex.examId, p: p, items: items, organismos: organismosPanel, nOrganismos: organismosPanel.length || 1 });
            return;
          }
          if (p.grupo && p.grupo !== grupoAnteriorPdf) {
            filas.push({ subgrupo: sanitizarTextoPDF(p.grupo), lineas: 1 });
          }
          grupoAnteriorPdf = p.grupo || null;
          var val = (ex.valores.filter(function (v) { return v.codigo === p.codigo; })[0] || {}).valor || "-";
          var flag = C.calcularFlag(p, val);
          // Además de la casilla general que oculta la columna entera (ver
          // ocultarValorReferencia arriba), un parámetro puntual puede
          // marcarse para no mostrar SU valor de referencia (ej. un campo
          // donde el laboratorio no quiere revelar el rango al paciente) —
          // en ese caso la columna sigue existiendo para los demás
          // parámetros, solo esta celda queda vacía.
          var ocultarRefParametro = !!p.ocultarEnInforme;
          var refFormateado = ocultarRefParametro ? "" : formatearValorReferencia(p.refText);
          // Igual que arriba pero para "Interpretación": un parámetro
          // puntual puede marcarse para que el paciente no vea esa palabra
          // (ej. una prueba de embarazo cualitativa que el sistema marca
          // ANORMAL solo porque "Negativo" no coincide con el valor
          // "normal" configurado, sin que eso sea clínicamente relevante
          // para el paciente) — la columna sigue existiendo para los demás
          // parámetros del informe.
          var ocultarInterpParametro = !!p.ocultarInterpretacionEnInforme;
          // Ajuste puntual de BIOMOL (ver C.esTenantBiomol): no quiere el
          // "(calculado)" junto al nombre del parámetro en el informe del
          // paciente — para cualquier otro laboratorio se sigue viendo
          // exactamente igual que siempre, ya que para otros sí sirve como
          // aviso de que ese valor no se digitó directamente.
          var fila = [sanitizarTextoPDF(p.nombre) + (p.calculado && !C.esTenantBiomol(tenant) ? " (calculado)" : ""), val + (p.unidad ? " " + p.unidad : "")];
          if (!ocultarValorReferencia) fila.push(refFormateado);
          if (!ocultarInterpretacion) fila.push(ocultarInterpParametro ? "" : (flag.texto || ""));
          filas.push({
            fila: fila,
            // Con la interpretación de este parámetro suprimida para el
            // informe, tampoco debe quedar el "Resultado" resaltado en
            // rojo por esa alerta — si el laboratorio decidió que esa
            // señal no le sirve al paciente en esta prueba puntual, debe
            // desaparecer del todo, no solo la palabra.
            anormal: !ocultarInterpParametro && flag.clase !== "" && flag.clase !== "normal",
            // Parámetros con varios rangos de interpretación (ver arriba)
            // ocupan varias líneas en la columna "Valor de Referencia" — se
            // cuentan para que la estimación de espacio de la página no se
            // quede corta y termine cortando la fila a la mitad. Si esa
            // columna está oculta, no ocupa espacio de más.
            lineas: ocultarValorReferencia ? 1 : Math.max(1, refFormateado.split("\n").length)
          });
        });
        if (filas.length) { grupos.push({ nombre: sanitizarTextoPDF(exCat.nombre), metodo: sanitizarTextoPDF(metodoTexto), filas: filas }); examIdsConGrupo[ex.examId] = true; }
      });

      (pendientesPorSeccion[seccionId] || []).forEach(function (exPend) {
        var catPend = C.examenEfectivo(exPend.examId, tenant);
        grupos.push({ nombre: sanitizarTextoPDF(catPend ? catPend.nombre : exPend.examId), metodo: "", filas: [], pendiente: true });
      });

      // Alto estimado de un grupo: su fila-título + (opcional) su fila de
      // método + una fila por parámetro (cada una según cuántas líneas
      // ocupe su valor de referencia, no siempre 1).
      function altoGrupo(g) {
        var filasAlto = g.filas.reduce(function (sum, f) { return sum + f.lineas; }, 0);
        return ((colapsaNombreGrupo(g) ? 0 : 1) + (g.metodo ? 1 : 0) + filasAlto) * ROW_H;
      }
      // Un examen de un solo parámetro (la mayoría en Química: Glicemia,
      // Urea, Creatinina...) repetía su nombre dos veces: una vez como
      // fila-título en negrita, y otra vez abajo como el nombre del único
      // parámetro — casi siempre el mismo texto, uno encima del otro (ej.
      // "Glicemia" / "glicemia"). Por ahora, solo para Química Sanguínea
      // (a pedido explícito), un examen así se colapsa a UNA sola fila: sin
      // fila-título aparte, con el nombre del examen en negrita directo en
      // la columna "Parámetro" — el mismo formato de una sola línea por
      // analito que usan los informes de los laboratorios de referencia
      // grandes.
      function colapsaNombreGrupo(g) {
        return seccionId === "quimica" && g.filas.length === 1;
      }

      // Antes de dibujar el banner de la sección, se verifica que quepa
      // completo junto con el encabezado de la tabla y al menos el primer
      // examen — si no cabe, se pasa de página ANTES del banner, en vez de
      // dejarlo solo al fondo de la página sin ninguna fila debajo (que es
      // justo lo que se veía feo: el banner de una sección quedando
      // huérfano al final de una página y los resultados empezando recién
      // en la siguiente).
      // Estilo del banner de sección — el bloque sólido con el color de
      // marca es el de siempre, pero un laboratorio puede preferir un
      // estilo más neutro/minimalista sin ese bloque de color (opción en
      // Configuración → "Diseño del Reporte de Resultados"), solo texto en
      // negrita con una línea fina debajo — también un poco más compacto.
      var alturaBanner = tenant.bandaSeccionSinColor ? 18 : 20;
      var altoPrimerGrupo = grupos.length ? altoGrupo(grupos[0]) : 0;
      // Casos reales que motivaron este bloque (reportados como PDFs "feos",
      // con hojas casi en blanco): (1) una sección chica (ej. 2 exámenes de
      // 1 parámetro cada uno) que no cabía completa en lo que quedaba de la
      // hoja actual terminaba partida: el primer examen se quedaba en esta
      // hoja y el resto saltaba a una hoja nueva casi vacía, con un
      // "(continuación)" para un solo examen. (2) un examen con MUCHOS
      // parámetros (ej. un hemograma personalizado con 20 filas) que no
      // cabía ni en lo que quedaba de la hoja actual NI en una hoja nueva
      // completa: como se exigía que cupiera ENTERO antes de dibujar su
      // banner, terminaba empujando la sección completa a la siguiente
      // hoja, dejando la actual con solo el encabezado del paciente y nada
      // más — a veces sin ni siquiera resolverse ahí, repitiendo el
      // problema hoja tras hoja.
      // Ahora se calcula cuánto ocupa la sección COMPLETA (todos sus
      // exámenes) y se decide entre tres casos:
      var alturaTotalSeccion = HEAD_H + grupos.reduce(function (sum, g) { return sum + altoGrupo(g); }, 0);
      var presupuestoHojaNueva = pageBottom - margin;
      // Caso real reportado ("primera hoja casi en blanco"): con una
      // sección grande de un solo examen (ej. Cuadro Hemático con 20+
      // parámetros) que no cabía completa en lo que quedaba de la PRIMERA
      // hoja (ocupada en gran parte por el membrete + datos del paciente),
      // los 3 casos de abajo —pensados para evitar un examen "huérfano"—
      // terminaban moviendo la sección ENTERA a la hoja 2, sin importar
      // cuánto espacio todavía quedara libre en la hoja 1: el informe
      // arrancaba recién en la página 2, con media hoja 1 completamente
      // vacía debajo del encabezado. Antes de aplicar cualquiera de esos 3
      // casos, ahora se revisa si vale la pena: si en la hoja ACTUAL
      // todavía queda espacio útil de sobra (más que el banner + encabezado
      // + un puñado de filas), es mejor usarlo ya mismo y dejar que el
      // reparto normal de abajo (grupos.forEach) y la propia tabla
      // (autoTable) continúen en una hoja nueva lo que no alcance a caber
      // — igual que ya hace el Caso 3 para un examen gigante. Por debajo de
      // ese umbral (poco espacio de sobra, ej. al fondo de una hoja ya
      // avanzada) se mantienen los 3 casos de siempre tal cual, para no
      // perder la protección original contra una sección chica que termina
      // partida con un examen huérfano solo en una hoja nueva casi vacía.
      var espacioDeSobraParaEmpezarAqui = alturaBanner + HEAD_H + ROW_H * 6;
      if (pageBottom - y > espacioDeSobraParaEmpezarAqui) {
        // Espacio de sobra en esta misma hoja: se dibuja aquí, sin forzar
        // ningún salto — ver el comentario de arriba.
      } else if (y + alturaBanner + alturaTotalSeccion > pageBottom && alturaBanner + alturaTotalSeccion <= presupuestoHojaNueva) {
        // Caso 1: la sección ENTERA (banner + todos sus exámenes) no cabe
        // en lo que queda de esta hoja, pero sí cabe completa en una hoja
        // nueva — se pasa la sección completa a la siguiente hoja en vez
        // de partirla dejando un examen huérfano al principio de la
        // siguiente y un hueco grande en el resto de esta.
        y = nuevaPagina();
      } else if (alturaBanner + HEAD_H + altoPrimerGrupo <= presupuestoHojaNueva) {
        // Caso 2 (el de siempre): la sección completa no cabe en una sola
        // hoja, pero su primer examen sí cabe en una hoja nueva — se pasa
        // de hoja solo si hace falta, para no dejarlo huérfano al fondo.
        if (y + alturaBanner + HEAD_H + altoPrimerGrupo > pageBottom) { y = nuevaPagina(); }
      }
      // Caso 3 (ni siquiera el primer examen cabe en una hoja nueva
      // completa, ej. un examen gigante con muchísimos parámetros): no se
      // fuerza ningún salto de hoja aquí — se dibuja donde ya está, y es la
      // propia tabla (autoTable, más abajo) la que reparte sus filas entre
      // hojas repitiendo el encabezado — mejor eso que gastar una hoja
      // entera casi en blanco esperando espacio que nunca va a sobrar.
      // Única excepción: si en la hoja actual no queda ni siquiera espacio
      // para el banner + el encabezado de la tabla + una primera fila, SÍ
      // se pasa de hoja — si no, el banner quedaría huérfano solo, sin
      // ninguna fila debajo en esta hoja (el mismo problema que todo este
      // bloque busca evitar, solo que ahora por muy poco espacio en vez de
      // por un examen grande).
      else if (y + alturaBanner + HEAD_H + ROW_H > pageBottom) {
        y = nuevaPagina();
      }

      if (tenant.bandaSeccionSinColor) {
        if (estiloDiscreto) doc.setTextColor(0, 0, 0); else doc.setTextColor(30, 30, 30);
        doc.setFont(fontFam, "bold"); doc.setFontSize(9.5);
        doc.text(C.seccionNombre(seccionId, tenant).toUpperCase(), margin, y + 9);
        doc.setDrawColor(180, 180, 180); doc.setLineWidth(0.8);
        doc.line(margin, y + 13, pageW - margin, y + 13);
      } else {
        doc.setFillColor(rgbBanda[0], rgbBanda[1], rgbBanda[2]);
        doc.rect(margin, y, pageW - margin * 2, 16, "F");
        doc.setTextColor(255, 255, 255); doc.setFont(fontFam, "bold"); doc.setFontSize(9.5);
        doc.text(C.seccionNombre(seccionId, tenant).toUpperCase(), margin + 6, y + 11);
      }
      y += alturaBanner;

      // Luego se arma la tabla en "trozos" que quepan completos en lo que
      // resta de la página: en un informe con muchos exámenes (20 o más),
      // esto evita que un examen con varios parámetros (ej. un Cuadro
      // Hemático) quede cortado a la mitad entre una página y la siguiente
      // — que es justo lo que más confunde a un médico leyendo el reporte.
      // Solo se salta de página cuando el siguiente examen de verdad no
      // cabe completo, nunca sección por sección, así se usan las menos
      // hojas posibles y todo queda consecutivo.
      var body = [];
      var filaMeta = []; // una entrada por fila de "body", en el mismo orden
      var yEstimado = y;
      function volcarTablaSeccion() {
        if (!body.length) return;
        // Estilo discreto: toda la tabla (encabezados y celdas) arranca en
        // negro puro por defecto — antes usaba el gris tenue por defecto
        // de la librería de tablas, que se ve mal en impresoras de baja
        // calidad. Los casos con significado especial (Resultado en
        // negrita, Interpretación anormal en rojo) se siguen resolviendo
        // aparte, en didParseCell más abajo.
        var stylesTabla = { font: fontFam, fontSize: tamanoBase, cellPadding: 4 };
        if (estiloDiscreto) stylesTabla.textColor = [0, 0, 0];
        var headTabla = ["Parámetro", "Resultado"];
        if (!ocultarValorReferencia) headTabla.push("Valor de Referencia");
        if (!ocultarInterpretacion) headTabla.push("Interpretación");
        doc.autoTable({
          startY: y, margin: autoTableMargin, willDrawPage: willDrawPageSeguro,
          head: [headTabla],
          body: body, theme: "grid", styles: stylesTabla,
          headStyles: { fillColor: [240, 244, 247], textColor: estiloDiscreto ? [0, 0, 0] : 40, fontStyle: "bold" },
          didParseCell: function (data) {
            if (data.section !== "body") return;
            var meta = filaMeta[data.row.index];
            if (!meta || meta.tipo !== "dato") return;
            // El resultado siempre en negrita: es el dato que más le importa
            // leer rápido a un médico remitente en un reporte con muchos
            // parámetros.
            if (data.column.index === 1) data.cell.styles.fontStyle = "bold";
            // Examen de un solo parámetro en Química (ver colapsaNombreGrupo
            // más arriba): el nombre del examen va en negrita en la columna
            // "Parámetro" ya que aquí hace las veces de fila-título.
            if (data.column.index === 0 && meta.nombreDestacado) data.cell.styles.fontStyle = "bold";
            // Examen de un solo parámetro CON método: dejar espacio de
            // sobra en la celda del nombre para la línea pequeña del
            // método que dibuja didDrawCell más abajo.
            if (data.column.index === 0 && meta.metodo) { data.cell.styles.minCellHeight = 24; data.cell.styles.valign = "top"; }
            if (colInterpretacion !== -1 && data.column.index === colInterpretacion && meta.anormal) {
              data.cell.styles.textColor = [214, 69, 69]; data.cell.styles.fontStyle = "bold";
            }
            // Sin columna de Interpretación, el propio "Resultado" se pone
            // en rojo cuando está fuera de rango — para no perder la señal
            // visual de alerta que antes daba esa columna.
            if (colInterpretacion === -1 && data.column.index === 1 && meta.anormal) {
              data.cell.styles.textColor = [214, 69, 69];
            }
            // Estilo discreto (Carreño): "Valor de Referencia" en negro
            // puro y peso normal — sin esta opción, esa columna sale con el
            // gris grisáceo por defecto de la librería de tablas.
            if (colValorReferencia !== -1 && data.column.index === colValorReferencia && estiloDiscreto) {
              data.cell.styles.textColor = [0, 0, 0]; data.cell.styles.fontStyle = "normal";
            }
          },
          // Dibuja el método en letra pequeña y gris, justo debajo del
          // nombre del examen, DENTRO de la misma celda (fila-título de un
          // examen con varios parámetros, o la celda "Parámetro" de uno
          // colapsado a un solo renglón) — nunca como una fila propia con
          // su propia línea divisoria, para que se vea como lo hacen los
          // informes de los laboratorios de referencia grandes.
          didDrawCell: function (data) {
            if (data.section !== "body" || data.column.index !== 0) return;
            var meta = filaMeta[data.row.index];
            if (!meta || !meta.metodo) return;
            doc.setFont(fontFam, "italic"); doc.setFontSize(Math.max(6, tamanoBase - 1.5));
            doc.setTextColor(estiloDiscreto ? 0 : 150, estiloDiscreto ? 0 : 150, estiloDiscreto ? 0 : 150);
            doc.text("Método: " + meta.metodo, data.cell.x + data.cell.padding("left"), data.cell.y + data.cell.height - 5);
          }
        });
        y = doc.lastAutoTable.finalY + 10;
        body = []; filaMeta = [];
      }

      grupos.forEach(function (g) {
        var colapsar = colapsaNombreGrupo(g);
        var necesita = (body.length ? 0 : HEAD_H) + altoGrupo(g);
        if (body.length && yEstimado + necesita > pageBottom) {
          volcarTablaSeccion();
          y = nuevaPagina();
          doc.setFont(fontFam, "italic"); doc.setFontSize(8);
          if (estiloDiscreto) doc.setTextColor(0, 0, 0); else doc.setTextColor(120, 120, 120);
          doc.text(C.seccionNombre(seccionId, tenant).toUpperCase() + " (continuación)", margin, y);
          y += 14;
          yEstimado = y + HEAD_H;
        } else {
          yEstimado += necesita;
        }
        if (!colapsar) {
          // El método (si lo tiene) ya NO sale en su propia fila aparte
          // (con su propio renglón/línea divisoria) — se dibuja pequeño,
          // debajo del nombre, DENTRO de esta misma celda (ver
          // didDrawCell más abajo), como lo hacen los informes de los
          // laboratorios de referencia grandes. minCellHeight le deja
          // espacio de sobra a esa segunda línea sin agrandar la fila de
          // más cuando no hace falta.
          body.push([{
            content: g.nombre + (g.pendiente ? "   🕒 EN PROCESO" : ""), colSpan: numColumnasTabla,
            styles: {
              fillColor: g.pendiente ? [255, 247, 237] : [246, 247, 249],
              textColor: g.pendiente ? [124, 45, 18] : (estiloDiscreto ? [0, 0, 0] : [50, 50, 50]),
              fontStyle: "bold", fontSize: tamanoBase + 0.5, minCellHeight: g.metodo ? 24 : undefined, valign: g.metodo ? "top" : undefined
            }
          }]);
          filaMeta.push({ tipo: "titulo", metodo: g.metodo || "" });
        }
        g.filas.forEach(function (f) {
          if (f.subgrupo) {
            body.push([{ content: f.subgrupo, colSpan: numColumnasTabla, styles: { fillColor: [255, 255, 255], textColor: estiloDiscreto ? [0, 0, 0] : [100, 100, 100], fontStyle: "bold", fontSize: tamanoBase - 0.5 } }]);
            filaMeta.push({ tipo: "subgrupo" });
            return;
          }
          var fila = f.fila;
          if (colapsar) {
            var sufijoCalculado = / \(calculado\)$/.test(fila[0]) ? " (calculado)" : "";
            fila = fila.slice();
            fila[0] = g.nombre + sufijoCalculado;
          }
          body.push(fila);
          filaMeta.push({ tipo: "dato", anormal: f.anormal, nombreDestacado: colapsar, metodo: colapsar ? (g.metodo || "") : "" });
        });
      });
      volcarTablaSeccion();

      panelesDeSeccion.forEach(function (panelInfo) {
        if (y > pageBottom - 47) { y = nuevaPagina(); }
        doc.setFont(fontFam, "bold"); doc.setFontSize(9); doc.setTextColor(rgb[0], rgb[1], rgb[2]);
        doc.text((panelInfo.p.panelTipo === "alergia" ? "PANEL DE ALERGIA" : panelInfo.p.panelTipo === "parasito" ? "PARÁSITOS Y ELEMENTOS PARASITARIOS" : "ANTIBIOGRAMA") + " — " + panelInfo.exNombre, margin, y);
        y += 12;
        // El método solo se repite aquí si ese examen no tiene su propia
        // fila-título en la tabla principal de arriba (ej. un panel de
        // alergia que es 100% panel, sin ningún parámetro normal) — si ya
        // salió junto a su nombre en la tabla, no hace falta mostrarlo de nuevo.
        var metodoPanel = !examIdsConGrupo[panelInfo.exId] ? (C.examenEfectivo(panelInfo.exId, tenant).metodo || "") : "";
        if (metodoPanel) {
          doc.setFont(fontFam, "italic"); doc.setFontSize(7);
          if (estiloDiscreto) doc.setTextColor(0, 0, 0); else doc.setTextColor(140, 140, 140);
          doc.text("Método: " + metodoPanel, margin, y);
          y += 10;
        }
        if (panelInfo.p.panelTipo === "alergia") {
          var interpPorFila = panelInfo.items.map(function (it) {
            return it.valor !== "" && it.valor != null ? C.claseIgE(it.valor) : null;
          });
          doc.autoTable({
            startY: y, margin: autoTableMargin, willDrawPage: willDrawPageSeguro,
            head: [ocultarInterpretacion ? ["Alérgeno", "Clase", "Concentración IgE"] : ["Alérgeno", "Clase", "Concentración IgE", "Interpretación"]],
            body: panelInfo.items.map(function (it, i) {
              var c = interpPorFila[i];
              var filaCompleta = [it.nombre, c ? String(c.clase) : "-", (it.valor || "-") + " kU/L", c ? c.interpretacion : "-"];
              return ocultarInterpretacion ? filaCompleta.slice(0, 3) : filaCompleta;
            }),
            theme: "grid", styles: { font: fontFam, fontSize: tamanoBase, cellPadding: 4, textColor: estiloDiscreto ? [0, 0, 0] : [20, 20, 20] }, headStyles: { fillColor: [240, 244, 247], textColor: estiloDiscreto ? [0, 0, 0] : 40, fontStyle: "bold" },
            didParseCell: function (data) {
              if (data.section !== "body") return;
              var esPositivo = interpPorFila[data.row.index] && interpPorFila[data.row.index].interpretacion === "Positivo";
              if (!ocultarInterpretacion && data.column.index === 3 && esPositivo) {
                data.cell.styles.textColor = [214, 69, 69]; data.cell.styles.fontStyle = "bold";
              }
              // Sin columna de Interpretación, la "Clase" se pone en rojo
              // para un alérgeno positivo, así no se pierde la alerta.
              if (ocultarInterpretacion && data.column.index === 1 && esPositivo) {
                data.cell.styles.textColor = [214, 69, 69]; data.cell.styles.fontStyle = "bold";
              }
            }
          });
        } else if (panelInfo.p.panelTipo === "parasito") {
          // Igual que en un reporte de referencia: si el único ítem es el
          // especial "Negativo", se imprime como una sola línea destacada
          // en vez de una tabla de un solo renglón — así se lee de un
          // vistazo, sin tener que abrir una tabla para saber que no se
          // encontró nada.
          var esSoloNegativo = panelInfo.items.length === 1 && panelInfo.items[0].codigo === C.PARASITO_NEGATIVO_CODIGO;
          if (esSoloNegativo) {
            doc.setFont(fontFam, "bold"); doc.setFontSize(tamanoBase + 0.5);
            if (estiloDiscreto) doc.setTextColor(0, 0, 0); else doc.setTextColor(20, 20, 20);
            doc.text("NEGATIVO PARA PARÁSITOS Y ELEMENTOS PARASITARIOS", margin, y + 6);
            y += 18;
          } else {
            doc.autoTable({
              startY: y, margin: autoTableMargin, willDrawPage: willDrawPageSeguro,
              head: [["Parásito / Elemento Parasitario", "Hallazgo"]],
              body: panelInfo.items.map(function (it) { return [it.nombre, it.resultado || "-"]; }),
              theme: "grid", styles: { font: fontFam, fontSize: tamanoBase, cellPadding: 4, textColor: estiloDiscreto ? [0, 0, 0] : [20, 20, 20] }, headStyles: { fillColor: [240, 244, 247], textColor: estiloDiscreto ? [0, 0, 0] : 40, fontStyle: "bold" },
              columnStyles: { 1: { halign: "center", cellWidth: 90 } },
              // Cualquier parásito reportado (a diferencia de "Negativo",
              // que ya se maneja aparte arriba) es en sí mismo un hallazgo
              // positivo — se resalta en rojo y negrita, sin importar
              // cuántas cruces tenga, igual que una interpretación anormal.
              didParseCell: function (data) {
                if (data.section === "body" && data.column.index === 1 && !estiloDiscreto) {
                  data.cell.styles.textColor = [214, 69, 69]; data.cell.styles.fontStyle = "bold";
                }
              }
            });
          }
        } else if (panelInfo.nOrganismos > 1) {
          // Cultivo polimicrobiano: una columna de resultado (y de CIM, si
          // aplica) POR CADA microorganismo aislado, encabezada con su
          // nombre — igual que lo reportan los laboratorios de referencia
          // grandes para una infección mixta.
          var conCIMMulti = !!tenant.reportarCIM;
          var columnasMulti = ["Antibiótico"];
          var colIndicesResultado = [];
          // Separación bien marcada entre microorganismos (pedido real: "que
          // no dé pie a ninguna duda al médico que lo lee") — cada germen
          // tiene su propio tono de fondo (de la cabecera a la última fila)
          // y un borde grueso de su mismo color a la izquierda, igual que
          // en la pantalla de captura (ver panelTablaHtml en views-results.js).
          var ORGANISMO_FONDO_PDF = [[239, 246, 255], [255, 247, 237], [240, 253, 244], [253, 242, 248], [245, 243, 255]];
          var ORGANISMO_BORDE_PDF = [[96, 165, 250], [251, 146, 60], [74, 222, 128], [244, 114, 182], [167, 139, 250]];
          var colOrganismo = {};
          var colInicioGrupo = {};
          var cursorCol = 1;
          panelInfo.organismos.forEach(function (nombreOrg, orgIdx) {
            columnasMulti.push(sanitizarTextoPDF(nombreOrg));
            colIndicesResultado.push(cursorCol);
            colOrganismo[cursorCol] = orgIdx;
            colInicioGrupo[cursorCol] = true;
            cursorCol += 1;
            if (conCIMMulti) { columnasMulti.push("CIM (µg/mL)"); colOrganismo[cursorCol] = orgIdx; cursorCol += 1; }
          });
          var resultadosPorFila = panelInfo.items.map(function (it) { return C.resultadosItemAntibiograma(it, panelInfo.nOrganismos); });
          var cimsPorFila = panelInfo.items.map(function (it) { return C.cimsItemAntibiograma(it, panelInfo.nOrganismos); });
          doc.autoTable({
            startY: y, margin: autoTableMargin, willDrawPage: willDrawPageSeguro,
            head: [columnasMulti],
            body: panelInfo.items.map(function (it, i) {
              var fila = [it.nombre];
              resultadosPorFila[i].forEach(function (r, orgIdx) {
                fila.push(r || "-");
                if (conCIMMulti) fila.push(cimsPorFila[i][orgIdx] || "-");
              });
              return fila;
            }),
            theme: "grid", styles: { font: fontFam, fontSize: tamanoBase, cellPadding: 4, textColor: estiloDiscreto ? [0, 0, 0] : [20, 20, 20] }, headStyles: { fillColor: [240, 244, 247], textColor: estiloDiscreto ? [0, 0, 0] : 40, fontStyle: "bold" },
            didParseCell: function (data) {
              var orgIdx = colOrganismo[data.column.index];
              if (orgIdx != null) {
                if (!estiloDiscreto) data.cell.styles.fillColor = ORGANISMO_FONDO_PDF[orgIdx % ORGANISMO_FONDO_PDF.length];
                if (colInicioGrupo[data.column.index]) {
                  data.cell.styles.lineWidth = { top: 0.1, right: 0.1, bottom: 0.1, left: 1.3 };
                  data.cell.styles.lineColor = estiloDiscreto ? [0, 0, 0] : ORGANISMO_BORDE_PDF[orgIdx % ORGANISMO_BORDE_PDF.length];
                }
              }
              if (data.section !== "body") return;
              var orgIdxResultado = colIndicesResultado.indexOf(data.column.index);
              if (orgIdxResultado === -1) return;
              if (resultadosPorFila[data.row.index][orgIdxResultado] === "Resistente") {
                data.cell.styles.textColor = [214, 69, 69]; data.cell.styles.fontStyle = "bold";
              }
            }
          });
        } else {
          // La columna de CIM (Concentración Inhibitoria Mínima) solo se
          // imprime si el laboratorio la activó en Configuración — la
          // mayoría trabaja solo con disco-difusión (Sensible/Intermedio/
          // Resistente) y no necesita esta columna extra.
          var conCIM = !!tenant.reportarCIM;
          doc.autoTable({
            startY: y, margin: autoTableMargin, willDrawPage: willDrawPageSeguro,
            head: [conCIM ? ["Antibiótico", "Resultado", "CIM (µg/mL)"] : ["Antibiótico", "Resultado"]],
            body: panelInfo.items.map(function (it) { return conCIM ? [it.nombre, it.resultado || "-", it.cim || "-"] : [it.nombre, it.resultado || "-"]; }),
            theme: "grid", styles: { font: fontFam, fontSize: tamanoBase, cellPadding: 4, textColor: estiloDiscreto ? [0, 0, 0] : [20, 20, 20] }, headStyles: { fillColor: [240, 244, 247], textColor: estiloDiscreto ? [0, 0, 0] : 40, fontStyle: "bold" },
            didParseCell: function (data) {
              if (data.section === "body" && data.column.index === 1 && panelInfo.items[data.row.index] && panelInfo.items[data.row.index].resultado === "Resistente") {
                data.cell.styles.textColor = [214, 69, 69]; data.cell.styles.fontStyle = "bold";
              }
            }
          });
        }
        if (!esSoloNegativo) y = doc.lastAutoTable.finalY + 10;
      });

      // Las observaciones que el bacteriólogo(a) escribió en cada examen al
      // validarlo (ej. "muestra tomada por sonda urinaria") también deben
      // salir en el reporte que recibe el paciente, no solo en la pantalla.
      var obsExams = bySeccion[seccionId].filter(function (ex) { return ex.observaciones; });
      if (obsExams.length) {
        doc.setFont(fontFam, "italic"); doc.setFontSize(8);
        if (estiloDiscreto) doc.setTextColor(0, 0, 0); else doc.setTextColor(80, 80, 80);
        obsExams.forEach(function (ex) {
          var exCat = C.examenEfectivo(ex.examId, tenant);
          var texto = (obsExams.length > 1 ? sanitizarTextoPDF(exCat.nombre) + " — " : "") + "Observaciones: " + sanitizarTextoPDF(ex.observaciones);
          var lineas = doc.splitTextToSize(texto, pageW - margin * 2);
          if (y + lineas.length * 10 > 750) { y = nuevaPagina(); }
          doc.text(lineas, margin, y);
          y += lineas.length * 10 + 3;
        });
      }
      y += 8;

      // Firma de quien validó ESTA sección, justo aquí debajo de sus
      // resultados — no al final del informe junto con la de todos los
      // demás exámenes, que confunde cuál bacteriólogo(a) hizo cuál
      // examen. Si la sección tiene exámenes validados por más de una
      // persona, salen varios bloques de firma seguidos, uno por cada
      // quien validó. Las secciones sin ningún examen validado (ej. 100%
      // preliminares) se quedan sin firma aquí — si el informe completo
      // termina así, más abajo hay un respaldo con la firma general del
      // laboratorio.
      var validadosSeccion = bySeccion[seccionId].filter(function (ex) { return ex.estado === "validado"; });
      if (validadosSeccion.length && !firmaUnicaAlFinal) {
        var firmantesSeccion = firmantesDe(order, tenant, validadosSeccion);
        // Cuando una sección tiene MÁS DE UN bioanalista firmando (ej. uno
        // procesó Hematología Completa y otro el Extendido de Sangre
        // Periférica), antes se revisaba el espacio disponible UNA FIRMA A
        // LA VEZ — si la sección ya venía repartida en varias hojas (por
        // una tabla larga) y quedaba espacio para la primera firma pero no
        // para la segunda, esa segunda firma quedaba "huérfana": saltaba
        // SOLA a una hoja nueva (con el membrete completo repetido encima,
        // si el laboratorio activó "Repetir el encabezado en todas las
        // hojas"), dejando una hoja que se veía a medio llenar/desordenada
        // antes de que la siguiente sección retomara el informe (bug real
        // reportado: hojas con un solo bloque de firma solitario y mucho
        // espacio en blanco). Ahora se calcula el alto de TODAS las firmas
        // de esta sección juntas, y si no caben completas aquí pero sí
        // caben completas en una hoja nueva, se salta UNA sola vez antes de
        // dibujar la primera — así nunca queda una a mitad de camino.
        var ALTO_FIRMA = 74;
        var alturaTotalFirmas = firmantesSeccion.length * ALTO_FIRMA;
        if (y + alturaTotalFirmas > pageBottom && alturaTotalFirmas <= pageBottom - margin) {
          y = nuevaPagina();
        }
        for (var vsi = 0; vsi < firmantesSeccion.length; vsi++) {
          if (y > pageBottom - ALTO_FIRMA) { y = nuevaPagina(); }
          y = await dibujarBloqueFirmaSeccion(firmantesSeccion[vsi], y);
          huboFirmaPorSeccion = true;
        }
      }
    }

    if (referidos.length) {
      if (y > pageBottom - 57) { y = nuevaPagina(); }
      doc.setFillColor(90, 90, 90);
      doc.rect(margin, y, pageW - margin * 2, 16, "F");
      doc.setTextColor(255, 255, 255); doc.setFont(fontFam, "bold"); doc.setFontSize(9.5);
      doc.text("EXÁMENES PROCESADOS POR LABORATORIO DE REFERENCIA", margin + 6, y + 11);
      y += 24;
      doc.autoTable({
        startY: y, margin: autoTableMargin, willDrawPage: willDrawPageSeguro,
        head: [["Examen", "Laboratorio de Referencia", "Nota"]],
        body: referidos.map(function (ex) {
          var exCat = C.examenEfectivo(ex.examId, tenant);
          return [exCat.nombre, ex.laboratorioRemision || "—", "Ver informe original anexo en las páginas siguientes"];
        }),
        theme: "grid", styles: { font: fontFam, fontSize: tamanoBase, cellPadding: 4, textColor: estiloDiscreto ? [0, 0, 0] : [20, 20, 20] }, headStyles: { fillColor: [240, 244, 247], textColor: estiloDiscreto ? [0, 0, 0] : 40, fontStyle: "bold" }
      });
      y = doc.lastAutoTable.finalY + 18;
    }

    // Este bloque dibuja la firma única de cierre del informe. Se usa en
    // dos casos: (1) el laboratorio tiene un solo Bacteriólogo(a)/
    // Bioanalista (firmaUnicaAlFinal), donde repetir su firma sección por
    // sección no aporta nada, así que directamente se saltó ese dibujado
    // arriba y todo el informe cierra con una sola firma acá; (2) ninguna
    // sección tuvo firma propia (ej. una orden 100% remitida a laboratorios
    // externos, o un informe preliminar sin nada validado todavía) — un
    // RESPALDO para que el informe nunca salga sin ningún nombre
    // responsable.
    if (!huboFirmaPorSeccion) {
      var firmantes = firmantesDe(order, tenant, examsToShow);
      y += 16;
      for (var fi = 0; fi < firmantes.length; fi++) {
        if (y > pageBottom - 74) { y = nuevaPagina(); }
        y = await dibujarBloqueFirmaSeccion(firmantes[fi], y);
      }
    }

    // Estilo discreto: el aviso de "Informe Parcial" no va arriba del todo
    // (ver más arriba) sino AQUÍ, debajo de la firma del bacteriólogo(a),
    // en la última hoja — e indica cuáles exámenes específicos siguen
    // pendientes, en vez de solo avisar que "hay exámenes en proceso" sin
    // decir cuáles.
    if (estiloDiscreto && modo !== "preliminar" && order.estadoGeneral !== "validado") {
      var pendientes = order.examenes.filter(function (ex) { return examsToShow.indexOf(ex) === -1; });
      var nombresPendientes = pendientes.map(function (ex) { return C.examenEfectivo(ex.examId, tenant).nombre; });
      if (y > pageBottom - 17) { y = nuevaPagina(); }
      y += 6;
      doc.setFont(fontFam, "bold"); doc.setFontSize(9.5); doc.setTextColor(201, 126, 13);
      doc.text("INFORME PARCIAL — HAY EXÁMENES EN PROCESO", margin, y);
      y += 12;
      if (nombresPendientes.length) {
        doc.setFont(fontFam, "normal"); doc.setFontSize(8.5);
        if (estiloDiscreto) doc.setTextColor(0, 0, 0); else doc.setTextColor(90, 90, 90);
        var lineasPendientes = doc.splitTextToSize("Pendiente(s): " + nombresPendientes.join(", ") + ".", pageW - margin * 2);
        doc.text(lineasPendientes, margin, y);
        y += lineasPendientes.length * 10 + 4;
      }
    }
    // ---- Pie de página fijo, IGUAL en todas las hojas -------------------
    // Antes esto (insignia de QR de verificación, eslogan, pie de página
    // personalizado, aviso legal y numeración) solo se dibujaba una vez, al
    // final de la última hoja, siguiendo el flujo del contenido (justo
    // debajo del bloque de firmas). Ahora se repite IDÉNTICO en todas las
    // hojas del informe, en una posición fija (no depende de dónde haya
    // terminado el contenido de esa hoja) — así el paciente puede verificar
    // cualquier hoja por separado con el mismo QR, y el informe se ve
    // ordenado y consistente de principio a fin, como en los laboratorios
    // de referencia grandes. El límite inferior del contenido normal
    // (pageBottom, más arriba) ya deja siempre esta franja libre.
    var qrDataUrl = null;
    try {
      var qrTexto = "BIOsoft | Verificación de Documento\n" +
        "Laboratorio: " + tenant.nombre +
        "\nPaciente: " + U.nombreCompleto(patient) +
        "\nDocumento: " + C.documentoVisible(tenant, patient) +
        "\nOrden: " + order.numeroOrden + " · " + U.fmtFecha(order.fechaOrden) +
        "\nValidado: " + new Date().toLocaleString("es-CO") +
        "\nVálido si coincide con el paciente y la fecha del informe.";
      qrDataUrl = buildQrDataUrl(qrTexto, 220);
    } catch (e) {}

    function dibujarPiePagina(numPagina, totalPaginas) {
      var footerTop = pageH - footerReserva;
      // Línea divisoria sutil, para separar visualmente el pie de página
      // del contenido — el mismo detalle que ya usan otros documentos de
      // BIOsoft (contrato, licencia, cotización) para marcar secciones.
      doc.setDrawColor(226, 228, 233); doc.setLineWidth(0.7);
      doc.line(margin, footerTop, pageW - margin, footerTop);

      var qrSize = 42;
      var qrX = pageW - margin - qrSize;
      var qrY = footerTop + 8;
      var yDebajoQr = qrY + qrSize;
      if (qrDataUrl) {
        doc.addImage(qrDataUrl, "PNG", qrX, qrY, qrSize, qrSize);
        doc.setDrawColor(210, 210, 210); doc.setLineWidth(0.6); doc.rect(qrX - 2, qrY - 2, qrSize + 4, qrSize + 4);
        doc.setFont(fontFam, "bold"); doc.setFontSize(5.8);
        if (estiloDiscreto) doc.setTextColor(0, 0, 0); else doc.setTextColor(120, 120, 120);
        doc.text("DOCUMENTO VALIDADO", qrX + qrSize / 2, yDebajoQr + 8, { align: "center" });
        doc.text("ELECTRÓNICAMENTE", qrX + qrSize / 2, yDebajoQr + 14, { align: "center" });
      }

      // Eslogan y pie de página personalizado del laboratorio (opcionales,
      // definidos en Configuración → Diseño del Reporte de Resultados):
      // van en la columna izquierda del pie de página, SIN invadir la
      // columna del QR — antes se centraban en todo el ancho de la hoja,
      // lo cual solo tenía sentido cuando este bloque aparecía una sola
      // vez, junto a la firma; repetido en cada hoja, montarse encima del
      // QR se habría visto desordenado.
      var colTextoW = qrX - margin - 14;
      var yTexto = footerTop + 10;
      if (tenant.slogan && colTextoW > 40) {
        doc.setFont(fontFam, "italic"); doc.setFontSize(7.5); doc.setTextColor(rgb[0], rgb[1], rgb[2]);
        var lineasSlogan = doc.splitTextToSize(tenant.slogan, colTextoW);
        doc.text(lineasSlogan, margin, yTexto);
        yTexto += lineasSlogan.length * 9 + 4;
      }
      if (tenant.piePaginaPersonalizado && colTextoW > 40) {
        doc.setFont(fontFam, "italic"); doc.setFontSize(7.5);
        if (estiloDiscreto) doc.setTextColor(0, 0, 0); else doc.setTextColor(90, 90, 90);
        var lineasPie = doc.splitTextToSize(tenant.piePaginaPersonalizado, colTextoW);
        doc.text(lineasPie, margin, yTexto);
      }

      // Aviso legal (izquierda) + numeración "Página X/Y" (derecha), en la
      // línea más baja del pie de página — igual en todas las hojas.
      var yAvisoLegal = pageH - 22;
      doc.setFont(fontFam, "normal"); doc.setFontSize(7);
      if (estiloDiscreto) doc.setTextColor(0, 0, 0); else doc.setTextColor(140, 140, 140);
      doc.text("Documento generado electrónicamente por BIOsoft — " + new Date().toLocaleString("es-CO") + ". Los resultados deben interpretarse en conjunto con la clínica del paciente.",
        margin, yAvisoLegal, { maxWidth: pageW - margin * 2 - 70 });
      doc.text("Página " + numPagina + "/" + totalPaginas, pageW - margin, yAvisoLegal, { align: "right" });
    }

    // El total de páginas solo se sabe hasta este punto, con el documento
    // ya completo, así que se recorre cada hoja ya dibujada para agregarle
    // el pie de página encima (jsPDF sí permite volver a una hoja anterior
    // con setPage()). Esto dibuja el pie únicamente en las hojas que arma
    // BIOsoft (esta parte del informe); si además hay resultados remitidos
    // fusionados de un laboratorio externo (ver más abajo), esas páginas
    // vienen de otro PDF ya maquetado por ese laboratorio y no se tocan.
    var totalPaginas = doc.internal.getNumberOfPages();
    for (var numPagina = 1; numPagina <= totalPaginas; numPagina++) {
      doc.setPage(numPagina);
      dibujarPiePagina(numPagina, totalPaginas);
    }

    // Un examen que SÍ se procesó en este mismo laboratorio (nunca se
    // remitió) puede igual traer un PDF propio del equipo que lo generó
    // (ej. un cultivo/antibiograma, una prueba molecular) que el
    // laboratorio quiere dejar anexado como respaldo del resultado — ver
    // "Adjuntar PDF del equipo" en views-results.js. Se fusiona con el
    // MISMO mecanismo que un resultado remitido (misma función de
    // recorte/portada más abajo), solo que nunca reemplaza la tabla de
    // parámetros normal (el examen sigue en "procesados") y el texto dice
    // "anexo", no "remitido a otro laboratorio".
    var anexados = (opts && opts.omitirAnexosEquipo) ? [] : examsToShow.filter(function (ex) { return ex.estado !== "remitido" && ex.pdfAnexoDataUrl; });
    var paraFusionar = referidos.concat(anexados);

    var coverBytes = new Uint8Array(doc.output("arraybuffer"));
    if (!paraFusionar.length) return coverBytes;

    try {
      var PDFDocument = window.PDFLib.PDFDocument;
      var finalDoc = await PDFDocument.load(coverBytes);
      for (var i = 0; i < paraFusionar.length; i++) {
        var refEx = paraFusionar[i];
        var esRemitido = refEx.estado === "remitido";
        var pdfFusionDataUrl = esRemitido ? refEx.pdfRemitidoDataUrl : refEx.pdfAnexoDataUrl;
        if (!pdfFusionDataUrl) continue;
        var donorBytes = dataUrlToUint8Array(pdfFusionDataUrl);
        var donor = await PDFDocument.load(donorBytes);
        var recorteMm = (esRemitido ? refEx.pdfRemitidoRecorteMm : refEx.pdfAnexoRecorteMm) || 0;
        if (!recorteMm) {
          // Sin recorte: se anexa el PDF del laboratorio de referencia
          // COMPLETO y tal cual, con su propio logo y membrete — así se
          // ve el documento original, conforme a la Resolución 3100
          // (transparencia sobre quién procesó realmente el examen). Antes
          // de sus páginas se agrega una portada corta con el membrete
          // propio del laboratorio, indicando a qué examen corresponde —
          // imprescindible cuando hay varios remitidos: sin esta portada,
          // no había forma de saber dónde termina el anexo de un examen y
          // empieza el del siguiente.
          try {
            var exCatAnexo = C.examenEfectivo(refEx.examId, tenant);
            var portadaDoc = new jsPDFCtor({ unit: "pt", format: "letter" });
            var yPortada = await dibujarMembrete(portadaDoc, tenant, margin);
            portadaDoc.setFont(fontFam, "bold"); portadaDoc.setFontSize(11); portadaDoc.setTextColor(rgb[0], rgb[1], rgb[2]);
            portadaDoc.text(esRemitido ? "ANEXO — RESULTADO REMITIDO" : "ANEXO — INFORME DEL EQUIPO", margin, yPortada);
            yPortada += 16;
            portadaDoc.setFont(fontFam, "bold"); portadaDoc.setFontSize(10); portadaDoc.setTextColor(20, 20, 20);
            portadaDoc.text(exCatAnexo ? exCatAnexo.nombre : refEx.examId, margin, yPortada);
            yPortada += 14;
            portadaDoc.setFont(fontFam, "normal"); portadaDoc.setFontSize(9); portadaDoc.setTextColor(90, 90, 90);
            portadaDoc.text(esRemitido ? "Procesado y emitido originalmente por: " + (refEx.laboratorioRemision || "—") : "Informe generado directamente por el equipo de este laboratorio, anexado como respaldo del resultado.", margin, yPortada, { maxWidth: pageW - margin * 2 });
            yPortada += 14;
            portadaDoc.setFont(fontFam, "italic"); portadaDoc.setFontSize(8.5); portadaDoc.setTextColor(110, 110, 110);
            portadaDoc.text(esRemitido ? "A continuación, el informe original completo de ese laboratorio, con su propio membrete, resultados y firma." : "A continuación, el informe original completo generado por el equipo.", margin, yPortada, { maxWidth: pageW - margin * 2 });
            var portadaBytes = new Uint8Array(portadaDoc.output("arraybuffer"));
            var portadaDonor = await PDFDocument.load(portadaBytes);
            var portadaPages = await finalDoc.copyPages(portadaDonor, [0]);
            finalDoc.addPage(portadaPages[0]);
          } catch (ePortada) {}
          var pages = await finalDoc.copyPages(donor, donor.getPageIndices());
          pages.forEach(function (p) { finalDoc.addPage(p); });
          continue;
        }
        // Con recorte pedido: la primera página del PDF del laboratorio
        // de referencia se pega SIN su franja superior (donde suele ir
        // su logo y sus datos), y encima se dibuja el membrete PROPIO
        // del laboratorio — para el paciente, el resultado remitido se
        // ve como una página más del informe, no como un documento
        // ajeno pegado. jsPDF (que dibuja membretes) y pdf-lib (que
        // recorta/incrusta PDFs ajenos) son librerías distintas que no
        // comparten un mismo lienzo, así que se arma en dos pasos:
        // primero se dibuja el membrete en un PDF chico aparte con
        // jsPDF, se copia esa página ya lista al documento final, y
        // AHÍ ENCIMA se incrusta (con pdf-lib) el contenido recortado
        // del laboratorio de referencia, debajo de la línea del
        // membrete. Si algo sale mal (ej. un PDF con un formato que
        // pdf-lib no logra leer), se cae al comportamiento de siempre:
        // pegar el PDF completo del laboratorio de referencia tal cual.
        try {
          var exCatRef = C.examenEfectivo(refEx.examId, tenant);
          var headerDoc = new jsPDFCtor({ unit: "pt", format: "letter" });
          var yHeader = await dibujarMembrete(headerDoc, tenant, margin);
          headerDoc.setFont(fontFam, "bold"); headerDoc.setFontSize(9.5); headerDoc.setTextColor(rgb[0], rgb[1], rgb[2]);
          headerDoc.text((esRemitido ? "RESULTADO REMITIDO — " : "ANEXO DEL EQUIPO — ") + (exCatRef ? exCatRef.nombre : ""), margin, yHeader);
          yHeader += 12;
          headerDoc.setFont(fontFam, "italic"); headerDoc.setFontSize(8); headerDoc.setTextColor(110, 110, 110);
          headerDoc.text(esRemitido ? "Procesado por laboratorio de referencia: " + (refEx.laboratorioRemision || "—") + " — documento original disponible como respaldo interno." : "Informe generado por el equipo del laboratorio — documento original disponible como respaldo interno.", margin, yHeader, { maxWidth: pageW - margin * 2 });
          yHeader += 16;
          var headerBytes = new Uint8Array(headerDoc.output("arraybuffer"));
          var headerDonor = await PDFDocument.load(headerBytes);
          var headerPages = await finalDoc.copyPages(headerDonor, [0]);
          var nuevaPagina = headerPages[0];
          finalDoc.addPage(nuevaPagina);

          var donorPage = donor.getPage(0);
          var donorSize = donorPage.getSize();
          var recortePt = recorteMm * (72 / 25.4); // mm -> pt
          var altoUtilDonante = Math.max(1, donorSize.height - recortePt);
          var anchoDisponible = pageW - margin * 2;
          var altoDisponible = Math.max(1, (pageH - 55) - yHeader);
          var escala = Math.min(anchoDisponible / donorSize.width, altoDisponible / altoUtilDonante);
          var anchoDibujado = donorSize.width * escala;
          var altoDibujado = altoUtilDonante * escala;
          var embebida = await finalDoc.embedPage(donorPage, { left: 0, bottom: 0, right: donorSize.width, top: altoUtilDonante });
          nuevaPagina.drawPage(embebida, { x: margin, y: pageH - yHeader - altoDibujado, width: anchoDibujado, height: altoDibujado });

          // El resto de páginas del PDF remitido (si tiene más de una) se
          // pegan tal cual, sin recortar — normalmente solo la primera
          // trae el logo/encabezado completo del laboratorio de referencia.
          if (donor.getPageCount() > 1) {
            var restoPages = await finalDoc.copyPages(donor, donor.getPageIndices().slice(1));
            restoPages.forEach(function (p) { finalDoc.addPage(p); });
          }
        } catch (eRecorte) {
          var pagesFallback = await finalDoc.copyPages(donor, donor.getPageIndices());
          pagesFallback.forEach(function (p) { finalDoc.addPage(p); });
        }
      }
      return await finalDoc.save();
    } catch (e) {
      return coverBytes;
    }
  }

  async function previewOrModal(order, patient, tenant) {
    var hasFinal = order.examenes.some(function (ex) { return ex.estado === "validado" || ex.estado === "remitido"; });
    var hasPreliminar = order.examenes.some(function (ex) { return ex.estado === "preliminar"; });
    if (!hasFinal && !hasPreliminar) { U.toast("Esta orden aún no tiene resultados validados, remitidos ni preliminares para generar el PDF.", "error"); return; }

    var wrap = U.openModal(
      '<div style="border-bottom:1px solid var(--border);padding-bottom:14px;margin-bottom:16px">' +
      '<h3 class="modal-title" style="margin:0">Informe de Resultados</h3>' +
      '<p class="text-muted" style="margin:4px 0 0;font-size:13px">Orden ' + order.numeroOrden + '</p>' +
      '</div>' +
      '<div class="flex gap-2 wrap" style="margin-bottom:12px">' +
      (hasFinal ? '<button class="btn btn-primary btn-sm" id="pv-final">' + U.icon("download") + " Descargar Informe Final</button>" : "") +
      (hasPreliminar ? '<button class="btn btn-outline btn-sm" id="pv-prelim">' + U.icon("download") + " Descargar Informe Preliminar</button>" : "") +
      '<button class="btn btn-ghost btn-sm" data-modal-close>Cerrar</button></div>' +
      '<div id="pv-loading" class="text-muted">Generando informe…</div>' +
      '<iframe id="pv-frame" class="hidden" style="width:100%;height:70vh;border:1px solid var(--border);border-radius:8px"></iframe>',
      { lg: true }
    );
    var lastBytes = null;
    async function show(modo) {
      wrap.querySelector("#pv-loading").classList.remove("hidden");
      wrap.querySelector("#pv-frame").classList.add("hidden");
      var bytes = await buildResultadosPDF(order, patient, tenant, modo);
      lastBytes = bytes;
      var blob = new Blob([bytes], { type: "application/pdf" });
      var url = URL.createObjectURL(blob);
      wrap.querySelector("#pv-frame").src = url;
      wrap.querySelector("#pv-loading").classList.add("hidden");
      wrap.querySelector("#pv-frame").classList.remove("hidden");
    }
    show(hasFinal ? "final" : "preliminar");
    var nombreArchivo = nombreParaArchivo(patient);
    var bf = wrap.querySelector("#pv-final"); if (bf) bf.addEventListener("click", async function () { await show("final"); U.downloadBytes(lastBytes, "Resultados_" + order.numeroOrden + (nombreArchivo ? "_" + nombreArchivo : "") + "_Final.pdf"); });
    var bp = wrap.querySelector("#pv-prelim"); if (bp) bp.addEventListener("click", async function () { await show("preliminar"); U.downloadBytes(lastBytes, "Resultados_" + order.numeroOrden + (nombreArchivo ? "_" + nombreArchivo : "") + "_Preliminar.pdf"); });
  }

  // ---------------------------------------------------------------------
  // STICKERS DE MUESTRA (rotulado de tubos)
  // ---------------------------------------------------------------------
  /* Iniciales de un examen para las etiquetas pequeñas, donde no cabe el
     nombre completo (ej. "Cuadro Hemático (Hemograma IV)" -> "CH") — quita
     lo que va entre paréntesis y palabras de enlace, y si el nombre es una
     sola palabra usa sus primeras letras en vez de una sola inicial (ej.
     "Creatinina" -> "CREA") para que siga siendo reconocible. */
  function siglaExamen(nombre) {
    var limpio = (nombre || "").replace(/\([^)]*\)/g, "").trim();
    var stop = { de: 1, del: 1, y: 1, la: 1, el: 1, en: 1, con: 1, para: 1, los: 1, las: 1 };
    var palabras = limpio.split(/\s+/).filter(function (w) { return w && !stop[w.toLowerCase()]; });
    if (palabras.length <= 1) return (palabras[0] || nombre || "").substring(0, 4).toUpperCase();
    return palabras.map(function (w) { return w.charAt(0).toUpperCase(); }).join("");
  }

  /* perfil (opcional): { anchoMm, altoMm } — ver "Impresoras y Tamaños de
     Etiqueta" en Configuración. Sin perfil, usa el tamaño estándar de
     siempre (9 x 3,8 cm) para no romper el diseño de quien no configuró
     nada. El diseño completo se reescala proporcionalmente al tamaño
     elegido; en etiquetas muy pequeñas (menos de 2,5 cm de alto) cambia a
     un diseño reducido, porque a ese tamaño el texto completo ya no cabe
     de forma legible. */
  function buildStickersPDF(order, patient, tenant, perfil) {
    var jsPDFCtor = window.jspdf ? window.jspdf.jsPDF : window.jsPDF;
    var byTubo = {};
    order.examenes.forEach(function (ex) {
      var exCat = C.examenEfectivo(ex.examId, tenant);
      var key = exCat.tubo || "otro";
      (byTubo[key] = byTubo[key] || []).push(exCat);
    });
    var tuboKeys = Object.keys(byTubo);
    var anchoMm = (perfil && perfil.anchoMm) || 90;
    var altoMm = (perfil && perfil.altoMm) || 38;
    var orientacion = anchoMm >= altoMm ? "landscape" : "portrait";
    var compacto = altoMm < 25;
    var doc = new jsPDFCtor({ unit: "mm", format: [anchoMm, altoMm], orientation: orientacion });

    var k = altoMm / 38; // escala vertical respecto al diseño de referencia (9 x 3,8 cm)
    var barW = Math.min(6, anchoMm * 0.08);
    var mL = barW + 3;
    var rightPad = 3;

    tuboKeys.forEach(function (key, idx) {
      if (idx > 0) doc.addPage([anchoMm, altoMm], orientacion);
      var tubo = C.tuboInfo(key);
      var rgb = hexToRgb(tubo.color);
      doc.setFillColor(rgb[0], rgb[1], rgb[2]); doc.rect(0, 0, barW, altoMm, "F");
      doc.setTextColor(20, 20, 20);

      if (compacto) {
        // El código de barras se dibuja bien alto (65% del alto de la
        // etiqueta) y centrado verticalmente: en una etiqueta tan chica
        // (ej. 5,5 x 1,9 cm) dejarlo bajito desperdicia el espacio de
        // arriba y de abajo, se ve pequeño y menos "premium", y además un
        // código más alto es más fácil de leer con lectores de mano
        // aunque no queden perfectamente alineados.
        var bcWc = anchoMm * 0.4, bcHc = altoMm * 0.65;
        var bcY = (altoMm - bcHc) / 2;
        var anchoTexto = anchoMm - mL - bcWc - rightPad - 2;
        var siglas = byTubo[key].map(function (e) { return siglaExamen(e.nombre); }).join(",");
        // Se mide el ancho REAL del texto con la fuente/tamaño ya puestos
        // (doc.getTextWidth), en vez de calcular a ojo cuántos caracteres
        // caben — un estimado por cantidad de caracteres se queda corto
        // con nombres en MAYÚSCULA SOSTENIDA (más anchas que el promedio
        // de texto mixto) y jsPDF, al no caber, pasaba el texto a una
        // segunda línea que quedaba montada sobre el dato de abajo.
        function ajustarAncho(texto) {
          if (doc.getTextWidth(texto) <= anchoTexto) return texto;
          var lo = 0, hi = texto.length;
          while (lo < hi) {
            var mid = Math.ceil((lo + hi) / 2);
            if (doc.getTextWidth(texto.substring(0, mid)) <= anchoTexto) lo = mid; else hi = mid - 1;
          }
          return texto.substring(0, lo);
        }

        var fsOrden = Math.max(8, altoMm * 0.3);
        var fsDoc = Math.max(6, altoMm * 0.18);
        var fsTubo = Math.max(5.5, altoMm * 0.16);

        // El nombre del paciente NUNCA se trunca: si no cabe completo en
        // una sola línea a buen tamaño, se reparte en 2 líneas (como en
        // las etiquetas de tubo reales de cualquier laboratorio grande),
        // achicando la letra un poco si hace falta hasta que quepa en 2
        // líneas — solo en el caso extremo de un nombre larguísimo que ni
        // así entra se recorta la segunda línea, para no desbordar la
        // etiqueta.
        var nombreCompleto = U.nombreCompleto(patient);
        var fsNombreMax = Math.max(6.5, altoMm * 0.2);
        var fsNombreMin = 5;
        var fsNombre = fsNombreMax;
        var lineasNombre;
        doc.setFont("helvetica", "normal");
        while (true) {
          doc.setFontSize(fsNombre);
          lineasNombre = doc.splitTextToSize(nombreCompleto, anchoTexto);
          if (lineasNombre.length <= 2 || fsNombre <= fsNombreMin) break;
          fsNombre -= 0.25;
        }
        if (lineasNombre.length > 2) lineasNombre = [lineasNombre[0], ajustarAncho(lineasNombre[1])];

        // Con el nombre en 2 líneas hacen falta 5 renglones en vez de 4
        // (orden, nombre x2, documento, tubo) en la misma altura fija de
        // la etiqueta — se usa un espaciado más apretado entre renglones
        // para que los 5 quepan sin desbordar ni encimarse.
        var dosLineas = lineasNombre.length > 1;
        var pitch = altoMm * (dosLineas ? 0.165 : 0.2);
        var yDoc = pitch * (dosLineas ? 4 : 3);
        var yTubo = pitch * (dosLineas ? 5 : 4);

        doc.setFont("helvetica", "bold"); doc.setFontSize(fsOrden);
        doc.text(order.numeroOrden, mL, pitch);
        doc.setFont("helvetica", "normal"); doc.setFontSize(fsNombre);
        doc.text(lineasNombre[0], mL, pitch * 2);
        if (dosLineas) doc.text(lineasNombre[1], mL, pitch * 3);
        doc.setFontSize(fsDoc);
        doc.text(ajustarAncho("Doc: " + C.documentoVisible(tenant, patient)), mL, yDoc);
        doc.setFont("helvetica", "bold"); doc.setFontSize(fsTubo);
        doc.text(ajustarAncho(tubo.nombre + (siglas ? " — " + siglas : "")), mL, yTubo);
        try {
          var canvasC = document.createElement("canvas");
          window.JsBarcode(canvasC, order.numeroOrden, { format: "CODE128", width: 1, height: 30, displayValue: false, margin: 0 });
          doc.addImage(canvasC.toDataURL("image/png"), "PNG", anchoMm - bcWc - rightPad, bcY, bcWc, bcHc);
        } catch (e) {}
      } else {
        doc.setFont("helvetica", "bold"); doc.setFontSize(8 * k);
        doc.text((tenant.nombre || "").substring(0, 34), mL, 6 * k);
        if (order.prioridad === "Urgente") {
          doc.setTextColor(214, 69, 69); doc.setFontSize(7 * k); doc.text("URGENTE", anchoMm - rightPad, 6 * k, { align: "right" });
          doc.setTextColor(20, 20, 20);
        }
        doc.setFontSize(11 * k); doc.text(order.numeroOrden, mL, 13 * k);
        doc.setFontSize(8.5 * k); doc.text(U.nombreCompleto(patient).substring(0, 36), mL, 19 * k);
        doc.setFont("helvetica", "normal"); doc.setFontSize(7 * k);
        doc.text(C.documentoVisible(tenant, patient) + " · " + (U.edadTexto(patient) || ""), mL, 23.5 * k);
        doc.setFont("helvetica", "bold"); doc.setFontSize(7 * k);
        doc.text(tubo.nombre, mL, 28 * k);
        doc.setFont("helvetica", "normal"); doc.setFontSize(6.3 * k);
        doc.text(byTubo[key].map(function (e) { return e.nombre; }).join(", "), mL, 32 * k, { maxWidth: anchoMm - mL - rightPad });

        try {
          var canvas = document.createElement("canvas");
          window.JsBarcode(canvas, order.numeroOrden, { format: "CODE128", width: 1.2, height: 16, displayValue: false, margin: 0 });
          var bcW = anchoMm * 0.39, bcH = 9 * k;
          doc.addImage(canvas.toDataURL("image/png"), "PNG", anchoMm - bcW - rightPad, 4 * k, bcW, bcH);
        } catch (e) {}
      }
    });

    return doc;
  }

  function previewStickers(order, patient, tenant) {
    if (!order.examenes.length) { U.toast("Esta orden no tiene exámenes.", "error"); return; }
    var perfiles = tenant.perfilesEtiqueta || [];
    var perfilActual = perfiles.filter(function (p) { return p.predeterminado; })[0] || perfiles[0] || null;
    var doc = buildStickersPDF(order, patient, tenant, perfilActual);
    var wrap = U.openModal(
      '<h3 class="modal-title">Stickers de Muestra — Orden ' + order.numeroOrden + '</h3>' +
      '<p class="text-muted">Se genera un sticker por cada tipo de tubo/recipiente requerido para los exámenes de esta orden, listo para imprimir en impresora de etiquetas o papel normal.</p>' +
      (perfiles.length > 1
        ? '<div class="field" style="max-width:360px"><label>Impresora / Tamaño de etiqueta</label><select id="st-perfil">' +
          perfiles.map(function (p) { return '<option value="' + p.id + '" ' + (perfilActual && p.id === perfilActual.id ? "selected" : "") + '>' + U.esc(p.nombre) + " (" + p.anchoMm + " x " + p.altoMm + " mm)</option>"; }).join("") +
          "</select></div>"
        : "") +
      '<div class="flex gap-2" style="margin:10px 0">' +
      '<button class="btn btn-primary btn-sm" id="st-download">' + U.icon("download") + ' Descargar</button>' +
      '<button class="btn btn-outline btn-sm" id="st-print">' + U.icon("printer") + ' Abrir para Imprimir</button>' +
      '<button class="btn btn-ghost btn-sm" data-modal-close>Cerrar</button></div>' +
      '<iframe id="st-frame" style="width:100%;height:55vh;border:1px solid var(--border);border-radius:8px"></iframe>',
      { lg: true }
    );
    function actualizarFrame() { wrap.querySelector("#st-frame").src = doc.output("datauristring"); }
    actualizarFrame();
    var selPerfil = wrap.querySelector("#st-perfil");
    if (selPerfil) selPerfil.addEventListener("change", function () {
      perfilActual = perfiles.filter(function (p) { return p.id === selPerfil.value; })[0] || null;
      doc = buildStickersPDF(order, patient, tenant, perfilActual);
      actualizarFrame();
    });
    wrap.querySelector("#st-download").addEventListener("click", function () { doc.save("Stickers_" + order.numeroOrden + ".pdf"); });
    wrap.querySelector("#st-print").addEventListener("click", function () {
      window.open(doc.output("bloburl"), "_blank");
      U.toast("Se abrió en una nueva pestaña. Usa Ctrl+P (o Cmd+P) para imprimir.", "success");
    });
  }

  /* Impresión rápida: para el trabajo diario de recepción, generar el PDF y
     mandarlo directo al diálogo de imprimir del navegador (con el perfil de
     etiqueta predeterminado) — sin la ventana de vista previa de por medio.
     El navegador SIEMPRE va a mostrar su propio diálogo de impresión (por
     seguridad, ningún sitio web puede imprimir sin que el usuario lo
     confirme ahí) — lo que se elimina es el paso extra de previsualizar y
     abrir en pestaña nueva antes de llegar a ese diálogo. */
  function imprimirStickersRapido(order, patient, tenant) {
    if (!order.examenes.length) { U.toast("Esta orden no tiene exámenes.", "error"); return; }
    var perfiles = tenant.perfilesEtiqueta || [];
    var perfil = perfiles.filter(function (p) { return p.predeterminado; })[0] || perfiles[0] || null;
    var doc = buildStickersPDF(order, patient, tenant, perfil);
    var blobUrl = doc.output("bloburl");
    var iframe = document.createElement("iframe");
    // Un iframe de 0x0 puede hacer que el visor de PDF del navegador nunca
    // termine de inicializarse (algunas versiones de Chrome no renderizan
    // el visor si el área es cero) y entonces iframe.contentWindow.print()
    // no hace absolutamente nada — ni error, ni diálogo — que es
    // exactamente el síntoma reportado ("no hace ningún movimiento").
    // 1x1px sigue siendo invisible para el usuario pero le da al visor un
    // área real donde renderizar antes de pedirle que imprima.
    iframe.style.cssText = "position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0";
    iframe.src = blobUrl;
    var yaImprimio = false;
    function lanzarImpresion() {
      if (yaImprimio) return;
      yaImprimio = true;
      try { iframe.contentWindow.focus(); iframe.contentWindow.print(); } catch (e) { window.open(blobUrl, "_blank"); }
    }
    iframe.onload = function () { setTimeout(lanzarImpresion, 150); };
    document.body.appendChild(iframe);
    setTimeout(lanzarImpresion, 1200); // respaldo por si el visor de PDF del navegador no dispara "load"
    setTimeout(function () { iframe.remove(); }, 60000);
    U.toast("Abriendo el diálogo de impresión de tu navegador…", "success");
  }

  global.BIO_PDF = {
    buildResultadosPDF: buildResultadosPDF, previewOrModal: previewOrModal, buildStickersPDF: buildStickersPDF,
    previewStickers: previewStickers, imprimirStickersRapido: imprimirStickersRapido,
    dibujarMembrete: dibujarMembrete, nombreParaArchivo: nombreParaArchivo
  };
})(window);
