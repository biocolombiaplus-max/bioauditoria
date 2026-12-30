/* BIOsoft — Vistas: Captura, validación, remisión a laboratorio externo y corrección de resultados */
(function () {
  "use strict";
  window.BIO_VIEWS = window.BIO_VIEWS || {};
  var U = BIO_UI, S = BIO_STORE, C = BIO_CATALOG;

  window.BIO_VIEWS.resultados = function (root, param) {
    if (param) return renderCaptura(root, param);
    renderBandeja(root);
  };

  function puedeEditar(session, seccion) {
    if (session.rol === "admin" || session.rol === "superadmin") return true;
    // Un usuario de Recepción/Auxiliar/Asistente siempre llega a esta
    // pantalla (ver router.js -> ALLOWED_ROUTES, ya no depende de ningún
    // permiso adicional) y nunca se limita por sección: puede capturar
    // cualquier examen de cualquier sección (nunca valida/firma, ver
    // puedeValidar). Antes se exigía marcar secciones una por una y
    // olvidar una era la causa más común de "no me aparece el paciente
    // para ingresar resultados". Lo mismo aplica a cualquier OTRO rol
    // (ej. Cajero(a)) al que el Administrador le haya dado "Resultados"
    // como permiso adicional (ver PERMISOS_EXTRA_DISPONIBLES en catalog.js)
    // — el checklist de secciones del formulario de usuario solo existe
    // para Bacteriólogo(a)/Bioanalista, así que cualquier otro rol llegaría
    // aquí con session.secciones vacío y quedaría sin poder capturar nada
    // si se le restringiera igual.
    if (session.rol !== "bacteriologo") return true;
    return session.secciones.indexOf(seccion) !== -1;
  }

  /* Validar y firmar un resultado es un acto clínico — se queda SIEMPRE
     exclusivo de Administrador y Bacteriólogo(a)/Bioanalista, sin importar
     qué permisos adicionales tenga un usuario de Recepción/Auxiliar. Ese
     perfil puede guardar borrador o marcar preliminar (ver puedeEditar),
     pero nunca ve el botón de validar. */
  function puedeValidar(session) {
    return session.rol === "admin" || session.rol === "superadmin" || session.rol === "bacteriologo";
  }

  function tuboChip(tuboKey) {
    var t = C.tuboInfo(tuboKey);
    return '<span class="chip" style="background:#fff"><span style="width:10px;height:10px;border-radius:50%;background:' + t.color + ';display:inline-block"></span>' + U.esc(t.nombre) + "</span>";
  }

  // "YYYY-MM-DD" en hora LOCAL (nunca .toISOString(), que corta en UTC y
  // puede correr la fecha un día hacia atrás para cualquier laboratorio al
  // oeste de Greenwich) — se usa para agrupar por día calendario Y para
  // ordenar los grupos (dias.sort más abajo, por comparación de texto). El
  // mes y el día SIEMPRE van con cero a la izquierda (padStart) — bug real
  // reportado: sin el cero, "9" (un dígito) compara como texto MAYOR que
  // "10" (dos dígitos), así que apenas el día pasaba de un dígito a dos
  // (ej. hoy día 10 contra ayer día 9), el grupo "Ayer" terminaba
  // ordenándose ANTES que "Hoy" — parecía que los resultados de hoy habían
  // desaparecido, cuando en realidad estaban más abajo en la lista.
  function claveDia(d) {
    var mm = String(d.getMonth() + 1).padStart(2, "0");
    var dd = String(d.getDate()).padStart(2, "0");
    return d.getFullYear() + "-" + mm + "-" + dd;
  }

  function etiquetaDia(fechaOrdenIso) {
    var d = new Date(fechaOrdenIso);
    var clave = claveDia(d);
    if (clave === claveDia(new Date())) return "Hoy";
    if (clave === claveDia(new Date(Date.now() - 86400000))) return "Ayer";
    return U.fmtFechaCorta(fechaOrdenIso);
  }

  var ESTADO_SINGULAR = { pendiente: "pendiente", preliminar: "preliminar", validado: "validado", remitido: "remitido" };
  var ESTADO_PLURAL = { pendiente: "pendientes", preliminar: "preliminares", validado: "validados", remitido: "remitidos" };

  function renderBandeja(root) {
    var session = BIO_AUTH.getSession();
    var tenant = BIO_AUTH.currentTenant();
    // A diferencia de la mayoría de pantallas (que filtran la orden COMPLETA
    // por su sede de toma — ver BIO_AUTH.filtrarPorSedeActual), la bandeja
    // de resultados filtra examen por examen: una orden tomada en la Sede A
    // puede traer un examen que se procesa en la Sede B (ver
    // sedeProcesamientoDelExamen en catalog.js) — ese examen puntual solo
    // debe aparecer en la bandeja de la sede que de verdad lo procesa,
    // nunca en la de la sede que solo tomó la muestra. Por eso aquí se
    // cargan TODAS las órdenes del laboratorio (sin filtrar por sede) y el
    // filtro real ocurre más abajo, examen por examen.
    var sedeEnUso = BIO_AUTH.sedeEnUso();
    var orders = S.listOrders(session.tenantId);
    var filtroEstado = "todos";
    var filtroSeccion = "todas";
    // Qué órdenes con más de un examen están desplegadas mostrando cada
    // examen por separado — vive FUERA de build() para que no se vuelvan a
    // colapsar solas cada vez que se repinta la bandeja (ej. al cambiar un
    // filtro o al validar un examen).
    var gruposAbiertos = {};

    // Construye la fila de UN examen (dentro de un grupo desplegado, o la
    // fila única de una orden con un solo examen), aislada con su propio
    // try/catch: un dato viejo/corrupto en una sola orden ya no puede
    // tumbar la bandeja completa (antes un solo undefined en rows.map
    // rompía TODA la tabla, dejando a todo el laboratorio sin ver ningún
    // examen de ninguna orden). Si algo puntual falla, esa fila se marca y
    // el resto se sigue viendo con normalidad.
    function filaExamenSegura(r) {
      try {
        return filaExamen(r);
      } catch (err) {
        console.error("BIOsoft: fallo al mostrar la fila de un examen en la bandeja:", err);
        return "<tr><td colspan='7' class='text-danger'>⚠ No se pudo mostrar un examen de la orden " + U.esc((r.order && r.order.numeroOrden) || "") + " — contacta a soporte.</td></tr>";
      }
    }

    function grupoHtmlSeguro(g) {
      try {
        return grupoHtml(g);
      } catch (err) {
        console.error("BIOsoft: fallo al mostrar una orden en la bandeja:", err);
        return "<tr><td colspan='7' class='text-danger'>⚠ No se pudo mostrar la orden " + U.esc((g.order && g.order.numeroOrden) || "") + " — contacta a soporte.</td></tr>";
      }
    }

    function build() {
      // Red de seguridad final: si algo no previsto rompe la construcción
      // de la bandeja, se ve el motivo exacto en pantalla (listo para
      // copiar a soporte) en vez de una pantalla en blanco sin explicación.
      try {
        var rows = [];
        orders.forEach(function (o) {
          (o.examenes || []).forEach(function (ex, idx) {
            if (!puedeEditar(session, ex.seccion)) return;
            if (sedeEnUso && C.sedeProcesamientoDelExamen(ex, o) !== sedeEnUso) return;
            rows.push({ order: o, ex: ex, idx: idx });
          });
        });
        rows = rows.filter(function (r) {
          var okEstado = filtroEstado === "todos" || r.ex.estado === filtroEstado || (filtroEstado === "pendiente" && r.ex.estado === "en_proceso");
          var okSec = filtroSeccion === "todas" || r.ex.seccion === filtroSeccion;
          return okEstado && okSec;
        });

        // Agrupa los exámenes filtrados por ORDEN — un laboratorio con
        // varios exámenes de un mismo paciente el mismo día (ej. un
        // chequeo con hemograma + perfil lipídico + tiroideo) antes veía
        // una fila IDÉNTICA repetida por cada examen, con el mismo
        // paciente y número de orden una y otra vez — fácil de perder de
        // vista cuál era cuál y qué faltaba. Ahora cada orden es UNA sola
        // fila resumen (con el conteo de sus exámenes y sus estados) que
        // se despliega con un clic para ver cada examen por separado.
        var gruposPorOrden = {};
        var grupos = [];
        rows.forEach(function (r) {
          var g = gruposPorOrden[r.order.id];
          if (!g) { g = { order: r.order, exams: [] }; gruposPorOrden[r.order.id] = g; grupos.push(g); }
          g.exams.push(r);
        });
        grupos.sort(function (a, b) {
          var pr = { Urgente: 0, Rutina: 1 };
          return (pr[a.order.prioridad] - pr[b.order.prioridad]) || b.order.fechaOrden.localeCompare(a.order.fechaOrden);
        });

        // Agrupa además por DÍA (Hoy / Ayer / fecha) — el problema puntual
        // que motivó este cambio: en una bandeja larga con semanas de
        // historial mezcladas, no se sabía a simple vista cuáles eran los
        // resultados del día de hoy.
        var diasPorClave = {};
        var dias = [];
        grupos.forEach(function (g) {
          var clave = claveDia(new Date(g.order.fechaOrden));
          var d = diasPorClave[clave];
          if (!d) { d = { clave: clave, etiqueta: etiquetaDia(g.order.fechaOrden), grupos: [] }; diasPorClave[clave] = d; dias.push(d); }
          d.grupos.push(g);
        });
        // Los grupos ya venían ordenados por fecha (dentro de cada
        // prioridad), pero como la prioridad se mezcla primero, un grupo
        // "Urgente" de ayer podría listarse antes que uno "Rutina" de hoy
        // sin reordenar los DÍAS en sí (no las órdenes dentro de cada día).
        dias.sort(function (a, b) { return b.clave.localeCompare(a.clave); });

        root.innerHTML =
          '<div class="card"><div class="card-header"><h3 class="card-title">Bandeja de Resultados</h3>' +
          '<div class="flex gap-2 wrap">' +
          '<select id="f-estado"><option value="todos">Todos los estados</option><option value="pendiente">Pendientes</option><option value="preliminar">Preliminares</option><option value="validado">Validados</option><option value="remitido">Remitidos</option></select>' +
          '<select id="f-seccion"><option value="todas">Todas las secciones</option>' + C.seccionesEfectivas(tenant).map(function (s) { return '<option value="' + s.id + '">' + s.nombre + "</option>"; }).join("") + "</select>" +
          "</div></div>" +
          (dias.length ? dias.map(diaHtml).join("") : '<p class="text-muted" style="margin:0">No hay exámenes que coincidan con el filtro.</p>') +
          "</div>";

        document.getElementById("f-estado").value = filtroEstado;
        document.getElementById("f-seccion").value = filtroSeccion;
        document.getElementById("f-estado").addEventListener("change", function (e) { filtroEstado = e.target.value; build(); });
        document.getElementById("f-seccion").addEventListener("change", function (e) { filtroSeccion = e.target.value; build(); });
        root.querySelectorAll("[data-go]").forEach(function (b) {
          b.addEventListener("click", function (e) { e.stopPropagation(); location.hash = "#/resultados/" + b.dataset.go; });
        });
        root.querySelectorAll("[data-toggle-grupo]").forEach(function (tr) {
          tr.addEventListener("click", function () {
            var id = tr.dataset.toggleGrupo;
            gruposAbiertos[id] = !gruposAbiertos[id];
            build();
          });
        });
      } catch (err) {
        console.error("BIOsoft: fallo al mostrar la Bandeja de Resultados:", err);
        root.innerHTML = '<div class="card"><p class="text-danger" style="margin:0"><b>No se pudo mostrar la Bandeja de Resultados.</b></p>' +
          '<p class="text-muted" style="font-size:12.5px;margin:6px 0 0">Envía una captura de este mensaje a soporte: <code>' + U.esc(String((err && err.message) || err)) + "</code></p></div>";
      }
    }

    function diaHtml(dia) {
      return '<div class="bandeja-dia">' +
        '<div class="bandeja-dia-header">' + U.esc(dia.etiqueta) +
        '<span class="text-muted" style="font-weight:400;font-size:12.5px"> · ' + dia.grupos.length + (dia.grupos.length === 1 ? " orden" : " órdenes") + "</span></div>" +
        '<div class="table-wrap"><table><thead><tr><th>Prioridad</th><th>N° Orden</th><th>Paciente</th><th>Exámenes</th><th>Sección</th><th>Estado</th><th></th></tr></thead><tbody>' +
        dia.grupos.map(grupoHtmlSeguro).join("") +
        "</tbody></table></div></div>";
    }

    function nombreExamenDe(r) {
      var exCat = C.examenEfectivo(r.ex.examId, tenant);
      return exCat ? U.esc(exCat.nombre) : '<span class="text-danger">⚠ Examen no disponible (código ' + U.esc(r.ex.examId) + ")</span>";
    }

    // Etiqueta de color por sede (ver sedeTagHtml en catalog.js) junto al
    // nombre del paciente/examen — distingue de un vistazo de qué sede es
    // cada fila, útil sobre todo cuando una sede envía exámenes puntuales a
    // otra para procesarlos (ver sedeProcesamientoDelExamen) y, viendo
    // "Todas las sedes", se mezclan filas de varias sedes en la misma
    // bandeja. No aplica a laboratorios de una sola sede.
    function sedeTagParaFila(r) {
      if (!tenant.multisede) return "";
      var sp = C.sedeProcesamientoDelExamen(r.ex, r.order);
      return sp ? " " + C.sedeTagHtml(tenant, sp) : "";
    }
    function grupoHtml(g) {
      var pac = S.getPatient(g.order.patientId);
      var nombrePac = pac ? U.esc(U.nombreCompleto(pac)) : "—";
      var prioridadHtml = '<span class="badge badge-' + (g.order.prioridad === "Urgente" ? "urgente" : "rutina") + '">' + g.order.prioridad + "</span>";
      // Una orden con UN solo examen (el caso más común) se sigue viendo
      // exactamente como antes: una sola fila con el nombre del examen ya
      // a la vista — desplegar algo con un solo elemento adentro no aporta
      // nada, solo un clic de más.
      if (g.exams.length === 1) {
        var r = g.exams[0];
        // El mismo espacio reservado del chevron de una fila desplegable
        // (invisible aquí, ver .fila-grupo-chevron.invisible) — para que el
        // nombre del paciente arranque siempre en la MISMA posición sin
        // importar si esa orden tiene uno o varios exámenes; antes, sin
        // este espacio, la columna se veía despareja (unos nombres más a
        // la izquierda que otros).
        return "<tr><td>" + prioridadHtml + "</td><td>" + g.order.numeroOrden + "</td><td>" + U.icon("chevron-down", "fila-grupo-chevron invisible") + nombrePac + sedeTagParaFila(r) + "</td><td>" + nombreExamenDe(r) + "</td><td>" + C.seccionNombre(r.ex.seccion, tenant) + "</td>" +
          "<td>" + window.BIO_badgeEstado(r.ex.estado === "en_proceso" ? "pendiente" : r.ex.estado) + '</td><td><button class="btn btn-outline btn-sm" data-go="' + g.order.id + '">Abrir</button></td></tr>';
      }
      // Con varios exámenes: una fila RESUMEN (clicable para desplegar) con
      // el conteo por estado a simple vista, y debajo — solo si está
      // desplegada — una fila liviana por cada examen individual.
      var conteos = {};
      g.exams.forEach(function (r) {
        var e = r.ex.estado === "en_proceso" ? "pendiente" : r.ex.estado;
        conteos[e] = (conteos[e] || 0) + 1;
      });
      var resumenEstados = ["pendiente", "preliminar", "validado", "remitido"].filter(function (e) { return conteos[e]; })
        .map(function (e) { return conteos[e] + " " + (conteos[e] === 1 ? ESTADO_SINGULAR[e] : ESTADO_PLURAL[e]); }).join(" · ");
      var secciones = g.exams.reduce(function (acc, r) { if (acc.indexOf(r.ex.seccion) === -1) acc.push(r.ex.seccion); return acc; }, []);
      var seccionTexto = secciones.length === 1 ? C.seccionNombre(secciones[0], tenant) : "Varias secciones";
      // Si todos los exámenes de esta orden se procesan en la MISMA sede,
      // la etiqueta sale junto al paciente, igual que en la fila simple. Si
      // están repartidos entre varias sedes, se deja sin etiqueta aquí (cada
      // examen desplegado muestra la suya propia en filaExamen).
      var sedesDistintas = tenant.multisede ? g.exams.reduce(function (acc, r) {
        var sp = C.sedeProcesamientoDelExamen(r.ex, r.order);
        if (sp && acc.indexOf(sp) === -1) acc.push(sp);
        return acc;
      }, []) : [];
      var tagGrupo = sedesDistintas.length === 1 ? " " + C.sedeTagHtml(tenant, sedesDistintas[0]) : "";
      var abierto = !!gruposAbiertos[g.order.id];
      var html = '<tr class="fila-grupo-resumen" data-toggle-grupo="' + g.order.id + '"><td>' + prioridadHtml + "</td><td>" + g.order.numeroOrden + "</td>" +
        "<td>" + U.icon("chevron-down", "fila-grupo-chevron" + (abierto ? " abierto" : "")) + nombrePac + tagGrupo + "</td>" +
        "<td><b>" + g.exams.length + " exámenes</b><br/><span class=\"text-muted\" style=\"font-size:12px\">" + resumenEstados + "</span></td>" +
        "<td>" + U.esc(seccionTexto) + "</td>" +
        "<td>" + window.BIO_badgeEstado(g.order.estadoGeneral) + '</td><td><button class="btn btn-outline btn-sm" data-go="' + g.order.id + '">Abrir</button></td></tr>';
      if (abierto) {
        html += g.exams.map(filaExamenSegura).join("");
      }
      return html;
    }

    // Fila de un examen individual DENTRO de un grupo ya desplegado — sin
    // repetir el paciente ni el N° de orden (ya se ven en la fila resumen
    // justo arriba), más liviana y con un poco de sangría para que se lea
    // claramente como "parte de" la orden de encima.
    function filaExamen(r) {
      return "<tr class=\"fila-examen-detalle\"><td></td><td></td><td></td><td>" + nombreExamenDe(r) + sedeTagParaFila(r) + "</td><td>" + C.seccionNombre(r.ex.seccion, tenant) + "</td>" +
        "<td>" + window.BIO_badgeEstado(r.ex.estado === "en_proceso" ? "pendiente" : r.ex.estado) + "</td><td></td></tr>";
    }
    build();
  }

  function renderCaptura(root, orderId) {
    var session = BIO_AUTH.getSession();
    var order = S.getOrder(orderId);
    var sedeEnUso = BIO_AUTH.sedeEnUso();
    // Una orden tomada en otra sede puede traer un examen que SÍ se procesa
    // en la sede actual (ver sedeProcesamientoDelExamen en catalog.js) — esa
    // sede debe poder abrir la orden para capturarlo, aunque la orden en sí
    // se haya tomado en otra parte. Cada tarjeta de examen (ver
    // buildExamCard) sigue bloqueando los exámenes que no le corresponden.
    var tieneAlgoDeEstaSede = sedeEnUso && (order && order.examenes || []).some(function (ex) { return C.sedeProcesamientoDelExamen(ex, order) === sedeEnUso; });
    if (!order || (sedeEnUso && order.sedeId !== sedeEnUso && !tieneAlgoDeEstaSede)) { root.innerHTML = '<div class="card">Orden no encontrada.</div>'; return; }
    var pac = S.getPatient(order.patientId);
    var tenant = BIO_AUTH.currentTenant();

    // Registro de todos los parámetros "calculados" (ej. LDL, Globulinas)
    // de ESTA orden, sin importar en qué tarjeta de examen estén — un
    // valor calculado casi siempre depende de parámetros de OTROS
    // exámenes (ej. LDL necesita Colesterol Total, HDL y Triglicéridos,
    // cada uno su propio examen), no solo de los de su propia tarjeta. Se
    // reconstruye entero cada vez que build() vuelve a renderizar todas
    // las tarjetas (ver buildExamCard, donde cada tarjeta registra los
    // suyos).
    var formulasCalculadas = {};

    // Recalcula TODOS los parámetros calculados de la orden a partir de
    // los valores actuales en pantalla (de cualquier tarjeta) — se llama
    // cada vez que el usuario edita un campo que NO es en sí mismo
    // calculado (ver el listener "input" más abajo; si se llamara también
    // para los campos calculados se entraría en un loop con su propio
    // dispatchEvent). No usa eval()/Function(): ver C.evaluarFormula en
    // catalog.js, un intérprete propio y chico de +,-,*,/,^ y paréntesis.
    function recalcularCalculados() {
      var contenedor = document.getElementById("exam-cards");
      if (!contenedor) return;
      var valores = {};
      // Primero los valores YA GUARDADOS de toda la orden — cubre un
      // examen del que depende la fórmula pero que ya quedó validado/
      // bloqueado (sin campo editable en pantalla, ver
      // renderCapturaNormalReadOnly) — y luego se sobrescriben con lo que
      // haya en pantalla ahora mismo, para los exámenes aún pendientes de
      // guardar.
      (order.examenes || []).forEach(function (ex) { (ex.valores || []).forEach(function (v) { valores[v.codigo] = v.valor; }); });
      contenedor.querySelectorAll("[data-param]").forEach(function (el) { valores[el.dataset.param] = el.value; });
      var codigosCalculados = Object.keys(formulasCalculadas);
      // Un Valor Calculado puede a su vez depender de OTRO Valor Calculado
      // (ej. el I.N.R. = RAZON^ISI, donde la propia RAZON ya es un Valor
      // Calculado a partir del Tiempo de Protrombina y su Control) — estas
      // pasadas "silenciosas" resuelven la cadena completa de una sola vez,
      // sin esperar a que el usuario edite otro campo para que el valor
      // final se ponga al día. Con tantas pasadas como calculados haya
      // alcanza para cualquier cadena de dependencias, por larga que sea;
      // no actualizan pantalla todavía, solo van resolviendo valores[] —
      // la pasada de abajo sí actualiza el DOM y los avisos, ya con todo
      // resuelto (o con el error real si de verdad falta algo).
      for (var pasada = 0; pasada < codigosCalculados.length; pasada++) {
        codigosCalculados.forEach(function (codigo) {
          try {
            var r = C.evaluarFormula(formulasCalculadas[codigo], valores);
            if (isFinite(r)) valores[codigo] = r;
          } catch (e) { /* se reintenta en la próxima pasada, o se reporta abajo si nunca se resuelve */ }
        });
      }
      codigosCalculados.forEach(function (codigo) {
        var el = contenedor.querySelector('[data-param="' + codigo + '"]');
        if (!el) return;
        var valorNuevo = "";
        var hintTexto = "🧮 Calculado automáticamente";
        var hintEsError = false;
        try {
          var resultado = C.evaluarFormula(formulasCalculadas[codigo], valores);
          if (isFinite(resultado)) valorNuevo = String(Math.round(resultado * 100) / 100);
          else { hintTexto = "🧮 La fórmula no dio un número — revísala en Catálogo."; hintEsError = true; }
        } catch (e) {
          valorNuevo = "";
          // "FALTA:<código>" lo lanza evaluarFormula() cuando el código que
          // usa la fórmula no aparece capturado en NINGÚN examen de la
          // orden — o porque aún no se ha digitado ese valor, o porque el
          // código escrito en la fórmula no coincide con el código real del
          // parámetro (bug real reportado: se copió el código del ejemplo
          // del placeholder — "COLT" — en vez de revisar el código propio
          // de "Colesterol Total" en esa orden). Antes esto quedaba en
          // blanco sin ninguna pista; ahora se avisa cuál código falta.
          var msg = String((e && e.message) || e);
          if (msg.indexOf("FALTA:") === 0) {
            hintTexto = '🧮 Falta el valor de "' + msg.slice(6) + '" — captúralo, o si ya lo hiciste, revisa que ese código exista tal cual en la fórmula (Catálogo → Valores de Referencia).';
          } else {
            hintTexto = "🧮 Fórmula inválida: " + msg;
          }
          hintEsError = true;
        }
        if (el.value !== valorNuevo) { el.value = valorNuevo; el.dispatchEvent(new Event("input")); }
        var hintEl = contenedor.querySelector('[data-calc-hint="' + codigo + '"]');
        if (hintEl) { hintEl.textContent = hintTexto; hintEl.style.color = hintEsError ? "var(--danger)" : ""; }
      });
    }

    // Barra de salto rápido entre los exámenes de esta orden — para no
    // tener que desplazarse buscando un examen puntual cuando la orden
    // trae varios (ej. un perfil con 6-8 exámenes). Solo aparece con más
    // de uno (con un solo examen no aporta nada). El punto de color usa
    // el mismo código que el borde de cada tarjeta (ver buildExamCard)
    // para reconocer el estado de cada examen de un vistazo, sin tener
    // que leer el badge uno por uno.
    function renderIndiceExamenes() {
      var cont = document.getElementById("examenes-indice");
      if (!cont) return;
      // Se recalcula desde order.examenes (no se recibe por parámetro) a
      // propósito: así se puede llamar de nuevo después de guardar UN
      // examen puntual (ver "preliminar"/"validar" más abajo) sin tener
      // que repintar toda la orden, y siempre con el mismo orden e índices
      // que buildExamCard (misma función, mismos datos de entrada).
      var examenesOrdenados = C.ordenarPorExamen(order.examenes, tenant, function (ex) { return (ex && ex.examId) || ""; });
      if (examenesOrdenados.length < 2) { cont.innerHTML = ""; return; }
      cont.innerHTML = '<div class="examenes-indice">' +
        examenesOrdenados.map(function (ex, idx) {
          var cat = C.examenEfectivo(ex.examId, tenant);
          var nombre = cat ? cat.nombre : ex.examId;
          var colorKey = ex.estado === "en_proceso" ? "pendiente" : ex.estado;
          return '<div class="examenes-indice-item" data-ir="' + idx + '"><span class="examenes-indice-dot examenes-indice-dot-' + colorKey + '"></span>' + U.esc(nombre) + "</div>";
        }).join("") + "</div>";
      cont.querySelectorAll("[data-ir]").forEach(function (item) {
        item.addEventListener("click", function () {
          var destino = document.getElementById("examen-card-" + item.dataset.ir);
          if (destino) destino.scrollIntoView({ behavior: "smooth", block: "start" });
        });
      });
      // Resalta en la barra cuál tarjeta está a la vista mientras se
      // desplaza la pantalla, para ubicarse sin leer el encabezado de
      // cada una — un detalle que no es crítico si falla (navegador muy
      // viejo sin IntersectionObserver), por eso queda fuera del flujo
      // principal de guardar/validar resultados.
      if (window.IntersectionObserver) {
        var obs = new IntersectionObserver(function (entries) {
          entries.forEach(function (entry) {
            var idx = entry.target.id.replace("examen-card-", "");
            var item = cont.querySelector('[data-ir="' + idx + '"]');
            if (item) item.classList.toggle("activo", entry.isIntersecting);
          });
        }, { rootMargin: "-10% 0px -70% 0px" });
        examenesOrdenados.forEach(function (ex, idx) {
          var el = document.getElementById("examen-card-" + idx);
          if (el) obs.observe(el);
        });
      }
    }

    function build() {
      var puedeRemision = window.BIO_REMISION && window.BIO_REMISION.puedeGestionar(session);
      // El nombre del paciente es lo primero que un bacteriólogo(a) necesita
      // confirmar al abrir una orden — por eso va como título grande,
      // destacado, y el número de orden/estado general quedan arriba como
      // pastillas pequeñas (igual de visibles, pero sin competir por la
      // atención). La edad/sexo/EPS/médico, antes una sola frase larga que
      // se partía a la mitad en celular, ahora son chips independientes:
      // cada uno se acomoda solo sin cortar palabras.
      root.innerHTML =
        '<div class="card orden-header-card"><div class="orden-header-top">' +
        '<span class="orden-chip-numero">Orden ' + order.numeroOrden + "</span>" +
        window.BIO_badgeEstado(order.estadoGeneral || "pendiente") +
        '<div class="flex gap-2 wrap orden-header-acciones"><a class="btn btn-ghost btn-sm" id="btn-back">Volver a la bandeja</a>' +
        (puedeRemision ? '<button class="btn btn-outline btn-sm" id="btn-remision">' + U.icon("send") + " Hoja de Remisión</button>" : "") +
        "</div></div>" +
        '<h3 class="orden-header-paciente">' + (pac ? U.esc(U.nombreCompleto(pac)) : "—") + "</h3>" +
        '<div class="orden-header-meta">' +
        (pac ? '<span class="meta-chip">' + U.esc(U.edadTexto(pac)) + "</span><span class=\"meta-chip\">" + U.esc(pac.sexo) + "</span><span class=\"meta-chip\">" + U.esc(pac.eps || "Particular") + "</span>" : "") +
        '<span class="meta-chip">🩺 Médico: ' + U.esc(order.medicoRemitente || "—") + "</span>" +
        "</div>" +
        ((order.diagnostico || order.observacionesClinicas) ?
          '<div class="callout-clinico">' +
            '<div class="callout-clinico-label">' + U.icon("activity") + " Datos clínicos aportados al crear la orden</div>" +
            (order.diagnostico ? "<p><b>Diagnóstico / Motivo:</b> " + U.esc(order.diagnostico) + "</p>" : "") +
            (order.observacionesClinicas ? "<p><b>Observaciones:</b> " + U.esc(order.observacionesClinicas).replace(/\n/g, "<br/>") + "</p>" : "") +
          "</div>" : "") +
        "</div>" +
        '<div id="examenes-indice"></div>' +
        '<div id="exam-cards" style="margin-top:16px"></div>';
      document.getElementById("btn-back").addEventListener("click", function () { location.hash = "#/resultados"; });
      var btnRemision = document.getElementById("btn-remision");
      if (btnRemision) btnRemision.addEventListener("click", function () { window.BIO_REMISION.abrir(order, pac, tenant, build); });

      var host = document.getElementById("exam-cards");
      // Red de seguridad final: pase lo que pase al construir los exámenes
      // de esta orden (dato viejo/corrupto, un contenedor que no se
      // encontró, cualquier cosa no prevista), la pantalla YA NUNCA debe
      // quedar en blanco sin explicación — como mínimo se ve el motivo
      // exacto en pantalla, listo para copiar y mandar a soporte, en vez de
      // un espacio vacío que no dice nada.
      try {
        if (!host) throw new Error("No se encontró el contenedor de exámenes de la orden.");
        if (!order.examenes || !order.examenes.length) {
          host.innerHTML = '<div class="card"><p class="text-muted" style="margin:0">Esta orden no tiene ningún examen registrado.</p></div>';
          return;
        }
        // Muestra las tarjetas de examen en el orden que el laboratorio haya
        // personalizado (tenant.ordenExamenes), no en el orden en que se
        // agregaron a la orden — así el bacteriólogo(a) las ve en el orden
        // con el que ya está acostumbrado a trabajar.
        var examenesOrdenados = C.ordenarPorExamen(order.examenes, tenant, function (ex) { return (ex && ex.examId) || ""; });
        // Cada tarjeta se construye por separado, con su propio try/catch:
        // un fallo inesperado en UN examen (dato viejo/corrupto, catálogo
        // editado, etc.) ya no puede tumbar la pantalla completa de
        // resultados — el resto de los exámenes de la orden se siguen
        // viendo y editando con normalidad, y el roto queda señalado con un
        // aviso.
        examenesOrdenados.forEach(function (ex, idx) {
          try {
            host.appendChild(buildExamCard(ex, idx));
          } catch (err) {
            console.error("BIOsoft: fallo al construir la tarjeta del examen " + (ex && ex.examId) + ":", err);
            var aviso = document.createElement("div");
            aviso.className = "card";
            aviso.style.marginBottom = "14px";
            aviso.innerHTML = '<div class="card-header"><h3 class="card-title text-danger">' + U.icon("lock") + " Examen no disponible</h3></div>" +
              '<p class="text-muted" style="margin:8px 0 0">Hubo un problema al mostrar este examen. Contacta a soporte para revisarlo — los demás exámenes de esta orden se pueden ver e ingresar con normalidad.</p>' +
              '<p class="text-muted" style="margin:6px 0 0;font-size:11px">Detalle técnico: <code>' + U.esc(String((err && err.message) || err)) + "</code></p>";
            host.appendChild(aviso);
          }
        });
        renderIndiceExamenes();
        // Recalcula de una vez los parámetros calculados (ej. LDL,
        // Globulinas) con los valores ya guardados de esta orden — así se
        // ve el valor correcto al abrir la orden, sin esperar a que se
        // edite algún campo primero.
        recalcularCalculados();
      } catch (err) {
        console.error("BIOsoft: fallo al mostrar los exámenes de esta orden:", err);
        var mensajeError = '<div class="card"><p class="text-danger" style="margin:0"><b>No se pudieron mostrar los exámenes de esta orden.</b></p>' +
          '<p class="text-muted" style="font-size:12.5px;margin:6px 0 0">Envía una captura de este mensaje a soporte: <code>' + U.esc(String((err && err.message) || err)) + "</code></p></div>";
        if (host) host.innerHTML = mensajeError; else root.insertAdjacentHTML("beforeend", mensajeError);
      }
    }

    function buildExamCard(ex, idx) {
      // Las categorías elegidas a mano (ej. "Fase Folicular" para un
      // parámetro con varios rangos que aplican igual a la paciente, sin
      // poder distinguirse solo por sexo/edad) se guardan junto con cada
      // valor — se recuperan aquí para que al reabrir la orden se siga
      // viendo/usando la misma categoría, y se completan con la selección
      // automática por defecto para los parámetros que aún no tienen una.
      var categoriaOverrides = C.categoriasDeValores(ex.valores || []);
      var exCat;
      function actualizarExCat() {
        exCat = C.examenParaPaciente(ex.examId, tenant, pac, categoriaOverrides);
        if (!exCat) return;
        exCat.parametros.forEach(function (p) {
          if (p.bandaEtiqueta && !categoriaOverrides[p.codigo]) categoriaOverrides[p.codigo] = p.bandaEtiqueta;
        });
      }
      actualizarExCat();
      var card = document.createElement("div");
      card.id = "examen-card-" + idx;
      // Tarjeta compacta de examen: además de apretar espacios, el borde
      // izquierdo toma el color del estado (igual código de color que los
      // puntos de la barra de salto rápido de más arriba) para que, con
      // varios exámenes en la misma orden, se distinga cuál falta sin leer
      // cada badge uno por uno.
      var estadoColorKey = ex.estado === "en_proceso" ? "pendiente" : ex.estado;
      card.className = "card card-examen card-examen-" + estadoColorKey;
      // Un examen de la orden puede quedar apuntando a un código que ya no
      // existe en el catálogo del laboratorio (se eliminó o se renombró
      // desde Configuración → Catálogo, después de que esta orden ya se
      // había creado). Antes esto rompía la construcción de ESTA tarjeta a
      // mitad de camino, y como todas las tarjetas se agregan en un mismo
      // forEach (ver build() más abajo), el error tumbaba TODA la pantalla
      // de resultados dejándola en blanco — para cualquier usuario, no solo
      // para Recepción/Auxiliar. Aquí se aísla: se avisa con claridad de
      // cuál examen específico quedó roto, y el resto de la orden se sigue
      // viendo y editando con total normalidad.
      if (!exCat) {
        card.innerHTML = '<div class="card-header"><div><h3 class="card-title text-danger">' + U.icon("lock") + " Examen no disponible</h3>" +
          '<span class="text-muted" style="font-size:12px">Código: ' + U.esc(ex.examId) + "</span></div></div>" +
          '<p class="text-muted" style="margin:8px 0 0">Este examen ya no existe en el catálogo de tu laboratorio (puede que se haya eliminado o renombrado desde Configuración → Catálogo después de crear esta orden). Contacta a soporte para revisarlo — mientras tanto, los demás exámenes de esta orden se pueden ver e ingresar con normalidad.</p>';
        return card;
      }
      var editable = puedeEditar(session, ex.seccion);
      var locked = ex.estado === "validado" || ex.estado === "remitido";
      var modoRemision = !!ex.remitido;
      // Examen que esta sede NO procesa (ver sedeProcesamientoDelExamen en
      // catalog.js): una orden puede tomarse en una sede y enviarse a otra
      // del mismo laboratorio para procesar solo ESTE examen puntual (ej.
      // un cultivo que únicamente procesa la sede central). Solo la sede
      // que de verdad procesa puede capturarlo — aquí solo se deja ver que
      // existe y su estado actual, nunca tocarlo, para que dos sedes no
      // terminen trabajando el mismo examen a la vez.
      var sedeProceso = C.sedeProcesamientoDelExamen(ex, order);
      var bloqueadoPorOtraSede = !!(sedeEnUso && sedeProceso && sedeProceso !== sedeEnUso);
      if (bloqueadoPorOtraSede) {
        card.innerHTML = '<div class="card-header"><div><h3 class="card-title">' + U.esc(exCat.nombre) + '</h3>' +
          '<span class="text-muted" style="font-size:12px">' + C.seccionNombre(ex.seccion, tenant) + "</span></div>" +
          window.BIO_badgeEstado(ex.estado === "en_proceso" ? "pendiente" : ex.estado) + "</div>" +
          '<p style="margin:8px 0 0">' + C.sedeTagHtml(tenant, sedeProceso) + " Este examen se procesa en otra sede de tu laboratorio — aquí solo se ve su estado, sin poder capturarlo.</p>";
        return card;
      }
      var pdfPendienteDataUrl = "";
      var pdfPendienteNombre = "";
      // PDF propio del equipo (ver "Adjuntar PDF del equipo" más abajo,
      // renderCapturaNormal) — para un examen que SÍ se procesa en este
      // laboratorio pero cuyo equipo ya genera su propio PDF (ej. cultivo/
      // antibiograma, prueba molecular) y el laboratorio quiere dejarlo
      // anexado como respaldo, sin que eso lo marque como "remitido" a un
      // laboratorio externo (que es un concepto distinto, ver más arriba).
      var pdfAnexoPendienteDataUrl = "";
      var pdfAnexoPendienteNombre = "";

      var valuesMap = {};
      (ex.valores || []).forEach(function (v) { valuesMap[v.codigo] = v.valor; });

      // Estado en memoria de cada parámetro tipo "panel" (antibiograma /
      // alergia): un arreglo de ítems elegidos del catálogo maestro, cada
      // uno con su propio resultado. Vive aparte de valuesMap porque no es
      // un string simple — se serializa a JSON solo al guardar (collectValues).
      var panelState = {};
      exCat.parametros.forEach(function (p) {
        if (p.tipo === "panel") panelState[p.codigo] = C.parsePanelValor(valuesMap[p.codigo]);
      });

      function headerHtml() {
        return '<div class="card-header"><div><h3 class="card-title">' + U.esc(exCat.nombre) + '</h3>' +
          '<p class="card-meta">' + C.seccionNombre(ex.seccion, tenant) + (exCat.cups ? " · CUPS " + U.esc(exCat.cups) : "") + (exCat.muestra ? " · Muestra: " + U.esc(exCat.muestra) : "") + (exCat.metodo ? " · Método: " + U.esc(exCat.metodo) : "") + "</p>" +
          '<div style="margin-top:6px">' + tuboChip(exCat.tubo) +
          (ex.recibidoDeEquipo ? ' <span class="chip" style="background:#eef2ff;color:#4338ca">🔌 Recibido de ' + U.esc(ex.equipoOrigen || "equipo") + (ex.estado !== "validado" ? " — revisa antes de validar" : "") + "</span>" : "") +
          "</div></div>" +
          window.BIO_badgeEstado(ex.estado === "en_proceso" ? "pendiente" : ex.estado) + "</div>";
      }

      function renderReadOnlyRemitido() {
        card.innerHTML = headerHtml() +
          '<div class="card" style="background:var(--surface-2);box-shadow:none">' +
          '<p style="margin:0"><b>Examen remitido a laboratorio de referencia</b></p>' +
          '<p class="text-muted" style="margin:4px 0">Laboratorio: <b>' + U.esc(ex.laboratorioRemision || "—") + "</b> · Recibido: " + (ex.fechaValidacion ? U.fmtFecha(ex.fechaValidacion) : "—") + " · Registrado por: " + U.esc(ex.validadoPor || "—") + "</p>" +
          '<div class="flex gap-2 wrap" style="margin-top:8px">' +
          (ex.pdfRemitidoDataUrl ? '<button class="btn btn-outline btn-sm" data-action="verpdf">' + U.icon("file") + " Ver PDF Remitido</button>" : "") +
          (editable ? '<button class="btn btn-danger btn-sm" data-action="corregir">' + U.icon("lock") + " Reemplazar PDF (requiere clave admin)</button>" : "") +
          "</div></div>" +
          (ex.correcciones && ex.correcciones.length ? '<p class="text-muted" style="font-size:12px;margin-top:8px">' + U.icon("history") + " Este examen tiene " + ex.correcciones.length + " corrección(es) registrada(s) en la trazabilidad." : "");

        var bv = card.querySelector('[data-action="verpdf"]');
        if (bv) bv.addEventListener("click", function () { U.openDataUrlInNewTab(ex.pdfRemitidoDataUrl); });
        var bc = card.querySelector('[data-action="corregir"]');
        if (bc) bc.addEventListener("click", function () { abrirCorreccion(ex, exCat, order, build); });
      }

      function renderFormularioRemision() {
        // "Recortar encabezado" (mm desde arriba del PDF subido): al armar
        // el informe final, en vez de pegar la primera página del PDF del
        // laboratorio externo tal cual (con su logo y sus datos), se le
        // recorta esa franja superior y se dibuja ENCIMA el membrete propio
        // del laboratorio — el resultado se ve como un examen más del
        // informe, sin ningún rastro del laboratorio de referencia (ver el
        // merge de "referidos" con recorte en buildResultsPdf, pdf.js). Es
        // una franja FIJA en milímetros, no una vista previa recortable en
        // pantalla — cada laboratorio de referencia diseña su PDF distinto,
        // así que este valor es una estimación que puede necesitar ajuste;
        // se puede volver a guardar cuantas veces haga falta sin tener que
        // resubir el archivo. Por defecto queda en 0 (no recortar, se pega
        // el PDF completo tal cual, como funcionaba antes de este ajuste)
        // a propósito — un valor por defecto distinto de 0 podría recortar
        // sin querer resultados reales de un laboratorio cuyo PDF trae poco
        // o ningún encabezado; hay que revisar el archivo con "Ver archivo
        // original" y decidir el recorte a propósito.
        var recorteActual = ex.pdfRemitidoRecorteMm || 0;
        card.innerHTML = headerHtml() +
          '<p class="text-muted">Marca este examen como remitido cuando se envía a procesar en un laboratorio externo más especializado. El PDF que subas aquí queda como respaldo interno; en el informe que recibe el paciente, esa primera página se muestra con TU membrete y diseño en vez del logo y los datos del laboratorio de referencia' + (tenant.pais === "CO" ? ", conforme a la Resolución 3100" : "") + ".</p>" +
          (editable ? '<div class="checkbox-row"><input type="checkbox" id="chk-remitido" checked/><label style="margin:0" for="chk-remitido">Este examen se remite a un laboratorio externo</label></div>' : "") +
          '<div class="form-grid">' +
          '<div class="field"><label>Laboratorio de Referencia *</label><input id="f-labref" value="' + U.esc(ex.laboratorioRemision || "") + '" placeholder="Ej: Laboratorio Especializado XYZ"/></div>' +
          '<div class="field"><label>PDF del Informe Remitido *</label><input type="file" id="f-pdfref" accept="application/pdf"/></div>' +
          '<div class="field"><label>Recortar encabezado del PDF (mm desde arriba)</label><input type="number" id="f-pdfref-recorte" min="0" step="1" value="' + recorteActual + '"/>' +
          '<span class="text-muted" style="font-size:11px">0 = no recortar, se pega el PDF completo tal cual (como antes). Abre el archivo con "Ver archivo original" para calcular cuánto mide el logo/encabezado del otro laboratorio.</span></div>' +
          "</div>" +
          '<div id="pdfref-preview" class="text-muted" style="font-size:12.5px">' + (ex.pdfRemitidoNombre ? "Archivo actual: " + U.esc(ex.pdfRemitidoNombre) : "Sin archivo cargado") + "</div>" +
          '<div class="flex gap-2 wrap" style="margin-top:8px" id="pdfref-verbtn-wrap"></div>' +
          '<div class="flex gap-2 wrap acciones-examen">' +
          '<button class="btn btn-primary btn-sm" data-action="guardar-remision">' + U.icon("check") + " Guardar Remisión</button>" +
          "</div>";

        function actualizarBotonVer() {
          var wrap2 = card.querySelector("#pdfref-verbtn-wrap");
          var pdfActual = pdfPendienteDataUrl || ex.pdfRemitidoDataUrl;
          wrap2.innerHTML = pdfActual ? '<button type="button" class="btn btn-outline btn-sm" data-action="ver-original">' + U.icon("file") + " Ver archivo original</button>" : "";
          var bv2 = wrap2.querySelector('[data-action="ver-original"]');
          if (bv2) bv2.addEventListener("click", function () { U.openDataUrlInNewTab(pdfActual); });
        }
        actualizarBotonVer();

        var chk = card.querySelector("#chk-remitido");
        if (chk) chk.addEventListener("change", function () { if (!chk.checked) { modoRemision = false; renderCapturaNormal(); } });
        card.querySelector("#f-pdfref").addEventListener("change", function (e) {
          var file = e.target.files[0];
          if (!file) return;
          var reader = new FileReader();
          reader.onload = function (ev) {
            pdfPendienteDataUrl = ev.target.result;
            pdfPendienteNombre = file.name;
            card.querySelector("#pdfref-preview").textContent = "Archivo seleccionado: " + file.name;
            actualizarBotonVer();
          };
          reader.readAsDataURL(file);
        });
        card.querySelector('[data-action="guardar-remision"]').addEventListener("click", function () {
          var lab = card.querySelector("#f-labref").value.trim();
          var pdf = pdfPendienteDataUrl || ex.pdfRemitidoDataUrl;
          var pdfNombre = pdfPendienteNombre || ex.pdfRemitidoNombre;
          var recorteMm = parseFloat(card.querySelector("#f-pdfref-recorte").value);
          if (!lab) { U.toast("Indica el nombre del laboratorio de referencia.", "error"); return; }
          if (!pdf) { U.toast("Adjunta el PDF del informe remitido.", "error"); return; }
          ex.remitido = true; ex.laboratorioRemision = lab; ex.pdfRemitidoDataUrl = pdf; ex.pdfRemitidoNombre = pdfNombre;
          ex.pdfRemitidoRecorteMm = isNaN(recorteMm) ? 0 : Math.max(0, recorteMm);
          ex.estado = "remitido"; ex.validadoPor = session.nombre; ex.validadoPorUserId = session.userId; ex.fechaValidacion = S.nowISO();
          S.recalcEstadoGeneral(order); S.saveOrder(order);
          if (window.BIO_REPORTS) window.BIO_REPORTS.publicarAutomaticamenteSiCorresponde(order).then(function (r) {
            // Se resuelve con {publicado:false, razon} cuando no correspondía
            // publicar (PDF muy grande, orden sin código, etc.) — eso NO cae
            // en el .catch de abajo, así que sin este aviso el laboratorio no
            // se enteraba de que, aun con la Página Web activa, este
            // resultado puntual no quedó disponible para el paciente.
            if (r && !r.publicado && tenant && tenant.paginaWeb && tenant.paginaWeb.activo) {
              U.toast("El resultado se guardó bien, pero no quedó publicado en la Página Web: " + (r.razon || "motivo desconocido") + ".", "error");
            } else if (r && r.publicado && r.sinAnexoEquipo && tenant && tenant.paginaWeb && tenant.paginaWeb.activo) {
              U.toast("Se publicó en la Página Web, pero sin el PDF anexado del equipo (es muy pesado) — el paciente ve sus resultados con normalidad.", "success");
            }
          }).catch(function (err) {
            console.warn("BIOsoft: no se pudo publicar automáticamente el resultado en la Página Web ->", err);
            U.toast("El resultado se guardó bien, pero no se pudo publicar en la Página Web: " + (err && (err.message || err.code) || "error desconocido") + ". Entra al detalle de esta orden y usa el botón \"Republicar resultado\" cuando la conexión mejore — no hace falta volver a validar.", "error");
          });
          S.addAudit(session.tenantId, session.nombre, session.rol, "MARK_REFERRED_EXAM", "resultado", order.id + ":" + ex.examId, "Registró remisión de " + exCat.nombre + " al laboratorio " + lab + " (Orden " + order.numeroOrden + ").");
          U.toast("Remisión registrada.", "success");
          card.replaceWith(buildExamCard(ex, idx));
          renderIndiceExamenes();
        });
      }

      // Sincroniza lo que el usuario ya haya escrito/seleccionado en pantalla
      // antes de reconstruir la tarjeta (ej. al cambiar una categoría) — para
      // no perder valores ya digitados en otros parámetros.
      function sincronizarValuesMapDesdeDOM() {
        card.querySelectorAll("[data-param]").forEach(function (el) { valuesMap[el.dataset.param] = el.value; });
      }

      // ---------------------------------------------------------------
      // Antibiograma por microorganismo: un cultivo con 2 o más gérmenes
      // aislados (ej. infección mixta) necesita un resultado POR GERMEN
      // para cada antibiótico — ver "ANTIBIOGRAMA POR MICROORGANISMO" en
      // catalog.js. El campo de gérmenes es el primer parámetro tipo
      // "texto"/"descriptivo" con sugerencias (p.sugerencias) del MISMO
      // examen — cada examen de cultivo trae exactamente uno. Se lee del
      // DOM (lo que el bacteriólogo(a) acaba de escribir/elegir, aún sin
      // guardar) cuando ya existe, y de valuesMap (lo último guardado) en
      // el primer render de la tarjeta, antes de que el HTML esté en el DOM.
      // Con 0 o 1 germen, panelTablaHtml() se ve EXACTAMENTE igual que
      // siempre — las columnas por germen solo aparecen con 2 o más.
      function campoGermenDelExamen() {
        return exCat.parametros.filter(function (q) { return (q.tipo === "texto" || q.tipo === "descriptivo") && q.sugerencias; })[0];
      }
      function organismosDelPanel(p) {
        if (p.panelTipo !== "antibiograma") return [];
        var campoGermen = campoGermenDelExamen();
        if (!campoGermen) return [];
        var textareaGermen = card.querySelector('[data-param="' + campoGermen.codigo + '"]');
        var valorGermen = textareaGermen ? textareaGermen.value : (valuesMap[campoGermen.codigo] || "");
        return segmentosGermen(valorGermen);
      }

      // ---------------------------------------------------------------
      // Parámetros tipo "panel" (antibiograma / alergia): el bacteriólogo
      // elige de un catálogo maestro qué ítems aplican a este caso concreto
      // (no todos los urocultivos se prueban contra los mismos antibióticos)
      // y captura un resultado por cada uno. Si falta un ítem en el
      // catálogo, se agrega ahí mismo y queda disponible para la próxima vez.
      // ---------------------------------------------------------------
      // Paleta de separación visual por microorganismo (pedido real: "que no
      // dé pie a ninguna duda al médico que lo lee") — cada germen tiene su
      // propio tono de fondo y un borde grueso de su mismo color, en
      // pantalla y en el PDF (ver pdf.js).
      var ORGANISMO_FONDO = ["#eff6ff", "#fff7ed", "#f0fdf4", "#fdf2f8", "#f5f3ff"];
      var ORGANISMO_BORDE = ["#60a5fa", "#fb923c", "#4ade80", "#f472b6", "#a78bfa"];

      function panelBoxHtml(p) {
        if (p.panelTipo === "antibiograma") {
          var organismosBox = organismosDelPanel(p);
          // En la práctica real, los antibióticos que se le prueban a cada
          // germen NO siempre son los mismos (ej. un gramnegativo y un
          // grampositivo casi nunca comparten panel) — con 2+ gérmenes cada
          // uno tiene su PROPIA caja, con su propio "Agregar antibióticos" y
          // su propia tabla, en vez de forzar una sola lista compartida.
          if (organismosBox.length > 1) return panelBoxHtmlMultiOrganismo(p, organismosBox);
        }
        var catalogo = C.panelCatalogo(tenant, p.panelTipo);
        var items = panelState[p.codigo] || [];
        var agregados = {};
        items.forEach(function (it) { agregados[it.codigo] = true; });
        var frecuentes = C.panelFrecuentes(p.panelTipo).map(function (cod) { return catalogo.filter(function (c) { return c.codigo === cod; })[0]; }).filter(function (c) { return c && !agregados[c.codigo]; });
        var disponibles = catalogo.filter(function (c) { return !agregados[c.codigo]; });

        var nombreItem = p.panelTipo === "alergia" ? "alérgeno" : p.panelTipo === "parasito" ? "parásito" : "antibiótico";
        var iconoPanel = p.panelTipo === "alergia" ? "🤧" : p.panelTipo === "parasito" ? "🪱" : "🧫";
        // Parasitología: un botón aparte, bien visible, para decir
        // explícitamente "sí se revisó y no se encontró nada" — en vez de
        // dejar el panel vacío, que se vería como una captura sin terminar.
        var negativoHtml = (p.panelTipo === "parasito" && editable) ?
          '<button type="button" class="btn btn-outline btn-sm" data-panel-negativo="' + p.codigo + '" style="border-color:#15803d;color:#15803d;margin-bottom:8px">' + U.icon("check") + " Marcar como Negativo (no se observan parásitos)</button>" : "";
        // Los accesos rápidos (lo que más se usa) quedan siempre a la
        // vista; buscar en el resto del catálogo o agregar uno nuevo queda
        // plegado en "Buscar otro…" — para que la zona de "agregar" no
        // compita visualmente con la tabla de resultados, que es lo que el
        // bacteriólogo(a) necesita ver y diligenciar más rápido.
        var controlesHtml = !editable ? "" :
          '<div class="panel-agregar">' +
          '<p class="panel-agregar-label">➕ Agregar ' + nombreItem + "s</p>" +
          negativoHtml +
          (frecuentes.length ? '<div class="flex gap-2 wrap">' +
            frecuentes.map(function (c) { return '<button type="button" class="btn btn-sm panel-chip-quick" data-panel-quick="' + p.codigo + ':' + c.codigo + '">+ ' + U.esc(c.nombre) + "</button>"; }).join("") +
            "</div>" : "") +
          '<details class="panel-agregar-mas"><summary>Buscar otro ' + nombreItem + " / agregar uno nuevo</summary>" +
          '<div class="flex gap-2 wrap" style="margin-top:8px">' +
          '<select data-panel-sel="' + p.codigo + '" style="flex:1;min-width:180px"><option value="">Buscar y agregar ' + nombreItem + "…</option>" +
          disponibles.map(function (c) { return '<option value="' + U.esc(c.codigo) + '">' + U.esc(c.nombre) + "</option>"; }).join("") +
          "</select>" +
          '<button type="button" class="btn btn-outline btn-sm" data-panel-addsel="' + p.codigo + '">Agregar</button>' +
          "</div>" +
          '<div class="flex gap-2 wrap" style="margin-top:8px">' +
          '<input type="text" data-panel-nuevo="' + p.codigo + '" placeholder="¿No está en la lista? Escríbelo y agrégalo…" style="flex:1;min-width:180px"/>' +
          '<button type="button" class="btn btn-ghost btn-sm" data-panel-addnuevo="' + p.codigo + '">' + U.icon("plus") + " Nuevo</button>" +
          "</div>" +
          '<div style="margin-top:8px"><button type="button" class="btn btn-ghost btn-sm" data-panel-catalogo="' + p.codigo + '">' + U.icon("settings") + " Editar catálogo de " + nombreItem + "s del laboratorio</button></div>" +
          "</details>" +
          "</div>";

        return '<div class="card panel-box">' +
          '<div class="panel-box-header"><h4>' + iconoPanel + " " + U.esc(p.nombre) + "</h4>" +
          (p.refText ? "<p>" + U.esc(p.refText) + "</p>" : "") +
          "</div>" +
          controlesHtml +
          '<div data-panel-tabla="' + p.codigo + '">' + panelTablaHtml(p) + "</div>" +
          "</div>";
      }

      function panelTablaHtml(p, soloLectura) {
        var interactivo = editable && !soloLectura;
        var items = panelState[p.codigo] || [];
        if (!items.length) return '<p class="panel-vacio">Aún no se ha agregado ningún ' + (p.panelTipo === "alergia" ? "alérgeno" : p.panelTipo === "parasito" ? "parásito" : "antibiótico") + (interactivo ? " — toca uno de arriba para empezar." : ".") + "</p>";
        if (p.panelTipo === "parasito") {
          return '<div class="table-wrap"><table><thead><tr><th>Parásito / Elemento Parasitario</th><th>Hallazgo</th>' + (interactivo ? "<th></th>" : "") + "</tr></thead><tbody>" +
            items.map(function (it) {
              var esNegativo = it.codigo === C.PARASITO_NEGATIVO_CODIGO;
              var celda = esNegativo ? "<td><b>Negativo</b></td>" :
                "<td style='min-width:100px'><select data-panel-res='" + p.codigo + ":" + it.codigo + "' " + (!interactivo ? "disabled" : "") + ">" +
                C.CRUCES_PARASITO.map(function (o) { return "<option " + (o === it.resultado ? "selected" : "") + ">" + o + "</option>"; }).join("") + "</select></td>";
              return "<tr><td>" + (esNegativo ? "<i>" + U.esc(it.nombre) + "</i>" : U.esc(it.nombre)) + "</td>" + celda +
                (interactivo ? "<td><button type='button' class='btn btn-ghost btn-sm' data-panel-quitar='" + p.codigo + ":" + it.codigo + "'>✕</button></td>" : "") + "</tr>";
            }).join("") + "</tbody></table></div>";
        }
        if (p.panelTipo === "alergia") {
          return '<div class="table-wrap"><table><thead><tr><th>Alérgeno</th><th>Conc. IgE (kU/L)</th><th>Clase</th><th>Interpretación</th>' + (interactivo ? "<th></th>" : "") + "</tr></thead><tbody>" +
            items.map(function (it) {
              var c = it.valor !== "" && it.valor != null ? C.claseIgE(it.valor) : null;
              return "<tr><td>" + U.esc(it.nombre) + "</td><td style='min-width:110px'><input type='number' step='any' data-panel-res='" + p.codigo + ":" + it.codigo + "' value='" + U.esc(it.valor || "") + "' " + (!interactivo ? "disabled" : "") + "/></td>" +
                "<td data-panel-clase='" + p.codigo + ":" + it.codigo + "'>" + (c ? c.clase : "—") + "</td>" +
                "<td data-panel-interp='" + p.codigo + ":" + it.codigo + "'>" + (c ? '<span class="flag-' + (c.interpretacion === "Positivo" ? "alto" : "normal") + '">' + c.interpretacion + "</span>" : "—") + "</td>" +
                (interactivo ? "<td><button type='button' class='btn btn-ghost btn-sm' data-panel-quitar='" + p.codigo + ":" + it.codigo + "'>✕</button></td>" : "") + "</tr>";
            }).join("") + "</tbody></table></div>";
        }
        // La Concentración Inhibitoria Mínima (CIM, µg/mL) es opcional —
        // solo se muestra esta columna extra si el laboratorio la activó
        // en Configuración (tenant.reportarCIM); muchos laboratorios
        // trabajan solo con disco-difusión (Sensible/Intermedio/
        // Resistente) y no necesitan digitar ningún número aparte.
        var conCIM = !!tenant.reportarCIM;
        // Botones S/I/R de un clic en vez de un <select>: se ve de un
        // vistazo cuál antibiótico aún falta por resultar (los 3 botones
        // en gris) y cuál ya quedó resuelto (botón de color encendido) —
        // más rápido de diligenciar y más difícil dejar uno sin marcar sin
        // darse cuenta, igual que en los grandes laboratorios de
        // referencia.
        var SIR_CLASE = { Sensible: "sir-s", Intermedio: "sir-i", Resistente: "sir-r" };
        var SIR_LETRA = { Sensible: "S", Intermedio: "I", Resistente: "R" };
        return '<div class="panel-tabla-wrap table-wrap"><table><thead><tr><th>Antibiótico</th><th style="text-align:center">S&nbsp;&nbsp;I&nbsp;&nbsp;R</th>' + (conCIM ? "<th>CIM (µg/mL)</th>" : "") + (interactivo ? "<th></th>" : "") + "</tr></thead><tbody>" +
          items.map(function (it) {
            return "<tr><td class='panel-ab-nombre'>" + U.esc(it.nombre) + "</td><td>" +
              '<div class="sir-group">' +
              C.RESULTADOS_ANTIBIOGRAMA.map(function (o) {
                return '<button type="button" class="sir-btn ' + SIR_CLASE[o] + (it.resultado === o ? " activo" : "") + '" data-panel-sir="' + p.codigo + ":" + it.codigo + '" data-valor="' + o + '" ' + (!interactivo ? "disabled" : "") + ">" + SIR_LETRA[o] + "</button>";
              }).join("") +
              "</div></td>" +
              (conCIM ? "<td style='min-width:90px'><input data-panel-cim='" + p.codigo + ":" + it.codigo + "' value='" + U.esc(it.cim || "") + "' placeholder='Ej: ≤0.5' " + (!interactivo ? "disabled" : "") + "/></td>" : "") +
              (interactivo ? "<td><button type='button' class='btn btn-ghost btn-sm' data-panel-quitar='" + p.codigo + ":" + it.codigo + "'>✕</button></td>" : "") + "</tr>";
          }).join("") + "</tbody></table></div>";
      }

      // ---------------------------------------------------------------
      // Antibiograma con 2+ gérmenes aislados: una CAJA independiente por
      // microorganismo (su propio "Agregar antibióticos" y su propia tabla
      // S/I/R), en vez de una sola lista compartida — porque en la
      // práctica real los antibióticos que se le prueban a cada germen no
      // siempre son los mismos. Cada ítem se guarda igual que siempre
      // ({codigo, nombre, resultado, cim}), solo que además trae
      // "organismoNombre" (el nombre EXACTO del germen al que pertenece,
      // tal cual aparece en el campo de "Germen aislado") — se identifica
      // por NOMBRE y no por posición para que reordenar o quitar un germen
      // nunca mezcle el resultado de uno con el de otro. Con 0 o 1 germen
      // ningún ítem trae "organismoNombre" — se guarda y se ve EXACTAMENTE
      // igual que siempre (ver panelTablaHtml más arriba).
      // ---------------------------------------------------------------
      function panelBoxHtmlMultiOrganismo(p, organismos) {
        return '<div class="card panel-box">' +
          '<div class="panel-box-header"><h4>🧫 ' + U.esc(p.nombre) + "</h4>" +
          (p.refText ? "<p>" + U.esc(p.refText) + "</p>" : "") +
          '<p class="text-muted" style="margin:6px 0 0;font-size:12.5px">Cultivo con ' + organismos.length + ' microorganismos aislados — agrega y resulta los antibióticos de cada uno por separado (no tienen que ser los mismos).</p>' +
          "</div>" +
          '<div data-panel-multi="' + p.codigo + '" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:16px;margin-top:10px">' +
          organismos.map(function (nombreOrg, orgIdx) { return organismoBoxHtml(p, nombreOrg, orgIdx); }).join("") +
          "</div></div>";
      }

      function itemsDelOrganismo(p, nombreOrg) {
        return (panelState[p.codigo] || []).filter(function (it) { return it.organismoNombre === nombreOrg; });
      }

      function organismoBoxHtml(p, nombreOrg, orgIdx) {
        var fondo = ORGANISMO_FONDO[orgIdx % ORGANISMO_FONDO.length], borde = ORGANISMO_BORDE[orgIdx % ORGANISMO_BORDE.length];
        var items = itemsDelOrganismo(p, nombreOrg);
        var catalogo = C.panelCatalogo(tenant, "antibiograma");
        var agregados = {};
        items.forEach(function (it) { agregados[it.codigo] = true; });
        var frecuentes = C.panelFrecuentes("antibiograma").map(function (cod) { return catalogo.filter(function (c) { return c.codigo === cod; })[0]; }).filter(function (c) { return c && !agregados[c.codigo]; });
        var disponibles = catalogo.filter(function (c) { return !agregados[c.codigo]; });
        var controlesHtml = !editable ? "" :
          '<div class="panel-agregar">' +
          (frecuentes.length ? '<div class="flex gap-2 wrap">' +
            frecuentes.map(function (c) { return '<button type="button" class="btn btn-sm panel-chip-quick" data-panel-quick-org="' + p.codigo + ':' + c.codigo + '">+ ' + U.esc(c.nombre) + "</button>"; }).join("") +
            "</div>" : "") +
          '<details class="panel-agregar-mas"><summary>Buscar otro antibiótico / agregar uno nuevo</summary>' +
          '<div class="flex gap-2 wrap" style="margin-top:8px">' +
          '<select data-panel-sel-org style="flex:1;min-width:150px"><option value="">Buscar y agregar antibiótico…</option>' +
          disponibles.map(function (c) { return '<option value="' + U.esc(c.codigo) + '">' + U.esc(c.nombre) + "</option>"; }).join("") +
          "</select>" +
          '<button type="button" class="btn btn-outline btn-sm" data-panel-addsel-org>Agregar</button>' +
          "</div>" +
          '<div class="flex gap-2 wrap" style="margin-top:8px">' +
          '<input type="text" data-panel-nuevo-org placeholder="¿No está en la lista? Escríbelo y agrégalo…" style="flex:1;min-width:150px"/>' +
          '<button type="button" class="btn btn-ghost btn-sm" data-panel-addnuevo-org>' + U.icon("plus") + " Nuevo</button>" +
          "</div>" +
          "</details>" +
          "</div>";
        return '<div class="panel-organismo-box" style="background:' + fondo + ";border-left:4px solid " + borde + ';border-radius:10px;padding:12px" data-panel-organismo-box="' + p.codigo + ":" + orgIdx + '">' +
          '<h5 style="margin:0 0 8px;font-size:13.5px;font-weight:800">' + U.esc(nombreOrg) + "</h5>" +
          controlesHtml +
          '<div data-panel-tabla-org style="margin-top:8px">' + panelTablaOrganismoHtml(p, items) + "</div>" +
          "</div>";
      }

      function panelTablaOrganismoHtml(p, items) {
        if (!items.length) return '<p class="panel-vacio" style="font-size:12.5px;margin:6px 0 0">Sin antibióticos agregados' + (editable ? " para este germen todavía — toca uno de arriba." : ".") + "</p>";
        var conCIM = !!tenant.reportarCIM;
        var SIR_CLASE = { Sensible: "sir-s", Intermedio: "sir-i", Resistente: "sir-r" };
        var SIR_LETRA = { Sensible: "S", Intermedio: "I", Resistente: "R" };
        return '<div class="table-wrap"><table><thead><tr><th>Antibiótico</th><th style="text-align:center">S&nbsp;&nbsp;I&nbsp;&nbsp;R</th>' + (conCIM ? "<th>CIM</th>" : "") + (editable ? "<th></th>" : "") + "</tr></thead><tbody>" +
          items.map(function (it) {
            return "<tr><td class='panel-ab-nombre'>" + U.esc(it.nombre) + "</td><td>" +
              '<div class="sir-group">' +
              C.RESULTADOS_ANTIBIOGRAMA.map(function (o) {
                return '<button type="button" class="sir-btn ' + SIR_CLASE[o] + (it.resultado === o ? " activo" : "") + '" data-panel-sir-org="' + it.codigo + '" data-valor="' + o + '" ' + (!editable ? "disabled" : "") + ">" + SIR_LETRA[o] + "</button>";
              }).join("") +
              "</div></td>" +
              (conCIM ? "<td style='min-width:80px'><input data-panel-cim-org='" + it.codigo + "' value='" + U.esc(it.cim || "") + "' placeholder='CIM' " + (!editable ? "disabled" : "") + "/></td>" : "") +
              (editable ? "<td><button type='button' class='btn btn-ghost btn-sm' data-panel-quitar-org='" + it.codigo + "'>✕</button></td>" : "") + "</tr>";
          }).join("") + "</tbody></table></div>";
      }

      function wirePanelBoxMultiOrganismo(p, organismos) {
        var wrap = card.querySelector('[data-panel-multi="' + p.codigo + '"]');
        if (!wrap) return;

        function wireOrganismo(nombreOrg, orgIdx) {
          var box = wrap.querySelector('[data-panel-organismo-box="' + p.codigo + ":" + orgIdx + '"]');
          if (!box) return;
          function reRender() { box.outerHTML = organismoBoxHtml(p, nombreOrg, orgIdx); wireOrganismo(nombreOrg, orgIdx); }
          function buscarItem(codItem) { return itemsDelOrganismo(p, nombreOrg).filter(function (x) { return x.codigo === codItem; })[0]; }
          function agregarItemOrganismo(item) {
            if (buscarItem(item.codigo)) return;
            panelState[p.codigo] = (panelState[p.codigo] || []).concat([{ codigo: item.codigo, nombre: item.nombre, organismoNombre: nombreOrg, resultado: "", cim: "" }]);
            reRender();
          }
          box.querySelectorAll("[data-panel-quick-org]").forEach(function (b) {
            b.addEventListener("click", function () {
              var codItem = b.dataset.panelQuickOrg.split(":")[1];
              var item = C.panelCatalogo(tenant, "antibiograma").filter(function (c) { return c.codigo === codItem; })[0];
              if (item) agregarItemOrganismo(item);
            });
          });
          var selEl = box.querySelector("[data-panel-sel-org]");
          var btnAddSel = box.querySelector("[data-panel-addsel-org]");
          if (btnAddSel) btnAddSel.addEventListener("click", function () {
            if (!selEl.value) return;
            var item = C.panelCatalogo(tenant, "antibiograma").filter(function (c) { return c.codigo === selEl.value; })[0];
            if (item) agregarItemOrganismo(item);
          });
          var inpNuevo = box.querySelector("[data-panel-nuevo-org]");
          var btnAddNuevo = box.querySelector("[data-panel-addnuevo-org]");
          if (btnAddNuevo) btnAddNuevo.addEventListener("click", function () {
            var nombre = inpNuevo.value.trim();
            if (!nombre) { U.toast("Escribe el nombre antes de agregarlo.", "error"); return; }
            var nuevo = C.panelAgregarPersonalizado(tenant, "antibiograma", nombre);
            S.updateTenant(tenant.id, { antibioticosPersonalizados: tenant.antibioticosPersonalizados });
            agregarItemOrganismo(nuevo);
            U.toast('Antibiótico "' + nombre + '" agregado al catálogo del laboratorio.', "success");
          });
          box.querySelectorAll("[data-panel-quitar-org]").forEach(function (b) {
            b.addEventListener("click", function () {
              var codItem = b.dataset.panelQuitarOrg;
              panelState[p.codigo] = (panelState[p.codigo] || []).filter(function (it) { return !(it.organismoNombre === nombreOrg && it.codigo === codItem); });
              reRender();
            });
          });
          box.querySelectorAll("[data-panel-sir-org]").forEach(function (btn) {
            btn.addEventListener("click", function () {
              var it = buscarItem(btn.dataset.panelSirOrg);
              if (!it) return;
              it.resultado = btn.dataset.valor;
              var grupo = btn.closest(".sir-group");
              grupo.querySelectorAll(".sir-btn").forEach(function (b) { b.classList.remove("activo"); });
              btn.classList.add("activo");
            });
          });
          box.querySelectorAll("input[data-panel-cim-org]").forEach(function (inp) {
            inp.addEventListener("input", function () {
              var it = buscarItem(inp.dataset.panelCimOrg);
              if (it) it.cim = inp.value;
            });
          });
        }

        organismos.forEach(function (nombreOrg, orgIdx) { wireOrganismo(nombreOrg, orgIdx); });
      }

      // Dirige al render/wiring correcto según el panel: una sola caja
      // compartida (alergia, parásitos, o antibiograma con 0/1 germen — el
      // caso de siempre) o una caja por microorganismo (antibiograma con 2+
      // gérmenes). reemplazarYRecablear() se usa cuando CAMBIA el número de
      // gérmenes (ver wireSugerencias) — ahí sí puede cambiar de una forma a
      // la otra, así que se reconstruye la tarjeta del panel por completo.
      function wirePanel(p) {
        if (p.panelTipo === "antibiograma") {
          var organismosWire = organismosDelPanel(p);
          if (organismosWire.length > 1) { wirePanelBoxMultiOrganismo(p, organismosWire); return; }
        }
        wirePanelBox(p);
      }
      function reemplazarYRecablear(p) {
        var marcador = card.querySelector('[data-panel-tabla="' + p.codigo + '"]') || card.querySelector('[data-panel-multi="' + p.codigo + '"]');
        if (!marcador) return;
        var cajaWrap = marcador.closest(".panel-box");
        if (!cajaWrap) return;
        cajaWrap.outerHTML = panelBoxHtml(p);
        wirePanel(p);
      }

      function wirePanelBox(p) {
        var cajaWrap = card.querySelector('[data-panel-tabla="' + p.codigo + '"]').closest(".card");
        function reRenderCaja() { cajaWrap.outerHTML = panelBoxHtml(p); wirePanelBox(p); }

        function agregarItem(item) {
          var actuales = panelState[p.codigo] || [];
          if (actuales.some(function (it) { return it.codigo === item.codigo; })) return;
          // Encontrar un parásito real ya no es compatible con el ítem
          // especial "Negativo" agregado antes — se quita solo, en vez de
          // dejar el reporte contradictorio (Negativo + un hallazgo).
          if (p.panelTipo === "parasito") actuales = actuales.filter(function (it) { return it.codigo !== C.PARASITO_NEGATIVO_CODIGO; });
          var nuevoItem = p.panelTipo === "alergia" ? { codigo: item.codigo, nombre: item.nombre, valor: "" }
            : p.panelTipo === "parasito" ? { codigo: item.codigo, nombre: item.nombre, resultado: C.CRUCES_PARASITO[0] }
            : { codigo: item.codigo, nombre: item.nombre, resultado: "", cim: "" };
          panelState[p.codigo] = actuales.concat([nuevoItem]);
          reRenderCaja();
        }
        var btnNegativo = cajaWrap.querySelector('[data-panel-negativo="' + p.codigo + '"]');
        if (btnNegativo) btnNegativo.addEventListener("click", function () {
          panelState[p.codigo] = [{ codigo: C.PARASITO_NEGATIVO_CODIGO, nombre: C.PARASITO_NEGATIVO_NOMBRE, resultado: "Negativo" }];
          reRenderCaja();
        });

        cajaWrap.querySelectorAll("[data-panel-quick]").forEach(function (b) {
          b.addEventListener("click", function () {
            var codItem = b.dataset.panelQuick.split(":")[1];
            var item = C.panelCatalogo(tenant, p.panelTipo).filter(function (c) { return c.codigo === codItem; })[0];
            if (item) agregarItem(item);
          });
        });
        var selEl = cajaWrap.querySelector('[data-panel-sel="' + p.codigo + '"]');
        var btnAddSel = cajaWrap.querySelector('[data-panel-addsel="' + p.codigo + '"]');
        if (btnAddSel) btnAddSel.addEventListener("click", function () {
          if (!selEl.value) return;
          var item = C.panelCatalogo(tenant, p.panelTipo).filter(function (c) { return c.codigo === selEl.value; })[0];
          if (item) agregarItem(item);
        });
        var inpNuevo = cajaWrap.querySelector('[data-panel-nuevo="' + p.codigo + '"]');
        var btnAddNuevo = cajaWrap.querySelector('[data-panel-addnuevo="' + p.codigo + '"]');
        if (btnAddNuevo) btnAddNuevo.addEventListener("click", function () {
          var nombre = inpNuevo.value.trim();
          if (!nombre) { U.toast("Escribe el nombre antes de agregarlo.", "error"); return; }
          var nuevo = C.panelAgregarPersonalizado(tenant, p.panelTipo, nombre);
          var campoPersonalizado = p.panelTipo === "alergia" ? "alergenosPersonalizados" : p.panelTipo === "parasito" ? "parasitosPersonalizados" : "antibioticosPersonalizados";
          var patchPersonalizado = {}; patchPersonalizado[campoPersonalizado] = tenant[campoPersonalizado];
          S.updateTenant(tenant.id, patchPersonalizado);
          agregarItem(nuevo);
          U.toast((p.panelTipo === "alergia" ? "Alérgeno" : p.panelTipo === "parasito" ? "Parásito" : "Antibiótico") + ' "' + nombre + '" agregado al catálogo del laboratorio.', "success");
        });
        var btnCatalogo = cajaWrap.querySelector('[data-panel-catalogo="' + p.codigo + '"]');
        if (btnCatalogo) btnCatalogo.addEventListener("click", function () { abrirGestionCatalogoPanel(p, reRenderCaja); });
        cajaWrap.querySelectorAll("[data-panel-quitar]").forEach(function (b) {
          b.addEventListener("click", function () {
            var codItem = b.dataset.panelQuitar.split(":")[1];
            panelState[p.codigo] = (panelState[p.codigo] || []).filter(function (it) { return it.codigo !== codItem; });
            reRenderCaja();
          });
        });
        cajaWrap.querySelectorAll("select[data-panel-res]").forEach(function (sel) {
          sel.addEventListener("change", function () {
            var codItem = sel.dataset.panelRes.split(":")[1];
            var it = (panelState[p.codigo] || []).filter(function (x) { return x.codigo === codItem; })[0];
            if (it) it.resultado = sel.value;
          });
        });
        // Botones S/I/R del antibiograma (ver panelTablaHtml): actualiza el
        // estado y resalta el botón elegido sin reconstruir toda la caja,
        // igual que el <select> de alergia — así un clic se siente
        // instantáneo aunque el panel tenga muchos antibióticos.
        cajaWrap.querySelectorAll("[data-panel-sir]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            var codItem = btn.dataset.panelSir.split(":")[1];
            var it = (panelState[p.codigo] || []).filter(function (x) { return x.codigo === codItem; })[0];
            if (!it) return;
            it.resultado = btn.dataset.valor;
            var grupo = btn.closest(".sir-group");
            grupo.querySelectorAll(".sir-btn").forEach(function (b) { b.classList.remove("activo"); });
            btn.classList.add("activo");
          });
        });
        cajaWrap.querySelectorAll("input[data-panel-cim]").forEach(function (inp) {
          inp.addEventListener("input", function () {
            var codItem = inp.dataset.panelCim.split(":")[1];
            var it = (panelState[p.codigo] || []).filter(function (x) { return x.codigo === codItem; })[0];
            if (it) it.cim = inp.value;
          });
        });
        cajaWrap.querySelectorAll("input[data-panel-res]").forEach(function (inp) {
          inp.addEventListener("input", function () {
            var codItem = inp.dataset.panelRes.split(":")[1];
            var it = (panelState[p.codigo] || []).filter(function (x) { return x.codigo === codItem; })[0];
            if (!it) return;
            it.valor = inp.value;
            var c = inp.value !== "" ? C.claseIgE(inp.value) : null;
            var celdaClase = cajaWrap.querySelector('[data-panel-clase="' + p.codigo + ':' + codItem + '"]');
            var celdaInterp = cajaWrap.querySelector('[data-panel-interp="' + p.codigo + ':' + codItem + '"]');
            if (celdaClase) celdaClase.textContent = c ? c.clase : "—";
            if (celdaInterp) celdaInterp.innerHTML = c ? '<span class="flag-' + (c.interpretacion === "Positivo" ? "alto" : "normal") + '">' + c.interpretacion + "</span>" : "—";
          });
        });
      }

      // ---------------------------------------------------------------
      // Catálogo del laboratorio para un parámetro tipo "panel" (alérgenos
      // / antibióticos / parásitos): antes solo se podía AGREGAR un ítem
      // nuevo (ver btnAddNuevo arriba) — si quedaba mal escrito, o si el
      // laboratorio ya no usa uno que agregó antes, no había forma de
      // corregirlo ni quitarlo salvo volver a escribirlo bien cada vez.
      // Este modal deja editar (renombrar) y eliminar los que el PROPIO
      // laboratorio agregó — los del catálogo estándar de BIOsoft se
      // muestran aparte, de solo lectura, porque son compartidos por
      // todos los laboratorios y cambiarlos aquí no tendría sentido
      // (afectaría a los demás). alCerrar() se llama al cerrar el modal
      // para que la caja del panel (dropdown de "buscar y agregar",
      // chips de frecuentes) se vuelva a dibujar con el catálogo ya
      // actualizado.
      // ---------------------------------------------------------------
      function abrirGestionCatalogoPanel(p, alCerrar) {
        var nombreItem = p.panelTipo === "alergia" ? "alérgeno" : p.panelTipo === "parasito" ? "parásito" : "antibiótico";
        var nombreItemCap = nombreItem.charAt(0).toUpperCase() + nombreItem.slice(1);
        var huboCambios = false;

        function filaHtml(item) {
          var personalizado = C.panelEsPersonalizado(tenant, p.panelTipo, item.codigo);
          return '<tr data-pc-fila="' + item.codigo + '">' +
            '<td style="min-width:220px">' +
            (personalizado
              ? '<input type="text" data-pc-nombre="' + item.codigo + '" value="' + U.esc(item.nombre) + '" style="width:100%"/>'
              : U.esc(item.nombre) + ' <span class="badge badge-rutina" style="font-size:9.5px;vertical-align:middle">' + U.icon("lock") + " Estándar BIOsoft</span>") +
            "</td>" +
            '<td class="text-muted" style="font-size:11px;white-space:nowrap">' + U.esc(item.codigo) + "</td>" +
            '<td style="white-space:nowrap">' +
            (personalizado ? '<button type="button" class="btn btn-ghost btn-sm text-danger" data-pc-eliminar="' + item.codigo + '" title="Eliminar">' + U.icon("trash") + "</button>" : "") +
            "</td></tr>";
        }

        var wrap = U.openModal(
          '<h3 class="modal-title">' + U.icon("settings") + " Catálogo de " + nombreItemCap + "s del Laboratorio</h3>" +
          '<p class="text-muted" style="margin-top:0">Agrega los ' + nombreItem + "s que uses, edita el nombre de los que ya agregaste (haz clic y escribe — se guarda solo) o elimínalos. Los " + nombreItem + "s con " + U.icon("lock") + ' "Estándar BIOsoft" los comparten todos los laboratorios y no se pueden editar ni eliminar desde aquí, pero siempre puedes agregar tu propia versión.</p>' +
          '<div class="flex gap-2 wrap" style="margin-bottom:4px">' +
          '<input type="text" id="pc-nuevo" placeholder="Agregar nuevo ' + nombreItem + "…\" style=\"flex:1;min-width:200px\"/>" +
          '<button type="button" class="btn btn-primary btn-sm" id="pc-btn-agregar">' + U.icon("plus") + " Agregar</button>" +
          "</div>" +
          '<div class="table-wrap" style="margin-top:12px;max-height:48vh;overflow-y:auto"><table><thead><tr><th>Nombre</th><th>Código</th><th></th></tr></thead><tbody id="pc-tbody"></tbody></table></div>' +
          '<div class="flex justify-between" style="margin-top:14px"><span></span><button type="button" class="btn btn-ghost" data-modal-close>Cerrar</button></div>',
          { lg: true }
        );

        function render() {
          var lista = C.panelCatalogo(tenant, p.panelTipo);
          wrap.querySelector("#pc-tbody").innerHTML = lista.map(filaHtml).join("");
          wire();
        }

        function guardarPersonalizados() {
          var campo = p.panelTipo === "alergia" ? "alergenosPersonalizados" : p.panelTipo === "parasito" ? "parasitosPersonalizados" : "antibioticosPersonalizados";
          var patch = {}; patch[campo] = tenant[campo];
          S.updateTenant(tenant.id, patch);
          huboCambios = true;
        }

        function wire() {
          var tbody = wrap.querySelector("#pc-tbody");
          tbody.querySelectorAll("[data-pc-nombre]").forEach(function (inp) {
            var guardar = function () {
              var codigo = inp.dataset.pcNombre;
              var nuevoNombre = inp.value.trim();
              if (!nuevoNombre) { U.toast("El nombre no puede quedar vacío.", "error"); inp.focus(); return; }
              C.panelEditarPersonalizado(tenant, p.panelTipo, codigo, nuevoNombre);
              guardarPersonalizados();
              U.toast(nombreItemCap + " actualizado.", "success");
            };
            inp.addEventListener("blur", guardar);
            inp.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); inp.blur(); } });
          });
          tbody.querySelectorAll("[data-pc-eliminar]").forEach(function (b) {
            b.addEventListener("click", function () {
              var codigo = b.dataset.pcEliminar;
              var item = C.panelCatalogo(tenant, p.panelTipo).filter(function (c) { return c.codigo === codigo; })[0];
              if (!confirm('¿Eliminar "' + (item ? item.nombre : codigo) + '" del catálogo del laboratorio? Ya no aparecerá para agregarlo a nuevos resultados — los resultados que ya lo tengan capturado no cambian.')) return;
              C.panelEliminarPersonalizado(tenant, p.panelTipo, codigo);
              guardarPersonalizados();
              U.toast(nombreItemCap + " eliminado del catálogo.", "success");
              render();
            });
          });
        }

        wrap.querySelector("#pc-btn-agregar").addEventListener("click", function () {
          var inpNuevo = wrap.querySelector("#pc-nuevo");
          var nombre = inpNuevo.value.trim();
          if (!nombre) { U.toast("Escribe el nombre antes de agregarlo.", "error"); return; }
          C.panelAgregarPersonalizado(tenant, p.panelTipo, nombre);
          guardarPersonalizados();
          inpNuevo.value = "";
          U.toast(nombreItemCap + ' "' + nombre + '" agregado al catálogo del laboratorio.', "success");
          render();
        });
        wrap.querySelector("#pc-nuevo").addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); wrap.querySelector("#pc-btn-agregar").click(); } });

        render();
        // El modal se puede cerrar por tres caminos (la ✕, el fondo
        // oscuro, o este botón "Cerrar") — los tres deben avisarle a la
        // caja del panel que se actualice si hubo cambios, así que se
        // cubren los dos mecanismos de cierre que usa BIO_UI.openModal().
        wrap.addEventListener("click", function (e) {
          if (e.target.dataset.close && huboCambios && alCerrar) alCerrar();
        });
        wrap.querySelectorAll("[data-modal-close]").forEach(function (b) {
          b.addEventListener("click", function () { if (huboCambios && alCerrar) alCerrar(); });
        });
      }

      // ---------------------------------------------------------------
      // Sugerencias rápidas para parámetros tipo "texto" con germen
      // aislado — el catálogo de microorganismos que se ofrece depende
      // del TIPO DE MUESTRA de ese examen (p.sugerencias: "urocultivo",
      // "hemocultivo", "respiratorio", "faringeo", "otico",
      // "piel_heridas", "vaginal", "coprocultivo" — ver germenesEfectivos()
      // en catalog.js), igual que en un laboratorio de referencia grande,
      // donde los "gérmenes esperados" que sugiere el sistema cambian
      // según de dónde viene la muestra. A diferencia del panel de
      // antibiograma/alergia, aquí no se arma una tabla de ítems — el
      // clic simplemente escribe en el mismo textarea de siempre, que
      // sigue siendo 100% editable a mano igual que antes.
      //
      // Selección MÚLTIPLE (caso real pedido: "poder elegir dos o más, no
      // solo uno"): cada botón de microorganismo es un interruptor — clic
      // para agregarlo, clic de nuevo para quitarlo (se pone "activo" en
      // color de marca mientras esté elegido) — así un cultivo polimicrobiano
      // (ej. "Escherichia coli + Enterococcus faecalis") se arma con dos
      // clics, sin escribir nada a mano. El texto final sigue siendo el
      // mismo campo de siempre, con cada microorganismo separado por
      // " — ", así que un informe/PDF ya emitido no cambia en nada.
      // ---------------------------------------------------------------
      // Cada elemento del texto separado por " — " es un "segmento" — un
      // microorganismo agregado por los botones, o cualquier otra cosa que
      // el bacteriólogo haya escrito a mano (ej. un recuento en UFC/mL).
      // Comparar por segmento EXACTO (no por substring) evita que, por
      // ejemplo, una nota que mencione "Escherichia coli" dentro de una
      // frase larga se confunda con el microorganismo ya elegido.
      function segmentosGermen(texto) {
        return (texto || "").split(/\s*—\s*/).map(function (s) { return s.trim(); }).filter(Boolean);
      }
      function sugerenciasHtml(p) {
        if (!p.sugerencias) return "";
        var tipo = p.sugerencias;
        var catalogo = C.germenesEfectivos(tenant, tipo);
        var frecuentes = C.germenesFrecuentes(tipo).map(function (cod) { return catalogo.filter(function (g) { return g.codigo === cod; })[0]; }).filter(Boolean);
        // Agrupados por tipo (gram negativos / gram positivos / hongos) en
        // vez de una sola fila revuelta, para que el bacteriólogo escanee
        // más rápido qué botón corresponde a lo que está viendo al
        // microscopio o en la placa de cultivo.
        var grupos = C.germenesGruposOrden(tipo).map(function (nombreGrupo) {
          return { nombre: nombreGrupo, germenes: frecuentes.filter(function (g) { return g.grupo === nombreGrupo; }) };
        }).filter(function (gr) { return gr.germenes.length; });
        var sinGrupo = frecuentes.filter(function (g) { return !g.grupo; });
        if (sinGrupo.length) grupos.push({ nombre: null, germenes: sinGrupo });
        return '<div style="margin-top:6px" data-sugerencias-box="' + p.codigo + '">' +
          '<div style="margin-bottom:8px">' +
          '<button type="button" class="btn btn-outline btn-sm" style="border-color:var(--brand-primary);color:var(--brand-primary);font-weight:700" data-germen-negativo="' + p.codigo + '">✓ Sin crecimiento (Negativo)</button>' +
          "</div>" +
          '<p class="text-muted" style="font-size:11px;margin:0 0 4px;text-transform:uppercase;letter-spacing:.03em;font-weight:700">Germen aislado — selección rápida (puedes elegir varios):</p>' +
          grupos.map(function (gr) {
            return '<div style="margin-bottom:6px">' +
              (gr.nombre ? '<div class="text-muted" style="font-size:11px;margin-bottom:3px">' + U.esc(gr.nombre) + "</div>" : "") +
              '<div class="flex gap-2 wrap">' +
              gr.germenes.map(function (g) { return '<button type="button" class="btn btn-outline btn-sm" data-germen-sel="' + p.codigo + ":" + g.codigo + '">+ ' + U.esc(g.nombre) + "</button>"; }).join("") +
              "</div></div>";
          }).join("") +
          '<div class="flex gap-2 wrap" style="margin-bottom:4px">' +
          '<select data-germen-buscar="' + p.codigo + '" style="flex:1;min-width:180px;font-size:12.5px"><option value="">🔎 Buscar entre ' + catalogo.length + ' microorganismos…</option>' +
          catalogo.map(function (g) { return '<option value="' + U.esc(g.codigo) + '">' + U.esc(g.nombre) + "</option>"; }).join("") +
          "</select>" +
          '<button type="button" class="btn btn-outline btn-sm" data-germen-addsel="' + p.codigo + '">Agregar</button>' +
          "</div>" +
          '<div class="flex gap-2 wrap">' +
          '<input type="text" data-germen-nuevo="' + p.codigo + '" placeholder="¿No está en la lista? Escribe el nombre…" style="flex:1;min-width:180px;font-size:12.5px"/>' +
          '<button type="button" class="btn btn-ghost btn-sm" data-germen-addnuevo="' + p.codigo + '">' + U.icon("plus") + " Agregar</button>" +
          "</div></div>";
      }

      function wireSugerencias(p) {
        var tipo = p.sugerencias;
        var box = card.querySelector('[data-sugerencias-box="' + p.codigo + '"]');
        var textarea = card.querySelector('[data-param="' + p.codigo + '"]');
        if (!box || !textarea) return;

        // Refleja en cada botón de "selección rápida" si ese microorganismo
        // YA está en el texto actual (lo marca "activo", color de marca) —
        // se vuelve a calcular después de cada cambio, incluido lo que el
        // bacteriólogo escriba o borre a mano, para que nunca se desincronice.
        function refrescarActivos() {
          var segs = segmentosGermen(textarea.value);
          box.querySelectorAll("[data-germen-sel]").forEach(function (b) {
            var codItem = b.dataset.germenSel.split(":")[1];
            var item = C.germenesEfectivos(tenant, tipo).filter(function (g) { return g.codigo === codItem; })[0];
            var activo = item && segs.indexOf(item.nombre) !== -1;
            b.classList.toggle("btn-primary", !!activo);
            b.classList.toggle("btn-outline", !activo);
            b.textContent = (activo ? "✓ " : "+ ") + (item ? item.nombre : "");
          });
        }

        // Toggle: si el microorganismo ya está (como segmento exacto), lo
        // quita; si no, lo agrega al final — así un mismo botón sirve para
        // elegir Y para arrepentirse, sin tener que editar el texto a mano.
        function toggleGermen(nombre) {
          var segs = segmentosGermen(textarea.value);
          var idx = segs.indexOf(nombre);
          if (idx !== -1) segs.splice(idx, 1); else segs.push(nombre);
          textarea.value = segs.join(" — ");
          textarea.dispatchEvent(new Event("input"));
          refrescarActivos();
          textarea.focus();
        }
        // Agregar desde el buscador o desde "¿No está en la lista?" — si
        // por algún motivo ya estuviera (poco probable viniendo de ahí),
        // no lo duplica.
        function agregarGermen(nombre) {
          var segs = segmentosGermen(textarea.value);
          if (segs.indexOf(nombre) !== -1) { U.toast('"' + nombre + '" ya está agregado.', "error"); return; }
          segs.push(nombre);
          textarea.value = segs.join(" — ");
          textarea.dispatchEvent(new Event("input"));
          refrescarActivos();
          textarea.focus();
        }

        var btnNeg = box.querySelector("[data-germen-negativo]");
        if (btnNeg) btnNeg.addEventListener("click", function () {
          textarea.value = p.refText;
          textarea.dispatchEvent(new Event("input"));
          refrescarActivos();
          textarea.focus();
        });
        box.querySelectorAll("[data-germen-sel]").forEach(function (b) {
          b.addEventListener("click", function () {
            var codItem = b.dataset.germenSel.split(":")[1];
            var item = C.germenesEfectivos(tenant, tipo).filter(function (g) { return g.codigo === codItem; })[0];
            if (item) toggleGermen(item.nombre);
          });
        });
        var selBuscar = box.querySelector("[data-germen-buscar]");
        var btnAddSel = box.querySelector("[data-germen-addsel]");
        if (btnAddSel) btnAddSel.addEventListener("click", function () {
          if (!selBuscar.value) return;
          var item = C.germenesEfectivos(tenant, tipo).filter(function (g) { return g.codigo === selBuscar.value; })[0];
          if (item) { agregarGermen(item.nombre); selBuscar.value = ""; }
        });
        var inpNuevo = box.querySelector("[data-germen-nuevo]");
        var btnAddNuevo = box.querySelector("[data-germen-addnuevo]");
        if (btnAddNuevo) btnAddNuevo.addEventListener("click", function () {
          var nombre = inpNuevo.value.trim();
          if (!nombre) { U.toast("Escribe el nombre antes de agregarlo.", "error"); return; }
          var nuevo = C.crearGermenPersonalizado(tenant, tipo, nombre);
          S.updateTenant(tenant.id, tipo === "urocultivo" ? { germenesUrinariosPersonalizados: tenant.germenesUrinariosPersonalizados } : { germenesPersonalizadosPorTipo: tenant.germenesPersonalizadosPorTipo });
          agregarGermen(nuevo.nombre);
          // Refresca el buscador para que el nuevo microorganismo quede
          // disponible ahí mismo la próxima vez, sin perder lo que el
          // bacteriólogo ya escribió en el textarea.
          box.outerHTML = sugerenciasHtml(p);
          wireSugerencias(p);
          U.toast('Microorganismo "' + nombre + '" agregado al catálogo del laboratorio.', "success");
        });
        // Si este campo de germen tiene un antibiograma emparejado en el
        // mismo examen (cultivo), cada vez que CAMBIAN los gérmenes
        // elegidos (no cada tecla — solo cuando de verdad cambia la lista)
        // se reconstruye la caja de ese antibiograma para que gane o
        // pierda su caja por microorganismo — el estado ya capturado
        // (panelState) se migra, nunca se pierde.
        var panelAntibiogramaEmparejado = exCat.parametros.filter(function (q) { return q.tipo === "panel" && q.panelTipo === "antibiograma"; })[0];
        var ultimosOrganismosTexto = JSON.stringify(segmentosGermen(textarea.value));
        function refrescarPanelAntibiogramaPorCambioOrganismos() {
          if (!panelAntibiogramaEmparejado) return;
          var nuevosOrganismos = segmentosGermen(textarea.value);
          var textoNuevo = JSON.stringify(nuevosOrganismos);
          if (textoNuevo === ultimosOrganismosTexto) return;
          ultimosOrganismosTexto = textoNuevo;
          var codigoPanel = panelAntibiogramaEmparejado.codigo;
          if (nuevosOrganismos.length > 1) {
            // Un ítem ya capturado SIN germen asignado (0 o 1 germen de
            // toda la vida) pasa a pertenecer al PRIMER germen de la lista
            // — así no desaparece de la vista al agregar un segundo germen.
            var primerGermen = nuevosOrganismos[0];
            (panelState[codigoPanel] || []).forEach(function (it) { if (it.organismoNombre == null) it.organismoNombre = primerGermen; });
          } else {
            // Se volvió a 0 o 1 germen: el ítem del germen que QUEDA se
            // convierte de vuelta al campo simple de siempre (sin
            // "organismoNombre") — la tabla y el PDF de un solo germen
            // vuelven a verse EXACTAMENTE igual que siempre. Los
            // antibióticos de un germen que ya NO está se descartan (si se
            // vuelve a agregar ese mismo germen, se agregan de nuevo desde
            // cero) — más simple y predecible que dejarlos guardados
            // "ocultos" por si acaso.
            var soloGermen = nuevosOrganismos[0] || null;
            panelState[codigoPanel] = (panelState[codigoPanel] || []).filter(function (it) {
              return it.organismoNombre == null || it.organismoNombre === soloGermen;
            }).map(function (it) {
              if (it.organismoNombre != null) delete it.organismoNombre;
              return it;
            });
          }
          reemplazarYRecablear(panelAntibiogramaEmparejado);
        }
        textarea.addEventListener("input", function () { refrescarActivos(); refrescarPanelAntibiogramaPorCambioOrganismos(); });
        refrescarActivos();
      }

      function renderCapturaNormal() {
        var parametrosPanel = exCat.parametros.filter(function (p) { return p.tipo === "panel"; });
        // Un parámetro puede traer un "grupo" (ej. "1. Examen Macroscópico")
        // para organizar un examen con muchos campos en subsecciones claras
        // — ver el campo "Grupo / Subsección" opcional al agregar un Campo
        // Personalizado, y la Plantilla Profesional de Coprológico que lo
        // usa de ejemplo. Un parámetro sin grupo (la gran mayoría de
        // exámenes, que no lo necesitan) se sigue viendo exactamente igual
        // que siempre, sin ninguna fila de encabezado de por medio.
        var grupoAnteriorCaptura = null;
        var rowsHtml = exCat.parametros.filter(function (p) { return p.tipo !== "panel"; }).map(function (p) {
          var encabezadoGrupo = (p.grupo && p.grupo !== grupoAnteriorCaptura)
            ? '<tr><td colspan="5" style="background:#f6f7f9;font-weight:700;font-size:12.5px;padding:8px 10px;color:#334155">' + U.esc(p.grupo) + "</td></tr>"
            : "";
          grupoAnteriorCaptura = p.grupo || null;
          var val = valuesMap[p.codigo] || "";
          // Valor Estándar (ver Catálogo → Valores de Referencia → ⭐ Valor
          // Estándar): solo se precarga en un resultado NUEVO (nunca
          // capturado) — un valor ya guardado (aunque sea igual al
          // estándar) siempre se respeta tal cual quedó. Sigue siendo
          // editable aquí mismo, por si cambia de lote puntualmente.
          if (!val && !p.calculado && p.valorEstandar != null && p.valorEstandar !== "") val = String(p.valorEstandar);
          var flag = C.calcularFlag(p, val);
          var inputHtml;
          if (p.tipo === "numerico") {
            // Un parámetro calculado (ej. LDL por la fórmula de
            // Friedewald) se registra aquí para que recalcularCalculados()
            // lo tenga en cuenta, y su campo queda de solo lectura — se
            // rellena solo, nunca se digita a mano (ver el input
            // "readonly" y el botón "🧮 Valor Calculado" en Configuración
            // → Catálogo → un examen → Valores de Referencia).
            if (p.calculado && p.formula) formulasCalculadas[p.codigo] = p.formula;
            // Texto libre (no type="number"): varios parámetros "numéricos"
            // en realidad se reportan como un rango (ej. Leucocitos/Hematíes
            // en sedimento: "2-5 x campo") en vez de un solo número — un
            // input nativo type="number" rechaza el guion por completo y
            // deja el campo vacío en silencio, como si nunca se hubiera
            // digitado nada (bug real reportado, impedía hasta validar la
            // orden). Con texto libre se acepta un número solo, un rango
            // con guion, o cualquier otra notación que el bacteriólogo(a)
            // necesite — calcularFlag() ya compara AMBOS extremos de un
            // rango contra el mínimo/máximo de referencia, no solo el
            // primer número.
            inputHtml = '<input type="text" inputmode="decimal" placeholder="' + (p.calculado ? "Se calcula solo" : "Ej: 14.2 o 2-5") + '" data-param="' + p.codigo + '" value="' + U.esc(val) + '" ' + (!editable ? "disabled" : (p.calculado ? "readonly" : "")) + "/>" +
              // "data-calc-hint" deja que recalcularCalculados() reemplace este
              // texto por el motivo exacto cuando la fórmula no se puede
              // evaluar (ej. el código que usa no coincide con ningún
              // parámetro de la orden) — antes fallaba en silencio, dejando
              // el campo en blanco sin ninguna pista de qué faltaba (bug real
              // reportado: un HDL calculado que nunca se llenaba).
              (p.calculado ? '<div class="text-muted" data-calc-hint="' + p.codigo + '" style="font-size:10.5px;margin-top:2px" title="Fórmula: ' + U.esc(p.formula) + '">🧮 Calculado automáticamente</div>' : "");
          } else if (p.tipo === "cualitativo" || (p.tipo === "descriptivo" && Array.isArray(p.opciones) && p.opciones.length)) {
            // Un campo "descriptivo" del catálogo de fábrica sí trae
            // opciones predefinidas (ej. Color de heces) y se ve como
            // este selector — pero un campo "Descriptivo (texto libre)"
            // que un laboratorio agrega por su cuenta ("Agregar Campo
            // Personalizado") a propósito NO trae ninguna opción (por
            // eso "texto libre" en su nombre): antes, esta rama entraba
            // igual y .opciones.map() reventaba con "Cannot read
            // properties of undefined (reading 'map')" — tumbando la
            // tarjeta de ESE examen (y de paso toda la pantalla de
            // resultados, antes del aislamiento por tarjeta agregado en
            // build()). Ahora, sin opciones reales, cae al textarea de
            // abajo, que es justo el comportamiento de "texto libre".
            inputHtml = '<select data-param="' + p.codigo + '" ' + (!editable ? "disabled" : "") + '><option value="">— Selecciona el resultado —</option>' +
              p.opciones.map(function (o) { return '<option ' + (o === val ? "selected" : "") + ">" + o + "</option>"; }).join("") + "</select>";
          } else {
            inputHtml = '<textarea placeholder="Escribe aquí…" data-param="' + p.codigo + '" ' + (!editable ? "disabled" : "") + ">" + U.esc(val) + "</textarea>" +
              (editable && p.sugerencias ? sugerenciasHtml(p) : "");
          }
          // Cuando hay más de un rango que aplica igual al paciente (ej. las
          // fases del ciclo menstrual, que no se distinguen solo por
          // sexo/edad) se muestra un selector para elegir cuál corresponde.
          var bandasParam = p.tipo === "numerico" ? C.getBandas(tenant, ex.examId, p.codigo) : [];
          var candidatos = C.candidatosBanda(bandasParam, pac);
          // La "key" que identifica cada banda al guardar/reabrir NO puede
          // ser solo su etiqueta: cuando el laboratorio no le puso una
          // (queda ""), dos o más bandas comparten esa misma clave vacía y
          // se pierde cuál se eligió — por eso, sin etiqueta, se identifica
          // por su posición ("#0", "#1"…) en vez de por texto.
          var categoriaHtml = candidatos.length > 1
            ? '<select data-categoria="' + p.codigo + '" ' + (!editable ? "disabled" : "") + ' style="margin-top:4px;font-size:11.5px">' +
              candidatos.map(function (c, i) {
                var key = c.etiqueta || ("#" + bandasParam.indexOf(c));
                var etq = c.etiqueta || ("Opción " + (i + 1));
                return '<option value="' + U.esc(key) + '" ' + (categoriaOverrides[p.codigo] === key ? "selected" : "") + ">" + U.esc(etq) + "</option>";
              }).join("") +
              "</select>"
            : "";
          return encabezadoGrupo + "<tr><td>" + U.esc(p.nombre) + '</td><td class="celda-resultado' + (editable ? "" : " celda-resultado-solo-lectura") + '" style="min-width:160px">' + inputHtml + categoriaHtml + "</td><td>" + (p.unidad || "—") + "</td><td>" + U.esc(p.refText) + '</td><td class="flag-cell" data-flagfor="' + p.codigo + '">' +
            (flag.texto ? '<span class="flag-' + flag.clase + '">' + U.esc(flag.texto) + "</span>" : "") + "</td></tr>";
        }).join("");

        var puedeFirmar = puedeValidar(session);
        var permiteAnexo = C.examenPermiteAnexo(tenant, ex.examId) || !!ex.pdfAnexoDataUrl;
        card.innerHTML = headerHtml() +
          (!editable ? '<p class="text-muted">Esta sección no está asignada a tu usuario. Solo lectura.</p>' : "") +
          (editable && !puedeFirmar ? '<p class="text-muted" style="font-size:12.5px">✍️ Puedes guardar el resultado como borrador o preliminar — la validación y firma final le corresponde a un Bacteriólogo(a)/Bioanalista.</p>' : "") +
          (editable ? '<div class="checkbox-row"><input type="checkbox" id="chk-remitido"/><label style="margin:0" for="chk-remitido">Este examen se remite a un laboratorio externo (no se procesa en este laboratorio)</label></div>' : "") +
          (rowsHtml ? '<div class="table-wrap"><table><thead><tr><th>Parámetro</th><th class="th-resultado">✏️ Resultado</th><th>Unidad</th><th>Valor de referencia</th><th>Interpretación</th></tr></thead><tbody>' + rowsHtml + "</tbody></table></div>" : "") +
          parametrosPanel.map(panelBoxHtml).join("") +
          '<div class="field field-obs"><label>Observaciones del examen</label><textarea data-obs ' + (!editable ? "disabled" : "") + ">" + U.esc(ex.observaciones || "") + "</textarea></div>" +
          // Para un laboratorio que SÍ procesa este examen con su propio
          // equipo, pero ese equipo ya genera su propio PDF (cultivo/
          // antibiograma, prueba molecular, etc.) — se anexa como respaldo
          // del resultado sin marcar el examen como remitido a un
          // laboratorio externo (eso es un concepto aparte, ver el
          // checkbox de arriba). Solo aparece si el laboratorio activó
          // "PDF del equipo" en Configuración Y marcó este examen en
          // particular (ver examenPermiteAnexo en catalog.js) — o si el
          // examen YA tenía un archivo anexado de antes, para que nunca
          // desaparezca de la vista aunque luego se desactive el permiso.
          (permiteAnexo ?
          '<div class="field" style="margin-top:4px"><label>PDF del equipo (opcional) — se anexa al informe como respaldo</label>' +
          (editable ? '<input type="file" id="f-pdfanexo" accept="application/pdf"/>' : "") +
          '<div id="pdfanexo-preview" class="text-muted" style="font-size:12px;margin-top:4px">' + (ex.pdfAnexoNombre ? "Archivo actual: " + U.esc(ex.pdfAnexoNombre) : "Sin archivo adjunto") + "</div>" +
          (editable ? '<div class="field" style="margin:6px 0 0;max-width:280px"><label style="font-size:12px">Recortar encabezado del PDF (mm desde arriba, opcional)</label><input type="number" id="f-pdfanexo-recorte" min="0" step="1" value="' + (ex.pdfAnexoRecorteMm || 0) + '"/></div>' : "") +
          '<div class="flex gap-2 wrap" style="margin-top:6px" id="pdfanexo-verbtn-wrap"></div></div>' : "") +
          '<div class="flex gap-2 wrap acciones-examen">' +
          (editable ? '<button class="btn btn-outline btn-sm" data-action="borrador">Guardar borrador</button>' : "") +
          (editable ? '<button class="btn btn-outline btn-sm" data-action="preliminar">Guardar como preliminar</button>' : "") +
          (editable && puedeFirmar ? '<button class="btn btn-primary btn-sm" data-action="validar">' + U.icon("check") + " Validar y Firmar</button>" : "") +
          "</div>";

        var chk = card.querySelector("#chk-remitido");
        if (chk) chk.addEventListener("change", function () { if (chk.checked) { modoRemision = true; renderFormularioRemision(); } });

        function actualizarBotonVerAnexo() {
          var wrapAnexo = card.querySelector("#pdfanexo-verbtn-wrap");
          if (!wrapAnexo) return;
          var pdfActualAnexo = pdfAnexoPendienteDataUrl || ex.pdfAnexoDataUrl;
          wrapAnexo.innerHTML = pdfActualAnexo ? '<button type="button" class="btn btn-outline btn-sm" data-action="ver-pdfanexo">' + U.icon("file") + " Ver archivo original</button>" +
            (editable ? '<button type="button" class="btn btn-ghost btn-sm text-danger" data-action="quitar-pdfanexo">' + U.icon("trash") + " Quitar</button>" : "") : "";
          var bvAnexo = wrapAnexo.querySelector('[data-action="ver-pdfanexo"]');
          if (bvAnexo) bvAnexo.addEventListener("click", function () { U.openDataUrlInNewTab(pdfActualAnexo); });
          var bqAnexo = wrapAnexo.querySelector('[data-action="quitar-pdfanexo"]');
          if (bqAnexo) bqAnexo.addEventListener("click", function () {
            pdfAnexoPendienteDataUrl = ""; pdfAnexoPendienteNombre = "";
            ex.pdfAnexoDataUrl = ""; ex.pdfAnexoNombre = ""; ex.pdfAnexoRecorteMm = 0;
            card.querySelector("#pdfanexo-preview").textContent = "Sin archivo adjunto";
            actualizarBotonVerAnexo();
          });
        }
        actualizarBotonVerAnexo();
        var fPdfAnexo = card.querySelector("#f-pdfanexo");
        if (fPdfAnexo) fPdfAnexo.addEventListener("change", function (e) {
          var file = e.target.files[0];
          if (!file) return;
          var reader = new FileReader();
          reader.onload = function (ev) {
            pdfAnexoPendienteDataUrl = ev.target.result;
            pdfAnexoPendienteNombre = file.name;
            card.querySelector("#pdfanexo-preview").textContent = "Archivo seleccionado: " + file.name;
            actualizarBotonVerAnexo();
            // Este PDF se guarda tal cual (nunca se comprime, a diferencia
            // de un logo/firma) — un escaneo/foto sin comprimir del propio
            // equipo puede pesar varios MB, muy por encima de lo que cabe
            // en un documento de Firestore (1 MiB). Si eso pasa, el
            // resultado se sigue guardando y publicando con normalidad —
            // solo que en la Página Web se publica SIN este anexo (ver
            // publicarResultadoPublico en views-reports.js) — pero mejor
            // avisar de una vez que buscarlo después en un error aparte.
            if (file.size > 1200000) {
              U.toast("Este PDF pesa " + (file.size / 1000000).toFixed(1) + " MB — es bastante. El resultado se guarda y publica igual, pero si es muy pesado puede quedar sin este anexo en la Página Web (exportar el PDF del equipo en menor calidad/resolución ayuda).", "error");
            }
          };
          reader.readAsDataURL(file);
        });
        // Toma lo que haya quedado listo para guardar (un archivo nuevo
        // elegido en esta misma pantalla, o lo que ya tenía la orden) y el
        // recorte elegido — se llama desde los 3 botones de guardado
        // (borrador/preliminar/validar), igual que collectValues().
        function guardarPdfAnexoDesdeForm() {
          if (pdfAnexoPendienteDataUrl) { ex.pdfAnexoDataUrl = pdfAnexoPendienteDataUrl; ex.pdfAnexoNombre = pdfAnexoPendienteNombre; }
          var elRecorte = card.querySelector("#f-pdfanexo-recorte");
          if (elRecorte) { var r = parseFloat(elRecorte.value); ex.pdfAnexoRecorteMm = isNaN(r) ? 0 : Math.max(0, r); }
        }

        card.querySelectorAll("[data-param]").forEach(function (inputEl) {
          inputEl.addEventListener("input", function () {
            if (inputEl.value !== "") inputEl.style.borderColor = "";
            var p = exCat.parametros.filter(function (pp) { return pp.codigo === inputEl.dataset.param; })[0];
            var flag = C.calcularFlag(p, inputEl.value);
            var cell = card.querySelector('[data-flagfor="' + p.codigo + '"]');
            cell.innerHTML = flag.texto ? '<span class="flag-' + flag.clase + '">' + U.esc(flag.texto) + "</span>" : "";
            // Si el campo que se acaba de editar es EN SÍ MISMO calculado
            // (readonly, cambia solo por dispatchEvent desde
            // recalcularCalculados), no hay que volver a recalcular todo —
            // evita un loop. Para cualquier otro campo (los que sí digita
            // el bacteriólogo), se recalculan los parámetros calculados
            // que dependan de él, sean de esta tarjeta o de otra.
            if (!p.calculado) recalcularCalculados();
          });
        });

        card.querySelectorAll("[data-categoria]").forEach(function (sel) {
          sel.addEventListener("change", function () {
            sincronizarValuesMapDesdeDOM();
            categoriaOverrides[sel.dataset.categoria] = sel.value;
            actualizarExCat();
            renderCapturaNormal();
          });
        });

        parametrosPanel.forEach(wirePanel);
        // "descriptivo" también entra aquí: un campo de Texto Libre
        // personalizado (ver "Agregar Campo Personalizado" en Catálogo) ya
        // puede traer sugerencias de microorganismos configuradas igual
        // que los exámenes de microbiología de fábrica (tipo "texto").
        exCat.parametros.filter(function (p) { return (p.tipo === "texto" || p.tipo === "descriptivo") && p.sugerencias && editable; }).forEach(wireSugerencias);

        function collectValues() {
          return exCat.parametros.map(function (p) {
            if (p.tipo === "panel") return { codigo: p.codigo, valor: JSON.stringify(panelState[p.codigo] || []) };
            var el = card.querySelector('[data-param="' + p.codigo + '"]');
            var entry = { codigo: p.codigo, valor: el ? el.value : "" };
            if (categoriaOverrides[p.codigo]) entry.categoria = categoriaOverrides[p.codigo];
            return entry;
          });
        }
        // Antes solo decía "Completa todos los parámetros" sin decir CUÁL
        // faltaba — con un examen de muchos campos (ej. Parcial de Orina,
        // 7 listas desplegables que arrancan vacías: el <select> nunca
        // preselecciona el valor "normal" del catálogo, hay que elegirlo a
        // mano) era muy fácil dejar UNO sin tocar sin darse cuenta, y el
        // mensaje genérico no ayudaba a encontrar cuál — se sentía como que
        // el examen "nunca dejaba validar" (bug real reportado). Ahora se
        // nombran los campos exactos que faltan y se resaltan en rojo.
        function camposFaltantes(vals) {
          return vals.filter(function (v) {
            var p = exCat.parametros.filter(function (pp) { return pp.codigo === v.codigo; })[0];
            if (p && p.tipo === "panel") {
              var items = C.parsePanelValor(v.valor);
              return items.length && !C.panelCompleto(v.valor, p.panelTipo);
            }
            return v.valor === "";
          }).map(function (v) {
            var p = exCat.parametros.filter(function (pp) { return pp.codigo === v.codigo; })[0];
            // Un campo CALCULADO (fórmula, ej. HCM a partir de Hemoglobina y
            // Recuento de Glóbulos Rojos) que quedó vacío no es que se haya
            // olvidado diligenciar — es que le falta un dato del que
            // depende para poder calcularse (ver recalcularCalculados más
            // arriba). Se marca aparte para poder alertarlo de forma
            // específica al validar (ver confirmValidation).
            return { codigo: v.codigo, nombre: p ? p.nombre : v.codigo, calculado: !!(p && p.calculado) };
          });
        }
        // Validar un examen de una sección (ej. Química) mientras otros de
        // esa MISMA sección en la misma orden siguen sin validar muchas
        // veces es intencional (cada bacteriólogo(a) valida lo suyo cuando
        // lo termina), pero también puede ser un descuido que deje un
        // examen pendiente sin que nadie se dé cuenta — se avisa
        // explícitamente en la confirmación de validar para que decida con
        // conocimiento, sin bloquear nada.
        function examenesPendientesMismaSeccion() {
          if (!exCat) return [];
          return (order.examenes || []).filter(function (o) {
            if (o === ex) return false;
            var cat = C.examenEfectivo(o.examId, tenant);
            return cat && cat.seccion === exCat.seccion && o.estado !== "validado" && o.estado !== "remitido";
          }).map(function (o) {
            var cat = C.examenEfectivo(o.examId, tenant);
            return cat ? cat.nombre : o.examId;
          });
        }
        function resaltarFaltantes(faltantes) {
          card.querySelectorAll("[data-param]").forEach(function (el) { el.style.borderColor = ""; });
          faltantes.forEach(function (f) {
            var el = card.querySelector('[data-param="' + f.codigo + '"]');
            if (el) el.style.borderColor = "var(--danger)";
          });
          var primero = faltantes.length && card.querySelector('[data-param="' + faltantes[0].codigo + '"]');
          if (primero) primero.scrollIntoView({ behavior: "smooth", block: "center" });
        }
        function mensajeFaltantes(faltantes) {
          var nombres = faltantes.map(function (f) { return f.nombre; });
          return "Sin diligenciar: " + nombres.slice(0, 4).join(", ") + (nombres.length > 4 ? " y " + (nombres.length - 4) + " más" : "") + ". Se puede guardar igual — revise que sea intencional.";
        }

        var btnBorrador = card.querySelector('[data-action="borrador"]');
        if (btnBorrador) btnBorrador.addEventListener("click", function () {
          ex.valores = collectValues();
          ex.observaciones = card.querySelector("[data-obs]").value;
          guardarPdfAnexoDesdeForm();
          ex.estado = "en_proceso";
          ex.ingresadoPor = session.username; ex.fechaIngreso = S.nowISO();
          S.recalcEstadoGeneral(order); S.saveOrder(order);
          S.addAudit(session.tenantId, session.nombre, session.rol, "SAVE_DRAFT_RESULT", "resultado", order.id + ":" + ex.examId, "Guardó borrador de " + exCat.nombre + " (Orden " + order.numeroOrden + ").");
          U.toast("Borrador guardado.", "success");
        });

        // Un campo sin diligenciar (ej. varios de los selectores del nuevo
        // Extendido de Sangre Periférica que casi siempre quedan en "Ausente"
        // y el bacteriólogo(a) no necesita tocar uno por uno) ya NO bloquea
        // guardar/validar — antes exigía llenar TODOS los campos del examen
        // sin excepción, lo cual iba justo en contra de que un examen con
        // muchos parámetros opcionales fuera rápido de diligenciar. Ahora
        // solo se resalta en el campo y se avisa con un toast de
        // advertencia, mostrando el nombre, pero se deja avanzar igual —
        // queda a criterio profesional del bacteriólogo(a).
        var btnPrelim = card.querySelector('[data-action="preliminar"]');
        if (btnPrelim) btnPrelim.addEventListener("click", function () {
          var vals = collectValues();
          var faltantes = camposFaltantes(vals);
          if (faltantes.length) { resaltarFaltantes(faltantes); U.toast(mensajeFaltantes(faltantes), "warning"); }
          ex.valores = vals; ex.observaciones = card.querySelector("[data-obs]").value; guardarPdfAnexoDesdeForm(); ex.estado = "preliminar";
          ex.ingresadoPor = session.username; ex.fechaIngreso = S.nowISO();
          S.recalcEstadoGeneral(order); S.saveOrder(order);
          S.addAudit(session.tenantId, session.nombre, session.rol, "SAVE_PRELIMINARY", "resultado", order.id + ":" + ex.examId, "Marcó como preliminar " + exCat.nombre + " (Orden " + order.numeroOrden + ").");
          U.toast("Guardado como resultado preliminar. Puede enviarse desde Reportes.", "success");
          card.replaceWith(buildExamCard(ex, idx));
          renderIndiceExamenes();
        });

        var btnValidar = card.querySelector('[data-action="validar"]');
        if (btnValidar) btnValidar.addEventListener("click", function () {
          var vals = collectValues();
          var faltantes = camposFaltantes(vals);
          if (faltantes.length) { resaltarFaltantes(faltantes); U.toast(mensajeFaltantes(faltantes), "warning"); }
          var faltantesFormula = faltantes.filter(function (f) { return f.calculado; });
          var pendientesSeccion = examenesPendientesMismaSeccion();
          confirmValidation(function () {
            ex.valores = vals; ex.observaciones = card.querySelector("[data-obs]").value;
            guardarPdfAnexoDesdeForm();
            ex.estado = "validado"; ex.validadoPor = session.nombre; ex.validadoPorUserId = session.userId; ex.fechaValidacion = S.nowISO();
            if (!ex.ingresadoPor) { ex.ingresadoPor = session.username; ex.fechaIngreso = S.nowISO(); }
            S.recalcEstadoGeneral(order); S.saveOrder(order);
            if (window.BIO_REPORTS) window.BIO_REPORTS.publicarAutomaticamenteSiCorresponde(order).then(function (r) {
              if (r && !r.publicado && tenant && tenant.paginaWeb && tenant.paginaWeb.activo) {
                U.toast("El resultado se guardó bien, pero no quedó publicado en la Página Web: " + (r.razon || "motivo desconocido") + ".", "error");
              } else if (r && r.publicado && r.sinAnexoEquipo && tenant && tenant.paginaWeb && tenant.paginaWeb.activo) {
                U.toast("Se publicó en la Página Web, pero sin el PDF anexado del equipo (es muy pesado) — el paciente ve sus resultados con normalidad.", "success");
              }
            }).catch(function (err) {
            console.warn("BIOsoft: no se pudo publicar automáticamente el resultado en la Página Web ->", err);
            U.toast("El resultado se guardó bien, pero no se pudo publicar en la Página Web: " + (err && (err.message || err.code) || "error desconocido") + ". Entra al detalle de esta orden y usa el botón \"Republicar resultado\" cuando la conexión mejore — no hace falta volver a validar.", "error");
          });
            S.addAudit(session.tenantId, session.nombre, session.rol, "VALIDATE_RESULT", "resultado", order.id + ":" + ex.examId, "Validó y firmó " + exCat.nombre + " (Orden " + order.numeroOrden + ").");
            U.toast("Resultado validado y firmado.", "success");
            card.replaceWith(buildExamCard(ex, idx));
            renderIndiceExamenes();
          }, faltantesFormula, pendientesSeccion);
        });
      }

      function renderCapturaNormalReadOnly() {
        var parametrosPanel = exCat.parametros.filter(function (p) { return p.tipo === "panel"; });
        var grupoAnteriorReadOnly = null;
        var rowsHtml = exCat.parametros.filter(function (p) { return p.tipo !== "panel"; }).map(function (p) {
          var encabezadoGrupo = (p.grupo && p.grupo !== grupoAnteriorReadOnly)
            ? '<tr><td colspan="5" style="background:#f6f7f9;font-weight:700;font-size:12.5px;padding:8px 10px;color:#334155">' + U.esc(p.grupo) + "</td></tr>"
            : "";
          grupoAnteriorReadOnly = p.grupo || null;
          var val = valuesMap[p.codigo] || "";
          var flag = C.calcularFlag(p, val);
          return encabezadoGrupo + "<tr><td>" + U.esc(p.nombre) + (p.calculado ? ' <span class="text-muted" style="font-size:10px" title="Fórmula: ' + U.esc(p.formula || "") + '">🧮</span>' : "") + "</td><td><b>" + U.esc(val) + "</b></td><td>" + (p.unidad || "—") + "</td><td>" + U.esc(p.refText) + '</td><td>' +
            (flag.texto ? '<span class="flag-' + flag.clase + '">' + U.esc(flag.texto) + "</span>" : "") + "</td></tr>";
        }).join("");
        card.innerHTML = headerHtml() +
          (rowsHtml ? '<div class="table-wrap"><table><thead><tr><th>Parámetro</th><th>Resultado</th><th>Unidad</th><th>Valor de referencia</th><th>Interpretación</th></tr></thead><tbody>' + rowsHtml + "</tbody></table></div>" : "") +
          parametrosPanel.map(function (p) {
            return '<div class="card" style="background:var(--surface-2);box-shadow:none;margin-top:14px">' +
              "<h4 style='margin:0 0 8px'>" + U.esc(p.nombre) + "</h4>" +
              panelTablaHtml(p, true) + "</div>";
          }).join("") +
          (ex.observaciones ? '<p style="margin-top:10px"><b>Observaciones:</b> ' + U.esc(ex.observaciones) + "</p>" : "") +
          '<p class="text-muted" style="font-size:12px;margin-top:8px">Validado por ' + U.esc(ex.validadoPor || "—") + " el " + (ex.fechaValidacion ? U.fmtFecha(ex.fechaValidacion) : "—") + "</p>" +
          (ex.correcciones && ex.correcciones.length ? '<p class="text-muted" style="font-size:12px">' + U.icon("history") + " Este resultado tiene " + ex.correcciones.length + " corrección(es) registrada(s) en la trazabilidad." : "") +
          '<div class="flex gap-2 wrap acciones-examen">' +
          (editable ? '<button class="btn btn-danger btn-sm" data-action="corregir">' + U.icon("lock") + " Corregir (requiere clave admin)</button>" : "") +
          "</div>";
        var bc = card.querySelector('[data-action="corregir"]');
        if (bc) bc.addEventListener("click", function () { abrirCorreccion(ex, exCat, order, build); });
      }

      if (ex.estado === "remitido") renderReadOnlyRemitido();
      else if (locked) renderCapturaNormalReadOnly();
      else if (modoRemision) renderFormularioRemision();
      else renderCapturaNormal();

      // Control para enviar ESTE examen a procesar en otra sede del mismo
      // laboratorio (distinto de "remisión a laboratorio externo", que ya
      // existe arriba) — solo mientras el examen sigue sin validar/remitir,
      // y solo si el laboratorio tiene más de una sede activa.
      var sedesParaRuteo = C.sedesEfectivas(tenant).filter(function (s) { return s.activa !== false; });
      if (tenant.multisede && sedesParaRuteo.length > 1 && !locked) {
        card.insertAdjacentHTML("beforeend",
          '<div class="field" style="margin-top:10px"><label>🔀 Sede que procesa este examen</label><select data-action="sede-proceso">' +
          sedesParaRuteo.map(function (s) {
            return "<option value='" + s.id + "' " + (s.id === sedeProceso ? "selected" : "") + ">" + U.esc(s.nombre) + (s.id === order.sedeId ? " (sede de toma)" : "") + "</option>";
          }).join("") + "</select></div>");
        var selSedeProceso = card.querySelector('[data-action="sede-proceso"]');
        if (selSedeProceso) {
          selSedeProceso.addEventListener("change", function () {
            var nuevaSede = selSedeProceso.value;
            ex.sedeProcesamientoId = nuevaSede === order.sedeId ? null : nuevaSede;
            S.saveOrder(order);
            U.toast(nuevaSede === order.sedeId ? "Este examen vuelve a procesarse en la sede de toma." : "Examen enviado a procesar en " + C.sedeNombre(tenant, nuevaSede) + ".", "success");
            build();
          });
        }
      }

      return card;
    }

    function confirmValidation(onOk, faltantesFormula, pendientesSeccion) {
      var me = S.listUsers(session.tenantId).filter(function (u) { return u.id === session.userId; })[0];
      var firmaTemp = me && me.firmaDataUrl ? me.firmaDataUrl : "";
      // Dos avisos que antes solo se veían como un toast fácil de pasar por
      // alto (o ni siquiera existían) ahora se muestran DENTRO de la propia
      // confirmación de validar, donde el bacteriólogo(a) no puede dejar de
      // verlos antes de decidir: (1) que otros exámenes de esta MISMA
      // sección en la orden siguen sin validar, y (2) que un resultado con
      // fórmula no se pudo calcular por faltar un dato del que depende.
      // Nunca bloquean — es una decisión profesional, no una regla rígida.
      var avisosHtml = "";
      if (pendientesSeccion && pendientesSeccion.length) {
        avisosHtml += '<div class="card" style="background:#fff7ed;border:1px solid #fdba74;box-shadow:none;margin-bottom:10px"><p style="margin:0;font-size:13px;color:#7c2d12"><b>⚠️ Esta sección aún tiene ' + pendientesSeccion.length + ' examen(es) sin validar:</b> ' + U.esc(pendientesSeccion.join(", ")) + '. Puedes validar este de todas formas sin esperar los demás.</p></div>';
      }
      if (faltantesFormula && faltantesFormula.length) {
        avisosHtml += '<div class="card" style="background:#fef2f2;border:1px solid #fecaca;box-shadow:none;margin-bottom:10px"><p style="margin:0;font-size:13px;color:#b91c1c"><b>🧮 No se pudo calcular:</b> ' + U.esc(faltantesFormula.map(function (f) { return f.nombre; }).join(", ")) + " — depende de una fórmula y falta un dato para calcularla. Verifica antes de continuar.</p></div>";
      }

      function render() {
        var card = wrap.querySelector(".modal-card");
        card.innerHTML =
          '<h3 class="modal-title">Confirmar Validación</h3>' +
          '<p class="text-muted">Al validar, usted certifica con su usuario y clave (' + U.esc(session.nombre) + ') que revisó y aprueba estos resultados. Esta acción queda registrada con fecha y hora en la trazabilidad.</p>' +
          avisosHtml +
          '<div class="card" style="background:var(--surface-2);box-shadow:none;text-align:center">' +
          (firmaTemp
            ? '<p class="text-muted" style="margin:0 0 8px;font-size:12px">Esta firma se imprimirá en el informe</p><img src="' + firmaTemp + '" style="height:70px;background:#fff;border:1px solid var(--border);border-radius:8px;padding:6px"/>' +
              '<p style="margin:10px 0 0;font-weight:700">' + U.esc(session.nombre) + "</p>" +
              '<p class="text-muted" style="margin:0;font-size:12px">' + (me && me.registroProfesional ? "Registro Profesional: " + U.esc(me.registroProfesional) : "") + "</p>"
            : '<p class="text-muted" style="margin:0 0 10px">Aún no tienes una firma escaneada cargada. Puedes agregarla ahora para que aparezca en tus informes validados:</p>' +
              '<input type="file" id="firma-rapida" accept="image/*"/>') +
          "</div>" +
          '<div class="flex gap-2 justify-between" style="margin-top:14px"><button class="btn btn-ghost" data-modal-close>Cancelar</button><button class="btn btn-primary" id="btn-ok-validate">' + U.icon("check") + " Confirmar y Firmar</button></div>";

        var fq = wrap.querySelector("#firma-rapida");
        if (fq) fq.addEventListener("change", function (e) {
          var file = e.target.files[0];
          if (!file) return;
          var reader = new FileReader();
          reader.onload = function (ev) {
            firmaTemp = ev.target.result;
            render();
            // Se comprime ANTES de guardar — una foto/escaneo de firma sin
            // comprimir fácilmente supera el límite de 1 MiB por documento
            // de Firestore, y esa escritura fallaba en silencio (el aviso
            // "No se pudo guardar en el servidor (users)" era la única
            // pista): la firma SÍ se veía en el informe que se generaba en
            // el momento (ya estaba en memoria local), pero nunca quedaba
            // guardada de verdad — al volver a iniciar sesión, desaparecía.
            U.recomprimirDataUrlSiHaceFalta(firmaTemp, 500, 300000).then(function (comprimida) {
              firmaTemp = comprimida;
              if (me) S.updateUser(me.id, { firmaDataUrl: firmaTemp });
              render();
            });
          };
          reader.readAsDataURL(file);
        });
        wrap.querySelector("[data-modal-close]").addEventListener("click", function () { U.closeModal(wrap); });
        wrap.querySelector("#btn-ok-validate").addEventListener("click", function () { U.closeModal(wrap); onOk(); });
      }

      var wrap = U.openModal("");
      render();
    }

    build();
  }

  function abrirCorreccion(ex, exCat, order, onDone) {
    var session = BIO_AUTH.getSession();
    var esRemision = ex.estado === "remitido";
    var wrap = U.openModal(
      '<h3 class="modal-title">' + U.icon("lock") + (esRemision ? " Reemplazar PDF Remitido</h3>" : " Corrección de Resultado Validado</h3>") +
      '<p class="text-muted">' + (esRemision ? "Este examen fue remitido a un laboratorio externo. " : "El resultado <b>" + U.esc(exCat.nombre) + "</b> ya fue validado. ") + "Para modificarlo se requiere la clave de administrador del laboratorio y el motivo, dejando trazabilidad completa (usuario, fecha y hora).</p>" +
      '<div class="field"><label>Clave de administrador *</label><div class="password-field-wrap"><input type="password" id="c-clave"/>' + U.passwordToggleBtnHtml() + "</div></div>" +
      '<div class="field"><label>Motivo de la corrección *</label><textarea id="c-motivo" placeholder="Ej: Error de digitación, se corrige según repetición de la prueba."></textarea></div>' +
      '<div class="flex gap-2 justify-between"><button class="btn btn-ghost" data-modal-close>Cancelar</button><button class="btn btn-danger" id="c-continuar">Verificar y Continuar</button></div>'
    );
    wrap.querySelector("#c-continuar").addEventListener("click", function () {
      var clave = wrap.querySelector("#c-clave").value;
      var motivo = wrap.querySelector("#c-motivo").value.trim();
      if (!motivo) { U.toast("Describe el motivo de la corrección.", "error"); return; }
      if (!BIO_AUTH.verificarClaveAdmin(clave)) { U.toast("Clave de administrador incorrecta.", "error"); return; }
      U.closeModal(wrap);
      if (esRemision) abrirEdicionRemision(ex, exCat, order, motivo, onDone);
      else abrirEdicionCorreccion(ex, exCat, order, motivo, onDone);
    });
  }

  function abrirEdicionRemision(ex, exCat, order, motivo, onDone) {
    var session = BIO_AUTH.getSession();
    var labAnterior = ex.laboratorioRemision;
    var pdfAnteriorNombre = ex.pdfRemitidoNombre;
    var pdfNuevo = "", pdfNuevoNombre = "";
    var wrap = U.openModal(
      '<h3 class="modal-title">Reemplazar PDF Remitido — ' + U.esc(exCat.nombre) + '</h3>' +
      '<div class="field"><label>Laboratorio de Referencia</label><input id="r-lab" value="' + U.esc(ex.laboratorioRemision || "") + '"/></div>' +
      '<div class="field"><label>Nuevo PDF *</label><input type="file" id="r-pdf" accept="application/pdf"/></div>' +
      '<div class="flex gap-2 justify-between" style="margin-top:10px"><button class="btn btn-ghost" data-modal-close>Cancelar</button><button class="btn btn-primary" id="r-guardar">' + U.icon("check") + " Guardar Reemplazo</button></div>"
    );
    wrap.querySelector("#r-pdf").addEventListener("change", function (e) {
      var file = e.target.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function (ev) { pdfNuevo = ev.target.result; pdfNuevoNombre = file.name; };
      reader.readAsDataURL(file);
    });
    wrap.querySelector("#r-guardar").addEventListener("click", function () {
      if (!pdfNuevo) { U.toast("Selecciona el nuevo PDF.", "error"); return; }
      var labNuevo = wrap.querySelector("#r-lab").value.trim();
      ex.correcciones = ex.correcciones || [];
      ex.correcciones.push({
        fecha: S.nowISO(), usuario: session.nombre, rol: session.rol, motivo: motivo,
        valoresAnteriores: [{ codigo: "PDF", valor: pdfAnteriorNombre || "—" }, { codigo: "LABORATORIO", valor: labAnterior || "—" }],
        valoresNuevos: [{ codigo: "PDF", valor: pdfNuevoNombre }, { codigo: "LABORATORIO", valor: labNuevo }]
      });
      ex.laboratorioRemision = labNuevo; ex.pdfRemitidoDataUrl = pdfNuevo; ex.pdfRemitidoNombre = pdfNuevoNombre;
      ex.version = (ex.version || 1) + 1;
      ex.fechaValidacion = S.nowISO(); ex.validadoPor = session.nombre; ex.validadoPorUserId = session.userId;
      S.recalcEstadoGeneral(order); S.saveOrder(order);
      if (window.BIO_REPORTS) window.BIO_REPORTS.publicarAutomaticamenteSiCorresponde(order).then(function (r) {
        var t = BIO_AUTH.currentTenant();
        if (r && !r.publicado && t && t.paginaWeb && t.paginaWeb.activo) {
          U.toast("El resultado se guardó bien, pero no quedó publicado en la Página Web: " + (r.razon || "motivo desconocido") + ".", "error");
        } else if (r && r.publicado && r.sinAnexoEquipo && t && t.paginaWeb && t.paginaWeb.activo) {
          U.toast("Se publicó en la Página Web, pero sin el PDF anexado del equipo (es muy pesado) — el paciente ve sus resultados con normalidad.", "success");
        }
      }).catch(function (err) {
        console.warn("BIOsoft: no se pudo publicar automáticamente el resultado en la Página Web ->", err);
        U.toast("El resultado se guardó bien, pero no se pudo publicar en la Página Web: " + (err && (err.message || err.code) || "error desconocido") + ". Entra al detalle de esta orden y usa el botón \"Republicar resultado\" cuando la conexión mejore — no hace falta volver a validar.", "error");
      });
      S.addAudit(order.tenantId, session.nombre, session.rol, "CORRECT_REFERRED_EXAM", "resultado", order.id + ":" + ex.examId,
        "Reemplazó el PDF remitido de " + exCat.nombre + " (Orden " + order.numeroOrden + "). Motivo: " + motivo);
      U.toast("PDF remitido actualizado y trazabilidad registrada.", "success");
      U.closeModal(wrap);
      onDone();
    });
  }

  function abrirEdicionCorreccion(ex, exCat, order, motivo, onDone) {
    var session = BIO_AUTH.getSession();
    var valoresAnteriores = ex.valores.slice();
    var observacionAnterior = ex.observaciones || "";
    var rowsHtml = exCat.parametros.map(function (p) {
      var current = (ex.valores.filter(function (v) { return v.codigo === p.codigo; })[0] || {}).valor || "";
      // Mismo caso que en renderCapturaNormal(): un "descriptivo" de texto
      // libre (campo personalizado sin opciones predefinidas) no debe
      // intentar armar un <select> con .opciones.map() — cae al <input>.
      var inputHtml = (p.tipo === "cualitativo" || (p.tipo === "descriptivo" && Array.isArray(p.opciones) && p.opciones.length))
        ? '<select data-cparam="' + p.codigo + '">' + p.opciones.map(function (o) { return '<option ' + (o === current ? "selected" : "") + ">" + o + "</option>"; }).join("") + "</select>"
        : '<input data-cparam="' + p.codigo + '" value="' + U.esc(current) + '"/>';
      return "<tr><td>" + U.esc(p.nombre) + "</td><td>" + inputHtml + "</td><td>" + (p.unidad || "") + "</td></tr>";
    }).join("");

    var wrap = U.openModal(
      '<h3 class="modal-title">Editar Valores — ' + U.esc(exCat.nombre) + '</h3>' +
      '<div class="table-wrap"><table><thead><tr><th>Parámetro</th><th>Nuevo valor</th><th>Unidad</th></tr></thead><tbody>' + rowsHtml + "</tbody></table></div>" +
      '<div class="field" style="margin-top:14px"><label>Observaciones del examen</label><textarea id="c-obs">' + U.esc(observacionAnterior) + "</textarea></div>" +
      '<div class="flex gap-2 justify-between" style="margin-top:14px"><button class="btn btn-ghost" data-modal-close>Cancelar</button><button class="btn btn-primary" id="c-guardar">' + U.icon("check") + " Guardar Corrección y Re-validar</button></div>",
      { lg: true }
    );
    wrap.querySelector("#c-guardar").addEventListener("click", function () {
      var nuevos = exCat.parametros.map(function (p) {
        var el = wrap.querySelector('[data-cparam="' + p.codigo + '"]');
        return { codigo: p.codigo, valor: el.value };
      });
      var observacionNueva = wrap.querySelector("#c-obs").value;
      // La observación entra a la trazabilidad como una fila más (igual que
      // PDF/LABORATORIO en el reemplazo de remisión) solo cuando de verdad
      // cambió — así una corrección que solo toca los valores numéricos no
      // deja una línea vacía "Observaciones: — -> —" en el historial.
      var valoresAnterioresConObs = valoresAnteriores.slice();
      var nuevosConObs = nuevos.slice();
      if (observacionNueva !== observacionAnterior) {
        valoresAnterioresConObs.push({ codigo: "OBSERVACIONES", valor: observacionAnterior || "—" });
        nuevosConObs.push({ codigo: "OBSERVACIONES", valor: observacionNueva || "—" });
      }
      ex.correcciones = ex.correcciones || [];
      ex.correcciones.push({
        fecha: S.nowISO(), usuario: session.nombre, rol: session.rol, motivo: motivo,
        valoresAnteriores: valoresAnterioresConObs, valoresNuevos: nuevosConObs
      });
      ex.valores = nuevos;
      ex.observaciones = observacionNueva;
      ex.version = (ex.version || 1) + 1;
      ex.fechaValidacion = S.nowISO();
      ex.validadoPor = session.nombre; ex.validadoPorUserId = session.userId;
      ex.estado = "validado";
      S.recalcEstadoGeneral(order); S.saveOrder(order);
      if (window.BIO_REPORTS) window.BIO_REPORTS.publicarAutomaticamenteSiCorresponde(order).then(function (r) {
        var t = BIO_AUTH.currentTenant();
        if (r && !r.publicado && t && t.paginaWeb && t.paginaWeb.activo) {
          U.toast("El resultado se guardó bien, pero no quedó publicado en la Página Web: " + (r.razon || "motivo desconocido") + ".", "error");
        } else if (r && r.publicado && r.sinAnexoEquipo && t && t.paginaWeb && t.paginaWeb.activo) {
          U.toast("Se publicó en la Página Web, pero sin el PDF anexado del equipo (es muy pesado) — el paciente ve sus resultados con normalidad.", "success");
        }
      }).catch(function (err) {
        console.warn("BIOsoft: no se pudo publicar automáticamente el resultado en la Página Web ->", err);
        U.toast("El resultado se guardó bien, pero no se pudo publicar en la Página Web: " + (err && (err.message || err.code) || "error desconocido") + ". Entra al detalle de esta orden y usa el botón \"Republicar resultado\" cuando la conexión mejore — no hace falta volver a validar.", "error");
      });
      S.addAudit(order.tenantId, session.nombre, session.rol, "CORRECT_VALIDATED_RESULT", "resultado", order.id + ":" + ex.examId,
        "Corrigió resultado validado de " + exCat.nombre + " (Orden " + order.numeroOrden + "). Motivo: " + motivo,
        { valoresAnteriores: valoresAnterioresConObs, valoresNuevos: nuevosConObs });
      U.toast("Corrección registrada y trazabilidad actualizada.", "success");
      U.closeModal(wrap);
      onDone();
    });
  }
})();
