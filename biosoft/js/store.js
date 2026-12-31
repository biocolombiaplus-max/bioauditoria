/* BIOsoft — Capa de datos (localStorage) multi-tenant
   Esta es una capa de datos de DEMOSTRACIÓN pensada para funcionar 100% en el
   navegador (sin servidor). En una implementación de producción esta capa se
   reemplaza por llamadas a una API/backend con base de datos real, cifrado de
   contraseñas (hash), envío real de correos y almacenamiento seguro de archivos. */
(function (global) {
  "use strict";

  var DB_KEY = "biosoft_db_v1";

  /* ---------------------------------------------------------------------
     MODO REAL (Firebase) — laboratorios clientes reales, con datos en
     Firestore accesibles desde cualquier dispositivo. El modo Demo (arriba)
     no cambia en absoluto: sigue siendo 100% localStorage.
     realCache espeja en memoria los datos del laboratorio actual mientras
     dura la sesión; se mantiene sincronizado con Firestore vía onSnapshot. */
  var MODE = "demo"; // "demo" | "real"
  var FB_TENANT_ID = null;
  var realCache = null;
  var realUnsubs = [];
  var realGen = 0; // ver comentario dentro de initRealtime()
  var onRealtimeChangeCb = null;

  /* Caso real que motivó esto: guardar Configuración del Laboratorio se
     quedaba en "Guardando…" PARA SIEMPRE, sin llegar siquiera a mostrar un
     error — ni el de éxito, ni el de fallo, ni el del límite de 8
     segundos agregado después. La causa: cuando un laboratorio nunca
     había subido un logo, tenant.logoDataUrl quedaba en `undefined`, y el
     SDK de Firestore lanza una excepción SÍNCRONA (no una promesa
     rechazada) apenas se le llama .set()/.update() con un campo en
     `undefined` en cualquier parte del objeto — "Unsupported field value:
     undefined". Esa excepción ocurría ANTES de que el código llegara a
     construir la promesa con límite de tiempo, así que ese límite nunca
     alcanzaba a protegerlo. limpiarUndefined() quita esos campos del
     objeto antes de escribir (con merge:true, omitir un campo es
     exactamente lo mismo que no tocarlo — nunca se quiso mandar
     "undefined" como valor real de nada). */
  function limpiarUndefined(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  /* Caso real que motivó esto: varios botones del superadmin (Diagnóstico de
     Acceso, Reparar Permisos Operativos, Reenviar Acceso, e incluso el
     INGRESO mismo) empezaron a fallar todos a la vez, en la misma pestaña,
     con el mensaje crudo del SDK "The client has already been terminated."
     (o, justo antes de eso, "failed-precondition" al intentar entrar). Las
     dos cosas son la MISMA causa: el laboratorio/superadmin tenía BIOsoft
     abierto en más de una pestaña/ventana a la vez, el almacenamiento sin
     conexión (IndexedDB) quedó en conflicto entre esas pestañas, y el SDK de
     Firestore —para evitar corromper los datos— apaga por completo el
     cliente de ESA pestaña; desde ese momento CUALQUIER operación en esa
     misma pestaña falla igual, sin importar qué botón se use, hasta que se
     cierren todas las demás pestañas de BIOsoft y se recargue. No es un bug
     de ningún botón en particular ni de las Reglas de Firestore (esas fallan
     con "permission-denied", un código totalmente distinto) — por eso se
     centraliza aquí el mensaje claro y accionable en vez de mostrar el texto
     técnico en inglés, que parecía un error de la aplicación. */
  function mensajeErrorFirestore(err) {
    var msg = (err && err.message) || String(err || "");
    if (err && err.code === "failed-precondition" || /already been terminated/i.test(msg)) {
      return "Parece que tienes BIOsoft abierto en otra pestaña o ventana del navegador, y eso está bloqueando esta acción. Cierra TODAS las demás pestañas de BIOsoft (o cierra el navegador por completo), abre una sola de nuevo e inténtalo otra vez.";
    }
    // "INTERNAL ASSERTION FAILED" (sin código auth/* ni permission-denied —
    // es un error interno del propio SDK, nada que ver con las Reglas de
    // Firestore) es la copia local de Firestore (IndexedDB, para el Modo
    // Offline) quedando corrupta en ESTE dispositivo/navegador en
    // particular — caso real reportado: pasaba justo después de que la
    // misma pestaña se hubiera cerrado/recargado sola varias veces seguidas
    // (ej. por quedarse sin memoria en un celular con señal débil). Cerrar
    // otras pestañas no alcanza a arreglar esto (a diferencia del caso de
    // arriba): hay que borrar los datos guardados de este sitio en el
    // navegador para que Firestore reconstruya esa copia local desde cero.
    // No es un problema de ningún otro laboratorio ni del servidor — queda
    // aislado a este dispositivo.
    if (/internal assertion failed/i.test(msg)) {
      return "Hubo un problema con los datos sin conexión guardados en ESTE navegador/celular (no afecta a nadie más). Para solucionarlo: borra los datos de navegación de bioauditoria.com (Configuración del navegador → Privacidad → Borrar datos de este sitio) y vuelve a entrar. Si no puedes borrarlos, prueba en modo incógnito/privado o en otro navegador.";
    }
    return msg || "Ocurrió un error inesperado.";
  }
  function fbColl(coll) {
    return global.BIO_FB.db.collection("tenants").doc(FB_TENANT_ID).collection(coll);
  }
  /* fbWrite/fbDelete/fbWriteTenant son "fire-and-forget" a propósito: ningún
     llamador (createOrder, createPatient, saveOrder, etc.) espera esta
     promesa, para que la pantalla responda al instante usando la copia
     local (realCache) sin depender de la latencia de red. El problema real
     que esto traía: si la escritura a Firestore fallaba de verdad (permiso
     denegado, dato inválido, etc.), antes solo quedaba un console.error que
     NADIE veía — el usuario seguía viendo el "creado" local como si nada,
     y el dato jamás llegaba al servidor. Se descubría muchísimo después,
     de la forma más confusa posible: recargando la página (o en otra
     sesión) el registro simplemente "no existía" — bug real reportado como
     una orden que un auxiliar acababa de crear y ya no encontraba. Ahora
     cualquier falla real de guardado avisa de inmediato con un toast, para
     poder reintentar ahí mismo en vez de descubrirlo horas después. */
  function avisarErrorGuardado(detalle) {
    if (global.BIO_UI && typeof global.BIO_UI.toast === "function") {
      global.BIO_UI.toast("No se pudo guardar en el servidor" + (detalle ? " (" + detalle + ")" : "") + ". Revisa tu conexión e inténtalo de nuevo — si el problema sigue, contacta a soporte.", "error");
    }
  }
  function fbWrite(coll, id, data) {
    if (MODE !== "real") return;
    fbColl(coll).doc(id).set(limpiarUndefined(data)).catch(function (e) {
      console.error("BIOsoft Firestore write error (" + coll + "/" + id + "):", e);
      avisarErrorGuardado(coll);
    });
  }
  /* Versión "confirmada" de fbWrite, para el puñado de llamadores que sí
     necesitan saber que el dato quedó guardado de verdad en el servidor
     antes de seguir (ej. publicarResultadoPublico/el relleno masivo de
     Página Web: si no esperan esto, el canal "Página Web" de la orden podía
     quedarse solo en el caché local y nunca llegar a Firestore con
     conexión mala — al cerrar la pestaña esa escritura en vuelo se perdía
     sin ningún aviso, y la orden se veía "sin publicar" otra vez en el
     siguiente intento, aunque el resultado en sí ya estuviera público).
     Lleva el mismo límite de 15s que el resto de las escrituras críticas de
     esta pantalla, para no quedarse colgada tampoco. */
  function fbWriteConfirmado(coll, id, data, ms) {
    if (MODE !== "real") return Promise.resolve();
    return conLimiteDeTiempo(function () {
      return fbColl(coll).doc(id).set(limpiarUndefined(data));
    }, ms || 15000);
  }
  function fbDelete(coll, id) {
    if (MODE !== "real") return;
    fbColl(coll).doc(id).delete().catch(function (e) {
      console.error("BIOsoft Firestore delete error (" + coll + "/" + id + "):", e);
      avisarErrorGuardado(coll);
    });
  }
  function fbWriteTenant(tenant) {
    if (MODE !== "real") return;
    global.BIO_FB.db.collection("tenants").doc(tenant.id).set(limpiarUndefined(tenant)).catch(function (e) {
      console.error("BIOsoft Firestore write error (tenant):", e);
      avisarErrorGuardado("laboratorio");
    });
  }
  /* Escribe SOLO los campos de patch (merge), en vez de reemplazar el
     documento completo. Evita que una foto en memoria desactualizada del
     tenant (tomada antes de un cambio concurrente en otra sesión/pestaña)
     borre por accidente datos que ya estaban guardados en Firestore. */
  function fbUpdateTenant(tenantId, patch) {
    if (MODE !== "real") return Promise.resolve();
    return global.BIO_FB.db.collection("tenants").doc(tenantId).set(limpiarUndefined(patch), { merge: true }).catch(function (e) {
      console.error("BIOsoft Firestore update error (tenant):", e);
      throw e;
    });
  }

  function onRealtimeChange(cb) { onRealtimeChangeCb = cb; }

  /* Se llama justo después de un login real exitoso. Devuelve una promesa que
     resuelve cuando realCache ya tiene los datos iniciales del laboratorio
     (para que el primer render no encuentre datos vacíos). */
  function initRealtime(tenantId) {
    // Si ya había listeners activos de un intento anterior (ej. el
    // administrador reintentó "Ingresar" después de que el aviso de "la
    // conexión está tardando demasiado" reactivara el botón, mientras el
    // primer intento seguía resolviendo en segundo plano con mala señal)
    // hay que cerrarlos ANTES de abrir los nuevos. Sin esto, quedaban DOS
    // juegos de listeners activos sobre las mismas ~25 colecciones a la
    // vez: cada documento que Firestore entregaba como "added" en el
    // segundo juego YA había llegado con el primero, así que cada
    // paciente/orden/etc. terminaba duplicado en pantalla (bug real
    // reportado: "varios clientes... sale doble"). stopRealtime() no sirve
    // aquí tal cual porque también apaga MODE a "demo" — se repite solo la
    // parte de cerrar los unsubs.
    realUnsubs.forEach(function (u) { try { u(); } catch (e) {} });
    realUnsubs = [];
    // u() de arriba deja de pedir snapshots NUEVOS, pero no cancela un
    // evento que el SDK de Firestore ya haya puesto en la cola de
    // microtareas justo antes de llamar unsub() (ventana de carrera real,
    // milisegundos). Sin este contador, ese evento "fantasma" del intento
    // VIEJO podía llegar a ejecutarse después de que las líneas de abajo
    // ya reiniciaron realCache para el intento NUEVO — escribiendo en el
    // arreglo nuevo una copia extra de un documento que el intento nuevo
    // también estaba a punto de insertar (mismo id, dos posiciones). Eso
    // fue la causa raíz de un bug real reportado: verificarYCorregir...
    // (más abajo) veía esa orden "duplicada" en memoria y, creyendo que
    // eran 2 órdenes de 2 pacientes distintas, le cambiaba el número a la
    // única orden real que había — ya entregada/impresa. Cada llamada a
    // initRealtime() sube realGen; cualquier evento que llegue de un
    // intento anterior (miGen distinto al realGen actual) se descarta sin
    // tocar nada.
    realGen++;
    var miGen = realGen;
    MODE = "real";
    FB_TENANT_ID = tenantId;
    realCache = emptyDB();
    var db = global.BIO_FB.db;

    function attach(coll, arrKey, isMap) {
      // Caso real que motivó el .catch() de abajo: al agregar una colección
      // nueva (ej. convenioPagos) hay que pegar la regla nueva de
      // firestore.rules A MANO en la consola de Firebase — el push a git
      // NUNCA la despliega sola. Si ese paso manual se olvida, esta
      // colección responde "permission-denied" y, antes de ese cambio,
      // Promise.all(...) de más abajo rechazaba COMPLETO: como
      // initRealtime() es lo primero que corre justo después de
      // loginReal(), eso tumbaba el ingreso de TODO usuario real del
      // laboratorio (no solo de quien tocó esa función), aunque su correo y
      // contraseña fueran perfectamente correctos. Ahora una sola colección
      // con reglas desactualizadas queda vacía en memoria (se recupera sola
      // en cuanto se publique la regla, con el siguiente cambio en vivo) en
      // vez de bloquear el inicio de sesión de nadie.
      //
      // Antes esto hacía un fbColl(coll).get() (una lectura completa de la
      // colección) y LUEGO, aparte, un onSnapshot() — cuyo primer evento
      // vuelve a traer exactamente los mismos documentos otra vez. Eso
      // duplicaba la lectura y el procesamiento de CADA una de las ~25
      // colecciones de este Promise.all en TODO inicio de sesión real, y
      // era la causa más probable de que a un laboratorio con varios años
      // de historial (muchas órdenes/auditLog) le tomara varios segundos
      // entrar. onSnapshot() ya entrega el estado completo en su primer
      // evento (cada documento llega como "added"), así que basta con
      // resolver esta promesa ahí mismo — sin perder nada, con la mitad de
      // las lecturas.
      return new Promise(function (resolve) {
        var resuelto = false;
        function terminar() { if (!resuelto) { resuelto = true; resolve(); } }
        var unsub = fbColl(coll).onSnapshot(function (snap) {
          if (miGen !== realGen) return; // evento tardío de un intento de login ya reemplazado (ver comentario en initRealtime)
          // Set de ids YA presentes en realCache[arrKey] en este instante
          // — se arma UNA vez por evento (no por cada "added"), y solo si
          // de verdad hace falta (la mayoría de los eventos en vivo son
          // "modified" de un registro ya existente, donde nunca se
          // necesita). Existe para distinguir un "added" genuinamente
          // nuevo (push() directo, O(1)) de uno que es el ECO del propio
          // guardado optimista local: createPatient/createOrder/etc. (ver
          // loadDB()/saveDB()) insertan el registro en realCache DE UNA,
          // antes incluso de que fbWrite() confirme la escritura en
          // Firestore — así que, un instante después, este mismo listener
          // reporta esa misma escritura como "added" (Firestore no sabe
          // que ya la insertamos nosotros localmente) y, sin este
          // control, quedaba insertada una SEGUNDA vez. Bug real
          // reportado: "se crea un paciente y se duplica", "después de
          // imprimir sticker se duplica" (el sticker se imprime justo
          // después de crear la orden). Se arma a partir del estado REAL
          // de realCache (no de un contador aparte) para que SIEMPRE
          // detecte el eco, sin importar qué función haya hecho el
          // guardado optimista. No es un findIndex() antes de CADA push
          // (eso sí sería O(n²) en una carga inicial de miles de
          // documentos, el mismo problema ya resuelto antes): se arma una
          // sola vez por evento, con el arreglo tal como está en ESE
          // momento — en la carga inicial arranca vacío, así que sigue
          // siendo O(n) en total.
          var idsExistentes = null;
          snap.docChanges().forEach(function (change) {
            if (change.type === "removed") { removeDoc(change.doc.id); return; }
            if (change.type === "added") {
              if (isMap) { realCache[arrKey][change.doc.id] = change.doc.data(); return; }
              if (!idsExistentes) idsExistentes = new Set(realCache[arrKey].map(function (x) { return x.id; }));
              if (idsExistentes.has(change.doc.id)) { pushDoc(change.doc); return; } // eco de un guardado ya insertado -> actualizar, no duplicar
              idsExistentes.add(change.doc.id);
              realCache[arrKey].push(change.doc.data());
              return;
            }
            pushDoc(change.doc);
          });
          terminar();
          if (onRealtimeChangeCb) onRealtimeChangeCb();
        }, function (err) {
          console.warn("BIOsoft: no se pudo cargar/sincronizar la colección '" + coll + "' (" + (err && err.code) + "). Se continúa sin bloquear el ingreso; probablemente falta publicar la regla de Firestore correspondiente en la consola de Firebase.", err);
          terminar();
        });
        realUnsubs.push(unsub);
      });
      function pushDoc(doc) {
        var data = doc.data();
        if (isMap) { realCache[arrKey][doc.id] = data; return; }
        var idx = realCache[arrKey].findIndex(function (x) { return x.id === doc.id; });
        if (idx >= 0) realCache[arrKey][idx] = data; else realCache[arrKey].push(data);
      }
      function removeDoc(id) {
        if (isMap) { delete realCache[arrKey][id]; return; }
        realCache[arrKey] = realCache[arrKey].filter(function (x) { return x.id !== id; });
      }
    }

    // A diferencia de attach() (colecciones secundarias, de arriba: SÍ
    // pueden quedar vacías sin tumbar el ingreso de nadie), el documento
    // del laboratorio es indispensable para que la app funcione — por eso
    // esta sí rechaza (a diferencia de attach()) con un mensaje propio y
    // accionable en vez de dejar pasar el código crudo tal cual hasta
    // mapFirebaseError() en auth.js. Mismo onSnapshot-único que attach(),
    // en vez de un get() + onSnapshot() por separado, para no duplicar la
    // lectura de este documento en cada inicio de sesión.
    var tenantPromise = new Promise(function (resolve, reject) {
      var resuelto = false;
      var unsub = db.collection("tenants").doc(tenantId).onSnapshot(function (doc) {
        if (miGen !== realGen) return; // evento tardío de un intento de login ya reemplazado
        if (doc.exists) realCache.tenants[tenantId] = doc.data();
        if (!resuelto) { resuelto = true; resolve(); }
        if (onRealtimeChangeCb) onRealtimeChangeCb();
      }, function (err) {
        console.error("BIOsoft: no se pudo cargar el laboratorio (tenants/" + tenantId + ") ->", err && err.code, err && err.message);
        if (!resuelto) {
          resuelto = true;
          reject(new Error("No se pudo cargar la información de tu laboratorio (código: " + ((err && err.code) || "desconocido") + "). Esto casi siempre significa que las Reglas de Seguridad de Firestore no están publicadas o están desactualizadas en el proyecto — contacta a soporte de BIOsoft con este mensaje."));
        }
      });
      realUnsubs.push(unsub);
    });

    // Solo "tenants" y "users" bloquean el login (son lo mínimo que
    // loginReal() necesita para armar la sesión: encontrar al usuario real
    // por su uid y revisar si el laboratorio está suspendido). Las demás
    // ~23 colecciones (pacientes, órdenes, historial, inventario, etc.) YA
    // NO se esperan aquí — antes initRealtime() entero (este Promise.all
    // con las 25 colecciones) era lo que tenía al usuario viendo
    // "Ingresando…" hasta que TODO el laboratorio terminara de cargar,
    // lo cual en uno con mucho historial podía tardar varios segundos de
    // más. Como la pantalla ya se vuelve a pintar sola en cuanto llega
    // cada colección (ver BIO_STORE.onRealtimeChange en router.js), con
    // tener el laboratorio y los usuarios basta para dejar entrar — el
    // resto de los datos termina de aparecer solo, un instante después,
    // sin tener al usuario esperando por algo que ni siquiera necesita ver
    // todavía (ej. el historial completo de auditoría).
    return Promise.all([tenantPromise, attach("users", "users", false)]).then(function () {
      [
        "patients", "qcControles", "qcLecturas", "preciosExamenes",
        "examenesPersonalizados", "cotizaciones", "reglasRemarketing", "remarketingContactos",
        "insumos", "recetasReactivos", "kardexInventario", "consentimientos", "examenesReferencia",
        // Estas 5 colecciones se escriben con fbWrite/fbDelete desde hace
        // tiempo (convenios, RIPS y facturas generadas) pero nunca se habían
        // agregado aquí — sin esto, en modo real (producción) desaparecían
        // de la pantalla apenas se recargaba la página o se volvía a iniciar
        // sesión (seguían existiendo en Firestore, solo dejaban de cargarse
        // de vuelta a memoria). paquetesExamenes se agrega ya de una vez
        // junto con las demás para no repetir el mismo olvido.
        "convenios", "convenioPrecios", "ripsGenerados", "facturasGeneradas", "paquetesExamenes",
        "medicosRemitentes", "medicoTarifasExamen", "convenioPagos", "cajaTurnos",
        "cuentasContables", "asientosContables"
      ].forEach(function (coll) { attach(coll, coll, false); });
      // "orders" se trata aparte (en vez de ir dentro del forEach de arriba)
      // para poder enganchar, apenas llegue su primer snapshot, la revisión
      // automática de números de orden duplicados (ver
      // verificarYCorregirNumerosOrdenDuplicados más abajo) — nunca bloquea
      // el inicio de sesión ni nada más: corre sola, en segundo plano, una
      // vez que las órdenes de verdad ya están en memoria.
      attach("orders", "orders", false).then(function () {
        try { verificarYCorregirNumerosOrdenDuplicados(tenantId); } catch (e) { console.warn("BIOsoft: no se pudo revisar números de orden duplicados ->", e); }
      });
      return realCache;
    });
  }

  /* Espejo en memoria MUY reducido para el "Portal de Aliado" (usuario de
     solo consulta de un convenio/empresa aliada — ver PERMISOS_EXTRA... no,
     ver rol "aliado" en catalog.js/router.js). A diferencia de
     initRealtime(), que sincroniza TODAS las colecciones del laboratorio
     (porque cualquier otro rol de la app filtra lo que ve solo del lado del
     cliente, con el mismo acceso de Firestore de fondo), un aliado NUNCA
     debe poder leer pacientes, otras órdenes, usuarios, inventario, etc. —
     por eso aquí solo se suscribe al documento del tenant (para el
     encabezado con nombre/logo) y a las órdenes filtradas por su propio
     convenioId, con una consulta con where() que coincide exactamente con lo
     que permiten las reglas de Firestore (ver esAliado()/esAliadoDelConvenio
     en firestore.rules). Los datos del paciente que necesita el PDF de
     resultado van tomados del snapshot que ya viaja dentro de cada orden
     (order.pacienteSnap), nunca de la colección patients. */
  function initRealtimePortalAliado(tenantId, convenioId) {
    // Mismo riesgo que initRealtime() (ver su comentario): cerrar
    // cualquier listener de un intento anterior antes de abrir uno nuevo,
    // para que nunca queden dos juegos activos a la vez duplicando cada
    // documento recibido.
    realUnsubs.forEach(function (u) { try { u(); } catch (e) {} });
    realUnsubs = [];
    // Mismo contador de generación que initRealtime() (ver su comentario):
    // descarta cualquier evento tardío de un intento de login anterior que
    // ya haya sido reemplazado por este.
    realGen++;
    var miGen = realGen;
    MODE = "real";
    FB_TENANT_ID = tenantId;
    realCache = emptyDB();
    var db = global.BIO_FB.db;

    // Mismo riesgo y mismo arreglo que en initRealtime() más arriba (ver su
    // comentario): sin el reject() de abajo, un fallo al leer el documento
    // del laboratorio (ej. "permission-denied") tumbaba TODO el ingreso del
    // aliado con el error crudo de Firestore; y usar un solo onSnapshot()
    // en vez de get() + onSnapshot() por separado evita duplicar la lectura
    // del documento y de las órdenes en cada inicio de sesión.
    var tenantPromise = new Promise(function (resolve, reject) {
      var resuelto = false;
      var unsub = db.collection("tenants").doc(tenantId).onSnapshot(function (doc) {
        if (miGen !== realGen) return;
        if (doc.exists) realCache.tenants[tenantId] = doc.data();
        if (!resuelto) { resuelto = true; resolve(); }
        if (onRealtimeChangeCb) onRealtimeChangeCb();
      }, function (err) {
        console.error("BIOsoft: no se pudo cargar el laboratorio (tenants/" + tenantId + ") ->", err && err.code, err && err.message);
        if (!resuelto) {
          resuelto = true;
          reject(new Error("No se pudo cargar la información de tu laboratorio (código: " + ((err && err.code) || "desconocido") + "). Esto casi siempre significa que las Reglas de Seguridad de Firestore no están publicadas o están desactualizadas en el proyecto — contacta a soporte de BIOsoft con este mensaje."));
        }
      });
      realUnsubs.push(unsub);
    });

    var ordersQuery = fbColl("orders").where("convenioId", "==", convenioId);
    var ordersPromise = new Promise(function (resolve) {
      var resuelto = false;
      var unsub = ordersQuery.onSnapshot(function (snap) {
        if (miGen !== realGen) return;
        snap.docChanges().forEach(function (change) {
          if (change.type === "removed") { realCache.orders = realCache.orders.filter(function (x) { return x.id !== change.doc.id; }); return; }
          var idx = realCache.orders.findIndex(function (x) { return x.id === change.doc.id; });
          if (idx >= 0) realCache.orders[idx] = change.doc.data(); else realCache.orders.push(change.doc.data());
        });
        if (!resuelto) { resuelto = true; resolve(); }
        if (onRealtimeChangeCb) onRealtimeChangeCb();
      }, function (err) {
        console.warn("BIOsoft: no se pudo cargar/sincronizar las órdenes del convenio (" + (err && err.code) + ").", err);
        if (!resuelto) { resuelto = true; resolve(); }
      });
      realUnsubs.push(unsub);
    });

    return Promise.all([tenantPromise, ordersPromise]).then(function () { return realCache; });
  }

  function stopRealtime() {
    realUnsubs.forEach(function (u) { try { u(); } catch (e) {} });
    realUnsubs = [];
    MODE = "demo";
    FB_TENANT_ID = null;
    realCache = null;
  }

  /* Crea un laboratorio real nuevo (o un usuario nuevo dentro de uno ya
     existente) con su propia cuenta de Firebase Authentication. Usa una
     instancia secundaria de Firebase para no afectar la sesión de quien
     está creando la cuenta (superadmin o el admin del laboratorio). */
  function provisionRealAccount(opts) {
    var secondary = global.BIO_FB.secondaryAuth();
    return secondary.auth.createUserWithEmailAndPassword(opts.userData.username, opts.userData.password)
      .then(function (cred) {
        var newUid = cred.user.uid;
        var tenantId = opts.tenantId;
        var tenant = null;
        if (!tenantId) {
          tenantId = uid("lab");
          tenant = Object.assign({
            id: tenantId, nivel: 1, colorPrimario: "#f97316", colorSecundario: "#2e1065", logoDataUrl: "",
            claveAdmin: "ADMIN" + Math.floor(1000 + Math.random() * 9000), creadoEn: nowISO(),
            // Contadores denormalizados (ver su comentario junto a
            // incrementarContadorTenant más abajo) — un laboratorio nuevo
            // arranca con su primer usuario (el admin que se está creando
            // en esta misma llamada) y cero pacientes/órdenes todavía.
            contadorUsuarios: 1, contadorPacientes: 0, contadorOrdenes: 0
          }, opts.tenantData, { id: tenantId });
        }
        var userObj = Object.assign({ activo: true, secciones: [], creadoEn: nowISO() }, opts.userData, { id: newUid, tenantId: tenantId });
        delete userObj.password;
        return secondary.db.collection("userProfiles").doc(newUid).set({ tenantId: tenantId, rol: userObj.rol })
          .then(function () { if (tenant) return secondary.db.collection("tenants").doc(tenantId).set(tenant); })
          .then(function () { return secondary.db.collection("tenants").doc(tenantId).collection("users").doc(newUid).set(userObj); })
          .then(function () {
            // Si NO es un laboratorio nuevo (tenant sigue null aquí), es un
            // usuario agregado a uno ya existente — ese laboratorio ya
            // tiene su contadorUsuarios de antes (o se migra solo la
            // próxima vez que alguien visite "Laboratorios Cliente", ver
            // tenantsListGlobalConConteos), así que solo hace falta
            // sumarle 1, nunca reemplazarlo.
            if (!tenant) return secondary.db.collection("tenants").doc(tenantId).set({ contadorUsuarios: firebase.firestore.FieldValue.increment(1) }, { merge: true });
          })
          .then(function () {
            var detalle = tenant ? "Se creó el laboratorio cliente " + tenant.nombre + "." : "Se creó el usuario " + userObj.nombre + ".";
            var entry = { id: uid("log"), tenantId: tenantId, fecha: nowISO(), usuario: "Soporte BIOsoft", rol: "superadmin", accion: tenant ? "CREATE_TENANT" : "CREATE_USER", entidad: tenant ? "laboratorio" : "usuario", entidadId: tenant ? tenantId : newUid, detalle: detalle };
            return secondary.db.collection("tenants").doc(tenantId).collection("auditLog").doc(entry.id).set(entry);
          })
          .then(function () {
            secondary.cleanup();
            if (tenant) invalidarCacheTenantsGlobal();
            return { tenant: tenant, user: userObj, tenantId: tenantId };
          });
      })
      .catch(function (err) { secondary.cleanup(); throw err; });
  }

  // Bug real reportado: un laboratorio al que el superadmin acababa de
  // REACTIVAR (quitarle "suspendido") seguía sin poder ingresar — el
  // mensaje de "acceso suspendido por pago pendiente" le seguía saliendo.
  // Causa: la revisión de suspensión al iniciar sesión leía
  // tenant.suspendido desde realCache, que initRealtime() llena con el
  // PRIMER snapshot que entregue el listener — y con el Modo Offline
  // activo (ver enablePersistence en firebase-config.js), ese primer
  // snapshot puede venir de la copia local en IndexedDB de ESE
  // dispositivo, no necesariamente ya actualizada con lo que el
  // superadmin acaba de guardar en el servidor. Esta función fuerza una
  // lectura directa AL SERVIDOR (source: "server", ignora la copia local)
  // SOLO para esta decisión puntual — vale la pena el medio segundo extra
  // de ida y vuelta porque dejar a alguien afuera (o adentro) por una
  // copia local desactualizada es mucho peor. Si de verdad no hay
  // conexión, no bloquea el ingreso por un problema de red (initRealtime()
  // ya tiene su propio manejo de conexión degradada) — se asume "no
  // suspendido" y se deja continuar.
  function verificarSuspensionEnServidor(tenantId) {
    return global.BIO_FB.db.collection("tenants").doc(tenantId).get({ source: "server" }).then(function (doc) {
      return !!(doc.exists && doc.data().suspendido);
    }).catch(function () { return false; });
  }

  /* Autentica un correo/contraseña de laboratorio real y ubica su perfil
     (a qué tenant pertenece). No toca el login Demo en absoluto. */
  function loginReal(email, password) {
    // Sin este guardia, con Firebase todavía sin cargar (SDK bloqueado por
    // una extensión, script lento, sin internet) esta línea lanzaba una
    // excepción SÍNCRONA ("Cannot read properties of undefined") al
    // intentar leer global.BIO_FB.auth — eso se escapaba de la Promesa por
    // completo y dejaba el botón "Ingresando…" del formulario de login
    // congelado para siempre, sin ningún mensaje de error (ver el try/catch
    // de login() en auth.js, que ahora también cubre este caso como
    // segunda red de seguridad). Mismo patrón que firebaseDisponible() usa
    // en las funciones del CRM, más abajo en este archivo.
    if (!global.BIO_FB) return Promise.reject(new Error("No se pudo conectar con el servidor. Verifica tu conexión a internet o si alguna extensión del navegador está bloqueando el acceso."));
    return global.BIO_FB.auth.signInWithEmailAndPassword(email, password).then(function (cred) {
      var uidAuth = cred.user.uid;
      return global.BIO_FB.db.collection("userProfiles").doc(uidAuth).get().then(function (doc) {
        // Estos dos casos (perfil o usuario faltante) significan que la
        // cuenta de Firebase Auth existe y la contraseña es correcta —
        // por eso llega hasta aquí — pero su registro en Firestore está
        // incompleto o se perdió (ej. se borró el usuario del laboratorio
        // sin borrar también su cuenta de acceso). Se reportan con un
        // mensaje específico en vez del genérico "Usuario no encontrado o
        // inactivo.", para que soporte sepa exactamente qué falta arreglar.
        if (!doc.exists) throw new Error("Tu cuenta de acceso existe pero no está asociada a ningún laboratorio en el sistema. Contacta a soporte de BIOsoft para que revisen tu perfil.");
        var perfil = doc.data();
        if (perfil.rol === "superadmin") {
          MODE = "real"; // habilita fbWrite/onSnapshot para el CRM sin tenant asociado
          return { id: uidAuth, username: email, nombre: perfil.nombre || "Soporte BIOsoft", rol: "superadmin", tenantId: null, secciones: [] };
        }
        // Se revisa la suspensión AQUÍ, con una lectura forzada al servidor
        // (ver verificarSuspensionEnServidor arriba), ANTES de arrancar
        // initRealtime()/initRealtimePortalAliado() — nunca después, para
        // no dejar pasar a nadie basándose en una copia local que todavía
        // no se enteró de la reactivación.
        return verificarSuspensionEnServidor(perfil.tenantId).then(function (suspendido) {
          if (suspendido) throw new Error("El acceso de tu laboratorio está suspendido por pago pendiente. Escríbenos por WhatsApp para reactivarlo.");
          // Un aliado (usuario de solo consulta de un convenio/empresa) nunca
          // pasa por initRealtime(): esa función sincroniza todas las
          // colecciones del laboratorio, y las reglas de Firestore ya NO se
          // lo permiten a este rol a propósito (ver esDeEsteLab() en
          // firestore.rules). Se lee su propio documento de usuario (permitido
          // por regla, es lectura de su propio id) para saber a qué convenio
          // quedó asignado, y de ahí se arma un espejo mínimo con
          // initRealtimePortalAliado().
          if (perfil.rol === "aliado") {
            return global.BIO_FB.db.collection("tenants").doc(perfil.tenantId).collection("users").doc(uidAuth).get().then(function (userDoc) {
              if (!userDoc.exists) throw new Error("Tu cuenta de acceso existe pero no aparece como usuario de tu laboratorio en el sistema. Contacta a soporte de BIOsoft para que reparen tu perfil.");
              var aliadoUser = userDoc.data();
              return initRealtimePortalAliado(perfil.tenantId, aliadoUser.convenioId).then(function () { return aliadoUser; });
            });
          }
          return initRealtime(perfil.tenantId).then(function () {
            var user = realCache.users.filter(function (u) { return u.id === uidAuth; })[0];
            if (user) return user;
            // Antes de rechazar a un usuario como "no existe", se revisa
            // DIRECTO al servidor — igual que verificarSuspensionEnServidor
            // más arriba, por el mismo riesgo: attach()/onSnapshot() (ver
            // initRealtime) resuelve con el PRIMER snapshot que entregue,
            // que con el Modo Offline activo (enablePersistence, ver
            // firebase-config.js) puede venir de la copia local en
            // IndexedDB de ESE dispositivo — una copia de la colección
            // "users" guardada ANTES de que el administrador creara a este
            // usuario (ej. el mismo computador de recepción ya se había
            // usado para entrar antes de hoy). Bug real reportado: un
            // usuario recién creado "correctamente" desde Usuarios del
            // Laboratorio no podía ingresar, con el mensaje de "no aparece
            // como usuario de tu laboratorio" — el usuario sí existía en el
            // servidor, solo que este navegador todavía no se había
            // enterado.
            return global.BIO_FB.db.collection("tenants").doc(perfil.tenantId).collection("users").doc(uidAuth).get({ source: "server" }).then(function (doc) {
              if (!doc.exists) throw new Error("Tu cuenta de acceso existe pero no aparece como usuario de tu laboratorio en el sistema. Contacta a soporte de BIOsoft para que reparen tu perfil.");
              var userData = doc.data();
              var idx = realCache.users.findIndex(function (u) { return u.id === uidAuth; });
              if (idx >= 0) realCache.users[idx] = userData; else realCache.users.push(userData);
              return userData;
            }, function () {
              throw new Error("Tu cuenta de acceso existe pero no aparece como usuario de tu laboratorio en el sistema. Contacta a soporte de BIOsoft para que reparen tu perfil.");
            });
          });
        });
      });
    });
  }
  function logoutReal() {
    if (MODE === "real") { global.BIO_FB.auth.signOut().catch(function () {}); }
    stopRealtime();
  }

  // -----------------------------------------------------------------------
  // CRM (leads y clientes de BIOsoft) — colección Firestore independiente,
  // solo accesible por el superadmin real. No pasa por el "espejo" de
  // tenant: cada función habla directo con Firestore y devuelve Promesas.
  // -----------------------------------------------------------------------
  // Firebase puede no estar disponible (SDK bloqueado, sin internet, etc.).
  // Estas funciones nunca deben lanzar de forma síncrona: siempre devuelven
  // una promesa rechazada (o un unsubscribe vacío) para que el .catch() del
  // llamador pueda mostrar un mensaje amigable en vez de tronar la vista.
  function firebaseDisponible() { return !!global.BIO_FB; }
  function errorFirebaseNoDisponible() { return new Error("No se pudo conectar con el servidor. Verifica tu conexión a internet."); }

  // Firestore puede dejar una promesa pendiente PARA SIEMPRE si la conexión
  // está mala a mitad de camino (no falla, no avisa nada: simplemente nunca
  // resuelve) — mismo problema real ya resuelto puntualmente para "Guardar
  // Configuración"/Diagnóstico de Acceso en views-admin.js (ver su propio
  // conLimiteDeTiempo ahí), aplicado aquí de forma genérica para las
  // pantallas de superadmin que SÍ pueden quedarse pegadas en "Cargando…"
  // para siempre sin ningún aviso (bug real reportado: "Clientes (CRM)" y
  // "Laboratorios Cliente" se quedaban cargando sin fin, indistinguible de
  // un bug real). Solo limita la ESPERA (no cancela la operación real, que
  // Firestore puede seguir intentando sola de fondo) a 15 segundos — más
  // que los 8s del otro helper porque estas pantallas sí pueden bajar
  // miles de documentos en una conexión lenta mas no muerta, y no se quiere
  // avisar "tardó mucho" cuando en realidad solo iba a tardar un poco más.
  // Recibe la promesa ya empezada o, mejor, una función que la arranca
  // (así un error SÍNCRONO al armar la consulta también se atrapa aquí en
  // vez de tronar el script a mitad de camino con la vista pegada).
  function conLimiteDeTiempo(promesaOFuncion, ms) {
    var promesa;
    try {
      promesa = typeof promesaOFuncion === "function" ? promesaOFuncion() : promesaOFuncion;
    } catch (err) {
      return Promise.reject(err);
    }
    var yaTermino = false;
    promesa.then(function () { yaTermino = true; }, function () { yaTermino = true; });
    return Promise.race([
      promesa,
      new Promise(function (resolve, reject) {
        setTimeout(function () {
          if (!yaTermino) reject(new Error("Esto está tardando más de lo normal — revisa tu conexión a internet e inténtalo de nuevo."));
        }, ms || 15000);
      })
    ]);
  }

  function crmColl() { return global.BIO_FB.db.collection("crmClientes"); }

  // crmList() en vuelo (si varias pantallas de superadmin -CRM, Campañas-
  // la piden casi al mismo tiempo, o si quedaron varios listeners
  // acumulados de antes de este ajuste, todas comparten la MISMA lectura
  // en vez de disparar una consulta a Firestore por cada una).
  var crmListEnVuelo = null;
  function crmList() {
    if (!firebaseDisponible()) return Promise.reject(errorFirebaseNoDisponible());
    if (crmListEnVuelo) return crmListEnVuelo;
    crmListEnVuelo = crmColl().get().then(function (snap) {
      var out = [];
      snap.forEach(function (doc) { out.push(doc.data()); });
      out.sort(function (a, b) { return (b.creadoEn || "").localeCompare(a.creadoEn || ""); });
      return out;
    }).finally(function () { crmListEnVuelo = null; });
    return crmListEnVuelo;
  }
  // Se registra también en realUnsubs (el mismo arreglo que usa
  // initRealtime() para las colecciones de un laboratorio) para que
  // stopRealtime()/logoutReal() lo cierre solo al salir — antes quedaba
  // vivo para siempre en la pestaña, aunque el superadmin cerrara sesión:
  // cada cambio en crmClientes seguía intentando notificar a un listener
  // sin sesión válida, y la consola se llenaba de "Missing or insufficient
  // permissions" en cada intento de inicio de sesión posterior en la misma
  // pestaña (ruido que complicaba diagnosticar fallos de acceso reales).
  // Antes, cada vez que una pantalla de superadmin (CRM, Campañas) volvía
  // a montarse llamaba a crmWatch() de nuevo, y como la pantalla NUNCA
  // cerraba la conexión anterior, quedaban N conexiones en tiempo real
  // abiertas para siempre en la misma pestaña, cada una disparando su
  // propia recarga completa ante cualquier cambio en crmClientes. Ahora
  // se guarda la última conexión activa a nivel de módulo: si se vuelve a
  // llamar, la anterior se cierra primero, así que solo puede haber UNA
  // activa a la vez sin importar cuántas veces se visite la pantalla. El
  // aviso de cambio además se agrupa (debounce) para que una ráfaga de
  // cambios casi simultáneos dispare una sola recarga, no una por cada uno.
  var crmWatchUnsub = null, crmWatchDebounce = null;
  function crmWatch(onChange) {
    if (!firebaseDisponible()) return function () {};
    if (crmWatchUnsub) { try { crmWatchUnsub(); } catch (e) {} }
    var unsub = crmColl().onSnapshot(function () {
      if (crmWatchDebounce) clearTimeout(crmWatchDebounce);
      crmWatchDebounce = setTimeout(function () { crmWatchDebounce = null; onChange(); }, 1200);
    }, function (err) { console.error("BIOsoft CRM listener error:", err); });
    crmWatchUnsub = unsub;
    realUnsubs.push(unsub);
    return unsub;
  }
  /* forzarId (opcional): el formulario público de activación (activar.js) lo
     usa con un id determinístico a partir del correo del contacto, para que
     reenviar el mismo formulario dos veces (doble clic, reintento tras un
     error de red, etc.) no deje leads duplicados en el CRM — la segunda
     escritura cae sobre el MISMO documento, y como firestore.rules exige
     esSuperadmin() para "update" (solo permite "create" público), Firestore
     la rechaza sola y el .catch() de quien llama ya la ignora en silencio,
     sin necesidad de leer primero si el lead ya existe (algo que el
     formulario público no puede hacer: no tiene permiso de lectura). */
  function crmCreate(data, forzarId) {
    if (!firebaseDisponible()) return Promise.reject(errorFirebaseNoDisponible());
    var id = forzarId || uid("crm");
    var doc = Object.assign({ estado: "nuevo", creadoEn: nowISO() }, data, { id: id });
    return crmColl().doc(id).set(doc).then(function () { return doc; });
  }
  function crmUpdate(id, patch) {
    if (!firebaseDisponible()) return Promise.reject(errorFirebaseNoDisponible());
    return crmColl().doc(id).update(patch);
  }
  function crmDelete(id) {
    if (!firebaseDisponible()) return Promise.reject(errorFirebaseNoDisponible());
    return crmColl().doc(id).delete();
  }

  // -----------------------------------------------------------------------
  // Analítica propia de visitantes de la landing/activación (ver
  // js/landing-tracker.js), para el panel de superadmin "Rendimiento de
  // Campañas" — colección independiente, solo lectura para el superadmin
  // (la escritura la hace cualquier visitante sin sesión, directo desde
  // el navegador — ver firestore.rules -> landingVisitantes). Se trae
  // ordenado por última actividad y con un límite generoso, para no
  // cargar la colección completa indefinidamente a medida que crece.
  // -----------------------------------------------------------------------
  function visitantesLandingColl() { return global.BIO_FB.db.collection("landingVisitantes"); }
  var visitantesLandingListEnVuelo = null;
  function visitantesLandingList() {
    if (!firebaseDisponible()) return Promise.reject(errorFirebaseNoDisponible());
    if (visitantesLandingListEnVuelo) return visitantesLandingListEnVuelo;
    visitantesLandingListEnVuelo = visitantesLandingColl().orderBy("lastSeen", "desc").limit(1000).get().then(function (snap) {
      var out = [];
      snap.forEach(function (doc) { out.push(Object.assign({ id: doc.id }, doc.data())); });
      return out;
    }).finally(function () { visitantesLandingListEnVuelo = null; });
    return visitantesLandingListEnVuelo;
  }
  // Mismo criterio que crmWatch(): se registra en realUnsubs para que
  // stopRealtime()/logoutReal() lo cierre solo al salir del panel, y además
  // cierra sola cualquier conexión anterior (evita acumular una por cada
  // visita a "Rendimiento de Campañas") y agrupa los avisos de cambio.
  var visitantesLandingWatchUnsub = null, visitantesLandingWatchDebounce = null;
  function visitantesLandingWatch(onChange) {
    if (!firebaseDisponible()) return function () {};
    if (visitantesLandingWatchUnsub) { try { visitantesLandingWatchUnsub(); } catch (e) {} }
    var unsub = visitantesLandingColl().orderBy("lastSeen", "desc").limit(1000).onSnapshot(function () {
      if (visitantesLandingWatchDebounce) clearTimeout(visitantesLandingWatchDebounce);
      visitantesLandingWatchDebounce = setTimeout(function () { visitantesLandingWatchDebounce = null; onChange(); }, 1200);
    }, function (err) {
      console.error("BIOsoft landingVisitantes listener error:", err);
    });
    visitantesLandingWatchUnsub = unsub;
    realUnsubs.push(unsub);
    return unsub;
  }

  // -----------------------------------------------------------------------
  // Plantillas de mensajes de WhatsApp reutilizables (solo superadmin).
  // -----------------------------------------------------------------------
  function plantillasColl() { return global.BIO_FB.db.collection("crmPlantillas"); }

  var plantillasListEnVuelo = null;
  function plantillasList() {
    if (!firebaseDisponible()) return Promise.reject(errorFirebaseNoDisponible());
    if (plantillasListEnVuelo) return plantillasListEnVuelo;
    plantillasListEnVuelo = plantillasColl().get().then(function (snap) {
      var out = [];
      snap.forEach(function (doc) { out.push(doc.data()); });
      out.sort(function (a, b) { return (a.creadoEn || "").localeCompare(b.creadoEn || ""); });
      return out;
    }).finally(function () { plantillasListEnVuelo = null; });
    return plantillasListEnVuelo;
  }
  var plantillasWatchUnsub = null, plantillasWatchDebounce = null;
  function plantillasWatch(onChange) {
    if (!firebaseDisponible()) return function () {};
    if (plantillasWatchUnsub) { try { plantillasWatchUnsub(); } catch (e) {} }
    var unsub = plantillasColl().onSnapshot(function () {
      if (plantillasWatchDebounce) clearTimeout(plantillasWatchDebounce);
      plantillasWatchDebounce = setTimeout(function () { plantillasWatchDebounce = null; onChange(); }, 1200);
    }, function (err) { console.error("BIOsoft plantillas listener error:", err); });
    plantillasWatchUnsub = unsub;
    realUnsubs.push(unsub);
    return unsub;
  }
  function plantillasCreate(data) {
    if (!firebaseDisponible()) return Promise.reject(errorFirebaseNoDisponible());
    var id = uid("tpl");
    var doc = Object.assign({ creadoEn: nowISO() }, data, { id: id });
    return plantillasColl().doc(id).set(doc).then(function () { return doc; });
  }
  function plantillasUpdate(id, patch) {
    if (!firebaseDisponible()) return Promise.reject(errorFirebaseNoDisponible());
    return plantillasColl().doc(id).update(patch);
  }

  // -----------------------------------------------------------------------
  // Imágenes de la landing pública (solo superadmin) — ver
  // js/views-landing-imagenes.js y js/landing-images.js.
  // -----------------------------------------------------------------------
  function landingImagenesColl() { return global.BIO_FB.db.collection("landingImagenes"); }

  function landingImagenesList() {
    if (!firebaseDisponible()) return Promise.reject(errorFirebaseNoDisponible());
    return landingImagenesColl().get().then(function (snap) {
      var out = {};
      snap.forEach(function (doc) { out[doc.id] = doc.data(); });
      return out;
    });
  }
  function landingImagenesSet(slotId, dataUrl, alt, actualizadoPor) {
    if (!firebaseDisponible()) return Promise.reject(errorFirebaseNoDisponible());
    var doc = { dataUrl: dataUrl, alt: alt || "", actualizadoEn: nowISO(), actualizadoPor: actualizadoPor || "" };
    return landingImagenesColl().doc(slotId).set(doc).then(function () { return doc; });
  }
  function landingImagenesDelete(slotId) {
    if (!firebaseDisponible()) return Promise.reject(errorFirebaseNoDisponible());
    return landingImagenesColl().doc(slotId).delete();
  }

  // -----------------------------------------------------------------------
  // Popup diario de la app (solo superadmin) — ver js/anuncios-promo.js
  // (quien lo muestra, a cualquier laboratorio real) y
  // js/views-anuncio-popup.js (administración). Un único documento fijo
  // ("actual"): no hay rotación ni historial, solo lo que esté activo hoy
  // — cuando "activo" es true, su imagen reemplaza a los 3 anuncios
  // internos rotativos de siempre.
  // -----------------------------------------------------------------------
  function anuncioPopupColl() { return global.BIO_FB.db.collection("anuncioPopup"); }
  function anuncioPopupGet() {
    if (!firebaseDisponible()) return Promise.reject(errorFirebaseNoDisponible());
    return anuncioPopupColl().doc("actual").get().then(function (doc) { return doc.exists ? doc.data() : null; });
  }
  function anuncioPopupSet(datos, actualizadoPor) {
    if (!firebaseDisponible()) return Promise.reject(errorFirebaseNoDisponible());
    var doc = {
      dataUrl: datos.dataUrl || "", alt: datos.alt || "", linkUrl: datos.linkUrl || "",
      activo: !!datos.activo, actualizadoEn: nowISO(), actualizadoPor: actualizadoPor || ""
    };
    return anuncioPopupColl().doc("actual").set(doc).then(function () { return doc; });
  }
  function anuncioPopupDelete() {
    if (!firebaseDisponible()) return Promise.reject(errorFirebaseNoDisponible());
    return anuncioPopupColl().doc("actual").delete();
  }

  // -----------------------------------------------------------------------
  // "Nuestros Clientes" de la landing pública (solo superadmin) — logos de
  // laboratorios clientes reales en el carrusel de la landing, cada uno con
  // su propio enlace de WhatsApp para pedirle una recomendación. Ver
  // js/views-landing-imagenes.js (administración) y js/landing-clientes.js
  // (lo que ve el público en index.html).
  // -----------------------------------------------------------------------
  function landingClientesColl() { return global.BIO_FB.db.collection("landingClientes"); }
  function landingClientesList() {
    if (!firebaseDisponible()) return Promise.reject(errorFirebaseNoDisponible());
    return landingClientesColl().get().then(function (snap) {
      var out = [];
      snap.forEach(function (doc) { out.push(doc.data()); });
      out.sort(function (a, b) { return (a.creadoEn || "").localeCompare(b.creadoEn || ""); });
      return out;
    });
  }
  function landingClientesCreate(data) {
    if (!firebaseDisponible()) return Promise.reject(errorFirebaseNoDisponible());
    var id = uid("lcl");
    var doc = Object.assign({ creadoEn: nowISO() }, data, { id: id });
    return landingClientesColl().doc(id).set(doc).then(function () { return doc; });
  }
  function landingClientesUpdate(id, patch) {
    if (!firebaseDisponible()) return Promise.reject(errorFirebaseNoDisponible());
    return landingClientesColl().doc(id).update(patch);
  }
  function landingClientesDelete(id) {
    if (!firebaseDisponible()) return Promise.reject(errorFirebaseNoDisponible());
    return landingClientesColl().doc(id).delete();
  }

  // -----------------------------------------------------------------------
  // Demo personalizada de "Página Web" (demo-sitio.html) — ver
  // abrirGenerarDemoPersonalizada() en views-admin.js (quien la escribe) y
  // js/demo-sitio.js (quien la lee, sin sesión, desde el enlace enviado al
  // cliente). Mismo patrón público que landingImagenes: colección propia
  // en la raíz, nunca bajo tenants/{id}, para que se pueda leer sin login.
  // -----------------------------------------------------------------------
  function demoSitioWebColl() { return global.BIO_FB.db.collection("demoSitioWeb"); }

  function demoSitioWebGet(tenantId) {
    if (!firebaseDisponible()) return Promise.reject(errorFirebaseNoDisponible());
    return demoSitioWebColl().doc(tenantId).get().then(function (doc) { return doc.exists ? doc.data() : null; });
  }
  function demoSitioWebSet(tenantId, datos, merge) {
    if (!firebaseDisponible()) return Promise.reject(errorFirebaseNoDisponible());
    var doc = Object.assign({}, datos, { actualizadoEn: nowISO() });
    // merge:true existe solo para poder apagar "real" (ver
    // abrirEditarPlan en views-admin.js, al quitarle a un laboratorio la
    // autorización de Página Web) SIN borrar el resto del contenido ya
    // publicado — un .set() normal (sin merge) REEMPLAZA el documento
    // entero, así que escribir solo {real:false} directo habría borrado
    // el logo, los servicios, los testimonios, etc. que el laboratorio ya
    // había cargado, obligándolo a volver a escribir todo si se le
    // reactiva la autorización más adelante.
    return demoSitioWebColl().doc(tenantId).set(doc, merge ? { merge: true } : undefined).then(function () { return doc; });
  }

  // -----------------------------------------------------------------------
  // Resultado público de UNA orden, para que el paciente lo descargue desde
  // la página web real de su laboratorio (sitio-web.html) con su documento
  // + el código de consulta que se le dio al crear la orden (ver
  // catalog.js -> generarCodigoConsulta, y "Enviar Resultados" en
  // views-reports.js, que es quien escribe aquí al enviar el PDF). El
  // código (6 dígitos, pero reservado de forma única en TODO BIOsoft —
  // ver reservarCodigoConsulta más abajo) SIEMPRE se exige junto al número
  // de documento del paciente para poder verlo, así que adivinar uno de
  // los dos no basta.
  // -----------------------------------------------------------------------
  function resultadosPublicosColl() { return global.BIO_FB.db.collection("resultadosPublicos"); }
  function resultadoPublicoGet(codigo) {
    if (!firebaseDisponible()) return Promise.reject(errorFirebaseNoDisponible());
    return resultadosPublicosColl().doc((codigo || "").toUpperCase()).get().then(function (doc) { return doc.exists ? doc.data() : null; });
  }
  // Sube el PDF de un resultado como ARCHIVO REAL a Firebase Storage —
  // Firestore limita cada documento a 1 MiB, y un informe con muchos
  // exámenes o varias firmas de bioanalistas distintos puede superar eso
  // aun quitando el PDF anexado del equipo (bug real reportado, recurrente:
  // "El PDF de esta orden es demasiado grande para publicarlo"). Storage no
  // tiene ese límite — Firestore pasa a guardar solo la URL de descarga (un
  // texto corto), nunca el PDF en sí. Devuelve la URL de descarga; rechaza
  // la promesa si Storage no está disponible (proyecto sin activarlo
  // todavía) o si la subida falla — quien llama (ver publicarResultadoPublico
  // en views-reports.js) cae de vuelta al método anterior (Firestore) en
  // ese caso, para no dejar de publicar nada por esto.
  function resultadoPublicoSubirPdf(tenantId, codigo, bytes) {
    if (!global.BIO_FB || !global.BIO_FB.storage) return Promise.reject(new Error("Firebase Storage no está disponible en este proyecto."));
    var codUpper = (codigo || "").toUpperCase();
    var ref = global.BIO_FB.storage.ref().child("resultadosPublicos/" + tenantId + "/" + codUpper + ".pdf");
    return conLimiteDeTiempo(function () {
      return ref.put(bytes, { contentType: "application/pdf" });
    }, 30000).then(function () {
      return conLimiteDeTiempo(function () { return ref.getDownloadURL(); }, 15000);
    });
  }
  function esperar(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }
  // Verifica, con una lectura forzada AL SERVIDOR (nunca al caché —
  // snap.metadata.hasPendingWrites es la única bandera que de verdad
  // distingue "ya lo tiene el servidor" de "todavía solo lo tengo yo, en
  // camino", incluso pidiendo "server" explícitamente), que un documento
  // ya quedó publicado de verdad — reintentando varias veces antes de
  // darse por vencido: un solo intento exige un viaje de ida y vuelta más
  // a internet que el .set() de por sí, así que con señal débil fallaba
  // seguido aunque el .set() sí hubiera llegado bien (caso real reportado:
  // TODAS las órdenes de un día se quedaban "no enviadas" con solo una
  // verificación).
  function verificarPublicadoConReintentos(codUpper, intentosRestantes) {
    // Espera creciente entre reintentos (3s, 5s, 8s, 12s, 15s) — le da más
    // tiempo de recuperarse a una conexión lenta/intermitente en vez de
    // insistir cada 2.5s siempre igual. Esto corre en segundo plano (el
    // resultado YA se guardó, nunca bloquea al usuario), así que no hay
    // costo real en esperar más antes de darse por vencido — caso real
    // reportado: un laboratorio con internet crónicamente débil seguía
    // fallando incluso con los 3 reintentos originales.
    var esperas = [3000, 5000, 8000, 12000, 15000];
    return conLimiteDeTiempo(function () {
      return resultadosPublicosColl().doc(codUpper).get({ source: "server" });
    }, 15000).then(function (snap) {
      var pendiente = snap && snap.metadata && snap.metadata.hasPendingWrites;
      if (snap && snap.exists && !pendiente) return snap;
      if (intentosRestantes > 0) return esperar(esperas[esperas.length - intentosRestantes] || 15000).then(function () { return verificarPublicadoConReintentos(codUpper, intentosRestantes - 1); });
      throw new Error("La publicación no llegó al servidor (conexión inestable) — vuelve a intentarlo.");
    }, function (err) {
      if (intentosRestantes > 0) return esperar(esperas[esperas.length - intentosRestantes] || 15000).then(function () { return verificarPublicadoConReintentos(codUpper, intentosRestantes - 1); });
      throw err;
    });
  }
  // Escritura PRELIMINAR, ANTES de subir el PDF — ver publicarResultadoPublico
  // en views-reports.js, que la llama justo antes de empezar la subida a
  // Storage (lo que de verdad puede tardar varios segundos con internet
  // lento). Guarda ya mismo el estado del resultado (qué exámenes están
  // listos, estado general) con "merge" para no borrar un pdfUrl/historial
  // que ya existiera de una publicación anterior de este mismo código. Sin
  // límite de reintentos ni verificación contra el servidor (eso lo sigue
  // haciendo la publicación de verdad, resultadoPublicoSet, más abajo) —
  // esto es solo un adelanto best-effort: si falla, no importa, la
  // publicación real sigue su curso exactamente igual. Antes el paciente no
  // podía ver NADA de su resultado (ni el estado "completo"/"parcial" ni qué
  // exámenes ya estaban listos) hasta que el PDF completo terminara de
  // subirse, aunque el resultado en sí ya estuviera validado — con señal
  // débil, un paciente que consultaba justo en esos primeros segundos veía
  // "no encontramos un resultado con esos datos", como si se hubiera
  // equivocado de documento o código, cuando en realidad solo faltaba que
  // terminara de subirse el PDF (caso real reportado).
  function resultadoPublicoSetPreliminar(codigo, datos) {
    if (!firebaseDisponible()) return Promise.resolve();
    var codUpper = (codigo || "").toUpperCase();
    return conLimiteDeTiempo(function () {
      return resultadosPublicosColl().doc(codUpper).set(Object.assign({}, datos, { actualizadoEn: nowISO() }), { merge: true });
    }, 8000);
  }
  function resultadoPublicoSet(codigo, datos) {
    if (!firebaseDisponible()) return Promise.reject(errorFirebaseNoDisponible());
    var doc = Object.assign({}, datos, { actualizadoEn: nowISO() });
    var codUpper = (codigo || "").toUpperCase();
    // Sin límite de tiempo, un .set() de Firestore puede quedarse colgado
    // para siempre con conexión mala (nunca resuelve NI rechaza) — eso
    // trababa tanto la publicación automática al validar como el relleno
    // masivo (backfillCodigosYPublicarPaginaWeb), sin ningún error visible.
    return conLimiteDeTiempo(function () {
      return resultadosPublicosColl().doc(codUpper).set(doc);
    }, 15000).then(function () {
      // BIOsoft guarda con persistencia offline activada (ver
      // enablePersistence en firebase-config.js): con la conexión titilando
      // justo en el momento de escribir, el .set() puede "resolver" desde
      // el caché local del teléfono ANTES de que el dato realmente llegue
      // al servidor — caso real confirmado (la app avisó éxito, pero el
      // código nunca apareció en Firestore). Se verifica con hasta 5
      // reintentos, con espera creciente (ver verificarPublicadoConReintentos)
      // antes de dar esto por hecho.
      return verificarPublicadoConReintentos(codUpper, 5);
    }).then(function () {
      return doc;
    });
  }
  /* Agrega una referencia liviana ({codigo, numeroOrden, fechaOrden} —
     NUNCA el PDF) al historial de OTRO resultado ya publicado del mismo
     paciente — ver "Enviar Resultados" en views-reports.js, que es quien
     la llama una vez por cada resultado anterior al publicar uno nuevo,
     para que el historial quede enlazado en ambos sentidos sin importar
     con cuál código entre varios consulte el paciente. "Fire and forget"
     a propósito (nunca bloquea el envío al paciente, que ya se hizo
     bien): si falla, el resultado nuevo publicado sigue siendo válido,
     solo que ese resultado viejo en particular no listará este en su
     propio historial hasta el próximo envío. */
  function resultadoPublicoAgregarHistorial(codigo, entrada) {
    if (!firebaseDisponible()) return Promise.resolve();
    return resultadosPublicosColl().doc((codigo || "").toUpperCase()).set(
      { historial: firebase.firestore.FieldValue.arrayUnion(entrada) },
      { merge: true }
    ).catch(function (err) { console.warn("BIOsoft: no se pudo actualizar el historial público de " + codigo + " ->", err); });
  }

  // -----------------------------------------------------------------------
  // Código de consulta (ver generarCodigoConsulta en catalog.js): se
  // asigna AL INSTANTE, sin esperar ninguna respuesta del servidor — mismo
  // criterio "guarda ya, sincroniza sola" que usa todo lo demás en
  // BIOsoft (fbWrite, saveOrder, etc.).
  //
  // Antes esto exigía una transacción de Firestore (reclamar el código en
  // una colección aparte, codigosConsulta, ANTES de poder usarlo) para
  // garantizar unicidad total en todo BIOsoft. El problema real: una
  // transacción nunca se resuelve desde la caché local sin conexión — a
  // diferencia de una escritura normal, necesita de verdad ida y vuelta al
  // servidor — así que con la conexión degradada esa promesa se quedaba
  // esperando PARA SIEMPRE: ni éxito ni error, "Generando…" sin fin, y
  // ningún paciente recibía su código (bug real reportado dos veces).
  //
  // Con 6 dígitos (1.000.000 de combinaciones) la probabilidad real de que
  // dos órdenes elijan el mismo código al azar es insignificante —
  // muchísimo más baja que cualquier otro punto de falla real del
  // sistema — así que ya no vale la pena pagar ese riesgo de "colgarse
  // para siempre" por una garantía de unicidad que casi nunca hace falta.
  // Igual se deja un registro en segundo plano (codigosConsulta) para
  // trazabilidad, pero ya NO bloquea ni condiciona nada.
  // -----------------------------------------------------------------------
  function codigosConsultaColl() { return global.BIO_FB.db.collection("codigosConsulta"); }
  function reservarCodigoConsulta(tenantId, numeroOrden) {
    var candidato = BIO_CATALOG.generarCodigoConsulta();
    if (firebaseDisponible()) {
      codigosConsultaColl().doc(candidato).set({ tenantId: tenantId, numeroOrden: numeroOrden, creadoEn: nowISO() }).catch(function () {});
    }
    return Promise.resolve(candidato);
  }

  function plantillasDelete(id) {
    if (!firebaseDisponible()) return Promise.reject(errorFirebaseNoDisponible());
    return plantillasColl().doc(id).delete();
  }

  /* Listado de TODOS los laboratorios cliente reales, para el panel del
     superadmin. No pasa por loadDB()/realCache: el superadmin no está
     "dentro" de ningún tenant (initRealtime nunca se llama para él), así
     que esta consulta va siempre directo a Firestore, igual que el CRM. */
  function tenantsColl() { return global.BIO_FB.db.collection("tenants"); }

  // Contadores denormalizados (contadorPacientes/contadorOrdenes/
  // contadorUsuarios) en el propio documento del tenant — ver su uso en
  // tenantsListGlobalConConteos más abajo. Bug real reportado: "Laboratorios
  // Cliente" descargaba la colección COMPLETA de patients/orders de CADA
  // laboratorio cliente SOLO para contarlas (snap.size) — con 25+
  // laboratorios reales eso son miles de documentos en cada visita, y en
  // una conexión móvil débil esto agotaba la memoria del navegador y
  // tumbaba la página entera (mensaje de iOS "Ocurrió un problema varias
  // veces"). .count() de Firestore evitaría exactamente esto, pero no está
  // disponible en el SDK que carga esta app (ver el hotfix que lo revirtió,
  // commit ad11c37) — así que, en vez de contar en el servidor, se
  // mantiene el conteo ya hecho, sumando/restando 1 en el propio documento
  // del tenant cada vez que se crea/borra un paciente, una orden o un
  // usuario (ver createPatient/deletePatient/createOrder/deleteOrder más
  // abajo, y provisionRealAccount más arriba). FieldValue.increment() es
  // atómico del lado del servidor — dos dispositivos creando a la vez
  // nunca se pisan el conteo entre sí, a diferencia de leer-sumar-guardar
  // desde el cliente. "Fire and forget" a propósito: nunca debe bloquear
  // ni poner en riesgo la creación real del paciente/orden/usuario, que ya
  // se hizo bien — si este ajuste falla (ej. sin internet en ese instante),
  // el conteo queda un poco desactualizado hasta el próximo que sí se
  // guarde, nunca peor que eso.
  function incrementarContadorTenant(tenantId, campo, delta) {
    if (MODE !== "real" || !tenantId || !firebaseDisponible()) return;
    var patch = {};
    patch[campo] = firebase.firestore.FieldValue.increment(delta);
    tenantsColl().doc(tenantId).set(patch, { merge: true }).catch(function (err) {
      console.warn("BIOsoft: no se pudo actualizar el contador '" + campo + "' del laboratorio " + tenantId + " ->", err);
    });
  }

  /* Lo mismo que tenantsListGlobal()/tenantsListGlobalConConteos() (ver sus
     comentarios, abajo) pero SIN leer ni users, ni patients, ni orders de
     ningún laboratorio — solo los documentos de /tenants. Es lo único que
     el CRM necesita de cada laboratorio (fechaProximoPago, planId,
     suspendido — ver badgeCobro() en views-crm.js): antes pagaba el costo
     COMPLETO de esa consulta (miles de documentos de pacientes/órdenes de
     TODOS los laboratorios) solo para leer 3 campos del propio tenant. Si
     cualquiera de esas dos cachés ya está vigente (alguien visitó Resumen
     Global o Laboratorios Cliente hace poco), se reusa esa directamente y
     ni siquiera se paga este costo liviano. */
  var tenantsListGlobalBasicoEnVuelo = null;
  function tenantsListGlobalBasico() {
    if (!firebaseDisponible()) return Promise.reject(errorFirebaseNoDisponible());
    if (cacheTenantsConConteosVigente()) return Promise.resolve(cacheTenantsConConteos.datos);
    if (cacheTenantsGlobalVigente()) return Promise.resolve(cacheTenantsGlobalRico.datos);
    if (tenantsListGlobalBasicoEnVuelo) return tenantsListGlobalBasicoEnVuelo;
    tenantsListGlobalBasicoEnVuelo = tenantsColl().get().then(function (snap) {
      var tenants = [];
      snap.forEach(function (doc) { tenants.push(doc.data()); });
      tenants.sort(function (a, b) { return (b.creadoEn || "").localeCompare(a.creadoEn || ""); });
      return tenants;
    }).finally(function () { tenantsListGlobalBasicoEnVuelo = null; });
    return tenantsListGlobalBasicoEnVuelo;
  }

  // ---------------------------------------------------------------------
  // La consulta MÁS CARA de todo BIOsoft: lee la colección COMPLETA de
  // users/patients/orders de CADA laboratorio cliente, para sacar la fecha
  // de cada paciente/orden (único dato que de verdad lo necesita: el
  // gráfico "por fecha" de Resumen Global). Hasta hace poco "Laboratorios
  // Cliente" pagaba ESTE MISMO costo solo para mostrar 3 números por
  // laboratorio (usuarios/pacientes/órdenes) — con 25+ laboratorios reales
  // eso son miles de documentos en cada visita, y en una conexión móvil
  // débil agotaba la memoria del navegador y tumbaba la página entera
  // (bug real reportado: "Ocurrió un problema varias veces" en iOS).
  // Ahora "Laboratorios Cliente" tiene su propia función, independiente y
  // barata (tenantsListGlobalConConteos, más abajo): usa los contadores
  // denormalizados del propio documento del tenant (ver
  // incrementarContadorTenant más arriba) en vez de volver a leer
  // pacientes/órdenes completos. Esta función de aquí (tenantsListGlobal)
  // sigue pagando el costo completo porque Resumen Global SÍ necesita las
  // fechas reales, pero ya es la única pantalla que lo hace.
  // NOTA: se intentó primero con una consulta de agregación (.count()),
  // que evita descargar los documentos — pero el SDK de Firestore que
  // carga esta app no la trae disponible en este bundle (".count is not a
  // function" en producción), así que se volvió a .get() normal.
  // ---------------------------------------------------------------------
  var TENANTS_GLOBAL_CACHE_MS = 25000;
  var cacheTenantsGlobalRico = { datos: null, en: 0 };
  function invalidarCacheTenantsGlobal() { cacheTenantsGlobalRico = { datos: null, en: 0 }; invalidarCacheTenantsConConteos(); }
  function cacheTenantsGlobalVigente() {
    return !!cacheTenantsGlobalRico.datos && (Date.now() - cacheTenantsGlobalRico.en) < TENANTS_GLOBAL_CACHE_MS;
  }

  var tenantsGlobalRicoEnVuelo = null;
  function tenantsListGlobal(forzar) {
    if (!firebaseDisponible()) return Promise.reject(errorFirebaseNoDisponible());
    if (!forzar && cacheTenantsGlobalVigente()) return Promise.resolve(cacheTenantsGlobalRico.datos);
    if (tenantsGlobalRicoEnVuelo) return tenantsGlobalRicoEnVuelo;
    tenantsGlobalRicoEnVuelo = tenantsColl().get().then(function (snap) {
      var tenants = [];
      snap.forEach(function (doc) { tenants.push(doc.data()); });
      tenants.sort(function (a, b) { return (b.creadoEn || "").localeCompare(a.creadoEn || ""); });
      return Promise.all(tenants.map(function (t) {
        return Promise.all([
          tenantsColl().doc(t.id).collection("users").get(),
          tenantsColl().doc(t.id).collection("patients").get(),
          tenantsColl().doc(t.id).collection("orders").get()
        ]).then(function (snaps) {
          // El conteo (_usuarios/_pacientes/_ordenes) va también aquí por
          // si acaso (compatibilidad con quien lea este resultado), pero
          // ya nadie lo necesita de esta función — ver tenantsListGlobalConConteos.
          var pacientesFechas = [];
          snaps[1].forEach(function (doc) { var d = doc.data(); if (d.creadoEn) pacientesFechas.push(d.creadoEn); });
          var ordenesFechas = [];
          snaps[2].forEach(function (doc) { var d = doc.data(); if (d.fechaOrden) ordenesFechas.push(d.fechaOrden); });
          return Object.assign({}, t, {
            _usuarios: snaps[0].size, _pacientes: snaps[1].size, _ordenes: snaps[2].size,
            _pacientesFechas: pacientesFechas, _ordenesFechas: ordenesFechas
          });
        });
      }));
    }).then(function (tenantsConDatos) {
      cacheTenantsGlobalRico = { datos: tenantsConDatos, en: Date.now() };
      return tenantsConDatos;
    }).finally(function () { tenantsGlobalRicoEnVuelo = null; });
    return tenantsGlobalRicoEnVuelo;
  }

  // "Laboratorios Cliente": SOLO lee /tenants (liviano) y usa los
  // contadores denormalizados ya guardados en cada documento. Un tenant
  // que todavía no los tenga (creado antes de este cambio) se migra UNA
  // SOLA VEZ aquí mismo: se cuentan sus propias subcolecciones (no las de
  // los demás tenants) y el resultado queda guardado en su documento —
  // la próxima vez que cualquiera visite esta pantalla, ESE tenant ya
  // sale por la vía barata también. Con el tiempo (apenas cada laboratorio
  // se visite una vez desde aquí) esta pantalla deja de leer una sola
  // orden/paciente ajeno, para siempre.
  var TENANTS_CON_CONTEOS_CACHE_MS = 25000;
  var cacheTenantsConConteos = { datos: null, en: 0 };
  function invalidarCacheTenantsConConteos() { cacheTenantsConConteos = { datos: null, en: 0 }; }
  function cacheTenantsConConteosVigente() {
    return !!cacheTenantsConConteos.datos && (Date.now() - cacheTenantsConConteos.en) < TENANTS_CON_CONTEOS_CACHE_MS;
  }
  // Migra UN tenant sin contadores: cuenta sus 3 subcolecciones y guarda
  // el resultado para siempre (fire-and-forget la escritura).
  function migrarContadoresDeTenant(t) {
    return Promise.all([
      tenantsColl().doc(t.id).collection("users").get(),
      tenantsColl().doc(t.id).collection("patients").get(),
      tenantsColl().doc(t.id).collection("orders").get()
    ]).then(function (snaps) {
      var contadores = { contadorUsuarios: snaps[0].size, contadorPacientes: snaps[1].size, contadorOrdenes: snaps[2].size };
      tenantsColl().doc(t.id).set(contadores, { merge: true }).catch(function (e) {
        console.warn("BIOsoft: no se pudo guardar el contador inicial del laboratorio " + t.id + " ->", e);
      });
      return Object.assign({}, t, contadores, { _usuarios: contadores.contadorUsuarios, _pacientes: contadores.contadorPacientes, _ordenes: contadores.contadorOrdenes });
    });
  }
  // Procesa la lista en grupos pequeños, uno después del otro (no los
  // 25+ tenants a la vez) — en una conexión móvil débil, abrir de golpe
  // 3 lecturas POR CADA laboratorio sin contadores aún (75+ peticiones
  // simultáneas la primera vez que se usa esta pantalla) competía por el
  // mismo ancho de banda limitado y ninguna alcanzaba a completarse a
  // tiempo (bug real reportado: "Esto está tardando más de lo normal",
  // una y otra vez, siempre en la misma conexión floja). De a
  // TANDA_MIGRACION a la vez, cada tenant SÍ alcanza a terminar, y una
  // conexión lenta tarda más en total pero de verdad progresa en vez de
  // quedarse en el mismo punto para siempre.
  var TANDA_MIGRACION = 4;
  function procesarPorTandas(items, fn, tamano) {
    var resultados = [];
    var i = 0;
    function siguienteTanda() {
      if (i >= items.length) return Promise.resolve(resultados);
      var tanda = items.slice(i, i + tamano);
      i += tamano;
      return Promise.all(tanda.map(fn)).then(function (parciales) {
        resultados = resultados.concat(parciales);
        return siguienteTanda();
      });
    }
    return siguienteTanda();
  }
  var tenantsListGlobalConConteosEnVuelo = null;
  function tenantsListGlobalConConteos(forzar) {
    if (!firebaseDisponible()) return Promise.reject(errorFirebaseNoDisponible());
    if (!forzar && cacheTenantsConConteosVigente()) return Promise.resolve(cacheTenantsConConteos.datos);
    if (tenantsListGlobalConConteosEnVuelo) return tenantsListGlobalConConteosEnVuelo;
    tenantsListGlobalConConteosEnVuelo = tenantsColl().get().then(function (snap) {
      var tenants = [];
      snap.forEach(function (doc) { tenants.push(doc.data()); });
      tenants.sort(function (a, b) { return (b.creadoEn || "").localeCompare(a.creadoEn || ""); });
      return procesarPorTandas(tenants, function (t) {
        var tieneContadores = typeof t.contadorUsuarios === "number" && typeof t.contadorPacientes === "number" && typeof t.contadorOrdenes === "number";
        return tieneContadores
          ? Object.assign({}, t, { _usuarios: t.contadorUsuarios, _pacientes: t.contadorPacientes, _ordenes: t.contadorOrdenes })
          : migrarContadoresDeTenant(t);
      }, TANDA_MIGRACION);
    }).then(function (tenantsConDatos) {
      cacheTenantsConConteos = { datos: tenantsConDatos, en: Date.now() };
      return tenantsConDatos;
    }).finally(function () { tenantsListGlobalConConteosEnVuelo = null; });
    return tenantsListGlobalConConteosEnVuelo;
  }
  // Mismo criterio que crmWatch(): una sola conexión activa a la vez (se
  // cierra la anterior antes de abrir una nueva) y el aviso de cambio se
  // agrupa, para no disparar la lectura carísima de arriba una vez por
  // cada laboratorio-creado/editado casi simultáneo ni por cada
  // conexión que haya quedado acumulada antes de este ajuste.
  var tenantsWatchGlobalUnsub = null, tenantsWatchGlobalDebounce = null;
  function tenantsWatchGlobal(onChange) {
    if (!firebaseDisponible()) return function () {};
    if (tenantsWatchGlobalUnsub) { try { tenantsWatchGlobalUnsub(); } catch (e) {} }
    var unsub = tenantsColl().onSnapshot(function () {
      if (tenantsWatchGlobalDebounce) clearTimeout(tenantsWatchGlobalDebounce);
      tenantsWatchGlobalDebounce = setTimeout(function () { tenantsWatchGlobalDebounce = null; onChange(); }, 1200);
    }, function (err) { console.error("BIOsoft tenants listener error:", err); });
    tenantsWatchGlobalUnsub = unsub;
    realUnsubs.push(unsub);
    return unsub;
  }

  /* Elimina POR COMPLETO un laboratorio — pensado para corregir un
     registro duplicado (ej. el mismo laboratorio quedó creado dos o tres
     veces por un reenvío del formulario de auto-registro, ver
     activar.js) ANTES de que tenga ningún uso real. El llamador
     (abrirEliminarLaboratorio en views-admin.js) ya verificó que el
     laboratorio no tiene pacientes ni órdenes antes de llegar aquí — esta
     función no vuelve a chequearlo, confía en esa validación previa.
     Borra el documento del tenant y sus subcolecciones de datos
     operativos; dos cosas quedan A PROPÓSITO sin borrar, porque
     firestore.rules las protege incluso del superadmin:
     - auditLog: la trazabilidad nunca se borra, ni siquiera al borrar su
       propio laboratorio — quedan huérfanas, inofensivas.
     - userProfiles/{uid}: el enlace cuenta-de-Firebase-Auth -> laboratorio
       de cada usuario que el laboratorio llegó a crear. Sin él, loginReal()
       ya rechaza el ingreso con "cuenta no asociada a ningún laboratorio" —
       mismo mensaje claro que ya existe para ese caso. La cuenta de
       Firebase Auth en sí tampoco se puede borrar desde el cliente (ni
       siquiera el superadmin puede borrar la cuenta de otra persona sin un
       backend/Admin SDK, que este proyecto no tiene) — queda huérfana pero
       sin ningún acceso real a nada. */
  function deleteTenantCompleto(tenantId) {
    if (!firebaseDisponible()) return Promise.reject(errorFirebaseNoDisponible());
    var SUBCOLECCIONES = [
      "users", "patients", "orders", "qcControles", "qcLecturas", "preciosExamenes", "examenesPersonalizados",
      "cotizaciones", "reglasRemarketing", "remarketingContactos", "insumos", "recetasReactivos", "kardexInventario",
      "ripsGenerados", "facturasGeneradas", "convenios", "convenioPrecios", "medicosRemitentes", "medicoTarifasExamen",
      "convenioPagos", "examenesReferencia", "paquetesExamenes", "consentimientos", "cajaTurnos",
      "cuentasContables", "asientosContables"
    ];
    var tenantDoc = tenantsColl().doc(tenantId);
    return Promise.all(SUBCOLECCIONES.map(function (nombre) {
      return tenantDoc.collection(nombre).get().then(function (snap) {
        // Firestore limita un batch a 500 escrituras — se parte en bloques
        // por si acaso, aunque un laboratorio recién duplicado (sin uso
        // real, que es el único caso que el llamador permite borrar) casi
        // nunca va a tener tantos documentos en ninguna subcolección.
        var docs = snap.docs;
        var lotes = [];
        for (var i = 0; i < docs.length; i += 450) lotes.push(docs.slice(i, i + 450));
        return lotes.reduce(function (p, lote) {
          return p.then(function () {
            var batch = global.BIO_FB.db.batch();
            lote.forEach(function (d) { batch.delete(d.ref); });
            return batch.commit();
          });
        }, Promise.resolve());
      });
    })).then(function () {
      return tenantDoc.delete();
    }).then(function (res) { invalidarCacheTenantsGlobal(); return res; });
  }

  /* Lectura puntual (sin caché local) de los usuarios de UN laboratorio
     cliente, para uso del superadmin (ej. reenviar el acceso al
     administrador) — a diferencia de listUsers(), no depende de que ese
     tenant esté "abierto" con sus listeners en tiempo real activos. */
  function listUsuariosTenantOnce(tenantId) {
    if (!firebaseDisponible()) return Promise.reject(errorFirebaseNoDisponible());
    return tenantsColl().doc(tenantId).collection("users").get().then(function (snap) {
      var usuarios = [];
      snap.forEach(function (doc) { usuarios.push(doc.data()); });
      return usuarios;
    });
  }

  /* Lectura puntual (sin caché local, sin tiempo real) del documento
     COMPLETO de un laboratorio — para el superadmin cuando necesita la
     versión más reciente de UN tenant puntual sin pagar el costo de
     tenantsGlobal.list() (que trae TODOS los laboratorios con sus conteos
     de pacientes/órdenes). La usa la Plantilla de Precios y Valores de
     Referencia: entre que el superadmin descarga el Excel y lo vuelve a
     subir puede pasar un buen rato (lo llena fuera del navegador), así
     que antes de aplicar los cambios se vuelve a leer el documento más
     reciente en vez de confiar en la copia que ya tenía abierta en
     pantalla desde que abrió "Laboratorios Cliente". */
  function tenantGetOnce(tenantId) {
    if (!firebaseDisponible()) return Promise.reject(errorFirebaseNoDisponible());
    return tenantsColl().doc(tenantId).get().then(function (doc) {
      return doc.exists ? doc.data() : null;
    });
  }

  /* Lectura puntual de los precios de UN laboratorio, por su tenantId
     explícito — a diferencia de cotizador.listPrecios() (que lee de la
     copia local en localStorage, sincronizada solo con el tenant de la
     sesión ACTUAL), esta lee directo de Firestore, así que sirve para que
     el superadmin consulte los precios de CUALQUIER laboratorio sin tener
     esa sesión abierta como ese laboratorio. */
  function tenantListPreciosOnce(tenantId) {
    if (!firebaseDisponible()) return Promise.reject(errorFirebaseNoDisponible());
    return tenantsColl().doc(tenantId).collection("preciosExamenes").get().then(function (snap) {
      var out = [];
      snap.forEach(function (doc) { out.push(doc.data()); });
      return out;
    });
  }

  /* Igual que cotizador.bulkSetPrecios(), pero dirigida EXPLÍCITAMENTE al
     tenantId que se le pasa, sin pasar por fbWrite()/fbColl() — esas dos
     siempre escriben en tenants/{FB_TENANT_ID}/... (la variable interna
     que solo se llena con el tenant de la sesión ACTUAL, nunca con un
     tenantId que se le pase aparte). Para un superadmin (cuya sesión no
     tiene tenant propio) o para cualquier caso en que se edite el catálogo
     de OTRO laboratorio distinto al de la sesión, fbWrite() escribiría en
     el lugar equivocado (o en ningún lado) sin avisar — por eso esta
     función arma su propia ruta de Firestore con el tenantId explícito de principio a fin.
     pares: [{ examId, precio }]. */
  function tenantBulkSetPreciosOnce(tenantId, pares, origen) {
    if (!firebaseDisponible()) return Promise.reject(errorFirebaseNoDisponible());
    var coll = tenantsColl().doc(tenantId).collection("preciosExamenes");
    return coll.get().then(function (snap) {
      var idPorExamId = {};
      snap.forEach(function (doc) { idPorExamId[doc.data().examId] = doc.id; });
      // Firestore limita un batch a 500 operaciones — se parte en lotes
      // para no romper con un catálogo grande (ej. cientos de exámenes
      // propios además de los de fábrica).
      var lotes = [];
      for (var i = 0; i < pares.length; i += 400) lotes.push(pares.slice(i, i + 400));
      var cadena = Promise.resolve();
      lotes.forEach(function (lote) {
        cadena = cadena.then(function () {
          var batch = global.BIO_FB.db.batch();
          lote.forEach(function (par) {
            var id = idPorExamId[par.examId] || uid("prc");
            idPorExamId[par.examId] = id;
            batch.set(coll.doc(id), { id: id, tenantId: tenantId, examId: par.examId, precio: par.precio, actualizadoEn: nowISO(), origen: origen || "manual" });
          });
          return batch.commit();
        });
      });
      return cadena;
    });
  }

  /* Igual que addAudit(), pero para que el superadmin deje un registro en
     el auditLog de OTRO laboratorio (no el de su propia sesión, que no
     tiene — ver el "if (!tenantId) return entry" de addAudit, que por
     diseño ni siquiera lo intenta cuando no hay tenant propio). addAudit()
     tampoco serviría pasándole el tenantId del laboratorio de todas
     formas: por dentro usa fbWrite()/fbColl(), que siempre escribe en
     tenants/{FB_TENANT_ID}/... (el tenant de la sesión ACTUAL), nunca en
     el tenantId que se le pase aparte — mismo motivo que
     tenantBulkSetPreciosOnce(), ver su comentario. */
  function tenantAddAuditOnce(tenantId, usuario, rol, accion, entidad, entidadId, detalle) {
    if (!firebaseDisponible()) return Promise.reject(errorFirebaseNoDisponible());
    var entry = { id: uid("log"), tenantId: tenantId, fecha: nowISO(), usuario: usuario, rol: rol, accion: accion, entidad: entidad, entidadId: entidadId, detalle: detalle };
    return tenantsColl().doc(tenantId).collection("auditLog").doc(entry.id).set(entry);
  }

  /* Le da (también) el rol de Administrador a un usuario que YA existe en un
     laboratorio — para cuando ese mismo correo es, por ejemplo, el de la
     única bacterióloga del laboratorio y Firebase no permite crear una
     segunda cuenta con el mismo correo. Solo cambia el campo "rol" (merge),
     sin tocar ni el resto de sus datos ni al resto del laboratorio: el rol
     Administrador ya incluye todo lo que puede hacer un bacteriólogo. */
  function promoverUsuarioAAdmin(tenantId, userId) {
    if (!firebaseDisponible()) return Promise.reject(errorFirebaseNoDisponible());
    var db = global.BIO_FB.db;
    return db.collection("tenants").doc(tenantId).collection("users").doc(userId).set({ rol: "admin" }, { merge: true }).then(function () {
      var entry = {
        id: uid("log"), tenantId: tenantId, fecha: nowISO(), usuario: "Soporte BIOsoft", rol: "superadmin",
        accion: "PROMOTE_USER_ADMIN", entidad: "usuario", entidadId: userId,
        detalle: "Le dio también el rol de Administrador a un usuario existente para restablecer el acceso del laboratorio."
      };
      return db.collection("tenants").doc(tenantId).collection("auditLog").doc(entry.id).set(entry);
    });
  }

  /* Desactiva (superadmin, cross-tenant) a un usuario puntual de un
     laboratorio cliente — usado desde "Resolver Límite de Usuarios" en
     Laboratorios Cliente, cuando un laboratorio quedó con más usuarios
     activos que los que permite su plan (ej. reactivó usuarios sin que
     nadie se diera cuenta) y el superadmin ayuda a dejarlo dentro de su
     límite sin que el laboratorio tenga que entrar a hacerlo él mismo.
     Mismo patrón que promoverUsuarioAAdmin: solo toca el campo "activo"
     (merge) y deja registro en el auditLog de ESE laboratorio. */
  function desactivarUsuarioTenant(tenantId, userId, nombreUsuario) {
    if (!firebaseDisponible()) return Promise.reject(errorFirebaseNoDisponible());
    var db = global.BIO_FB.db;
    return db.collection("tenants").doc(tenantId).collection("users").doc(userId).set({ activo: false }, { merge: true }).then(function () {
      var entry = {
        id: uid("log"), tenantId: tenantId, fecha: nowISO(), usuario: "Soporte BIOsoft", rol: "superadmin",
        accion: "TOGGLE_USER", entidad: "usuario", entidadId: userId,
        detalle: "Desactivó al usuario " + (nombreUsuario || userId) + " para ajustar el laboratorio a su límite de usuarios del plan."
      };
      return db.collection("tenants").doc(tenantId).collection("auditLog").doc(entry.id).set(entry);
    });
  }

  /* Diagnóstico de acceso (superadmin): un usuario puede tener su cuenta de
     Firebase Auth funcionando perfectamente (login exitoso, contraseña
     correcta) y aun así no poder entrar, porque loginReal() necesita
     ADEMÁS un documento userProfiles/{uid} que apunte al tenant correcto.
     Ese documento se crea solo una vez al aprovisionar la cuenta — si se
     perdió, quedó apuntando a otro laboratorio, o nunca se creó, no hay
     forma de arreglarlo desde la app salvo con esta herramienta. Para cada
     usuario del laboratorio devuelve si ese enlace está bien, roto o
     ausente. */
  function diagnosticarAccesoTenant(tenantId) {
    if (!firebaseDisponible()) return Promise.reject(errorFirebaseNoDisponible());
    var db = global.BIO_FB.db;
    return listUsuariosTenantOnce(tenantId).then(function (usuarios) {
      return Promise.all(usuarios.map(function (u) {
        return db.collection("userProfiles").doc(u.id).get().then(function (doc) {
          var perfil = doc.exists ? doc.data() : null;
          var estado = !perfil ? "sin_perfil" : perfil.tenantId !== tenantId ? "otro_tenant" : "ok";
          return { usuario: u, perfil: perfil, estado: estado };
        });
      }));
    });
  }
  /* Recrea/corrige el documento userProfiles/{uid} del usuario para que
     vuelva a apuntar a este laboratorio con su rol actual — la reparación
     concreta para los estados "sin_perfil" y "otro_tenant" de arriba. */
  function repararPerfilAcceso(tenantId, usuario) {
    if (!firebaseDisponible()) return Promise.reject(errorFirebaseNoDisponible());
    var db = global.BIO_FB.db;
    return db.collection("userProfiles").doc(usuario.id).set({ tenantId: tenantId, rol: usuario.rol }).then(function () {
      var entry = {
        id: uid("log"), tenantId: tenantId, fecha: nowISO(), usuario: "Soporte BIOsoft", rol: "superadmin",
        accion: "REPAIR_USER_PROFILE", entidad: "usuario", entidadId: usuario.id,
        detalle: "Reparó el perfil de acceso de " + (usuario.nombre || usuario.username) + " para que quedara enlazado a este laboratorio."
      };
      return db.collection("tenants").doc(tenantId).collection("auditLog").doc(entry.id).set(entry);
    });
  }

  /* Reparación remota (superadmin) de los permisos operativos de TODO el
     personal de un laboratorio, de un solo clic — para cuando un laboratorio
     reporta fallas de acceso de su personal y no tiene sentido pedirle que
     edite usuario por usuario. Pacientes/Órdenes/Resultados (borrador o
     preliminar) de Recepción/Auxiliar/Asistente ya NO dependen de ningún
     permiso guardado en el usuario (ver router.js -> ALLOWED_ROUTES): son
     parte de su acceso base para cualquier laboratorio, así que esta
     reparación ya no tiene nada que tocarles. Lo único que sigue siendo
     configurable por usuario es el Bacteriólogo(a)/Bioanalista, que aquí
     recibe TODOS los permisos adicionales disponibles para su rol y TODAS
     las secciones del laboratorio marcadas (para que pueda capturar y
     validar cualquier examen, además de crear pacientes/órdenes).
     firestore.rules solo deja al superadmin tocar exactamente estos dos
     campos (rol, permisosExtra, secciones) de un usuario ajeno — nunca su
     contraseña, firma ni el resto de sus datos. */
  function repararPermisosOperativos(tenantId) {
    if (!firebaseDisponible()) return Promise.reject(errorFirebaseNoDisponible());
    var db = global.BIO_FB.db;
    return Promise.all([
      tenantsColl().doc(tenantId).get().then(function (doc) { return doc.data(); }),
      listUsuariosTenantOnce(tenantId)
    ]).then(function (res) {
      var tenant = res[0], usuarios = res[1];
      var todasLasSecciones = BIO_CATALOG.seccionesEfectivas(tenant).map(function (s) { return s.id; });
      var todosLosPermisosBact = (global.BIO_ROUTER ? global.BIO_ROUTER.permisosExtraDisponiblesParaRol("bacteriologo", tenant) : BIO_CATALOG.PERMISOS_EXTRA_DISPONIBLES)
        .filter(function (p) { return !p.soloCO || (tenant && tenant.pais === "CO"); })
        .map(function (p) { return p.route; });
      var actualizados = [];
      usuarios.forEach(function (u) {
        if (u.rol === "bacteriologo") {
          var faltanSecciones = todasLasSecciones.some(function (s) { return !u.secciones || u.secciones.indexOf(s) === -1; });
          var faltanPermisos = todosLosPermisosBact.some(function (p) { return !u.permisosExtra || u.permisosExtra.indexOf(p) === -1; });
          if (faltanSecciones || faltanPermisos) actualizados.push({ u: u, patch: { secciones: todasLasSecciones, permisosExtra: todosLosPermisosBact } });
        }
      });
      if (!actualizados.length) return { totalUsuarios: usuarios.length, reparados: 0 };
      return Promise.all(actualizados.map(function (a) {
        return db.collection("tenants").doc(tenantId).collection("users").doc(a.u.id).set(a.patch, { merge: true });
      })).then(function () {
        var entry = {
          id: uid("log"), tenantId: tenantId, fecha: nowISO(), usuario: "Soporte BIOsoft", rol: "superadmin",
          accion: "REPAIR_OPERATIONAL_PERMISSIONS", entidad: "usuario", entidadId: tenantId,
          detalle: "Reparó los permisos operativos de " + actualizados.length + " usuario(s): bacteriólogos/bioanalistas con todas las secciones y permisos adicionales."
        };
        return db.collection("tenants").doc(tenantId).collection("auditLog").doc(entry.id).set(entry);
      }).then(function () {
        return { totalUsuarios: usuarios.length, reparados: actualizados.length };
      });
    });
  }

  /* Al recargar la página, sessionStorage conserva la sesión pero realCache
     se pierde (es memoria, no disco). Espera a que Firebase confirme que la
     sesión de Auth sigue viva y vuelve a poblar realCache sin pedir clave. */
  function waitForAuthReady() {
    return new Promise(function (resolve) {
      var settled = false;
      var unsub = global.BIO_FB.auth.onAuthStateChanged(function (u) {
        if (settled) return;
        settled = true;
        resolve(u);
        if (typeof unsub === "function") unsub();
      });
    });
  }
  function restoreRealtime(tenantId) {
    return waitForAuthReady().then(function (user) {
      if (!user) throw new Error("La sesión de Firebase expiró.");
      return initRealtime(tenantId);
    });
  }
  function restoreRealtimePortalAliado(tenantId, convenioId) {
    return waitForAuthReady().then(function (user) {
      if (!user) throw new Error("La sesión de Firebase expiró.");
      return initRealtimePortalAliado(tenantId, convenioId);
    });
  }
  /* Igual que restoreRealtime, pero para el superadmin (que no tiene tenant):
     solo confirma que Firebase Auth sigue vivo, sin poblar ningún espejo. */
  function restoreSuperadminSession() {
    return waitForAuthReady().then(function (user) {
      if (!user) throw new Error("La sesión de Firebase expiró.");
      MODE = "real";
      return true;
    });
  }

  function uid(prefix) {
    return (prefix ? prefix + "-" : "") + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function nowISO() {
    return new Date().toISOString();
  }

  function firmaDemo(texto) {
    return "data:image/svg+xml;utf8," + encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="220" height="70">' +
      '<text x="8" y="46" font-family="\'Segoe Script\', \'Brush Script MT\', cursive" font-size="30" fill="#1e3a8a" transform="rotate(-4 10 45)">' + texto + "</text></svg>"
    );
  }

  function loadDemoDB() {
    var raw = localStorage.getItem(DB_KEY);
    if (!raw) return null;
    try { return JSON.parse(raw); } catch (e) { return null; }
  }

  function loadDB() {
    // El superadmin real no tiene tenant propio (realCache queda null): se le
    // devuelve una base vacía en vez de null para que ninguna vista truene.
    if (MODE === "real") return realCache || emptyDB();
    return loadDemoDB();
  }

  function saveDB(db) {
    if (MODE === "real") { realCache = db; return; }
    localStorage.setItem(DB_KEY, JSON.stringify(db));
  }

  function emptyDB() {
    return {
      tenants: {}, users: [], patients: [], orders: [], auditLog: [], qcControles: [], qcLecturas: [], preciosExamenes: [], cotizaciones: [],
      reglasRemarketing: [], remarketingContactos: [], insumos: [], recetasReactivos: [], kardexInventario: [], examenesPersonalizados: [],
      ripsGenerados: [], facturasGeneradas: [], convenios: [], convenioPrecios: [], consentimientos: [], examenesReferencia: [], paquetesExamenes: [],
      medicosRemitentes: [], medicoTarifasExamen: [], convenioPagos: [], cajaTurnos: [],
      cuentasContables: [], asientosContables: []
    };
  }

  // ---------------------------------------------------------------------
  // SEED DE DATOS DE DEMOSTRACIÓN
  // ---------------------------------------------------------------------
  // Antes había UN solo laboratorio demo ("demo", tenant.pais="CO" fijo) —
  // cualquier prospecto que entrara a "Ver Demo Gratis" veía siempre la
  // versión colombiana (EPS, RIPS, Resolución 3100, pesos colombianos),
  // sin importar qué país hubiera elegido en el modal de captura de
  // WhatsApp (ver js/demo-whatsapp-capture.js), que ya pedía el país pero
  // nunca lo usaba para nada más que guardar el lead. Un prospecto de
  // Venezuela viendo "EPS"/"RIPS" en su demo (conceptos que no existen
  // ahí) no es un detalle menor — genera dudas justo en el momento de
  // decidir. Ahora se siembran VARIOS laboratorios demo, uno por país
  // (CO/VE/EC/MX + uno genérico "Internacional" para cualquier otro país),
  // cada uno con tenant.pais correcto — el resto de la app YA se adapta
  // sola por tenant.pais en todas partes (RIPS/EPS solo CO, Cashea solo
  // VE, SRI solo EC, DIAN/SENIAT/SRI/SAT en el contrato — ver
  // pdf-contrato.js), así que con el tenant correcto todo lo demás cae en
  // su lugar automáticamente. router.js elige cuál de estos tenants usar
  // según el país que el visitante eligió en el modal (ver
  // BIO_DEMO_WA.credencialesDemoPorPais). El tenant "demo" (Colombia)
  // conserva el MISMO id y las MISMAS credenciales de siempre
  // (admin.demo/laura.gomez/andres.rios/recepcion.demo) para no romper
  // nada que ya dependa de ellas (role-tabs de app.html, enlaces
  // existentes con #demo).
  function seedIfEmpty() {
    var db = loadDB();
    if (db) return db;
    db = emptyDB();

    var today = new Date();
    // Las órdenes (y el historial de QC/inventario) se ubican relativas al
    // momento exacto de la siembra, no a una hora fija del día, para que
    // siempre queden en el pasado sin importar a qué hora se cargue la
    // demo — de lo contrario, si se entra muy temprano en la mañana, una
    // fechaOrden fija (ej. "08:15") podría quedar en el futuro frente a
    // "ahora", dando tiempos de entrega negativos que se descartan y dejan
    // el KPI de Productividad Mensual en "—".
    function horasAntes(h) { return new Date(today.getTime() - h * 36e5).toISOString(); }
    function diasAntes(n) { return new Date(today.getTime() - n * 864e5); }

    function item(examId, estado, valores, validador, fechaValidacion) {
      return {
        examId: examId, seccion: BIO_CATALOG.examenPorId(examId).seccion, estado: estado, valores: valores || [], observaciones: "",
        validadoPor: validador ? validador.nombre : "", validadoPorUserId: validador ? validador.id : "", fechaValidacion: fechaValidacion || "",
        ingresadoPor: "", fechaIngreso: "", version: 1, correcciones: [],
        remitido: false, laboratorioRemision: "", pdfRemitidoDataUrl: "", pdfRemitidoNombre: ""
      };
    }

    // ---- Control de Calidad: controles con ~N días de historial, para que
    // la demo muestre la gráfica de Levey-Jennings y el estado de las
    // reglas de Westgard con datos reales en vez de un módulo vacío. ----
    function seedControlQC(tenantId, usuarioNombre, seccion, analitoCodigo, nivel, lote, media, ds, dias, vencimientoDias, ultimoValor) {
      var control = { id: uid("qcc"), tenantId: tenantId, seccion: seccion, analitoCodigo: analitoCodigo, nivel: nivel, lote: lote, media: media, ds: ds, vencimiento: diasAntes(-vencimientoDias).toISOString().slice(0, 10), activo: true, creadoEn: nowISO() };
      db.qcControles.push(control);
      var historial = [];
      for (var i = dias; i >= 1; i--) {
        var fecha = diasAntes(i);
        var valor = i === 1 && typeof ultimoValor === "number" ? ultimoValor : Math.round((media + (Math.random() - 0.5) * ds * 1.6) * 100) / 100;
        historial.push(valor);
        var resultado = BIO_QC.evaluar(historial, media, ds);
        db.qcLecturas.push({
          id: uid("qcl"), tenantId: tenantId, controlId: control.id, fecha: fecha.toISOString(), valor: valor,
          usuario: usuarioNombre, z: resultado.z, reglas: resultado.reglas, estado: resultado.estado, creadoEn: fecha.toISOString()
        });
      }
      return control;
    }

    // ---- Inventario y Reactivos: insumos de ejemplo (uno deliberadamente
    // bajo de stock, para mostrar la alerta), con su kardex, en vez de un
    // módulo vacío. ----
    function seedInsumo(tenantId, usuarioNombre, nombre, categoria, unidadMedida, stockActual, stockMinimo, costoUnitario, proveedor, lote, vencimientoDias) {
      var ins = {
        id: uid("ins"), tenantId: tenantId, nombre: nombre, categoria: categoria, unidadMedida: unidadMedida,
        stockActual: stockActual, stockMinimo: stockMinimo, costoUnitario: costoUnitario, proveedor: proveedor, lote: lote,
        fechaVencimiento: vencimientoDias ? diasAntes(-vencimientoDias).toISOString().slice(0, 10) : "",
        creadoEn: nowISO(), actualizadoEn: nowISO()
      };
      db.insumos.push(ins);
      db.kardexInventario.push({
        id: uid("kdx"), tenantId: tenantId, insumoId: ins.id, fecha: diasAntes(20).toISOString(), tipo: "entrada",
        cantidad: stockActual, motivo: "Compra inicial de inventario", saldoAnterior: 0, saldoNuevo: stockActual, costoUnitario: costoUnitario, usuario: usuarioNombre
      });
      return ins;
    }

    // ---- Cotizador: precio de referencia para todos los exámenes del
    // catálogo (compartido entre todos los países — el catálogo de
    // exámenes es uno solo), para que la Lista de Precios y el cotizador
    // no aparezcan vacíos ("Sin precio") en ninguna demo. "escala" ajusta
    // el orden de magnitud de los números al tipo de moneda de cada país
    // (pesos/bolívares vs. dólares vs. pesos mexicanos), para que los
    // precios se vean realistas y no como "$55.000 dólares" por un
    // hemograma. ----
    function hashFNV1a(s) { var h = 0x811c9dc5; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return h >>> 0; }
    var ESCALA_PRECIO = {
      // { base nivel 1, base nivel 2, por parámetro, variación por hash, redondeo }
      COP: { n1: 22000, n2: 55000, porParam: 1800, variacion: 9000, redondeo: 500 },
      USD: { n1: 12, n2: 32, porParam: 1.2, variacion: 14, redondeo: 1 },
      MXN: { n1: 220, n2: 600, porParam: 22, variacion: 160, redondeo: 10 }
    };
    function sembrarPreciosCatalogo(tenantId, escalaCod) {
      var e = ESCALA_PRECIO[escalaCod] || ESCALA_PRECIO.COP;
      BIO_CATALOG.EXAMENES.forEach(function (ex) {
        // El precio base sube con la complejidad del examen (nivel CUPS y
        // cantidad de parámetros que reporta), y una variación por hash le
        // da a cada examen un valor propio en vez de precios idénticos.
        var base = (ex.nivel === 2 ? e.n2 : e.n1) + (ex.parametros ? ex.parametros.length : 1) * e.porParam;
        var precio = Math.round((base + (hashFNV1a(ex.id) % e.variacion)) / e.redondeo) * e.redondeo;
        db.preciosExamenes.push({ id: uid("prc"), tenantId: tenantId, examId: ex.id, precio: precio, actualizadoEn: nowISO() });
      });
    }

    // ---- Consentimiento Informado: uno ya firmado sobre la primera orden
    // de cada laboratorio demo, para que el módulo se vea con contenido
    // real (y una firma dibujada de verdad) en vez de vacío. ----
    function seedConsentimiento(tenant, orden, paciente, nombreProfesional, firmaIniciales) {
      var firmaCanvas = document.createElement("canvas");
      firmaCanvas.width = 220; firmaCanvas.height = 70;
      var ctx = firmaCanvas.getContext("2d");
      ctx.fillStyle = "#1e3a8a";
      ctx.font = "italic 30px 'Segoe Script', 'Brush Script MT', cursive";
      ctx.save(); ctx.translate(10, 46); ctx.rotate(-4 * Math.PI / 180); ctx.fillText(firmaIniciales, 0, 0); ctx.restore();
      db.consentimientos.push({
        id: uid("cons"), tenantId: tenant.id, orderId: orden.id, patientId: paciente.id, creadoPor: orden.creadoPor,
        procedimiento: "venopuncion",
        examenes: orden.examenes.map(function (ex) { return { examId: ex.examId, nombre: BIO_CATALOG.examenPorId(ex.examId).nombre }; }),
        numeroOrden: orden.numeroOrden,
        tenantNombre: tenant.nombre, tenantNit: tenant.nit, tenantPais: tenant.pais,
        tenantDireccion: tenant.direccion, tenantTelefonos: tenant.telefonos, tenantCodigoREPS: tenant.codigoREPS,
        tenantLogoDataUrl: tenant.logoDataUrl, tenantColorPrimario: tenant.colorPrimario,
        pacienteNombre: [paciente.primerNombre, paciente.segundoNombre, paciente.primerApellido, paciente.segundoApellido].filter(Boolean).join(" "),
        pacienteDocumento: paciente.tipoDocumento + " " + paciente.numeroDocumento,
        estado: "firmado",
        firmaPacienteDataUrl: firmaCanvas.toDataURL("image/png"),
        nombreFirmante: paciente.primerNombre + " " + paciente.primerApellido, documentoFirmante: paciente.tipoDocumento + " " + paciente.numeroDocumento, relacionFirmante: "paciente",
        nombreProfesional: nombreProfesional,
        fechaFirma: orden.fechaOrden, creadoEn: orden.fechaOrden
      });
    }

    // =======================================================================
    // Construye UN laboratorio demo completo (tenant + usuarios + pacientes +
    // órdenes + QC + precios + inventario + consentimiento) a partir de un
    // "cfg" con todo lo que varía por país. Se usa una vez por cada país
    // soportado (ver llamadas al final de esta función).
    // =======================================================================
    function construirLabDemo(cfg) {
      var tid = cfg.tenantId;
      db.tenants[tid] = Object.assign({
        id: tid,
        nombre: "Laboratorio Clínico DEMO BIOsoft",
        slogan: "Precisión, calidez y confianza en cada resultado",
        logoDataUrl: "assets/logo-biosoft.png",
        colorPrimario: "#f97316",
        colorSecundario: "#2e1065",
        claveAdmin: "ADMIN2026",
        mostrarPrecioOrden: true,
        creadoEn: nowISO()
      }, cfg.tenant);

      var uAdmin = Object.assign({ id: uid("usr"), tenantId: tid, rol: "admin", secciones: [], fotoUrl: "assets/avatars/admin-mujer.svg", activo: true, creadoEn: nowISO() }, cfg.uAdmin);
      var uProf1 = Object.assign({ id: uid("usr"), tenantId: tid, rol: "bacteriologo", fotoUrl: "assets/avatars/bacteriologa.svg", activo: true, creadoEn: nowISO() }, cfg.uProf1);
      uProf1.firmaDataUrl = firmaDemo(cfg.uProf1.firmaIniciales);
      var uProf2 = Object.assign({ id: uid("usr"), tenantId: tid, rol: "bacteriologo", fotoUrl: "assets/avatars/bacteriologo.svg", activo: true, creadoEn: nowISO() }, cfg.uProf2);
      uProf2.firmaDataUrl = firmaDemo(cfg.uProf2.firmaIniciales);
      var uRecep = Object.assign({ id: uid("usr"), tenantId: tid, rol: "recepcion", secciones: [], fotoUrl: "assets/avatars/recepcion.svg", activo: true, creadoEn: nowISO() }, cfg.uRecep);
      db.users.push(uAdmin, uProf1, uProf2, uRecep);

      var pacientes = cfg.pacientes.map(function (pd) {
        var p = Object.assign({ id: uid("pac"), tenantId: tid, telefono: "", observaciones: "", creadoEn: nowISO(), creadoPor: uRecep.username }, pd);
        db.patients.push(p);
        return p;
      });

      var ordenes = cfg.ordenes(pacientes, uProf1, uProf2, uRecep, item, horasAntes).map(function (o) {
        return Object.assign({ id: uid("ord"), tenantId: tid, enviado: false, fechaEnvio: "", creadoEn: nowISO(), creadoPor: uRecep.username }, o);
      });
      db.orders.push.apply(db.orders, ordenes);

      seedConsentimiento(db.tenants[tid], ordenes[0], pacientes[0], uRecep.nombre, cfg.firmaConsentimiento);

      cfg.qc.forEach(function (q) {
        seedControlQC(tid, uProf1.nombre, q.seccion, q.analito, q.nivel, q.lote, q.media, q.ds, q.dias, q.vencimientoDias, q.ultimoValor);
      });

      sembrarPreciosCatalogo(tid, cfg.escalaPrecio);

      var insumosSembrados = cfg.insumos.map(function (i) {
        return seedInsumo(tid, uAdmin.nombre, i.nombre, i.categoria, i.unidadMedida, i.stockActual, i.stockMinimo, i.costoUnitario, i.proveedor, i.lote || "", i.vencimientoDias || 0);
      });
      if (cfg.receta) {
        db.recetasReactivos.push.apply(db.recetasReactivos, cfg.receta(insumosSembrados));
      }

      db.auditLog.push({ id: uid("log"), tenantId: tid, fecha: nowISO(), usuario: "Sistema", rol: "sistema", accion: "SEED_DEMO", entidad: "sistema", entidadId: tid, detalle: "Datos de demostración inicializados." });
      return { tenantId: tid, adminUsername: uAdmin.username };
    }

    // ---- 🇨🇴 Colombia — mismo id/credenciales de siempre ("demo",
    // admin.demo/laura.gomez/andres.rios/recepcion.demo), mismo contenido
    // que la demo original. ----
    construirLabDemo({
      tenantId: "demo",
      escalaPrecio: "COP",
      firmaConsentimiento: "M. Rojas",
      tenant: {
        nit: "900123456-7", pais: "CO", direccion: "Cra 45 # 12 - 34, Bogotá D.C.",
        telefonos: "(601) 555 0101 · 300 555 0101", email: "contacto@labdemo.com", sitioWeb: "www.labdemo.com", nivel: 2,
        resolucionHabilitacion: "Resolución 000000 de 2024 - Secretaría de Salud", codigoREPS: "1100100000-01",
        bacteriologoResponsable: { nombre: "Laura Gómez Pérez", registro: "TP-BACT 12345 CTBBTQ" },
        // Muestra en la demo cómo se ve el equivalente en otra moneda en la
        // Lista de Precios del Cotizador y en Órdenes, en vez de dejarlo
        // desactivado.
        monedaAdicional: { codigo: "USD", tasa: 4000, actualizada: nowISO() }
      },
      uAdmin: { username: "admin.demo", password: "Demo2026*", nombre: "Carolina Restrepo (Administradora)" },
      uProf1: { username: "laura.gomez", password: "Bacterio2026*", nombre: "Laura Gómez Pérez", secciones: ["hematologia", "coagulacion", "banco", "quimica", "uroanalisis", "coprologia", "pruebasrapidas", "gases"], registroProfesional: "TP-BACT 12345 CTBBTQ", firmaIniciales: "Laura Gómez" },
      uProf2: { username: "andres.rios", password: "Bacterio2026*", nombre: "Andrés Ríos Molano", secciones: ["inmunologia", "microbiologia", "hormonas", "marcadores", "especiales"], registroProfesional: "TP-BACT 67890 CTBBTQ", firmaIniciales: "A. Ríos M." },
      uRecep: { username: "recepcion.demo", password: "Recepcion2026*", nombre: "Juliana Torres (Recepción)" },
      pacientes: [
        { tipoDocumento: "CC", numeroDocumento: "1010123456", primerNombre: "María", segundoNombre: "Fernanda", primerApellido: "Rojas", segundoApellido: "Cárdenas", fechaNacimiento: "1990-04-12", sexo: "Femenino", pais: "CO", ciudad: "Bogotá D.C.", direccion: "Calle 80 # 20-15", celular: "3011234567", email: "maria.rojas@example.com", tipoAfiliacion: "Contributivo", eps: "Nueva EPS", medicoRemitente: "Dr. Jorge Salamanca", procedencia: "Ambulatorio", ocupacion: "Contadora" },
        { tipoDocumento: "CC", numeroDocumento: "79345678", primerNombre: "Carlos", primerApellido: "Martínez", segundoApellido: "López", fechaNacimiento: "1975-11-02", sexo: "Masculino", pais: "CO", ciudad: "Bogotá D.C.", direccion: "Av. Suba # 100-20", celular: "3157654321", email: "carlos.martinez@example.com", tipoAfiliacion: "Medicina Prepagada", eps: "Sanitas", medicoRemitente: "Dra. Ana Beltrán", procedencia: "Consulta Externa", ocupacion: "Ingeniero" },
        { tipoDocumento: "TI", numeroDocumento: "1102345678", primerNombre: "Valentina", primerApellido: "Pérez", segundoApellido: "Gómez", fechaNacimiento: "2010-06-20", sexo: "Femenino", pais: "CO", ciudad: "Chía", direccion: "Cra 10 # 5-40", telefono: "6018765432", celular: "3201122334", tipoAfiliacion: "Subsidiado", eps: "Coosalud", medicoRemitente: "Dr. Fabián Niño", procedencia: "Urgencias", ocupacion: "Estudiante" },
        { tipoDocumento: "VCI", numeroDocumento: "V-18234567", primerNombre: "José", segundoNombre: "Luis", primerApellido: "Fernández", fechaNacimiento: "1988-01-15", sexo: "Masculino", pais: "VE", ciudad: "Bogotá D.C.", direccion: "Calle 63 # 9-30", celular: "3187778899", email: "jose.fernandez@example.com", tipoAfiliacion: "Particular", eps: "Particular", medicoRemitente: "Dra. Ana Beltrán", procedencia: "Ambulatorio", ocupacion: "Comerciante", observaciones: "Paciente migrante, sin afiliación aún" }
      ],
      ordenes: function (p, uProf1, uProf2, uRecep, item, horasAntes) {
        return [
          { numeroOrden: "20260001", patientId: p[0].id, fechaOrden: horasAntes(6), prioridad: "Rutina", procedencia: "Ambulatorio", medicoRemitente: "Dr. Jorge Salamanca", diagnostico: "Control anual",
            examenes: [
              item("HEM-001", "validado", [
                { codigo: "HB", valor: "13.2" }, { codigo: "HTO", valor: "40" }, { codigo: "LEU", valor: "6.8" },
                { codigo: "NEUT", valor: "55" }, { codigo: "LINF", valor: "35" }, { codigo: "MONO", valor: "5" },
                { codigo: "EOS", valor: "3" }, { codigo: "BASO", valor: "1" }, { codigo: "PLT", valor: "260" },
                { codigo: "VCM", valor: "88" }, { codigo: "HCM", valor: "29" }, { codigo: "CHCM", valor: "34" }, { codigo: "RDW", valor: "12.8" }
              ], uProf1, nowISO()),
              item("QUI-001", "validado", [{ codigo: "GLU", valor: "128" }], uProf1, nowISO()),
              item("QUI-008", "validado", [{ codigo: "CREA", valor: "0.9" }], uProf1, nowISO())
            ], estadoGeneral: "validado", enviado: true, fechaEnvio: nowISO(), valorCobrar: 95000 },
          { numeroOrden: "20260002", patientId: p[1].id, fechaOrden: horasAntes(5), prioridad: "Rutina", procedencia: "Consulta Externa", medicoRemitente: "Dra. Ana Beltrán", diagnostico: "Chequeo lipídico",
            examenes: [
              item("QUI-004", "validado", [{ codigo: "COLT", valor: "215" }], uProf1, nowISO()),
              item("QUI-005", "validado", [{ codigo: "HDL", valor: "38" }], uProf1, nowISO()),
              item("QUI-006", "validado", [{ codigo: "LDL", valor: "142" }], uProf1, nowISO()),
              item("QUI-007", "validado", [{ codigo: "TGD", valor: "190" }], uProf1, nowISO()),
              item("URO-001", "pendiente", [])
            // Ejemplo en vivo del descuento puntual al crear una orden (ver
            // "Descuento" en Nueva Orden, views-orders.js) — para que la
            // demo muestre esta función funcionando con datos reales, no
            // solo el código fuente.
            ], estadoGeneral: "parcial", valorCobrar: 150000, subtotalAntesDescuento: 170000, descuentoTipo: "valor", descuentoValorIngresado: 20000, descuentoMonto: 20000 },
          { numeroOrden: "20260003", patientId: p[2].id, fechaOrden: horasAntes(3.5), prioridad: "Urgente", procedencia: "Urgencias", medicoRemitente: "Dr. Fabián Niño", diagnostico: "Síndrome febril + disuria",
            examenes: [item("MIC-001", "pendiente", []), item("HEM-001", "pendiente", [])], estadoGeneral: "pendiente", valorCobrar: 110000 },
          { numeroOrden: "20260004", patientId: p[3].id, fechaOrden: horasAntes(2), prioridad: "Rutina", procedencia: "Ambulatorio", medicoRemitente: "Dra. Ana Beltrán", diagnostico: "Evaluación tiroidea y prostática",
            examenes: [
              item("HOR-001", "validado", [{ codigo: "TSH", valor: "2.1" }], uProf2, nowISO()),
              item("HOR-002", "validado", [{ codigo: "T4L", valor: "1.2" }], uProf2, nowISO()),
              item("MAR-001", "preliminar", [{ codigo: "PSA", valor: "1.8" }])
            ], estadoGeneral: "parcial", valorCobrar: 180000 }
        ];
      },
      qc: [
        { seccion: "quimica", analito: "GLU", nivel: "Normal", lote: "QC-GLU-25B", media: 100, ds: 5, dias: 18, vencimientoDias: 120 },
        { seccion: "quimica", analito: "COLT", nivel: "Patológico Alto", lote: "QC-COLT-25A", media: 220, ds: 12, dias: 15, vencimientoDias: 90 },
        // El último punto de este control queda deliberadamente en 2.3 DS
        // para mostrar en la demo cómo BIOsoft detecta y explica un aviso
        // de Westgard.
        { seccion: "hematologia", analito: "HB", nivel: "Normal", lote: "QC-HB-25C", media: 13.5, ds: 0.4, dias: 18, vencimientoDias: 150, ultimoValor: 13.5 + 2.3 * 0.4 }
      ],
      insumos: [
        { nombre: "Reactivo Glucosa (kit 100 tests)", categoria: "Reactivo", unidadMedida: "kits", stockActual: 8, stockMinimo: 3, costoUnitario: 185000, proveedor: "Human de Colombia", lote: "GLU-2026-04", vencimientoDias: 300 },
        { nombre: "Control de Hematología Nivel Normal (vial 5 mL)", categoria: "Control", unidadMedida: "viales", stockActual: 4, stockMinimo: 2, costoUnitario: 95000, proveedor: "Bio-Rad", lote: "QC-HB-25C", vencimientoDias: 150 },
        { nombre: "Tubos EDTA (lavanda) x100", categoria: "Material", unidadMedida: "unidades", stockActual: 240, stockMinimo: 100, costoUnitario: 850, proveedor: "BD Vacutainer", lote: "EDTA-2026-01" },
        { nombre: "Tiras Reactivas de Orina (frasco x100)", categoria: "Reactivo", unidadMedida: "frascos", stockActual: 2, stockMinimo: 3, costoUnitario: 145000, proveedor: "Roche Diagnostics", lote: "URO-2026-02", vencimientoDias: 200 },
        { nombre: "Guantes de Nitrilo Talla M (caja x100)", categoria: "Insumo", unidadMedida: "cajas", stockActual: 15, stockMinimo: 5, costoUnitario: 32000, proveedor: "Distrimédica" },
        { nombre: "Puntas para Pipeta 200µL (bolsa x1000)", categoria: "Material", unidadMedida: "bolsas", stockActual: 6, stockMinimo: 2, costoUnitario: 58000, proveedor: "Distrimédica" }
      ],
      receta: function (ins) {
        var saldoTirasPrevio = ins[3].stockActual + 1;
        db.kardexInventario.push({
          id: uid("kdx"), tenantId: "demo", insumoId: ins[3].id, fecha: diasAntes(2).toISOString(), tipo: "salida",
          cantidad: 1, motivo: "Consumo por examen (Uroanálisis)", saldoAnterior: saldoTirasPrevio, saldoNuevo: ins[3].stockActual,
          costoUnitario: ins[3].costoUnitario, examId: "URO-001", usuario: "Sistema (automático)"
        });
        return [
          { id: uid("rec"), tenantId: "demo", examId: "QUI-001", insumoId: ins[0].id, cantidad: 0.01 },
          { id: uid("rec"), tenantId: "demo", examId: "HEM-001", insumoId: ins[1].id, cantidad: 0.05 }
        ];
      }
    });

    // ---- 🇻🇪 Venezuela — SENIAT (no DIAN), sin EPS/RIPS, Cashea
    // disponible como forma de pago, precios en USD (muy común en
    // laboratorios venezolanos por la inflación del bolívar). ----
    construirLabDemo({
      tenantId: "demo-ve",
      escalaPrecio: "USD",
      firmaConsentimiento: "G. Querales",
      tenant: {
        nit: "J-312345678-5", pais: "VE", direccion: "Av. Francisco de Miranda, Urb. Chacao, Caracas",
        telefonos: "(0212) 555 0101 · 0414 555 0101", email: "contacto@labdemove.com", sitioWeb: "www.labdemove.com", nivel: 2,
        resolucionHabilitacion: "Registro Sanitario ante el MPPS N° 00000 (2024)",
        bacteriologoResponsable: { nombre: "María Fernanda Uzcátegui", registro: "MPPS 123456 / CBV 7890" },
        monedaBase: "USD"
      },
      uAdmin: { username: "admin.demo.ve", password: "Demo2026*", nombre: "Gabriela Peña (Administradora)" },
      uProf1: { username: "maria.uzcategui", password: "Demo2026*", nombre: "María Fernanda Uzcátegui", secciones: ["hematologia", "coagulacion", "banco", "quimica", "uroanalisis", "coprologia", "pruebasrapidas", "gases"], registroProfesional: "MPPS 123456 / CBV 7890", firmaIniciales: "M. Uzcátegui" },
      uProf2: { username: "luis.marquez", password: "Demo2026*", nombre: "Luis Enrique Márquez", secciones: ["inmunologia", "microbiologia", "hormonas", "marcadores", "especiales"], registroProfesional: "MPPS 654321 / CBV 4567", firmaIniciales: "L. Márquez" },
      uRecep: { username: "asistente.demo.ve", password: "Demo2026*", nombre: "Génesis Querales (Asistente)" },
      pacientes: [
        { tipoDocumento: "VCI", numeroDocumento: "V-18234567", primerNombre: "Gabriela", segundoNombre: "Alejandra", primerApellido: "Pérez", segundoApellido: "Rondón", fechaNacimiento: "1992-03-18", sexo: "Femenino", pais: "VE", ciudad: "Caracas", direccion: "Res. Las Mercedes, Torre B, Piso 4", celular: "4141234567", email: "gabriela.perez@example.com", tipoAfiliacion: "Seguro Privado", medicoRemitente: "Dr. Ramón Oropeza", procedencia: "Ambulatorio", ocupacion: "Abogada" },
        { tipoDocumento: "VCI", numeroDocumento: "V-9876543", primerNombre: "Miguel", segundoNombre: "Ángel", primerApellido: "Silva", segundoApellido: "Torrealba", fechaNacimiento: "1968-07-09", sexo: "Masculino", pais: "VE", ciudad: "Caracas", direccion: "Urb. La Candelaria, Calle Este 4", celular: "4241112233", tipoAfiliacion: "Particular", medicoRemitente: "Dra. Carolina Ibarra", procedencia: "Consulta Externa", ocupacion: "Comerciante" },
        { tipoDocumento: "ECI", numeroDocumento: "E-82345671", primerNombre: "Daniela", primerApellido: "Gómez", segundoApellido: "Rivas", fechaNacimiento: "2015-09-02", sexo: "Femenino", pais: "VE", ciudad: "Caracas", direccion: "Urb. El Paraíso, Ca. 3", celular: "4169998877", tipoAfiliacion: "IVSS", medicoRemitente: "Dr. Ramón Oropeza", procedencia: "Urgencias", ocupacion: "Estudiante" }
      ],
      ordenes: function (p, uProf1, uProf2, uRecep, item, horasAntes) {
        return [
          { numeroOrden: "20260001", patientId: p[0].id, fechaOrden: horasAntes(7), prioridad: "Rutina", procedencia: "Ambulatorio", medicoRemitente: "Dr. Ramón Oropeza", diagnostico: "Control anual",
            examenes: [
              item("HEM-001", "validado", [
                { codigo: "HB", valor: "12.8" }, { codigo: "HTO", valor: "38" }, { codigo: "LEU", valor: "7.1" },
                { codigo: "PLT", valor: "245" }
              ], uProf1, nowISO()),
              item("QUI-001", "validado", [{ codigo: "GLU", valor: "92" }], uProf1, nowISO())
            ], estadoGeneral: "validado", enviado: true, fechaEnvio: nowISO(), valorCobrar: 18 },
          { numeroOrden: "20260002", patientId: p[1].id, fechaOrden: horasAntes(4), prioridad: "Rutina", procedencia: "Consulta Externa", medicoRemitente: "Dra. Carolina Ibarra", diagnostico: "Chequeo lipídico y renal",
            examenes: [
              item("QUI-004", "validado", [{ codigo: "COLT", valor: "198" }], uProf1, nowISO()),
              item("QUI-006", "validado", [{ codigo: "LDL", valor: "130" }], uProf1, nowISO()),
              item("QUI-008", "pendiente", [])
            // Mismo ejemplo de descuento que en la demo de Colombia, para
            // mostrar que la función funciona igual en cualquier país.
            ], estadoGeneral: "parcial", valorCobrar: 35, subtotalAntesDescuento: 42, descuentoTipo: "valor", descuentoValorIngresado: 7, descuentoMonto: 7 },
          { numeroOrden: "20260003", patientId: p[2].id, fechaOrden: horasAntes(2), prioridad: "Urgente", procedencia: "Urgencias", medicoRemitente: "Dr. Ramón Oropeza", diagnostico: "Síndrome febril",
            examenes: [item("HEM-001", "pendiente", []), item("MIC-001", "pendiente", [])], estadoGeneral: "pendiente", valorCobrar: 22 }
        ];
      },
      qc: [
        { seccion: "quimica", analito: "GLU", nivel: "Normal", lote: "QC-GLU-25B", media: 100, ds: 5, dias: 15, vencimientoDias: 120 },
        { seccion: "hematologia", analito: "HB", nivel: "Normal", lote: "QC-HB-25C", media: 13.5, ds: 0.4, dias: 15, vencimientoDias: 150 }
      ],
      insumos: [
        { nombre: "Reactivo Glucosa (kit 100 tests)", categoria: "Reactivo", unidadMedida: "kits", stockActual: 6, stockMinimo: 3, costoUnitario: 48, proveedor: "Human de Venezuela", lote: "GLU-2026-04", vencimientoDias: 300 },
        { nombre: "Tubos EDTA (lavanda) x100", categoria: "Material", unidadMedida: "unidades", stockActual: 180, stockMinimo: 100, costoUnitario: 0.2, proveedor: "BD Vacutainer" },
        { nombre: "Tiras Reactivas de Orina (frasco x100)", categoria: "Reactivo", unidadMedida: "frascos", stockActual: 2, stockMinimo: 3, costoUnitario: 35, proveedor: "Roche Diagnostics", vencimientoDias: 200 },
        { nombre: "Guantes de Nitrilo Talla M (caja x100)", categoria: "Insumo", unidadMedida: "cajas", stockActual: 12, stockMinimo: 5, costoUnitario: 8, proveedor: "Distribuidora Médica Caracas" }
      ]
    });

    // ---- 🇪🇨 Ecuador — SRI (pantalla propia de Facturación, no DIAN),
    // sin EPS/RIPS, dólar (moneda oficial). ----
    construirLabDemo({
      tenantId: "demo-ec",
      escalaPrecio: "USD",
      firmaConsentimiento: "P. Chuquimarca",
      tenant: {
        nit: "1792345678001", pais: "EC", direccion: "Av. Amazonas y Naciones Unidas, Quito",
        telefonos: "(02) 555 0101 · 099 555 0101", email: "contacto@labdemoec.com", sitioWeb: "www.labdemoec.com", nivel: 2,
        resolucionHabilitacion: "Permiso de Funcionamiento ARCSA N° 00000-LAB-2024",
        bacteriologoResponsable: { nombre: "Paola Chuquimarca Lema", registro: "MSP 12345" }
      },
      uAdmin: { username: "admin.demo.ec", password: "Demo2026*", nombre: "Andrea Salazar (Administradora)" },
      uProf1: { username: "paola.chuquimarca", password: "Demo2026*", nombre: "Paola Chuquimarca Lema", secciones: ["hematologia", "coagulacion", "banco", "quimica", "uroanalisis", "coprologia", "pruebasrapidas", "gases"], registroProfesional: "MSP 12345", firmaIniciales: "P. Chuquimarca" },
      uProf2: { username: "daniel.vera", password: "Demo2026*", nombre: "Daniel Vera Jácome", secciones: ["inmunologia", "microbiologia", "hormonas", "marcadores", "especiales"], registroProfesional: "MSP 54321", firmaIniciales: "D. Vera" },
      uRecep: { username: "asistente.demo.ec", password: "Demo2026*", nombre: "Katherine Mora (Asistente)" },
      pacientes: [
        { tipoDocumento: "CI", numeroDocumento: "1712345678", primerNombre: "Katherine", segundoNombre: "Nicole", primerApellido: "Mora", segundoApellido: "Suárez", fechaNacimiento: "1995-05-21", sexo: "Femenino", pais: "EC", ciudad: "Quito", direccion: "Sector La Carolina, Calle N34", celular: "0991234567", email: "katherine.mora@example.com", tipoAfiliacion: "IESS", medicoRemitente: "Dr. Mauricio Peñaherrera", procedencia: "Ambulatorio", ocupacion: "Diseñadora" },
        { tipoDocumento: "CI", numeroDocumento: "1709876543", primerNombre: "Javier", primerApellido: "Cevallos", segundoApellido: "Arias", fechaNacimiento: "1972-12-03", sexo: "Masculino", pais: "EC", ciudad: "Quito", direccion: "Sector Cumbayá, Av. Interoceánica", celular: "0987654321", tipoAfiliacion: "Seguro Privado", medicoRemitente: "Dra. Gabriela Ponce", procedencia: "Consulta Externa", ocupacion: "Arquitecto" },
        { tipoDocumento: "CI", numeroDocumento: "1723456789", primerNombre: "Isabella", primerApellido: "Torres", segundoApellido: "Reyes", fechaNacimiento: "2012-02-14", sexo: "Femenino", pais: "EC", ciudad: "Quito", direccion: "Sector El Inca", celular: "0998887766", tipoAfiliacion: "Particular", medicoRemitente: "Dr. Mauricio Peñaherrera", procedencia: "Urgencias", ocupacion: "Estudiante" }
      ],
      ordenes: function (p, uProf1, uProf2, uRecep, item, horasAntes) {
        return [
          { numeroOrden: "20260001", patientId: p[0].id, fechaOrden: horasAntes(6), prioridad: "Rutina", procedencia: "Ambulatorio", medicoRemitente: "Dr. Mauricio Peñaherrera", diagnostico: "Control anual",
            examenes: [
              item("HEM-001", "validado", [{ codigo: "HB", valor: "13.0" }, { codigo: "HTO", valor: "39" }, { codigo: "LEU", valor: "6.5" }], uProf1, nowISO()),
              item("QUI-001", "validado", [{ codigo: "GLU", valor: "85" }], uProf1, nowISO())
            ], estadoGeneral: "validado", enviado: true, fechaEnvio: nowISO(), valorCobrar: 20 },
          { numeroOrden: "20260002", patientId: p[1].id, fechaOrden: horasAntes(4), prioridad: "Rutina", procedencia: "Consulta Externa", medicoRemitente: "Dra. Gabriela Ponce", diagnostico: "Chequeo ejecutivo",
            examenes: [
              item("QUI-004", "validado", [{ codigo: "COLT", valor: "205" }], uProf1, nowISO()),
              item("QUI-005", "validado", [{ codigo: "HDL", valor: "42" }], uProf1, nowISO()),
              item("HOR-001", "pendiente", [])
            ], estadoGeneral: "parcial", valorCobrar: 48 },
          { numeroOrden: "20260003", patientId: p[2].id, fechaOrden: horasAntes(1.5), prioridad: "Urgente", procedencia: "Urgencias", medicoRemitente: "Dr. Mauricio Peñaherrera", diagnostico: "Disuria",
            examenes: [item("URO-001", "pendiente", [])], estadoGeneral: "pendiente", valorCobrar: 12 }
        ];
      },
      qc: [
        { seccion: "quimica", analito: "GLU", nivel: "Normal", lote: "QC-GLU-25B", media: 100, ds: 5, dias: 15, vencimientoDias: 120 },
        { seccion: "hematologia", analito: "HB", nivel: "Normal", lote: "QC-HB-25C", media: 13.5, ds: 0.4, dias: 15, vencimientoDias: 150 }
      ],
      insumos: [
        { nombre: "Reactivo Glucosa (kit 100 tests)", categoria: "Reactivo", unidadMedida: "kits", stockActual: 7, stockMinimo: 3, costoUnitario: 45, proveedor: "Human Ecuador", vencimientoDias: 300 },
        { nombre: "Tubos EDTA (lavanda) x100", categoria: "Material", unidadMedida: "unidades", stockActual: 200, stockMinimo: 100, costoUnitario: 0.22, proveedor: "BD Vacutainer" },
        { nombre: "Tiras Reactivas de Orina (frasco x100)", categoria: "Reactivo", unidadMedida: "frascos", stockActual: 3, stockMinimo: 3, costoUnitario: 32, proveedor: "Roche Diagnostics", vencimientoDias: 200 },
        { nombre: "Guantes de Nitrilo Talla M (caja x100)", categoria: "Insumo", unidadMedida: "cajas", stockActual: 10, stockMinimo: 5, costoUnitario: 9, proveedor: "Distrimédica Quito" }
      ]
    });

    // ---- 🇲🇽 México — SAT (no DIAN/SENIAT), sin EPS/RIPS, IMSS/ISSSTE
    // como afiliación, pesos mexicanos. ----
    construirLabDemo({
      tenantId: "demo-mx",
      escalaPrecio: "MXN",
      firmaConsentimiento: "R. Hinojosa",
      tenant: {
        nit: "LDB240101AB1", pais: "MX", direccion: "Av. Insurgentes Sur 1234, Col. Del Valle, Ciudad de México",
        telefonos: "(55) 5555 0101 · 55 5555 0101", email: "contacto@labdemomx.com", sitioWeb: "www.labdemomx.com", nivel: 2,
        resolucionHabilitacion: "Aviso de Funcionamiento COFEPRIS N° 00000/2024",
        bacteriologoResponsable: { nombre: "Rodrigo Hinojosa Beltrán", registro: "Céd. Prof. 1234567" }
      },
      uAdmin: { username: "admin.demo.mx", password: "Demo2026*", nombre: "Mariana Reséndiz (Administradora)" },
      uProf1: { username: "rodrigo.hinojosa", password: "Demo2026*", nombre: "Rodrigo Hinojosa Beltrán", secciones: ["hematologia", "coagulacion", "banco", "quimica", "uroanalisis", "coprologia", "pruebasrapidas", "gases"], registroProfesional: "Céd. Prof. 1234567", firmaIniciales: "R. Hinojosa" },
      uProf2: { username: "fernanda.ochoa", password: "Demo2026*", nombre: "Fernanda Ochoa Villalba", secciones: ["inmunologia", "microbiologia", "hormonas", "marcadores", "especiales"], registroProfesional: "Céd. Prof. 7654321", firmaIniciales: "F. Ochoa" },
      uRecep: { username: "asistente.demo.mx", password: "Demo2026*", nombre: "Itzel Flores (Auxiliar)" },
      pacientes: [
        { tipoDocumento: "INE", numeroDocumento: "FLGI920315HDFLRR01", primerNombre: "Itzel", segundoNombre: "Guadalupe", primerApellido: "Flores", segundoApellido: "García", fechaNacimiento: "1992-03-15", sexo: "Femenino", pais: "MX", ciudad: "Ciudad de México", direccion: "Col. Roma Norte, Calle Orizaba 45", celular: "5512345678", email: "itzel.flores@example.com", tipoAfiliacion: "Seguro Privado", medicoRemitente: "Dr. Alejandro Ramírez", procedencia: "Ambulatorio", ocupacion: "Mercadóloga" },
        { tipoDocumento: "INE", numeroDocumento: "MOCJ650920HDFRRV05", primerNombre: "Javier", primerApellido: "Moreno", segundoApellido: "Cervantes", fechaNacimiento: "1965-09-20", sexo: "Masculino", pais: "MX", ciudad: "Ciudad de México", direccion: "Col. Nápoles, Av. Insurgentes 980", celular: "5587654321", tipoAfiliacion: "IMSS", medicoRemitente: "Dra. Paulina Soto", procedencia: "Consulta Externa", ocupacion: "Contador" },
        { tipoDocumento: "CURP", numeroDocumento: "TORS180612MDFRYN03", primerNombre: "Sofía", primerApellido: "Torres", segundoApellido: "Reyna", fechaNacimiento: "2018-06-12", sexo: "Femenino", pais: "MX", ciudad: "Ciudad de México", direccion: "Col. Condesa, Calle Amsterdam 210", celular: "5599887766", tipoAfiliacion: "ISSSTE", medicoRemitente: "Dr. Alejandro Ramírez", procedencia: "Urgencias", ocupacion: "N/A" }
      ],
      ordenes: function (p, uProf1, uProf2, uRecep, item, horasAntes) {
        return [
          { numeroOrden: "20260001", patientId: p[0].id, fechaOrden: horasAntes(6), prioridad: "Rutina", procedencia: "Ambulatorio", medicoRemitente: "Dr. Alejandro Ramírez", diagnostico: "Control anual",
            examenes: [
              item("HEM-001", "validado", [{ codigo: "HB", valor: "13.4" }, { codigo: "HTO", valor: "41" }, { codigo: "LEU", valor: "6.2" }], uProf1, nowISO()),
              item("QUI-001", "validado", [{ codigo: "GLU", valor: "95" }], uProf1, nowISO())
            ], estadoGeneral: "validado", enviado: true, fechaEnvio: nowISO(), valorCobrar: 320 },
          { numeroOrden: "20260002", patientId: p[1].id, fechaOrden: horasAntes(4), prioridad: "Rutina", procedencia: "Consulta Externa", medicoRemitente: "Dra. Paulina Soto", diagnostico: "Chequeo ejecutivo",
            examenes: [
              item("QUI-004", "validado", [{ codigo: "COLT", valor: "210" }], uProf1, nowISO()),
              item("QUI-007", "validado", [{ codigo: "TGD", valor: "165" }], uProf1, nowISO()),
              item("HOR-001", "pendiente", [])
            ], estadoGeneral: "parcial", valorCobrar: 680 },
          { numeroOrden: "20260003", patientId: p[2].id, fechaOrden: horasAntes(2), prioridad: "Urgente", procedencia: "Urgencias", medicoRemitente: "Dr. Alejandro Ramírez", diagnostico: "Síndrome febril",
            examenes: [item("HEM-001", "pendiente", []), item("MIC-001", "pendiente", [])], estadoGeneral: "pendiente", valorCobrar: 410 }
        ];
      },
      qc: [
        { seccion: "quimica", analito: "GLU", nivel: "Normal", lote: "QC-GLU-25B", media: 100, ds: 5, dias: 15, vencimientoDias: 120 },
        { seccion: "hematologia", analito: "HB", nivel: "Normal", lote: "QC-HB-25C", media: 13.5, ds: 0.4, dias: 15, vencimientoDias: 150 }
      ],
      insumos: [
        { nombre: "Reactivo Glucosa (kit 100 tests)", categoria: "Reactivo", unidadMedida: "kits", stockActual: 9, stockMinimo: 3, costoUnitario: 950, proveedor: "Human de México", vencimientoDias: 300 },
        { nombre: "Tubos EDTA (lavanda) x100", categoria: "Material", unidadMedida: "unidades", stockActual: 260, stockMinimo: 100, costoUnitario: 4.5, proveedor: "BD Vacutainer" },
        { nombre: "Tiras Reactivas de Orina (frasco x100)", categoria: "Reactivo", unidadMedida: "frascos", stockActual: 2, stockMinimo: 3, costoUnitario: 720, proveedor: "Roche Diagnostics", vencimientoDias: 200 },
        { nombre: "Guantes de Nitrilo Talla M (caja x100)", categoria: "Insumo", unidadMedida: "cajas", stockActual: 18, stockMinimo: 5, costoUnitario: 165, proveedor: "Distribuidora Médica CDMX" }
      ]
    });

    // ---- 🌎 Internacional — cualquier otro país: sin reclamar ninguna
    // norma/autoridad local (nada de DIAN/SENIAT/SRI/SAT, ninguna
    // resolución inventada), precios en USD como referencia neutra.
    // tenant.pais queda vacío a propósito: así TODOS los condicionales
    // "=== CO/VE/EC/MX" del resto de la app caen solos a su versión
    // genérica, sin tener que listar este caso en cada uno. ----
    construirLabDemo({
      tenantId: "demo-intl",
      escalaPrecio: "USD",
      firmaConsentimiento: "A. Reyes",
      tenant: {
        nit: "", pais: "", direccion: "Centro Médico Internacional, Of. 501",
        telefonos: "+1 555 010 0101", email: "contacto@labdemo.com", sitioWeb: "www.labdemo.com", nivel: 2,
        resolucionHabilitacion: "",
        bacteriologoResponsable: { nombre: "Alejandra Reyes Londoño", registro: "Licencia profesional vigente" }
      },
      uAdmin: { username: "admin.demo.intl", password: "Demo2026*", nombre: "Alejandra Reyes Londoño (Administradora)" },
      uProf1: { username: "especialista1.demo", password: "Demo2026*", nombre: "Alejandra Reyes Londoño", secciones: ["hematologia", "coagulacion", "banco", "quimica", "uroanalisis", "coprologia", "pruebasrapidas", "gases"], registroProfesional: "Licencia profesional vigente", firmaIniciales: "A. Reyes" },
      uProf2: { username: "especialista2.demo", password: "Demo2026*", nombre: "Tomás Herrera Duque", secciones: ["inmunologia", "microbiologia", "hormonas", "marcadores", "especiales"], registroProfesional: "Licencia profesional vigente", firmaIniciales: "T. Herrera" },
      uRecep: { username: "recepcion.demo.intl", password: "Demo2026*", nombre: "Camila Duarte (Recepción)" },
      pacientes: [
        { tipoDocumento: "PA", numeroDocumento: "AB1234567", primerNombre: "Camila", primerApellido: "Duarte", segundoApellido: "Soto", fechaNacimiento: "1991-01-22", sexo: "Femenino", pais: "", ciudad: "Ciudad Principal", direccion: "Calle Central 100", celular: "5551230101", email: "camila.duarte@example.com", tipoAfiliacion: "Particular", medicoRemitente: "Dr. Tomás Herrera", procedencia: "Ambulatorio", ocupacion: "Profesional" },
        { tipoDocumento: "PA", numeroDocumento: "CD7654321", primerNombre: "Andrés", primerApellido: "Londoño", segundoApellido: "Vélez", fechaNacimiento: "1980-06-14", sexo: "Masculino", pais: "", ciudad: "Ciudad Principal", direccion: "Avenida Norte 250", celular: "5551230102", tipoAfiliacion: "Seguro Privado", medicoRemitente: "Dra. Alejandra Reyes", procedencia: "Consulta Externa", ocupacion: "Empresario" },
        { tipoDocumento: "PA", numeroDocumento: "EF2468135", primerNombre: "Valeria", primerApellido: "Vélez", segundoApellido: "Rojas", fechaNacimiento: "2008-11-30", sexo: "Femenino", pais: "", ciudad: "Ciudad Principal", direccion: "Calle Sur 75", celular: "5551230103", tipoAfiliacion: "Particular", medicoRemitente: "Dr. Tomás Herrera", procedencia: "Urgencias", ocupacion: "Estudiante" }
      ],
      ordenes: function (p, uProf1, uProf2, uRecep, item, horasAntes) {
        return [
          { numeroOrden: "20260001", patientId: p[0].id, fechaOrden: horasAntes(6), prioridad: "Rutina", procedencia: "Ambulatorio", medicoRemitente: "Dr. Tomás Herrera", diagnostico: "Control anual",
            examenes: [
              item("HEM-001", "validado", [{ codigo: "HB", valor: "13.1" }, { codigo: "HTO", valor: "39" }, { codigo: "LEU", valor: "6.9" }], uProf1, nowISO()),
              item("QUI-001", "validado", [{ codigo: "GLU", valor: "90" }], uProf1, nowISO())
            ], estadoGeneral: "validado", enviado: true, fechaEnvio: nowISO(), valorCobrar: 25 },
          { numeroOrden: "20260002", patientId: p[1].id, fechaOrden: horasAntes(4), prioridad: "Rutina", procedencia: "Consulta Externa", medicoRemitente: "Dra. Alejandra Reyes", diagnostico: "Chequeo ejecutivo",
            examenes: [
              item("QUI-004", "validado", [{ codigo: "COLT", valor: "200" }], uProf1, nowISO()),
              item("HOR-001", "pendiente", [])
            ], estadoGeneral: "parcial", valorCobrar: 42 },
          { numeroOrden: "20260003", patientId: p[2].id, fechaOrden: horasAntes(2), prioridad: "Urgente", procedencia: "Urgencias", medicoRemitente: "Dr. Tomás Herrera", diagnostico: "Síndrome febril",
            examenes: [item("HEM-001", "pendiente", []), item("MIC-001", "pendiente", [])], estadoGeneral: "pendiente", valorCobrar: 28 }
        ];
      },
      qc: [
        { seccion: "quimica", analito: "GLU", nivel: "Normal", lote: "QC-GLU-25B", media: 100, ds: 5, dias: 15, vencimientoDias: 120 },
        { seccion: "hematologia", analito: "HB", nivel: "Normal", lote: "QC-HB-25C", media: 13.5, ds: 0.4, dias: 15, vencimientoDias: 150 }
      ],
      insumos: [
        { nombre: "Reactivo Glucosa (kit 100 tests)", categoria: "Reactivo", unidadMedida: "kits", stockActual: 7, stockMinimo: 3, costoUnitario: 50, proveedor: "Human", vencimientoDias: 300 },
        { nombre: "Tubos EDTA (lavanda) x100", categoria: "Material", unidadMedida: "unidades", stockActual: 200, stockMinimo: 100, costoUnitario: 0.25, proveedor: "BD Vacutainer" },
        { nombre: "Tiras Reactivas de Orina (frasco x100)", categoria: "Reactivo", unidadMedida: "frascos", stockActual: 3, stockMinimo: 3, costoUnitario: 38, proveedor: "Roche Diagnostics", vencimientoDias: 200 },
        { nombre: "Guantes de Nitrilo Talla M (caja x100)", categoria: "Insumo", unidadMedida: "cajas", stockActual: 10, stockMinimo: 5, costoUnitario: 10, proveedor: "Distribuidora Médica" }
      ]
    });

    // El superadmin sigue siendo único/global (no pertenece a ningún
    // tenant), igual que siempre.
    db.users.push({ id: uid("usr"), tenantId: null, username: "biosoft", password: "BIOsoft#2026", nombre: "Soporte BIOsoft", rol: "superadmin", secciones: [], activo: true, creadoEn: nowISO() });

    saveDB(db);
    return db;
  }

  // ---------------------------------------------------------------------
  // AUDITORÍA
  // ---------------------------------------------------------------------
  function addAudit(tenantId, usuario, rol, accion, entidad, entidadId, detalle, extra) {
    var entry = { id: uid("log"), tenantId: tenantId, fecha: nowISO(), usuario: usuario, rol: rol, accion: accion, entidad: entidad, entidadId: entidadId, detalle: detalle };
    if (extra) entry.extra = extra;
    // El superadmin no tiene laboratorio (tenantId null): no hay dónde espejar el log localmente.
    if (!tenantId) return entry;
    var db = loadDB();
    db.auditLog.unshift(entry);
    saveDB(db);
    fbWrite("auditLog", entry.id, entry);
    return entry;
  }

  function listAudit(tenantId) {
    var db = loadDB();
    return db.auditLog.filter(function (a) { return tenantId ? a.tenantId === tenantId : true; });
  }

  // auditLog NO se sincroniza en tiempo real dentro de initRealtime() (ver
  // ese comentario) porque crece para siempre y solo lo necesita el
  // Administrador, al entrar a "Trazabilidad" — rarísima vez el resto del
  // personal. Esta lectura puntual (una sola vez, solo cuando de verdad se
  // visita esa pantalla) reemplaza esa sincronización permanente para TODOS
  // los usuarios en cada inicio de sesión. Devuelve una promesa (a
  // diferencia de listAudit(), que sigue sirviendo igual para el modo demo,
  // donde todo ya está en memoria local sin costo de red).
  function listAuditRemoto() {
    if (!firebaseDisponible()) return Promise.reject(errorFirebaseNoDisponible());
    return fbColl("auditLog").get().then(function (snap) {
      var out = [];
      snap.forEach(function (doc) { out.push(doc.data()); });
      return out;
    });
  }

  // ---------------------------------------------------------------------
  // TENANTS (LABORATORIOS CLIENTE)
  // ---------------------------------------------------------------------
  function listTenants() {
    var db = loadDB();
    return Object.keys(db.tenants).map(function (k) { return db.tenants[k]; });
  }
  function getTenant(id) {
    var db = loadDB();
    return db.tenants[id];
  }
  function saveTenant(tenant) {
    var db = loadDB();
    db.tenants[tenant.id] = tenant;
    saveDB(db);
    fbWriteTenant(tenant);
  }
  /* Actualiza SOLO los campos indicados en patch, tanto en la copia local
     (localStorage/realCache) como en Firestore (merge, sin reemplazar el
     documento). Úsala siempre que solo se estén editando algunos campos de
     un tenant ya existente, para no arriesgarse a borrar datos guardados
     por otra sesión/pestaña mientras esta tenía una copia desactualizada. */
  // Caso real que motivó lo de _fbPromise: en modo real, la escritura a
  // Firestore de fbUpdateTenant() siempre fue "fire and forget" — si
  // fallaba (ej. el documento superó el límite de 1 MiB de Firestore por
  // un logo sin comprimir, o un permission-denied), quien llamó a
  // updateTenant() nunca se enteraba, porque este devuelve el objeto ya
  // actualizado LOCALMENTE de forma síncrona, sin esperar nada. Eso hacía
  // que pantallas como "Configuración del Laboratorio" mostraran "Guardado"
  // aunque el cambio jamás llegara a Firestore. Los ~30 llamados que ya
  // existían y que no revisan el resultado no cambian de comportamiento
  // (siguen recibiendo el objeto sincrónico de siempre); el que SÍ quiera
  // confirmar el guardado real puede usar el resultado._fbPromise que se
  // agrega aquí. El .catch(no-op) sobre la promesa original evita que
  // Chrome marque "unhandled promise rejection" para esos ~30 llamados que
  // no la leen.
  function updateTenant(tenantId, patch) {
    var db = loadDB();
    var actual = db.tenants[tenantId] || { id: tenantId };
    var actualizado = Object.assign({}, actual, patch, { id: tenantId });
    db.tenants[tenantId] = actualizado;
    saveDB(db);
    invalidarCacheTenantsGlobal();
    var promesaFirestore;
    // El SDK de Firestore puede lanzar de forma SÍNCRONA (no como promesa
    // rechazada) ante datos que rechaza — por ejemplo, un valor
    // `undefined` en cualquier campo (ver limpiarUndefined arriba, que ya
    // cubre ese caso puntual) u otro motivo de validación que no se haya
    // previsto. Si eso pasara igual, sin este try/catch la excepción
    // rompería updateTenant() por completo ahí mismo, dejando a quien
    // llamó sin ninguna promesa que esperar — exactamente el bug real que
    // dejaba el botón de Configuración en "Guardando…" para siempre, sin
    // que el límite de 8 segundos alcanzara siquiera a activarse.
    try {
      promesaFirestore = fbUpdateTenant(tenantId, patch);
    } catch (e) {
      console.error("BIOsoft: fbUpdateTenant lanzó de forma síncrona ->", e);
      promesaFirestore = Promise.reject(e);
    }
    promesaFirestore.catch(function () {});
    actualizado._fbPromise = promesaFirestore;
    return actualizado;
  }

  // ---------------------------------------------------------------------
  // EQUIPOS CONECTADOS (módulo LIS: interfaz con analizadores como Mindray,
  // Dirui, Dymind, Maglumi, Rayto, u otro compatible con ASTM E1394) — el
  // administrador registra cada equipo aquí, obtiene una clave de interfaz,
  // y esa clave se usa para configurar el middleware que corre junto al
  // equipo físico. Esto también es lo que habilita el cobro adicional por
  // equipo en los planes que no lo traen incluido (ver BIO_PLANES).
  // ---------------------------------------------------------------------
  function agregarEquipoConectado(tenant, datos) {
    tenant.equiposConectados = tenant.equiposConectados || [];
    var id = "EQ_" + Date.now().toString(36).toUpperCase();
    var claveInterfaz = "bio_" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-6);
    var nuevo = Object.assign({ id: id, activo: true, claveInterfaz: claveInterfaz, creadoEn: nowISO(), usuarioInterfazEmail: "" }, datos);
    tenant.equiposConectados.push(nuevo);
    return nuevo;
  }
  function eliminarEquipoConectado(tenant, equipoId) {
    tenant.equiposConectados = (tenant.equiposConectados || []).filter(function (e) { return e.id !== equipoId; });
  }

  /* Perfiles de impresora/tamaño de etiqueta (ver "Impresoras y Tamaños de
     Etiqueta" en Configuración) — un laboratorio puede tener varios (una
     impresora en Recepción, otra en el área de toma de muestras, etc.) y
     elegir cuál usar cada vez que imprime stickers. Solo uno puede quedar
     marcado como predeterminado a la vez. */
  function agregarPerfilEtiqueta(tenant, datos) {
    tenant.perfilesEtiqueta = tenant.perfilesEtiqueta || [];
    var id = "LBL_" + Date.now().toString(36).toUpperCase();
    var nuevo = Object.assign({ id: id, creadoEn: nowISO() }, datos);
    if (nuevo.predeterminado) tenant.perfilesEtiqueta.forEach(function (p) { p.predeterminado = false; });
    tenant.perfilesEtiqueta.push(nuevo);
    return nuevo;
  }
  function eliminarPerfilEtiqueta(tenant, perfilId) {
    tenant.perfilesEtiqueta = (tenant.perfilesEtiqueta || []).filter(function (p) { return p.id !== perfilId; });
  }

  /* Descuentos preestablecidos (ver "Descuentos Preestablecidos" en
     Configuración → Operación) — lo que un cajero/auxiliar con el permiso
     restringido activado (user.descuentoSoloPreestablecidos, ver
     views-admin.js) puede elegir en Nueva Orden en vez de escribir un
     descuento libre. */
  function agregarDescuentoPreestablecido(tenant, datos) {
    tenant.descuentosPreestablecidos = tenant.descuentosPreestablecidos || [];
    var nuevo = { id: "DESC_" + Date.now().toString(36).toUpperCase(), nombre: datos.nombre, tipo: datos.tipo, valor: datos.valor };
    tenant.descuentosPreestablecidos.push(nuevo);
    return nuevo;
  }
  function eliminarDescuentoPreestablecido(tenant, descuentoId) {
    tenant.descuentosPreestablecidos = (tenant.descuentosPreestablecidos || []).filter(function (d) { return d.id !== descuentoId; });
  }

  /* Métodos de pago propios del laboratorio (ver "Métodos de Pago" en
     Configuración → Operación, y C.metodosPagoEfectivos/labelMetodoPago en
     catalog.js) — además de los de siempre (Efectivo, Transferencia,
     Tarjeta, Pago Móvil, Zelle, Cashea en Venezuela), cualquier laboratorio
     puede agregar el suyo propio (ej. "Zinli", "Binance", "Pago QR") sin
     que BIOsoft tenga que salir a programarlo. */
  function agregarMetodoPagoPersonalizado(tenant, nombre) {
    tenant.metodosPagoPersonalizados = tenant.metodosPagoPersonalizados || [];
    var codigo = BIO_CATALOG.slugMetodoPago(nombre, tenant.metodosPagoPersonalizados);
    var nuevo = { codigo: codigo, nombre: (nombre || "").trim() };
    tenant.metodosPagoPersonalizados.push(nuevo);
    return nuevo;
  }
  function eliminarMetodoPagoPersonalizado(tenant, codigo) {
    tenant.metodosPagoPersonalizados = (tenant.metodosPagoPersonalizados || []).filter(function (m) { return m.codigo !== codigo; });
  }

  function createTenant(data) {
    var db = loadDB();
    var id = uid("lab");
    var tenant = Object.assign({
      id: id, nivel: 1, colorPrimario: "#f97316", colorSecundario: "#2e1065", logoDataUrl: "",
      claveAdmin: "ADMIN" + Math.floor(1000 + Math.random() * 9000), creadoEn: nowISO()
    }, data, { id: id });
    db.tenants[id] = tenant;
    saveDB(db);
    invalidarCacheTenantsGlobal();
    return tenant;
  }

  // ---------------------------------------------------------------------
  // USUARIOS
  // ---------------------------------------------------------------------
  function listUsers(tenantId) {
    var db = loadDB();
    return db.users.filter(function (u) { return tenantId ? u.tenantId === tenantId : true; });
  }
  function findUser(username) {
    // Siempre revisa la tabla Demo (localStorage), sin importar el MODE actual:
    // se usa para decidir si un intento de login es un usuario demo, incluso
    // si ya hay (o hubo) una sesión real activa en esta misma pestaña.
    var db = loadDemoDB();
    if (!db) return null;
    return db.users.filter(function (u) { return u.username.toLowerCase() === String(username).toLowerCase(); })[0];
  }
  function createUser(data) {
    var db = loadDB();
    var user = Object.assign({ id: uid("usr"), activo: true, secciones: [], creadoEn: nowISO() }, data);
    db.users.push(user);
    saveDB(db);
    fbWrite("users", user.id, user);
    return user;
  }
  function updateUser(id, patch) {
    var db = loadDB();
    var u = db.users.filter(function (x) { return x.id === id; })[0];
    if (!u) return null;
    Object.assign(u, patch);
    saveDB(db);
    fbWrite("users", u.id, u);
    return u;
  }
  /* Solo pensado para corregir un usuario que se creó por error (cuenta
     duplicada, se equivocó de persona) — se niega si ya validó/firmó
     algún examen alguna vez, porque borrarlo dejaría esos informes ya
     entregados sin poder volver a mostrar quién los firmó (nombre,
     registro profesional, firma — ver firmantesDe en pdf.js, que busca al
     usuario por su id). Para alguien que ya trabajó pero ya no debe tener
     acceso, "Desactivar" (el botón de al lado) es lo correcto: conserva su
     historial de validaciones intacto, solo le quita el acceso. */
  function deleteUser(id) {
    var db = loadDB();
    var user0 = db.users.filter(function (u) { return u.id === id; })[0];
    if (user0 && user0.rol === "admin") return { ok: false, error: "No se puede eliminar a un Administrador." };
    var yaValido = db.orders.some(function (o) {
      return (o.examenes || []).some(function (ex) { return ex.validadoPorUserId === id; });
    });
    if (yaValido) return { ok: false, error: "Este usuario ya validó resultados — no se puede eliminar (desactívalo para quitarle el acceso sin perder su historial de firmas)." };
    var user = db.users.filter(function (u) { return u.id === id; })[0];
    db.users = db.users.filter(function (u) { return u.id !== id; });
    saveDB(db);
    fbDelete("users", id);
    return { ok: true, user: user };
  }

  // ---------------------------------------------------------------------
  // PACIENTES
  // ---------------------------------------------------------------------
  function listPatients(tenantId) {
    var db = loadDB();
    return db.patients.filter(function (p) { return p.tenantId === tenantId; }).sort(function (a, b) { return b.creadoEn.localeCompare(a.creadoEn); });
  }
  function getPatient(id) {
    var db = loadDB();
    return db.patients.filter(function (p) { return p.id === id; })[0];
  }
  function createPatient(data) {
    var db = loadDB();
    var p = Object.assign({ id: uid("pac"), creadoEn: nowISO() }, data);
    db.patients.push(p);
    saveDB(db);
    fbWrite("patients", p.id, p);
    incrementarContadorTenant(p.tenantId, "contadorPacientes", 1);
    return p;
  }
  function updatePatient(id, patch) {
    var db = loadDB();
    var p = db.patients.filter(function (x) { return x.id === id; })[0];
    if (!p) return null;
    Object.assign(p, patch);
    saveDB(db);
    fbWrite("patients", p.id, p);
    return p;
  }
  /* Solo pensado para corregir un paciente que se creó por error (dato
     duplicado, se equivocó de persona al digitar) — por eso se niega si
     ya tiene alguna orden asociada: borrar ahí dejaría órdenes/resultados
     "huérfanos" señalando a un paciente que ya no existe. El llamador
     (views-dashboard-patients.js) ya revisa esto antes de mostrar el
     botón de confirmar, pero se repite aquí para que no se pueda saltar
     escribiendo directo a la consola. */
  function deletePatient(id) {
    var db = loadDB();
    var tieneOrdenes = db.orders.some(function (o) { return o.patientId === id; });
    if (tieneOrdenes) return { ok: false, error: "Este paciente ya tiene órdenes registradas — no se puede eliminar." };
    var paciente = db.patients.filter(function (p) { return p.id === id; })[0];
    db.patients = db.patients.filter(function (p) { return p.id !== id; });
    saveDB(db);
    fbDelete("patients", id);
    if (paciente) incrementarContadorTenant(paciente.tenantId, "contadorPacientes", -1);
    return { ok: true };
  }

  // ---------------------------------------------------------------------
  // ÓRDENES / RESULTADOS
  // ---------------------------------------------------------------------
  function listOrders(tenantId) {
    var db = loadDB();
    return db.orders.filter(function (o) { return o.tenantId === tenantId; }).sort(function (a, b) { return b.fechaOrden.localeCompare(a.fechaOrden); });
  }
  function getOrder(id) {
    var db = loadDB();
    return db.orders.filter(function (o) { return o.id === id; })[0];
  }
  function getOrderByNumero(tenantId, numeroOrden) {
    var db = loadDB();
    return db.orders.filter(function (o) { return o.tenantId === tenantId && o.numeroOrden === String(numeroOrden); })[0];
  }
  // Estados que ya se consideran "entregados" en algún grado (preliminar
  // cuenta: ya se le pudo haber enviado al paciente como anticipo) — un
  // resultado automático del equipo NUNCA los sobrescribe en silencio,
  // igual que hacen las interfaces LIS bidireccionales de laboratorios
  // grandes: solo un bacteriólogo humano puede corregir un resultado ya
  // reportado, nunca una retransmisión del equipo.
  var EXAMEN_ESTADOS_CERRADOS_A_EQUIPO = ["preliminar", "validado", "remitido"];
  // Ventana de antigüedad máxima de una orden para aceptarle un resultado
  // automático del equipo. Sin este control, un mensaje repetido o
  // atascado en el buffer del equipo (ej. tras un apagón, un reinicio, o
  // una cubeta vieja que quedó en cola) podría reescribir silenciosamente
  // una orden de hace semanas que ya se le entregó al paciente — el mismo
  // riesgo que las interfaces bidireccionales de los LIS grandes evitan
  // haciendo que el equipo solo pueda resultar órdenes que el propio LIS
  // le confirmó como pendientes DEL DÍA (host query). Aquí, sin query
  // bidireccional, el resguardo equivalente es rechazar por antigüedad y
  // dejarlo trazado para que un humano lo revise, en vez de aplicarlo
  // solo o perderlo en silencio.
  var HORAS_MAX_ANTIGUEDAD_ORDEN_EQUIPO = 96; // 4 días — cubre fines de semana/festivos sin ser tan laxo que pierda su propósito.

  function recibirResultadoEquipo(tenantId, numeroOrden, examId, valoresPorCodigo, equipoNombre) {
    var order = getOrderByNumero(tenantId, numeroOrden);
    if (!order) return { ok: false, error: "No se encontró la orden " + numeroOrden + " en este laboratorio." };
    var ex = order.examenes.filter(function (e) { return e.examId === examId; })[0];
    if (!ex) return { ok: false, error: "La orden " + numeroOrden + " no tiene el examen " + examId + "." };
    if (EXAMEN_ESTADOS_CERRADOS_A_EQUIPO.indexOf(ex.estado) !== -1) {
      var msg1 = "El examen ya está " + ex.estado + "; no se sobrescribe automáticamente.";
      addAudit(tenantId, equipoNombre || "Interfaz de equipo", "equipo", "REJECT_DEVICE_RESULT", "resultado", order.id + ":" + examId,
        "Rechazó un resultado automático del equipo " + (equipoNombre || "conectado") + " para la orden " + numeroOrden + " — " + msg1);
      return { ok: false, error: msg1 };
    }
    var horasDesdeOrden = (Date.parse(nowISO()) - Date.parse(order.fechaOrden)) / 36e5;
    if (horasDesdeOrden > HORAS_MAX_ANTIGUEDAD_ORDEN_EQUIPO) {
      var msg2 = "La orden " + numeroOrden + " tiene más de " + HORAS_MAX_ANTIGUEDAD_ORDEN_EQUIPO + " horas (creada el " + order.fechaOrden.slice(0, 10) +
        ") — se rechaza por seguridad, para evitar sobrescribir una orden vieja por un mensaje repetido o atascado del equipo. Si el resultado sí es válido, captúralo manualmente en BIOsoft.";
      addAudit(tenantId, equipoNombre || "Interfaz de equipo", "equipo", "REJECT_DEVICE_RESULT", "resultado", order.id + ":" + examId, msg2);
      return { ok: false, error: msg2 };
    }
    // MEZCLA (upsert) los valores nuevos sobre los que ya tenía el examen,
    // en vez de reemplazar el arreglo completo — bug real detectado: un
    // panel como Electrolitos (Na/K/Cl) puede llegar en VARIOS mensajes
    // separados, uno por parámetro (el equipo reabre la conexión para
    // cada uno). Reemplazar ex.valores entero en cada mensaje BORRABA los
    // parámetros ya recibidos (ej. llega K, luego llega Cl y el K
    // desaparece) — el bacteriólogo terminaba viendo el panel incompleto
    // sin ninguna forma de saber que ya había llegado y se perdió.
    var valoresPrevios = {};
    (ex.valores || []).forEach(function (v) { valoresPrevios[v.codigo] = v.valor; });
    Object.keys(valoresPorCodigo).forEach(function (codigo) { valoresPrevios[codigo] = String(valoresPorCodigo[codigo]); });
    ex.valores = Object.keys(valoresPrevios).map(function (codigo) { return { codigo: codigo, valor: valoresPrevios[codigo] }; });
    ex.estado = "en_proceso";
    ex.recibidoDeEquipo = true;
    ex.equipoOrigen = equipoNombre || "Equipo conectado";
    ex.ingresadoPor = equipoNombre || "Interfaz de equipo"; ex.fechaIngreso = nowISO();
    recalcEstadoGeneral(order);
    saveOrder(order);
    addAudit(tenantId, equipoNombre || "Interfaz de equipo", "equipo", "RECEIVE_DEVICE_RESULT", "resultado", order.id + ":" + examId,
      "Resultado recibido automáticamente del equipo " + (equipoNombre || "conectado") + " para la orden " + numeroOrden + ". Queda como borrador, pendiente de revisión y validación por un bacteriólogo.");
    return { ok: true, order: order };
  }
  // Formatos de numeración de orden disponibles — cada laboratorio elige
  // el suyo en Configuración → Operación ("Formato del N° de Orden").
  // "diario" es el que ya venía por defecto para todos ("tipo laboratorio
  // grande"); "anual" y "continuo" son alternativas para el que prefiera
  // no repetir la fecha en el número.
  var FORMATOS_NUMERO_ORDEN = {
    diario: { nombre: "Diario: AñoMesDía + consecutivo del día (ej. 2026090701)", prefijo: function (now) { return "" + now.getFullYear() + String(now.getMonth() + 1).padStart(2, "0") + String(now.getDate()).padStart(2, "0"); }, minDigitos: 2 },
    anual: { nombre: "Anual: Año + consecutivo del año (ej. 2026-0007)", prefijo: function (now) { return "" + now.getFullYear() + "-"; }, minDigitos: 4 },
    continuo: { nombre: "Continuo: un solo consecutivo, nunca se reinicia (ej. 000007)", prefijo: function () { return ""; }, minDigitos: 6 }
  };
  // Calcula el siguiente número de orden LIBRE para el tenant, evitando
  // cualquier número de la lista "ocupados" que se le pase — la usan tanto
  // nextOrderNumber() (con los números que YA existen en memoria) como
  // verificarYCorregirNumerosOrdenDuplicados() (que además evita los números
  // nuevos que ya repartió en la misma pasada, antes de guardarlos).
  function numeroOrdenLibre(tenantId, ocupados) {
    var db = loadDB();
    var tenant = db.tenants[tenantId];
    var formato = FORMATOS_NUMERO_ORDEN[tenant && tenant.formatoNumeroOrden] || FORMATOS_NUMERO_ORDEN.diario;
    var prefijo = formato.prefijo(new Date());
    var ocupadosSet = {};
    var maxSeq = 0;
    (ocupados || []).forEach(function (numOriginal) {
      var num = String(numOriginal || "");
      ocupadosSet[num] = true;
      if (prefijo && num.indexOf(prefijo) !== 0) return;
      var seq = parseInt(prefijo ? num.slice(prefijo.length) : num, 10);
      if (!isNaN(seq) && seq > maxSeq) maxSeq = seq;
    });
    function construir(n) {
      var s = String(n);
      while (s.length < formato.minDigitos) s = "0" + s;
      return prefijo + s;
    }
    var seq = maxSeq + 1, candidato = construir(seq);
    // Cinturón de seguridad: si por lo que sea ese número "libre" ya está
    // ocupado (ej. un hueco en la numeración que alguien llenó a mano),
    // sigue subiendo hasta encontrar uno de verdad disponible, en vez de
    // asumir ciegamente que maxSeq+1 nunca puede chocar.
    while (ocupadosSet[candidato]) { seq++; candidato = construir(seq); }
    return candidato;
  }
  function nextOrderNumber(tenantId) {
    var db = loadDB();
    var ocupados = db.orders.filter(function (o) { return o.tenantId === tenantId; }).map(function (o) { return o.numeroOrden; });
    return numeroOrdenLibre(tenantId, ocupados);
  }
  // El número de orden se asigna al instante, del lado del cliente, sin
  // esperar ninguna respuesta del servidor (mismo criterio que
  // reservarCodigoConsulta más arriba: una transacción de Firestore para
  // garantizar unicidad total se queda esperando PARA SIEMPRE si la conexión
  // está degradada, y eso rompería crear órdenes sin internet — el Modo
  // Offline de BIOsoft). Eso significa que, en el rarísimo caso de que dos
  // dispositivos distintos creen una orden casi al mismo instante antes de
  // que la sincronización en tiempo real le avise al otro, los DOS pueden
  // calcular el mismo "siguiente número" (bug real reportado: dos pacientes
  // distintos con la misma orden "2026-0659"). Esta función se corre sola al
  // iniciar sesión (ver rehydrate()/loginReal() -> restoreRealtime()) y
  // también se puede disparar a mano (botón en Configuración del
  // Laboratorio).
  //
  // INCIDENTE REAL (nov 2026): esta función ANTES le asignaba ella sola un
  // número nuevo a la orden "sobrante" del grupo duplicado, apenas lo
  // detectaba. El problema: agrupaba solo por el VALOR de numeroOrden, sin
  // comprobar que las entradas del grupo tuvieran un id distinto entre sí.
  // Existe una ventana de carrera (ver el comentario de realGen dentro de
  // initRealtime()) que puede dejar, por una fracción de segundo, la MISMA
  // orden real duplicada dos veces en memoria (mismo id). Esta función
  // confundía ese espejismo con una colisión real entre 2 pacientes y le
  // cambiaba el número a una orden que nunca estuvo duplicada de verdad —
  // ya impresa/entregada al paciente (3 pacientes afectados, reportado por
  // el laboratorio: "el sistema les cambió el número"). Ya se corrigió la
  // ventana de carrera (realGen), pero esta función además deja de
  // reasignar número por su cuenta: un numeroOrden ya puede estar en un
  // sticker, un recibo o dicho de palabra al paciente — cambiarlo sin que
  // un humano lo confirme causa más daño que el duplicado mismo. Ahora solo
  // detecta y REPORTA en Auditoría (acción "DUPLICATE_ORDER_NUMBER_DETECTED")
  // cuando encuentra 2+ órdenes con id distinto compartiendo numeroOrden;
  // el Administrador decide a mano, desde Trazabilidad, cuál renumerar.
  function verificarYCorregirNumerosOrdenDuplicados(tenantId) {
    var db = loadDB();
    var ordenesTenant = db.orders.filter(function (o) { return o.tenantId === tenantId; });
    var porNumero = {};
    ordenesTenant.forEach(function (o) {
      var num = o.numeroOrden || "";
      if (!num) return;
      var grupo = porNumero[num] = porNumero[num] || [];
      // Si ya hay una entrada con este mismo id en el grupo, es el espejismo
      // de la ventana de carrera (la misma orden real repetida en memoria),
      // no una segunda orden distinta chocando con la primera — se ignora.
      if (grupo.some(function (x) { return x.id === o.id; })) return;
      grupo.push(o);
    });
    var detectados = [];
    Object.keys(porNumero).forEach(function (num) {
      var grupo = porNumero[num];
      if (grupo.length < 2) return;
      addAudit(tenantId, "Sistema", "sistema", "DUPLICATE_ORDER_NUMBER_DETECTED", "orden", grupo[0].id,
        "Se detectaron " + grupo.length + " órdenes de pacientes DISTINTOS usando el mismo número de orden (" + num +
        "): " + grupo.map(function (o) { return o.id; }).join(", ") +
        ". No se cambió ningún número automáticamente — un Administrador debe revisar cuál de estas órdenes renumerar.");
      detectados.push({ numeroOrden: num, ids: grupo.map(function (o) { return o.id; }) });
    });
    return detectados;
  }
  // Reparación puntual del incidente de nov 2026 (ver comentario arriba en
  // verificarYCorregirNumerosOrdenDuplicados): busca, en el historial real
  // de Auditoría, las órdenes a las que la versión anterior (con el bug)
  // les cambió el número por un falso positivo, y les devuelve su número
  // original — pero SOLO cuando es seguro:
  //   1. la orden todavía tiene el número "nuevo" que quedó registrado (si
  //      ya cambió otra vez por otro motivo, no se toca);
  //   2. el número original ya no está en uso por ninguna otra orden (si
  //      alguien lo reutilizó después, revertir chocaría de nuevo — se deja
  //      así y queda reportado para revisión manual).
  // Es manual (botón en Órdenes), no automático en cada login: a diferencia
  // de verificarYCorregirNumerosOrdenDuplicados(), esto necesita leer TODO
  // el historial de Auditoría (listAuditRemoto(), una lectura completa de
  // la colección) y no vale la pena pagar ese costo en cada inicio de
  // sesión para siempre — solo mientras se termina de limpiar este
  // incidente puntual.
  function repararNumerosOrdenRevertidosPorFalsoPositivo(tenantId) {
    if (!firebaseDisponible()) return Promise.reject(errorFirebaseNoDisponible());
    return listAuditRemoto().then(function (auditLog) {
      var db = loadDB();
      var ordenesTenant = db.orders.filter(function (o) { return o.tenantId === tenantId; });
      var porId = {};
      ordenesTenant.forEach(function (o) { porId[o.id] = o; });
      var ocupados = ordenesTenant.map(function (o) { return o.numeroOrden; });
      var restauradas = [];
      auditLog
        .filter(function (a) { return a.tenantId === tenantId && a.accion === "FIX_DUPLICATE_ORDER_NUMBER"; })
        .forEach(function (a) {
          var m = /pasó de (\S+) a (\S+) \(/.exec(a.detalle || "");
          if (!m) return;
          var numeroAnterior = m[1], numeroNuevo = m[2];
          var o = porId[a.entidadId];
          if (!o || o.numeroOrden !== numeroNuevo) return;
          if (ocupados.indexOf(numeroAnterior) !== -1) return;
          o.numeroOrden = numeroAnterior;
          saveOrder(o);
          addAudit(tenantId, "Sistema", "sistema", "REVERT_SUSPICIOUS_ORDER_RENUMBER", "orden", o.id,
            "Se restauró el número de orden original (" + numeroAnterior + "): el cambio anterior a " + numeroNuevo +
            " se debió a un falso positivo del verificador de duplicados, no a una colisión real.");
          ocupados.push(numeroAnterior);
          restauradas.push({ id: o.id, numeroRestaurado: numeroAnterior, numeroQueTenia: numeroNuevo, patientId: o.patientId });
        });
      return restauradas;
    });
  }
  function createOrder(data) {
    var db = loadDB();
    var o = Object.assign({ id: uid("ord"), creadoEn: nowISO(), enviado: false, fechaEnvio: "" }, data);
    db.orders.push(o);
    saveDB(db);
    fbWrite("orders", o.id, o);
    incrementarContadorTenant(o.tenantId, "contadorOrdenes", 1);
    return o;
  }
  /* Elimina una orden por completo (ej. se creó de más por error, con
     exámenes equivocados). No toca al paciente ni a ningún otro registro
     — es un borrado directo, sin dejar la orden "cancelada" a la vista. */
  function deleteOrder(id) {
    var db = loadDB();
    var orden = db.orders.filter(function (o) { return o.id === id; })[0];
    db.orders = db.orders.filter(function (o) { return o.id !== id; });
    saveDB(db);
    fbDelete("orders", id);
    if (orden) incrementarContadorTenant(orden.tenantId, "contadorOrdenes", -1);
  }
  function saveOrder(order) {
    var db = loadDB();
    var idx = db.orders.findIndex(function (o) { return o.id === order.id; });
    // Nota: no se compara contra el estado "anterior" guardado, porque en modo
    // real loadDB() devuelve el mismo objeto en memoria (realCache) que la
    // vista ya pudo haber mutado in-place antes de llamar saveOrder — comparar
    // ahí siempre vería el estado ya nuevo. En su lugar, reactivosDescontados
    // es la única fuente de verdad para no descontar dos veces el mismo ítem.
    var tenantDeLaOrden = db.tenants[order.tenantId];
    order.examenes.forEach(function (ex) {
      var tieneResultado = ex.estado === "preliminar" || ex.estado === "validado";
      if (tieneResultado && !ex.reactivosDescontados) {
        var exCatOrden = BIO_CATALOG.examenEfectivo(ex.examId, tenantDeLaOrden);
        // Con "Inventario por Sede" activo, el consumo automático le resta
        // al stock de la sede que de verdad PROCESÓ este examen (nunca la
        // de toma si se envió a otra) — totalmente invisible para quien
        // valida el resultado, igual que siempre.
        var sedeConsumo = (tenantDeLaOrden && tenantDeLaOrden.inventarioPorSede) ? BIO_CATALOG.sedeProcesamientoDelExamen(ex, order) : "";
        descontarInventarioPorExamenEnDB(db, order.tenantId, ex.examId, "Consumo automático — Orden " + order.numeroOrden + " (" + (exCatOrden ? exCatOrden.nombre : ex.examId) + ")", order.id, sedeConsumo);
        ex.reactivosDescontados = true;
      }
    });
    if (idx >= 0) db.orders[idx] = order; else db.orders.push(order);
    saveDB(db);
    fbWrite("orders", order.id, order);
  }

  function recalcEstadoGeneral(order) {
    var estados = order.examenes.map(function (e) { return e.estado; });
    var terminado = function (e) { return e === "validado" || e === "remitido"; };
    // tieneValidado: aparte de estadoGeneral, marca si YA hay al menos un
    // examen validado/remitido en la orden — es lo que firestore.rules usa
    // para distinguir, del lado del servidor, un guardado de "recepcion"
    // que deja la orden en "parcial" por un simple borrador/preliminar
    // (permitido) de uno que la deja en "parcial" porque de hecho validó un
    // examen (prohibido para ese rol). Guardar borrador/preliminar nunca
    // cambia este valor; solo "Validar" (ver views-results.js) lo hace.
    order.tieneValidado = estados.some(terminado);
    if (estados.every(terminado)) order.estadoGeneral = "validado";
    else if (estados.every(function (e) { return e === "pendiente"; })) order.estadoGeneral = "pendiente";
    else order.estadoGeneral = "parcial";
    return order.estadoGeneral;
  }

  // ---------------------------------------------------------------------
  // CONTROL DE CALIDAD (Westgard) — controles por lote/nivel y sus lecturas
  // diarias, por laboratorio (tenant).
  // ---------------------------------------------------------------------
  function listQCControles(tenantId) {
    var db = loadDB();
    return db.qcControles.filter(function (c) { return c.tenantId === tenantId; }).sort(function (a, b) { return (a.seccion + a.analitoNombre).localeCompare(b.seccion + b.analitoNombre); });
  }
  function getQCControl(id) {
    var db = loadDB();
    return db.qcControles.filter(function (c) { return c.id === id; })[0];
  }
  function createQCControl(data) {
    var db = loadDB();
    var c = Object.assign({ id: uid("qcc"), activo: true, creadoEn: nowISO() }, data);
    db.qcControles.push(c);
    saveDB(db);
    fbWrite("qcControles", c.id, c);
    return c;
  }
  function updateQCControl(id, patch) {
    var db = loadDB();
    var c = db.qcControles.filter(function (x) { return x.id === id; })[0];
    if (!c) return null;
    Object.assign(c, patch);
    saveDB(db);
    fbWrite("qcControles", c.id, c);
    return c;
  }
  // Elimina POR COMPLETO un control de calidad (ej. uno duplicado o mal
  // configurado, como los que quedaron con una DS inventada antes de que
  // el formulario pidiera el rango del inserto) junto con TODAS sus
  // lecturas — un control sin historial no sirve de nada y dejarlo huérfano
  // solo ensuciaría la base de datos sin que nadie pueda volver a verlo
  // desde ninguna pantalla.
  function deleteQCControl(id) {
    var db = loadDB();
    var lecturasDelControl = db.qcLecturas.filter(function (l) { return l.controlId === id; });
    db.qcLecturas = db.qcLecturas.filter(function (l) { return l.controlId !== id; });
    db.qcControles = db.qcControles.filter(function (c) { return c.id !== id; });
    saveDB(db);
    lecturasDelControl.forEach(function (l) { fbDelete("qcLecturas", l.id); });
    fbDelete("qcControles", id);
  }
  function listQCLecturas(controlId) {
    var db = loadDB();
    return db.qcLecturas.filter(function (l) { return l.controlId === controlId; }).sort(function (a, b) { return a.fecha.localeCompare(b.fecha); });
  }
  function createQCLectura(data) {
    var db = loadDB();
    var l = Object.assign({ id: uid("qcl"), creadoEn: nowISO() }, data);
    db.qcLecturas.push(l);
    saveDB(db);
    fbWrite("qcLecturas", l.id, l);
    return l;
  }
  // Elimina una lectura de control de calidad — para cuando se digitó mal
  // el valor del día y "Corregir" (que solo agrega una lectura nueva
  // encima, sin borrar la anterior) no basta: la lectura equivocada se
  // quedaría en el historial afectando las reglas de Westgard y la
  // gráfica de Levey-Jennings aunque ya no se muestre como "la de hoy".
  function deleteQCLectura(id) {
    var db = loadDB();
    db.qcLecturas = db.qcLecturas.filter(function (l) { return l.id !== id; });
    saveDB(db);
    fbDelete("qcLecturas", id);
  }

  // ---------------------------------------------------------------------
  // COTIZADOR DE EXÁMENES — lista de precios por examen y cotizaciones
  // generadas, por laboratorio (tenant).
  // ---------------------------------------------------------------------
  // Lista de precios por SEDE (opcional): un registro sin "sedeId" (o con
  // "" vacío) es el precio GENERAL del laboratorio, el único que existía
  // antes de esto — sigue siendo la base para todo laboratorio de una sola
  // sede o que no necesite precios distintos por sede. Un laboratorio
  // multisede puede, sede por sede, fijar un precio propio solo para los
  // exámenes que de verdad cambian ahí (ej. una sede con otro costo de
  // arriendo/personal) — el resto de su catálogo sigue tomando
  // automáticamente el precio general, sin tener que copiar la lista
  // completa a cada sede. Por eso listPrecios() (sin sedeId) SOLO devuelve
  // los generales: es el inventario que ya leían todas las pantallas que
  // existían antes de esto, y debe seguir siendo exactamente ese — nunca
  // debe mezclarse con un registro de sede, o un precio de "Sede Norte"
  // terminaría usándose por error para facturar en "Sede Sur".
  function listPrecios(tenantId) {
    var db = loadDB();
    return db.preciosExamenes.filter(function (p) { return p.tenantId === tenantId && !p.sedeId; });
  }
  // Solo los precios que ESTA sede fijó aparte (sin mezclar los generales)
  // — es lo que pinta el editor de "Lista de Precios" cuando el laboratorio
  // está viendo/editando una sede puntual, para que quede clarísimo cuáles
  // exámenes tienen de verdad un precio propio ahí y cuáles siguen
  // heredando el general.
  function listPreciosDeSede(tenantId, sedeId) {
    if (!sedeId) return [];
    var db = loadDB();
    return db.preciosExamenes.filter(function (p) { return p.tenantId === tenantId && p.sedeId === sedeId; });
  }
  // Lista EFECTIVA a cobrar en una sede dada: el precio propio de esa sede
  // cuando existe, y si no, el general — es la que deben usar todos los
  // lugares que de verdad cobran (crear una orden, facturar, cotizar,
  // RIPS...), nunca listPrecios() a secas, para que la sede sí tenga efecto
  // real sobre lo que se cobra. Sin sedeId (laboratorio de una sola sede,
  // o pantalla sin ese dato a mano) se comporta exactamente como siempre:
  // devuelve solo la lista general.
  function listPreciosEfectivos(tenantId, sedeId) {
    var db = loadDB();
    var generales = db.preciosExamenes.filter(function (p) { return p.tenantId === tenantId && !p.sedeId; });
    if (!sedeId) return generales;
    var deEstaSede = db.preciosExamenes.filter(function (p) { return p.tenantId === tenantId && p.sedeId === sedeId; });
    var mapa = {};
    generales.forEach(function (p) { mapa[p.examId] = p; });
    deEstaSede.forEach(function (p) { mapa[p.examId] = p; });
    return Object.keys(mapa).map(function (k) { return mapa[k]; });
  }
  // origen ("manual" | "excel"): de dónde vino ESTE precio — se muestra
  // como insignia "📊 Desde Excel" en Lista de Precios (ver
  // buildPreciosHtml en views-cotizador.js) para que el laboratorio sepa,
  // de un vistazo, cuáles precios digitó él mismo y cuáles llegaron de la
  // última plantilla que subió, sin que eso oculte ni reemplace el
  // catálogo de BIOsoft — el examen sigue siendo el mismo, solo cambia de
  // dónde se sabe que vino el número.
  function upsertPrecioEnDB(db, tenantId, examId, precio, origen, sedeId) {
    var reg = db.preciosExamenes.filter(function (p) { return p.tenantId === tenantId && p.examId === examId && (p.sedeId || "") === (sedeId || ""); })[0];
    if (reg) { reg.precio = precio; reg.actualizadoEn = nowISO(); reg.origen = origen || "manual"; }
    else {
      reg = { id: uid("prc"), tenantId: tenantId, examId: examId, precio: precio, actualizadoEn: nowISO(), origen: origen || "manual" };
      if (sedeId) reg.sedeId = sedeId;
      db.preciosExamenes.push(reg);
    }
    return reg;
  }
  function setPrecio(tenantId, examId, precio, origen, sedeId) {
    var db = loadDB();
    var reg = upsertPrecioEnDB(db, tenantId, examId, precio, origen, sedeId);
    saveDB(db);
    fbWrite("preciosExamenes", reg.id, reg);
    return reg;
  }
  function bulkSetPrecios(tenantId, pares, origen, sedeId) {
    // pares: [{ examId, precio }] — se carga y guarda la base de datos UNA
    // sola vez para todo el lote (listas de precios reales pueden traer
    // cientos o miles de filas; guardar por cada una sería demasiado lento).
    var db = loadDB();
    var regs = pares.map(function (par) { return upsertPrecioEnDB(db, tenantId, par.examId, par.precio, origen, sedeId); });
    saveDB(db);
    regs.forEach(function (reg) { fbWrite("preciosExamenes", reg.id, reg); });
    return regs;
  }
  // Quita el precio propio de una sede para UN examen puntual — vuelve a
  // heredar el precio general de inmediato, sin dejar un registro "fantasma"
  // en Firestore con un precio viejo que ya nadie edita desde la pantalla.
  function quitarPrecioDeSede(tenantId, examId, sedeId) {
    var db = loadDB();
    var reg = db.preciosExamenes.filter(function (p) { return p.tenantId === tenantId && p.examId === examId && p.sedeId === sedeId; })[0];
    if (!reg) return false;
    db.preciosExamenes = db.preciosExamenes.filter(function (p) { return p.id !== reg.id; });
    saveDB(db);
    fbDelete("preciosExamenes", reg.id);
    return true;
  }

  // Exámenes de referencia propios de un laboratorio (ej. tarifas de un
  // laboratorio externo como COLCAN) que no existen en el catálogo global
  // de BIOsoft. Quedan disponibles SOLO para el laboratorio que los creó,
  // sin afectar el catálogo de ningún otro cliente. El precio se guarda con
  // el mismo mecanismo que los exámenes del catálogo (preciosExamenes),
  // usando el id de este registro como examId.
  function listExamenesPersonalizados(tenantId) {
    var db = loadDB();
    return db.examenesPersonalizados.filter(function (x) { return x.tenantId === tenantId; });
  }
  // La clave para "ya existe, actualízalo" es CUPS + NOMBRE, nunca solo
  // el CUPS — en un archivo real es común que un mismo CUPS (o un código
  // genérico "0"/"sin asignar") se repita en decenas de exámenes
  // completamente distintos; si se dedujera solo por CUPS, cada fila
  // nueva pisaría a la anterior y solo quedaría UN examen de los muchos
  // que traía el archivo (bug real reportado).
  function upsertExamenPersonalizadoEnDB(db, tenantId, cups, nombre) {
    var reg = db.examenesPersonalizados.filter(function (x) { return x.tenantId === tenantId && x.cups === cups && x.nombre === nombre; })[0];
    if (reg) { reg.nombre = nombre; }
    else { reg = { id: uid("exp"), tenantId: tenantId, cups: cups, nombre: nombre, creadoEn: nowISO() }; db.examenesPersonalizados.push(reg); }
    return reg;
  }
  function upsertExamenPersonalizado(tenantId, cups, nombre, precio) {
    var db = loadDB();
    var reg = upsertExamenPersonalizadoEnDB(db, tenantId, cups, nombre);
    saveDB(db);
    fbWrite("examenesPersonalizados", reg.id, reg);
    setPrecio(tenantId, reg.id, precio);
    return reg;
  }
  function bulkUpsertExamenesPersonalizados(tenantId, examenes) {
    // examenes: [{ cups, nombre, precio }] — igual que bulkSetPrecios, un
    // solo ciclo de carga/guardado para todo el lote. Esta función SOLO la
    // llama la subida de Excel de precios (ver subirExcelPrecios en
    // views-cotizador.js) — por eso el origen queda fijo en "excel", sin
    // necesidad de parámetro.
    var db = loadDB();
    var regs = examenes.map(function (ex) {
      var reg = upsertExamenPersonalizadoEnDB(db, tenantId, ex.cups, ex.nombre);
      reg.origen = "excel";
      upsertPrecioEnDB(db, tenantId, reg.id, ex.precio, "excel");
      return reg;
    });
    saveDB(db);
    regs.forEach(function (reg) { fbWrite("examenesPersonalizados", reg.id, reg); });
    regs.forEach(function (reg) {
      var pr = db.preciosExamenes.filter(function (p) { return p.tenantId === tenantId && p.examId === reg.id; })[0];
      if (pr) fbWrite("preciosExamenes", pr.id, pr);
    });
    return regs;
  }
  function listCotizaciones(tenantId) {
    var db = loadDB();
    return db.cotizaciones.filter(function (c) { return c.tenantId === tenantId; }).sort(function (a, b) { return b.creadoEn.localeCompare(a.creadoEn); });
  }
  function createCotizacion(data) {
    var db = loadDB();
    var c = Object.assign({ id: uid("cot"), creadoEn: nowISO() }, data);
    db.cotizaciones.push(c);
    saveDB(db);
    fbWrite("cotizaciones", c.id, c);
    return c;
  }
  function updateCotizacion(id, patch) {
    var db = loadDB();
    var c = db.cotizaciones.filter(function (x) { return x.id === id; })[0];
    if (!c) return null;
    Object.assign(c, patch);
    saveDB(db);
    fbWrite("cotizaciones", c.id, c);
    return c;
  }

  // ---------------------------------------------------------------------
  // CONVENIOS — precios especiales para laboratorios de referencia,
  // laboratorios de contrarreferencia o clientes institucionales. Cada
  // convenio puede tener un descuento general (aplicado a todos los
  // exámenes) Y/O precios especiales por examen puntual (fijo o % de
  // descuento), que tienen prioridad sobre el descuento general — ver
  // precioConConvenio() en views-cotizador.js, donde se resuelve cuál
  // aplica para cada examen.
  // ---------------------------------------------------------------------
  function listConvenios(tenantId) {
    var db = loadDB();
    return (db.convenios || []).filter(function (c) { return c.tenantId === tenantId; }).sort(function (a, b) { return (a.nombre || "").localeCompare(b.nombre || ""); });
  }
  function createConvenio(data) {
    var db = loadDB();
    db.convenios = db.convenios || [];
    var c = Object.assign({ id: uid("cnv"), activo: true, descuentoGeneral: 0, tipoAjuste: "descuento", referencia: "", tieneCopago: false, copagoTipo: "fijo", copagoValor: 0, creadoEn: nowISO() }, data);
    db.convenios.push(c);
    saveDB(db);
    fbWrite("convenios", c.id, c);
    return c;
  }
  function updateConvenio(id, patch) {
    var db = loadDB();
    var c = (db.convenios || []).filter(function (x) { return x.id === id; })[0];
    if (!c) return null;
    Object.assign(c, patch);
    saveDB(db);
    fbWrite("convenios", c.id, c);
    return c;
  }
  function eliminarConvenio(tenantId, convenioId) {
    var db = loadDB();
    db.convenios = (db.convenios || []).filter(function (c) { return c.id !== convenioId; });
    db.convenioPrecios = (db.convenioPrecios || []).filter(function (p) { return p.convenioId !== convenioId; });
    saveDB(db);
    fbDelete("convenios", convenioId);
  }
  function listConvenioPrecios(tenantId, convenioId) {
    var db = loadDB();
    return (db.convenioPrecios || []).filter(function (p) { return p.tenantId === tenantId && p.convenioId === convenioId; });
  }
  function setConvenioPrecio(tenantId, convenioId, examId, modo, valor) {
    var db = loadDB();
    db.convenioPrecios = db.convenioPrecios || [];
    var reg = db.convenioPrecios.filter(function (p) { return p.tenantId === tenantId && p.convenioId === convenioId && p.examId === examId; })[0];
    if (reg) { reg.modo = modo; reg.valor = valor; reg.actualizadoEn = nowISO(); }
    else { reg = { id: uid("cnvp"), tenantId: tenantId, convenioId: convenioId, examId: examId, modo: modo, valor: valor, actualizadoEn: nowISO() }; db.convenioPrecios.push(reg); }
    saveDB(db);
    fbWrite("convenioPrecios", reg.id, reg);
    return reg;
  }
  function quitarConvenioPrecio(tenantId, convenioId, examId) {
    var db = loadDB();
    var reg = (db.convenioPrecios || []).filter(function (p) { return p.tenantId === tenantId && p.convenioId === convenioId && p.examId === examId; })[0];
    if (!reg) return;
    db.convenioPrecios = db.convenioPrecios.filter(function (p) { return p.id !== reg.id; });
    saveDB(db);
    fbDelete("convenioPrecios", reg.id);
  }

  // ---------------------------------------------------------------------
  // MÉDICOS REMITENTES — el profesional externo que remite al paciente al
  // laboratorio (ver el selector "Médico Remitente" en Nueva Orden). A
  // diferencia de un Convenio (que le DEBE dinero al laboratorio), aquí es
  // al revés: el laboratorio le paga una comisión al médico por cada
  // paciente que le remite — por eso "tarifa" aquí es lo que se le debe
  // pagar, no un descuento. tipoTarifa: "fijo_orden" (un valor fijo por
  // cada orden remitida, sin importar cuántos exámenes tenga),
  // "fijo_examen" (un valor fijo por cada examen remitido) o "porcentaje"
  // (un % del Valor a Cobrar de la orden). Ver "Comisiones a Médicos
  // Remitentes" en Reportes Administrativos para el cálculo de cuánto se
  // le debe pagar a cada uno en un periodo.
  // ---------------------------------------------------------------------
  function listMedicosRemitentes(tenantId) {
    var db = loadDB();
    return (db.medicosRemitentes || []).filter(function (m) { return m.tenantId === tenantId; }).sort(function (a, b) { return (a.nombre || "").localeCompare(b.nombre || ""); });
  }
  function getMedicoRemitente(id) {
    var db = loadDB();
    return (db.medicosRemitentes || []).filter(function (m) { return m.id === id; })[0];
  }
  function createMedicoRemitente(data) {
    var db = loadDB();
    db.medicosRemitentes = db.medicosRemitentes || [];
    var m = Object.assign({ id: uid("med"), activo: true, tipoTarifa: "fijo_orden", valorTarifa: 0, creadoEn: nowISO() }, data);
    db.medicosRemitentes.push(m);
    saveDB(db);
    fbWrite("medicosRemitentes", m.id, m);
    return m;
  }
  function updateMedicoRemitente(id, patch) {
    var db = loadDB();
    var m = (db.medicosRemitentes || []).filter(function (x) { return x.id === id; })[0];
    if (!m) return null;
    Object.assign(m, patch);
    saveDB(db);
    fbWrite("medicosRemitentes", m.id, m);
    return m;
  }
  function eliminarMedicoRemitente(tenantId, medicoId) {
    var db = loadDB();
    db.medicosRemitentes = (db.medicosRemitentes || []).filter(function (m) { return m.id !== medicoId; });
    var tarifasAQuitar = (db.medicoTarifasExamen || []).filter(function (t) { return t.medicoId === medicoId; });
    db.medicoTarifasExamen = (db.medicoTarifasExamen || []).filter(function (t) { return t.medicoId !== medicoId; });
    saveDB(db);
    fbDelete("medicosRemitentes", medicoId);
    tarifasAQuitar.forEach(function (t) { fbDelete("medicoTarifasExamen", t.id); });
  }

  // Tarifa especial de un médico remitente para UN examen puntual (ej. la
  // mayoría de exámenes se le pagan a la tarifa fija de siempre, pero un
  // examen más costoso que remita se le paga más) — solo tiene sentido
  // cuando el médico usa tipoTarifa "fijo_examen" (un valor fijo por cada
  // examen); para "fijo_orden"/"porcentaje" no aplica, ver views-medicos.js.
  function listMedicoTarifasExamen(tenantId, medicoId) {
    var db = loadDB();
    return (db.medicoTarifasExamen || []).filter(function (t) { return t.tenantId === tenantId && t.medicoId === medicoId; });
  }
  function setMedicoTarifaExamen(tenantId, medicoId, examId, valorTarifa) {
    var db = loadDB();
    db.medicoTarifasExamen = db.medicoTarifasExamen || [];
    var reg = db.medicoTarifasExamen.filter(function (t) { return t.tenantId === tenantId && t.medicoId === medicoId && t.examId === examId; })[0];
    if (reg) { reg.valorTarifa = valorTarifa; reg.actualizadoEn = nowISO(); }
    else { reg = { id: uid("medtar"), tenantId: tenantId, medicoId: medicoId, examId: examId, valorTarifa: valorTarifa, actualizadoEn: nowISO() }; db.medicoTarifasExamen.push(reg); }
    saveDB(db);
    fbWrite("medicoTarifasExamen", reg.id, reg);
    return reg;
  }
  function quitarMedicoTarifaExamen(tenantId, medicoId, examId) {
    var db = loadDB();
    var reg = (db.medicoTarifasExamen || []).filter(function (t) { return t.tenantId === tenantId && t.medicoId === medicoId && t.examId === examId; })[0];
    if (!reg) return;
    db.medicoTarifasExamen = db.medicoTarifasExamen.filter(function (t) { return t.id !== reg.id; });
    saveDB(db);
    fbDelete("medicoTarifasExamen", reg.id);
  }

  // ---------------------------------------------------------------------
  // PAGOS DE CONVENIO — un convenio (empresa/EPS aliada) acumula deuda por
  // todas las órdenes que le quedaron a crédito (ver "Cartera por
  // Convenio" en views-cotizador.js); cuando ese convenio por fin paga
  // (normalmente un solo monto que cubre varias órdenes a la vez, como
  // hace cualquier empresa grande al pagarle a un proveedor), este
  // registro deja constancia permanente del pago recibido — quién lo
  // confirmó, cuánto, cómo y a cuáles órdenes se aplicó — sin importar
  // que las órdenes a las que se aplicó cambien de estado después. Es el
  // registro de cobranza (cash receipts), separado del registro de cada
  // orden en sí.
  function crearConvenioPago(tenantId, datos) {
    var db = loadDB();
    db.convenioPagos = db.convenioPagos || [];
    var reg = Object.assign({ id: uid("cnvpago"), tenantId: tenantId, creadoEn: nowISO() }, datos);
    db.convenioPagos.push(reg);
    saveDB(db);
    fbWrite("convenioPagos", reg.id, reg);
    return reg;
  }
  function listConvenioPagos(tenantId, convenioId) {
    var db = loadDB();
    return (db.convenioPagos || []).filter(function (p) { return p.tenantId === tenantId && (!convenioId || p.convenioId === convenioId); })
      .sort(function (a, b) { return (b.fecha || "").localeCompare(a.fecha || ""); });
  }

  // ---------------------------------------------------------------------
  // PAQUETES DE EXÁMENES — bultos de exámenes del catálogo (propios o
  // personalizados) que el laboratorio vende como una sola línea con UN
  // precio total (ej. "Perfil Lipídico", "Perfil 20"), en vez de sumar el
  // precio individual de cada examen — igual que hacen los laboratorios
  // grandes con sus "perfiles". Aparecen como un ítem más, seleccionable
  // de un clic, en el selector de exámenes del Cotizador (ver
  // views-cotizador.js).
  // ---------------------------------------------------------------------
  function listPaquetes(tenantId) {
    var db = loadDB();
    return (db.paquetesExamenes || []).filter(function (p) { return p.tenantId === tenantId; }).sort(function (a, b) { return (a.nombre || "").localeCompare(b.nombre || ""); });
  }
  function createPaquete(data) {
    var db = loadDB();
    db.paquetesExamenes = db.paquetesExamenes || [];
    var p = Object.assign({ id: uid("paq"), activo: true, examenesIds: [], precio: 0, creadoEn: nowISO() }, data);
    db.paquetesExamenes.push(p);
    saveDB(db);
    fbWrite("paquetesExamenes", p.id, p);
    return p;
  }
  function updatePaquete(id, patch) {
    var db = loadDB();
    var p = (db.paquetesExamenes || []).filter(function (x) { return x.id === id; })[0];
    if (!p) return null;
    Object.assign(p, patch);
    saveDB(db);
    fbWrite("paquetesExamenes", p.id, p);
    return p;
  }
  function eliminarPaquete(tenantId, paqueteId) {
    var db = loadDB();
    db.paquetesExamenes = (db.paquetesExamenes || []).filter(function (p) { return p.id !== paqueteId; });
    saveDB(db);
    fbDelete("paquetesExamenes", paqueteId);
  }

  // ---------------------------------------------------------------------
  // EXÁMENES DE LABORATORIO DE REFERENCIA — catálogo INDEPENDIENTE del
  // catálogo interno de exámenes: son los exámenes que este laboratorio
  // REMITE a un tercero (ej. IDIME) para que los procese. No se ligan a un
  // examId del catálogo propio a propósito — muchos son estudios muy
  // especializados (patología, genética) que el laboratorio nunca ofrece
  // por sí mismo, solo los remite, así que no hay un examen propio con el
  // que emparejarlos. codigoRef (el código interno del laboratorio de
  // referencia, ej. "COD IDIME") es el identificador único de cada fila —
  // el CUPS NO sirve como identificador aquí porque un mismo código CUPS
  // de patología suele agrupar decenas de marcadores distintos (ej. CD34,
  // CD35, CD38... todos con el mismo CUPS 898807). Cada fila guarda el
  // precio de COMPRA (lo que cobra el laboratorio de referencia) y el
  // precio de VENTA (lo que este laboratorio le cobra a su paciente), para
  // ver la ganancia de cada remisión de un vistazo.
  // ---------------------------------------------------------------------
  // Un laboratorio puede remitir exámenes a MÁS DE UN laboratorio de
  // referencia (ej. uno para patología, otro para genética) — antes solo se
  // podía registrar uno solo (tenant.laboratorioReferenciaNombre, sin id).
  // listLaboratoriosReferencia hace, la primera vez que se llama para un
  // tenant que ya tenía ese único nombre guardado a la antigua, una
  // migración de una sola vez: lo convierte en el primer elemento de
  // tenant.laboratoriosReferencia (con id) y le estampa ese mismo id a
  // todas las filas de examenesReferencia que ya tuviera cargadas (que
  // hasta ahora solo guardaban el NOMBRE, nunca un id) — totalmente
  // transparente, nadie pierde sus tarifas ya cargadas.
  function listLaboratoriosReferencia(tenantId) {
    var tenant = getTenant(tenantId);
    if (!tenant) return [];
    var labs = tenant.laboratoriosReferencia;
    if ((!labs || !labs.length) && tenant.laboratorioReferenciaNombre) {
      var idMigrado = uid("labref");
      labs = [{ id: idMigrado, nombre: tenant.laboratorioReferenciaNombre }];
      updateTenant(tenantId, { laboratoriosReferencia: labs });
      var db = loadDB();
      (db.examenesReferencia || []).forEach(function (e) {
        if (e.tenantId === tenantId && !e.laboratorioReferenciaId) {
          e.laboratorioReferenciaId = idMigrado;
          fbWrite("examenesReferencia", e.id, e);
        }
      });
      saveDB(db);
    }
    return labs || [];
  }
  function crearLaboratorioReferencia(tenantId, nombre) {
    var labs = listLaboratoriosReferencia(tenantId).slice();
    var nuevo = { id: uid("labref"), nombre: nombre };
    labs.push(nuevo);
    updateTenant(tenantId, { laboratoriosReferencia: labs });
    return nuevo;
  }
  function renombrarLaboratorioReferencia(tenantId, labId, nuevoNombre) {
    var labs = listLaboratoriosReferencia(tenantId).map(function (l) { return l.id === labId ? { id: l.id, nombre: nuevoNombre } : l; });
    updateTenant(tenantId, { laboratoriosReferencia: labs });
    // Las filas de tarifas ya cargadas de este laboratorio guardan su
    // nombre por separado (para mostrarlo en la tabla sin tener que cruzar
    // con la lista de laboratorios) — se actualiza también ahí para que no
    // quede desactualizado.
    var db = loadDB();
    (db.examenesReferencia || []).forEach(function (e) {
      if (e.tenantId === tenantId && e.laboratorioReferenciaId === labId) {
        e.laboratorioReferencia = nuevoNombre;
        fbWrite("examenesReferencia", e.id, e);
      }
    });
    saveDB(db);
  }
  // Se niega si el laboratorio de referencia ya tiene tarifas cargadas, para
  // no borrar en silencio el trabajo de haber subido ese Excel — hay que
  // vaciarlo primero (eliminando sus exámenes uno a uno) o simplemente
  // dejar de usarlo sin eliminarlo.
  function eliminarLaboratorioReferencia(tenantId, labId) {
    var db = loadDB();
    var tieneExamenes = (db.examenesReferencia || []).some(function (e) { return e.tenantId === tenantId && e.laboratorioReferenciaId === labId; });
    if (tieneExamenes) return { ok: false, error: "Este laboratorio de referencia ya tiene exámenes cargados — elimínalos primero o simplemente deja de usarlo." };
    var labs = listLaboratoriosReferencia(tenantId).filter(function (l) { return l.id !== labId; });
    updateTenant(tenantId, { laboratoriosReferencia: labs });
    return { ok: true };
  }
  function listExamenesReferencia(tenantId, labId) {
    var db = loadDB();
    return (db.examenesReferencia || []).filter(function (e) { return e.tenantId === tenantId && (!labId || e.laboratorioReferenciaId === labId); }).sort(function (a, b) { return (a.nombre || "").localeCompare(b.nombre || ""); });
  }
  function bulkUpsertExamenesReferencia(tenantId, labId, laboratorioReferencia, filas) {
    var db = loadDB();
    db.examenesReferencia = db.examenesReferencia || [];
    var porCodigo = {};
    db.examenesReferencia.forEach(function (e) { if (e.tenantId === tenantId && e.laboratorioReferenciaId === labId) porCodigo[e.codigoRef] = e; });
    filas.forEach(function (f) {
      var existente = porCodigo[f.codigoRef];
      if (existente) {
        existente.nombre = f.nombre; existente.cups = f.cups; existente.precioCompra = f.precioCompra;
        existente.laboratorioReferencia = laboratorioReferencia; existente.actualizadoEn = nowISO();
        if (f.examId) existente.examId = f.examId;
        fbWrite("examenesReferencia", existente.id, existente);
      } else {
        var nuevo = {
          id: uid("exref"), tenantId: tenantId, laboratorioReferenciaId: labId, laboratorioReferencia: laboratorioReferencia,
          codigoRef: f.codigoRef, cups: f.cups || "", nombre: f.nombre, precioCompra: f.precioCompra, precioVenta: 0, actualizadoEn: nowISO(),
          examId: f.examId || null
        };
        db.examenesReferencia.push(nuevo);
        porCodigo[f.codigoRef] = nuevo;
        fbWrite("examenesReferencia", nuevo.id, nuevo);
      }
    });
    saveDB(db);
    return filas.length;
  }
  function setPrecioVentaReferencia(tenantId, id, precioVenta) {
    var db = loadDB();
    var reg = (db.examenesReferencia || []).filter(function (e) { return e.tenantId === tenantId && e.id === id; })[0];
    if (!reg) return null;
    reg.precioVenta = precioVenta; reg.actualizadoEn = nowISO();
    saveDB(db);
    fbWrite("examenesReferencia", reg.id, reg);
    if (reg.examId) setPrecio(tenantId, reg.examId, precioVenta, "referencia");
    return reg;
  }
  function eliminarExamenReferencia(tenantId, id) {
    var db = loadDB();
    db.examenesReferencia = (db.examenesReferencia || []).filter(function (e) { return !(e.tenantId === tenantId && e.id === id); });
    saveDB(db);
    fbDelete("examenesReferencia", id);
  }

  // ---------------------------------------------------------------------
  // MARKETING DIGITAL — reglas de remarketing (recall clínico) y registro de
  // contactos ya enviados, por laboratorio (tenant).
  // ---------------------------------------------------------------------
  function listReglasRemarketing(tenantId) {
    var db = loadDB();
    return db.reglasRemarketing.filter(function (r) { return r.tenantId === tenantId; });
  }
  function bulkCreateReglasRemarketing(tenantId, reglas) {
    var db = loadDB();
    var creadas = reglas.map(function (r) {
      var reg = Object.assign({}, r, { id: uid("rmk"), tenantId: tenantId, creadoEn: nowISO() });
      db.reglasRemarketing.push(reg);
      return reg;
    });
    saveDB(db);
    creadas.forEach(function (reg) { fbWrite("reglasRemarketing", reg.id, reg); });
    return creadas;
  }
  function updateReglaRemarketing(id, patch) {
    var db = loadDB();
    var reg = db.reglasRemarketing.filter(function (r) { return r.id === id; })[0];
    if (!reg) return null;
    Object.assign(reg, patch);
    saveDB(db);
    fbWrite("reglasRemarketing", reg.id, reg);
    return reg;
  }
  function listRemarketingContactos(tenantId) {
    var db = loadDB();
    return db.remarketingContactos.filter(function (c) { return c.tenantId === tenantId; });
  }
  function registrarContactoRemarketing(data) {
    var db = loadDB();
    var c = Object.assign({ id: uid("rkc"), fecha: nowISO() }, data);
    db.remarketingContactos.push(c);
    saveDB(db);
    fbWrite("remarketingContactos", c.id, c);
    return c;
  }

  // ---------------------------------------------------------------------
  // CONTROL DE INVENTARIO Y REACTIVOS — insumos, receta de consumo por
  // examen, y kardex (ledger) de movimientos, por laboratorio (tenant).
  // ---------------------------------------------------------------------
  function round2(n) { return Math.round((n + Number.EPSILON) * 100) / 100; }

  function listInsumos(tenantId) {
    var db = loadDB();
    return db.insumos.filter(function (i) { return i.tenantId === tenantId; }).sort(function (a, b) { return a.nombre.localeCompare(b.nombre); });
  }
  function getInsumo(id) {
    var db = loadDB();
    return db.insumos.filter(function (i) { return i.id === id; })[0];
  }
  function createInsumo(data) {
    var db = loadDB();
    var ins = Object.assign({
      id: uid("ins"), stockActual: 0, costoUnitario: 0, creadoEn: nowISO(), actualizadoEn: nowISO()
    }, data);
    db.insumos.push(ins);
    saveDB(db);
    fbWrite("insumos", ins.id, ins);
    return ins;
  }
  function updateInsumo(id, patch) {
    var db = loadDB();
    var ins = db.insumos.filter(function (i) { return i.id === id; })[0];
    if (!ins) return null;
    Object.assign(ins, patch, { actualizadoEn: nowISO() });
    saveDB(db);
    fbWrite("insumos", ins.id, ins);
    return ins;
  }
  function deleteInsumo(tenantId, id) {
    var db = loadDB();
    db.insumos = db.insumos.filter(function (i) { return i.id !== id; });
    var recetasAQuitar = (db.recetasReactivos || []).filter(function (r) { return r.insumoId === id; });
    db.recetasReactivos = (db.recetasReactivos || []).filter(function (r) { return r.insumoId !== id; });
    saveDB(db);
    fbDelete("insumos", id);
    recetasAQuitar.forEach(function (r) { fbDelete("recetasReactivos", r.id); });
  }

  function listRecetas(tenantId, examId) {
    var db = loadDB();
    return db.recetasReactivos.filter(function (r) { return r.tenantId === tenantId && (!examId || r.examId === examId); });
  }
  // Receta que de verdad aplica al procesar un examen en una sede concreta
  // (ver "receta por sede" más abajo): si esa sede tiene su PROPIA receta
  // configurada para este examen, es la que se usa — si no, se usa la
  // receta general del laboratorio (la de siempre, sin sede). Un
  // laboratorio que nunca configura recetas por sede sigue funcionando
  // exactamente igual que antes (todo cae en la receta general).
  function _recetasEfectivasEnDB(db, tenantId, examId, sedeId) {
    var todas = db.recetasReactivos.filter(function (r) { return r.tenantId === tenantId && r.examId === examId; });
    if (sedeId) {
      var propiasDeLaSede = todas.filter(function (r) { return r.sedeId === sedeId; });
      if (propiasDeLaSede.length) return propiasDeLaSede;
    }
    return todas.filter(function (r) { return !r.sedeId; });
  }
  function listRecetasEfectivas(tenantId, examId, sedeId) {
    return _recetasEfectivasEnDB(loadDB(), tenantId, examId, sedeId);
  }
  // Reemplaza por completo las líneas de consumo configuradas para ese
  // examen — de la receta GENERAL del laboratorio (sedeId vacío/nulo, el
  // caso de siempre) o de la receta PROPIA de una sede en particular
  // (sedeId indicado), para un laboratorio donde no todas las sedes usan
  // el mismo equipo/proceso para un examen. Guardar sin ninguna línea
  // elimina la receta de esa sede en particular (vuelve a usar la
  // general) — nunca borra ni afecta la receta general ni la de otras
  // sedes.
  function guardarRecetaExamen(tenantId, examId, lineas, sedeId) {
    var db = loadDB();
    var coincide = function (r) { return r.tenantId === tenantId && r.examId === examId && (r.sedeId || null) === (sedeId || null); };
    var aBorrar = db.recetasReactivos.filter(coincide);
    db.recetasReactivos = db.recetasReactivos.filter(function (r) { return !coincide(r); });
    var creadas = lineas.filter(function (l) { return l.insumoId && l.cantidad > 0; }).map(function (l) {
      var rec = { id: uid("rec"), tenantId: tenantId, examId: examId, insumoId: l.insumoId, cantidad: l.cantidad };
      if (sedeId) rec.sedeId = sedeId;
      return rec;
    });
    db.recetasReactivos = db.recetasReactivos.concat(creadas);
    saveDB(db);
    aBorrar.forEach(function (r) { fbDelete("recetasReactivos", r.id); });
    creadas.forEach(function (r) { fbWrite("recetasReactivos", r.id, r); });
    return creadas;
  }

  function listKardex(tenantId, insumoId) {
    var db = loadDB();
    return db.kardexInventario
      .filter(function (k) { return k.tenantId === tenantId && (!insumoId || k.insumoId === insumoId); })
      .sort(function (a, b) { return b.fecha.localeCompare(a.fecha); });
  }

  // "Almacén General" (tenant.almacenGeneralActivo, solo tiene sentido con
  // tenant.inventarioPorSede ya activo): una ubicación MÁS dentro del mismo
  // stockPorSede, con esta clave reservada en vez del id de una sede real —
  // así TODO lo que ya sabe operar sobre "una sede" (entradas, ajustes,
  // consumo automático, kardex, el total en stockActual) funciona para el
  // almacén sin ningún caso especial aparte, excepto traducir este id a su
  // nombre bonito en pantalla (ver nombreUbicacion en views-inventario.js —
  // catalog.js no lo reconoce, por eso nunca se le pasa a sedeNombre/
  // sedeTagHtml directamente). Pensado para laboratorios donde la compra de
  // reactivos/insumos entra centralizada y de ahí se reparte a cada sede
  // (ver trasladarStockInventario), el modelo que usan los grandes
  // laboratorios en vez de que cada sede compre por su cuenta.
  var ALMACEN_GENERAL_ID = "_almacen";

  // Nota: recibe el "db" ya cargado (en vez de hacer su propio loadDB/saveDB)
  // para poder combinarse de forma atómica con otras operaciones sobre el
  // mismo db (p.ej. dentro de saveOrder), evitando que un saveDB(db) más
  // reciente sobrescriba/pierda los cambios de otro saveDB(db) anterior.
  // El stock de un insumo es UN SOLO número (stockActual) — el caso de
  // siempre, para cualquier laboratorio de una sola sede o que no haya
  // activado "Inventario por Sede" (tenant.inventarioPorSede). Un
  // laboratorio que sí lo activó mantiene, ADEMÁS, un desglose por sede
  // (insumo.stockPorSede = { sedeId: cantidad }) — la MISMA definición de
  // insumo (nombre, costo, proveedor, lote...) y la MISMA receta por
  // examen siguen sirviendo para todas las sedes, solo el STOCK se reparte
  // aparte. stockActual se mantiene siempre como el TOTAL de todas las
  // sedes (suma de stockPorSede), para que cualquier pantalla que todavía
  // no distingue sede (ej. alertas generales) siga viendo un número
  // correcto sin tener que enterarse de este detalle.
  function _stockEfectivo(ins, sedeId) {
    if (!sedeId) return ins.stockActual || 0;
    return (ins.stockPorSede && ins.stockPorSede[sedeId]) || 0;
  }
  function _fijarStockEfectivo(ins, sedeId, nuevoValor) {
    if (!sedeId) { ins.stockActual = nuevoValor; return; }
    ins.stockPorSede = ins.stockPorSede || {};
    ins.stockPorSede[sedeId] = nuevoValor;
    // El total se recalcula SIEMPRE a partir del desglose por sede en vez
    // de sumarle/restarle el delta a mano — así nunca se desincroniza
    // aunque alguna sede quede en 0 o el insumo tenga sedes sin stock
    // todavía.
    ins.stockActual = round2(Object.keys(ins.stockPorSede).reduce(function (acc, k) { return acc + (ins.stockPorSede[k] || 0); }, 0));
  }
  function _aplicarMovimientoInventario(db, tenantId, insumoId, tipo, cantidad, motivo, extra, sedeId) {
    var ins = db.insumos.filter(function (i) { return i.id === insumoId; })[0];
    if (!ins) return null;
    var saldoAnterior = _stockEfectivo(ins, sedeId);
    var saldoNuevo = tipo === "salida" ? round2(saldoAnterior - cantidad) : round2(saldoAnterior + cantidad);
    _fijarStockEfectivo(ins, sedeId, saldoNuevo);
    ins.actualizadoEn = nowISO();
    var mov = Object.assign({
      id: uid("kdx"), tenantId: tenantId, insumoId: insumoId, fecha: nowISO(), tipo: tipo, cantidad: cantidad,
      motivo: motivo || "", saldoAnterior: saldoAnterior, saldoNuevo: saldoNuevo, costoUnitario: ins.costoUnitario || 0
    }, extra || {});
    if (sedeId) mov.sedeId = sedeId;
    db.kardexInventario.push(mov);
    return { mov: mov, insumo: ins };
  }

  function registrarMovimientoInventario(tenantId, insumoId, tipo, cantidad, motivo, extra, sedeId) {
    var db = loadDB();
    var r = _aplicarMovimientoInventario(db, tenantId, insumoId, tipo, cantidad, motivo, extra, sedeId);
    if (!r) return null;
    saveDB(db);
    fbWrite("insumos", r.insumo.id, r.insumo);
    fbWrite("kardexInventario", r.mov.id, r.mov);
    return r.mov;
  }

  // Usada dentro de saveOrder: opera sobre el mismo "db" ya cargado por el
  // llamador, para que quede todo en el mismo saveDB() final. sedeId es la
  // sede que de verdad PROCESA el examen (ver sedeProcesamientoDelExamen en
  // catalog.js) — nunca la de toma — para que el consumo automático le
  // reste al stock correcto cuando el laboratorio usa Inventario por Sede.
  function descontarInventarioPorExamenEnDB(db, tenantId, examId, motivo, ordenId, sedeId) {
    var recetas = _recetasEfectivasEnDB(db, tenantId, examId, sedeId);
    recetas.forEach(function (r) {
      var res = _aplicarMovimientoInventario(db, tenantId, r.insumoId, "salida", r.cantidad, motivo, { examId: examId, ordenId: ordenId, usuario: "Sistema (automático)" }, sedeId);
      if (res) { fbWrite("insumos", res.insumo.id, res.insumo); fbWrite("kardexInventario", res.mov.id, res.mov); }
    });
  }

  function registrarEntradaInventario(tenantId, insumoId, cantidad, costoUnitarioNuevo, opts) {
    opts = opts || {};
    var db = loadDB();
    var ins = db.insumos.filter(function (i) { return i.id === insumoId; })[0];
    if (!ins) return null;
    // El costo unitario promedio sigue siendo UNO SOLO para el insumo (no
    // por sede) — de ordinario todas las sedes compran al mismo proveedor
    // a precios parecidos, y promediarlo por separado por sede sería un
    // detalle contable que no aporta nada real a un bioanalista — se sigue
    // calculando sobre el TOTAL (stockActual), igual que siempre.
    if (costoUnitarioNuevo != null && costoUnitarioNuevo >= 0) {
      var valorAnterior = (ins.stockActual || 0) * (ins.costoUnitario || 0);
      var valorNuevo = cantidad * costoUnitarioNuevo;
      var stockTotal = (ins.stockActual || 0) + cantidad;
      ins.costoUnitario = stockTotal > 0 ? round2((valorAnterior + valorNuevo) / stockTotal) : costoUnitarioNuevo;
    }
    if (opts.lote) ins.lote = opts.lote;
    if (opts.fechaVencimiento) ins.fechaVencimiento = opts.fechaVencimiento;
    if (opts.proveedor) ins.proveedor = opts.proveedor;
    var r = _aplicarMovimientoInventario(db, tenantId, insumoId, "entrada", cantidad, opts.motivo || "Compra / Entrada de stock", { usuario: opts.usuario || "" }, opts.sedeId);
    saveDB(db);
    fbWrite("insumos", ins.id, ins);
    if (r) fbWrite("kardexInventario", r.mov.id, r.mov);
    return r ? r.mov : null;
  }

  function registrarAjusteInventario(tenantId, insumoId, nuevaCantidad, motivo, usuario, sedeId) {
    var db = loadDB();
    var ins = db.insumos.filter(function (i) { return i.id === insumoId; })[0];
    if (!ins) return null;
    var delta = round2(nuevaCantidad - _stockEfectivo(ins, sedeId));
    if (delta === 0) return null;
    var tipo = delta > 0 ? "entrada" : "salida";
    var r = _aplicarMovimientoInventario(db, tenantId, insumoId, tipo, Math.abs(delta), motivo || "Ajuste de inventario", { ajuste: true, usuario: usuario || "" }, sedeId);
    saveDB(db);
    if (r) { fbWrite("insumos", r.insumo.id, r.insumo); fbWrite("kardexInventario", r.mov.id, r.mov); }
    return r ? r.mov : null;
  }

  // Mueve stock de UNA ubicación a OTRA (normalmente del Almacén General a
  // una sede, pero también sirve sede-a-sede o para "devolver" de una sede
  // al almacén — cualquier combinación de dos ubicaciones distintas). Se
  // registra como dos movimientos de kardex LIGADOS por el mismo
  // trasladoId (una salida en el origen, una entrada en el destino, cada
  // una con su propio saldoAnterior/saldoNuevo de ESA ubicación) — nunca
  // como un solo movimiento "invisible", para que el kardex de cada
  // ubicación cuadre por separado y quede clara la trazabilidad completa
  // de hacia dónde fue a parar cada traslado (ver tagTrasladoHtml en
  // views-inventario.js, que es quien junta ambas filas en pantalla como
  // "🚚 Traslado: Origen → Destino").
  function trasladarStockInventario(tenantId, insumoId, sedeOrigenId, sedeDestinoId, cantidad, opts) {
    opts = opts || {};
    if (!sedeOrigenId || !sedeDestinoId || sedeOrigenId === sedeDestinoId) return { error: "Elige un origen y un destino distintos." };
    if (!cantidad || cantidad <= 0) return { error: "Ingresa una cantidad válida." };
    var db = loadDB();
    var ins = db.insumos.filter(function (i) { return i.id === insumoId; })[0];
    if (!ins) return { error: "No se encontró el insumo." };
    var disponible = _stockEfectivo(ins, sedeOrigenId);
    if (round2(cantidad) > disponible) return { error: "No hay suficiente stock en el origen (disponible: " + disponible + ")." };
    var trasladoId = uid("trs");
    // Sin texto por defecto aquí a propósito: el kardex ya arma solo un
    // motivo claro ("Hacia X"/"Desde X") a partir de sedeOrigenId/
    // sedeDestinoId (ver renderKardexTabla en views-inventario.js) — este
    // campo queda libre para una referencia adicional opcional (ej. "Pedido
    // #4521"), sin duplicar esa misma frase.
    var motivo = opts.motivo || "";
    var extraComun = { traslado: true, trasladoId: trasladoId, sedeOrigenId: sedeOrigenId, sedeDestinoId: sedeDestinoId, usuario: opts.usuario || "" };
    var salida = _aplicarMovimientoInventario(db, tenantId, insumoId, "salida", cantidad, motivo, extraComun, sedeOrigenId);
    var entrada = _aplicarMovimientoInventario(db, tenantId, insumoId, "entrada", cantidad, motivo, extraComun, sedeDestinoId);
    saveDB(db);
    fbWrite("insumos", ins.id, ins);
    if (salida) fbWrite("kardexInventario", salida.mov.id, salida.mov);
    if (entrada) fbWrite("kardexInventario", entrada.mov.id, entrada.mov);
    return { ok: true, salida: salida.mov, entrada: entrada.mov };
  }

  // ---------------------------------------------------------------------
  // CAJA — apertura, movimientos y cierre de turno, igual que una caja
  // registradora física: cada sede (o el laboratorio completo, si no usa
  // Multisede — sedeId queda "") tiene SU PROPIO turno abierto a la vez,
  // nunca dos al mismo tiempo, para que siempre quede claro quién lo abrió,
  // quién lo cerró y qué pasó mientras estuvo abierto. El efectivo recibido
  // por pagos de órdenes NO se guarda aquí (ya vive en order.pago/abonos,
  // ver pdf-cierre-caja.js) — este turno solo guarda la base inicial, los
  // movimientos manuales de caja menor (ingresos/egresos que no vienen de
  // una orden, ej. un domicilio pagado en efectivo) y el resultado del
  // arqueo al cerrar. Ver views-caja.js para cómo se calcula lo "esperado".
  // ---------------------------------------------------------------------
  function turnoAbiertoCaja(tenantId, sedeId) {
    var db = loadDB();
    return (db.cajaTurnos || []).filter(function (t) {
      return t.tenantId === tenantId && (t.sedeId || "") === (sedeId || "") && t.estado === "abierta";
    })[0] || null;
  }
  function listTurnosCaja(tenantId, sedeId) {
    var db = loadDB();
    return (db.cajaTurnos || [])
      .filter(function (t) { return t.tenantId === tenantId && (sedeId === undefined || (t.sedeId || "") === (sedeId || "")); })
      .sort(function (a, b) { return b.fechaApertura.localeCompare(a.fechaApertura); });
  }
  function getTurnoCaja(turnoId) {
    var db = loadDB();
    return (db.cajaTurnos || []).filter(function (t) { return t.id === turnoId; })[0] || null;
  }
  // baseInicialPorMoneda ({codigo: monto}, opcional): desglose de la base
  // inicial declarada en cada moneda, cuando el laboratorio usa la Súper
  // Caja con más de una moneda (ver abrirModalApertura en views-caja.js) —
  // típico en Venezuela, donde el cajero puede empezar el turno con cambio
  // en varias monedas a la vez. "baseInicial" se sigue guardando como
  // siempre: el TOTAL ya convertido a la moneda base del laboratorio, para
  // que el resto de los cálculos (esperado, KPIs) no tengan que cambiar.
  function abrirTurnoCaja(tenantId, sedeId, usuario, usuarioId, baseInicial, baseInicialPorMoneda) {
    var db = loadDB();
    db.cajaTurnos = db.cajaTurnos || [];
    var yaAbierto = db.cajaTurnos.filter(function (t) {
      return t.tenantId === tenantId && (t.sedeId || "") === (sedeId || "") && t.estado === "abierta";
    })[0];
    if (yaAbierto) return { error: "Ya hay una caja abierta" + (yaAbierto.abiertoPor ? " por " + yaAbierto.abiertoPor : "") + " desde " + new Date(yaAbierto.fechaApertura).toLocaleString("es-CO") + " — ciérrala antes de abrir una nueva." };
    var turno = {
      id: uid("caja"), tenantId: tenantId, sedeId: sedeId || "", estado: "abierta",
      baseInicial: baseInicial || 0, baseInicialPorMoneda: baseInicialPorMoneda || null,
      abiertoPor: usuario || "", abiertoPorUserId: usuarioId || "", fechaApertura: nowISO(),
      movimientos: [],
      cerradoPor: "", cerradoPorUserId: "", fechaCierre: "", montoContado: null, montoEsperadoEfectivo: null, diferencia: null,
      desglosePorMetodoPago: null, desglosePorMoneda: null, observacionesCierre: ""
    };
    db.cajaTurnos.push(turno);
    saveDB(db);
    fbWrite("cajaTurnos", turno.id, turno);
    return { ok: true, turno: turno };
  }
  function agregarMovimientoCaja(turnoId, datos) {
    var db = loadDB();
    var turno = (db.cajaTurnos || []).filter(function (t) { return t.id === turnoId; })[0];
    if (!turno || turno.estado !== "abierta") return null;
    var mov = {
      id: uid("mov"), tipo: datos.tipo, concepto: (datos.concepto || "").trim(), monto: datos.monto || 0,
      // moneda/montoOriginal: en qué moneda de la Súper Caja se recibió o
      // se pagó este movimiento de verdad (ej. "USD 20"), cuando no fue en
      // la moneda base del laboratorio — "monto" sigue siendo SIEMPRE el
      // equivalente ya convertido a la moneda base (lo que de verdad usa
      // el arqueo para "esperado en efectivo"), esto es solo para que el
      // cajero vea y audite en qué moneda entró/salió cada movimiento
      // puntual (ver abrirModalMovimiento en views-caja.js). Queda vacío
      // en un movimiento ya en la moneda base, exactamente como antes.
      moneda: datos.moneda || "", montoOriginal: datos.montoOriginal || 0,
      usuario: datos.usuario || "", fecha: nowISO()
    };
    turno.movimientos = turno.movimientos || [];
    turno.movimientos.push(mov);
    saveDB(db);
    fbWrite("cajaTurnos", turno.id, turno);
    return mov;
  }
  function cerrarTurnoCaja(turnoId, datos) {
    var db = loadDB();
    var turno = (db.cajaTurnos || []).filter(function (t) { return t.id === turnoId; })[0];
    if (!turno || turno.estado !== "abierta") return null;
    turno.estado = "cerrada";
    turno.cerradoPor = datos.usuario || "";
    turno.cerradoPorUserId = datos.usuarioId || "";
    turno.fechaCierre = nowISO();
    turno.montoContado = datos.montoContado || 0;
    turno.montoEsperadoEfectivo = datos.montoEsperadoEfectivo || 0;
    turno.diferencia = round2(turno.montoContado - turno.montoEsperadoEfectivo);
    turno.desglosePorMetodoPago = datos.desglosePorMetodoPago || null;
    turno.desglosePorMoneda = datos.desglosePorMoneda || null;
    turno.observacionesCierre = (datos.observaciones || "").trim();
    saveDB(db);
    fbWrite("cajaTurnos", turno.id, turno);
    return turno;
  }

  // ---------------------------------------------------------------------
  // FACTURACIÓN Y RIPS — SOLO COLOMBIA. Ver rips.js para la construcción
  // del JSON del RIPS (Resolución 2275 de 2023) y views-facturacion.js para
  // la pantalla. Aquí solo se guarda un historial de lo generado (para
  // trazabilidad interna) y la configuración del proveedor de facturación
  // electrónica que cada laboratorio haya elegido — cada laboratorio cliente
  // de BIOsoft puede tener un proveedor distinto.
  // ---------------------------------------------------------------------
  function listRipsGenerados(tenantId) {
    var db = loadDB();
    return (db.ripsGenerados || []).filter(function (r) { return r.tenantId === tenantId; }).sort(function (a, b) { return b.generadoEn.localeCompare(a.generadoEn); });
  }
  function guardarRipsGenerado(tenantId, data) {
    var db = loadDB();
    db.ripsGenerados = db.ripsGenerados || [];
    var r = Object.assign({ id: uid("rips"), tenantId: tenantId, generadoEn: nowISO() }, data);
    db.ripsGenerados.push(r);
    saveDB(db);
    fbWrite("ripsGenerados", r.id, r);
    return r;
  }
  function listFacturasGeneradas(tenantId) {
    var db = loadDB();
    return (db.facturasGeneradas || []).filter(function (f) { return f.tenantId === tenantId; }).sort(function (a, b) { return b.generadoEn.localeCompare(a.generadoEn); });
  }
  function nextNumeroFactura(tenantId) {
    var db = loadDB();
    var facturas = (db.facturasGeneradas || []).filter(function (f) { return f.tenantId === tenantId; });
    var max = 0;
    facturas.forEach(function (f) { var n = parseInt(f.numero, 10); if (!isNaN(n) && n > max) max = n; });
    return max + 1;
  }
  function guardarFacturaGenerada(tenantId, data) {
    var db = loadDB();
    db.facturasGeneradas = db.facturasGeneradas || [];
    var f = Object.assign({ id: uid("fv"), tenantId: tenantId, generadoEn: nowISO() }, data);
    db.facturasGeneradas.push(f);
    saveDB(db);
    fbWrite("facturasGeneradas", f.id, f);
    return f;
  }
  function setProveedorFacturacion(tenantId, datos) {
    return updateTenant(tenantId, { facturacionElectronica: datos });
  }

  // ---------------------------------------------------------------------
  // MÓDULO CONTABLE — Plan de Cuentas, Libro Diario (asientos) y, a partir
  // de ahí, Libro Mayor/Balance de Comprobación/Estado de Resultados/
  // Balance General (calculados en vivo por BIO_CONTABILIDAD, puro
  // cálculo — aquí solo vive la persistencia). Función premium: solo
  // tenant.moduloContableAutorizado=true (el superadmin, desde
  // Laboratorios Cliente -> Plan) la deja usar — ver router.js/
  // views-contabilidad.js para el candado.
  // ---------------------------------------------------------------------
  function listCuentasContables(tenantId) {
    var db = loadDB();
    return (db.cuentasContables || []).filter(function (c) { return c.tenantId === tenantId; }).sort(function (a, b) { return a.codigo.localeCompare(b.codigo); });
  }
  // Se llama la primera vez que un laboratorio recién autorizado abre el
  // módulo — si ya tiene cuentas (ej. volvió a entrar, o alguien ya
  // sembró el plan) no hace nada, nunca duplica.
  function sembrarPlanCuentasPorDefecto(tenantId, pais) {
    var existentes = listCuentasContables(tenantId);
    if (existentes.length) return Promise.resolve(existentes);
    var db = loadDB();
    db.cuentasContables = db.cuentasContables || [];
    var plantilla = global.BIO_CONTABILIDAD.planCuentasPorDefecto(pais);
    var creadas = plantilla.map(function (c) {
      var cuenta = Object.assign({ id: uid("cta"), tenantId: tenantId, activa: true, sistema: true, creadoEn: nowISO() }, c);
      db.cuentasContables.push(cuenta);
      fbWrite("cuentasContables", cuenta.id, cuenta);
      return cuenta;
    });
    saveDB(db);
    return Promise.resolve(creadas);
  }
  function upsertCuentaContable(tenantId, cuenta) {
    var db = loadDB();
    db.cuentasContables = db.cuentasContables || [];
    if (cuenta.id) {
      var idx = db.cuentasContables.findIndex(function (c) { return c.id === cuenta.id && c.tenantId === tenantId; });
      if (idx === -1) return Promise.reject(new Error("Cuenta no encontrada."));
      db.cuentasContables[idx] = Object.assign({}, db.cuentasContables[idx], cuenta);
      saveDB(db);
      fbWrite("cuentasContables", cuenta.id, db.cuentasContables[idx]);
      return Promise.resolve(db.cuentasContables[idx]);
    }
    var nueva = Object.assign({ id: uid("cta"), tenantId: tenantId, activa: true, sistema: false, creadoEn: nowISO() }, cuenta);
    db.cuentasContables.push(nueva);
    saveDB(db);
    fbWrite("cuentasContables", nueva.id, nueva);
    return Promise.resolve(nueva);
  }
  function listAsientosContables(tenantId) {
    var db = loadDB();
    return (db.asientosContables || []).filter(function (a) { return a.tenantId === tenantId; }).sort(function (a, b) { return (b.fecha || "").localeCompare(a.fecha || "") || (b.numero || 0) - (a.numero || 0); });
  }
  function nextNumeroAsientoContable(tenantId) {
    var db = loadDB();
    var asientos = (db.asientosContables || []).filter(function (a) { return a.tenantId === tenantId; });
    var max = 0;
    asientos.forEach(function (a) { if ((a.numero || 0) > max) max = a.numero; });
    return max + 1;
  }
  // Valida la partida doble (BIO_CONTABILIDAD.validarLineasAsiento) antes
  // de guardar cualquier asiento, manual o automático — ningún asiento
  // descuadrado llega nunca a Firestore, así el Libro Mayor nunca puede
  // quedar mal cuadrado por un error de digitación.
  function crearAsientoContable(tenantId, data) {
    var validacion = global.BIO_CONTABILIDAD.validarLineasAsiento(data.lineas);
    if (!validacion.valido) return Promise.reject(new Error(validacion.error));
    var db = loadDB();
    db.asientosContables = db.asientosContables || [];
    var asiento = {
      id: uid("asi"), tenantId: tenantId, numero: nextNumeroAsientoContable(tenantId),
      fecha: data.fecha || nowISO(), concepto: data.concepto || "", origen: data.origen || "manual",
      // sedeId: a qué sede pertenece este asiento, para que un laboratorio
      // con varias sedes pueda ver su contabilidad separada por sede (ver
      // BIO_AUTH.filtrarPorSedeActual en views-contabilidad.js) — igual que
      // ya funciona en Productividad Mensual y el resto de reportes. Queda
      // vacío ("") cuando el asiento no corresponde a una sola sede (ej. un
      // cobro de convenio que abarca órdenes de varias sedes a la vez): ese
      // asiento aparece solo viendo "Todas las sedes", nunca mal atribuido
      // a una sede puntual.
      sedeId: data.sedeId || "",
      referencia: data.referencia || null, lineas: validacion.lineas, creadoPor: data.creadoPor || "", creadoEn: nowISO()
    };
    db.asientosContables.push(asiento);
    saveDB(db);
    fbWrite("asientosContables", asiento.id, asiento);
    return Promise.resolve(asiento);
  }
  // Solo se puede borrar un asiento MANUAL (una corrección de digitación
  // propia) — uno automático está atado a un pago real ya registrado en
  // Caja/Cartera/Factura, borrarlo dejaría la contabilidad sin ese
  // ingreso mientras el dinero sigue estando recibido de verdad.
  function eliminarAsientoContable(tenantId, id) {
    var db = loadDB();
    var asiento = (db.asientosContables || []).filter(function (a) { return a.id === id && a.tenantId === tenantId; })[0];
    if (!asiento) return Promise.reject(new Error("Asiento no encontrado."));
    if (asiento.origen !== "manual") return Promise.reject(new Error("Solo se pueden eliminar asientos manuales — este se generó automáticamente a partir de un pago real."));
    db.asientosContables = db.asientosContables.filter(function (a) { return a.id !== id; });
    saveDB(db);
    fbDelete("asientosContables", id);
    return Promise.resolve();
  }
  // Configuración del módulo para este laboratorio (qué cuenta usar por
  // cada método de pago, cuál es la cuenta de Ingresos y cuál la de IVA
  // por Pagar) — se guarda dentro del tenant, igual que cualquier otra
  // preferencia de configuración (casheaRecargoPorcentaje, cobraIva, etc.)
  function configContable(tenant) {
    var cfg = (tenant && tenant.contabilidadConfig) || {};
    return {
      cuentaIngresos: cfg.cuentaIngresos || "4135",
      cuentaIva: cfg.cuentaIva || "2367",
      cuentaPorMetodo: Object.assign({}, global.BIO_CONTABILIDAD.CUENTA_POR_METODO_DEFECTO, cfg.cuentaPorMetodo || {})
    };
  }
  function setConfigContable(tenantId, config) {
    return updateTenant(tenantId, { contabilidadConfig: config });
  }
  // El asiento automático de UNA VENTA (orden/recibo/factura): reconoce el
  // ingreso por el valor TOTAL de la orden en el momento en que se cobra o
  // se carga al convenio — nunca por partes según vaya entrando el
  // efectivo — y reparte el Débito entre lo que sí entró de una vez
  // (lineasPago, cada una a su cuenta según configContable: Caja/Bancos/
  // Cuentas por Cobrar - Cashea) y lo que queda pendiente de cobrar
  // (montoACredito, a Clientes o a Cuentas por Cobrar - Convenios según
  // corresponda). Así el Balance General siempre muestra de verdad cuánto
  // deben los pacientes/convenios, no solo lo que ya se recibió. El
  // crédito siempre es Ingresos por Servicios (neto) + IVA por Pagar si el
  // laboratorio discrimina IVA — el IVA se calcula sobre el valor TOTAL de
  // la venta, nunca solo sobre la parte que ya entró en efectivo.
  // "lineasPago": [{metodoPago, montoBase}] de lo recibido ahora (puede
  // venir vacío si es 100% a crédito). "cuentaPorCobrar": "1305"
  // (Clientes/particular) o "1306" (Convenios) — el llamador decide cuál,
  // y debe guardarla en la orden (order.cuentaPorCobrarContable) para que
  // un abono posterior (ver crearAsientoCobroCuentaPorCobrar) sepa contra
  // cuál cuenta aplicar el cobro. Se llama SIEMPRE envuelta en try/catch
  // por quien registra el pago real (ver views-orders.js) para que un
  // error aquí JAMÁS impida ni deshaga el pago real ya recibido — en el
  // peor caso, esa venta puntual queda pendiente de contabilizar a mano.
  function crearAsientoVentaYCobro(tenant, opts) {
    if (!tenant || !tenant.moduloContableAutorizado) return Promise.resolve(null);
    var cfg = configContable(tenant);
    var valorTotal = Math.round((opts.valorTotal || 0) * 100) / 100;
    if (valorTotal <= 0.009) return Promise.resolve(null);
    var totalInmediato = Math.round((opts.lineasPago || []).reduce(function (a, l) { return a + (l.montoBase || 0); }, 0) * 100) / 100;
    var montoACredito = Math.max(0, Math.round((valorTotal - totalInmediato) * 100) / 100);
    var porMetodoAgrupado = {};
    (opts.lineasPago || []).forEach(function (l) {
      var cuenta = cfg.cuentaPorMetodo[l.metodoPago] || cfg.cuentaPorMetodo.otro;
      porMetodoAgrupado[cuenta] = (porMetodoAgrupado[cuenta] || 0) + (l.montoBase || 0);
    });
    var tasaIva = tenant.cobraIva ? ((tenant.porcentajeIva || 0) / 100) : 0;
    var neto = tasaIva > 0 ? Math.round((valorTotal / (1 + tasaIva)) * 100) / 100 : valorTotal;
    var iva = Math.round((valorTotal - neto) * 100) / 100;
    var lineas = Object.keys(porMetodoAgrupado).map(function (cuentaCodigo) {
      return { cuentaCodigo: cuentaCodigo, debito: Math.round(porMetodoAgrupado[cuentaCodigo] * 100) / 100, credito: 0 };
    });
    if (montoACredito > 0.009) lineas.push({ cuentaCodigo: opts.cuentaPorCobrar || "1305", debito: montoACredito, credito: 0 });
    lineas.push({ cuentaCodigo: cfg.cuentaIngresos, debito: 0, credito: neto });
    if (iva > 0.009) lineas.push({ cuentaCodigo: cfg.cuentaIva, debito: 0, credito: iva });
    return crearAsientoContable(tenant.id, {
      fecha: opts.fecha, concepto: opts.concepto, origen: "ingreso_automatico",
      referencia: opts.referencia, lineas: lineas, creadoPor: opts.creadoPor || "sistema", sedeId: opts.sedeId || ""
    });
  }
  // El asiento automático de COBRAR algo que ya estaba a crédito (un abono
  // posterior a una orden con saldo pendiente, o un pago de convenio desde
  // Cartera) — el ingreso YA se reconoció al momento de la venta (ver
  // crearAsientoVentaYCobro), así que esto NUNCA vuelve a acreditar
  // Ingresos: solo mueve el dinero de la cuenta por cobrar (Clientes o
  // Convenios) a donde de verdad entró (Caja/Bancos/Cashea).
  function crearAsientoCobroCuentaPorCobrar(tenant, opts) {
    if (!tenant || !tenant.moduloContableAutorizado) return Promise.resolve(null);
    var cfg = configContable(tenant);
    var total = Math.round((opts.lineasPago || []).reduce(function (a, l) { return a + (l.montoBase || 0); }, 0) * 100) / 100;
    if (total <= 0.009) return Promise.resolve(null);
    var porMetodoAgrupado = {};
    (opts.lineasPago || []).forEach(function (l) {
      var cuenta = cfg.cuentaPorMetodo[l.metodoPago] || cfg.cuentaPorMetodo.otro;
      porMetodoAgrupado[cuenta] = (porMetodoAgrupado[cuenta] || 0) + (l.montoBase || 0);
    });
    var lineas = Object.keys(porMetodoAgrupado).map(function (cuentaCodigo) {
      return { cuentaCodigo: cuentaCodigo, debito: Math.round(porMetodoAgrupado[cuentaCodigo] * 100) / 100, credito: 0 };
    });
    lineas.push({ cuentaCodigo: opts.cuentaPorCobrar || "1305", debito: 0, credito: total });
    return crearAsientoContable(tenant.id, {
      fecha: opts.fecha, concepto: opts.concepto, origen: "ingreso_automatico",
      referencia: opts.referencia, lineas: lineas, creadoPor: opts.creadoPor || "sistema", sedeId: opts.sedeId || ""
    });
  }

  // ---------------------------------------------------------------------
  // CONSENTIMIENTOS INFORMADOS (Resolución 3100 de 2019, Colombia) — para
  // los procesos de toma de muestra que lo requieran. Se firman en el
  // dispositivo del laboratorio (el paciente firma con el dedo) o a
  // distancia: se genera un enlace público (sin necesidad de iniciar
  // sesión) que el paciente abre en su propio celular desde firmar.html.
  // ---------------------------------------------------------------------
  function listConsentimientosPorOrden(tenantId, orderId) {
    var db = loadDB();
    return ((db && db.consentimientos) || []).filter(function (c) { return c.tenantId === tenantId && c.orderId === orderId; }).sort(function (a, b) { return b.creadoEn.localeCompare(a.creadoEn); });
  }
  function getConsentimiento(id) {
    var db = loadDB();
    return ((db && db.consentimientos) || []).filter(function (c) { return c.id === id; })[0];
  }
  function createConsentimiento(data) {
    var db = loadDB();
    db.consentimientos = db.consentimientos || [];
    var c = Object.assign({ id: uid("cons"), estado: "pendiente", creadoEn: nowISO() }, data);
    db.consentimientos.push(c);
    saveDB(db);
    fbWrite("consentimientos", c.id, c);
    return c;
  }
  function updateConsentimiento(id, patch) {
    var db = loadDB();
    var c = (db.consentimientos || []).filter(function (x) { return x.id === id; })[0];
    if (!c) return null;
    Object.assign(c, patch);
    saveDB(db);
    fbWrite("consentimientos", c.id, c);
    return c;
  }
  // Usada desde firmar.html en modo demo (sin sesión, mismo navegador): solo
  // permite pasar de "pendiente" a "firmado" y solo toca los campos de la
  // firma, igual que la regla equivalente de firestore.rules para el modo
  // real — así el comportamiento es idéntico en ambos modos.
  function firmarConsentimientoPublico(id, firma) {
    var db = loadDB();
    var c = ((db && db.consentimientos) || []).filter(function (x) { return x.id === id; })[0];
    if (!c || c.estado !== "pendiente") return null;
    c.estado = "firmado";
    c.firmaPacienteDataUrl = firma.firmaPacienteDataUrl;
    c.nombreFirmante = firma.nombreFirmante;
    c.documentoFirmante = firma.documentoFirmante;
    c.relacionFirmante = firma.relacionFirmante;
    c.fechaFirma = nowISO();
    saveDB(db);
    fbWrite("consentimientos", c.id, c);
    return c;
  }

  global.BIO_STORE = {
    mensajeErrorFirestore: mensajeErrorFirestore,
    seedIfEmpty: seedIfEmpty,
    loadDB: loadDB,
    saveDB: saveDB,
    uid: uid,
    nowISO: nowISO,
    addAudit: addAudit,
    listAudit: listAudit,
    listAuditRemoto: listAuditRemoto,
    conLimiteDeTiempo: conLimiteDeTiempo,
    listTenants: listTenants,
    getTenant: getTenant,
    saveTenant: saveTenant,
    updateTenant: updateTenant,
    createTenant: createTenant,
    agregarEquipoConectado: agregarEquipoConectado,
    eliminarEquipoConectado: eliminarEquipoConectado,
    agregarPerfilEtiqueta: agregarPerfilEtiqueta,
    eliminarPerfilEtiqueta: eliminarPerfilEtiqueta,
    agregarDescuentoPreestablecido: agregarDescuentoPreestablecido,
    eliminarDescuentoPreestablecido: eliminarDescuentoPreestablecido,
    agregarMetodoPagoPersonalizado: agregarMetodoPagoPersonalizado,
    eliminarMetodoPagoPersonalizado: eliminarMetodoPagoPersonalizado,
    getOrderByNumero: getOrderByNumero,
    recibirResultadoEquipo: recibirResultadoEquipo,
    listUsers: listUsers,
    findUser: findUser,
    createUser: createUser,
    updateUser: updateUser,
    deleteUser: deleteUser,
    listPatients: listPatients,
    getPatient: getPatient,
    createPatient: createPatient,
    updatePatient: updatePatient,
    deletePatient: deletePatient,
    listOrders: listOrders,
    getOrder: getOrder,
    nextOrderNumber: nextOrderNumber,
    verificarYCorregirNumerosOrdenDuplicados: verificarYCorregirNumerosOrdenDuplicados,
    repararNumerosOrdenRevertidosPorFalsoPositivo: repararNumerosOrdenRevertidosPorFalsoPositivo,
    FORMATOS_NUMERO_ORDEN: FORMATOS_NUMERO_ORDEN,
    createOrder: createOrder,
    deleteOrder: deleteOrder,
    saveOrder: saveOrder,
    recalcEstadoGeneral: recalcEstadoGeneral,
    isRealMode: function () { return MODE === "real"; },
    initRealtime: initRealtime,
    stopRealtime: stopRealtime,
    onRealtimeChange: onRealtimeChange,
    provisionRealAccount: provisionRealAccount,
    loginReal: loginReal,
    verificarSuspensionEnServidor: verificarSuspensionEnServidor,
    logoutReal: logoutReal,
    restoreRealtime: restoreRealtime,
    restoreRealtimePortalAliado: restoreRealtimePortalAliado,
    restoreSuperadminSession: restoreSuperadminSession,
    crm: { list: crmList, watch: crmWatch, create: crmCreate, update: crmUpdate, delete: crmDelete },
    visitantesLanding: { list: visitantesLandingList, watch: visitantesLandingWatch },
    tenantsGlobal: {
      list: tenantsListGlobal, listBasico: tenantsListGlobalBasico, listConConteos: tenantsListGlobalConConteos,
      watch: tenantsWatchGlobal, getOnce: tenantGetOnce, listUsuarios: listUsuariosTenantOnce, promoverUsuarioAAdmin: promoverUsuarioAAdmin,
      desactivarUsuario: desactivarUsuarioTenant,
      diagnosticarAcceso: diagnosticarAccesoTenant, repararPerfilAcceso: repararPerfilAcceso, repararPermisosOperativos: repararPermisosOperativos,
      listPreciosOnce: tenantListPreciosOnce, bulkSetPreciosOnce: tenantBulkSetPreciosOnce, addAuditOnce: tenantAddAuditOnce,
      eliminar: deleteTenantCompleto
    },
    plantillas: { list: plantillasList, watch: plantillasWatch, create: plantillasCreate, update: plantillasUpdate, remove: plantillasDelete },
    landingImagenes: { list: landingImagenesList, set: landingImagenesSet, remove: landingImagenesDelete },
    landingClientes: { list: landingClientesList, create: landingClientesCreate, update: landingClientesUpdate, remove: landingClientesDelete },
    anuncioPopup: { get: anuncioPopupGet, set: anuncioPopupSet, remove: anuncioPopupDelete },
    demoSitioWeb: { get: demoSitioWebGet, set: demoSitioWebSet },
    resultadosPublicos: { get: resultadoPublicoGet, set: resultadoPublicoSet, setPreliminar: resultadoPublicoSetPreliminar, agregarHistorial: resultadoPublicoAgregarHistorial, subirPdf: resultadoPublicoSubirPdf },
    fbWriteConfirmado: fbWriteConfirmado,
    reservarCodigoConsulta: reservarCodigoConsulta,
    qc: {
      listControles: listQCControles, getControl: getQCControl, createControl: createQCControl, updateControl: updateQCControl,
      deleteControl: deleteQCControl,
      listLecturas: listQCLecturas, createLectura: createQCLectura, deleteLectura: deleteQCLectura
    },
    cotizador: {
      listPrecios: listPrecios, setPrecio: setPrecio, bulkSetPrecios: bulkSetPrecios,
      listPreciosDeSede: listPreciosDeSede, listPreciosEfectivos: listPreciosEfectivos, quitarPrecioDeSede: quitarPrecioDeSede,
      listCotizaciones: listCotizaciones, createCotizacion: createCotizacion, updateCotizacion: updateCotizacion,
      listExamenesPersonalizados: listExamenesPersonalizados, bulkUpsertExamenesPersonalizados: bulkUpsertExamenesPersonalizados,
      listConvenios: listConvenios, createConvenio: createConvenio, updateConvenio: updateConvenio, eliminarConvenio: eliminarConvenio,
      listConvenioPrecios: listConvenioPrecios, setConvenioPrecio: setConvenioPrecio, quitarConvenioPrecio: quitarConvenioPrecio,
      listPaquetes: listPaquetes, createPaquete: createPaquete, updatePaquete: updatePaquete, eliminarPaquete: eliminarPaquete,
      listExamenesReferencia: listExamenesReferencia, bulkUpsertExamenesReferencia: bulkUpsertExamenesReferencia,
      setPrecioVentaReferencia: setPrecioVentaReferencia, eliminarExamenReferencia: eliminarExamenReferencia,
      listLaboratoriosReferencia: listLaboratoriosReferencia, crearLaboratorioReferencia: crearLaboratorioReferencia,
      renombrarLaboratorioReferencia: renombrarLaboratorioReferencia, eliminarLaboratorioReferencia: eliminarLaboratorioReferencia,
      crearConvenioPago: crearConvenioPago, listConvenioPagos: listConvenioPagos
    },
    remarketing: {
      listReglas: listReglasRemarketing, bulkCreateReglas: bulkCreateReglasRemarketing, updateRegla: updateReglaRemarketing,
      listContactos: listRemarketingContactos, registrarContacto: registrarContactoRemarketing
    },
    inventario: {
      listInsumos: listInsumos, getInsumo: getInsumo, createInsumo: createInsumo, updateInsumo: updateInsumo, deleteInsumo: deleteInsumo,
      listRecetas: listRecetas, listRecetasEfectivas: listRecetasEfectivas, guardarRecetaExamen: guardarRecetaExamen,
      listKardex: listKardex, registrarEntrada: registrarEntradaInventario, registrarAjuste: registrarAjusteInventario,
      trasladar: trasladarStockInventario,
      stockDeSede: _stockEfectivo,
      ALMACEN_GENERAL_ID: ALMACEN_GENERAL_ID
    },
    facturacion: {
      listRipsGenerados: listRipsGenerados, guardarRipsGenerado: guardarRipsGenerado,
      listFacturasGeneradas: listFacturasGeneradas, nextNumeroFactura: nextNumeroFactura, guardarFacturaGenerada: guardarFacturaGenerada,
      setProveedorFacturacion: setProveedorFacturacion
    },
    contabilidad: {
      listCuentas: listCuentasContables, sembrarPlanPorDefecto: sembrarPlanCuentasPorDefecto, upsertCuenta: upsertCuentaContable,
      listAsientos: listAsientosContables, nextNumeroAsiento: nextNumeroAsientoContable,
      crearAsiento: crearAsientoContable, eliminarAsiento: eliminarAsientoContable,
      crearAsientoVentaYCobro: crearAsientoVentaYCobro, crearAsientoCobroCuentaPorCobrar: crearAsientoCobroCuentaPorCobrar,
      getConfig: configContable, setConfig: setConfigContable
    },
    consentimientos: {
      listPorOrden: listConsentimientosPorOrden, get: getConsentimiento, create: createConsentimiento,
      update: updateConsentimiento, firmarPublico: firmarConsentimientoPublico
    },
    medicos: {
      list: listMedicosRemitentes, get: getMedicoRemitente, create: createMedicoRemitente,
      update: updateMedicoRemitente, eliminar: eliminarMedicoRemitente,
      listTarifasExamen: listMedicoTarifasExamen, setTarifaExamen: setMedicoTarifaExamen, quitarTarifaExamen: quitarMedicoTarifaExamen
    },
    caja: {
      turnoAbierto: turnoAbiertoCaja, listTurnos: listTurnosCaja, getTurno: getTurnoCaja,
      abrirTurno: abrirTurnoCaja, agregarMovimiento: agregarMovimientoCaja, cerrarTurno: cerrarTurnoCaja
    }
  };
})(window);
