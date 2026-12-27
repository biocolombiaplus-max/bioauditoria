/* BIOsoft — Panel de superadmin: Imágenes de la Landing pública (index.html).
   Permite subir/quitar la foto de cada "espacio" (slot) de la landing sin
   tocar código ni esperar un despliegue — la imagen se guarda en Firestore
   (colección landingImagenes, ver firestore.rules) y la propia landing la
   carga en tiempo real (ver js/landing-images.js).

   Las imágenes se redimensionan y comprimen en el navegador ANTES de
   guardarse, porque Firestore limita cada documento a ~1 MB — así una foto
   de varios MB tomada con el celular no rompe el guardado. */
(function () {
  "use strict";
  window.BIO_VIEWS = window.BIO_VIEWS || {};
  var U = BIO_UI, S = BIO_STORE;

  var LIMITE_BYTES = 900 * 1024; // margen bajo el límite de ~1 MB de Firestore

  var SLOTS = [
    { id: "hero", label: "Encabezado Principal (Hero)", hint: "Aparece justo debajo del título y la descripción principal, antes de los botones." },
    { id: "funciones", label: "Funciones Principales", hint: "Aparece arriba de la cuadrícula de funciones del sistema." },
    { id: "comparacion", label: "¿Por qué cambiar a BIOsoft?", hint: "Aparece arriba de la comparación 'Sin BIOsoft vs. Con BIOsoft'." },
    { id: "secciones", label: "Todas las Secciones del Laboratorio", hint: "Aparece arriba del listado de secciones y exámenes." },
    { id: "precios", label: "Planes y Precios", hint: "Aparece arriba de la promoción y las tarjetas de precios." },
    { id: "preguntas", label: "Preguntas Frecuentes", hint: "Aparece arriba del acordeón de preguntas frecuentes." },
    { id: "final", label: "Cierre Final", hint: "Aparece en la última sección, antes de los botones finales." }
  ];

  var MENSAJE_RECOMENDACION_DEFECTO = "¡Hola! 👋 Somos el equipo de BIOsoft, el software de laboratorio clínico con Inteligencia Artificial. Como uno de nuestros laboratorios aliados, ¿nos regalas una recomendación cortica sobre tu experiencia con BIOsoft? Nos ayuda muchísimo a seguir creciendo. ¡Gracias totales! 🙌🔬";

  // Frases de recomendación SUGERIDAS (ver "Frase para la sección de
  // Reseñas" más abajo) — un punto de partida razonable mientras llega la
  // frase real del cliente (ver el botón de WhatsApp de cada tarjeta, que
  // ya le pide justo eso), nunca el texto final: el superadmin siempre
  // puede y debe editarla antes de dejarla visible en la landing pública,
  // idealmente reemplazándola por algo que ese cliente de verdad haya
  // dicho. Varias opciones, elegidas por rotación simple, para que dos
  // clientes seguidos no queden con la misma frase por defecto.
  var FRASES_SUGERIDAS = [
    "Desde que pasamos a BIOsoft entregamos los resultados mucho más rápido y nuestros pacientes lo notan de inmediato.",
    "Dejamos atrás el papel y las planillas de Excel — ahora todo el laboratorio queda organizado y se ve mucho más profesional.",
    "El soporte es muy atento y el sistema nos ha ayudado a ordenar toda la operación, de la recepción hasta la entrega del resultado.",
    "Nuestros pacientes ahora consultan sus resultados en línea sin tener que llamarnos, y eso nos ahorra muchísimo tiempo en recepción.",
    "La trazabilidad de cada muestra y cada resultado nos da mucha más tranquilidad a la hora de una auditoría.",
    "Los reportes administrativos nos permiten ver de un vistazo cómo va el laboratorio cada mes, algo que antes nos tomaba horas armar a mano."
  ];
  function fraseSugerida(indice) {
    return FRASES_SUGERIDAS[indice % FRASES_SUGERIDAS.length];
  }

  window.BIO_VIEWS["landing-imagenes"] = function (root) {
    var session = BIO_AUTH.getSession();
    var actuales = {};

    root.innerHTML =
      '<div class="card"><div class="card-header"><h3 class="card-title">🖼️ Imágenes de la Landing Pública</h3></div>' +
      '<p class="text-muted" style="margin-top:0">Sube una foto para cada espacio y aparece de inmediato en <b>bioauditoria.com/biosoft/</b> — sin necesidad de un desarrollador. Si un espacio no tiene imagen, esa sección se ve exactamente igual que hoy, sin huecos ni espacios en blanco.</p>' +
      '<p class="text-muted" style="font-size:12.5px">Sugerencia: usa fotos horizontales (apaisadas), de buena luz y en alta calidad — se comprimen automáticamente al guardar, así que no te preocupes por el peso del archivo.</p>' +
      "</div>" +
      '<div id="slots-grid" class="flex wrap gap-2" style="align-items:stretch;margin-bottom:20px"></div>' +
      '<div class="card"><div class="card-header"><h3 class="card-title">🤝 Nuestros Clientes</h3>' +
      '<div class="flex gap-2"><button class="btn btn-outline btn-sm" id="btn-agregar-todos-logo">' + U.icon("history") + " Agregar todos los que tengan logo</button>" +
      '<button class="btn btn-primary btn-sm" id="btn-nuevo-cliente">' + U.icon("plus") + " Agregar Cliente</button></div></div>" +
      '<p class="text-muted" style="margin-top:0">Logos de laboratorios clientes reales, en un carrusel grande y llamativo en la landing pública, y su frase de recomendación en la sección "Reseñas" justo debajo — para que un prospecto nuevo vea de un vistazo que ya tienes clientes en varios países y lo que dicen de BIOsoft. Elige un laboratorio ya existente y se autocompleta con su logo y datos reales — sin tener que volver a subir nada, o usa "Agregar todos los que tengan logo" para sumarlos de una sola vez.</p>' +
      '<div id="clientes-lista"><p class="text-muted" style="font-size:12.5px">Cargando…</p></div>' +
      "</div>";

    var grid = document.getElementById("slots-grid");
    grid.innerHTML = SLOTS.map(function (s) { return cardHtml(s, null, true); }).join("");

    S.landingImagenes.list().then(function (datos) {
      actuales = datos;
      SLOTS.forEach(function (s) { actualizarCard(s, actuales[s.id]); });
    }).catch(function (e) {
      U.toast(e.message || "No se pudieron cargar las imágenes actuales.", "error");
      SLOTS.forEach(function (s) { actualizarCard(s, null, false); });
    });

    // Laboratorios REALES ya dados de alta en BIOsoft (ver "Laboratorios
    // Cliente" del superadmin) — se usan para autocompletar/agregar
    // clientes del carrusel desde su propio perfil (nombre, país,
    // WhatsApp y, sobre todo, el LOGO). En modo real viven en Firestore
    // (nunca en el almacenamiento local de este navegador), así que se
    // cargan con la MISMA función liviana que ya usa "Laboratorios
    // Cliente" (S.tenantsGlobal.listConConteos) — S.listTenants() solo
    // sirve en modo demo, local a este navegador.
    var tenantsReales = [];
    function cargarTenantsReales() {
      var promesa = S.isRealMode() ? S.tenantsGlobal.listConConteos() : Promise.resolve(S.listTenants());
      return promesa.then(function (lista) {
        tenantsReales = (lista || []).filter(function (t) { return t.nombre; }).sort(function (a, b) { return a.nombre.localeCompare(b.nombre); });
      }).catch(function () { tenantsReales = []; });
    }
    cargarTenantsReales();

    var clientes = [];
    function cargarClientes() {
      S.landingClientes.list().then(function (lista) {
        clientes = lista;
        renderClientes();
      }).catch(function (e) {
        document.getElementById("clientes-lista").innerHTML = '<p class="text-muted">No se pudieron cargar los clientes: ' + U.esc(e.message || String(e)) + "</p>";
      });
    }
    function renderClientes() {
      var cont = document.getElementById("clientes-lista");
      if (!clientes.length) {
        cont.innerHTML = '<p class="text-muted">Aún no has agregado ningún cliente al carrusel — usa "Agregar Cliente" para sumar el primero.</p>';
        return;
      }
      cont.innerHTML = '<div class="flex wrap gap-2">' + clientes.map(function (c) {
        return '<div class="card" style="width:220px;text-align:center">' +
          (c.logoDataUrl ? '<img src="' + c.logoDataUrl + '" style="width:72px;height:72px;border-radius:50%;object-fit:cover;margin:0 auto 10px;border:1px solid var(--border)"/>' : '<div style="width:72px;height:72px;border-radius:50%;background:var(--surface-2);margin:0 auto 10px;display:flex;align-items:center;justify-content:center;font-size:24px">🏥</div>') +
          '<b style="display:block;font-size:13.5px">' + U.esc(c.nombre || "—") + "</b>" +
          '<span class="text-muted" style="font-size:11.5px">' + U.esc(c.pais || "") + (c.pais && c.whatsapp ? " · " : "") + U.esc(c.whatsapp ? "+" + c.whatsapp : "") + "</span>" +
          (c.frase ? '<p class="text-muted" style="font-size:11px;font-style:italic;margin:8px 0 0">"' + U.esc(c.frase.length > 90 ? c.frase.slice(0, 90) + "…" : c.frase) + '"</p>' : '<p class="text-muted" style="font-size:11px;margin:8px 0 0">Sin frase — no aparece en Reseñas todavía</p>') +
          '<div class="flex gap-2" style="margin-top:10px;justify-content:center">' +
          '<button class="btn btn-ghost btn-sm" data-editar-cliente="' + c.id + '">' + U.icon("edit") + "</button>" +
          '<button class="btn btn-ghost btn-sm text-danger" data-quitar-cliente="' + c.id + '">' + U.icon("trash") + "</button>" +
          "</div></div>";
      }).join("") + "</div>";
      cont.querySelectorAll("[data-editar-cliente]").forEach(function (b) {
        b.addEventListener("click", function () { abrirFormCliente(clientes.filter(function (c) { return c.id === b.dataset.editarCliente; })[0]); });
      });
      cont.querySelectorAll("[data-quitar-cliente]").forEach(function (b) {
        b.addEventListener("click", function () {
          var c = clientes.filter(function (x) { return x.id === b.dataset.quitarCliente; })[0];
          if (!c) return;
          if (!confirm('¿Quitar a "' + (c.nombre || "este cliente") + '" del carrusel de la landing?')) return;
          S.landingClientes.remove(c.id).then(function () {
            U.toast("Cliente eliminado del carrusel.", "success");
            cargarClientes();
          }).catch(function (e) { U.toast(e.message || "No se pudo eliminar.", "error"); });
        });
      });
    }
    document.getElementById("btn-nuevo-cliente").addEventListener("click", function () { abrirFormCliente(null); });
    document.getElementById("btn-agregar-todos-logo").addEventListener("click", agregarTodosConLogo);
    cargarClientes();

    // Suma de una sola vez a TODOS los laboratorios clientes reales que ya
    // tengan su logo cargado en su propio perfil (ver "Laboratorios
    // Cliente" del superadmin) y que todavía no estén en este carrusel —
    // sin tener que ir agregándolos uno por uno (caso real pedido: "ponga
    // más logos de todos los laboratorios que tengamos como clientes y que
    // hayan agregado el logo en el registro del laboratorio"). Se puede
    // volver a usar cuando se quiera: los que ya están (identificados por
    // tenantId, ver abrirFormCliente) se saltan solos, nunca se duplican
    // ni se pisa lo que ya se haya editado a mano.
    function agregarTodosConLogo() {
      var btn = document.getElementById("btn-agregar-todos-logo");
      btn.disabled = true;
      // Refresca la lista de laboratorios justo antes de usarla (en vez de
      // confiar en la carga inicial de la pantalla, que puede haber
      // quedado desactualizada si se acaba de activar un laboratorio
      // nuevo o de subirle su logo).
      cargarTenantsReales().then(function () {
        var yaAgregados = {};
        clientes.forEach(function (c) { if (c.tenantId) yaAgregados[c.tenantId] = true; });
        var candidatos = tenantsReales.filter(function (t) {
          return t.logoDataUrl && t.id !== "demo" && !yaAgregados[t.id];
        });
        if (!candidatos.length) {
          U.toast("No hay laboratorios nuevos con logo para agregar — ya están todos, o ninguno tiene logo cargado en su perfil.", "info");
          btn.disabled = false;
          return;
        }
        var acciones = candidatos.map(function (t, i) {
          var paisObj = BIO_CATALOG.PAISES.filter(function (p) { return p.id === t.pais; })[0];
          var data = {
            nombre: t.nombre, pais: paisObj ? paisObj.nombre : (t.pais || ""),
            whatsapp: (t.telefonos || "").replace(/\D/g, ""), logoDataUrl: t.logoDataUrl,
            mensaje: MENSAJE_RECOMENDACION_DEFECTO, frase: fraseSugerida(clientes.length + i), tenantId: t.id
          };
          return S.landingClientes.create(data);
        });
        Promise.all(acciones).then(function () {
          U.toast(candidatos.length + " cliente(s) agregado(s) al carrusel — revisa su frase de recomendación antes de publicar.", "success");
          cargarClientes();
        }).catch(function (e) {
          U.toast(e.message || "No se pudieron agregar todos — intenta de nuevo.", "error");
        }).finally(function () { btn.disabled = false; });
      });
    }

    function abrirFormCliente(cliente) {
      var isEdit = !!cliente;
      cliente = cliente || { nombre: "", pais: "", whatsapp: "", logoDataUrl: "", mensaje: MENSAJE_RECOMENDACION_DEFECTO, frase: fraseSugerida(clientes.length) };
      // Laboratorios REALES ya dados de alta en BIOsoft (ver "Laboratorios
      // Cliente" del superadmin): elegir uno aquí autocompleta nombre,
      // país, WhatsApp y, sobre todo, el LOGO — directo de su perfil real,
      // sin tener que volver a subir el archivo (caso real pedido: "los
      // logos están ya cargados en el perfil de cada cliente, sáquelos de
      // ahí"). Solo se ofrece al agregar uno nuevo — al editar, se respeta
      // lo que ya se guardó aquí, por si se ajustó a mano a propósito.
      var tenantsParaElegir = isEdit ? [] : tenantsReales;
      var wrap = U.openModal(
        '<h3 class="modal-title">' + (isEdit ? "Editar Cliente" : "Agregar Cliente al Carrusel") + "</h3>" +
        '<form id="cliente-form">' +
        '<div class="form-grid">' +
        (tenantsParaElegir.length ? '<div class="field" style="grid-column:span 2"><label>Laboratorio existente (opcional — autocompleta con su perfil real)</label><select id="f_clTenantId"><option value="">— Escribir manualmente —</option>' +
          tenantsParaElegir.map(function (t) { return '<option value="' + t.id + '">' + U.esc(t.nombre) + "</option>"; }).join("") +
          "</select></div>" : "") +
        '<div class="field"><label>Nombre del Laboratorio *</label><input id="f_clNombre" value="' + U.esc(cliente.nombre) + '" required/></div>' +
        '<div class="field"><label>País (opcional, ej. Colombia 🇨🇴)</label><input id="f_clPais" value="' + U.esc(cliente.pais) + '"/></div>' +
        '<div class="field"><label>WhatsApp del cliente *</label><input id="f_clWhatsapp" placeholder="573001234567" value="' + U.esc(cliente.whatsapp) + '" required/></div>' +
        "</div>" +
        '<div class="field"><label>Logo</label><input type="file" id="f_clLogo" accept="image/*"/><div id="cl-logo-preview" style="margin-top:8px">' +
        (cliente.logoDataUrl ? '<img src="' + cliente.logoDataUrl + '" style="width:64px;height:64px;border-radius:50%;object-fit:cover;border:1px solid var(--border)"/>' : '<span class="text-muted" style="font-size:12.5px">Sin logo — se usa un ícono genérico mientras tanto</span>') +
        "</div></div>" +
        '<div class="field"><label>Frase de recomendación (aparece en la sección "Reseñas")</label><textarea id="f_clFrase" rows="3">' + U.esc(cliente.frase != null ? cliente.frase : fraseSugerida(clientes.length)) + "</textarea>" +
        '<span class="text-muted" style="font-size:11px">Sugerencia editable — mejor aún si la cambias por algo que este cliente de verdad haya dicho (pídesela con el mensaje de WhatsApp de abajo, y reemplázala aquí cuando te responda). Déjala vacía para que este cliente no aparezca en "Reseñas", solo en el carrusel de logos.</span></div>' +
        '<div class="field"><label>Mensaje al pedirle la recomendación</label><textarea id="f_clMensaje" rows="4">' + U.esc(cliente.mensaje || MENSAJE_RECOMENDACION_DEFECTO) + "</textarea>" +
        '<span class="text-muted" style="font-size:11px">Esto es lo que se abre en WhatsApp al hacer clic en el logo de este cliente desde la landing — ya viene redactado, pero lo puedes ajustar.</span></div>' +
        '<div class="flex gap-2 justify-between" style="margin-top:10px"><button type="button" class="btn btn-ghost" data-modal-close>Cancelar</button><button type="submit" class="btn btn-primary">' + U.icon("check") + " Guardar</button></div>" +
        "</form>"
      );
      var logoDataUrlNuevo = cliente.logoDataUrl || "";
      var selTenant = wrap.querySelector("#f_clTenantId");
      if (selTenant) selTenant.addEventListener("change", function () {
        if (!selTenant.value) return;
        var t = tenantsParaElegir.filter(function (x) { return x.id === selTenant.value; })[0];
        if (!t) return;
        wrap.querySelector("#f_clNombre").value = t.nombre || "";
        var paisObj = BIO_CATALOG.PAISES.filter(function (p) { return p.id === t.pais; })[0];
        wrap.querySelector("#f_clPais").value = paisObj ? paisObj.nombre : (t.pais || "");
        wrap.querySelector("#f_clWhatsapp").value = (t.telefonos || "").replace(/\D/g, "");
        logoDataUrlNuevo = t.logoDataUrl || "";
        var preview = wrap.querySelector("#cl-logo-preview");
        preview.innerHTML = logoDataUrlNuevo
          ? '<img src="' + logoDataUrlNuevo + '" style="width:64px;height:64px;border-radius:50%;object-fit:cover;border:1px solid var(--border)"/>'
          : '<span class="text-muted" style="font-size:12.5px">Este laboratorio todavía no tiene logo cargado en su perfil — súbelo abajo.</span>';
      });
      wrap.querySelector("#f_clLogo").addEventListener("change", function (e) {
        var file = e.target.files[0];
        if (!file) return;
        var preview = wrap.querySelector("#cl-logo-preview");
        preview.innerHTML = '<p class="text-muted" style="font-size:12.5px">Procesando imagen…</p>';
        redimensionarComprimir(file, 500, 0.85).then(function (dataUrl) {
          logoDataUrlNuevo = dataUrl;
          preview.innerHTML = '<img src="' + dataUrl + '" style="width:64px;height:64px;border-radius:50%;object-fit:cover;border:1px solid var(--border)"/>';
        }).catch(function (e2) {
          U.toast(e2.message || "No se pudo procesar el logo.", "error");
          preview.innerHTML = cliente.logoDataUrl ? '<img src="' + cliente.logoDataUrl + '" style="width:64px;height:64px;border-radius:50%;object-fit:cover;border:1px solid var(--border)"/>' : '<span class="text-muted" style="font-size:12.5px">Sin logo</span>';
        });
      });
      wrap.querySelector("#cliente-form").addEventListener("submit", function (e) {
        e.preventDefault();
        var nombre = wrap.querySelector("#f_clNombre").value.trim();
        var whatsapp = wrap.querySelector("#f_clWhatsapp").value.trim().replace(/\D/g, "");
        if (!nombre || !whatsapp) { U.toast("Completa el nombre del laboratorio y su WhatsApp.", "error"); return; }
        var data = {
          nombre: nombre, pais: wrap.querySelector("#f_clPais").value.trim(), whatsapp: whatsapp,
          logoDataUrl: logoDataUrlNuevo, mensaje: wrap.querySelector("#f_clMensaje").value.trim() || MENSAJE_RECOMENDACION_DEFECTO,
          frase: wrap.querySelector("#f_clFrase").value.trim(),
          tenantId: selTenant && selTenant.value ? selTenant.value : (cliente.tenantId || "")
        };
        var accion = isEdit ? S.landingClientes.update(cliente.id, data) : S.landingClientes.create(data);
        accion.then(function () {
          U.toast("Cliente guardado — ya está en vivo en la landing.", "success");
          U.closeModal(wrap);
          cargarClientes();
        }).catch(function (e2) { U.toast(e2.message || "No se pudo guardar.", "error"); });
      });
    }

    function cardHtml(slot, datos, cargando) {
      return '<div class="card" style="width:320px" id="slot-card-' + slot.id + '">' +
        '<h4 style="margin:0 0 4px">' + U.esc(slot.label) + "</h4>" +
        '<p class="text-muted" style="font-size:12px;margin:0 0 10px">' + U.esc(slot.hint) + "</p>" +
        '<div id="slot-preview-' + slot.id + '" style="margin-bottom:10px">' +
        (cargando ? '<p class="text-muted" style="font-size:12.5px">Cargando…</p>' : previewHtml(datos)) +
        "</div>" +
        '<label class="btn btn-outline btn-sm btn-block" style="cursor:pointer">' + U.icon("plus") + " " + (datos && datos.dataUrl ? "Reemplazar imagen" : "Subir imagen") +
        '<input type="file" accept="image/*" data-file="' + slot.id + '" style="display:none"/></label>' +
        (datos && datos.dataUrl ? '<button type="button" class="btn btn-ghost btn-sm btn-block" data-quitar="' + slot.id + '" style="margin-top:6px">' + U.icon("x") + " Quitar imagen</button>" : "") +
        "</div>";
    }

    function previewHtml(datos) {
      if (!datos || !datos.dataUrl) return '<div style="height:120px;border:1.5px dashed var(--border);border-radius:10px;display:flex;align-items:center;justify-content:center"><span class="text-muted" style="font-size:12.5px">Sin imagen — la sección se ve como hoy</span></div>';
      return '<img src="' + datos.dataUrl + '" style="width:100%;height:120px;object-fit:cover;border-radius:10px;border:1px solid var(--border)"/>';
    }

    function actualizarCard(slot, datos, wireInputs) {
      var card = document.getElementById("slot-card-" + slot.id);
      if (!card) return;
      card.outerHTML = cardHtml(slot, datos, false);
      wireCard(slot);
    }

    function wireCard(slot) {
      var card = document.getElementById("slot-card-" + slot.id);
      var fileInput = card.querySelector("[data-file]");
      fileInput.addEventListener("change", function (e) {
        var file = e.target.files[0];
        if (!file) return;
        subirImagen(slot, file);
      });
      var btnQuitar = card.querySelector("[data-quitar]");
      if (btnQuitar) {
        btnQuitar.addEventListener("click", function () {
          if (!confirm('¿Quitar la imagen de "' + slot.label + '"? La sección volverá a verse como antes de subirla.')) return;
          S.landingImagenes.remove(slot.id).then(function () {
            delete actuales[slot.id];
            actualizarCard(slot, null);
            U.toast("Imagen eliminada.", "success");
          }).catch(function (e) { U.toast(e.message || "No se pudo eliminar la imagen.", "error"); });
        });
      }
    }

    function subirImagen(slot, file) {
      var card = document.getElementById("slot-card-" + slot.id);
      var preview = document.getElementById("slot-preview-" + slot.id);
      preview.innerHTML = '<p class="text-muted" style="font-size:12.5px">Procesando imagen…</p>';
      redimensionarComprimir(file, 1400, 0.78).then(function (dataUrl) {
        return S.landingImagenes.set(slot.id, dataUrl, "", session.username).then(function (doc) {
          actuales[slot.id] = doc;
          actualizarCard(slot, doc);
          U.toast('Imagen de "' + slot.label + '" guardada — ya está en vivo en la landing.', "success");
        });
      }).catch(function (e) {
        U.toast(e.message || "No se pudo guardar la imagen. Intenta con otra foto.", "error");
        actualizarCard(slot, actuales[slot.id]);
      });
    }

    // Redimensiona a un ancho máximo y comprime como JPEG; si el resultado
    // sigue pesando más de lo que Firestore admite por documento, baja la
    // calidad en pasos hasta que quepa (o rechaza si ni así entra).
    function redimensionarComprimir(file, maxDim, calidadInicial) {
      return new Promise(function (resolve, reject) {
        var reader = new FileReader();
        reader.onerror = function () { reject(new Error("No se pudo leer el archivo.")); };
        reader.onload = function (ev) {
          var img = new Image();
          img.onerror = function () { reject(new Error("El archivo no parece ser una imagen válida.")); };
          img.onload = function () {
            var w = img.width, h = img.height;
            var scale = Math.min(1, maxDim / Math.max(w, h));
            var canvas = document.createElement("canvas");
            canvas.width = Math.round(w * scale);
            canvas.height = Math.round(h * scale);
            var ctx = canvas.getContext("2d");
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

            var calidad = calidadInicial;
            var dataUrl = canvas.toDataURL("image/jpeg", calidad);
            var intentos = 0;
            while (dataUrl.length * 0.75 > LIMITE_BYTES && intentos < 6) {
              calidad -= 0.12;
              if (calidad < 0.3) { calidad = 0.3; }
              dataUrl = canvas.toDataURL("image/jpeg", calidad);
              intentos++;
              if (calidad <= 0.3 && dataUrl.length * 0.75 > LIMITE_BYTES) break;
            }
            if (dataUrl.length * 0.75 > LIMITE_BYTES) {
              reject(new Error("La imagen sigue siendo muy pesada incluso comprimida. Prueba con una foto más simple o de menor resolución."));
              return;
            }
            resolve(dataUrl);
          };
          img.src = ev.target.result;
        };
        reader.readAsDataURL(file);
      });
    }
  };
})();
