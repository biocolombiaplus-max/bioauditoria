/* BIOsoft — Autenticación y manejo de sesión.
   El modo Demo (usuarios sembrados en localStorage) sigue funcionando exactamente
   igual que siempre. Si el usuario/clave no es de la demo y el usuario ingresó un
   correo, se intenta como cuenta real de laboratorio contra Firebase. */
(function (global) {
  "use strict";

  var SESSION_KEY = "biosoft_session_v1";

  var FIREBASE_ERRORS = {
    "auth/wrong-password": "Contraseña incorrecta.",
    "auth/invalid-credential": "Usuario o contraseña incorrectos.",
    "auth/user-not-found": "Usuario no encontrado o inactivo.",
    "auth/invalid-email": "El correo ingresado no es válido.",
    "auth/too-many-requests": "Demasiados intentos. Espera un momento e inténtalo de nuevo.",
    "auth/network-request-failed": "No hay conexión con el servidor. Verifica tu internet.",
    "auth/missing-email": "Ingresa tu correo electrónico.",
    "auth/requires-recent-login": "Por seguridad, vuelve a escribir tu contraseña actual correctamente para confirmar el cambio.",
    "auth/email-already-in-use": "Ese correo ya está en uso por otra cuenta."
  };
  function mapFirebaseError(err) {
    if (err && err.code && FIREBASE_ERRORS[err.code]) return FIREBASE_ERRORS[err.code];
    // "failed-precondition" (al entrar) y "The client has already been
    // terminated" (en cualquier acción posterior) son la MISMA causa: otra
    // pestaña/ventana de BIOsoft abierta en el mismo navegador dejó el
    // almacenamiento sin conexión en conflicto y Firestore apagó el cliente
    // de esta pestaña — no tiene nada que ver con las Reglas de Firestore
    // (esas fallan con "permission-denied") ni con el correo/contraseña. Se
    // centraliza en BIO_STORE.mensajeErrorFirestore() porque afecta por
    // igual al login y a cualquier botón del superadmin (ver store.js).
    // "INTERNAL ASSERTION FAILED" (sin código): la copia local de Firestore
    // (IndexedDB) quedó corrupta en este dispositivo — misma centralización
    // que el caso de "pestaña bloqueada" de arriba, ver el comentario
    // completo en BIO_STORE.mensajeErrorFirestore(). Bug real reportado: el
    // mensaje crudo del SDK salía tal cual bajo el formulario de login,
    // justo después de que el navegador se hubiera cerrado solo varias
    // veces por quedarse sin memoria (celular con señal débil).
    if ((err && err.code === "failed-precondition") || (err && err.message && (/already been terminated/i.test(err.message) || /internal assertion failed/i.test(err.message)))) {
      return BIO_STORE.mensajeErrorFirestore(err);
    }
    // Errores propios que lanza loginReal() (ej. "Esta cuenta no tiene un
    // laboratorio asociado." o "No se encontró el usuario del laboratorio.")
    // no traen un código auth/* de Firebase — antes se perdían y siempre se
    // mostraba el mensaje genérico, ocultando la causa real y dificultando
    // el soporte a laboratorios que sí lograron entrar a Firebase Auth
    // (ej. después de restablecer su contraseña) pero cuyo registro en el
    // laboratorio quedó incompleto o desactivado.
    if (err && err.message && !err.code) return err.message;
    // Caso real que motivó esto: un usuario cuya contraseña SÍ era correcta
    // (Firebase Auth lo dejaba entrar, con fecha de acceso actualizándose
    // cada intento) y cuyo enlace de perfil estaba en orden, seguía viendo
    // "Usuario no encontrado o inactivo" — porque un error real de
    // Firestore (ej. "permission-denied" al cargar las colecciones del
    // laboratorio en initRealtime) tiene SÍ un err.code, pero uno que no es
    // auth/* y por eso no estaba en FIREBASE_ERRORS ni en el chequeo de
    // arriba — así que caía aquí y se mostraba el mismo mensaje genérico de
    // "cuenta inactiva", mandando a cualquiera a revisar la cuenta cuando
    // el problema real estaba en otro lado. Ahora, si hay un código
    // reconocible (aunque no tenga traducción amigable), se muestra tal
    // cual — mejor un mensaje técnico que uno que oculta la causa real.
    if (err && err.code) return "No se pudo completar el ingreso (código: " + err.code + "). Si tu correo y contraseña son correctos, escríbenos a soporte con este código.";
    return "Usuario no encontrado o inactivo.";
  }

  function buildSession(user, esReal) {
    return {
      userId: user.id, username: user.username, nombre: user.nombre, rol: user.rol, tenantId: user.tenantId,
      secciones: user.secciones || [], fotoUrl: user.fotoUrl || "", iniciadoEn: BIO_STORE.nowISO(), real: !!esReal,
      puedeGestionarRemisiones: !!user.puedeGestionarRemisiones,
      permisosExtra: user.permisosExtra || [],
      permisosRestringidos: user.permisosRestringidos || [],
      // Permisos de precios/descuentos para cajero(a)/recepción (ver
      // "Usuarios del Laboratorio" → Editar): por defecto (sin marcar)
      // mantienen exactamente el comportamiento de siempre — pueden editar
      // la Lista de Precios y escribir cualquier descuento libremente en
      // Nueva Orden. El Administrador puede restringir esto puntualmente
      // por usuario, sin afectar a los demás.
      restringirPrecios: !!user.restringirPrecios,
      descuentoSoloPreestablecidos: !!user.descuentoSoloPreestablecidos,
      // Permiso puntual para eliminar órdenes (ver "Usuarios del
      // Laboratorio" → Editar): el Administrador siempre puede, sin
      // importar esto (ver puedeEliminarOrdenes más abajo) — para
      // cualquier otro rol, eliminar queda bloqueado salvo que se le
      // marque este permiso, y aun así se le sigue pidiendo la clave de
      // administrador al momento de eliminar (ver views-orders.js).
      puedeEliminarOrdenes: !!user.puedeEliminarOrdenes,
      // sedeId: la sede fija de este usuario (ver AISLAMIENTO POR SEDE más
      // abajo). verTodasLasSedes: aunque tenga una sede fija asignada, el
      // Administrador le dio permiso de además poder ver el consolidado de
      // todas las sedes cuando lo necesite (ver sedeVistaAdmin más abajo,
      // que pese al nombre ya no es solo para el rol admin).
      sedeId: user.sedeId || "",
      verTodasLasSedes: !!user.verTodasLasSedes,
      convenioId: user.convenioId || ""
    };
  }

  /* Devuelve una Promesa siempre (tanto para demo como para cuentas reales),
     para que el único punto que llama a login() pueda usar await de forma
     consistente sin importar qué camino se tome internamente. */
  function login(username, password) {
    // Todo el cuerpo queda envuelto en try/catch: login() DEBE devolver
    // siempre una Promesa, nunca lanzar de forma síncrona — es lo único que
    // llama quien dibuja el botón "Ingresando…" (ver wireLogin en
    // router.js). Caso real reportado: un administrador real se quedaba
    // viendo "Ingresando…" para siempre, sin ningún mensaje de error. La
    // causa más probable es que algo (una extensión del navegador
    // bloqueando Firebase, un script que no cargó a tiempo) deja
    // global.BIO_FB sin definir justo al momento de intentar entrar —
    // BIO_STORE.loginReal() lo usa de inmediato, ANTES de devolver
    // cualquier promesa, así que ese fallo era una excepción síncrona que
    // se escapaba de login() entero y dejaba el botón del formulario
    // congelado para siempre, porque el .then() de wireLogin nunca llegaba
    // a ejecutarse.
    try {
      var user = BIO_STORE.findUser(username);
      if (user) {
        if (!user.activo) return Promise.resolve({ ok: false, error: "Usuario no encontrado o inactivo." });
        if (user.password !== password) return Promise.resolve({ ok: false, error: "Contraseña incorrecta." });
        var session = buildSession(user, false);
        sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
        BIO_STORE.addAudit(user.tenantId, user.nombre, user.rol, "LOGIN", "sesion", user.id, "Inicio de sesión exitoso.");
        return Promise.resolve({ ok: true, session: session });
      }
      // Si no es un usuario Demo y tampoco tiene forma de correo, lo más
      // probable es que sea un usuario real escribiendo su nombre de usuario
      // en vez de su correo (las cuentas reales SIEMPRE inician sesión con
      // correo electrónico) — antes esto devolvía el mismo mensaje genérico
      // de "inactivo", que hacía pensar que su cuenta estaba dañada cuando en
      // realidad solo le faltaba escribir el correo completo.
      if (username.indexOf("@") === -1) return Promise.resolve({ ok: false, error: "Si tu laboratorio ya tiene BIOsoft, ingresa tu correo electrónico completo (el que usaste al crear tu cuenta), no solo tu nombre de usuario." });
      return BIO_STORE.loginReal(username, password).then(function (realUser) {
        if (realUser.tenantId) {
          var tenant = BIO_STORE.getTenant(realUser.tenantId);
          if (tenant && tenant.suspendido) {
            BIO_STORE.logoutReal();
            return { ok: false, error: "El acceso de tu laboratorio está suspendido por pago pendiente. Escríbenos por WhatsApp para reactivarlo." };
          }
        }
        // A diferencia del modo Demo, este chequeo faltaba en el camino real:
        // un usuario desactivado por su administrador (ej. desde "Usuarios del
        // Laboratorio") podía autenticarse contra Firebase Auth igual, ya que
        // ese estado "activo" vive en Firestore, no en Firebase Auth.
        if (realUser.rol !== "superadmin" && realUser.activo === false) {
          BIO_STORE.logoutReal();
          return { ok: false, error: "Tu usuario fue desactivado por el administrador de tu laboratorio." };
        }
        var session = buildSession(realUser, true);
        sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
        BIO_STORE.addAudit(realUser.tenantId, realUser.nombre, realUser.rol, "LOGIN", "sesion", realUser.id, "Inicio de sesión exitoso.");
        return { ok: true, session: session };
      }).catch(function (err) {
        // Se deja en consola el error crudo (código y mensaje de Firebase/
        // Firestore) — el mensaje que ve el usuario ya se simplifica para no
        // asustarlo, pero sin esto, diagnosticar un fallo real (ej. un
        // permission-denied en alguna colección de initRealtime) exigía
        // reproducirlo con las herramientas de desarrollador abiertas.
        console.error("BIOsoft: error de inicio de sesión ->", err && err.code, err && err.message);
        return { ok: false, error: mapFirebaseError(err) };
      });
    } catch (err) {
      console.error("BIOsoft: fallo inesperado (síncrono) al iniciar sesión ->", err);
      return Promise.resolve({ ok: false, error: "No se pudo completar el ingreso. Verifica tu conexión a internet y que no haya una extensión del navegador (bloqueador de anuncios, antivirus) interfiriendo, luego inténtalo de nuevo." });
    }
  }

  function logout() {
    var s = getSession();
    // La sesión se borra PRIMERO, antes de cualquier otra cosa — si el
    // registro de auditoría o el cierre real de Firebase (más abajo)
    // fallaran de forma síncrona por cualquier motivo, igual queda
    // garantizado que la persona pueda salir de su cuenta en este
    // dispositivo. Antes, un error ahí interrumpía logout() a la mitad y
    // sessionStorage.removeItem() nunca llegaba a ejecutarse, dejando a la
    // persona con la sesión "cerrada a medias": seguía viendo sus propios
    // datos en pantalla sin poder salir (bug real reportado: el botón
    // "Cerrar sesión" no hacía nada visible al tocarlo).
    sessionStorage.removeItem(SESSION_KEY);
    try {
      if (s) BIO_STORE.addAudit(s.tenantId, s.nombre, s.rol, "LOGOUT", "sesion", s.userId, "Cierre de sesión.");
      if (s && s.real) BIO_STORE.logoutReal();
    } catch (e) {
      console.warn("BIOsoft: error no crítico al cerrar sesión (la sesión ya quedó cerrada igual) ->", e);
    }
  }

  function getSession() {
    var raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    try { return JSON.parse(raw); } catch (e) { return null; }
  }

  /* Se llama al arrancar la app si ya hay sesión guardada. Para sesiones Demo
     no hace nada (ya están en localStorage). Para sesiones reales, vuelve a
     poblar los datos del laboratorio desde Firestore sin pedir clave de nuevo. */
  function rehydrate() {
    var s = getSession();
    if (!s || !s.real) return Promise.resolve(true);
    var restaurar = s.rol === "superadmin" ? BIO_STORE.restoreSuperadminSession()
      : s.rol === "aliado" ? BIO_STORE.restoreRealtimePortalAliado(s.tenantId, s.convenioId)
      : BIO_STORE.restoreRealtime(s.tenantId);
    return restaurar.then(function () {
      // La sesión guarda una FOTO de secciones/permisosExtra tomada al
      // iniciar sesión — si un administrador le cambia esos permisos a un
      // usuario que ya tenía la pestaña abierta, sin esto el cambio nunca
      // se reflejaba hasta que esa persona cerrara sesión del todo (un
      // simple refrescar de página no alcanzaba). Aquí se refresca desde
      // su documento real, que restoreRealtime ya acaba de traer.
      function actualizarSesionDesdeUsuario() {
        var usuarioActual = BIO_STORE.listUsers(s.tenantId).filter(function (u) { return u.id === s.userId; })[0];
        if (usuarioActual) {
          s.secciones = usuarioActual.secciones || [];
          s.permisosExtra = usuarioActual.permisosExtra || [];
          s.permisosRestringidos = usuarioActual.permisosRestringidos || [];
          s.puedeGestionarRemisiones = !!usuarioActual.puedeGestionarRemisiones;
          s.sedeId = usuarioActual.sedeId || "";
          s.verTodasLasSedes = !!usuarioActual.verTodasLasSedes;
          s.restringirPrecios = !!usuarioActual.restringirPrecios;
          s.descuentoSoloPreestablecidos = !!usuarioActual.descuentoSoloPreestablecidos;
          s.rol = usuarioActual.rol || s.rol;
          sessionStorage.setItem(SESSION_KEY, JSON.stringify(s));
        }
        return true;
      }
      if (s.rol === "superadmin") return true;
      // Lectura forzada al servidor (no la copia local en realCache, que
      // puede venir de la caché del Modo Offline) — mismo motivo que
      // verificarSuspensionEnServidor() en store.js: un laboratorio
      // recién reactivado no debe quedar afuera por una copia local
      // desactualizada en ESTE dispositivo.
      return BIO_STORE.verificarSuspensionEnServidor(s.tenantId).then(function (suspendido) {
        if (suspendido) {
          BIO_STORE.logoutReal();
          sessionStorage.removeItem(SESSION_KEY);
          return false;
        }
        return actualizarSesionDesdeUsuario();
      });
    }).catch(function () {
      sessionStorage.removeItem(SESSION_KEY);
      return false;
    });
  }

  function currentTenant() {
    var s = getSession();
    if (!s || !s.tenantId) return null;
    return BIO_STORE.getTenant(s.tenantId);
  }

  function isRole() {
    var s = getSession();
    if (!s) return false;
    for (var i = 0; i < arguments.length; i++) if (arguments[i] === s.rol) return true;
    return false;
  }

  /* Permiso adicional (ver catalog.js -> PERMISOS_EXTRA_DISPONIBLES),
     otorgado uno por uno por el Administrador a cualquier usuario que no
     sea él mismo (Bacteriólogo(a)/Bioanalista, Recepción/Auxiliar/
     Asistente o Cajero(a)) para darle acceso extra a pantallas que no son
     parte de su menú por defecto. */
  function tienePermisoExtra(id) {
    var s = getSession();
    return !!(s && s.permisosExtra && s.permisosExtra.indexOf(id) !== -1);
  }

  /* El Administrador (y el superadmin) siempre puede eliminar una orden;
     cualquier otro rol solo si se le marcó el permiso puntual
     "puedeEliminarOrdenes" al editarlo (ver views-admin.js). Esto solo
     decide si el botón de eliminar aparece/funciona en absoluto — al
     eliminar de verdad, views-orders.js igual pide la clave de
     administrador (verificarClaveAdmin), caso tenga o no este permiso. */
  function puedeEliminarOrdenes() {
    var s = getSession();
    return !!(s && (s.rol === "admin" || s.rol === "superadmin" || s.puedeEliminarOrdenes));
  }

  /* Envía el correo de restablecimiento de contraseña de Firebase. Por
     seguridad, nunca revela si el correo existe o no en el sistema: un
     "usuario no encontrado" se responde igual que un envío exitoso, para no
     permitir que alguien use este formulario para adivinar qué correos están
     registrados como clientes reales de BIOsoft. */
  function recuperarContrasena(email) {
    if (!email || email.indexOf("@") === -1) {
      return Promise.resolve({ ok: false, error: "Ingresa un correo electrónico válido." });
    }
    if (typeof global.BIO_FB === "undefined" || !global.BIO_FB) {
      return Promise.resolve({ ok: false, error: "No se pudo conectar con el servidor. Verifica tu conexión a internet." });
    }
    return global.BIO_FB.auth.sendPasswordResetEmail(email).then(function () {
      return { ok: true };
    }).catch(function (err) {
      if (err && err.code === "auth/user-not-found") return { ok: true };
      return { ok: false, error: mapFirebaseError(err) };
    });
  }

  // Corrige el correo de acceso de la CUENTA REAL CON LA QUE SE HA INICIADO
  // SESIÓN (ej. se escribió mal al crearla — "fmail.com" en vez de
  // "gmail.com" — y nunca podría recibir un correo de restablecer
  // contraseña). Por seguridad, Firebase Auth solo permite cambiar el
  // correo de la cuenta que está activa en ESTE MISMO navegador en este
  // momento — ni un Administrador ni el superadmin pueden hacerlo por otro
  // usuario desde su propia sesión (mismo límite que ya existe para
  // cambiar la contraseña de otra persona, ver recuperarContrasena arriba
  // y el botón "Enviar enlace para restablecer contraseña" en Usuarios del
  // Laboratorio). Por eso, si quien tiene el correo mal escrito no es
  // quien está usando BIOsoft ahora mismo, esa persona tiene que iniciar
  // sesión ella misma (con su correo actual, aunque esté mal escrito, y su
  // contraseña de siempre) para poder corregirlo. Pide la contraseña
  // actual de nuevo (reautenticación) porque Firebase exige un inicio de
  // sesión reciente para un cambio tan sensible como este.
  function cambiarCorreoPropio(nuevoCorreo, claveActual) {
    if (!nuevoCorreo || nuevoCorreo.indexOf("@") === -1) return Promise.resolve({ ok: false, error: "Ingresa un correo electrónico válido." });
    if (typeof global.BIO_FB === "undefined" || !global.BIO_FB) return Promise.resolve({ ok: false, error: "No se pudo conectar con el servidor. Verifica tu conexión a internet." });
    var currentUser = global.BIO_FB.auth.currentUser;
    if (!currentUser) return Promise.resolve({ ok: false, error: "Tu sesión no está activa en el servidor — cierra sesión, vuelve a entrar e inténtalo de nuevo." });
    var credencial = firebase.auth.EmailAuthProvider.credential(currentUser.email, claveActual);
    return currentUser.reauthenticateWithCredential(credencial).then(function () {
      return currentUser.updateEmail(nuevoCorreo);
    }).then(function () {
      // La sesión guardada en este navegador (sessionStorage) también
      // identifica al usuario por su correo (username) — se actualiza aquí
      // mismo para que el resto de la pantalla (y la próxima vez que esta
      // pestaña necesite el dato) ya lo muestre correcto sin esperar a
      // cerrar sesión y volver a entrar.
      var s = getSession();
      if (s) { s.username = nuevoCorreo; sessionStorage.setItem(SESSION_KEY, JSON.stringify(s)); }
      return { ok: true };
    }).catch(function (err) {
      return { ok: false, error: mapFirebaseError(err) };
    });
  }

  function verificarClaveAdmin(clave) {
    var s = getSession();
    if (!s) return false;
    if (s.rol === "superadmin") return true;
    var tenant = BIO_STORE.getTenant(s.tenantId);
    return !!tenant && tenant.claveAdmin === clave;
  }

  // -----------------------------------------------------------------------
  // AISLAMIENTO POR SEDE (ver tenant.multisede en catalog.js): un usuario
  // con una sede asignada ("Sede a la que pertenece" en Usuarios del
  // Laboratorio) solo debe ver/trabajar los pacientes y órdenes de ESA
  // sede — nunca los de otra sede del mismo laboratorio. El Administrador
  // SIEMPRE ve todo el laboratorio completo, sin importar si por error le
  // quedó una sede asignada (es la decisión de diseño original: "el
  // Administrador siempre ve todo"). Un usuario sin sede asignada
  // (sedeId vacío) también ve todo — así quedan, sin ningún cambio, todos
  // los laboratorios que nunca activaron Multisede. Y si el Administrador
  // marcó "Permitir que vea todas las sedes" al editarlo, tampoco queda
  // encerrado en su sede fija: puede elegir ver el consolidado o pararse
  // en una sede en particular, igual que el Administrador (ver
  // puedeElegirVistaSede/sedeVistaAdmin más abajo).
  // -----------------------------------------------------------------------
  function sedeRestringida() {
    var s = getSession();
    return !!(s && s.sedeId && s.rol !== "admin" && !s.verTodasLasSedes);
  }
  function puedeElegirVistaSede(s) {
    return !!(s && (s.rol === "admin" || s.verTodasLasSedes));
  }

  // -----------------------------------------------------------------------
  // VISTA DE SEDE: el Administrador siempre ve TODO el laboratorio de forma
  // permanente (ver sedeRestringida arriba), y cualquier otro usuario al
  // que se le haya marcado "Permitir que vea todas las sedes" tampoco queda
  // encerrado en su sede fija — ambos pueden elegir voluntariamente
  // "pararse" en una sede en particular desde un selector en el Panel
  // Principal, para trabajar sin que se mezclen los datos de las demás
  // (igual que hacen los sistemas de laboratorios grandes con varias
  // sucursales) y volver a "Todas las sedes" cuando quieran. A diferencia
  // de sedeId (una asignación PERMANENTE del usuario, guardada en su
  // perfil), esta es solo una PREFERENCIA DE VISTA de este navegador/
  // dispositivo — se guarda en localStorage (no en Firestore) para no
  // tocar el perfil del usuario ni afectar a otras personas, y sigue ahí
  // entre una sesión y la siguiente en el mismo aparato.
  function claveVistaSedeAdmin(s) {
    return "biosoft_vista_sede_" + s.tenantId + "_" + (s.userId || s.id || "");
  }
  function sedeVistaAdmin() {
    var s = getSession();
    if (!puedeElegirVistaSede(s)) return "";
    try { return localStorage.getItem(claveVistaSedeAdmin(s)) || ""; } catch (e) { return ""; }
  }
  function setSedeVistaAdmin(sedeId) {
    var s = getSession();
    if (!puedeElegirVistaSede(s)) return;
    try { localStorage.setItem(claveVistaSedeAdmin(s), sedeId || ""); } catch (e) {}
  }
  // El id de sede "en uso" ahora mismo para filtrar u ocultar datos: la
  // sede fija de un usuario restringido, o la vista que eligió quien puede
  // elegir (Administrador, o un usuario con "ver todas las sedes"), o ""
  // si debe verse todo el laboratorio. Único punto de verdad que usan
  // tanto filtrarPorSedeActual() como cualquier pantalla que necesite
  // bloquear el acceso directo a un registro de otra sede (ver abrirOrden
  // en views-orders.js).
  function sedeEnUso() {
    var s = getSession();
    if (!s) return "";
    if (sedeRestringida()) return s.sedeId;
    if (puedeElegirVistaSede(s)) return sedeVistaAdmin();
    return "";
  }
  /* Filtra un arreglo de registros con campo sedeId (órdenes, hojas de
     trabajo, etc.) a solo lo de la sede en uso ahora mismo — no filtra
     nada si debe verse todo el laboratorio (usuario sin restricción y sin
     ninguna vista de sede elegida). */
  function filtrarPorSedeActual(items) {
    var sede = sedeEnUso();
    if (!sede) return items;
    return items.filter(function (x) { return x.sedeId === sede; });
  }

  global.BIO_AUTH = {
    login: login,
    logout: logout,
    getSession: getSession,
    rehydrate: rehydrate,
    currentTenant: currentTenant,
    isRole: isRole,
    tienePermisoExtra: tienePermisoExtra,
    puedeEliminarOrdenes: puedeEliminarOrdenes,
    verificarClaveAdmin: verificarClaveAdmin,
    recuperarContrasena: recuperarContrasena,
    cambiarCorreoPropio: cambiarCorreoPropio,
    sedeRestringida: sedeRestringida,
    filtrarPorSedeActual: filtrarPorSedeActual,
    sedeEnUso: sedeEnUso,
    sedeVistaAdmin: sedeVistaAdmin,
    setSedeVistaAdmin: setSedeVistaAdmin,
    puedeElegirVistaSede: puedeElegirVistaSede
  };
})(window);
