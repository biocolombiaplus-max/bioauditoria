/* BIOsoft — Shell de la aplicación, navegación y arranque */
(function (global) {
  "use strict";

  // Caso real reportado: en un laboratorio ocupado con varios usuarios a la
  // vez, armar una orden con varios exámenes/paquetes marcados podía
  // "perderse" sin ningún aviso — bastaba con que alguien más tocara
  // cualquier dato (otro compañero registrando un paciente, por ejemplo)
  // justo en el instante en que el foco NO estaba parado exactamente
  // dentro de un <input>/<textarea>/<select> (ej. recién se marcó una
  // casilla y el foco quedó libre un momento, o se estaba mirando la lista
  // antes de hacer clic en "Crear Orden"): ahí el refresco en tiempo real
  // de abajo (ver boot() -> estaEscribiendoEnFormulario) ya no se
  // consideraba "a mitad de algo" y reconstruía toda la pantalla desde
  // cero, borrando todo lo seleccionado sin ningún mensaje — se sentía
  // exactamente como que "no deja seleccionar nada". marcarFormularioSucio()
  // deja que una vista avise explícitamente "tengo cambios sin guardar"
  // mientras dure esa condición, sin depender de dónde esté el foco en
  // cada instante — ver su uso en Nueva Orden (views-orders.js). Vive a
  // este nivel (no dentro de boot()) para que renderRoute() también pueda
  // limpiarla sola en cuanto la ruta realmente cambia — así nunca queda
  // "pegada" en true si una vista se abandona sin pasar por su propio
  // botón Cancelar (ej. clic directo en otro ítem del menú).
  var formularioSucio = false;
  function marcarFormularioSucio(valor) { formularioSucio = !!valor; }

  var NAV = {
    superadmin: [
      { sec: "BIOSOFT", items: [
        { route: "crm", label: "Clientes (CRM)", icon: "send" },
        { route: "tenants", label: "Laboratorios Cliente", icon: "building" },
        { route: "dashboard", label: "Resumen Global", icon: "home" },
        { route: "campanas", label: "Rendimiento de Campañas", icon: "trending" },
        { route: "landing-imagenes", label: "Imágenes de la Landing", icon: "file" },
        { route: "anuncio-popup", label: "Popup del Día", icon: "send" }
      ]}
    ],
    admin: [
      { sec: "GENERAL", items: [{ route: "dashboard", label: "Panel Principal", icon: "home" }] },
      { sec: "OPERACIÓN", items: [
        { route: "pacientes", label: "Pacientes", icon: "users" },
        { route: "ordenes", label: "Órdenes de Laboratorio", icon: "clipboard" },
        { route: "resultados", label: "Resultados", icon: "flask" },
        { route: "hojas-trabajo", label: "Hojas de Trabajo", icon: "printer" },
        { route: "reportes", label: "Reportes y Envíos", icon: "send" },
        { route: "caja", label: "Caja", icon: "wallet" },
        { route: "productividad", label: "Productividad Mensual", icon: "activity" },
        { route: "calidad", label: "Control de Calidad", icon: "shield" },
        { route: "cotizador", label: "Cotizaciones", icon: "file" },
        { route: "marketing", label: "Marketing Digital", icon: "trending" },
        { route: "inventario", label: "Inventario y Reactivos", icon: "layers" },
        { route: "facturacion", label: "Facturación y RIPS", icon: "file", soloCO: true }
      ]},
      { sec: "ADMINISTRACIÓN", items: [
        { route: "usuarios", label: "Usuarios del Laboratorio", icon: "users" },
        { route: "medicos", label: "Médicos Remitentes", icon: "users" },
        { route: "catalogo", label: "Valores de Referencia", icon: "flask" },
        { route: "config", label: "Configuración del Laboratorio", icon: "settings" },
        { route: "auditoria", label: "Trazabilidad", icon: "history" }
      ]},
      // Siempre visible para el Administrador (con candado si el
      // superadmin todavía no lo autorizó — ver contabilidadAutorizada()
      // más abajo) en los países donde el módulo existe hoy — oculto por
      // completo en los demás, para no prometer algo que ahí no aplica.
      { sec: "CONTABILIDAD", items: [{ route: "contabilidad", label: "Módulo Contable", icon: "wallet", soloContabilidad: true }] }
    ],
    bacteriologo: [
      { sec: "GENERAL", items: [{ route: "dashboard", label: "Panel Principal", icon: "home" }] },
      { sec: "OPERACIÓN", items: [
        { route: "resultados", label: "Bandeja de Resultados", icon: "flask" },
        { route: "hojas-trabajo", label: "Hojas de Trabajo", icon: "printer" },
        { route: "calidad", label: "Control de Calidad", icon: "shield" }
      ]}
    ],
    // Un usuario de Recepción/Auxiliar/Asistente de Laboratorio SIEMPRE
    // puede crear/ver pacientes, crear/ver órdenes y capturar resultados
    // (borrador o preliminar) — esto ya no depende de que el Administrador
    // marque un permiso adicional (ver catalog.js -> PERMISOS_EXTRA_DISPONIBLES,
    // y el comentario en views-results.js -> puedeEditar): ese "opt-in" era
    // la causa más común de que un laboratorio reportara "no me deja crear
    // ni ver pacientes/órdenes/resultados" — la mayoría de administradores
    // nunca encontraba ese checkbox al crear al auxiliar. Validar/firmar un
    // resultado se queda SIEMPRE exclusivo de Administrador y
    // Bacteriólogo(a)/Bioanalista, sin excepción (ver views-results.js ->
    // puedeValidar y firestore.rules -> esRecepcion()).
    recepcion: [
      { sec: "GENERAL", items: [{ route: "dashboard", label: "Panel Principal", icon: "home" }] },
      { sec: "OPERACIÓN", items: [
        { route: "pacientes", label: "Pacientes", icon: "users" },
        { route: "ordenes", label: "Órdenes de Laboratorio", icon: "clipboard" },
        { route: "resultados", label: "Resultados", icon: "flask" },
        { route: "hojas-trabajo", label: "Hojas de Trabajo", icon: "printer" },
        { route: "reportes", label: "Reportes y Envíos", icon: "send" },
        { route: "cotizador", label: "Cotizaciones", icon: "file" },
        { route: "marketing", label: "Marketing Digital", icon: "trending" }
      ]}
    ],
    aliado: [
      { sec: "GENERAL", items: [{ route: "portal-aliado", label: "Portal de Resultados", icon: "flask" }] }
    ],
    // Acceso financiero puro por defecto: abre, mueve y cierra la caja de
    // su sede (o la del laboratorio completo, si no usa Multisede) y cobra
    // órdenes con saldo pendiente — nunca ve catálogo ni configuración, y
    // tampoco pacientes/resultados clínicos salvo que el Administrador le
    // otorgue ese permiso adicional puntual (ver PERMISOS_EXTRA_DISPONIBLES
    // en catalog.js). Ver views-caja.js y ALLOWED_ROUTES abajo.
    cajero: [
      { sec: "GENERAL", items: [{ route: "caja", label: "Caja", icon: "wallet" }] }
    ],
    // El usuario "Contador(a)" existe solo para el Módulo Contable: no ve
    // pacientes, órdenes ni resultados clínicos — es la persona que lleva
    // los libros/estados financieros, nunca necesita nada más (ver
    // "contador" en ROL_LABEL_POR_PAIS -> catalog.js). No aparece en el
    // selector de rol de "Usuarios del Laboratorio" mientras el
    // laboratorio no tenga el módulo autorizado (ver views-admin.js).
    contador: [
      { sec: "GENERAL", items: [{ route: "dashboard", label: "Panel Principal", icon: "home" }] },
      { sec: "CONTABILIDAD", items: [{ route: "contabilidad", label: "Módulo Contable", icon: "wallet" }] }
    ]
  };

  /* Cualquier usuario que no sea Administrador puede tener permisos extra
     (ver catalog.js -> PERMISOS_EXTRA_DISPONIBLES, asignados por usuario
     desde "Usuarios del Laboratorio") que le agregan pantallas de Recepción/
     Administración a su menú corto de por defecto. Estas dos funciones
     calculan el menú y las rutas permitidas de la sesión actual, en vez de
     leer NAV/ALLOWED_ROUTES directo por rol. */
  // Facturación (con o sin RIPS según el país) solo tiene sentido para
  // laboratorios en Colombia o Ecuador — los únicos dos con un módulo de
  // facturación construido hoy. "soloCO" quedó como nombre de la
  // propiedad por compatibilidad con datos/comentarios existentes, pero
  // ahora también deja pasar a Ecuador.
  var PAISES_CON_FACTURACION = ["CO", "EC"];
  function paisTieneFacturacion(tenant) {
    return !!(tenant && PAISES_CON_FACTURACION.indexOf(tenant.pais) !== -1);
  }
  // Módulo Contable: disponible hoy solo en los países que ya tienen Plan
  // de Cuentas (ver contabilidad.js -> PAISES_CON_CONTABILIDAD) Y solo
  // para el laboratorio que el superadmin autorizó — función premium,
  // igual criterio que "Página Web" (tenant.paginaWebAutorizada, ver
  // views-admin.js). "pais ok" y "autorizado" se separan a propósito: el
  // ítem del menú se muestra IGUAL (con candado) cuando falta la
  // autorización, para poder ofrecerla — pero se oculta del todo si el
  // país del laboratorio ni siquiera tiene el módulo construido.
  function contabilidadPaisOk(tenant) {
    return !!(tenant && global.BIO_CONTABILIDAD && global.BIO_CONTABILIDAD.paisTieneContabilidad(tenant.pais));
  }
  function contabilidadAutorizada(tenant) {
    return contabilidadPaisOk(tenant) && !!(tenant && tenant.moduloContableAutorizado);
  }
  // Administrador y Superadmin ya tienen acceso a todo lo que existe en su
  // rol — un permiso extra no les agregaría nada. "aliado" es un acceso
  // externo de solo consulta ligado a un convenio (ver renderConvenioAliado
  // en views-admin.js), un concepto de seguridad aparte: nunca recibe
  // permisos extra operativos del laboratorio.
  var ROLES_SIN_PERMISOS_EXTRA = ["admin", "superadmin", "aliado"];
  // Un permiso extra "condicionado" (soloCO, requiereModuloContable) solo
  // se ofrece/otorga cuando su condición se cumple para ESTE laboratorio
  // — evita que un permiso quede "fantasma" (marcado pero sin ningún
  // efecto visible) si el país no tiene Facturación o el módulo contable
  // no está autorizado.
  function permisoCondicionCumplida(p, tenant) {
    if (p.soloCO && !paisTieneFacturacion(tenant)) return false;
    if (p.requiereModuloContable && !contabilidadAutorizada(tenant)) return false;
    return true;
  }
  function permisosExtraDeSesion(session, tenant) {
    if (ROLES_SIN_PERMISOS_EXTRA.indexOf(session.rol) !== -1 || !session.permisosExtra || !session.permisosExtra.length) return [];
    var base = ALLOWED_ROUTES[session.rol] || [];
    return BIO_CATALOG.PERMISOS_EXTRA_DISPONIBLES.filter(function (p) {
      // Nunca se ofrece (ni se duplica en el menú) un permiso que ya es
      // parte del acceso base de este rol — ej. Pacientes/Órdenes/
      // Resultados para Recepción/Auxiliar/Asistente.
      return base.indexOf(p.route) === -1 && session.permisosExtra.indexOf(p.route) !== -1 && permisoCondicionCumplida(p, tenant);
    });
  }
  // Qué permisos extra se le PUEDEN ofrecer a un rol dado (para el
  // checklist en "Usuarios del Laboratorio" → Nuevo/Editar Usuario, ver
  // views-admin.js) — el catálogo completo, menos lo que ese rol ya tiene
  // de por sí en su acceso base.
  function permisosExtraDisponiblesParaRol(rol, tenant) {
    if (ROLES_SIN_PERMISOS_EXTRA.indexOf(rol) !== -1) return [];
    var base = ALLOWED_ROUTES[rol] || [];
    return BIO_CATALOG.PERMISOS_EXTRA_DISPONIBLES.filter(function (p) {
      return base.indexOf(p.route) === -1 && permisoCondicionCumplida(p, tenant);
    });
  }
  // Lo opuesto a los permisos extra: rutas que SÍ son parte del acceso
  // base del rol, pero que el Administrador optó por quitarle a ESTE
  // usuario en particular (ver catalog.js -> PERMISOS_BASE_RESTRINGIBLES,
  // ej. "Marketing Digital" para Recepción/Auxiliar/Asistente).
  function rutasRestringidasDeSesion(session) {
    return (session.permisosRestringidos && session.permisosRestringidos.length) ? session.permisosRestringidos : [];
  }
  function navGrupos(session, tenant) {
    var restringidas = rutasRestringidasDeSesion(session);
    var base = (NAV[session.rol] || []).map(function (g) {
      return { sec: g.sec, items: g.items.filter(function (it) { return restringidas.indexOf(it.route) === -1; }) };
    }).filter(function (g) { return g.items.length; });
    var extra = permisosExtraDeSesion(session, tenant);
    if (!extra.length) return base;
    return base.concat([{ sec: "PERMISOS ADICIONALES", items: extra.map(function (p) { return { route: p.route, label: p.navLabel || p.label, icon: p.icon }; }) }]);
  }
  function rutasPermitidas(session, tenant) {
    var restringidas = rutasRestringidasDeSesion(session);
    var base = (ALLOWED_ROUTES[session.rol] || []).filter(function (r) { return restringidas.indexOf(r) === -1; });
    var extra = permisosExtraDeSesion(session, tenant).map(function (p) { return p.route; });
    var todas = extra.length ? base.concat(extra) : base;
    // "contabilidad" aparece en el menú con candado aunque no esté
    // autorizada (para poder ofrecerla) — pero el acceso real a la ruta
    // SIEMPRE pasa por aquí, así que entrar a mano por la URL (#/contabilidad)
    // tampoco funciona sin la autorización real del superadmin.
    if (todas.indexOf("contabilidad") !== -1 && !contabilidadAutorizada(tenant)) {
      todas = todas.filter(function (r) { return r !== "contabilidad"; });
    }
    return todas;
  }
  // Qué permisos base se le PUEDEN quitar a un rol dado (para el checklist
  // en "Usuarios del Laboratorio" → Nuevo/Editar Usuario, ver
  // views-admin.js) — vacío para casi todos los roles: por ahora solo
  // Recepción/Auxiliar/Asistente tiene algo restringible (Marketing
  // Digital).
  function permisosBaseRestringiblesParaRol(rol) {
    return BIO_CATALOG.PERMISOS_BASE_RESTRINGIBLES[rol] || [];
  }

  // El título del bacteriólogo/bioanalista y del auxiliar/asistente varía
  // según el país del laboratorio (ver BIO_CATALOG.rolLabel).
  function rolLabelTopbar(rol, tenant) {
    if (rol === "superadmin") return "Super Administrador BIOsoft";
    if (rol === "admin") return "Administrador de Laboratorio";
    return BIO_CATALOG.rolLabel(rol, tenant && tenant.pais);
  }

  var WA_NUMBER = "573505457420";
  function waLink(mensaje) { return "https://wa.me/" + WA_NUMBER + "?text=" + encodeURIComponent(mensaje); }

  function iniciales(nombre) {
    return (nombre || "?").split(" ").filter(Boolean).slice(0, 2).map(function (w) { return w[0]; }).join("").toUpperCase();
  }

  // Promoción del Módulo Contable (función premium, igual criterio que
  // "Página Web" — ver abrirPromoPaginaWeb en views-admin.js): en vez de
  // solo bloquear el clic con un mensaje seco, se muestra el valor real de
  // la función y se manda la conversación directo a WhatsApp con un
  // mensaje ya redactado, listo para enviar.
  function abrirPromoModuloContable(tenant) {
    var msg = "Hola 👋 soy de " + (tenant && tenant.nombre ? tenant.nombre : "mi laboratorio") + " y quiero activar el Módulo Contable. ¿Me cuentan cómo lo contrato?";
    var feats = [
      { ic: "📊", t: "Libros completos", d: "Plan de Cuentas, Libro Diario, Libro Mayor, Balance de Comprobación, Estado de Resultados y Balance General." },
      { ic: "⚡", t: "Ingresos automáticos", d: "Cada pago/cobro real genera solo su asiento — tú solo registras gastos, rápido y sin vueltas." },
      { ic: "🌎", t: "Según tu país", d: "Plan de Cuentas listo para Colombia o Venezuela, editable a tu gusto." },
      { ic: "🔐", t: "Usuario Contador(a)", d: "Dale acceso solo a esta parte a quien lleve tus cuentas, sin ver nada clínico." }
    ];
    BIO_UI.openModal(
      '<div style="margin:-26px -26px 16px;padding:28px 24px 22px;border-radius:var(--radius) var(--radius) 0 0;background:linear-gradient(135deg,#0f766e,#0369a1 65%,#7c3aed);color:#fff;text-align:center">' +
      '<span style="display:inline-block;background:rgba(255,255,255,.2);border:1px solid rgba(255,255,255,.35);color:#fff;font-size:11px;font-weight:800;letter-spacing:.03em;padding:4px 12px;border-radius:999px;margin-bottom:10px">💎 FUNCIÓN PREMIUM</span>' +
      '<h3 style="margin:0 0 4px;font-size:20px;font-weight:800;color:#fff">Lleva la contabilidad de tu laboratorio aquí mismo</h3>' +
      '<p style="margin:0;font-size:13px;color:rgba(255,255,255,.9)">Profesional, ordenado y siempre al día</p>' +
      "</div>" +
      '<div class="form-grid" style="margin-bottom:16px">' +
      feats.map(function (f) {
        return '<div style="background:var(--bg-soft,#f8fafc);border:1px solid #e2e8f0;border-radius:12px;padding:14px">' +
          '<div style="font-size:22px;margin-bottom:6px">' + f.ic + '</div>' +
          '<div style="font-weight:700;font-size:13px;margin-bottom:3px">' + f.t + '</div>' +
          '<div class="text-muted" style="font-size:12px;line-height:1.4">' + f.d + "</div></div>";
      }).join("") +
      "</div>" +
      '<p class="text-muted" style="text-align:center;font-size:12px;margin:0 0 14px">Escríbenos y te contamos el valor y cómo activarlo para ' + BIO_UI.esc((tenant && tenant.nombre) || "tu laboratorio") + '.</p>' +
      '<div class="flex gap-2 justify-between"><button class="btn btn-ghost" data-modal-close>Ahora no</button>' +
      '<a class="btn btn-whatsapp" href="' + waLink(msg) + '" target="_blank" rel="noopener">' + BIO_UI.icon("send") + " Quiero activarlo</a></div>"
    );
  }

  function renderShell() {
    var session = BIO_AUTH.getSession();
    var tenant = BIO_AUTH.currentTenant();
    // Si este usuario está parado en una sede (restringido a la suya, o un
    // Administrador "viendo" una en particular — ver BIO_AUTH.sedeEnUso) y
    // esa sede tiene su propio diseño configurado, el menú y los colores
    // de TODA la app cambian a los de esa sede — así cualquiera distingue
    // de un vistazo en cuál sede está trabajando, sin tener que leer nada
    // (ver tenantEfectivoParaSede en catalog.js). Viendo "Todas las sedes"
    // (o sin Multisede), se ve el diseño general de siempre. Se calcula UNA
    // sola vez y se reusa también para el logo del menú (más abajo) — antes
    // el logo seguía leyendo el tenant general sin pasar por esto, así que
    // el logo propio de una sede nunca se veía en el menú aunque sí se
    // viera correctamente en sus informes.
    var tenantEfectivoMenu = BIO_CATALOG.tenantEfectivoParaSede(tenant, BIO_AUTH.sedeEnUso());
    BIO_UI.applyTenantTheme(tenantEfectivoMenu);

    var esDemo = !!(tenant && tenant.id === "demo");
    document.getElementById("demo-banner").classList.toggle("hidden", !esDemo);
    var mensajeCompra = "Hola, ya vi la demo de BIOsoft y estoy interesado(a) en adquirirla para mi laboratorio. ¿Me ayudas con la activación?";
    var waFloat = document.getElementById("wa-float-demo");
    waFloat.classList.toggle("hidden", !esDemo);
    var buyCta = document.getElementById("topbar-buy-cta");
    buyCta.classList.toggle("hidden", !esDemo);
    if (esDemo) {
      waFloat.href = waLink(mensajeCompra);
      buyCta.href = waLink(mensajeCompra);
    }

    // Si el laboratorio tiene Multisede y este usuario está parado en una
    // sede puntual (restringido a la suya, o un Administrador "viendo" una
    // en particular), el menú muestra el NOMBRE DE LA SEDE como título
    // principal (con el nombre del laboratorio como subtítulo) en vez del
    // nombre general del laboratorio — así cualquier asistente o
    // bioanalista sabe de un vistazo, sin leer nada más, en cuál sede está
    // trabajando (clave cuando el mismo laboratorio tiene varias sedes con
    // nombres parecidos). Viendo "Todas las sedes" se ve el nombre general
    // de siempre.
    var sedeIdMenu = BIO_AUTH.sedeEnUso();
    var sedeMenu = (tenant && tenant.multisede && sedeIdMenu) ? BIO_CATALOG.sedePorId(tenant, sedeIdMenu) : null;
    var sidebar = document.getElementById("sidebar");
    var brandName = sedeMenu ? sedeMenu.nombre : (tenant ? tenant.nombre : "BIOsoft");
    var brandSub = session.rol === "superadmin" ? "Consola de Socios" : (sedeMenu ? tenant.nombre : "Sistema de Gestión de Laboratorio");
    sidebar.innerHTML =
      '<div class="sidebar-brand">' +
        (tenantEfectivoMenu && tenantEfectivoMenu.logoDataUrl ? '<img src="' + tenantEfectivoMenu.logoDataUrl + '"/>' : (!tenant ? '<img src="assets/logo-biosoft.png"/>' : '<div class="avatar" style="border-radius:8px">' + iniciales(brandName) + '</div>')) +
        '<div><div class="name">' + BIO_UI.esc(brandName) + '</div><div class="sub">' + brandSub + '</div></div>' +
      '</div>' +
      '<nav class="sidebar-nav" id="sidebar-nav"></nav>' +
      '<div class="sidebar-foot">BIOsoft™ · Impulsado por BIOMarketing<br/>Cumplimiento normativo CO · VE · EC</div>';

    var navHost = document.getElementById("sidebar-nav");
    var groups = navGrupos(session, tenant);
    var html = "";
    groups.forEach(function (g) {
      var items = g.items.filter(function (it) { return (!it.soloCO || paisTieneFacturacion(tenant)) && (!it.soloContabilidad || contabilidadPaisOk(tenant)); });
      if (!items.length) return;
      html += '<div class="sidebar-section-title">' + g.sec + '</div>';
      items.forEach(function (it) {
        // RIPS es un requisito exclusivamente colombiano — un laboratorio
        // ecuatoriano ve la misma pantalla de facturación, pero con un
        // nombre de menú que no le mencione algo que no le aplica.
        var label = (it.route === "facturacion" && tenant && tenant.pais === "EC") ? "Facturación" : it.label;
        // El Módulo Contable se ve SIEMPRE en el menú de un laboratorio con
        // su país disponible (para poder ofrecerlo), con un candado 🔒 si
        // el superadmin todavía no lo autorizó — clic ahí abre la
        // promoción con WhatsApp en vez de navegar (ver el click handler
        // de abajo), igual criterio que "Página Web" en Configuración.
        var bloqueado = it.route === "contabilidad" && !contabilidadAutorizada(tenant);
        html += '<a class="nav-link' + (bloqueado ? " nav-link-bloqueado" : "") + '" data-route="' + it.route + '"' + (bloqueado ? ' data-bloqueado="1"' : "") + '>' +
          BIO_UI.icon(it.icon) + '<span>' + label + '</span>' + (bloqueado ? ' <span class="nav-link-candado" title="Función premium — haz clic para activarla">' + BIO_UI.icon("lock") + "</span>" : "") +
          "</a>";
      });
    });
    navHost.innerHTML = html;
    navHost.querySelectorAll(".nav-link").forEach(function (a) {
      a.addEventListener("click", function () {
        if (a.dataset.bloqueado) { abrirPromoModuloContable(tenant); return; }
        location.hash = "#/" + a.dataset.route;
        document.getElementById("app-inner").classList.remove("sidebar-open");
      });
    });

    document.getElementById("user-chip-name").textContent = session.nombre;
    document.getElementById("user-chip-role").textContent = rolLabelTopbar(session.rol, tenant);
    var avatarEl = document.getElementById("user-avatar");
    if (session.fotoUrl) {
      avatarEl.innerHTML = '<img src="' + session.fotoUrl + '" alt="' + BIO_UI.esc(session.nombre) + '"/>';
    } else {
      avatarEl.textContent = iniciales(session.nombre);
    }
  }

  var ROUTE_TITLES = {
    dashboard: "Panel Principal", pacientes: "Pacientes", ordenes: "Órdenes de Laboratorio",
    resultados: "Resultados de Laboratorio", "hojas-trabajo": "Hojas de Trabajo Diarias",
    reportes: "Reportes y Envío de Resultados", usuarios: "Usuarios del Laboratorio",
    config: "Configuración del Laboratorio", auditoria: "Trazabilidad y Auditoría", tenants: "Laboratorios Cliente", caja: "Caja",
    catalogo: "Valores de Referencia del Catálogo", productividad: "Productividad Mensual", crm: "Clientes (CRM)",
    calidad: "Control de Calidad", cotizador: "Cotizador de Exámenes", marketing: "Marketing Digital", inventario: "Inventario y Reactivos",
    facturacion: "Facturación y RIPS", "landing-imagenes": "Imágenes de la Landing", "anuncio-popup": "Popup del Día", "portal-aliado": "Portal de Resultados",
    medicos: "Médicos Remitentes", contabilidad: "Módulo Contable"
  };

  // Rutas visibles solo para laboratorios en un país con módulo de
  // facturación construido (ver PAISES_CON_FACTURACION arriba), aunque el
  // rol sí tenga acceso administrativo general.
  var RUTAS_SOLO_CO = ["facturacion"];

  var ALLOWED_ROUTES = {
    superadmin: ["crm", "tenants", "dashboard", "campanas", "landing-imagenes", "anuncio-popup"],
    admin: ["dashboard", "pacientes", "ordenes", "resultados", "hojas-trabajo", "reportes", "caja", "productividad", "calidad", "cotizador", "marketing", "inventario", "usuarios", "medicos", "config", "auditoria", "catalogo", "facturacion", "contabilidad"],
    bacteriologo: ["dashboard", "resultados", "hojas-trabajo", "calidad"],
    recepcion: ["dashboard", "pacientes", "ordenes", "resultados", "hojas-trabajo", "reportes", "cotizador", "marketing"],
    aliado: ["portal-aliado"],
    cajero: ["caja"],
    contador: ["dashboard", "contabilidad"]
  };

  function currentRoute() {
    var h = location.hash.replace(/^#\//, "").split("/");
    return { name: h[0] || "dashboard", param: h[1] };
  }

  // Al vencer la prueba gratis de 3 días, se bloquea toda la operación del
  // laboratorio (igual que "suspendido") hasta que elija un plan — mostramos
  // esta pantalla en vez del contenido normal de CUALQUIER ruta, para que no
  // haya forma de seguir usando el software sin pasar por aquí primero.
  function renderPantallaPruebaVencida(tenant) {
    var content = document.getElementById("content");
    document.getElementById("topbar-title").textContent = "Tu prueba gratis terminó";
    var msgBase = "Hola 👋 Terminé de probar BIOsoft gratis en " + tenant.nombre + " y quiero continuar";
    var planesHtml = BIO_PLANES.PLANES.map(function (p) {
      var mensaje = msgBase + " con el Plan " + p.nombre + ".";
      return '<div class="card" style="' + (p.destacado ? "border-color:var(--primary);box-shadow:0 0 0 2px var(--primary) inset" : "") + '">' +
        (p.destacado ? '<div class="badge badge-validado" style="margin-bottom:8px">Más elegido</div>' : "") +
        '<h3 style="margin:0 0 2px">' + BIO_UI.esc(p.nombre) + '</h3>' +
        '<p class="text-muted" style="margin:0 0 10px">' + BIO_UI.esc(p.usuarios) + '</p>' +
        '<p style="margin:0 0 12px"><span style="font-size:26px;font-weight:800">$' + p.precioFmt + '</span> <span class="text-muted">COP/mes (≈$' + p.usd + ' USD)</span></p>' +
        '<ul style="margin:0 0 16px;padding-left:18px;font-size:13px;line-height:1.6">' + p.items.map(function (it) { return "<li>" + BIO_UI.esc(it) + "</li>"; }).join("") + "</ul>" +
        '<a class="btn btn-whatsapp btn-block" href="' + waLink(mensaje) + '" target="_blank" rel="noopener">' + BIO_UI.icon("send") + " Elegir Plan " + BIO_UI.esc(p.nombre) + "</a>" +
        "</div>";
    }).join("");
    content.innerHTML =
      '<div class="card" style="text-align:center;max-width:640px;margin:0 auto 20px">' +
      '<h2 style="margin:0 0 8px">🎁 Tu prueba gratis de ' + BIO_PLANES.DIAS_PRUEBA_GRATIS + ' días terminó</h2>' +
      '<p class="text-muted" style="margin:0">Todos los datos de ' + BIO_UI.esc(tenant.nombre) + ' (pacientes, órdenes, resultados) siguen guardados tal cual los dejaste. Elige un plan para seguir usándolos sin perder nada, o escríbenos si tienes dudas.</p>' +
      '<a class="btn btn-outline" style="margin-top:14px" href="' + waLink(msgBase + ". ¿Me ayudan a elegir el plan que más me conviene?") + '" target="_blank" rel="noopener">' + BIO_UI.icon("send") + " Hablar con nosotros antes de elegir</a>" +
      "</div>" +
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:16px;max-width:960px;margin:0 auto">' + planesHtml + "</div>";
  }

  function renderRoute() {
    // Una ruta que de verdad se vuelve a dibujar deja atrás cualquier
    // "formulario sucio" que haya marcado la vista ANTERIOR (ver
    // marcarFormularioSucio arriba) — la vista vieja se está destruyendo de
    // todos modos, así que esa bandera ya no debe seguir bloqueando el
    // refresco en tiempo real de lo que venga después.
    formularioSucio = false;
    var session = BIO_AUTH.getSession();
    if (!session) { showLogin(); return; }
    var tenant = BIO_AUTH.currentTenant();
    if (session.rol !== "superadmin" && tenant && BIO_PLANES.estadoCuenta(tenant) === "prueba_vencida") {
      document.querySelectorAll(".nav-link").forEach(function (a) { a.classList.remove("active"); });
      renderPantallaPruebaVencida(tenant);
      return;
    }
    var r = currentRoute();
    var allowed = rutasPermitidas(session, tenant);
    if (allowed.indexOf(r.name) === -1 || (RUTAS_SOLO_CO.indexOf(r.name) !== -1 && !paisTieneFacturacion(tenant))) {
      r.name = allowed[0]; location.hash = "#/" + r.name;
    }

    document.querySelectorAll(".nav-link").forEach(function (a) { a.classList.toggle("active", a.dataset.route === r.name); });
    var tituloRuta = (r.name === "facturacion" && tenant && tenant.pais === "EC") ? "Facturación" : (ROUTE_TITLES[r.name] || "BIOsoft");
    document.getElementById("topbar-title").textContent = tituloRuta;
    if (global.BIO_AVISO_PAGO) global.BIO_AVISO_PAGO.actualizar();

    var content = document.getElementById("content");
    content.innerHTML = "";
    var renderer = BIO_VIEWS[r.name];
    if (renderer) renderer(content, r.param);
    else content.innerHTML = '<div class="card">Módulo no encontrado.</div>';
  }

  function showLogin() {
    BIO_UI.resetTheme();
    document.getElementById("app-shell").classList.add("hidden");
    document.getElementById("login-screen").classList.remove("hidden");
    document.getElementById("demo-banner").classList.add("hidden");
  }
  function showApp() {
    document.getElementById("login-screen").classList.add("hidden");
    document.getElementById("app-shell").classList.remove("hidden");
    renderShell();
    renderRoute();
    BIO_TOUR.autoStart();
    // Anuncio promocional premium (página web / agente de WhatsApp / redes
    // sociales, rotando 1 por día) — se muestra como mucho una vez por día,
    // al primer ingreso (login nuevo o sesión restaurada). Nunca bloquea
    // nada si el módulo no cargó por alguna razón.
    if (global.BIO_ANUNCIOS_PROMO) global.BIO_ANUNCIOS_PROMO.mostrarSiCorresponde();
    // Tasa de cambio BCV (solo Venezuela, solo si el laboratorio activó
    // "Actualizar automáticamente" — ver tasa-bcv.js) — nunca bloquea el
    // ingreso, se actualiza sola de fondo cuando ya terminó.
    if (global.BIO_TASA_BCV) global.BIO_TASA_BCV.actualizarSiCorresponde();
  }

  /* Con la persistencia offline de Firestore ya activada (ver
     firebase-config.js), el laboratorio puede seguir trabajando sin
     internet: lo que capture queda guardado en el dispositivo y se
     sincroniza solo en cuanto vuelva la señal. Este aviso es solo para que
     el equipo sepa que está pasando eso, no bloquea nada. */
  function wireOfflineBanner() {
    var banner = document.getElementById("offline-banner");
    function actualizar() { banner.classList.toggle("hidden", navigator.onLine); }
    window.addEventListener("online", actualizar);
    window.addEventListener("offline", actualizar);
    actualizar();
  }

  /* Cada cambio en tiempo real de Firestore (de CUALQUIER colección, por
     CUALQUIER usuario del laboratorio — otro compañero registrando un
     paciente, actualizando una orden, moviendo inventario, etc.) volvía a
     renderizar la pantalla completa de inmediato (content.innerHTML = "" y
     reconstruir desde cero) sin importar qué estuviera haciendo quien la
     tiene abierta. Si esa persona estaba escribiendo en un campo (ej. el
     buscador de exámenes al crear una orden), el campo se recreaba vacío
     a mitad de tecleo — se sentía como que "se congela" o "salta a otro
     campo" con cada letra, apenas alguien más en el laboratorio tocara
     cualquier dato (bug real reportado, muy notorio en un laboratorio con
     varios usuarios activos a la vez). Mientras el foco esté en un campo
     de formulario dentro del contenido, se pospone el refresco — se
     aplica en cuanto esa persona termine (blur) ese campo, para no perder
     cambios en tiempo real por mucho tiempo. */
  function boot() {
    BIO_STORE.seedIfEmpty();
    var renderPendiente = false;
    function estaEscribiendoEnFormulario() {
      if (formularioSucio) return true;
      var activo = document.activeElement;
      var content = document.getElementById("content");
      if (!activo || !content || !content.contains(activo)) return false;
      return activo.tagName === "INPUT" || activo.tagName === "TEXTAREA" || activo.tagName === "SELECT";
    }
    var renderDebounceTimer = null;
    BIO_STORE.onRealtimeChange(function () {
      // Varias colecciones pueden llegar casi juntas en una ráfaga — sobre
      // todo justo después de iniciar sesión, cuando ~23 colecciones
      // terminan de cargar en segundo plano casi al mismo tiempo (ver
      // initRealtime() en store.js). Sin este debounce, CADA una disparaba
      // su propio renderRoute() completo: hasta ~23 repintados seguidos de
      // la misma pantalla en una fracción de segundo, suficiente para que
      // el navegador mostrara "La página no responde" en un laboratorio
      // con mucho historial (bug real reportado). Juntar varios cambios
      // seguidos en un solo repintado se ve exactamente igual para quien
      // usa la app (los datos siguen llegando casi al instante) pero sin
      // la ráfaga de renders redundantes.
      if (renderDebounceTimer) clearTimeout(renderDebounceTimer);
      renderDebounceTimer = setTimeout(function () {
        renderDebounceTimer = null;
        if (estaEscribiendoEnFormulario()) { renderPendiente = true; return; }
        renderRoute();
      }, 180);
    });
    document.getElementById("content").addEventListener("focusout", function () {
      if (!renderPendiente) return;
      // Se espera un instante: si el foco se movió a OTRO campo del mismo
      // formulario (ej. Tab), no hay que interrumpir — solo se refresca
      // cuando realmente se sale del formulario por completo.
      setTimeout(function () {
        if (renderPendiente && !estaEscribiendoEnFormulario()) { renderPendiente = false; renderRoute(); }
      }, 150);
    });
    wireOfflineBanner();
    wireLogin();
    document.getElementById("burger").addEventListener("click", function () {
      document.getElementById("app-inner").classList.toggle("sidebar-open");
    });
    document.getElementById("sidebar-backdrop").addEventListener("click", function () {
      document.getElementById("app-inner").classList.remove("sidebar-open");
    });
    document.getElementById("sidebar-close").addEventListener("click", function () {
      document.getElementById("app-inner").classList.remove("sidebar-open");
    });
    document.getElementById("user-chip").addEventListener("click", function () {
      var s = BIO_AUTH.getSession();
      BIO_UI.openModal(
        '<h3 class="modal-title">' + BIO_UI.esc(s.nombre) + '</h3>' +
        '<p class="text-muted" style="margin-top:2px">' + BIO_UI.esc(rolLabelTopbar(s.rol, BIO_AUTH.currentTenant())) + '</p>' +
        '<div class="field" style="margin-top:16px"><button class="btn btn-outline btn-block" id="btn-logout">' + BIO_UI.icon("logout") + ' Cerrar sesión</button></div>'
      ).querySelector("#btn-logout").addEventListener("click", function () {
        // Volver al login SIEMPRE se ejecuta, pase lo que pase con
        // BIO_AUTH.logout() (que ya es defensivo en sí mismo, ver auth.js)
        // — así un error inesperado ahí nunca deja a la persona con el
        // modal pegado en pantalla sin poder salir.
        try { BIO_AUTH.logout(); } catch (e) { console.warn("BIOsoft: error al cerrar sesión, se continúa igual ->", e); }
        location.hash = "";
        document.querySelectorAll(".modal").forEach(function (m) { m.remove(); });
        showLogin();
      });
    });
    document.getElementById("btn-replay-tour").addEventListener("click", function () { BIO_TOUR.start(); });
    window.addEventListener("hashchange", renderRoute);
    if (BIO_AUTH.getSession()) {
      BIO_AUTH.rehydrate().then(function (ok) { if (ok) showApp(); else showLogin(); });
    } else showLogin();
  }

  // Mismo modal que la landing (ver abrirCapturaWhatsappDemo en index.html),
  // pero dibujado con el sistema visual de la app (BIO_UI.openModal,
  // clases .field/.form-grid/.btn de css/styles.css) en vez del de la
  // landing — los datos/validación/guardado vienen de
  // js/demo-whatsapp-capture.js, compartido entre las dos páginas.
  function abrirCapturaWhatsappDemoApp(onListo) {
    var DWA = window.BIO_DEMO_WA;
    var idxPais = DWA.indicePaisSugerido();
    var wrap = BIO_UI.openModal(
      '<div style="text-align:center;font-size:34px;margin-bottom:4px">🚀</div>' +
      '<h3 class="modal-title" style="text-align:center">¡Ya casi entras a tu Demo!</h3>' +
      '<p class="text-muted" style="text-align:center;margin:0 0 20px">Para que tu demo funcione bien configurada según tu país (moneda, indicativo y datos de ejemplo), cuéntanos tu WhatsApp — con eso entras de inmediato.</p>' +
      '<div class="form-grid" style="grid-template-columns:150px 1fr;gap:10px;margin-bottom:4px">' +
      '<div class="field"><label>País</label><select id="demo-wa-pais">' +
      DWA.paises.map(function (p, i) { return '<option value="' + i + '" ' + (i === idxPais ? "selected" : "") + '>' + p.bandera + " " + p.nombre + " (+" + p.dial + ")</option>"; }).join("") +
      "</select></div>" +
      '<div class="field"><label>Tu WhatsApp</label><div style="display:flex;gap:6px;align-items:center">' +
      '<span id="demo-wa-prefijo" style="font-weight:700;color:var(--text-muted);white-space:nowrap">+' + DWA.paises[idxPais].dial + '</span>' +
      '<input type="tel" inputmode="tel" id="demo-wa-numero" placeholder="' + DWA.paises[idxPais].ejemplo + '" style="flex:1" autofocus/>' +
      "</div></div>" +
      "</div>" +
      '<p id="demo-wa-error" class="text-danger hidden" style="font-size:12px;margin:4px 0 0"></p>' +
      '<button type="button" class="btn btn-primary btn-block" id="demo-wa-continuar" style="margin-top:14px">🚀 Entrar a mi Demo Ahora</button>' +
      '<p class="text-muted" style="font-size:11px;text-align:center;margin:10px 0 0">🔒 Solo lo usamos para acompañarte mientras pruebas tu demo. Nunca lo compartimos ni te llenamos de mensajes.</p>'
    );
    var selPais = wrap.querySelector("#demo-wa-pais");
    var prefijoEl = wrap.querySelector("#demo-wa-prefijo");
    var inpNumero = wrap.querySelector("#demo-wa-numero");
    var errEl = wrap.querySelector("#demo-wa-error");
    selPais.addEventListener("change", function () {
      var p = DWA.paises[parseInt(selPais.value, 10)];
      prefijoEl.textContent = "+" + p.dial;
      inpNumero.placeholder = p.ejemplo;
      errEl.classList.add("hidden");
    });
    wrap.querySelector("#demo-wa-continuar").addEventListener("click", function (e) {
      var pais = DWA.paises[parseInt(selPais.value, 10)];
      var soloDigitos = DWA.digitosLocales(inpNumero.value);
      var error = DWA.validar(pais, soloDigitos);
      if (error) { errEl.textContent = error; errEl.classList.remove("hidden"); return; }
      var whatsappCompleto = pais.dial + soloDigitos;
      var btn = e.currentTarget;
      btn.disabled = true; btn.textContent = "Entrando…";
      DWA.marcarDado();
      DWA.guardarPaisElegido(pais.cod);
      DWA.guardarLead(pais, whatsappCompleto, {}).then(function () {
        BIO_UI.closeModal(wrap);
        onListo();
      });
    });
  }

  function wireLogin() {
    var form = document.getElementById("login-form");
    var toggleBtn = document.getElementById("btn-toggle-login");
    var existingBlock = document.getElementById("existing-login-block");
    // El listener de "submit" se registra AQUÍ, antes que cualquier otra
    // cosa en esta función — hay dos bloques más abajo (el de "#demo" y,
    // a través de entrarDemoQuick(), el del botón "Ver Demo Gratis
    // Ahora") que llaman a form.requestSubmit() de forma síncrona durante
    // la misma pasada de wireLogin(). Si el listener se registrara
    // DESPUÉS (como estaba antes), ese primer requestSubmit() no
    // encontraba ningún listener de "submit" todavía enganchado, así que
    // el navegador hacía su envío NATIVO por defecto (recarga en blanco a
    // "app.html?", sin pasar nunca por BIO_AUTH.login) — bug real: el
    // enlace "app.html#demo" de la landing (y por lo tanto todo el flujo
    // de "Ver Demo Gratis" después de elegir país) nunca llegaba a iniciar
    // sesión.
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var u = document.getElementById("login-username").value.trim();
      var p = document.getElementById("login-password").value;
      var errBox = document.getElementById("login-error");
      var submitBtn = form.querySelector('button[type="submit"]');
      var textoOriginal = submitBtn.textContent;
      submitBtn.disabled = true; submitBtn.textContent = "Ingresando…";
      // Red de seguridad adicional (además del try/catch que ya tiene
      // BIO_AUTH.login en auth.js): "yaResuelto" evita que el botón se
      // reactive dos veces si el tope de tiempo de abajo dispara primero y
      // el login real responde después; y el tope de 25s garantiza que el
      // botón NUNCA se quede en "Ingresando…" para siempre aunque la
      // conexión a Firebase se cuelgue sin lanzar ningún error (ej. una
      // extensión del navegador bloqueando la conexión en silencio, sin
      // rechazar la promesa) — caso real reportado: un administrador se
      // quedaba viendo "Ingresando…" sin fin, sin ningún mensaje.
      var yaResuelto = false;
      function terminar(res) {
        if (yaResuelto) return;
        yaResuelto = true;
        submitBtn.disabled = false; submitBtn.textContent = textoOriginal;
        if (!res.ok) { errBox.textContent = res.error; errBox.classList.remove("hidden"); return; }
        errBox.classList.add("hidden");
        form.reset();
        location.hash = res.session.rol === "superadmin" ? "#/crm" : "#/dashboard";
        showApp();
      }
      setTimeout(function () {
        terminar({ ok: false, error: "La conexión está tardando demasiado. Verifica tu internet (o desactiva algún bloqueador/extensión del navegador que pueda estar interfiriendo) e inténtalo de nuevo." });
      }, 25000);
      BIO_AUTH.login(u, p).then(terminar).catch(function (err) {
        console.error("BIOsoft: error inesperado en el formulario de ingreso ->", err);
        terminar({ ok: false, error: "No se pudo completar el ingreso. Inténtalo de nuevo." });
      });
    });
    toggleBtn.addEventListener("click", function () {
      var abierto = !existingBlock.classList.contains("hidden");
      existingBlock.classList.toggle("hidden");
      toggleBtn.textContent = abierto ? "¿Ya adquiriste BIOsoft para tu laboratorio? Inicia sesión aquí →" : "← Ocultar inicio de sesión";
      if (!abierto) existingBlock.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
    // El botón "¿Ya eres cliente? Ingresa aquí" de la landing (index.html)
    // trae a quien ya tiene BIOsoft directo a app.html#login — aquí se
    // despliega el formulario de usuario y clave de una vez, sin que tengan
    // que encontrar y hacer clic aparte en el enlace para revelarlo.
    if (location.hash === "#login") {
      existingBlock.classList.remove("hidden");
      toggleBtn.textContent = "← Ocultar inicio de sesión";
      history.replaceState(null, "", location.pathname + location.search);
      setTimeout(function () { document.getElementById("login-username").focus(); }, 150);
    }
    var tabs = document.querySelectorAll(".role-tab");
    tabs.forEach(function (tab) {
      tab.addEventListener("click", function () {
        tabs.forEach(function (t) { t.classList.remove("active"); });
        tab.classList.add("active");
        document.getElementById("login-username").value = tab.dataset.user;
        document.getElementById("login-password").value = tab.dataset.pass;
      });
    });
    // Entra a la demo del laboratorio que corresponde al país que el
    // visitante eligió en el modal de WhatsApp (ver
    // BIO_DEMO_WA.credencialesDemoPorPais / paisElegido en
    // demo-whatsapp-capture.js y los laboratorios sembrados por país en
    // store.js -> seedIfEmpty) — factorizado aparte porque hay DOS caminos
    // para llegar aquí: directo (ya se dio el WhatsApp antes) o después de
    // cerrar el modal de captura.
    function entrarDemoQuick() {
      var cred = BIO_DEMO_WA.credencialesDemoPorPais(BIO_DEMO_WA.paisElegido());
      document.getElementById("login-username").value = cred.username;
      document.getElementById("login-password").value = cred.password;
      form.requestSubmit();
    }
    // "Ver Demo Gratis Ahora" de ESTA pantalla (app.html) es un segundo
    // punto de entrada a la demo, igual de real que el de la landing
    // (index.html) — un visitante puede llegar derecho aquí (enlace
    // compartido, favorito, etc.) sin pasar nunca por index.html. Antes
    // entraba directo sin pedir ni guardar nada, así que esos visitantes
    // se perdían por completo para el CRM/remarketing (bug real
    // reportado: "le doy Ver Demo y no pide WhatsApp"). Mismo criterio
    // "una sola vez por navegador" que la landing — BIO_DEMO_WA.yaDado()
    // comparte el mismo localStorage en ambas páginas (mismo origen).
    document.getElementById("btn-demo-quick").addEventListener("click", function () {
      if (BIO_DEMO_WA.yaDado()) { entrarDemoQuick(); return; }
      abrirCapturaWhatsappDemoApp(entrarDemoQuick);
    });
    // Quien ya dio su WhatsApp en la landing (ver abrirCapturaWhatsappDemo
    // en index.html) llega aquí con app.html#demo — entra derecho a la
    // demo como administrador, sin tener que tocar "Ver Demo Gratis Ahora"
    // de nuevo ni ninguna otra pantalla: un solo paso de verdad, como pidió
    // el cliente ("que se active de una, sin ir a otra ventana, sin tocar
    // más botones"). El país ya quedó guardado por index.html justo antes
    // de navegar aquí (DWA.guardarPaisElegido), así que entra directo al
    // laboratorio demo de ESE país.
    if (location.hash === "#demo") {
      history.replaceState(null, "", location.pathname + location.search);
      var credDemo = BIO_DEMO_WA.credencialesDemoPorPais(BIO_DEMO_WA.paisElegido());
      document.getElementById("login-username").value = credDemo.username;
      document.getElementById("login-password").value = credDemo.password;
      form.requestSubmit();
    }
    document.getElementById("btn-forgot-password").addEventListener("click", abrirRecuperarContrasena);
  }

  function abrirRecuperarContrasena() {
    var valorActual = document.getElementById("login-username").value.trim();
    var emailPrevio = valorActual.indexOf("@") !== -1 ? valorActual : "";
    var wrap = BIO_UI.openModal(
      '<h3 class="modal-title">🔑 Recuperar contraseña</h3>' +
      '<p class="text-muted" style="margin-top:2px">Ingresa el correo con el que registraste tu cuenta de BIOsoft y te enviaremos un enlace para crear una nueva contraseña.</p>' +
      '<div class="field"><label>Correo electrónico</label><input id="forgot-email" type="email" autocomplete="email" value="' + BIO_UI.esc(emailPrevio) + '" required/></div>' +
      '<p id="forgot-msg" class="hidden" style="font-size:13px"></p>' +
      '<div class="flex gap-2 justify-between" style="margin-top:6px">' +
      '<button type="button" class="btn btn-ghost" data-modal-close>Cancelar</button>' +
      '<button type="button" class="btn btn-primary" id="forgot-submit">' + BIO_UI.icon("send") + ' Enviar enlace</button>' +
      "</div>"
    );
    wrap.querySelector("#forgot-submit").addEventListener("click", function () {
      var email = wrap.querySelector("#forgot-email").value.trim();
      var msg = wrap.querySelector("#forgot-msg");
      var btn = wrap.querySelector("#forgot-submit");
      var textoOriginal = btn.innerHTML;
      btn.disabled = true; btn.textContent = "Enviando…";
      BIO_AUTH.recuperarContrasena(email).then(function (res) {
        if (!res.ok) {
          btn.disabled = false; btn.innerHTML = textoOriginal;
          msg.className = "text-danger";
          msg.style.fontSize = "13px";
          msg.textContent = res.error;
          return;
        }
        wrap.querySelector(".modal-card").innerHTML =
          '<h3 class="modal-title">✅ Revisa tu correo</h3>' +
          '<p class="text-muted" style="margin-top:2px">Si <b>' + BIO_UI.esc(email) + '</b> está registrado en BIOsoft, te acabamos de enviar un enlace para crear una nueva contraseña. Revisa también la carpeta de spam.</p>' +
          '<div class="flex justify-between" style="margin-top:16px"><span></span><button type="button" class="btn btn-primary" data-modal-close>Entendido</button></div>';
        wrap.querySelectorAll("[data-modal-close]").forEach(function (b) { b.addEventListener("click", function () { BIO_UI.closeModal(wrap); }); });
      });
    });
  }

  document.addEventListener("DOMContentLoaded", boot);

  global.BIO_ROUTER = {
    renderShell: renderShell, renderRoute: renderRoute, showApp: showApp, showLogin: showLogin, marcarFormularioSucio: marcarFormularioSucio,
    permisosExtraDisponiblesParaRol: permisosExtraDisponiblesParaRol, permisosBaseRestringiblesParaRol: permisosBaseRestringiblesParaRol
  };
})(window);
