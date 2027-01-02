/* BIOsoft — Vistas de Administración: Usuarios, Configuración, Auditoría y Laboratorios Cliente (superadmin) */
(function () {
  "use strict";
  window.BIO_VIEWS = window.BIO_VIEWS || {};
  var U = BIO_UI, S = BIO_STORE, C = BIO_CATALOG, F = window.BIO_formHelpers;

  // El nombre del identificador tributario (NIT/RIF/RUC) cambia según el
  // país elegido en el formulario — actualiza la etiqueta del campo y su
  // placeholder (ej. "V-12345678" para Venezuela) en vivo.
  function actualizarLabelDocumento(wrap, paisFieldId, nitFieldId) {
    var pais = wrap.querySelector("#f_" + paisFieldId).value;
    var input = wrap.querySelector("#f_" + nitFieldId);
    var label = input.parentElement.querySelector("label");
    if (label) label.textContent = C.documentoTributarioLabel(pais);
    input.placeholder = pais === "VE" ? "V-12345678" : "";
  }

  // ------------------------------------------------------------------
  // CARGOS — opcional: un "puesto de trabajo" con nombre propio (ej.
  // "Coordinación Administrativa") que agrupa de una vez los mismos
  // permisos adicionales/restringidos que ya existían uno por uno en
  // "Nuevo/Editar Usuario" — caso real pedido: "poder crearle un cargo
  // solo si el laboratorio lo desea... y asignarle permisos según el
  // cargo". Vive en tenant.cargos; cada usuario guarda solo la
  // REFERENCIA (user.cargoId, para mostrarla y poder reaplicarla), pero
  // lo que de verdad se usa para los permisos sigue siendo
  // user.permisosExtra/permisosRestringidos de siempre — elegir un cargo
  // solo PRE-LLENA esas casillas (el administrador las puede ajustar
  // después sin problema, por usuario).
  //
  // Solo tiene sentido para un rol que de verdad tenga algo que marcar
  // (permisos extra y/o restringibles) — Administrador y Aliado no usan
  // ninguno de los dos (ver ROLES_SIN_PERMISOS_EXTRA en router.js), así
  // que no aparecen aquí como rol base de un cargo.
  function rolesConCargo(tenant) {
    return ["bacteriologo", "recepcion", "cajero"].concat(tenant && tenant.moduloContableAutorizado ? ["contador"] : []);
  }
  function cargosDelTenant(tenant) { return (tenant && tenant.cargos) || []; }
  function resumenPermisosCargo(cargo, tenant) {
    var partes = [];
    if (cargo.permisosExtra && cargo.permisosExtra.length) partes.push("+" + cargo.permisosExtra.length + " adicional(es)");
    if (cargo.permisosRestringidos && cargo.permisosRestringidos.length) partes.push("−" + cargo.permisosRestringidos.length + " quitado(s)");
    return partes.length ? partes.join(" · ") : "Sin permisos extra configurados";
  }
  function cargosCardHtml(tenant) {
    var cargos = cargosDelTenant(tenant);
    return '<div class="card"><div class="card-header"><h3 class="card-title">🏷️ Cargos (opcional)</h3>' +
      '<button class="btn btn-outline btn-sm" id="btn-new-cargo">' + U.icon("plus") + " Nuevo Cargo</button></div>" +
      '<p class="text-muted" style="margin-top:0;font-size:12.5px">Si tu laboratorio quiere agrupar permisos por puesto de trabajo (ej. "Coordinación Administrativa"), crea aquí el cargo una sola vez y asígnalo a cada usuario — en vez de marcar los mismos permisos uno por uno cada vez.</p>' +
      (cargos.length
        ? '<div class="flex gap-2 wrap">' + cargos.map(function (c) {
            return '<div class="card" style="width:260px;padding:12px"><b>' + U.esc(c.nombre) + '</b>' +
              '<div class="text-muted" style="font-size:11.5px;margin:2px 0 8px">' + U.esc(C.rolLabel(c.rol, tenant && tenant.pais)) + " · " + resumenPermisosCargo(c, tenant) + "</div>" +
              '<div class="flex gap-2"><button type="button" class="btn btn-ghost btn-sm" data-editar-cargo="' + c.id + '">' + U.icon("edit") + " Editar</button>" +
              '<button type="button" class="btn btn-ghost btn-sm" data-eliminar-cargo="' + c.id + '">' + U.icon("trash") + " Eliminar</button></div></div>";
          }).join("") + "</div>"
        : '<p class="text-muted" style="font-size:12.5px">Aún no tienes ningún cargo creado — es totalmente opcional, puedes seguir asignando permisos usuario por usuario como siempre.</p>') +
      "</div>";
  }
  function abrirFormCargo(tenant, cargo, onSaved) {
    var isEdit = !!cargo;
    cargo = cargo || { nombre: "", rol: rolesConCargo(tenant)[0], permisosExtra: [], permisosRestringidos: [] };
    var wrap = U.openModal(
      '<h3 class="modal-title">' + (isEdit ? "Editar Cargo" : "Nuevo Cargo") + '</h3>' +
      '<form id="cargo-form">' +
      '<div class="form-grid">' +
      F.inp("cargoNombre", "Nombre del Cargo", cargo.nombre, true) +
      F.sel("cargoRol", "Rol base", rolesConCargo(tenant).map(function (r) { return '<option value="' + r + '" ' + (r === cargo.rol ? "selected" : "") + ">" + U.esc(C.rolLabel(r, tenant && tenant.pais)) + "</option>"; }).join("")) +
      "</div>" +
      '<p class="text-muted" style="margin:-8px 0 10px;font-size:12px">Los permisos de abajo son los mismos que ya existen al crear un usuario de este rol — elegir este cargo solo se los pre-llena, para no tener que marcarlos de nuevo cada vez.</p>' +
      '<div id="cargo-permisos-extra-box" class="field"></div>' +
      '<div id="cargo-permisos-restringidos-box" class="field"></div>' +
      '<div class="flex gap-2 justify-between" style="margin-top:6px"><button type="button" class="btn btn-ghost" data-modal-close>Cancelar</button><button type="submit" class="btn btn-primary">' + U.icon("check") + " Guardar Cargo</button></div>" +
      "</form>"
    );
    function renderPermisos() {
      var rol = wrap.querySelector("#f_cargoRol").value;
      var boxExtra = wrap.querySelector("#cargo-permisos-extra-box");
      var disponibles = BIO_ROUTER.permisosExtraDisponiblesParaRol(rol, tenant);
      boxExtra.innerHTML = !disponibles.length ? "" : "<label>Permisos adicionales</label><div class='form-grid'>" +
        disponibles.map(function (p) {
          var checked = (cargo.permisosExtra || []).indexOf(p.route) !== -1;
          return '<div class="checkbox-row"><input type="checkbox" data-cargo-permextra="' + p.route + '" ' + (checked ? "checked" : "") + '/><label style="margin:0">' + U.esc(p.label) + "</label></div>";
        }).join("") + "</div>";
      var boxRestr = wrap.querySelector("#cargo-permisos-restringidos-box");
      var restringibles = BIO_ROUTER.permisosBaseRestringiblesParaRol(rol);
      boxRestr.innerHTML = !restringibles.length ? "" : "<label>Quitarle estos permisos (los tiene por defecto)</label><div class='form-grid'>" +
        restringibles.map(function (p) {
          var checked = (cargo.permisosRestringidos || []).indexOf(p.route) !== -1;
          return '<div class="checkbox-row"><input type="checkbox" data-cargo-permrestr="' + p.route + '" ' + (checked ? "checked" : "") + '/><label style="margin:0">' + U.esc(p.label) + "</label></div>";
        }).join("") + "</div>";
    }
    wrap.querySelector("#f_cargoRol").addEventListener("change", renderPermisos);
    renderPermisos();
    wrap.querySelector("#cargo-form").addEventListener("submit", function (e) {
      e.preventDefault();
      var session = BIO_AUTH.getSession();
      var nombre = wrap.querySelector("#f_cargoNombre").value.trim();
      if (!nombre) { U.toast("Ponle un nombre al cargo.", "error"); return; }
      var data = {
        nombre: nombre, rol: wrap.querySelector("#f_cargoRol").value,
        permisosExtra: Array.prototype.slice.call(wrap.querySelectorAll("[data-cargo-permextra]:checked")).map(function (c) { return c.dataset.cargoPermextra; }),
        permisosRestringidos: Array.prototype.slice.call(wrap.querySelectorAll("[data-cargo-permrestr]:checked")).map(function (c) { return c.dataset.cargoPermrestr; })
      };
      tenant.cargos = tenant.cargos || [];
      if (isEdit) {
        Object.assign(cargo, data);
      } else {
        cargo = Object.assign({ id: "cargo-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) }, data);
        tenant.cargos.push(cargo);
      }
      S.updateTenant(tenant.id, { cargos: tenant.cargos });
      S.addAudit(session.tenantId, session.nombre, session.rol, isEdit ? "UPDATE_CARGO" : "CREATE_CARGO", "cargo", cargo.id, (isEdit ? "Editó" : "Creó") + ' el cargo "' + nombre + '".');
      U.toast("Cargo guardado.", "success");
      U.closeModal(wrap);
      onSaved();
    });
  }
  function wireCargosCard(tenant, rebuild) {
    var btnNuevo = document.getElementById("btn-new-cargo");
    if (btnNuevo) btnNuevo.addEventListener("click", function () { abrirFormCargo(tenant, null, rebuild); });
    document.querySelectorAll("[data-editar-cargo]").forEach(function (b) {
      b.addEventListener("click", function () { abrirFormCargo(tenant, cargosDelTenant(tenant).filter(function (c) { return c.id === b.dataset.editarCargo; })[0], rebuild); });
    });
    document.querySelectorAll("[data-eliminar-cargo]").forEach(function (b) {
      b.addEventListener("click", function () {
        var cargo = cargosDelTenant(tenant).filter(function (c) { return c.id === b.dataset.eliminarCargo; })[0];
        if (!cargo) return;
        var enUso = S.listUsers(tenant.id).filter(function (u) { return u.cargoId === cargo.id; }).length;
        if (!confirm('¿Eliminar el cargo "' + cargo.nombre + '"?' + (enUso ? " " + enUso + " usuario(s) lo tienen asignado — conservan los permisos que ya tienen, solo dejan de mostrar este cargo." : ""))) return;
        var session = BIO_AUTH.getSession();
        tenant.cargos = tenant.cargos.filter(function (c) { return c.id !== cargo.id; });
        S.updateTenant(tenant.id, { cargos: tenant.cargos });
        if (enUso) {
          S.listUsers(tenant.id).filter(function (u) { return u.cargoId === cargo.id; }).forEach(function (u) { S.updateUser(u.id, { cargoId: "" }); });
        }
        S.addAudit(session.tenantId, session.nombre, session.rol, "DELETE_CARGO", "cargo", cargo.id, 'Eliminó el cargo "' + cargo.nombre + '".');
        U.toast("Cargo eliminado.", "success");
        rebuild();
      });
    });
  }

  // ------------------------------------------------------------------
  // USUARIOS
  // ------------------------------------------------------------------
  window.BIO_VIEWS.usuarios = function (root) {
    var session = BIO_AUTH.getSession();
    var tenant;

    function build() {
      var users = S.listUsers(session.tenantId);
      tenant = S.getTenant(session.tenantId);
      var activos = users.filter(function (u) { return u.activo; }).length;
      var limite = tenant && tenant.maxUsuarios;
      var alLimite = !!(limite && activos >= limite);
      var contadorTxt = limite ? activos + " de " + limite + " según tu plan" : String(users.length);
      root.innerHTML =
        cargosCardHtml(tenant) +
        '<div class="card" style="margin-top:16px"><div class="card-header"><h3 class="card-title">Usuarios del Laboratorio (' + contadorTxt + ')</h3>' +
        '<button class="btn btn-primary" id="btn-new-user">' + U.icon("plus") + ' Nuevo Usuario</button></div>' +
        (alLimite ? '<p class="text-muted" style="margin:0 0 14px;font-size:12.5px">🔒 Alcanzaste el límite de usuarios activos de tu plan actual. Desactiva a alguien para liberar un cupo, o escríbenos para subir de plan.</p>' : "") +
        '<div class="table-wrap"><table><thead><tr><th>Nombre</th><th>Usuario</th><th>Rol</th><th>Secciones Asignadas</th><th>Estado</th><th></th></tr></thead><tbody>' +
        users.map(rowHtml).join("") + "</tbody></table></div></div>";
      wireCargosCard(tenant, build);
      document.getElementById("btn-new-user").addEventListener("click", function () {
        var activosAhora = S.listUsers(session.tenantId).filter(function (u) { return u.activo; }).length;
        if (limite && activosAhora >= limite) { abrirLimiteAlcanzado(limite, tenant); return; }
        openForm(null);
      });
      root.querySelectorAll("[data-edit]").forEach(function (b) { b.addEventListener("click", function () { openForm(users.filter(function (u) { return u.id === b.dataset.edit; })[0]); }); });
      root.querySelectorAll("[data-toggle]").forEach(function (b) { b.addEventListener("click", function () {
        var u = users.filter(function (x) { return x.id === b.dataset.toggle; })[0];
        // Reactivar un usuario ya existente (botón "Activar") puede subir
        // los usuarios activos por encima del límite del plan exactamente
        // igual que crear uno nuevo — bug real: antes esta comprobación
        // solo corría al crear, así que un usuario desactivado se podía
        // volver a activar sin tope alguno, aunque el laboratorio ya
        // estuviera en su límite (o por encima).
        if (!u.activo) {
          var activosAhora = S.listUsers(session.tenantId).filter(function (x) { return x.activo; }).length;
          if (limite && activosAhora >= limite) { abrirLimiteAlcanzado(limite, tenant); return; }
        }
        S.updateUser(u.id, { activo: !u.activo });
        S.addAudit(session.tenantId, session.nombre, session.rol, "TOGGLE_USER", "usuario", u.id, (u.activo ? "Desactivó" : "Activó") + " al usuario " + u.nombre + ".");
        build();
      }); });
      root.querySelectorAll("[data-eliminar-user]").forEach(function (b) { b.addEventListener("click", function () {
        abrirEliminarUsuario(users.filter(function (u) { return u.id === b.dataset.eliminarUser; })[0]);
      }); });

      // Llega aquí desde el botón "🔑 Acceso de Aliado" de una tarjeta de
      // convenio (Cotizaciones → 🤝 Convenios): abre directo el formulario
      // de Nuevo Usuario con el rol y el convenio ya preseleccionados, para
      // no obligar al admin a repetir la búsqueda del convenio.
      var convenioPrefill;
      try { convenioPrefill = sessionStorage.getItem("bio_prefill_aliado_convenio"); } catch (e) { convenioPrefill = null; }
      if (convenioPrefill) {
        try { sessionStorage.removeItem("bio_prefill_aliado_convenio"); } catch (e) {}
        openForm(null, convenioPrefill);
      }
    }

    function abrirLimiteAlcanzado(limite, tenant) {
      var msg = "Hola 👋 mi laboratorio " + (tenant && tenant.nombre ? tenant.nombre : "") + " ya llegó al límite de " + limite + " usuario(s) activo(s) de nuestro plan actual y necesitamos agregar más. ¿Me ayudan a subir de plan?";
      U.openModal(
        '<h3 class="modal-title">Llegaste al límite de tu plan</h3>' +
        '<p class="text-muted">Tu plan actual permite hasta <b>' + limite + ' usuario(s) activo(s)</b>. Para agregar uno nuevo, desactiva a alguien que ya no lo use, o solicita subir de plan.</p>' +
        '<div class="flex gap-2 justify-between"><button class="btn btn-ghost" data-modal-close>Entendido</button>' +
        '<a class="btn btn-whatsapp" href="https://wa.me/573505457420?text=' + encodeURIComponent(msg) + '" target="_blank" rel="noopener">' + U.icon("send") + " Solicitar más usuarios</a></div>"
      );
    }

    // Pensado para corregir un usuario creado por error (cuenta duplicada,
    // se equivocó de persona) — no para "dar de baja" a alguien que ya
    // trabajó, para eso está "Desactivar" (conserva su historial de
    // validaciones). Por eso S.deleteUser ya se niega solo si el usuario
    // alguna vez validó un resultado; aquí solo se pide una confirmación
    // explícita antes de borrar, como con "Eliminar Laboratorio".
    function abrirEliminarUsuario(u) {
      if (!u) return;
      var wrap = U.openModal(
        '<h3 class="modal-title">🗑️ Eliminar a ' + U.esc(u.nombre) + '</h3>' +
        '<p class="text-muted" style="margin-top:0">Esta acción borra por completo el usuario <b>' + U.esc(u.nombre) + '</b> (' + U.esc(u.username) + ') — <b>no se puede deshacer</b>. Si solo quieres quitarle el acceso sin perder su historial, usa "Desactivar" en vez de esto.</p>' +
        '<label class="checkbox-row" style="margin-top:6px"><input type="checkbox" id="eu-confirmo"/> Confirmo que quiero eliminar este usuario de forma permanente</label>' +
        '<div class="flex gap-2 justify-between" style="margin-top:16px"><button class="btn btn-ghost" data-modal-close>Cancelar</button><button class="btn btn-danger" id="eu-confirmar" disabled>' + U.icon("trash") + ' Eliminar Usuario</button></div>'
      );
      var chk = wrap.querySelector("#eu-confirmo");
      var btn = wrap.querySelector("#eu-confirmar");
      chk.addEventListener("change", function () { btn.disabled = !chk.checked; });
      btn.addEventListener("click", function () {
        var res = S.deleteUser(u.id);
        if (!res.ok) { U.toast(res.error, "error"); return; }
        S.addAudit(session.tenantId, session.nombre, session.rol, "DELETE_USER", "usuario", u.id, "Eliminó al usuario " + u.nombre + ".");
        U.closeModal(wrap);
        U.toast("Usuario eliminado.", "success");
        build();
      });
    }

    function rowHtml(u) {
      var contacto = [u.numeroDocumento ? "Doc. " + u.numeroDocumento : "", u.telefonoContacto || "", u.correoContacto || ""].filter(Boolean).join(" · ");
      var convenioDelAliado = u.rol === "aliado" && u.convenioId ? S.cotizador.listConvenios(tenant.id).filter(function (c) { return c.id === u.convenioId; })[0] : null;
      var cargoDelUsuario = u.cargoId ? cargosDelTenant(tenant).filter(function (c) { return c.id === u.cargoId; })[0] : null;
      return "<tr><td><b>" + U.esc(u.nombre) + "</b>" + (contacto ? "<div class='text-muted' style='font-size:11px'>" + U.esc(contacto) + "</div>" : "") + "</td><td>" + U.esc(u.username) + "</td><td>" + U.esc(C.rolLabel(u.rol, tenant && tenant.pais)) + (cargoDelUsuario ? ' <span class="badge" style="font-size:10px">🏷️ ' + U.esc(cargoDelUsuario.nombre) + "</span>" : "") + "</td>" +
        "<td>" + (u.rol === "aliado" ? (convenioDelAliado ? "🤝 " + U.esc(convenioDelAliado.nombre) : '<span class="text-danger">⚠ Sin convenio asignado</span>') : u.rol === "bacteriologo" ? (u.secciones && u.secciones.length ? u.secciones.map(function (s) { return C.seccionNombre(s, tenant); }).join(", ") : "—") : "") +
        (u.puedeGestionarRemisiones ? ' <span class="badge badge-preliminar" title="Puede gestionar remisiones a laboratorio de referencia">Remisiones</span>' : "") +
        (u.puedeEliminarOrdenes ? ' <span class="badge badge-preliminar" title="Puede eliminar órdenes (con clave de administrador)">🔒 Eliminar Órdenes</span>' : "") +
        (u.permisosExtra && u.permisosExtra.length ? u.permisosExtra.map(function (r) {
          var p = C.PERMISOS_EXTRA_DISPONIBLES.filter(function (x) { return x.route === r; })[0];
          return p ? ' <span class="badge badge-preliminar" title="Permiso adicional">' + U.esc(p.label) + "</span>" : "";
        }).join("") : "") +
        (u.permisosRestringidos && u.permisosRestringidos.length ? u.permisosRestringidos.map(function (r) {
          var p = (C.PERMISOS_BASE_RESTRINGIBLES[u.rol] || []).filter(function (x) { return x.route === r; })[0];
          return p ? ' <span class="badge badge-suspendido" title="Permiso quitado a este usuario">🚫 ' + U.esc(p.label) + "</span>" : "";
        }).join("") : "") +
        (tenant && tenant.multisede ? ' <span class="badge ' + (u.sedeId ? "badge-rutina" : "badge-suspendido") + '" title="Sede asignada">' + U.icon("building", "ic-sm") + " " + (u.sedeId ? U.esc(C.sedeNombre(tenant, u.sedeId)) : "Todas las sedes") + "</span>" : "") +
        (tenant && tenant.multisede && u.sedeId && u.verTodasLasSedes ? ' <span class="badge badge-preliminar" title="Puede ver todas las sedes además de la suya">🔗 + todas las sedes</span>' : "") +
        "</td>" +
        "<td>" + (u.activo ? '<span class="badge badge-validado">Activo</span>' : '<span class="badge badge-pendiente">Inactivo</span>') + "</td>" +
        '<td><div class="flex gap-2"><button class="btn btn-ghost btn-sm" data-edit="' + u.id + '">' + U.icon("edit") + " Editar</button>" +
        '<button class="btn btn-outline btn-sm" data-toggle="' + u.id + '">' + (u.activo ? "Desactivar" : "Activar") + "</button>" +
        (u.rol !== "admin" ? '<button class="btn btn-ghost btn-sm" data-eliminar-user="' + u.id + '" title="Eliminar usuario (solo si nunca validó resultados)">' + U.icon("trash") + "</button>" : "") +
        "</div></td></tr>";
    }

    // Corrige el correo de acceso de la cuenta real con la que ESTA MISMA
    // persona inició sesión ahora mismo (ver BIO_AUTH.cambiarCorreoPropio
    // en auth.js — por eso solo aparece el botón que llama a esto cuando
    // user.id === session.userId, nunca al editar a otra persona). Pide
    // de nuevo la contraseña actual porque Firebase exige confirmarla para
    // un cambio tan sensible como este (reautenticación).
    function abrirCambiarCorreoPropio() {
      var wrap = U.openModal(
        '<h3 class="modal-title">📧 Corregir mi correo de acceso</h3>' +
        '<p class="text-muted" style="margin-top:0">Tu correo de acceso actual es <b>' + U.esc(session.username) + '</b>. Escribe el correo correcto y tu contraseña actual para confirmar — la próxima vez que inicies sesión, usa el correo nuevo.</p>' +
        '<div class="field"><label>Correo correcto</label><input id="cc-nuevo-correo" type="email" placeholder="tucorreo@gmail.com"/></div>' +
        '<div class="field"><label>Tu contraseña actual</label><div class="password-field-wrap"><input type="password" id="cc-clave-actual"/>' + U.passwordToggleBtnHtml() + "</div></div>" +
        '<div class="flex gap-2 justify-between" style="margin-top:16px"><button class="btn btn-ghost" data-modal-close>Cancelar</button><button type="button" class="btn btn-primary" id="cc-confirmar">' + U.icon("check") + " Corregir Correo</button></div>"
      );
      wrap.querySelector("#cc-confirmar").addEventListener("click", function () {
        var nuevo = wrap.querySelector("#cc-nuevo-correo").value.trim();
        var clave = wrap.querySelector("#cc-clave-actual").value;
        if (!nuevo || nuevo.indexOf("@") === -1) { U.toast("Escribe un correo electrónico válido.", "error"); return; }
        if (!clave) { U.toast("Escribe tu contraseña actual.", "error"); return; }
        var btn = wrap.querySelector("#cc-confirmar");
        btn.disabled = true; btn.textContent = "Corrigiendo…";
        BIO_AUTH.cambiarCorreoPropio(nuevo, clave).then(function (res) {
          if (!res.ok) { btn.disabled = false; btn.innerHTML = U.icon("check") + " Corregir Correo"; U.toast(res.error, "error"); return; }
          S.updateUser(session.userId, { username: nuevo });
          S.addAudit(session.tenantId, session.nombre, session.rol, "UPDATE_USER", "usuario", session.userId, "Corrigió su propio correo de acceso a " + nuevo + ".");
          U.toast("Correo corregido — la próxima vez que inicies sesión, usa " + nuevo + ".", "success");
          U.closeModal(wrap);
          build();
        });
      });
    }

    function openForm(user, convenioPrefillId) {
      var isEdit = !!user;
      user = user || (convenioPrefillId ? { rol: "aliado", secciones: [], activo: true, convenioId: convenioPrefillId } : { rol: "bacteriologo", secciones: [], activo: true });
      var firmaTemp = user.firmaDataUrl || "";
      var wrap = U.openModal(
        '<h3 class="modal-title">' + (isEdit ? "Editar Usuario" : "Nuevo Usuario") + '</h3>' +
        '<form id="user-form">' +
          '<div class="form-grid">' +
            F.inp("nombre", "Nombre Completo", user.nombre, true) +
            F.inp("numeroDocumento", "Número de Documento de Identidad", user.numeroDocumento, false) +
            F.inp("correoContacto", "Correo Electrónico", user.correoContacto, false, "email") +
          "</div>" +
          U.telefonoInputHtml("telefonoContacto", "Teléfono / WhatsApp", user.telefonoContacto, tenant && tenant.pais) +
          '<div class="form-grid">' +
            // Antes este campo se podía editar como cualquier otro texto en
            // una cuenta REAL — pero guardar un cambio aquí solo
            // actualizaba el "username" de Firestore, nunca el correo real
            // de Firebase Auth (que es el que de verdad pide la pantalla de
            // ingreso): la cuenta quedaba desincronizada y esa persona ya
            // no podía entrar con ninguno de los dos correos (bug real que
            // motivó este ajuste, reportado como "le quedó mal escrito el
            // correo y quiero corregirlo"). Ahora queda de solo lectura
            // para una cuenta real — la única forma segura de corregirlo es
            // con el botón de abajo, y solo la propia persona puede
            // hacerlo (ver cambiarCorreoPropio en auth.js: Firebase exige
            // que sea la cuenta activa en este navegador en este momento,
            // igual que ya pasa con el cambio de contraseña).
            (isEdit && S.isRealMode()
              ? '<div class="field"><label>Usuario (login)</label><input id="f_username" type="text" value="' + U.esc(user.username || "") + '" disabled/>' +
                '<p class="text-muted" style="margin:4px 0 0;font-size:11.5px">' + (user.id === session.userId
                  ? 'Para corregirlo (ej. si quedó mal escrito), usa "📧 Corregir mi correo de acceso" más abajo.'
                  : "El correo de acceso de una cuenta real no se cambia desde aquí — si está mal escrito, esa persona debe iniciar sesión con su cuenta actual y corregirlo ella misma, desde su propio usuario.") + "</p></div>"
              : F.inp("username", "Usuario (login)", user.username, true)) +
            // Editar la contraseña de una cuenta REAL (Firebase Auth) desde
            // aquí nunca funcionaba — se escribía un valor nuevo, pero
            // S.isRealMode() lo descartaba en silencio al guardar (ver el
            // submit más abajo: "el cambio de clave de una cuenta real se
            // hace por Firebase, no aquí"), sin avisarle a nadie que no
            // sirvió de nada (bug real reportado). Por seguridad, un
            // cliente JS no puede cambiarle la clave a OTRO usuario de
            // Firebase Auth directamente — solo existe el camino normal de
            // Firebase: un correo de restablecimiento que el propio
            // usuario recibe y usa para elegir su nueva clave. Para un
            // usuario NUEVO (o en el modo de demostración, sin Firebase
            // real) el campo de contraseña de toda la vida sigue
            // funcionando igual que siempre.
            (isEdit && S.isRealMode()
              ? '<div class="field"><label>Contraseña</label>' +
                '<button type="button" class="btn btn-outline btn-sm" id="btn-reset-password" style="margin-top:2px">' + U.icon("send") + " Enviar enlace para restablecer contraseña</button>" +
                '<p class="text-muted" style="margin:4px 0 0;font-size:11.5px">Por seguridad, la contraseña de una cuenta real no se cambia aquí — se le envía un correo a <b>' + U.esc(user.username || user.correoContacto || "") + "</b> para que la restablezca él mismo.</p></div>"
              : F.inp("password", "Contraseña", user.password, !isEdit, "text")) +
            F.sel("rol", "Rol", ["admin", "bacteriologo", "recepcion", "cajero", "aliado"]
              // "Contador(a)" solo se ofrece si el laboratorio ya tiene el
              // Módulo Contable autorizado — de lo contrario sería un rol
              // que no deja hacer nada (ver ALLOWED_ROUTES.contador en
              // router.js, acceso base = solo Contabilidad).
              .concat(tenant && tenant.moduloContableAutorizado ? ["contador"] : [])
              .map(function (r) { return '<option value="' + r + '" ' + (r === user.rol ? "selected" : "") + ">" + U.esc(C.rolLabel(r, tenant && tenant.pais)) + "</option>"; }).join("")) +
          "</div>" +
          (isEdit && S.isRealMode() && user.id === session.userId
            ? '<div style="margin:-6px 0 14px"><button type="button" class="btn btn-outline btn-sm" id="btn-cambiar-correo-propio">📧 Corregir mi correo de acceso</button></div>'
            : "") +
          // Solo aparece si el superadmin activó Multisede para este
          // laboratorio (ver tenant.multisede en catalog.js). Vacío = ve
          // todas las sedes — así queda siempre el Administrador por
          // defecto, y cualquier usuario mientras no se le asigne una.
          (tenant && tenant.multisede ? F.sel("sedeId", "Sede a la que pertenece",
            '<option value="">Todas las sedes (sin restricción)</option>' +
            C.sedesEfectivas(tenant).filter(function (s) { return s.activa !== false; }).map(function (s) {
              return '<option value="' + s.id + '" ' + (user.sedeId === s.id ? "selected" : "") + ">" + U.esc(s.nombre) + "</option>";
            }).join("")) +
            '<p class="text-muted" style="margin:-10px 0 10px;font-size:12px">Si le asignas una sede, este usuario solo verá y podrá trabajar los pacientes/órdenes de ESA sede.</p>'
            : "") +
          '<div id="ver-todas-sedes-box"></div>' +
          '<div id="cargo-box" class="field"></div>' +
          '<div id="secciones-box" class="field"></div>' +
          '<div id="permisos-extra-box" class="field"></div>' +
          '<div id="permisos-restringidos-box" class="field"></div>' +
          '<div id="puede-eliminar-ordenes-box" class="field"></div>' +
          '<div id="convenio-aliado-box" class="field"></div>' +
          '<div id="firma-box"></div>' +
          '<div class="flex gap-2 justify-between" style="margin-top:6px">' +
            '<button type="button" class="btn btn-ghost" data-modal-close>Cancelar</button>' +
            '<button type="submit" class="btn btn-primary">' + U.icon("check") + " Guardar</button>" +
          "</div>" +
        "</form>", { lg: true }
      );
      // Elegir un cargo PRE-LLENA los permisos adicionales/restringidos de
      // abajo (que el administrador igual puede seguir ajustando a mano) —
      // nunca los toca solo porque el formulario se abrió, para no borrar
      // en silencio un ajuste puntual que ya tenía un usuario existente.
      function renderCargo() {
        var rol = wrap.querySelector("#f_rol").value;
        var box = wrap.querySelector("#cargo-box");
        var cargos = cargosDelTenant(tenant).filter(function (c) { return c.rol === rol; });
        if (!cargos.length) { box.innerHTML = ""; return; }
        box.innerHTML = "<label>Cargo (opcional)</label><select id='f_cargoId'>" +
          '<option value="">— Sin cargo específico —</option>' +
          cargos.map(function (c) { return '<option value="' + c.id + '" ' + (c.id === user.cargoId ? "selected" : "") + ">" + U.esc(c.nombre) + "</option>"; }).join("") +
          "</select>" +
          '<p class="text-muted" style="margin:4px 0 0;font-size:12px">Al elegir uno, los permisos de abajo se ajustan solos a los de ese cargo — los puedes corregir después sin problema, sin afectar al cargo ni a los demás usuarios que lo tengan.</p>';
        wrap.querySelector("#f_cargoId").addEventListener("change", function (e) {
          var cargo = cargos.filter(function (c) { return c.id === e.target.value; })[0];
          if (!cargo) return;
          wrap.querySelectorAll("[data-permextra]").forEach(function (chk) { chk.checked = (cargo.permisosExtra || []).indexOf(chk.dataset.permextra) !== -1; });
          wrap.querySelectorAll("[data-permrestr]").forEach(function (chk) { chk.checked = (cargo.permisosRestringidos || []).indexOf(chk.dataset.permrestr) !== -1; });
        });
      }
      // Roles que pueden recibir el permiso "Puede gestionar remisiones..."
      // (ver abajo) — Bacteriólogo(a)/Bioanalista lo tenía desde siempre;
      // Cajero(a) y Recepción/Auxiliar/Asistente se agregan a pedido
      // explícito, para que un laboratorio pequeño pueda dejar que
      // cualquiera de esos roles genere la Hoja de Remisión si así lo
      // decide, sin depender de que siempre haya un Bacteriólogo(a)
      // disponible para hacerlo. Un Administrador/Superadmin siempre puede,
      // sin necesidad de este permiso (ver puedeGestionarRemision en
      // views-orders.js).
      var ROLES_CON_PERMISO_REMISIONES = ["bacteriologo", "cajero", "recepcion"];
      function renderSecciones() {
        var rol = wrap.querySelector("#f_rol").value;
        var box = wrap.querySelector("#secciones-box");
        // Un Auxiliar/Asistente ya NO se limita por sección (ver
        // views-results.js -> puedeEditar): con el permiso adicional
        // "Resultados" marcado abajo, captura cualquier examen de
        // cualquier sección — nunca valida/firma. Solo el Bacteriólogo(a)/
        // Bioanalista sigue usando este checklist, para asignarle
        // puntualmente en qué secciones captura y valida.
        var htmlSecciones = rol === "bacteriologo"
          ? "<label>Secciones que puede capturar y validar</label><div class='form-grid'>" +
            // "Veterinaria" (ver tenant.veterinariaHabilitada) no se ofrece
            // aquí si el laboratorio no la activó — ni siquiera como una
            // casilla suelta sin usar, para que de verdad no vea nada nuevo.
            C.seccionesEfectivas(tenant).filter(function (s) { return s.id !== "veterinaria" || tenant.veterinariaHabilitada; }).map(function (s) {
              var checked = (user.secciones || []).indexOf(s.id) !== -1;
              return '<div class="checkbox-row"><input type="checkbox" data-sec="' + s.id + '" ' + (checked ? "checked" : "") + '/><label style="margin:0">' + s.nombre + "</label></div>";
            }).join("") + "</div>"
          : "";
        var htmlRemisiones = ROLES_CON_PERMISO_REMISIONES.indexOf(rol) !== -1
          ? '<div class="checkbox-row" style="margin-top:10px"><input type="checkbox" id="f_puedeGestionarRemisiones" ' + (user.puedeGestionarRemisiones ? "checked" : "") + '/><label style="margin:0" for="f_puedeGestionarRemisiones">Puede gestionar remisiones a laboratorio de referencia (generar Hoja de Remisión, marcar exámenes remitidos y cargar los resultados externos)</label></div>'
          : "";
        box.innerHTML = htmlSecciones + htmlRemisiones;
      }
      // Cualquier usuario que no sea Administrador (Bacteriólogo(a)/
      // Bioanalista, Recepción/Auxiliar/Asistente o Cajero(a)) puede
      // recibir, uno por uno, acceso a pantallas que no son parte de su
      // menú por defecto (crear pacientes, cotizar, facturación, inventario,
      // etc.) — útil en laboratorios pequeños donde la misma persona hace
      // de todo. Se puede agregar o quitar en cualquier momento editando al
      // usuario; "usuarios", "config", "auditoría" y "catálogo" nunca
      // aparecen aquí, se quedan solo para Administrador — y lo que un rol
      // ya tiene de por sí (ej. Pacientes/Órdenes/Resultados para Recepción)
      // tampoco aparece, para no marcar dos veces lo mismo.
      function renderPermisosExtra() {
        var rol = wrap.querySelector("#f_rol").value;
        var box = wrap.querySelector("#permisos-extra-box");
        var disponibles = BIO_ROUTER.permisosExtraDisponiblesParaRol(rol, tenant);
        if (!disponibles.length) { box.innerHTML = ""; return; }
        box.innerHTML = "<label>Permisos adicionales</label><div class='form-grid'>" +
          disponibles.map(function (p) {
            var checked = (user.permisosExtra || []).indexOf(p.route) !== -1;
            return '<div class="checkbox-row"><input type="checkbox" data-permextra="' + p.route + '" ' + (checked ? "checked" : "") + '/><label style="margin:0">' + U.esc(p.label) + "</label></div>";
          }).join("") + "</div>" +
          '<p class="text-muted" style="margin:6px 0 0;font-size:12px">Marca solo lo que necesite este usuario en concreto — puedes agregar o quitar cualquiera de estos permisos después, editándolo de nuevo.</p>';
      }
      // Lo opuesto a los permisos adicionales: pantallas que SÍ son parte
      // del acceso normal de este rol, pero que el laboratorio puede optar
      // por quitarle a ESTE usuario en particular (ej. "Marketing Digital"
      // para un Auxiliar/Asistente que no deba gestionar campañas) — ver
      // PERMISOS_BASE_RESTRINGIBLES en catalog.js. No aparece nada aquí
      // para un rol sin nada restringible.
      function renderPermisosRestringidos() {
        var rol = wrap.querySelector("#f_rol").value;
        var box = wrap.querySelector("#permisos-restringidos-box");
        var restringibles = BIO_ROUTER.permisosBaseRestringiblesParaRol(rol);
        if (!restringibles.length) { box.innerHTML = ""; return; }
        box.innerHTML = "<label>Quitarle estos permisos (los tiene por defecto)</label><div class='form-grid'>" +
          restringibles.map(function (p) {
            var checked = (user.permisosRestringidos || []).indexOf(p.route) !== -1;
            return '<div class="checkbox-row"><input type="checkbox" data-permrestr="' + p.route + '" ' + (checked ? "checked" : "") + '/><label style="margin:0">' + U.esc(p.label) + "</label></div>";
          }).join("") + "</div>" +
          '<p class="text-muted" style="margin:6px 0 0;font-size:12px">Marca solo lo que de verdad quieras ocultarle a este usuario — el resto de su acceso normal no se toca.</p>';
      }
      // Excepción puntual al aislamiento por sede (ver BIO_AUTH.sedeRestringida
      // en auth.js): un usuario con sede fija asignada arriba normalmente
      // SOLO ve/trabaja los pacientes y órdenes de ESA sede. Marcando esto,
      // el laboratorio le da además la opción de ver el consolidado de
      // todas las sedes cuando lo necesite (o pararse en cualquier otra),
      // igual que el Administrador — útil, por ejemplo, para un coordinador
      // que trabaja fijo en una sede pero debe poder revisar las demás.
      function renderVerTodasSedes() {
        var box = wrap.querySelector("#ver-todas-sedes-box");
        if (!box) return;
        var rol = wrap.querySelector("#f_rol").value;
        var selSede = wrap.querySelector("#f_sedeId");
        var sedeId = selSede ? selSede.value : "";
        if (!tenant || !tenant.multisede || rol === "admin" || !sedeId) { box.innerHTML = ""; return; }
        var checked = !!user.verTodasLasSedes;
        box.innerHTML = '<div class="checkbox-row" style="margin-top:-8px"><input type="checkbox" id="f_verTodasLasSedes" ' + (checked ? "checked" : "") + '/><label style="margin:0" for="f_verTodasLasSedes">🔗 Permitir que este usuario vea todas las sedes cuando lo necesite</label></div>' +
          '<p class="text-muted" style="margin:4px 0 14px;font-size:12px">Con esto marcado, podrá elegir en el Panel Principal entre ver solo su sede o el consolidado de todas — igual que el Administrador. Sin marcar, queda encerrado solo en la sede asignada arriba, sin excepción.</p>';
      }
      // El Administrador SIEMPRE puede eliminar una orden (ver
      // BIO_AUTH.puedeEliminarOrdenes). Para cualquier otro rol, eliminar
      // está bloqueado por defecto — se le puede dar ese permiso puntual
      // aquí, pero aun teniéndolo, al eliminar se le sigue pidiendo la
      // clave de administrador (ver views-orders.js), igual que para
      // corregir un resultado ya validado: doble candado — permiso Y
      // clave — no solo uno de los dos (caso real pedido: "solo se puede
      // hacer desde el usuario administrador o a los usuarios que se les
      // dé permiso... que ingrese clave la misma que usa para eliminar o
      // editar un resultado").
      function renderPuedeEliminarOrdenes() {
        var box = wrap.querySelector("#puede-eliminar-ordenes-box");
        if (!box) return;
        var rol = wrap.querySelector("#f_rol").value;
        if (rol === "admin" || rol === "aliado" || rol === "contador") { box.innerHTML = ""; return; }
        var checked = !!user.puedeEliminarOrdenes;
        box.innerHTML = '<div class="checkbox-row" style="margin-top:10px"><input type="checkbox" id="f_puedeEliminarOrdenes" ' + (checked ? "checked" : "") + '/><label style="margin:0" for="f_puedeEliminarOrdenes">🔒 Puede eliminar órdenes (además deberá ingresar la clave de administrador al hacerlo)</label></div>';
      }
      // Un usuario "aliado" no es personal del laboratorio: es el acceso de
      // solo consulta que se le entrega a una empresa/convenio (ver
      // "🤝 Convenios" en Cotizaciones) para que vea SOLO los resultados
      // ligados a ese convenio — nunca a ningún otro paciente ni orden. Por
      // eso, en vez de secciones/permisos extra, aquí solo se le asigna A
      // CUÁL convenio queda ligado; firestore.rules impide que vea nada más
      // aunque intente escribir directo a Firestore.
      function renderConvenioAliado() {
        var rol = wrap.querySelector("#f_rol").value;
        var box = wrap.querySelector("#convenio-aliado-box");
        if (rol !== "aliado") { box.innerHTML = ""; return; }
        var convenios = S.cotizador.listConvenios(tenant.id).filter(function (c) { return c.activo; });
        if (!convenios.length) {
          box.innerHTML = '<p class="text-danger" style="font-size:13px">Aún no has creado ningún convenio activo. Ve primero a Cotizaciones → 🤝 Convenios y crea el convenio de esta empresa antes de darle su acceso.</p>';
          return;
        }
        box.innerHTML = "<label>Convenio / Empresa Aliada (solo verá resultados de este convenio)</label><select id='f_convenioId'>" +
          '<option value="">Selecciona el convenio…</option>' +
          convenios.map(function (c) { return '<option value="' + c.id + '" ' + (c.id === user.convenioId ? "selected" : "") + '>' + U.esc(c.nombre) + "</option>"; }).join("") +
          "</select>";
      }
      function renderFirma() {
        var rol = wrap.querySelector("#f_rol").value;
        var box = wrap.querySelector("#firma-box");
        if (rol !== "bacteriologo" && rol !== "admin") { box.innerHTML = ""; return; }
        box.innerHTML =
          '<fieldset><legend>Firma y Registro Profesional</legend>' +
          '<p class="text-muted" style="margin-top:0;font-size:12.5px">Esta firma se imprimirá en los informes de resultados que este usuario valide, junto con su registro profesional, según lo exige la normativa de habilitación.</p>' +
          '<div class="form-grid">' +
            F.inp("registroProfesional", "Registro Profesional (Tarjeta Profesional)", user.registroProfesional, false) +
            F.inp("universidad", "Universidad de Grado (opcional)", user.universidad, false) +
            '<div class="field"><label>Firma Escaneada (imagen)</label><input type="file" id="f_firmaFile" accept="image/*"/></div>' +
          "</div>" +
          '<p class="text-muted" style="margin:6px 0 0;font-size:12.5px">Si la diligencias, aparece en una línea propia debajo de la firma en el informe de resultados — un detalle "de laboratorio grande" que muchos clientes valoran. Déjala vacía si no quieres que salga.</p>' +
          '<div id="firma-preview" style="margin-top:8px">' + (firmaTemp ? '<img src="' + firmaTemp + '" style="height:60px;background:#fff;border:1px solid var(--border);border-radius:8px;padding:4px"/>' : '<span class="text-muted">Sin firma cargada</span>') + "</div>" +
          "</fieldset>";
        wrap.querySelector("#f_firmaFile").addEventListener("change", function (e) {
          var file = e.target.files[0];
          if (!file) return;
          var reader = new FileReader();
          reader.onload = function (ev) {
            // Se comprime ANTES de guardarla en firmaTemp — una foto/
            // escaneo de firma sin comprimir fácilmente supera el límite
            // de 1 MiB por documento de Firestore, y esa escritura fallaba
            // en silencio al guardar el usuario (solo se veía el aviso
            // genérico "No se pudo guardar en el servidor (users)"): la
            // firma se veía bien en el informe generado en el momento
            // (ya estaba en memoria local), pero nunca quedaba guardada de
            // verdad — al volver a iniciar sesión, desaparecía.
            U.recomprimirDataUrlSiHaceFalta(ev.target.result, 500, 300000).then(function (comprimida) {
              firmaTemp = comprimida;
              wrap.querySelector("#firma-preview").innerHTML = '<img src="' + firmaTemp + '" style="height:60px;background:#fff;border:1px solid var(--border);border-radius:8px;padding:4px"/>';
            });
          };
          reader.readAsDataURL(file);
        });
      }
      wrap.querySelector("#f_rol").addEventListener("change", function () { renderSecciones(); renderPermisosExtra(); renderPermisosRestringidos(); renderCargo(); renderVerTodasSedes(); renderPuedeEliminarOrdenes(); renderConvenioAliado(); renderFirma(); });
      var selSedeForm = wrap.querySelector("#f_sedeId");
      if (selSedeForm) selSedeForm.addEventListener("change", renderVerTodasSedes);
      renderSecciones();
      renderPermisosExtra();
      renderPermisosRestringidos();
      renderCargo();
      renderVerTodasSedes();
      renderPuedeEliminarOrdenes();
      renderConvenioAliado();
      renderFirma();

      var btnCambiarCorreoPropio = wrap.querySelector("#btn-cambiar-correo-propio");
      if (btnCambiarCorreoPropio) btnCambiarCorreoPropio.addEventListener("click", abrirCambiarCorreoPropio);
      var btnResetPassword = wrap.querySelector("#btn-reset-password");
      if (btnResetPassword) {
        btnResetPassword.addEventListener("click", function () {
          var destino = user.username || user.correoContacto;
          if (!destino || destino.indexOf("@") === -1) { U.toast("Este usuario no tiene un correo electrónico válido como Usuario (login) — no se le puede enviar el enlace.", "error"); return; }
          btnResetPassword.disabled = true;
          var textoOriginal = btnResetPassword.innerHTML;
          btnResetPassword.innerHTML = "Enviando…";
          BIO_AUTH.recuperarContrasena(destino).then(function (res) {
            btnResetPassword.disabled = false;
            btnResetPassword.innerHTML = textoOriginal;
            if (res.ok) U.toast("Enlace enviado a " + destino + " — ya puede usarlo para elegir su nueva contraseña.", "success");
            else U.toast(res.error || "No se pudo enviar el enlace.", "error");
          });
        });
      }

      wrap.querySelector("#user-form").addEventListener("submit", function (e) {
        e.preventDefault();
        if (wrap.querySelector('button[type="submit"]').disabled) return;
        var g = function (id) { return wrap.querySelector("#f_" + id).value.trim(); };
        var secciones = Array.prototype.slice.call(wrap.querySelectorAll("[data-sec]:checked")).map(function (c) { return c.dataset.sec; });
        var chkRemisiones = wrap.querySelector("#f_puedeGestionarRemisiones");
        var selSede = wrap.querySelector("#f_sedeId");
        var chkVerTodasSedes = wrap.querySelector("#f_verTodasLasSedes");
        var chkEliminarOrdenes = wrap.querySelector("#f_puedeEliminarOrdenes");
        var selCargo = wrap.querySelector("#f_cargoId");
        var data = {
          nombre: g("nombre"), numeroDocumento: g("numeroDocumento"), correoContacto: g("correoContacto"), telefonoContacto: U.leerTelefonoCompuesto(wrap, "telefonoContacto"),
          username: g("username"), rol: g("rol"), secciones: secciones, tenantId: session.tenantId, activo: true,
          puedeGestionarRemisiones: false, sedeId: selSede ? selSede.value : "",
          verTodasLasSedes: !!(chkVerTodasSedes && chkVerTodasSedes.checked),
          puedeEliminarOrdenes: !!(chkEliminarOrdenes && chkEliminarOrdenes.checked),
          cargoId: selCargo ? selCargo.value : ""
        };
        if (ROLES_CON_PERMISO_REMISIONES.indexOf(data.rol) !== -1 && chkRemisiones) data.puedeGestionarRemisiones = chkRemisiones.checked;
        if (BIO_ROUTER.permisosBaseRestringiblesParaRol(data.rol).length) {
          data.permisosRestringidos = Array.prototype.slice.call(wrap.querySelectorAll("[data-permrestr]:checked")).map(function (c) { return c.dataset.permrestr; });
        } else {
          data.permisosRestringidos = [];
        }
        if (BIO_ROUTER.permisosExtraDisponiblesParaRol(data.rol, tenant).length) {
          data.permisosExtra = Array.prototype.slice.call(wrap.querySelectorAll("[data-permextra]:checked")).map(function (c) { return c.dataset.permextra; });
        } else {
          data.permisosExtra = [];
        }
        if (data.rol === "aliado") {
          var selConvenio = wrap.querySelector("#f_convenioId");
          data.convenioId = selConvenio ? selConvenio.value : "";
        } else {
          data.convenioId = "";
        }
        // El campo #f_password no existe en el DOM cuando se reemplazó por
        // el botón de "enviar enlace" (editar una cuenta real) — de ahí el
        // elemento || null, para no romper con un "Cannot read properties
        // of null" al leer su valor.
        var elPassword = wrap.querySelector("#f_password");
        var pass = elPassword ? elPassword.value.trim() : "";
        if (pass) data.password = pass;
        if (data.rol === "bacteriologo" || data.rol === "admin") {
          data.registroProfesional = g("registroProfesional");
          data.universidad = g("universidad");
          data.firmaDataUrl = firmaTemp;
        }
        if (!data.nombre || !data.username || (!isEdit && !pass)) { U.toast("Completa nombre, usuario y contraseña.", "error"); return; }
        if (data.rol === "aliado" && !data.convenioId) {
          U.toast("Selecciona a qué convenio/empresa queda ligado este acceso.", "error");
          return;
        }
        if (!isEdit) {
          var tenantAhora = S.getTenant(session.tenantId);
          var limiteAhora = tenantAhora && tenantAhora.maxUsuarios;
          var activosAhora2 = S.listUsers(session.tenantId).filter(function (u) { return u.activo; }).length;
          if (limiteAhora && activosAhora2 >= limiteAhora) {
            U.toast("Alcanzaste el límite de " + limiteAhora + " usuario(s) de tu plan actual.", "error");
            return;
          }
        }
        var esReal = S.isRealMode();

        if (isEdit) {
          if (esReal) delete data.password; // el cambio de clave de una cuenta real se hace por Firebase, no aquí
          S.updateUser(user.id, data);
          S.addAudit(session.tenantId, session.nombre, session.rol, "UPDATE_USER", "usuario", user.id, "Actualizó al usuario " + data.nombre + ".");
          U.toast("Usuario guardado.", "success");
          U.closeModal(wrap);
          build();
          return;
        }

        if (esReal) {
          if (data.username.indexOf("@") === -1) { U.toast("En un laboratorio real, el usuario debe ser un correo electrónico válido.", "error"); return; }
          if (pass.length < 6) { U.toast("La contraseña debe tener al menos 6 caracteres.", "error"); return; }
          var submitBtn = wrap.querySelector('button[type="submit"]');
          submitBtn.disabled = true; submitBtn.textContent = "Creando…";
          S.provisionRealAccount({ tenantId: session.tenantId, userData: data }).then(function (res) {
            // No hace falta reflejarlo aquí a mano: el listener de Firestore ya
            // está escuchando esta colección y lo agrega solo en cuanto llega.
            U.toast("Usuario guardado.", "success");
            U.closeModal(wrap);
            build();
          }).catch(function (err) {
            submitBtn.disabled = false; submitBtn.textContent = "Guardar";
            var msg = (err && err.code === "auth/email-already-in-use") ? "Ese correo ya tiene una cuenta." : (err && err.message) || "No se pudo crear el usuario.";
            U.toast(msg, "error");
          });
          return;
        }

        if (S.findUser(data.username)) { U.toast("Ese nombre de usuario ya existe.", "error"); return; }
        var created = S.createUser(data);
        S.addAudit(session.tenantId, session.nombre, session.rol, "CREATE_USER", "usuario", created.id, "Creó al usuario " + data.nombre + " (" + C.rolLabel(data.rol, tenant && tenant.pais) + ").");
        U.toast("Usuario guardado.", "success");
        U.closeModal(wrap);
        build();
      });
    }
    build();
  };

  // ------------------------------------------------------------------
  // VALORES DE REFERENCIA DEL CATÁLOGO (personalizables por laboratorio)
  // ------------------------------------------------------------------
  // Cambia la posición de un examen dentro de su sección, dentro de la
  // preferencia de orden GLOBAL del laboratorio (tenant.ordenExamenes). La
  // primera vez que se reordena algo, se parte del orden natural del
  // catálogo para que el resto de exámenes no salte de posición sin razón.
  function moverExamen(tenant, examId, direccion) {
    var todos = C.examenesEfectivos(tenant);
    var orden = (tenant.ordenExamenes && tenant.ordenExamenes.length) ? tenant.ordenExamenes.slice() : todos.map(function (e) { return e.id; });
    todos.forEach(function (e) { if (orden.indexOf(e.id) === -1) orden.push(e.id); });
    var porId = {};
    todos.forEach(function (e) { porId[e.id] = e; });
    var seccionId = porId[examId].seccion;
    var idsSeccion = orden.filter(function (id) { var ex = porId[id]; return ex && ex.seccion === seccionId; });
    var pos = idsSeccion.indexOf(examId);
    var destino = pos + direccion;
    if (destino < 0 || destino >= idsSeccion.length) return orden;
    var otroId = idsSeccion[destino];
    var i1 = orden.indexOf(examId), i2 = orden.indexOf(otroId);
    var tmp = orden[i1]; orden[i1] = orden[i2]; orden[i2] = tmp;
    return orden;
  }

  window.BIO_VIEWS.catalogo = function (root) {
    var session = BIO_AUTH.getSession();
    var filtroSeccion = "todas";
    var busqueda = "";
    var tenant;

    // El buscador y el filtro de sección viven en un "shell" que se
    // renderiza una sola vez (build()) — antes, cada letra tecleada en
    // "cat-busqueda" volvía a armar TODA la pantalla (root.innerHTML)
    // incluyendo el propio campo de búsqueda, que se recreaba vacío y sin
    // foco a mitad de tecleo: se sentía como que el buscador "se bloquea
    // o se sale" con cada letra (bug real reportado). Ahora, teclear en
    // el buscador solo vuelve a pintar la tabla de resultados
    // (renderTabla(), que reemplaza únicamente "#cat-tabla-wrap") — el
    // campo de búsqueda nunca se toca mientras se escribe en él.
    function renderTabla() {
      // Con "Mostrar solo mis exámenes (Excel/propios)" activado, esta
      // misma tabla de edición también debe quedarse solo con lo propio
      // (examenesDisponibles) — antes seguía mostrando el catálogo de
      // fábrica completo aquí (examenesEfectivos, sin filtrar), lo que
      // contradecía al propio interruptor: el laboratorio activaba "solo
      // mis exámenes" para no mezclarse con el catálogo genérico de
      // BIOsoft, pero igual lo seguía viendo entero en la pantalla donde
      // edita valores de referencia, generando la misma confusión que el
      // interruptor existe para evitar.
      var listaBase = tenant.catalogoSoloPropios ? C.examenesDisponibles(tenant) : C.examenesEfectivos(tenant);
      var exams = listaBase.filter(function (e) {
        var okSec = filtroSeccion === "todas" || e.seccion === filtroSeccion;
        var okBusq = !busqueda || U.normalizar(e.nombre).indexOf(U.normalizar(busqueda)) !== -1 || e.cups.indexOf(busqueda) !== -1;
        return okSec && okBusq;
      });
      // El orden de exámenes solo tiene sentido dentro de una sección
      // específica (así se agrupan en el PDF y en captura de resultados),
      // por eso las flechas de mover solo aparecen con una sección elegida.
      var permiteOrdenar = filtroSeccion !== "todas" && !busqueda;
      if (permiteOrdenar) exams = C.ordenarPorExamen(exams, tenant, function (e) { return e.id; });
      document.getElementById("cat-tabla-wrap").innerHTML =
        (permiteOrdenar ? '<p class="text-muted" style="margin:0 0 8px;font-size:12px">⠿ Arrastra el ícono para mover un examen varios lugares de una vez — las flechas ▲▼ lo mueven de a un lugar.</p>' : "") +
        '<div class="table-wrap"><table><thead><tr>' + (permiteOrdenar ? "<th></th>" : "") + '<th>Examen</th><th>Sección</th><th># Parámetros</th><th>Estado</th><th></th></tr></thead><tbody>' +
        (exams.length ? exams.map(function (e, i) { return rowHtml(e, i, exams.length, permiteOrdenar); }).join("") : '<tr><td colspan="' + (permiteOrdenar ? 6 : 5) + '" class="text-muted">Sin resultados.</td></tr>') +
        "</tbody></table></div>";

      root.querySelectorAll("[data-editexam]").forEach(function (b) { b.addEventListener("click", function () { openExamEditor(b.dataset.editexam, build); }); });
      root.querySelectorAll("[data-eliminarexam]").forEach(function (b) {
        b.addEventListener("click", function () {
          if (!confirm("¿Eliminar este examen propio del laboratorio? Esta acción no se puede deshacer.")) return;
          C.eliminarExamenPersonalizado(tenant, b.dataset.eliminarexam);
          S.updateTenant(tenant.id, { examenesPersonalizados: tenant.examenesPersonalizados, examCustom: tenant.examCustom || {}, ordenExamenes: tenant.ordenExamenes || [] });
          S.addAudit(session.tenantId, session.nombre, session.rol, "DELETE_EXAM", "catalogo", b.dataset.eliminarexam, "Eliminó un examen propio del catálogo del laboratorio.");
          U.toast("Examen eliminado.", "success");
          renderTabla();
        });
      });
      root.querySelectorAll("[data-mover]").forEach(function (b) {
        b.addEventListener("click", function () {
          var nuevoOrden = moverExamen(tenant, b.dataset.mover, parseInt(b.dataset.dir, 10));
          S.updateTenant(tenant.id, { ordenExamenes: nuevoOrden });
          renderTabla();
        });
      });
      // Arrastrar y soltar para mover un examen VARIOS lugares de una sola
      // vez (caso real reportado: con las flechas ▲▼ tocaba hacer clic una
      // vez por cada lugar que se quería mover, muy lento en una sección
      // larga). Por dentro reutiliza moverExamen() un paso a la vez — nunca
      // se inventa un reordenamiento nuevo — solo se repite tantas veces
      // como lugares haya entre la fila soltada y su posición original,
      // así que el resultado es idéntico a hacer esos mismos clics, solo
      // que de una sola vez. Las flechas ▲▼ se dejan intactas para quien
      // prefiera moverlo de a un lugar, o para un dispositivo táctil donde
      // arrastrar no aplica.
      var dragExamId = null;
      root.querySelectorAll("[data-drag-examid]").forEach(function (handle) {
        handle.addEventListener("dragstart", function (e) {
          dragExamId = handle.dataset.dragExamid;
          if (e.dataTransfer) { e.dataTransfer.effectAllowed = "move"; try { e.dataTransfer.setData("text/plain", dragExamId); } catch (err) {} }
        });
      });
      root.querySelectorAll("[data-row-examid]").forEach(function (tr) {
        tr.addEventListener("dragover", function (e) { if (dragExamId) { e.preventDefault(); tr.style.outline = "2px dashed var(--brand-primary)"; tr.style.outlineOffset = "-2px"; } });
        tr.addEventListener("dragleave", function () { tr.style.outline = ""; });
        tr.addEventListener("drop", function (e) {
          e.preventDefault();
          tr.style.outline = "";
          var destId = tr.dataset.rowExamid;
          var srcId = dragExamId;
          dragExamId = null;
          if (!srcId || srcId === destId) return;
          var idxSrc = exams.findIndex(function (x) { return x.id === srcId; });
          var idxDest = exams.findIndex(function (x) { return x.id === destId; });
          if (idxSrc === -1 || idxDest === -1) return;
          var pasos = idxDest - idxSrc;
          var direccion = pasos > 0 ? 1 : -1;
          var nuevoOrden = tenant.ordenExamenes;
          for (var k = 0, veces = Math.abs(pasos); k < veces; k++) {
            nuevoOrden = moverExamen(tenant, srcId, direccion);
            tenant.ordenExamenes = nuevoOrden;
          }
          S.updateTenant(tenant.id, { ordenExamenes: nuevoOrden });
          renderTabla();
        });
      });
      root.querySelectorAll("[data-restablecerexam]").forEach(function (b) {
        b.addEventListener("click", function () {
          restablecerExamenConfirmando(b.dataset.restablecerexam, renderTabla);
        });
      });
      root.querySelectorAll("[data-ocultarexam]").forEach(function (b) {
        b.addEventListener("click", function () {
          var ex = C.examenPorId(b.dataset.ocultarexam);
          if (!confirm('¿Dejar de ofrecer "' + (ex ? ex.nombre : b.dataset.ocultarexam) + '" en órdenes y cotizaciones nuevas de tu laboratorio? Las órdenes que ya lo tengan no se afectan — puedes volver a ofrecerlo cuando quieras con "Mostrar".')) return;
          C.ocultarExamenFabrica(tenant, b.dataset.ocultarexam);
          S.updateTenant(tenant.id, { examenesOcultos: tenant.examenesOcultos });
          S.addAudit(session.tenantId, session.nombre, session.rol, "HIDE_EXAM", "catalogo", b.dataset.ocultarexam, "Dejó de ofrecer el examen " + (ex ? ex.nombre : b.dataset.ocultarexam) + ".");
          U.toast("Ya no se ofrecerá este examen en órdenes/cotizaciones nuevas.", "success");
          renderTabla();
        });
      });
      root.querySelectorAll("[data-mostrarexam]").forEach(function (b) {
        b.addEventListener("click", function () {
          var ex = C.examenPorId(b.dataset.mostrarexam);
          C.mostrarExamenFabrica(tenant, b.dataset.mostrarexam);
          S.updateTenant(tenant.id, { examenesOcultos: tenant.examenesOcultos });
          S.addAudit(session.tenantId, session.nombre, session.rol, "SHOW_EXAM", "catalogo", b.dataset.mostrarexam, "Volvió a ofrecer el examen " + (ex ? ex.nombre : b.dataset.mostrarexam) + ".");
          U.toast("Examen disponible de nuevo.", "success");
          renderTabla();
        });
      });
      root.querySelectorAll("[data-quitarfabricasolopropios]").forEach(function (b) {
        b.addEventListener("click", function () {
          var ex = C.examenPorId(b.dataset.quitarfabricasolopropios);
          if (!confirm('¿Dejar de ofrecer "' + (ex ? ex.nombre : b.dataset.quitarfabricasolopropios) + '" junto a tu catálogo propio? No se borra nada — puedes volver a incluirlo cuando quieras.')) return;
          C.quitarExamenFabricaDeSoloPropios(tenant, b.dataset.quitarfabricasolopropios);
          S.updateTenant(tenant.id, { examenesFabricaIncluidos: tenant.examenesFabricaIncluidos || [] });
          S.addAudit(session.tenantId, session.nombre, session.rol, "QUITAR_EXAMEN_FABRICA_SOLO_PROPIOS", "catalogo", b.dataset.quitarfabricasolopropios, 'Dejó de ofrecer el examen de fábrica "' + (ex ? ex.nombre : "") + '" junto a su catálogo propio.');
          U.toast("Listo, ya no se ofrece junto a tu catálogo propio.", "success");
          renderTabla();
        });
      });
      root.querySelectorAll("[data-duplicarvet]").forEach(function (b) {
        b.addEventListener("click", function () { abrirDuplicarVeterinario(tenant, b.dataset.duplicarvet, renderTabla); });
      });
    }

    function build() {
      tenant = S.getTenant(session.tenantId);
      root.innerHTML =
        '<div class="card"><div class="card-header"><h3 class="card-title">Valores de Referencia del Catálogo</h3>' +
        '<div class="flex gap-2 wrap">' +
        '<button class="btn btn-outline btn-sm" id="btn-descargar-plantilla-examenes">' + U.icon("download") + " Plantilla Excel de Exámenes</button>" +
        '<label class="btn btn-outline btn-sm" style="cursor:pointer">' + U.icon("plus") + ' Subir Excel de Exámenes<input type="file" id="input-excel-examenes" accept=".xlsx,.xls,.csv" style="display:none"/></label>' +
        '<button class="btn btn-primary btn-sm" id="btn-nuevo-examen">' + U.icon("plus") + " Agregar Examen Nuevo</button>" +
        "</div></div>" +
        '<p class="text-muted" style="margin-top:0">Cada laboratorio puede usar equipos o metodologías distintas, por lo que los valores normales pueden variar. Ajusta aquí los rangos de tu laboratorio sin afectar el catálogo general de BIOsoft; los cambios se aplican de inmediato en la captura de resultados y en los informes. Elige una sección específica para poder ordenar tus exámenes como los trabajas normalmente. Si tu laboratorio procesa una prueba que el catálogo no trae, agrégala con "Agregar Examen Nuevo", o súbelas todas de una vez con "Subir Excel de Exámenes" si son muchas — el catálogo de fábrica de BIOsoft sigue intacto, tus exámenes propios aparecen aparte, con una insignia "📊 Excel" para los que vinieron de tu archivo.</p>' +
        bannerModoCatalogoHtml(tenant) +
        bannerDuplicadosHtml(tenant) +
        '<div class="flex gap-2 wrap" style="margin-bottom:14px">' +
        '<input id="cat-busqueda" placeholder="Buscar examen por nombre o código CUPS…" style="max-width:320px" value="' + U.esc(busqueda) + '"/>' +
        '<select id="cat-seccion"><option value="todas">Todas las secciones</option>' + C.seccionesEfectivas(tenant).map(function (s) { return '<option value="' + s.id + '" ' + (s.id === filtroSeccion ? "selected" : "") + ">" + s.nombre + "</option>"; }).join("") + "</select>" +
        '<button class="btn btn-outline btn-sm" id="btn-nueva-categoria">' + U.icon("plus") + " Nueva Categoría</button>" +
        (filtroSeccion !== "todas" && (tenant.seccionesPersonalizadas || []).some(function (s) { return s.id === filtroSeccion; }) ?
          '<button class="btn btn-ghost btn-sm" id="btn-eliminar-categoria" title="Eliminar esta categoría">' + U.icon("trash") + " Eliminar Categoría</button>" : "") +
        "</div>" +
        '<div id="cat-tabla-wrap"></div></div>';

      document.getElementById("cat-busqueda").addEventListener("input", function (e) { busqueda = e.target.value; renderTabla(); });
      document.getElementById("cat-seccion").addEventListener("change", function (e) { filtroSeccion = e.target.value; build(); });
      document.getElementById("btn-nuevo-examen").addEventListener("click", function () { abrirCrearExamen(tenant, build); });
      document.getElementById("btn-descargar-plantilla-examenes").addEventListener("click", function () { descargarPlantillaExcelExamenes(tenant); });
      document.getElementById("input-excel-examenes").addEventListener("change", function (e) { subirExcelExamenes(e, tenant, build); });
      document.getElementById("btn-nueva-categoria").addEventListener("click", function () { abrirCrearCategoria(tenant, build); });
      var btnEliminarCategoria = document.getElementById("btn-eliminar-categoria");
      if (btnEliminarCategoria) btnEliminarCategoria.addEventListener("click", function () {
        if (!confirm("¿Eliminar esta categoría? Solo se puede si ya no tiene exámenes propios asignados.")) return;
        var enUso = C.eliminarSeccionPersonalizada(tenant, filtroSeccion);
        if (enUso) { U.toast("No se puede eliminar: todavía tiene " + enUso + " examen(es) propio(s) asignados. Muévelos o elimínalos primero.", "error"); return; }
        S.updateTenant(tenant.id, { seccionesPersonalizadas: tenant.seccionesPersonalizadas || [] });
        S.addAudit(session.tenantId, session.nombre, session.rol, "DELETE_SECTION", "catalogo", filtroSeccion, "Eliminó una categoría propia del catálogo.");
        U.toast("Categoría eliminada.", "success");
        filtroSeccion = "todas";
        build();
      });
      root.querySelectorAll(".link-duplicado-examen").forEach(function (b) {
        b.addEventListener("click", function () { filtroSeccion = "todas"; busqueda = b.dataset.nombre; build(); });
      });
      var btnReclasificar = document.getElementById("btn-reclasificar-propios");
      if (btnReclasificar) btnReclasificar.addEventListener("click", function () {
        var movidos = C.reclasificarExamenesPropiosPorCups(tenant);
        if (!movidos) { U.toast("No encontramos ningún examen propio que reubicar automáticamente — ya están bien organizados o ninguno calzó con el catálogo de fábrica ni con las palabras clave conocidas.", "error"); return; }
        S.updateTenant(tenant.id, { examenesPersonalizados: tenant.examenesPersonalizados });
        S.addAudit(session.tenantId, session.nombre, session.rol, "RECLASIFICAR_EXAMENES_PROPIOS", "catalogo", tenant.id,
          "Reorganizó " + movidos + " examen(es) propio(s)/Excel por CUPS y palabras clave de su nombre.");
        U.toast(movidos + " examen(es) se reubicaron en la sección que les corresponde.", "success");
        build();
      });
      var btnAgregarFabrica = document.getElementById("btn-agregar-examen-fabrica");
      if (btnAgregarFabrica) btnAgregarFabrica.addEventListener("click", function () {
        var input = document.getElementById("cat-agregar-fabrica");
        var escrito = input.value.trim();
        var nombreBuscado = U.normalizar(escrito);
        if (!nombreBuscado) { U.toast("Escribe el nombre del examen de BIOsoft que quieres incluir.", "error"); return; }
        var match = C.EXAMENES.filter(function (e) { return U.normalizar(e.nombre) === nombreBuscado; })[0];
        if (!match) { U.toast('No encontramos "' + escrito + '" en el catálogo de fábrica — elige una opción exacta de la lista de sugerencias.', "error"); return; }
        if (C.examenFabricaIncluidoEnSoloPropios(tenant, match.id)) { U.toast('"' + match.nombre + '" ya está incluido en tu catálogo.', "error"); return; }
        C.incluirExamenFabricaEnSoloPropios(tenant, match.id);
        S.updateTenant(tenant.id, { examenesFabricaIncluidos: tenant.examenesFabricaIncluidos });
        S.addAudit(session.tenantId, session.nombre, session.rol, "INCLUIR_EXAMEN_FABRICA_SOLO_PROPIOS", "catalogo", match.id, 'Incluyó el examen de fábrica "' + match.nombre + '" junto a su catálogo propio.');
        U.toast('"' + match.nombre + '" ahora se ofrece junto a tu catálogo propio, con su plantilla original de BIOsoft.', "success");
        build();
      });
      var btnToggleCatalogo = document.getElementById("btn-toggle-catalogo-solo-propios");
      if (btnToggleCatalogo) btnToggleCatalogo.addEventListener("click", function () {
        var activar = !tenant.catalogoSoloPropios;
        if (activar && !(tenant.examenesPersonalizados || []).length) {
          U.toast("Todavía no tienes ningún examen propio (creado a mano o subido por Excel) — si activas esto ahora te quedarías sin ningún examen para elegir en órdenes nuevas. Crea o sube al menos uno primero.", "error");
          return;
        }
        if (activar && !confirm('¿Mostrar en tu laboratorio SOLO tus exámenes propios (creados a mano o subidos por Excel) y ocultar todo el catálogo de fábrica de BIOsoft en órdenes/cotizaciones nuevas? No se borra nada — puedes volver a "Mostrar todo" cuando quieras, de inmediato.')) return;
        tenant.catalogoSoloPropios = activar;
        S.updateTenant(tenant.id, { catalogoSoloPropios: activar });
        S.addAudit(session.tenantId, session.nombre, session.rol, activar ? "CATALOGO_SOLO_PROPIOS_ON" : "CATALOGO_SOLO_PROPIOS_OFF", "catalogo", tenant.id,
          activar ? "Activó mostrar solo el catálogo propio/Excel (ocultó el catálogo de fábrica)." : "Volvió a mostrar el catálogo de fábrica completo.");
        U.toast(activar ? "Ahora solo se ofrece tu catálogo propio/Excel." : "El catálogo de fábrica está disponible de nuevo.", "success");
        build();
      });
      renderTabla();
    }

    // Interruptor "muy pro" para elegir entre ofrecer TODO el catálogo
    // (fábrica + propio/Excel, de siempre) o SOLO lo propio del
    // laboratorio — pensado para el laboratorio que subió su Excel
    // completo de exámenes y precios y no quiere que sus pacientes o su
    // personal vean, mezclado, el catálogo genérico de BIOsoft que no usan.
    // Solo afecta qué se puede ELEGIR en órdenes/cotizaciones nuevas (ver
    // examenesDisponibles en catalog.js) — no borra ni desconfigura nada,
    // así que es 100% reversible con un solo clic.
    function bannerModoCatalogoHtml(tenant) {
      var soloPropios = !!tenant.catalogoSoloPropios;
      return '<div style="background:linear-gradient(135deg,var(--surface-2),var(--surface));border:1px solid var(--border,#e2e8f0);border-radius:12px;padding:12px 16px;margin-bottom:14px">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px">' +
        '<div><div style="font-weight:700;font-size:13px">' + U.icon("layers") + ' Catálogo visible en órdenes y cotizaciones nuevas</div>' +
        '<div class="text-muted" style="font-size:12px;margin-top:4px;margin-left:22px">' +
        (soloPropios
          ? "Mostrando <b>solo tus exámenes propios</b> (creados a mano o subidos por Excel) — el catálogo de fábrica de BIOsoft está oculto, salvo los que incluyas puntualmente abajo."
          : "Mostrando <b>todo</b>: tu catálogo propio/Excel + el catálogo de fábrica de BIOsoft cargado automáticamente.") +
        "</div></div>" +
        '<div class="flex gap-2">' +
        (soloPropios ? '<button type="button" class="btn btn-ghost btn-sm" id="btn-reclasificar-propios" title="Mueve cada examen propio/Excel a la sección que le corresponde por su CUPS (si coincide con el catálogo de fábrica) o por palabras clave de su nombre, en vez de dejarlo todo amontonado en una sola sección">' + U.icon("layers") + " Reorganizar por sección</button>" : "") +
        '<button type="button" class="btn ' + (soloPropios ? "btn-outline" : "btn-primary") + ' btn-sm" id="btn-toggle-catalogo-solo-propios">' +
        (soloPropios ? U.icon("eye") + " Mostrar también el catálogo de fábrica" : U.icon("eye") + " Mostrar solo mis exámenes (Excel/propios)") +
        "</button></div></div>" +
        (soloPropios ?
          '<div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--border,#e2e8f0);display:flex;align-items:center;gap:8px;flex-wrap:wrap">' +
          '<span style="font-size:12px;font-weight:600;margin-left:22px">🏭 ¿Te gusta cómo queda Hemograma, Uroanálisis o Coproanálisis con la plantilla de BIOsoft? Inclúyelo también:</span>' +
          '<input id="cat-agregar-fabrica" list="cat-fabrica-datalist" placeholder="Buscar examen de BIOsoft por nombre…" style="max-width:260px"/>' +
          '<datalist id="cat-fabrica-datalist">' + C.EXAMENES.map(function (e) { return "<option value='" + U.esc(e.nombre) + "'></option>"; }).join("") + "</datalist>" +
          '<button type="button" class="btn btn-outline btn-sm" id="btn-agregar-examen-fabrica">' + U.icon("plus") + " Incluir también este</button>" +
          "</div>" : "") +
        "</div>";
    }

    // Aviso de exámenes con el MISMO NOMBRE repetidos en el catálogo
    // efectivo del laboratorio (ej. su propio "Colesterol Total" junto al
    // que BIOsoft ya trae de fábrica) — suele quedar así desde una
    // Plantilla de Excel subida sin darse cuenta de que ese examen ya
    // existía. Sin limpiarlo, una orden que por error incluya ambos sale
    // con ese examen impreso DOS VECES en el informe de resultados.
    function bannerDuplicadosHtml(tenant) {
      var grupos = C.gruposExamenesDuplicados(tenant);
      if (!grupos.length) return "";
      return '<div style="background:#fef3c7;border:1px solid #fbbf24;border-radius:10px;padding:10px 14px;margin-bottom:14px;font-size:12.5px;color:#78350f">' +
        "⚠️ <b>" + grupos.length + " examen(es) con el mismo nombre repetido(s)</b> en tu catálogo — revisa cada uno y elimina el que sobre, para que no vuelva a salir duplicado en un informe de resultados: " +
        grupos.map(function (g) {
          return '<button type="button" class="link-duplicado-examen" data-nombre="' + U.esc(g[0].nombre) + '" style="background:none;border:none;padding:0;margin:0 4px 0 0;color:#78350f;text-decoration:underline;cursor:pointer;font:inherit">"' + U.esc(g[0].nombre) + '" (' + g.length + ")</button>";
        }).join(" · ") + "</div>";
    }

    // Deja un examen de fábrica exactamente como viene de BIOsoft, por si
    // alguna personalización (campo agregado/oculto, rango, banda por
    // género/edad) quedó mal armada y está dando problemas — sin tener que
    // ir quitando override por override a mano. Se usa tanto desde la lista
    // como desde dentro del editor de un examen.
    function restablecerExamenConfirmando(examId, alTerminar) {
      var ex = C.examenPorId(examId) || C.examenPersonalizadoPorId(examId, tenant);
      if (!confirm('¿Restablecer "' + (ex ? ex.nombre : examId) + '" a los valores originales de fábrica de BIOsoft? Se pierden el nombre, método, campos agregados/ocultados, orden, rangos y bandas que le hayas configurado a este examen en tu laboratorio — no afecta las órdenes ya guardadas.')) return;
      C.restablecerExamenAFabrica(tenant, examId);
      S.updateTenant(tenant.id, { examCustom: tenant.examCustom || {}, refOverrides: tenant.refOverrides || {}, refRangos: tenant.refRangos || {}, refBandas: tenant.refBandas || {} });
      S.addAudit(session.tenantId, session.nombre, session.rol, "RESET_EXAM_TO_FACTORY", "catalogo", examId, "Restableció el examen " + (ex ? ex.nombre : examId) + " a los valores originales de fábrica.");
      U.toast("Examen restablecido a valores de fábrica.", "success");
      alTerminar();
    }

    function rowHtml(e, i, total, permiteOrdenar) {
      var personalizado = C.tieneOverride(e.id, tenant);
      var propio = C.esExamenPropio(e.id, tenant);
      var oculto = !propio && C.examenOculto(tenant, e.id);
      var incluidoSoloPropios = !propio && tenant.catalogoSoloPropios && C.examenFabricaIncluidoEnSoloPropios(tenant, e.id);
      return "<tr" + (permiteOrdenar ? " data-row-examid='" + e.id + "'" : "") + ">" +
        (permiteOrdenar ? "<td><div class='flex gap-2' style='align-items:center'>" +
          '<span data-drag-examid="' + e.id + '" draggable="true" title="Arrastra para mover varios lugares a la vez" style="cursor:grab;color:var(--text-muted,#94a3b8);font-size:15px;user-select:none">⠿</span>' +
          '<button class="btn btn-ghost btn-sm" data-mover="' + e.id + '" data-dir="-1" ' + (i === 0 ? "disabled" : "") + ' title="Subir un lugar">▲</button>' +
          '<button class="btn btn-ghost btn-sm" data-mover="' + e.id + '" data-dir="1" ' + (i === total - 1 ? "disabled" : "") + ' title="Bajar un lugar">▼</button>' +
          "</div></td>" : "") +
        "<td>" + U.esc(e.nombre) + "<div class='text-muted' style='font-size:11px'>" + (e.cups ? "CUPS " + U.esc(e.cups) : "Sin CUPS") + "</div></td><td>" + C.seccionNombre(e.seccion, tenant) + "</td><td>" + e.parametros.length + "</td>" +
        "<td>" + (oculto ? '<span class="badge badge-suspendido">No ofrecido</span>' : propio ? '<span class="badge badge-validado">Examen propio</span>' : personalizado ? '<span class="badge badge-preliminar">Personalizado</span>' : '<span class="text-muted">Valores de fábrica</span>') +
        (incluidoSoloPropios ? ' <span class="badge badge-rutina" title="Se ofrece junto a tu catálogo propio con su plantilla original de BIOsoft, aunque tengas activado &quot;Mostrar solo mis exámenes&quot;">🏭 Incluido de BIOsoft</span>' : "") +
        (e.origen === "excel" ? ' <span class="badge badge-preliminar" title="Este examen llegó de la última plantilla de Excel que subiste">📊 Excel</span>' : "") +
        (e.veterinario ? ' <span class="badge badge-preliminar" title="Solo se ofrece en Nueva Orden cuando el paciente es un animal">🐾 Veterinario</span>' : "") + "</td>" +
        '<td><div class="flex gap-2 wrap"><button class="btn btn-outline btn-sm" data-editexam="' + e.id + '">' + U.icon("edit") + " Editar</button>" +
        (!e.veterinario && tenant.veterinariaHabilitada ? '<button class="btn btn-ghost btn-sm" data-duplicarvet="' + e.id + '" title="Crear una copia propia de este examen, en la sección Veterinaria, para editarle los valores de referencia según la especie">🐾 Duplicar para Veterinaria</button>' : "") +
        (propio ? '<button class="btn btn-ghost btn-sm" data-eliminarexam="' + e.id + '" title="Eliminar este examen propio">' + U.icon("trash") + "</button>" : "") +
        (!propio && personalizado ? '<button class="btn btn-ghost btn-sm" data-restablecerexam="' + e.id + '" title="Restablecer este examen a los valores originales de fábrica de BIOsoft">' + U.icon("history") + " Restablecer</button>" : "") +
        (!propio ? (
          tenant.catalogoSoloPropios
            ? (incluidoSoloPropios ? '<button class="btn btn-ghost btn-sm" data-quitarfabricasolopropios="' + e.id + '" title="Dejar de ofrecer este examen junto a tu catálogo propio">' + U.icon("eye-off") + " Quitar de mi catálogo</button>" : "")
            : (oculto ?
              '<button class="btn btn-ghost btn-sm" data-mostrarexam="' + e.id + '" title="Volver a ofrecer este examen en órdenes y cotizaciones nuevas">' + U.icon("eye") + " Mostrar</button>" :
              '<button class="btn btn-ghost btn-sm" data-ocultarexam="' + e.id + '" title="Dejar de ofrecer este examen en órdenes y cotizaciones nuevas (las órdenes ya creadas con él no se afectan)">' + U.icon("eye-off") + " No Ofrecer</button>")
        ) : "") +
        "</div></td></tr>";
    }
    build();
  };

  // "🐾 Duplicar para Veterinaria" (ver rowHtml de Catálogo): copia un
  // examen (de fábrica o propio) tal como está hoy, con todos sus
  // parámetros y valores de referencia, como un examen propio nuevo e
  // independiente en la sección "Veterinaria" — pensado para exámenes
  // casi idénticos entre humano y animal pero con rangos normales
  // distintos (ej. Cuadro Hemático de perro/gato/equino, cada uno su
  // propia copia con sus propios valores). No afecta en nada al examen
  // original. Ver C.duplicarExamenVeterinario en catalog.js.
  function abrirDuplicarVeterinario(tenant, examId, onDone) {
    var session = BIO_AUTH.getSession();
    var ex = C.examenPorId(examId) || C.examenPersonalizadoPorId(examId, tenant);
    if (!ex) return;
    var wrap = U.openModal(
      '<h3 class="modal-title">🐾 Duplicar para Veterinaria</h3>' +
      '<p class="text-muted" style="margin-top:0">Crea una copia propia de "' + U.esc(ex.nombre) + '" (con los mismos parámetros y valores de referencia de hoy) en la sección Veterinaria — ahí podrás ajustarle los valores de referencia según la especie, sin afectar en nada el examen original. Solo se ofrecerá en Nueva Orden cuando el paciente esté marcado como Animal.</p>' +
      '<div class="field"><label>Nombre del examen veterinario</label><input id="f_nombre_vet" value="' + U.esc(ex.nombre + " (Perro)") + '"/></div>' +
      '<div class="flex gap-2 justify-between" style="margin-top:16px">' +
      '<button type="button" class="btn btn-ghost" data-modal-close>Cancelar</button>' +
      '<button type="button" class="btn btn-primary" id="btn-confirmar-duplicarvet">' + U.icon("check") + " Crear Copia</button>" +
      "</div>"
    );
    wrap.querySelector("#btn-confirmar-duplicarvet").addEventListener("click", function () {
      var nombre = wrap.querySelector("#f_nombre_vet").value.trim();
      if (!nombre) { U.toast("Escribe un nombre para el examen veterinario.", "error"); return; }
      var nuevo = C.duplicarExamenVeterinario(tenant, examId, nombre);
      S.updateTenant(tenant.id, { examenesPersonalizados: tenant.examenesPersonalizados });
      S.addAudit(session.tenantId, session.nombre, session.rol, "CREATE_EXAM_VET", "catalogo", nuevo.id, 'Duplicó "' + ex.nombre + '" como examen veterinario: ' + nombre + ".");
      U.toast("Examen veterinario creado — ya puedes ajustarle los valores de referencia.", "success");
      U.closeModal(wrap);
      onDone();
    });
  }

  // -------------------------------------------------------------------
  // SUBIR EXCEL DE EXÁMENES — crea o actualiza de una sola vez varios
  // exámenes propios COMPLETOS (con sus parámetros/valores de referencia),
  // igual de "plantilla real" que ya funciona "Subir Excel de Precios" en
  // Cotizador: una fila por PARÁMETRO, agrupadas por "Código Examen" (el
  // identificador que decide el propio laboratorio — es lo que permite que
  // volver a subir el archivo con una fila corregida actualice el examen
  // que ya existía en vez de crear uno repetido). Nunca toca el catálogo
  // de fábrica de BIOsoft: solo agrega/actualiza exámenes PROPIOS del
  // laboratorio, que quedan marcados con la insignia "📊 Excel" (ver
  // rowHtml más arriba) para distinguirlos de un examen propio creado a
  // mano o del catálogo de fábrica, sin dejar de aparecer junto a ellos.
  // -------------------------------------------------------------------
  function descargarPlantillaExcelExamenes(tenant) {
    var seccionEjemplo = C.seccionesEfectivas(tenant)[0] ? C.seccionesEfectivas(tenant)[0].nombre : "Química Sanguínea";
    var filas = [
      { "Código Examen": "MIEXAMEN1", "Nombre del Examen": "Mi Examen de Ejemplo", "Sección": seccionEjemplo, "CUPS": "", "Método": "", "Tipo de Muestra": "", "Tubo": "Tapa Roja (Seco / Sin anticoagulante)", "Parámetro": "Resultado Numérico", "Tipo de Parámetro": "Numérico", "Unidad": "mg/dL", "Mínimo": 0, "Máximo": 10, "Opciones (separadas por coma)": "", "Valor Normal": "", "Texto de Referencia": "" },
      { "Código Examen": "MIEXAMEN1", "Nombre del Examen": "", "Sección": "", "CUPS": "", "Método": "", "Tipo de Muestra": "", "Tubo": "", "Parámetro": "Resultado Cualitativo", "Tipo de Parámetro": "Lista", "Unidad": "", "Mínimo": "", "Máximo": "", "Opciones (separadas por coma)": "Negativo,Positivo", "Valor Normal": "Negativo", "Texto de Referencia": "" },
      { "Código Examen": "MIEXAMEN1", "Nombre del Examen": "", "Sección": "", "CUPS": "", "Método": "", "Tipo de Muestra": "", "Tubo": "", "Parámetro": "Observaciones", "Tipo de Parámetro": "Texto", "Unidad": "", "Mínimo": "", "Máximo": "", "Opciones (separadas por coma)": "", "Valor Normal": "", "Texto de Referencia": "" }
    ];
    var ws = XLSX.utils.json_to_sheet(filas);
    var wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Examenes");
    XLSX.writeFile(wb, "Plantilla_Examenes_BIOsoft.xlsx");
  }

  function codigoParametroDesdeNombre(nombre, usados) {
    var base = U.normalizar(nombre || "").toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 20) || "PARAM";
    var codigo = base, n = 2;
    while (usados[codigo]) { codigo = base + "_" + n; n++; }
    usados[codigo] = true;
    return codigo;
  }

  // Igual idea que codigoParametroDesdeNombre(), pero para el "Código
  // Examen" (codigoExcel) de un examen propio nuevo creado desde una lista
  // de precios simple (ver abrirConfirmarListaSimple) — así, si el mismo
  // nombre aparece dos veces en el archivo, el segundo no pisa al primero.
  function codigoExamenDesdeNombre(nombre, usados) {
    var base = "EXCEL_" + (U.normalizar(nombre || "").toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40) || "EXAMEN");
    var codigo = base, n = 2;
    while (usados[codigo]) { codigo = base + "_" + n; n++; }
    usados[codigo] = true;
    return codigo;
  }

  function resolverSeccionPorNombre(tenant, nombre) {
    var n = U.normalizar(nombre || "");
    return C.seccionesEfectivas(tenant).filter(function (s) { return U.normalizar(s.nombre) === n; })[0] || null;
  }
  function resolverTuboPorNombre(nombre) {
    var n = U.normalizar(nombre || "");
    if (!n) return "seco";
    var key = Object.keys(C.TUBOS).filter(function (k) { return U.normalizar(C.TUBOS[k].nombre) === n; })[0];
    return key || "seco";
  }

  // Arma el parámetro de ESTA fila según "Tipo de Parámetro" — devuelve
  // null (y deja el motivo en fila.errorParametro) si la fila no trae lo
  // mínimo indispensable para su tipo, en vez de adivinar un valor.
  function parametroDesdeFila(fila, usados) {
    var nombreParam = String(fila["Parámetro"] || "").trim();
    if (!nombreParam) return null;
    var tipo = U.normalizar(String(fila["Tipo de Parámetro"] || "")).toLowerCase();
    var codigo = codigoParametroDesdeNombre(nombreParam, usados);
    var refText = String(fila["Texto de Referencia"] || "").trim() || undefined;
    if (tipo.indexOf("numeric") === 0 || tipo === "numero" || tipo === "numérico") {
      var min = parseFloat(fila["Mínimo"]), max = parseFloat(fila["Máximo"]);
      if (isNaN(min) || isNaN(max)) { fila._error = 'El parámetro "' + nombreParam + '" es Numérico pero le falta Mínimo o Máximo válido.'; return null; }
      return C.num(codigo, nombreParam, String(fila["Unidad"] || "").trim(), min, max, refText);
    }
    if (tipo === "lista" || tipo === "cualitativo") {
      var opciones = String(fila["Opciones (separadas por coma)"] || "").split(",").map(function (o) { return o.trim(); }).filter(Boolean);
      if (opciones.length < 2) { fila._error = 'El parámetro "' + nombreParam + '" es Lista pero necesita al menos 2 Opciones separadas por coma.'; return null; }
      var normal = String(fila["Valor Normal"] || "").trim() || opciones[0];
      if (opciones.indexOf(normal) === -1) opciones.unshift(normal);
      return C.cual(codigo, nombreParam, opciones, normal, refText);
    }
    // "Texto" (o cualquier otro valor no reconocido): campo de texto libre,
    // nunca rechaza la fila — siempre hay algo razonable que hacer con ella.
    return C.texto(codigo, nombreParam, refText || "");
  }

  function subirExcelExamenes(e, tenant, onDone) {
    var file = e.target.files[0];
    e.target.value = ""; // permite volver a elegir el MISMO archivo dos veces seguidas
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function (ev) {
      try {
        var wb = XLSX.read(new Uint8Array(ev.target.result), { type: "array" });
        var filasTodas = [];
        wb.SheetNames.forEach(function (nombreHoja) {
          filasTodas = filasTodas.concat(XLSX.utils.sheet_to_json(wb.Sheets[nombreHoja], { defval: "" }));
        });
        if (!filasTodas.length) { U.toast("El archivo no tiene filas — verifica que tenga la columna \"Código Examen\" con datos debajo.", "error"); return; }

        var porCodigo = {};
        var ordenCodigos = [];
        filasTodas.forEach(function (fila) {
          var codigo = String(fila["Código Examen"] || "").trim();
          if (!codigo) return;
          if (!porCodigo[codigo]) { porCodigo[codigo] = []; ordenCodigos.push(codigo); }
          porCodigo[codigo].push(fila);
        });
        if (!ordenCodigos.length) { U.toast("No encontramos ninguna fila con \"Código Examen\" diligenciado.", "error"); return; }

        var grupos = [], invalidos = [];
        ordenCodigos.forEach(function (codigo) {
          var filas = porCodigo[codigo];
          var primero = function (campo) {
            for (var i = 0; i < filas.length; i++) { var v = String(filas[i][campo] || "").trim(); if (v) return v; }
            return "";
          };
          var nombre = primero("Nombre del Examen");
          var nombreSeccion = primero("Sección");
          var seccion = resolverSeccionPorNombre(tenant, nombreSeccion);
          var errores = [];
          if (!nombre) errores.push("falta el Nombre del Examen");
          if (!nombreSeccion) errores.push("falta la Sección");
          else if (!seccion) errores.push('la Sección "' + nombreSeccion + '" no existe en tu catálogo (revisa que esté escrita igual, o créala primero con "Nueva Categoría")');
          var usadosCodigos = {};
          var parametros = filas.map(function (fila) { return parametroDesdeFila(fila, usadosCodigos); }).filter(Boolean);
          var paramsConError = filas.map(function (f) { return f._error; }).filter(Boolean);
          errores = errores.concat(paramsConError);
          if (!parametros.length && !paramsConError.length) errores.push("no tiene ningún parámetro válido");
          if (errores.length) { invalidos.push({ codigo: codigo, nombre: nombre || codigo, errores: errores }); return; }
          var existente = (tenant.examenesPersonalizados || []).filter(function (x) { return (x.codigoExcel || "").trim().toUpperCase() === codigo.toUpperCase(); })[0];
          // Si esta fila va a crear un examen NUEVO (no actualiza uno que
          // ya subiste por Excel antes) y su nombre coincide con uno que
          // ya existe — de BIOsoft o propio — se marca para avisar en la
          // pantalla de confirmación: sin este aviso, el laboratorio
          // termina con dos exámenes distintos para lo mismo (ej. su
          // propio "Colesterol Total" junto al que BIOsoft ya trae), y si
          // alguna orden llega a incluir ambos por error, ese examen sale
          // impreso DOS VECES en el informe de resultados.
          var duplicados = !existente ? C.examenesConMismoNombre(tenant, nombre) : [];
          grupos.push({
            codigoExcel: codigo, nombre: nombre, seccion: seccion.id, cups: primero("CUPS"), metodo: primero("Método"),
            muestra: primero("Tipo de Muestra"), tubo: resolverTuboPorNombre(primero("Tubo")), parametros: parametros,
            esNuevo: !existente, nombreAnterior: existente ? existente.nombre : "", duplicados: duplicados
          });
        });

        if (!grupos.length) {
          U.toast("Ningún examen del archivo se pudo procesar — revisa: " + invalidos.map(function (i) { return i.codigo + " (" + i.errores[0] + ")"; }).join("; ") + ".", "error");
          return;
        }
        abrirConfirmarExamenesExcel(tenant, grupos, invalidos, onDone);
      } catch (err) {
        U.toast("No se pudo leer el archivo: " + err.message, "error");
      }
    };
    reader.readAsArrayBuffer(file);
  }

  function abrirConfirmarExamenesExcel(tenant, grupos, invalidos, onDone) {
    var session = BIO_AUTH.getSession();
    var conDuplicados = grupos.filter(function (g) { return g.duplicados && g.duplicados.length; });
    var wrap = U.openModal(
      '<h3 class="modal-title">Confirmar exámenes del Excel (' + grupos.length + ')</h3>' +
      '<p class="text-muted" style="margin-top:0">Cada uno se creará como examen propio nuevo, o — si el "Código Examen" ya coincide con uno que subiste antes — ACTUALIZARÁ sus parámetros por completo con lo que traiga esta fila (lo que ya no esté en el archivo, deja de estar en el examen).' +
      (invalidos.length ? " <b>" + invalidos.length + " fila(s) con problemas no se pudieron incluir</b> (se listan abajo)." : "") + "</p>" +
      (conDuplicados.length
        ? '<div style="background:#fef3c7;border:1px solid #fbbf24;border-radius:10px;padding:10px 14px;margin-bottom:10px;font-size:12.5px;color:#78350f">⚠️ <b>' + conDuplicados.length + " examen(es) de este archivo tienen el mismo nombre que uno que ya existe</b> en tu catálogo (marcados abajo) — si los creas de todas formas, vas a tener dos exámenes distintos para lo mismo, y una orden que por error incluya ambos lo mostraría <b>duplicado</b> en el informe de resultados. Revisa si realmente necesitas uno nuevo o si ibas a actualizar el que ya existe (desmárcalo aquí y edítalo desde el Catálogo)." + "</div>"
        : "") +
      '<div class="flex gap-2" style="margin-bottom:8px"><button type="button" class="btn btn-ghost btn-sm" id="exex-marcar-todos">Marcar todos</button><button type="button" class="btn btn-ghost btn-sm" id="exex-desmarcar-todos">Desmarcar todos</button></div>' +
      '<div class="table-wrap" style="max-height:400px;overflow-y:auto"><table><thead><tr><th></th><th>Código</th><th>Nombre</th><th>Sección</th><th># Parámetros</th><th>Estado</th></tr></thead><tbody>' +
      grupos.map(function (g) {
        return "<tr><td><input type='checkbox' data-exex-match='" + g.codigoExcel + "' checked/></td>" +
          "<td><code>" + U.esc(g.codigoExcel) + "</code></td><td>" + U.esc(g.nombre) + "</td><td>" + C.seccionNombre(g.seccion, tenant) + "</td><td>" + g.parametros.length + "</td>" +
          "<td>" + (g.esNuevo ? '<span class="badge badge-validado">Nuevo</span>' : '<span class="badge badge-preliminar">Actualiza "' + U.esc(g.nombreAnterior) + '"</span>') +
          (g.duplicados && g.duplicados.length ? ' <span class="badge badge-pendiente" title="Ya existe un examen con este nombre en: ' + U.esc(g.duplicados.map(function (d) { return C.seccionNombre(d.seccion, tenant); }).join(", ")) + '">⚠️ Nombre repetido</span>' : "") +
          "</td></tr>";
      }).join("") + "</tbody></table></div>" +
      (invalidos.length
        ? '<p class="text-muted" style="margin:10px 0 0;font-size:12.5px"><b>No incluidos:</b></p><ul style="margin:4px 0 0;padding-left:18px;font-size:12.5px;color:var(--text-muted)">' +
          invalidos.map(function (i) { return "<li>" + U.esc(i.codigo) + (i.nombre && i.nombre !== i.codigo ? " (" + U.esc(i.nombre) + ")" : "") + ": " + U.esc(i.errores.join("; ")) + "</li>"; }).join("") + "</ul>"
        : "") +
      '<div class="flex gap-2 justify-between" style="margin-top:14px"><button class="btn btn-ghost" data-modal-close>Cancelar</button><button class="btn btn-primary" id="exex-aplicar">' + U.icon("check") + " Aplicar exámenes marcados</button></div>"
    );
    wrap.querySelector("#exex-marcar-todos").addEventListener("click", function () {
      wrap.querySelectorAll("[data-exex-match]").forEach(function (c) { c.checked = true; });
    });
    wrap.querySelector("#exex-desmarcar-todos").addEventListener("click", function () {
      wrap.querySelectorAll("[data-exex-match]").forEach(function (c) { c.checked = false; });
    });
    wrap.querySelector("#exex-aplicar").addEventListener("click", function () {
      var marcados = Array.prototype.slice.call(wrap.querySelectorAll("[data-exex-match]:checked")).map(function (c) { return c.dataset.exexMatch; });
      var elegidos = grupos.filter(function (g) { return marcados.indexOf(g.codigoExcel) !== -1; });
      if (!elegidos.length) { U.toast("No marcaste ningún examen para aplicar.", "error"); return; }
      // Si este laboratorio NUNCA había subido un Excel de exámenes antes
      // (y no había tocado el interruptor a mano), se activa solo "Mostrar
      // solo mis exámenes" — sin esto, el catálogo de fábrica se seguía
      // mezclando con lo recién subido en órdenes, cotizaciones y en esta
      // misma pantalla, justo la confusión que el interruptor existe para
      // evitar, y nadie se acordaba de activarlo aparte. Subidas
      // posteriores (actualizaciones) no lo vuelven a forzar, para
      // respetar si el laboratorio ya lo había apagado a propósito.
      var esPrimerExcel = !tenant.catalogoSoloPropios && !(tenant.examenesPersonalizados || []).some(function (e) { return e.origen === "excel"; });
      var resumen = C.bulkUpsertExamenesPersonalizadosCompletos(tenant, elegidos);
      var cambios = { examenesPersonalizados: tenant.examenesPersonalizados };
      if (esPrimerExcel) { tenant.catalogoSoloPropios = true; cambios.catalogoSoloPropios = true; }
      S.updateTenant(tenant.id, cambios);
      S.addAudit(session.tenantId, session.nombre, session.rol, "IMPORT_EXAMS_EXCEL", "catalogo", tenant.id,
        "Subió un Excel de exámenes: " + resumen.creados + " examen(es) propio(s) nuevo(s) y " + resumen.actualizados + " actualizado(s)." +
        (esPrimerExcel ? " Se activó automáticamente \"Mostrar solo mis exámenes\"." : ""));
      U.toast(resumen.creados + " examen(es) nuevo(s) y " + resumen.actualizados + " actualizado(s)." +
        (esPrimerExcel ? " Como es tu primer Excel, activamos \"Mostrar solo mis exámenes\" para que tu catálogo quede limpio — puedes volver a mostrar también el de fábrica cuando quieras con el botón de arriba." : ""),
        "success");
      U.closeModal(wrap);
      onDone();
    });
  }

  function abrirCrearCategoria(tenant, onDone) {
    var session = BIO_AUTH.getSession();
    var wrap = U.openModal(
      '<h3 class="modal-title">Nueva Categoría</h3>' +
      '<p class="text-muted" style="margin-top:0">Crea una categoría propia para agrupar exámenes que no encajan en las secciones del catálogo (Hematología, Química Sanguínea, etc.). Queda disponible de inmediato para asignar exámenes, órdenes, usuarios e informes, igual que las demás.</p>' +
      '<form id="categoria-form">' +
      F.inp("nombre", "Nombre de la Categoría", "", true) +
      '<div class="flex gap-2 justify-between" style="margin-top:6px"><button type="button" class="btn btn-ghost" data-modal-close>Cancelar</button><button type="submit" class="btn btn-primary">' + U.icon("check") + " Crear Categoría</button></div>" +
      "</form>"
    );
    wrap.querySelector("#categoria-form").addEventListener("submit", function (e) {
      e.preventDefault();
      var nombre = wrap.querySelector("#f_nombre").value.trim();
      if (!nombre) { U.toast("Ponle un nombre a la categoría.", "error"); return; }
      var yaExiste = C.seccionesEfectivas(tenant).some(function (s) { return U.normalizar(s.nombre) === U.normalizar(nombre); });
      if (yaExiste) { U.toast("Ya existe una categoría con ese nombre.", "error"); return; }
      var nueva = C.crearSeccionPersonalizada(tenant, nombre);
      S.updateTenant(tenant.id, { seccionesPersonalizadas: tenant.seccionesPersonalizadas });
      S.addAudit(session.tenantId, session.nombre, session.rol, "CREATE_SECTION", "catalogo", nueva.id, 'Agregó la categoría propia "' + nombre + '" al catálogo del laboratorio.');
      U.toast("Categoría creada. Ya puedes agregarle exámenes.", "success");
      U.closeModal(wrap);
      onDone();
    });
  }

  // El catálogo de tubos/envases (C.TUBOS) trae los más comunes, pero hay
  // envases/kits de toma muy especializados y específicos de cada
  // laboratorio (kits comerciales de VPH, urotainers de una marca puntual,
  // etc.) que sería imposible enumerar todos de fábrica. En vez de eso, el
  // selector de "Tubo de Recolección" siempre trae una última opción "Otro"
  // que revela un campo de texto libre — lo que se escriba ahí se guarda
  // TAL CUAL como el tubo del examen (C.tuboInfo() ya sabe mostrar
  // cualquier texto que no esté en su catálogo, con un color neutro), así
  // que el sticker de la muestra y la pantalla de resultados lo muestran
  // igual de bien sin necesitar ningún otro ajuste.
  var TUBO_OTRO = "__otro__";
  function tuboSelectHtml(idBase, label, valorActual) {
    var esConocido = !!C.TUBOS[valorActual];
    var esCustom = !!valorActual && !esConocido;
    return F.sel(idBase, label, Object.keys(C.TUBOS).map(function (k) {
      return "<option value='" + k + "' " + (k === valorActual ? "selected" : "") + ">" + C.TUBOS[k].nombre + "</option>";
    }).join("") + "<option value='" + TUBO_OTRO + "' " + (esCustom ? "selected" : "") + ">Otro (escribir el envase/kit especializado)…</option>") +
      '<div class="field" data-tubo-otro-box="' + idBase + '" style="margin-top:6px' + (esCustom ? "" : ";display:none") + '"><label>Nombre del envase/kit especializado</label>' +
      '<input type="text" id="f_' + idBase + '_otro" placeholder="Ej: Kit VPH Cobas, Urotainer, Hisopo Viral…" value="' + (esCustom ? U.esc(valorActual) : "") + '"/></div>';
  }
  function wireTuboSelect(wrap, idBase) {
    var sel = wrap.querySelector("#f_" + idBase);
    var box = wrap.querySelector('[data-tubo-otro-box="' + idBase + '"]');
    if (!sel || !box) return;
    sel.addEventListener("change", function () { box.style.display = sel.value === TUBO_OTRO ? "" : "none"; });
  }
  function leerTuboSeleccionado(wrap, idBase) {
    var sel = wrap.querySelector("#f_" + idBase);
    if (!sel) return "";
    if (sel.value !== TUBO_OTRO) return sel.value;
    var input = wrap.querySelector("#f_" + idBase + "_otro");
    return input ? input.value.trim() : "";
  }

  function abrirCrearExamen(tenant, onDone) {
    var session = BIO_AUTH.getSession();
    var wrap = U.openModal(
      '<h3 class="modal-title">Agregar Examen Nuevo</h3>' +
      '<p class="text-muted" style="margin-top:0">Crea un examen que tu laboratorio procesa y que el catálogo de BIOsoft no trae. Después de guardarlo podrás agregarle todos los parámetros y valores de referencia que necesites.</p>' +
      '<form id="nuevo-examen-form"><div class="form-grid">' +
      F.inp("nombre", "Nombre del Examen", "", true) +
      F.sel("seccion", "Sección", C.seccionesEfectivas(tenant).map(function (s) { return "<option value='" + s.id + "'>" + s.nombre + "</option>"; }).join("")) +
      F.inp("cups", "Código CUPS (opcional)", "") +
      F.sel("nivel", "Nivel de Complejidad", [1, 2].map(function (n) { return "<option value='" + n + "'>Nivel " + n + "</option>"; }).join("")) +
      F.inp("muestra", "Tipo de Muestra (opcional)", "") +
      F.inp("metodo", "Método / Técnica (opcional, ej: ELISA, Electroquimioluminiscencia)", "") +
      tuboSelectHtml("tubo", "Tubo de Recolección", "") +
      "</div>" +
      '<div class="flex gap-2 justify-between" style="margin-top:6px"><button type="button" class="btn btn-ghost" data-modal-close>Cancelar</button><button type="submit" class="btn btn-primary">' + U.icon("check") + " Crear y Agregar Parámetros</button></div>" +
      "</form>"
    );
    wireTuboSelect(wrap, "tubo");
    wrap.querySelector("#nuevo-examen-form").addEventListener("submit", function (e) {
      e.preventDefault();
      var g = function (id) { return wrap.querySelector("#f_" + id).value.trim(); };
      var nombre = g("nombre");
      if (!nombre) { U.toast("Ponle un nombre al examen.", "error"); return; }
      // Avisa ANTES de crear un examen con el mismo nombre que uno que ya
      // existe (de BIOsoft o propio) — sin esto, el laboratorio termina
      // con dos exámenes distintos para lo mismo, y si alguna orden llega
      // a incluir ambos por error, ese examen sale impreso DOS VECES en el
      // informe de resultados (bug real reportado por un laboratorio).
      var duplicados = C.examenesConMismoNombre(tenant, nombre);
      if (duplicados.length && !confirm('Ya existe ' + (duplicados.length > 1 ? "más de un examen llamado" : "un examen llamado") + ' "' + nombre + '" en tu catálogo (' +
          duplicados.map(function (d) { return C.seccionNombre(d.seccion, tenant); }).join(", ") + '). Si creas otro con el mismo nombre, vas a tener dos exámenes separados para lo mismo, y podrían aparecer DUPLICADOS en un informe si una orden llega a incluir ambos. ¿Seguro quieres crear uno nuevo? (Si solo querías cambiarle el método o la sección al que ya existe, cancela y edítalo desde la lista del catálogo.)')) {
        return;
      }
      var nuevo = C.crearExamenPersonalizado(tenant, {
        nombre: nombre, seccion: g("seccion"), cups: g("cups"), nivel: parseInt(g("nivel"), 10) || 1,
        muestra: g("muestra"), metodo: g("metodo"), tubo: leerTuboSeleccionado(wrap, "tubo")
      });
      S.updateTenant(tenant.id, { examenesPersonalizados: tenant.examenesPersonalizados });
      S.addAudit(session.tenantId, session.nombre, session.rol, "CREATE_EXAM", "catalogo", nuevo.id, 'Agregó el examen propio "' + nombre + '" al catálogo del laboratorio.');
      U.toast("Examen creado. Ahora agrega sus parámetros.", "success");
      U.closeModal(wrap);
      openExamEditor(nuevo.id, onDone);
    });
  }

  // Mismos catálogos de microorganismos que ya usan los exámenes de
  // microbiología de fábrica (Urocultivo, Coprocultivo, etc. — ver
  // germenesEfectivos()/texto() en catalog.js), ahora elegibles también
  // para un campo de "Texto libre" que el laboratorio cree por su cuenta
  // (caso real pedido: "si creó un urocultivo o prueba nueva pueda
  // ajustarla y que salga el listado de bacterias") — así un examen de
  // microbiología 100% propio obtiene exactamente la misma selección
  // rápida de gérmenes, sin depender de que BIOsoft ya lo traiga de
  // fábrica.
  var TIPOS_SUGERENCIAS_GERMENES = [
    { id: "urocultivo", label: "Urocultivo (orina)" },
    { id: "hemocultivo", label: "Hemocultivo (sangre)" },
    { id: "respiratorio", label: "Respiratorio (esputo)" },
    { id: "faringeo", label: "Faríngeo" },
    { id: "otico", label: "Ótico" },
    { id: "piel_heridas", label: "Piel / Heridas" },
    { id: "vaginal", label: "Vaginal (secreción)" },
    { id: "coprocultivo", label: "Coprocultivo (heces)" }
  ];
  function sugerenciasGermenesSelectHtml(valorActual) {
    return '<div class="field"><label>🧫 Sugerencias de microorganismos (opcional)</label><select data-sugerencias>' +
      '<option value="">— Ninguna —</option>' +
      TIPOS_SUGERENCIAS_GERMENES.map(function (t) { return '<option value="' + t.id + '" ' + (t.id === valorActual ? "selected" : "") + ">" + t.label + "</option>"; }).join("") +
      "</select></div>" +
      '<p class="text-muted" style="margin:4px 0 0;font-size:11.5px">Si este campo es para anotar el germen aislado de un cultivo (ej. tu propio Urocultivo o Coprocultivo), elige aquí el tipo de muestra — al capturar el resultado aparecerán los mismos botones rápidos de microorganismos (puedes elegir varios) que ya usan los exámenes de microbiología de BIOsoft.</p>';
  }

  // Encuentra la definición "de origen" de un parámetro: la del catálogo
  // global si es un campo de fábrica, o la definición con la que se creó si
  // es un campo personalizado (para poder compararla y ofrecer
  // "Restablecer" también en los campos que el laboratorio agregó).
  function origenDeCampo(exCat, custom, codigo) {
    var deFabrica = exCat.parametros.filter(function (x) { return x.codigo === codigo; })[0];
    if (deFabrica) return deFabrica;
    return (custom.personalizados || []).filter(function (x) { return x.codigo === codigo; })[0];
  }

  function openExamEditor(examId, onDone) {
    var session = BIO_AUTH.getSession();
    var tenant = S.getTenant(session.tenantId);
    var propio = C.esExamenPropio(examId, tenant);
    var exCat = C.examenPorId(examId) || C.examenPersonalizadoPorId(examId, tenant);
    // Un examen propio guardado sin ningún parámetro (se creó y se cerró
    // este mismo editor antes de agregarle campos) no debe impedir volver a
    // abrirlo para completarlo — se normaliza aquí en vez de romper.
    if (exCat && !Array.isArray(exCat.parametros)) exCat = Object.assign({}, exCat, { parametros: [] });
    var efectivo = C.examenEfectivo(examId, tenant);
    var custom = (tenant.examCustom && tenant.examCustom[examId]) || {};
    var ocultos = (custom.ocultos || []).map(function (codigo) {
      var deFabrica = exCat.parametros.filter(function (p) { return p.codigo === codigo; })[0];
      return deFabrica ? { codigo: codigo, nombre: deFabrica.nombre } : null;
    }).filter(Boolean);

    function reabrir() { U.closeModal(wrap); onDone(); openExamEditor(examId, onDone); }

    function paramRow(p, idx, total) {
      var esDeFabrica = exCat.parametros.some(function (x) { return x.codigo === p.codigo; });
      var base = origenDeCampo(exCat, custom, p.codigo);
      var moverHtml = '<div class="flex gap-1">' +
        '<button type="button" class="btn btn-ghost btn-sm" data-mover-campo="' + p.codigo + '" data-dir="-1" ' + (idx === 0 ? "disabled" : "") + ' title="Subir">▲</button>' +
        '<button type="button" class="btn btn-ghost btn-sm" data-mover-campo="' + p.codigo + '" data-dir="1" ' + (idx === total - 1 ? "disabled" : "") + ' title="Bajar">▼</button>' +
        "</div>";
      var quitarHtml = '<button type="button" class="btn btn-ghost btn-sm" data-quitar-campo="' + p.codigo + '">' + (esDeFabrica ? "Quitar" : "Eliminar") + "</button>";
      var codigoHtml = ' <code style="background:var(--surface-2);border:1px solid var(--border);border-radius:4px;padding:1px 5px;font-size:10px;color:var(--text-muted);font-family:monospace" title="Código de este parámetro — úsalo en fórmulas de Valor Calculado">' + U.esc(p.codigo) + "</code>";
      // El NOMBRE del parámetro se puede renombrar aquí mismo (ej. que en
      // vez de "Glucosa" simplemente diga "Resultado") sin tocar su código
      // interno — ese código es justo el que usan los equipos conectados
      // (ver Configuración → Equipos Conectados / el middleware) para saber
      // dónde va cada resultado que llega automáticamente. Antes, para
      // lograr ese mismo cambio de nombre, había que OCULTAR el campo de
      // fábrica y agregar uno personalizado con un código nuevo — lo que
      // rompía en silencio cualquier equipo que ya estuviera mandando
      // resultados a ese código de fábrica (bug real reportado: un cliente
      // ocultó "Glucosa" y agregó "Resultado" aparte, y el Mindray dejó de
      // poder guardar la glicemia porque ya no encontraba el código GLU
      // activo en el examen).
      // Grupo/Subsección (opcional): el mismo campo que ya se podía elegir
      // al "Agregar Campo Personalizado" (y el que arman de un solo clic
      // las plantillas profesionales de Coprológico/Uroanálisis), ahora
      // disponible para CUALQUIER parámetro de CUALQUIER examen — un
      // laboratorio puede organizar un examen propio con muchos campos (o
      // reorganizar uno de fábrica) en sus propias subsecciones, sin
      // depender de que exista un botón de plantilla para ese examen en
      // particular. Dos parámetros consecutivos con el mismo texto (sin
      // importar mayúsculas/espacios) quedan bajo un solo encabezado — ver
      // filasConGruposHtml más abajo, y wireSugerencias/pdf.js para cómo se
      // ve en la captura y en el informe.
      var grupoHtml = '<div style="margin-top:4px"><input type="text" data-pgrupo value="' + U.esc(p.grupo || "") + '" placeholder="Grupo/Subsección (opcional)" style="width:100%;max-width:230px;font-size:10.5px;padding:3px 6px;border:1px solid var(--border);border-radius:4px;background:var(--surface-2);color:var(--text-muted)"/></div>';
      var nombreHtml = '<input type="text" data-pnombre="' + p.codigo + '" value="' + U.esc(p.nombre) + '" style="font-weight:600;border:none;background:transparent;padding:2px 0;width:100%;color:inherit;font-size:inherit"/>' + codigoHtml + (esDeFabrica ? "" : ' <span class="badge badge-preliminar" style="font-size:9px">Personalizado</span>') + grupoHtml;

      if (p.tipo === "numerico") {
        var overNum = base && (p.min !== base.min || p.max !== base.max || p.refText !== base.refText || p.nombre !== base.nombre || (p.unidad || "") !== (base.unidad || ""));
        var conBandas = C.tieneBandas(tenant, examId, p.codigo);
        var bandasHtml = '<button type="button" class="btn btn-ghost btn-sm" data-bandas="' + p.codigo + '" title="Definir rangos distintos por género y/o edad">🚻 ' + (conBandas ? "Rangos (activo)" : "Por género/edad") + "</button>";
        var conRangos = C.tieneRangosInterpretacion(tenant, examId, p.codigo);
        var rangosHtml = '<button type="button" class="btn btn-ghost btn-sm" data-rangos="' + p.codigo + '" title="Definir varios tramos de valor con su propia interpretación (ej. Normal / Prediabetes / Diabetes)">📊 ' + (conRangos ? "Interpretación (activa)" : "Rangos de Interpretación") + "</button>";
        var calculadoHtml = '<button type="button" class="btn btn-ghost btn-sm" data-calculado="' + p.codigo + '" title="Calcularlo automáticamente a partir de otros parámetros, en vez de digitarlo a mano">🧮 ' + (p.calculado ? "Calculado (activo)" : "Valor Calculado") + "</button>";
        // Para un parámetro que casi no cambia de un paciente a otro (ej.
        // el ISI o el Control de un reactivo, que dependen del LOTE y no
        // del paciente) — se precarga solo al capturar un resultado nuevo
        // (ver renderCapturaNormal en views-results.js), para no tener que
        // escribirlo cada vez; se puede corregir ahí mismo sin problema si
        // cambia de lote. No tiene sentido junto con "Valor Calculado"
        // (ese ya se llena solo con una fórmula), así que no se ofrece ahí.
        var valorEstandarHtml = p.calculado ? "" : '<button type="button" class="btn btn-ghost btn-sm" data-valorestandar="' + p.codigo + '" title="Precargar un valor por defecto al capturar un resultado nuevo — útil para un valor que casi no cambia entre un paciente y otro (ej. ISI o Control del reactivo)">⭐ ' + (p.valorEstandar != null && p.valorEstandar !== "" ? "Estándar: " + p.valorEstandar : "Valor Estándar") + "</button>";
        // Un parámetro puede tener su valor mínimo/máximo guardado (para
        // calcular Normal/Alto/Bajo) sin que por eso el informe TENGA que
        // mostrarle al paciente la columna "Valor de Referencia" para
        // ESE parámetro puntual — a diferencia de la casilla general en
        // Configuración → Diseño del Reporte (que oculta la columna
        // entera para todos los parámetros), esta es por parámetro.
        var ocultarRefHtml = '<label class="checkbox-row" style="margin:4px 0 0;font-size:10.5px;font-weight:400"><input type="checkbox" data-ocultarref ' + (p.ocultarEnInforme ? "checked" : "") + '/> No mostrar en el informe</label>';
        // Igual que "No mostrar en el informe" para el Valor de
        // Referencia, pero para la columna "Interpretación": hay pruebas
        // (ej. una prueba de embarazo cualitativa donde "Negativo" es lo
        // esperado, pero el sistema la marca ANORMAL por no coincidir con
        // el valor "normal" configurado) donde el laboratorio prefiere que
        // el paciente no vea esa palabra en su informe, sin tener que
        // ocultar la columna completa para todos los demás parámetros.
        var ocultarInterpHtml = '<label class="checkbox-row" style="margin:2px 0 0;font-size:10.5px;font-weight:400"><input type="checkbox" data-ocultarinterp ' + (p.ocultarInterpretacionEnInforme ? "checked" : "") + '/> No mostrar la interpretación en el informe</label>';
        // A diferencia de las dos casillas de arriba (que solo ocultan UNA
        // columna puntual, pero la fila del parámetro sigue saliendo), esta
        // quita la fila COMPLETA del informe — pensada para un parámetro
        // puramente auxiliar que solo sirve para un Valor Calculado de otro
        // parámetro (ej. el Control o el ISI de un Tiempo de Protrombina,
        // que el paciente no necesita ver, solo sirven para calcular el
        // I.N.R.) — el valor se sigue capturando y usando en la fórmula con
        // normalidad, solo deja de imprimirse.
        var ocultarFilaHtml = '<label class="checkbox-row" style="margin:6px 0 0;font-size:10.5px;font-weight:400;color:var(--text-muted)"><input type="checkbox" data-ocultarfila ' + (p.ocultarFilaEnInforme ? "checked" : "") + '/> No incluir esta fila en el informe (solo sirve para el cálculo)</label>';
        return '<tr data-prow="' + p.codigo + '">' +
          "<td>" + moverHtml + "</td>" +
          "<td>" + nombreHtml + '<div class="flex gap-1" style="align-items:center;margin-top:3px">' +
          '<input type="text" data-punidad value="' + U.esc(p.unidad || "") + '" placeholder="Unidad (ej: mg/dL)" style="width:100px;font-size:11px;padding:2px 5px;border:1px solid var(--border);border-radius:4px;background:var(--surface-2);color:var(--text-muted)"/>' +
          (p.calculado ? ' <span style="font-size:11px" title="' + U.esc(p.formula || "") + '">🧮 Calculado</span>' : "") +
          "</div>" + ocultarFilaHtml + "</td>" +
          '<td><input type="number" step="any" data-min value="' + p.min + '" style="width:90px" title="' + (conRangos ? "Se usa solo si un resultado no cae en ninguno de los rangos de interpretación" : "") + '"/></td>' +
          '<td><input type="number" step="any" data-max value="' + p.max + '" style="width:90px" title="' + (conRangos ? "Se usa solo si un resultado no cae en ninguno de los rangos de interpretación" : "") + '"/></td>' +
          '<td><input data-reftext value="' + U.esc(p.refText) + '" ' + (conRangos ? "disabled title='Se genera automáticamente a partir de los rangos de interpretación'" : "") + "/>" + ocultarRefHtml + ocultarInterpHtml + "</td>" +
          '<td class="text-muted" style="font-size:11px">' + (esDeFabrica ? "Fábrica: " + base.min + " - " + base.max + " " + (base.unidad || "") : "—") + "</td>" +
          "<td><div class='flex gap-1 wrap'>" + (overNum ? '<button type="button" class="btn btn-ghost btn-sm" data-reset="' + p.codigo + '">Restablecer</button>' : "") + bandasHtml + rangosHtml + calculadoHtml + valorEstandarHtml + quitarHtml + "</div></td></tr>";
      }
      if (p.tipo === "cualitativo" || p.tipo === "descriptivo") {
        var overCual = base && (p.normal !== base.normal || p.refText !== base.refText || p.nombre !== base.nombre ||
          (p.tipo === "cualitativo" && JSON.stringify(p.opciones || []) !== JSON.stringify(base.opciones || [])) ||
          (p.tipo === "descriptivo" && (p.sugerencias || "") !== ((base && base.sugerencias) || "")));
        var ocultarRefHtmlCual = '<label class="checkbox-row" style="margin:4px 0 0;font-size:10.5px;font-weight:400"><input type="checkbox" data-ocultarref ' + (p.ocultarEnInforme ? "checked" : "") + '/> No mostrar en el informe</label>';
        var ocultarInterpHtmlCual = p.tipo === "cualitativo" ? '<label class="checkbox-row" style="margin:2px 0 0;font-size:10.5px;font-weight:400"><input type="checkbox" data-ocultarinterp ' + (p.ocultarInterpretacionEnInforme ? "checked" : "") + '/> No mostrar la interpretación en el informe</label>' : "";
        // "Editar opciones" abre un modal aparte en vez de permitir editar la
        // lista aquí mismo (bug real reportado: para corregir, agregar o
        // quitar una opción de la lista desplegable — ej. agregar "Rojo" a
        // Color — había que ELIMINAR el campo completo y volver a crearlo
        // desde cero, perdiendo nombre, texto de referencia, etc. ya
        // configurados). Ver abrirOpcionesParametro más abajo.
        var opcionesHtml = p.tipo === "cualitativo"
          ? '<button type="button" class="btn btn-ghost btn-sm" data-opciones="' + p.codigo + '" title="Agregar, quitar o renombrar las opciones de esta lista desplegable">📋 Editar opciones</button>'
          : "";
        return '<tr data-prow="' + p.codigo + '">' +
          "<td>" + moverHtml + "</td>" +
          "<td>" + nombreHtml + "</td>" +
          '<td colspan="2">' +
          (p.tipo === "cualitativo"
            ? '<label class="text-muted" style="font-size:11px">Valor normal</label><select data-normal>' + p.opciones.map(function (o) { return "<option " + (o === p.normal ? "selected" : "") + ">" + o + "</option>"; }).join("") + "</select>"
            : '<span class="text-muted" style="font-size:11px">Campo descriptivo (sin interpretación automática)</span><div style="margin-top:6px;max-width:220px">' + sugerenciasGermenesSelectHtml(p.sugerencias) + "</div>") +
          "</td>" +
          '<td><input data-reftext value="' + U.esc(p.refText) + '"/>' + ocultarRefHtmlCual + ocultarInterpHtmlCual + "</td>" +
          '<td class="text-muted" style="font-size:11px">' + (esDeFabrica ? "Fábrica: " + U.esc(base.normal || "—") : "—") + "</td>" +
          "<td><div class='flex gap-1 wrap'>" + (overCual ? '<button type="button" class="btn btn-ghost btn-sm" data-reset="' + p.codigo + '">Restablecer</button>' : "") + opcionesHtml + quitarHtml + "</div></td></tr>";
      }
      var overNombreSolo = base && p.nombre !== base.nombre;
      var restablecerNombreHtml = overNombreSolo ? '<button type="button" class="btn btn-ghost btn-sm" data-reset="' + p.codigo + '">Restablecer</button>' : "";
      if (p.tipo === "panel") {
        var etiquetaPanel = p.panelTipo === "alergia" ? "Panel de selección — Alergia (IgE por alérgeno, Clase/Interpretación automática)" :
          p.panelTipo === "parasito" ? "Panel de selección — Parasitología (cruces + / ++ / +++ / ++++, o Negativo)" :
          "Panel de selección — Antibiograma (Sensible/Intermedio/Resistente)";
        return '<tr data-prow="' + p.codigo + '">' +
          "<td>" + moverHtml + "</td>" +
          "<td>" + nombreHtml + '</td><td colspan="3" class="text-muted">' + etiquetaPanel + "</td>" +
          "<td><div class='flex gap-1 wrap'>" + restablecerNombreHtml + quitarHtml + "</div></td></tr>";
      }
      return '<tr data-prow="' + p.codigo + '">' +
        "<td>" + moverHtml + "</td>" +
        "<td>" + nombreHtml + '</td><td colspan="3" class="text-muted">Campo de texto libre (sin valores de referencia numéricos)</td>' +
        "<td><div class='flex gap-1 wrap'>" + restablecerNombreHtml + quitarHtml + "</div></td></tr>";
    }

    // Con un examen de muchos campos organizado por grupos (ej. Parcial de
    // Orina con "Examen Físico/Químico/Microscópico", o Coprológico con sus
    // 2-3 secciones — ver aplicarPlantillaUroanalisis/Coprologico), esta
    // misma agrupación visual se repite aquí, en el editor de Valores de
    // Referencia — antes esta tabla siempre salía como una lista plana de
    // hasta 20+ filas sin ninguna división, difícil de recorrer para
    // encontrar un campo puntual. Un examen sin ningún campo agrupado (la
    // gran mayoría) se sigue viendo exactamente igual que siempre, sin
    // ninguna fila de más.
    function filasConGruposHtml(parametros) {
      var html = "";
      var grupoAnterior = null;
      parametros.forEach(function (p, idx) {
        if (p.grupo && p.grupo !== grupoAnterior) {
          html += '<tr><td colspan="7" style="background:#f6f7f9;font-weight:700;font-size:12.5px;padding:8px 10px;color:#334155">' + U.esc(p.grupo) + "</td></tr>";
        }
        grupoAnterior = p.grupo || null;
        html += paramRow(p, idx, parametros.length);
      });
      return html;
    }

    var wrap = U.openModal(
      '<h3 class="modal-title">Valores de Referencia — ' + U.esc(exCat.nombre) + '</h3>' +
      '<p class="text-muted" style="margin-top:0">' + (exCat.cups ? "CUPS " + U.esc(exCat.cups) + " — " : "") + "reordena los campos con ▲▼, quita los que no uses o agrega uno propio, tal como lo trabajas en tu laboratorio.</p>" +
      '<div class="form-grid" style="max-width:640px">' +
      '<div class="field"><label>Nombre del examen (como lo usa tu laboratorio)</label>' +
      '<input id="cat-nombre-examen" value="' + U.esc(efectivo.nombre) + '"/></div>' +
      '<div class="field"><label>Método / Técnica (opcional)</label>' +
      '<input id="cat-metodo-examen" placeholder="Ej: ELISA, Electroquimioluminiscencia…" value="' + U.esc(efectivo.metodo || "") + '"/></div>' +
      (!propio ? F.sel("cat_seccion", "Sección", C.seccionesEfectivas(tenant).map(function (s) { return "<option value='" + s.id + "' " + (s.id === efectivo.seccion ? "selected" : "") + ">" + s.nombre + "</option>"; }).join("")) : "") +
      (!propio ? tuboSelectHtml("cat_tubo", "Tubo de Recolección", efectivo.tubo) : "") +
      "</div>" +
      (efectivo.nombre !== exCat.nombre ? '<p class="text-muted" style="margin:2px 0 12px;font-size:12px">Nombre de fábrica: ' + U.esc(exCat.nombre) + ' — <button type="button" class="btn btn-ghost btn-sm" id="btn-restablecer-nombre" style="padding:2px 6px">Restablecer</button></p>' : "") +
      (!propio && efectivo.seccion !== exCat.seccion ? '<p class="text-muted" style="margin:2px 0 12px;font-size:12px">Sección de fábrica: ' + U.esc(C.seccionNombre(exCat.seccion)) + ' — <button type="button" class="btn btn-ghost btn-sm" id="btn-restablecer-seccion" style="padding:2px 6px">Restablecer</button></p>' +
        '<p class="text-muted" style="margin:2px 0 12px;font-size:11.5px">Las órdenes ya creadas con este examen no se afectan — guardan su propia sección. Solo las órdenes nuevas usarán la sección recategorizada.</p>' : "") +
      (!propio && efectivo.tubo !== exCat.tubo ? '<p class="text-muted" style="margin:2px 0 12px;font-size:12px">Tubo de fábrica: ' + U.esc(C.TUBOS[exCat.tubo] ? C.TUBOS[exCat.tubo].nombre : exCat.tubo) + ' — <button type="button" class="btn btn-ghost btn-sm" id="btn-restablecer-tubo" style="padding:2px 6px">Restablecer</button></p>' : "") +
      (propio ? '<fieldset style="margin:10px 0"><legend>Datos del examen propio</legend><div class="form-grid">' +
        F.sel("propio_seccion", "Sección", C.seccionesEfectivas(tenant).map(function (s) { return "<option value='" + s.id + "' " + (s.id === exCat.seccion ? "selected" : "") + ">" + s.nombre + "</option>"; }).join("")) +
        F.inp("propio_cups", "Código CUPS (opcional)", exCat.cups || "") +
        F.inp("propio_muestra", "Tipo de Muestra (opcional)", exCat.muestra || "") +
        tuboSelectHtml("propio_tubo", "Tubo de Recolección", exCat.tubo) +
        "</div></fieldset>" : "") +
      // Solo aparece si el laboratorio activó "PDF del equipo" en
      // Configuración → Operación — ahí se decide SI se usa la función;
      // aquí, examen por examen, CUÁLES la necesitan (ej. un cultivo con
      // antibiograma de un equipo que genera su propio informe, pero no
      // un hemograma manual).
      (tenant.pdfAnexoHabilitado ? '<div class="checkbox-row" style="margin:10px 0"><input type="checkbox" id="f_cat_permiteAnexo" ' + (C.examenPermiteAnexo(tenant, examId) ? "checked" : "") + '/><label style="margin:0" for="f_cat_permiteAnexo">Permitir anexar el PDF del equipo en este examen</label></div>' : "") +
      '<div class="table-wrap"><table><thead><tr><th></th><th>Parámetro</th><th>Mínimo</th><th>Máximo</th><th>Texto de referencia</th><th>Original</th><th></th></tr></thead><tbody>' +
      filasConGruposHtml(efectivo.parametros) +
      "</tbody></table></div>" +
      (ocultos.length ? '<div style="margin-top:10px"><p class="text-muted" style="margin:0 0 6px;font-size:12.5px">Campos ocultos en tu laboratorio:</p><div class="flex gap-2 wrap">' +
        ocultos.map(function (o) { return '<span class="chip">' + U.esc(o.nombre) + ' <button type="button" class="btn btn-ghost btn-sm" data-mostrar-campo="' + o.codigo + '" style="padding:2px 6px">Mostrar de nuevo</button></span>'; }).join("") +
        "</div></div>" : "") +
      '<button type="button" class="btn btn-outline btn-sm" id="btn-agregar-campo" style="margin-top:12px">' + U.icon("plus") + " Agregar Campo Personalizado</button>" +
      (examId === "COP-001" ? ' <button type="button" class="btn btn-outline btn-sm" id="btn-plantilla-coprologico" style="margin-top:12px">✨ Usar Plantilla Profesional de Coprológico</button>' : "") +
      (examId === "URO-001" ? ' <button type="button" class="btn btn-outline btn-sm" id="btn-plantilla-uroanalisis" style="margin-top:12px">✨ Usar Plantilla Profesional de Uroanálisis</button>' : "") +
      '<div class="flex gap-2 justify-between wrap" style="margin-top:14px">' +
      '<div class="flex gap-2">' +
      '<button class="btn btn-ghost" data-modal-close>Cerrar</button>' +
      (!propio && C.tieneOverride(examId, tenant) ? '<button type="button" class="btn btn-ghost text-danger" id="btn-restablecer-todo">' + U.icon("history") + " Restablecer Todo a Fábrica</button>" : "") +
      "</div>" +
      '<button class="btn btn-primary" id="cat-guardar">' + U.icon("check") + " Guardar Cambios</button></div>",
      { lg: true }
    );
    wireTuboSelect(wrap, "cat_tubo");
    wireTuboSelect(wrap, "propio_tubo");

    var btnRestablecerTodo = wrap.querySelector("#btn-restablecer-todo");
    if (btnRestablecerTodo) btnRestablecerTodo.addEventListener("click", function () {
      if (!confirm('¿Restablecer "' + exCat.nombre + '" a los valores originales de fábrica de BIOsoft? Se pierden el nombre, método, campos agregados/ocultados, orden, rangos y bandas que le hayas configurado a este examen en tu laboratorio — no afecta las órdenes ya guardadas.')) return;
      C.restablecerExamenAFabrica(tenant, examId);
      S.updateTenant(tenant.id, { examCustom: tenant.examCustom || {}, refOverrides: tenant.refOverrides || {}, refRangos: tenant.refRangos || {}, refBandas: tenant.refBandas || {} });
      S.addAudit(session.tenantId, session.nombre, session.rol, "RESET_EXAM_TO_FACTORY", "catalogo", examId, "Restableció el examen " + exCat.nombre + " a los valores originales de fábrica.");
      U.toast("Examen restablecido a valores de fábrica.", "success");
      U.closeModal(wrap);
      onDone();
    });

    wrap.querySelectorAll("[data-reset]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        C.clearOverride(tenant, examId, btn.dataset.reset);
        S.updateTenant(tenant.id, { refOverrides: tenant.refOverrides || {} });
        S.addAudit(session.tenantId, session.nombre, session.rol, "RESET_REF_RANGE", "catalogo", examId + ":" + btn.dataset.reset, "Restableció el valor de referencia de fábrica de " + btn.dataset.reset + " en " + exCat.nombre + ".");
        U.toast("Restablecido a valores de fábrica.", "success");
        reabrir();
      });
    });

    wrap.querySelectorAll("[data-mover-campo]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var codigo = btn.dataset.moverCampo;
        var dir = parseInt(btn.dataset.dir, 10);
        var codigos = efectivo.parametros.map(function (p) { return p.codigo; });
        var pos = codigos.indexOf(codigo);
        var destino = pos + dir;
        if (destino < 0 || destino >= codigos.length) return;
        var tmp = codigos[pos]; codigos[pos] = codigos[destino]; codigos[destino] = tmp;
        C.ordenarCampos(tenant, examId, codigos);
        S.updateTenant(tenant.id, { examCustom: tenant.examCustom });
        reabrir();
      });
    });

    wrap.querySelectorAll("[data-quitar-campo]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var codigo = btn.dataset.quitarCampo;
        var esDeFabrica = exCat.parametros.some(function (p) { return p.codigo === codigo; });
        if (esDeFabrica) C.ocultarCampo(tenant, examId, codigo); else C.quitarCampoPersonalizado(tenant, examId, codigo);
        S.updateTenant(tenant.id, { examCustom: tenant.examCustom, refOverrides: tenant.refOverrides || {} });
        S.addAudit(session.tenantId, session.nombre, session.rol, "HIDE_EXAM_FIELD", "catalogo", examId + ":" + codigo, (esDeFabrica ? "Ocultó" : "Eliminó") + " el campo " + codigo + " en " + exCat.nombre + ".");
        U.toast(esDeFabrica ? "Campo ocultado para tu laboratorio." : "Campo eliminado.", "success");
        reabrir();
      });
    });

    wrap.querySelectorAll("[data-mostrar-campo]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        C.mostrarCampo(tenant, examId, btn.dataset.mostrarCampo);
        S.updateTenant(tenant.id, { examCustom: tenant.examCustom });
        reabrir();
      });
    });

    // Estos tres "Restablecer" (nombre/sección/tubo del examen) guardan de
    // inmediato, igual que el "Restablecer" de cada parámetro individual
    // (ver [data-reset] más abajo) — antes solo limpiaban la casilla en
    // pantalla, dejando el cambio real pendiente de un "Guardar Cambios"
    // aparte. Si el laboratorio cerraba el modal justo después de darle
    // "Restablecer" (algo esperable, el botón sugiere una acción completa
    // por sí sola), el restablecimiento nunca quedaba guardado y el examen
    // seguía viéndose personalizado al volver a abrirlo (bug real reportado).
    var btnRestablecerNombre = wrap.querySelector("#btn-restablecer-nombre");
    if (btnRestablecerNombre) btnRestablecerNombre.addEventListener("click", function () {
      C.renombrarExamen(tenant, examId, "");
      S.updateTenant(tenant.id, { examCustom: tenant.examCustom || {} });
      S.addAudit(session.tenantId, session.nombre, session.rol, "RENAME_EXAM", "catalogo", examId, "Restableció el nombre de fábrica de " + exCat.nombre + ".");
      U.toast("Nombre restablecido a fábrica.", "success");
      reabrir();
    });

    var btnRestablecerSeccion = wrap.querySelector("#btn-restablecer-seccion");
    if (btnRestablecerSeccion) btnRestablecerSeccion.addEventListener("click", function () {
      C.cambiarSeccionExamen(tenant, examId, exCat.seccion);
      S.updateTenant(tenant.id, { examCustom: tenant.examCustom || {} });
      S.addAudit(session.tenantId, session.nombre, session.rol, "RECATEGORIZE_EXAM", "catalogo", examId, "Restableció la sección de fábrica de " + exCat.nombre + ".");
      U.toast("Sección restablecida a fábrica.", "success");
      reabrir();
    });

    var btnRestablecerTubo = wrap.querySelector("#btn-restablecer-tubo");
    if (btnRestablecerTubo) btnRestablecerTubo.addEventListener("click", function () {
      C.cambiarTuboExamen(tenant, examId, exCat.tubo);
      S.updateTenant(tenant.id, { examCustom: tenant.examCustom || {} });
      S.addAudit(session.tenantId, session.nombre, session.rol, "CHANGE_EXAM_TUBE", "catalogo", examId, "Restableció el tubo de recolección de fábrica de " + exCat.nombre + ".");
      U.toast("Tubo de recolección restablecido a fábrica.", "success");
      reabrir();
    });

    wrap.querySelectorAll("[data-opciones]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var p = efectivo.parametros.filter(function (pp) { return pp.codigo === btn.dataset.opciones; })[0];
        abrirOpcionesParametro(tenant, examId, exCat, p, reabrir);
      });
    });

    wrap.querySelectorAll("[data-bandas]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var p = efectivo.parametros.filter(function (pp) { return pp.codigo === btn.dataset.bandas; })[0];
        abrirBandasParametro(tenant, examId, exCat, p, reabrir);
      });
    });

    wrap.querySelectorAll("[data-rangos]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var p = efectivo.parametros.filter(function (pp) { return pp.codigo === btn.dataset.rangos; })[0];
        abrirRangosInterpretacion(tenant, examId, exCat, p, reabrir);
      });
    });

    wrap.querySelectorAll("[data-calculado]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var p = efectivo.parametros.filter(function (pp) { return pp.codigo === btn.dataset.calculado; })[0];
        abrirCalculadoParametro(tenant, examId, p, reabrir, efectivo.parametros);
      });
    });

    wrap.querySelectorAll("[data-valorestandar]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var p = efectivo.parametros.filter(function (pp) { return pp.codigo === btn.dataset.valorestandar; })[0];
        abrirValorEstandarParametro(tenant, examId, p, reabrir);
      });
    });

    wrap.querySelector("#btn-agregar-campo").addEventListener("click", function () { abrirAgregarCampo(tenant, examId, exCat, reabrir); });
    var btnPlantillaCop = wrap.querySelector("#btn-plantilla-coprologico");
    if (btnPlantillaCop) btnPlantillaCop.addEventListener("click", function () {
      if (!confirm('Esto va a:\n\n• Agrupar los campos ya existentes en "Examen Macroscópico" y "Examen Microscópico" (sin tocar sus textos de referencia ni nombres).\n• Ocultar el panel actual de "Parásitos y Elementos Parasitarios" (cruces +/++/+++/++++).\n• Agregar dos campos nuevos, mucho más rápidos de diligenciar, con los parásitos más comunes ya cargados: "Protozoarios (Quistes/Trofozoítos)" y "Helmintos (Huevos/Larvas)".\n\nPuedes ampliar esas listas o agregar más campos cuando quieras. ¿Aplicar la plantilla?')) return;
      C.aplicarPlantillaCoprologico(tenant);
      S.updateTenant(tenant.id, { refOverrides: tenant.refOverrides, examCustom: tenant.examCustom });
      S.addAudit(session.tenantId, session.nombre, session.rol, "APLICAR_PLANTILLA_COPROLOGICO", "catalogo", examId, "Aplicó la plantilla profesional de Coprológico.");
      U.toast("Plantilla aplicada.", "success");
      reabrir();
    });
    var btnPlantillaUro = wrap.querySelector("#btn-plantilla-uroanalisis");
    if (btnPlantillaUro) btnPlantillaUro.addEventListener("click", function () {
      if (!confirm('Esto va a:\n\n• Agrupar los campos ya existentes en "Examen Físico", "Examen Químico" y "Examen Microscópico" (sin tocar sus textos de referencia ni nombres).\n• Agregar los campos estándar que todavía faltaban para un reporte completo: Cantidad y Olor (físico); Bilirrubina, Hemoglobina, Urobilinógeno y Leucocitos por tira reactiva (químico); Células Epiteliales Planas, Bacterias y Filamentos de Mucina (microscópico) — todos opcionales de diligenciar.\n\nNinguna orden ya validada se ve afectada. Puedes ampliar o quitar estos campos cuando quieras. ¿Aplicar la plantilla?')) return;
      C.aplicarPlantillaUroanalisis(tenant);
      S.updateTenant(tenant.id, { refOverrides: tenant.refOverrides, examCustom: tenant.examCustom });
      S.addAudit(session.tenantId, session.nombre, session.rol, "APLICAR_PLANTILLA_UROANALISIS", "catalogo", examId, "Aplicó la plantilla profesional de Uroanálisis.");
      U.toast("Plantilla aplicada.", "success");
      reabrir();
    });

    wrap.querySelector("#cat-guardar").addEventListener("click", function () {
      var nuevoNombre = wrap.querySelector("#cat-nombre-examen").value.trim();
      var nombreCambio = nuevoNombre && nuevoNombre !== exCat.nombre;
      if (nuevoNombre === exCat.nombre) C.renombrarExamen(tenant, examId, ""); else C.renombrarExamen(tenant, examId, nuevoNombre);
      var nuevoMetodo = wrap.querySelector("#cat-metodo-examen").value.trim();
      C.cambiarMetodoExamen(tenant, examId, nuevoMetodo === exCat.metodo ? "" : nuevoMetodo);
      var chkPermiteAnexo = wrap.querySelector("#f_cat_permiteAnexo");
      if (chkPermiteAnexo) C.setExamenPermiteAnexo(tenant, examId, chkPermiteAnexo.checked);
      var seccionCambio = false;
      var tuboCambio = false;
      if (!propio) {
        var seccionSel = wrap.querySelector("#f_cat_seccion");
        if (seccionSel) {
          var nuevaSeccion = seccionSel.value;
          seccionCambio = nuevaSeccion !== efectivo.seccion;
          C.cambiarSeccionExamen(tenant, examId, nuevaSeccion);
        }
        var tuboSel = wrap.querySelector("#f_cat_tubo");
        if (tuboSel) {
          var nuevoTubo = leerTuboSeleccionado(wrap, "cat_tubo");
          tuboCambio = nuevoTubo !== efectivo.tubo;
          C.cambiarTuboExamen(tenant, examId, nuevoTubo);
        }
      }
      if (propio) {
        C.actualizarExamenPersonalizado(tenant, examId, {
          seccion: wrap.querySelector("#f_propio_seccion").value,
          cups: wrap.querySelector("#f_propio_cups").value.trim(),
          muestra: wrap.querySelector("#f_propio_muestra").value.trim(),
          tubo: leerTuboSeleccionado(wrap, "propio_tubo")
        });
      }
      var cambios = 0;
      efectivo.parametros.forEach(function (p) {
        var row = wrap.querySelector('[data-prow="' + p.codigo + '"]');
        if (!row) return;
        var base = origenDeCampo(exCat, custom, p.codigo);
        var ocultarRef = !!row.querySelector("[data-ocultarref]") && row.querySelector("[data-ocultarref]").checked;
        var ocultarRefBase = !!(base && base.ocultarEnInforme);
        var ocultarInterpEl = row.querySelector("[data-ocultarinterp]");
        var ocultarInterp = !!ocultarInterpEl && ocultarInterpEl.checked;
        var ocultarInterpBase = !!(base && base.ocultarInterpretacionEnInforme);
        var ocultarFilaEl = row.querySelector("[data-ocultarfila]");
        var ocultarFila = !!ocultarFilaEl && ocultarFilaEl.checked;
        var ocultarFilaBase = !!(base && base.ocultarFilaEnInforme);
        // Renombrar el parámetro (ej. que diga "Resultado" en vez de
        // "Glucosa") vive en el mismo override que su rango/valor normal —
        // así un equipo conectado sigue encontrando el resultado por su
        // CÓDIGO de siempre (nunca cambia), sin importar cómo se llame en
        // pantalla. Si se deja en blanco, se conserva el nombre que ya
        // tenía (nunca se guarda un parámetro sin nombre).
        var nombreInput = row.querySelector("[data-pnombre]");
        var nombreNuevo = nombreInput && nombreInput.value.trim() ? nombreInput.value.trim() : p.nombre;
        // Grupo/Subsección (opcional, ver grupoHtml en paramRow) — igual en
        // los 4 tipos de parámetro, así que se lee una sola vez acá.
        var grupoInput = row.querySelector("[data-pgrupo]");
        var grupoNuevo = grupoInput ? grupoInput.value.trim() : (p.grupo || "");
        var grupoBase = (base && base.grupo) || "";
        if (p.tipo === "numerico") {
          var min = parseFloat(row.querySelector("[data-min]").value);
          var max = parseFloat(row.querySelector("[data-max]").value);
          var unidadInput = row.querySelector("[data-punidad]");
          var unidadNueva = unidadInput ? unidadInput.value.trim() : (p.unidad || "");
          var conRangosGuardado = C.tieneRangosInterpretacion(tenant, examId, p.codigo);
          // Con rangos de interpretación activos, el texto de referencia se
          // genera solo a partir de esos rangos (el campo queda deshabilitado
          // en pantalla) — no se guarda como override aparte para no dejar un
          // texto "congelado" que sobreviva si luego se quitan los rangos.
          var refText = conRangosGuardado ? (base ? base.refText : "") : row.querySelector("[data-reftext]").value.trim();
          if (isNaN(min) || isNaN(max)) return;
          // "p" ya trae calculado/formula tal como quedaron tras el modal
          // 🧮 Valor Calculado (si se usó) — hay que conservarlos aquí,
          // porque setOverride() reemplaza TODO el override del
          // parámetro de una vez, no solo lo que cambió en esta tabla.
          var calcIgualBase = !p.calculado === !(base && base.calculado) && (p.formula || "") === ((base && base.formula) || "");
          if (base && min === base.min && max === base.max && refText === base.refText && nombreNuevo === base.nombre && unidadNueva === (base.unidad || "") && calcIgualBase && ocultarRef === ocultarRefBase && ocultarInterp === ocultarInterpBase && ocultarFila === ocultarFilaBase && grupoNuevo === grupoBase) { C.clearOverride(tenant, examId, p.codigo); return; }
          C.setOverride(tenant, examId, p.codigo, { nombre: nombreNuevo, unidad: unidadNueva, min: min, max: max, refText: refText || (min + " - " + max + " " + (unidadNueva || "")), calculado: !!p.calculado, formula: p.formula || "", ocultarEnInforme: ocultarRef, ocultarInterpretacionEnInforme: ocultarInterp, ocultarFilaEnInforme: ocultarFila, grupo: grupoNuevo || null });
          cambios++;
        } else if (p.tipo === "cualitativo") {
          var normalSel = row.querySelector("[data-normal]");
          var refText2 = row.querySelector("[data-reftext]").value.trim();
          var normal = normalSel ? normalSel.value : p.normal;
          // Las opciones de la lista (ver "Editar opciones"/abrirOpcionesParametro
          // más abajo) viven en este mismo override — hay que compararlas
          // contra la base también, para no llamar clearOverride() por error
          // y borrar en silencio una lista de opciones ya personalizada solo
          // porque el nombre/normal/texto de referencia siguen igual a fábrica.
          var opcionesIgualBase = !base || JSON.stringify(p.opciones || []) === JSON.stringify(base.opciones || []);
          if (base && normal === base.normal && refText2 === base.refText && nombreNuevo === base.nombre && ocultarRef === ocultarRefBase && ocultarInterp === ocultarInterpBase && opcionesIgualBase && grupoNuevo === grupoBase) { C.clearOverride(tenant, examId, p.codigo); return; }
          C.setOverride(tenant, examId, p.codigo, { nombre: nombreNuevo, normal: normal, refText: refText2 || ("Normal: " + normal), ocultarEnInforme: ocultarRef, ocultarInterpretacionEnInforme: ocultarInterp, opciones: p.opciones, grupo: grupoNuevo || null });
          cambios++;
        } else if (p.tipo === "descriptivo") {
          var refText3 = row.querySelector("[data-reftext]").value.trim();
          var sugerenciasEl = row.querySelector("[data-sugerencias]");
          var sugerenciasNuevo = sugerenciasEl ? sugerenciasEl.value : (p.sugerencias || "");
          var sugerenciasBase = (base && base.sugerencias) || "";
          if (base && refText3 === base.refText && nombreNuevo === base.nombre && ocultarRef === ocultarRefBase && sugerenciasNuevo === sugerenciasBase && grupoNuevo === grupoBase) { C.clearOverride(tenant, examId, p.codigo); return; }
          C.setOverride(tenant, examId, p.codigo, { nombre: nombreNuevo, refText: refText3, ocultarEnInforme: ocultarRef, sugerencias: sugerenciasNuevo || null, grupo: grupoNuevo || null });
          cambios++;
        } else {
          // Paneles y campos de texto libre no tienen rango/valor normal
          // que guardar aquí — lo único editable en esta tabla es el
          // nombre y el grupo/subsección.
          if (base && nombreNuevo === base.nombre && grupoNuevo === grupoBase) { C.clearOverride(tenant, examId, p.codigo); return; }
          C.setOverride(tenant, examId, p.codigo, { nombre: nombreNuevo, grupo: grupoNuevo || null });
          cambios++;
        }
      });
      // Para un examen PROPIO, "Guardar Cambios" llama arriba a
      // C.actualizarExamenPersonalizado (sección/CUPS/muestra/tubo), que
      // muta tenant.examenesPersonalizados EN MEMORIA — pero ese array no
      // viajaba en este S.updateTenant (solo refOverrides/examCustom/
      // examenesConAnexo), así que el cambio nunca llegaba a Firestore: se
      // veía guardado hasta cerrar y volver a abrir, momento en que
      // reaparecía la sección anterior (bug real reportado, recurrente con
      // varios clientes).
      S.updateTenant(tenant.id, { refOverrides: tenant.refOverrides || {}, examCustom: tenant.examCustom || {}, examenesConAnexo: tenant.examenesConAnexo || {}, examenesPersonalizados: tenant.examenesPersonalizados || [] });
      if (nombreCambio) S.addAudit(session.tenantId, session.nombre, session.rol, "RENAME_EXAM", "catalogo", examId, "Renombró " + exCat.nombre + ' a "' + nuevoNombre + '" para su laboratorio.');
      if (seccionCambio) S.addAudit(session.tenantId, session.nombre, session.rol, "RECATEGORIZE_EXAM", "catalogo", examId, "Recategorizó " + exCat.nombre + " a la sección " + C.seccionNombre(wrap.querySelector("#f_cat_seccion").value, tenant) + " para su laboratorio.");
      if (propio) S.addAudit(session.tenantId, session.nombre, session.rol, "RECATEGORIZE_EXAM", "catalogo", examId, "Actualizó la sección/datos del examen propio " + exCat.nombre + " a " + C.seccionNombre(wrap.querySelector("#f_propio_seccion").value, tenant) + ".");
      if (tuboCambio) S.addAudit(session.tenantId, session.nombre, session.rol, "CHANGE_EXAM_TUBE", "catalogo", examId, "Cambió el tubo de recolección de " + exCat.nombre + " a " + C.tuboInfo(leerTuboSeleccionado(wrap, "cat_tubo")).nombre + " para su laboratorio.");
      S.addAudit(session.tenantId, session.nombre, session.rol, "UPDATE_REF_RANGE", "catalogo", examId, "Actualizó valores de referencia de " + exCat.nombre + " (" + cambios + " parámetro(s) personalizado(s)).");
      U.toast("Cambios guardados para tu laboratorio.", "success");
      U.closeModal(wrap);
      onDone();
    });
  }

  // -------------------------------------------------------------------
  // RANGOS DE REFERENCIA POR GÉNERO/EDAD — modal secundario, uno por
  // parámetro numérico, para no complicar la tabla principal de valores de
  // referencia. Las bandas se combinan (la más específica gana) al capturar
  // o imprimir resultados de un paciente concreto; ver C.parametroParaPaciente.
  // -------------------------------------------------------------------
  function abrirBandasParametro(tenant, examId, exCat, param, onDone) {
    var session = BIO_AUTH.getSession();
    var bandas = C.getBandas(tenant, examId, param.codigo).map(function (b) { return Object.assign({}, b); });

    function bandaRow(b, idx) {
      return '<tr data-brow="' + idx + '">' +
        '<td><input data-b-etiqueta value="' + U.esc(b.etiqueta || "") + '" placeholder="Ej: Fase Folicular" style="min-width:120px"/></td>' +
        '<td><select data-b-genero style="min-width:100px">' +
        '<option value="ambos" ' + (b.genero === "ambos" || !b.genero ? "selected" : "") + '>Ambos</option>' +
        '<option value="Femenino" ' + (b.genero === "Femenino" ? "selected" : "") + '>Femenino</option>' +
        '<option value="Masculino" ' + (b.genero === "Masculino" ? "selected" : "") + '>Masculino</option>' +
        "</select></td>" +
        '<td><input type="number" step="any" min="0" data-b-edadmin placeholder="Sin mínimo" value="' + (b.edadMinAnios != null ? b.edadMinAnios : "") + '" style="width:80px"/></td>' +
        '<td><input type="number" step="any" min="0" data-b-edadmax placeholder="Sin máximo" value="' + (b.edadMaxAnios != null ? b.edadMaxAnios : "") + '" style="width:80px"/></td>' +
        '<td><input type="number" step="any" data-b-min value="' + b.min + '" style="width:80px"/></td>' +
        '<td><input type="number" step="any" data-b-max value="' + b.max + '" style="width:80px"/></td>' +
        '<td><input data-b-reftext value="' + U.esc(b.refText || "") + '" placeholder="Opcional"/></td>' +
        '<td><button type="button" class="btn btn-ghost btn-sm" data-b-quitar="' + idx + '">Quitar</button></td></tr>';
    }

    function renderTabla() {
      wrap.querySelector("#bandas-tbody").innerHTML = bandas.length
        ? bandas.map(bandaRow).join("")
        : '<tr><td colspan="8" class="text-muted">Aún no hay rangos por género/edad — mientras no agregues ninguno, se sigue usando el rango general (' + param.min + " - " + param.max + ").</td></tr>";
      wrap.querySelectorAll("[data-b-quitar]").forEach(function (btn) {
        btn.addEventListener("click", function () { bandas.splice(parseInt(btn.dataset.bQuitar, 10), 1); renderTabla(); });
      });
    }

    var wrap = U.openModal(
      '<h3 class="modal-title">Rangos por Género/Edad — ' + U.esc(param.nombre) + ' (' + U.esc(exCat.nombre) + ')</h3>' +
      '<p class="text-muted" style="margin-top:0">Define aquí rangos distintos según el sexo y/o la edad del paciente (ej. Hemoglobina distinta en hombres y mujeres), o según una categoría que no se pueda saber solo con esos datos (ej. las fases del ciclo menstrual: Folicular, Ovulación, Lútea, Postmenopausia). Al capturar o imprimir un resultado se usa el rango más específico que calce con el paciente; si hay varios que calzan igual (como las fases, que aplican a cualquier mujer adulta) quien capture el resultado podrá elegir cuál corresponde — por eso conviene ponerle una Etiqueta a cada uno en ese caso. Si ninguno calza, se usa el rango general de siempre (' + param.min + " - " + param.max + " " + (param.unidad || "") + ').</p>' +
      '<div class="table-wrap"><table><thead><tr><th>Etiqueta</th><th>Género</th><th>Edad mín. (años)</th><th>Edad máx. (años)</th><th>Mínimo</th><th>Máximo</th><th>Texto de referencia</th><th></th></tr></thead><tbody id="bandas-tbody"></tbody></table></div>' +
      '<button type="button" class="btn btn-outline btn-sm" id="btn-agregar-banda" style="margin-top:12px">' + U.icon("plus") + " Agregar Rango</button>" +
      '<div class="flex gap-2 justify-between" style="margin-top:14px"><button class="btn btn-ghost" data-modal-close>Cancelar</button><button class="btn btn-primary" id="bandas-guardar">' + U.icon("check") + " Guardar Rangos</button></div>",
      { lg: true }
    );
    renderTabla();

    wrap.querySelector("#btn-agregar-banda").addEventListener("click", function () {
      bandas.push({ etiqueta: "", genero: "ambos", edadMinAnios: null, edadMaxAnios: null, min: param.min, max: param.max, refText: "" });
      renderTabla();
    });

    wrap.querySelector("#bandas-guardar").addEventListener("click", function () {
      var filas = wrap.querySelectorAll("[data-brow]");
      var nuevasBandas = [];
      var error = false;
      filas.forEach(function (row) {
        var min = parseFloat(row.querySelector("[data-b-min]").value);
        var max = parseFloat(row.querySelector("[data-b-max]").value);
        if (isNaN(min) || isNaN(max)) { error = true; return; }
        var edadMinVal = row.querySelector("[data-b-edadmin]").value;
        var edadMaxVal = row.querySelector("[data-b-edadmax]").value;
        nuevasBandas.push({
          etiqueta: row.querySelector("[data-b-etiqueta]").value.trim(),
          genero: row.querySelector("[data-b-genero]").value,
          edadMinAnios: edadMinVal === "" ? null : parseFloat(edadMinVal),
          edadMaxAnios: edadMaxVal === "" ? null : parseFloat(edadMaxVal),
          min: min, max: max,
          refText: row.querySelector("[data-b-reftext]").value.trim()
        });
      });
      if (error) { U.toast("Revisa que cada rango tenga un mínimo y un máximo válidos.", "error"); return; }
      // Dos rangos son ambiguos si un mismo paciente puede calzar con AMBOS
      // a la vez — no solo cuando el género y la edad son idénticos, sino
      // cada vez que se solapan (ej. uno "Masculino sin edad" y otro "Ambos
      // 18-99 años" también compiten por el mismo paciente). Sin esta
      // verificación más amplia, es fácil terminar con dos rangos que
      // aplican al mismo paciente sin darse cuenta, y en la captura de
      // resultados aparece un genérico "Opción 1 / Opción 2" en vez de algo
      // que se entienda — por eso aquí si se solapan, se exige Etiqueta.
      function generosSuperpuestos(a, b) {
        if (!a || a === "ambos" || !b || b === "ambos") return true;
        return a === b;
      }
      function edadesSuperpuestas(aMin, aMax, bMin, bMax) {
        var loA = aMin == null ? -Infinity : aMin, hiA = aMax == null ? Infinity : aMax;
        var loB = bMin == null ? -Infinity : bMin, hiB = bMax == null ? Infinity : bMax;
        return loA <= hiB && loB <= hiA;
      }
      var ambiguos = nuevasBandas.some(function (a, i) {
        return !a.etiqueta && nuevasBandas.some(function (b, j) {
          return i !== j && generosSuperpuestos(a.genero, b.genero) && edadesSuperpuestas(a.edadMinAnios, a.edadMaxAnios, b.edadMinAnios, b.edadMaxAnios);
        });
      });
      if (ambiguos) { U.toast("Dos o más rangos pueden aplicarle al mismo paciente (se solapan en género y/o edad) — ponles una Etiqueta a cada uno para poder distinguirlos al capturar (ej. Fase Folicular, Fase Lútea…). Si en realidad no necesitas dos rangos distintos, quita uno.", "error"); return; }
      C.setBandas(tenant, examId, param.codigo, nuevasBandas);
      S.updateTenant(tenant.id, { refBandas: tenant.refBandas || {} });
      S.addAudit(session.tenantId, session.nombre, session.rol, "UPDATE_REF_BANDAS", "catalogo", examId + ":" + param.codigo,
        nuevasBandas.length ? "Definió " + nuevasBandas.length + " rango(s) por género/edad para " + param.nombre + " en " + exCat.nombre + "." : "Quitó los rangos por género/edad de " + param.nombre + " en " + exCat.nombre + ".");
      U.toast(nuevasBandas.length ? "Rangos guardados." : "Rangos por género/edad eliminados — se usa el rango general.", "success");
      U.closeModal(wrap);
      onDone();
    });
  }

  // -------------------------------------------------------------------
  // RANGOS DE INTERPRETACIÓN — divide el eje del RESULTADO en tramos con
  // su propia etiqueta (ej. HbA1c: <5.7% "Normal", 5.7-6.4% "Prediabetes",
  // ≥6.5% "Diabetes"). No dependen del paciente, solo del valor capturado.
  // ver C.calcularFlag / C.tieneRangosInterpretacion.
  // -------------------------------------------------------------------
  function abrirRangosInterpretacion(tenant, examId, exCat, param, onDone) {
    var session = BIO_AUTH.getSession();
    var rangos = C.getRangosInterpretacion(tenant, examId, param.codigo).map(function (r) { return Object.assign({}, r); });

    function rangoRow(r, idx) {
      return '<tr data-rrow="' + idx + '">' +
        '<td><input data-r-etiqueta value="' + U.esc(r.etiqueta || "") + '" placeholder="Ej: Normal, Prediabetes…" style="min-width:130px"/></td>' +
        '<td><input type="number" step="any" data-r-min placeholder="Sin mínimo" value="' + (r.min != null ? r.min : "") + '" style="width:80px"/></td>' +
        '<td><input type="number" step="any" data-r-max placeholder="Sin máximo" value="' + (r.max != null ? r.max : "") + '" style="width:80px"/></td>' +
        '<td><label class="checkbox-row" style="margin:0"><input type="checkbox" data-r-normal ' + (r.esNormal ? "checked" : "") + '/> Normal</label></td>' +
        '<td><input data-r-reftext value="' + U.esc(r.refText || "") + '" placeholder="Opcional"/></td>' +
        '<td><button type="button" class="btn btn-ghost btn-sm" data-r-quitar="' + idx + '">Quitar</button></td></tr>';
    }

    function renderTabla() {
      wrap.querySelector("#rangos-tbody").innerHTML = rangos.length
        ? rangos.map(rangoRow).join("")
        : '<tr><td colspan="6" class="text-muted">Aún no hay rangos de interpretación — mientras no agregues ninguno, se sigue usando el rango general (' + param.min + " - " + param.max + ").</td></tr>";
      wrap.querySelectorAll("[data-r-quitar]").forEach(function (btn) {
        btn.addEventListener("click", function () { rangos.splice(parseInt(btn.dataset.rQuitar, 10), 1); renderTabla(); });
      });
    }

    var wrap = U.openModal(
      '<h3 class="modal-title">Rangos de Interpretación — ' + U.esc(param.nombre) + ' (' + U.esc(exCat.nombre) + ')</h3>' +
      '<p class="text-muted" style="margin-top:0">Divide los valores posibles en tramos con su propia etiqueta (ej. Normal / Prediabetes / Diabetes), en vez del simple Bajo/Normal/Alto. Deja el mínimo o el máximo en blanco para "sin límite" (ej. "≥6.5"). Marca "Normal" en el tramo que NO debe resaltarse como alerta. Si un resultado no cae en ningún tramo, se usa el rango general de siempre (' + param.min + " - " + param.max + " " + (param.unidad || "") + ').</p>' +
      '<div class="table-wrap"><table><thead><tr><th>Etiqueta</th><th>Mínimo</th><th>Máximo</th><th>¿Es normal?</th><th>Texto de referencia</th><th></th></tr></thead><tbody id="rangos-tbody"></tbody></table></div>' +
      '<button type="button" class="btn btn-outline btn-sm" id="btn-agregar-rango" style="margin-top:12px">' + U.icon("plus") + " Agregar Tramo</button>" +
      '<div class="flex gap-2 justify-between" style="margin-top:14px"><button class="btn btn-ghost" data-modal-close>Cancelar</button><button class="btn btn-primary" id="rangos-guardar">' + U.icon("check") + " Guardar Rangos</button></div>",
      { lg: true }
    );
    renderTabla();

    wrap.querySelector("#btn-agregar-rango").addEventListener("click", function () {
      rangos.push({ etiqueta: "", min: null, max: null, esNormal: rangos.length === 0, refText: "" });
      renderTabla();
    });

    wrap.querySelector("#rangos-guardar").addEventListener("click", function () {
      var filas = wrap.querySelectorAll("[data-rrow]");
      var nuevosRangos = [];
      var error = "";
      filas.forEach(function (row) {
        var etiqueta = row.querySelector("[data-r-etiqueta]").value.trim();
        var minVal = row.querySelector("[data-r-min]").value;
        var maxVal = row.querySelector("[data-r-max]").value;
        if (!etiqueta) { error = "Ponle una etiqueta a cada tramo."; return; }
        if (minVal === "" && maxVal === "") { error = "Cada tramo necesita al menos un mínimo o un máximo."; return; }
        nuevosRangos.push({
          etiqueta: etiqueta,
          min: minVal === "" ? null : parseFloat(minVal),
          max: maxVal === "" ? null : parseFloat(maxVal),
          esNormal: row.querySelector("[data-r-normal]").checked,
          refText: row.querySelector("[data-r-reftext]").value.trim()
        });
      });
      if (error) { U.toast(error, "error"); return; }
      C.setRangosInterpretacion(tenant, examId, param.codigo, nuevosRangos);
      S.updateTenant(tenant.id, { refRangos: tenant.refRangos || {} });
      S.addAudit(session.tenantId, session.nombre, session.rol, "UPDATE_REF_RANGOS", "catalogo", examId + ":" + param.codigo,
        nuevosRangos.length ? "Definió " + nuevosRangos.length + " rango(s) de interpretación para " + param.nombre + " en " + exCat.nombre + "." : "Quitó los rangos de interpretación de " + param.nombre + " en " + exCat.nombre + ".");
      U.toast(nuevosRangos.length ? "Rangos de interpretación guardados." : "Rangos de interpretación eliminados — se usa el rango general.", "success");
      U.closeModal(wrap);
      onDone();
    });
  }

  // -------------------------------------------------------------------
  // VALOR CALCULADO — en vez de digitarlo a mano, el parámetro se calcula
  // automáticamente a partir de otros parámetros ya capturados en la
  // misma orden (ej. LDL por la fórmula de Friedewald a partir de
  // Colesterol Total, HDL y Triglicéridos, aunque sean de exámenes
  // distintos — ver captura de resultados en views-results.js, que es
  // donde de verdad se evalúa la fórmula con C.evaluarFormula()). Aquí
  // solo se activa/desactiva y se guarda el texto de la fórmula.
  // -------------------------------------------------------------------
  function abrirCalculadoParametro(tenant, examId, param, onDone, otrosParametros) {
    var session = BIO_AUTH.getSession();
    // Chips con el código EXACTO de cada parámetro de este mismo examen
    // (excepto el que se está editando), para hacer clic y copiarlo sin
    // errores de digitación en la fórmula — la confusión más común aquí es
    // escribir un código parecido pero no exacto (ej. "CONTROL" cuando el
    // código real es "CONTROL_TP" porque el campo se llamó "Control TP").
    var codigosHtml = (otrosParametros || []).filter(function (p) { return p.codigo !== param.codigo && p.tipo === "numerico"; }).map(function (p) {
      return '<button type="button" class="btn btn-ghost btn-sm" data-insertar-codigo="' + U.esc(p.codigo) + '" title="' + U.esc(p.nombre) + '" style="font-family:monospace;padding:2px 8px">' + U.esc(p.codigo) + "</button>";
    }).join("");
    var wrap = U.openModal(
      '<h3 class="modal-title">🧮 Valor Calculado — ' + U.esc(param.nombre) + '</h3>' +
      '<p class="text-muted" style="margin-top:0">En vez de digitarlo a mano, este valor se calcula solo a partir de otros parámetros ya capturados en la misma orden — usa el código de cada parámetro como si fuera una variable. Ej. para el LDL por la fórmula de Friedewald: <code>COLT - HDL - (TGD/5)</code>; para el I.N.R. a partir de la Razón de Protrombina y el ISI del reactivo: <code>RAZON^ISI</code>.</p>' +
      '<div class="checkbox-row"><input type="checkbox" id="f_calc_activo" ' + (param.calculado ? "checked" : "") + '/><label style="margin:0" for="f_calc_activo">Este parámetro se calcula automáticamente</label></div>' +
      '<div class="field" style="margin-top:10px"><label>Fórmula</label><input id="f_calc_formula" value="' + U.esc(param.formula || "") + '" placeholder="Ej: COLT - HDL - (TGD/5)  ·  o  RAZON^ISI"/></div>' +
      (codigosHtml ? '<div class="field" style="margin-top:8px"><label style="font-size:12px">Códigos de este examen (clic para insertarlo tal cual, sin errores de digitación)</label><div class="flex gap-1 wrap">' + codigosHtml + "</div></div>" : "") +
      '<p class="text-muted" style="margin:4px 0 0;font-size:12px">Operaciones permitidas: + − × ÷ · ^ (exponente/potencia) y paréntesis. Usa los códigos de los parámetros (los ves en la tabla de valores de referencia de cada examen) como si fueran letras — puede referenciar parámetros de OTROS exámenes de la misma orden, no solo de este, e incluso otro parámetro que a su vez también sea un Valor Calculado (ej. el I.N.R. puede usar la RAZON, si la Razón ya está calculada con su propia fórmula a partir del Tiempo de Protrombina y su Control).</p>' +
      '<div class="flex gap-2 justify-between" style="margin-top:16px">' +
      '<button type="button" class="btn btn-ghost" data-modal-close>Cancelar</button>' +
      '<button type="button" class="btn btn-primary" id="btn-guardar-calculado">' + U.icon("check") + " Guardar</button>" +
      "</div>"
    );
    wrap.querySelectorAll("[data-insertar-codigo]").forEach(function (b) {
      b.addEventListener("click", function () {
        var inp = wrap.querySelector("#f_calc_formula");
        var ini = inp.selectionStart != null ? inp.selectionStart : inp.value.length;
        var fin = inp.selectionEnd != null ? inp.selectionEnd : inp.value.length;
        inp.value = inp.value.slice(0, ini) + b.dataset.insertarCodigo + inp.value.slice(fin);
        inp.focus();
        var nuevaPos = ini + b.dataset.insertarCodigo.length;
        inp.setSelectionRange(nuevaPos, nuevaPos);
      });
    });
    wrap.querySelector("#btn-guardar-calculado").addEventListener("click", function () {
      var activo = wrap.querySelector("#f_calc_activo").checked;
      var formulaTexto = wrap.querySelector("#f_calc_formula").value.trim();
      if (activo) {
        var vars = C.variablesDeFormula(formulaTexto);
        if (!formulaTexto || !vars.length) { U.toast("Escribe una fórmula que use al menos un código de parámetro.", "error"); return; }
        try {
          var fake = {}; vars.forEach(function (v) { fake[v] = 1; });
          C.evaluarFormula(formulaTexto, fake);
        } catch (e) {
          U.toast("Fórmula inválida — revísala (" + e.message + ").", "error");
          return;
        }
      }
      C.setOverride(tenant, examId, param.codigo, { min: param.min, max: param.max, refText: param.refText, calculado: activo, formula: activo ? formulaTexto : "" });
      S.updateTenant(tenant.id, { refOverrides: tenant.refOverrides || {} });
      S.addAudit(session.tenantId, session.nombre, session.rol, "UPDATE_PARAM_CALCULADO", "catalogo", examId + ":" + param.codigo,
        activo ? "Activó el cálculo automático de " + param.nombre + " con la fórmula: " + formulaTexto : "Desactivó el cálculo automático de " + param.nombre + ".");
      U.toast("Guardado.", "success");
      U.closeModal(wrap);
      onDone();
    });
  }

  // VALOR ESTÁNDAR — para un parámetro que casi no cambia de un paciente a
  // otro porque depende del REACTIVO/LOTE y no del paciente (ej. el ISI o
  // el Control de un Tiempo de Protrombina): en vez de digitarlo a mano en
  // cada orden, se guarda aquí una vez y queda precargado automáticamente
  // al capturar un resultado nuevo de ese parámetro (ver renderCapturaNormal
  // en views-results.js) — sigue siendo editable ahí mismo, por si cambia
  // de lote puntualmente. setOverride() se mezcla con lo que ya hubiera
  // (nunca pisa min/max/fórmula de otros ajustes de este mismo parámetro).
  function abrirValorEstandarParametro(tenant, examId, param, onDone) {
    var session = BIO_AUTH.getSession();
    var wrap = U.openModal(
      '<h3 class="modal-title">⭐ Valor Estándar — ' + U.esc(param.nombre) + '</h3>' +
      '<p class="text-muted" style="margin-top:0">Útil para un valor que casi no cambia entre un paciente y otro porque depende del reactivo/lote (ej. el ISI o el Control de un Tiempo de Protrombina) — quedará precargado solo cada vez que se capture un resultado nuevo de este parámetro, sin tener que escribirlo cada vez. Se puede corregir en ese momento sin problema, por ejemplo si cambia de lote.</p>' +
      '<div class="field"><label>Valor estándar (déjalo vacío para no precargar nada)</label><input type="number" step="any" id="f_valorestandar" value="' + (param.valorEstandar != null ? param.valorEstandar : "") + '" placeholder="Ej: 0.98"/></div>' +
      '<div class="flex gap-2 justify-between" style="margin-top:16px">' +
      '<button type="button" class="btn btn-ghost" data-modal-close>Cancelar</button>' +
      '<button type="button" class="btn btn-primary" id="btn-guardar-valorestandar">' + U.icon("check") + " Guardar</button>" +
      "</div>"
    );
    wrap.querySelector("#btn-guardar-valorestandar").addEventListener("click", function () {
      var texto = wrap.querySelector("#f_valorestandar").value.trim();
      var valor = texto === "" ? "" : parseFloat(texto);
      if (texto !== "" && isNaN(valor)) { U.toast("Ingresa un número válido, o déjalo vacío.", "error"); return; }
      C.setOverride(tenant, examId, param.codigo, { valorEstandar: valor });
      S.updateTenant(tenant.id, { refOverrides: tenant.refOverrides || {} });
      S.addAudit(session.tenantId, session.nombre, session.rol, "UPDATE_PARAM_VALOR_ESTANDAR", "catalogo", examId + ":" + param.codigo,
        valor !== "" ? "Definió " + valor + " como valor estándar de " + param.nombre + "." : "Quitó el valor estándar de " + param.nombre + ".");
      U.toast("Guardado.", "success");
      U.closeModal(wrap);
      onDone();
    });
  }

  // Una fila de la lista desplegable en construcción: el radio marca cuál
  // opción es el "valor normal" (el que no se resalta como anormal al
  // diligenciar, ver C.calcularFlag) — se detecta por posición en el DOM al
  // guardar, no por un índice fijo, así que agregar/quitar filas nunca
  // desincroniza cuál quedó marcada.
  function filaOpcionDesplegable(valor, marcada) {
    return '<div class="flex gap-2" style="align-items:center;margin-bottom:6px" data-fila-opcion>' +
      '<input type="radio" name="campo-opcion-normal" ' + (marcada ? "checked" : "") + ' title="Marcar como el valor NORMAL de esta lista" style="width:auto;flex-shrink:0"/>' +
      '<input type="text" data-opcion-valor value="' + U.esc(valor || "") + '" placeholder="Ej: Positivo" style="flex:1"/>' +
      '<button type="button" class="btn btn-ghost btn-sm" data-quitar-fila-opcion title="Quitar esta opción">' + U.icon("trash") + "</button>" +
      "</div>";
  }

  // Edita la lista de opciones de un parámetro de tipo "lista desplegable"
  // (ej. Color: Amarillo/Ámbar/Rojo…) sin tener que eliminar el campo
  // completo y volver a crearlo desde cero (bug real reportado: para
  // agregar o corregir una opción había que borrar el parámetro, perdiendo
  // su nombre, texto de referencia y demás ya configurados). Reusa la misma
  // fila con radio (filaOpcionDesplegable) que "Agregar Campo Personalizado"
  // para que se sienta igual al crear una lista que al editarla.
  function abrirOpcionesParametro(tenant, examId, exCat, param, onDone) {
    var session = BIO_AUTH.getSession();
    var wrap = U.openModal(
      '<h3 class="modal-title">📋 Editar Opciones — ' + U.esc(param.nombre) + '</h3>' +
      '<p class="text-muted" style="margin-top:0">Agrega, quita o corrige las opciones de esta lista desplegable. Marca con el círculo cuál es el valor NORMAL. Los resultados que ya se hayan guardado con una opción no se modifican, aunque luego la renombres o la quites de la lista.</p>' +
      '<div id="opciones-lista"></div>' +
      '<button type="button" class="btn btn-outline btn-sm" id="btn-agregar-opcion-editar" style="margin-top:2px">' + U.icon("plus") + " Agregar opción</button>" +
      '<div class="flex gap-2 justify-between" style="margin-top:16px">' +
      '<button type="button" class="btn btn-ghost" data-modal-close>Cancelar</button>' +
      '<button type="button" class="btn btn-primary" id="btn-guardar-opciones">' + U.icon("check") + " Guardar Opciones</button>" +
      "</div>"
    );
    var lista = wrap.querySelector("#opciones-lista");
    param.opciones.forEach(function (o) { lista.insertAdjacentHTML("beforeend", filaOpcionDesplegable(o, o === param.normal)); });
    wrap.querySelector("#btn-agregar-opcion-editar").addEventListener("click", function () {
      lista.insertAdjacentHTML("beforeend", filaOpcionDesplegable("", false));
    });
    lista.addEventListener("click", function (e) {
      var btn = e.target.closest("[data-quitar-fila-opcion]");
      if (!btn) return;
      btn.closest("[data-fila-opcion]").remove();
    });
    wrap.querySelector("#btn-guardar-opciones").addEventListener("click", function () {
      var normal = "";
      var opciones = [];
      wrap.querySelectorAll("[data-fila-opcion]").forEach(function (fila) {
        var valor = fila.querySelector("[data-opcion-valor]").value.trim();
        if (!valor) return;
        opciones.push(valor);
        if (fila.querySelector('input[type="radio"]').checked) normal = valor;
      });
      if (opciones.length < 2) { U.toast("Agrega al menos 2 opciones a la lista.", "error"); return; }
      if (!normal) normal = opciones[0];
      // refText solo se actualiza si todavía decía el genérico "Normal: X"
      // de la opción anterior — si el laboratorio ya había escrito un texto
      // de referencia propio, se respeta tal cual.
      var refText = /^Normal: /.test(param.refText || "") ? "Normal: " + normal : param.refText;
      C.setOverride(tenant, examId, param.codigo, { opciones: opciones, normal: normal, refText: refText });
      S.updateTenant(tenant.id, { refOverrides: tenant.refOverrides || {} });
      S.addAudit(session.tenantId, session.nombre, session.rol, "UPDATE_PARAM_OPCIONES", "catalogo", examId + ":" + param.codigo,
        "Editó las opciones de la lista desplegable de " + param.nombre + " en " + exCat.nombre + ": " + opciones.join(", ") + ".");
      U.toast("Opciones guardadas.", "success");
      U.closeModal(wrap);
      onDone();
    });
  }

  function abrirAgregarCampo(tenant, examId, exCat, onSaved) {
    var wrap = U.openModal(
      '<h3 class="modal-title">Agregar Campo Personalizado — ' + U.esc(exCat.nombre) + '</h3>' +
      '<p class="text-muted" style="margin-top:0">Este campo solo se agrega a tu laboratorio, sin afectar el catálogo general de BIOsoft.</p>' +
      '<form id="campo-form">' +
      F.inp("nombre", "Nombre del Campo", "", true) +
      F.sel("tipo", "¿Qué tipo de resultado se digita aquí?",
        '<option value="numerico">🔢 Número (con rango de referencia — ej. Glucosa, Hemoglobina)</option>' +
        '<option value="cualitativo">📋 Lista desplegable (elige una opción — ej. Positivo/Negativo, Color)</option>' +
        '<option value="descriptivo">🔤 Texto libre (una palabra, una frase o un párrafo)</option>' +
        '<option value="panel_antibiograma">🧫 Panel — Antibiograma (Sensible/Intermedio/Resistente por antibiótico)</option>' +
        '<option value="panel_alergia">🧪 Panel — Alergia (IgE por alérgeno, Clase/Interpretación automática)</option>') +
      F.inp("grupo", "Grupo / Subsección (opcional)", "") +
      '<p class="text-muted" style="margin:-10px 0 10px;font-size:12px">Ej: "1. Examen Macroscópico" — organiza este examen en subsecciones cuando tiene muchos campos. Déjalo vacío si no lo necesitas.</p>' +
      '<div id="campo-extra"></div>' +
      '<div class="flex gap-2 justify-between" style="margin-top:6px"><button type="button" class="btn btn-ghost" data-modal-close>Cancelar</button><button type="submit" class="btn btn-primary">' + U.icon("check") + " Agregar Campo</button></div>" +
      "</form>"
    );

    function wireOpcionesDesplegable() {
      var lista = wrap.querySelector("#campo-opciones-lista");
      var btnAgregar = wrap.querySelector("#btn-agregar-opcion");
      function agregarFila(valor, marcada) {
        lista.insertAdjacentHTML("beforeend", filaOpcionDesplegable(valor, marcada));
      }
      if (!lista.children.length) { agregarFila("Negativo", true); agregarFila("Positivo", false); }
      btnAgregar.addEventListener("click", function () { agregarFila("", false); });
      lista.addEventListener("click", function (e) {
        var btn = e.target.closest("[data-quitar-fila-opcion]");
        if (!btn) return;
        btn.closest("[data-fila-opcion]").remove();
      });
    }

    function renderExtra() {
      var tipo = wrap.querySelector("#f_tipo").value;
      var box = wrap.querySelector("#campo-extra");
      if (tipo === "numerico") {
        box.innerHTML = F.inp("unidad", "Unidad (ej: mg/dL)", "") +
          '<div class="form-grid">' + F.inp("min", "Mínimo", "0") + F.inp("max", "Máximo", "0") + "</div>" +
          F.inp("reftext", "Texto de Referencia (opcional)", "");
      } else if (tipo === "cualitativo") {
        box.innerHTML = '<div class="field"><label>Opciones de la lista</label>' +
          '<div id="campo-opciones-lista"></div>' +
          '<button type="button" class="btn btn-outline btn-sm" id="btn-agregar-opcion" style="margin-top:2px">' + U.icon("plus") + " Agregar opción</button>" +
          '<p class="text-muted" style="margin:6px 0 0;font-size:12px">Marca con el círculo cuál opción es el valor NORMAL — las demás se resaltan como anormales al diligenciar el resultado.</p>' +
          "</div>" +
          F.inp("reftext", "Texto de Referencia (opcional)", "");
        wireOpcionesDesplegable();
      } else if (tipo === "panel_antibiograma" || tipo === "panel_alergia") {
        box.innerHTML = '<p class="text-muted" style="font-size:12.5px">' +
          (tipo === "panel_antibiograma"
            ? "El bacteriólogo elegirá, al capturar cada resultado, qué antibióticos aplican al germen aislado (de un catálogo que también puede ampliar sobre la marcha) y marcará Sensible/Intermedio/Resistente para cada uno."
            : "El bacteriólogo elegirá, al capturar cada resultado, qué alérgenos se probaron (de un catálogo que también puede ampliar sobre la marcha); la Clase y la Interpretación (Positivo/Negativo) se calculan automáticamente según la concentración de IgE.") +
          "</p>" + F.inp("reftext", "Texto de Referencia o instrucción (opcional)", "");
      } else {
        box.innerHTML = F.inp("reftext", "Texto de Referencia o instrucción (opcional)", "") + sugerenciasGermenesSelectHtml("");
      }
    }
    wrap.querySelector("#f_tipo").addEventListener("change", renderExtra);
    renderExtra();

    wrap.querySelector("#campo-form").addEventListener("submit", function (e) {
      e.preventDefault();
      var g = function (id) { var el = wrap.querySelector("#f_" + id); return el ? el.value.trim() : ""; };
      var nombre = g("nombre");
      if (!nombre) { U.toast("Ponle un nombre al campo.", "error"); return; }
      var tipo = g("tipo");
      // El código queda igual al nombre (limpio: mayúsculas, sin tildes,
      // espacios/símbolos como "_") — así quien escribe una fórmula de
      // "Valor Calculado" (ver abrirCalculadoParametro) puede adivinarlo
      // sin tener que ir a copiarlo, ej. un campo "Control" queda con
      // código "CONTROL", tal cual. Antes se le anteponía "PERS_" y se le
      // agregaba un sufijo aleatorio (ej. "PERS_CONTROL_4K2X") que nunca
      // coincidía con lo que alguien escribiría a mano en una fórmula —
      // bug real reportado: una fórmula como TP/CONTROL nunca calzaba con
      // el código de verdad del campo "Control" agregado así. Solo se
      // agrega un sufijo numérico si el laboratorio ya tiene otro
      // parámetro (de fábrica o propio) con ese mismo código en este
      // examen, para no chocar con él.
      var base = U.normalizar(nombre).toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 20) || "CAMPO";
      var codigosExistentes = (exCat.parametros || []).map(function (p) { return p.codigo; });
      var codigo = base, sufijoCodigo = 2;
      while (codigosExistentes.indexOf(codigo) !== -1) { codigo = base + "_" + sufijoCodigo; sufijoCodigo++; }
      var nuevo = { codigo: codigo, nombre: nombre, tipo: tipo };
      var grupo = g("grupo");
      if (grupo) nuevo.grupo = grupo;
      if (tipo === "numerico") {
        var min = parseFloat(g("min")), max = parseFloat(g("max"));
        if (isNaN(min) || isNaN(max)) { U.toast("Ingresa un mínimo y un máximo válidos.", "error"); return; }
        nuevo.unidad = g("unidad"); nuevo.min = min; nuevo.max = max;
        nuevo.refText = g("reftext") || (min + " - " + max + " " + (nuevo.unidad || ""));
      } else if (tipo === "cualitativo") {
        var normal = "";
        var opciones = [];
        wrap.querySelectorAll("[data-fila-opcion]").forEach(function (fila) {
          var valor = fila.querySelector("[data-opcion-valor]").value.trim();
          if (!valor) return;
          opciones.push(valor);
          if (fila.querySelector('input[type="radio"]').checked) normal = valor;
        });
        if (opciones.length < 2) { U.toast("Agrega al menos 2 opciones a la lista.", "error"); return; }
        if (!normal) normal = opciones[0];
        nuevo.opciones = opciones; nuevo.normal = normal;
        nuevo.refText = g("reftext") || ("Normal: " + normal);
      } else if (tipo === "panel_antibiograma" || tipo === "panel_alergia") {
        nuevo.tipo = "panel";
        nuevo.panelTipo = tipo === "panel_alergia" ? "alergia" : "antibiograma";
        nuevo.refText = g("reftext") || "";
      } else {
        nuevo.refText = g("reftext") || "";
        var sugerenciasEl = wrap.querySelector("[data-sugerencias]");
        if (sugerenciasEl && sugerenciasEl.value) nuevo.sugerencias = sugerenciasEl.value;
      }
      var session = BIO_AUTH.getSession();
      C.agregarCampoPersonalizado(tenant, examId, nuevo);
      S.updateTenant(tenant.id, { examCustom: tenant.examCustom });
      S.addAudit(session.tenantId, session.nombre, session.rol, "ADD_EXAM_FIELD", "catalogo", examId + ":" + codigo, 'Agregó el campo personalizado "' + nombre + '" en ' + exCat.nombre + ".");
      U.toast("Campo agregado.", "success");
      U.closeModal(wrap);
      onSaved();
    });
  }

  // ------------------------------------------------------------------
  // EQUIPOS CONECTADOS — módulo LIS: interfaz con analizadores (Mindray,
  // Dirui, Dymind, Maglumi, Rayto, u otro compatible con ASTM E1394) que
  // envían resultados directamente a BIOsoft. Se cobra $10 USD POR EQUIPO,
  // pago único — solo el primer mes en que se conecta ese equipo, nunca más
  // (los primeros 5 son gratis como oferta de lanzamiento al activarse, sin
  // importar el plan — ver BIO_PLANES.PROMOCION_LANZAMIENTO).
  // ------------------------------------------------------------------
  function equiposCardHtml(tenant) {
    var plan = BIO_PLANES.porId(tenant.planId);
    var cobra = BIO_PLANES.cobraPorEquipos(tenant);
    var costo = BIO_PLANES.INTERFAZ_EQUIPOS;
    var equipos = tenant.equiposConectados || [];
    return '<div class="card"><div class="card-header"><h3 class="card-title">🔌 Equipos Conectados</h3></div>' +
      '<p class="text-muted" style="margin-top:0">Conecta analizadores de laboratorio (ej. equipos de hematología) para que envíen resultados directamente a BIOsoft, sin digitarlos a mano. ' +
      (!cobra
        ? "La conexión de equipos no tiene costo adicional para tu laboratorio."
        : "Cada equipo conectado tiene un costo adicional de $" + costo.costoPorEquipoUsd + " USD (≈ $" + costo.costoPorEquipoCopFmt + " COP) — pago único, se cobra solo el primer mes en que conectas ese equipo; después no se vuelve a cobrar por él.") +
      "</p>" +
      (equipos.length
        ? '<div class="table-wrap"><table><thead><tr><th>Equipo</th><th>Examen asociado</th><th>Estado</th><th>Clave de interfaz</th><th></th></tr></thead><tbody>' +
          equipos.map(function (e) {
            var exCat = C.examenPorId(e.examId) || C.examenPersonalizadoPorId(e.examId, tenant);
            return "<tr><td>" + U.esc(e.nombre) + '<div class="text-muted" style="font-size:11px">' + U.esc(e.marcaModelo || "") + "</div></td>" +
              "<td>" + (exCat ? U.esc(exCat.nombre) : "—") + "</td>" +
              "<td>" + (e.activo ? '<span class="badge badge-validado">Activo</span>' : '<span class="badge badge-suspendido">Inactivo</span>') + "</td>" +
              "<td><code style='font-size:11px'>" + U.esc(e.claveInterfaz) + "</code></td>" +
              '<td><button type="button" class="btn btn-ghost btn-sm" data-quitar-equipo="' + e.id + '">Eliminar</button></td></tr>';
          }).join("") + "</tbody></table></div>"
        : '<p class="text-muted" style="font-size:12.5px">Aún no tienes equipos conectados.</p>') +
      '<button type="button" class="btn btn-outline btn-sm" id="btn-agregar-equipo" style="margin-top:10px">' + U.icon("plus") + " Conectar un Equipo</button>" +
      "</div>";
  }

  function wireEquiposCard(tenant, reabrir) {
    var btnAgregar = document.getElementById("btn-agregar-equipo");
    if (btnAgregar) btnAgregar.addEventListener("click", function () { abrirAgregarEquipo(tenant, reabrir); });
    document.querySelectorAll("[data-quitar-equipo]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var session = BIO_AUTH.getSession();
        var equipo = (tenant.equiposConectados || []).filter(function (e) { return e.id === btn.dataset.quitarEquipo; })[0];
        S.eliminarEquipoConectado(tenant, btn.dataset.quitarEquipo);
        S.updateTenant(tenant.id, { equiposConectados: tenant.equiposConectados });
        if (equipo) S.addAudit(session.tenantId, session.nombre, session.rol, "REMOVE_DEVICE", "catalogo", equipo.id, 'Eliminó el equipo conectado "' + equipo.nombre + '".');
        U.toast("Equipo eliminado.", "success");
        reabrir();
      });
    });
  }

  function abrirAgregarEquipo(tenant, onSaved) {
    var seccionesConExamenes = C.seccionesEfectivas(tenant);
    function examenesDeSeccion(seccionId) {
      return C.examenesEfectivos(tenant).filter(function (e) { return e.seccion === seccionId; });
    }
    var wrap = U.openModal(
      '<h3 class="modal-title">Conectar un Equipo</h3>' +
      '<p class="text-muted" style="margin-top:0">Registra el equipo para obtener su clave de interfaz — la usarás al configurar el programa (middleware) que conecta el equipo físico con BIOsoft. Esto NO instala nada automáticamente: es el primer paso para dar de alta el equipo. BIOsoft trae un módulo LIS genérico (protocolo ASTM E1394) que puede conectar prácticamente cualquier equipo de laboratorio con salida LIS/host — la lista de marca/modelo es solo una sugerencia, puedes escribir cualquier otra.</p>' +
      '<form id="equipo-form">' +
      F.inp("nombre", "Nombre del Equipo (ej: Mindray BC-10 — Hematología)", "", true) +
      '<div class="field"><label>Marca / Modelo (opcional)</label><input id="f_marcaModelo" list="equipos-sugeridos" placeholder="Ej. Mindray BC-10"/>' +
      '<datalist id="equipos-sugeridos">' +
      ["Mindray BC-10 (Hematología)", "Mindray BC-700 / serie touch (Hematología)", "Mindray BS-XXX (Química)", "Mindray CL-900i (Inmunoensayo/Quimioluminiscencia)", "Dirui CS-T240 (Química)", "Dymind DF52 (Hematología)", "Maglumi 800 (Inmunoensayo)", "TotalCare (Química)", "Rayto (Química)", "Rayto (Hematología)"]
        .map(function (o) { return "<option value='" + o + "'></option>"; }).join("") +
      "</datalist></div>" +
      F.sel("seccion", "Sección", seccionesConExamenes.map(function (s) { return "<option value='" + s.id + "'>" + s.nombre + "</option>"; }).join("")) +
      '<div id="equipo-examen-box"></div>' +
      '<div class="flex gap-2 justify-between" style="margin-top:6px"><button type="button" class="btn btn-ghost" data-modal-close>Cancelar</button><button type="submit" class="btn btn-primary">' + U.icon("check") + " Conectar y Generar Clave</button></div>" +
      "</form>"
    );
    function renderExamenBox() {
      var seccionId = wrap.querySelector("#f_seccion").value;
      var examenes = examenesDeSeccion(seccionId);
      wrap.querySelector("#equipo-examen-box").innerHTML = F.sel("examen", "Examen que reporta este equipo", examenes.map(function (e) { return "<option value='" + e.id + "'>" + U.esc(e.nombre) + "</option>"; }).join(""));
    }
    wrap.querySelector("#f_seccion").addEventListener("change", renderExamenBox);
    renderExamenBox();

    wrap.querySelector("#equipo-form").addEventListener("submit", function (e) {
      e.preventDefault();
      var g = function (id) { var el = wrap.querySelector("#f_" + id); return el ? el.value.trim() : ""; };
      var nombre = g("nombre");
      if (!nombre) { U.toast("Ponle un nombre al equipo.", "error"); return; }
      var examId = wrap.querySelector("#f_examen") ? wrap.querySelector("#f_examen").value : "";
      var session = BIO_AUTH.getSession();
      var nuevo = S.agregarEquipoConectado(tenant, { nombre: nombre, marcaModelo: g("marcaModelo"), seccion: g("seccion"), examId: examId });
      S.updateTenant(tenant.id, { equiposConectados: tenant.equiposConectados });
      S.addAudit(session.tenantId, session.nombre, session.rol, "ADD_DEVICE", "catalogo", nuevo.id, 'Conectó el equipo "' + nombre + '".');
      U.closeModal(wrap);
      mostrarClaveEquipo(nuevo, onSaved);
    });
  }

  /* Pantalla final tras registrar el equipo: muestra la clave de interfaz
     UNA VEZ de forma prominente (como una API key), con los datos exactos
     que hay que llevar al archivo de configuración del middleware. */
  function mostrarClaveEquipo(equipo, onSaved) {
    var session = BIO_AUTH.getSession();
    var wrap = U.openModal(
      '<h3 class="modal-title">' + U.icon("check") + " Equipo conectado: " + U.esc(equipo.nombre) + "</h3>" +
      '<p class="text-muted" style="margin-top:0">Guarda esta clave — la necesitas para configurar el middleware del equipo (ver el archivo <code>equipo-interfaz-lis/config.example.json</code> del repositorio).</p>' +
      '<div class="card" style="background:var(--surface-2);box-shadow:none">' +
      '<div class="field"><label>ID del Laboratorio (tenantId)</label><input readonly value="' + U.esc(session.tenantId) + '" onclick="this.select()"/></div>' +
      '<div class="field"><label>ID del Equipo</label><input readonly value="' + U.esc(equipo.id) + '" onclick="this.select()"/></div>' +
      '<div class="field"><label>Clave de Interfaz</label><input readonly value="' + U.esc(equipo.claveInterfaz) + '" onclick="this.select()"/></div>' +
      '<div class="field"><label>Examen Asociado (examId)</label><input readonly value="' + U.esc(equipo.examId) + '" onclick="this.select()"/></div>' +
      "</div>" +
      '<p class="text-muted" style="font-size:12.5px;margin-top:10px">Además necesitas crear, en "Usuarios del Laboratorio", un usuario Bacteriólogo(a) dedicado exclusivamente al equipo (ej. "Interfaz BC-10"), asignado a la sección correspondiente — esas credenciales (correo y contraseña) son las que el middleware usa para conectarse de forma segura, con los mismos permisos que ya tiene cualquier bacteriólogo tuyo.</p>' +
      '<div class="flex gap-2 justify-between" style="margin-top:10px"><button type="button" class="btn btn-primary" data-modal-close>Entendido</button></div>'
    );
    wrap.querySelector("[data-modal-close]").addEventListener("click", function () { onSaved(); });
  }

  // ------------------------------------------------------------------
  // SEDES Y TOMAS DE MUESTRA (ver tenant.multisede/tomasMuestraHabilitado
  // y su comentario en catalog.js). Esta tarjeta solo aparece si el
  // superadmin activó alguna de las dos para este laboratorio — un
  // laboratorio sin ninguna activada no ve absolutamente nada nuevo aquí.
  // ------------------------------------------------------------------
  function sedesCardHtml(tenant) {
    if (!tenant.multisede && !tenant.tomasMuestraHabilitado) return "";
    var sedes = C.sedesEfectivas(tenant);
    var tomas = C.tomasMuestraEfectivas(tenant);
    var html = '<div class="card"><div class="card-header"><h3 class="card-title">' + U.icon("building") + " Sedes y Tomas de Muestra</h3></div>" +
      '<p class="text-muted" style="margin-top:0">Cada orden queda marcada con dónde se tomó la muestra — el paciente sigue siendo uno solo para todo el laboratorio, sin importar en qué sede o punto se le haya atendido.</p>';
    if (tenant.multisede) {
      html += '<h4 style="margin:14px 0 6px;font-size:13.5px">Sedes</h4>' +
        (sedes.length
          ? '<div class="table-wrap"><table><thead><tr><th>Nombre</th><th>Ciudad</th><th>Dirección</th><th>Teléfono</th><th>Tomas de muestra</th><th>Estado</th><th></th></tr></thead><tbody>' +
            sedes.map(function (s) {
              return "<tr><td><span style='display:inline-block;width:10px;height:10px;border-radius:50%;background:" + C.sedeColor(tenant, s.id) + ";margin-right:6px' title='Color de esta sede'></span>" + U.esc(s.nombre) + (s.branding && s.branding.activo ? ' <span class="text-muted" style="font-size:11px">🎨 diseño propio</span>' : "") + (s.branding && s.branding.logoDataUrl ? ' <span class="text-muted" style="font-size:11px">🖼️ logo propio</span>' : "") + "</td><td>" + U.esc(s.ciudad || "—") + "</td><td>" + U.esc(s.direccion || "—") + "</td><td>" + U.esc(s.telefono || "—") + "</td>" +
                "<td>" + C.tomasMuestraEfectivas(tenant, s.id).length + "</td>" +
                "<td>" + (s.activa ? '<span class="badge badge-validado">Activa</span>' : '<span class="badge badge-suspendido">Inactiva</span>') + "</td>" +
                '<td><div class="flex gap-1 wrap"><button type="button" class="btn btn-ghost btn-sm" data-editar-sede="' + s.id + '">' + U.icon("edit") + "</button>" +
                '<button type="button" class="btn btn-ghost btn-sm" data-quitar-sede="' + s.id + '">' + U.icon("trash") + "</button></div></td></tr>";
            }).join("") + "</tbody></table></div>"
          : '<p class="text-muted" style="font-size:12.5px">Aún no has agregado ninguna sede.</p>') +
        '<button type="button" class="btn btn-outline btn-sm" id="btn-agregar-sede" style="margin-top:8px">' + U.icon("plus") + " Agregar Sede</button>" +
        '<div class="checkbox-row" style="margin:16px 0 4px"><input type="checkbox" id="f_inventarioPorSede" ' + (tenant.inventarioPorSede ? "checked" : "") + '/><label style="margin:0" for="f_inventarioPorSede">📦 Cada sede maneja su propio inventario de reactivos e insumos</label></div>' +
        '<p class="text-muted" style="margin:4px 0 0;font-size:12.5px">Con esto activado, cada sede lleva su propio stock, entradas y ajustes por separado (el mismo catálogo de insumos y la misma receta de consumo por examen sirven para todas — el descuento automático al validar un resultado ya sabe solo de qué sede restar, sin que el bioanalista tenga que hacer nada distinto). Déjalo apagado si todas tus sedes comparten un solo almacén/stock, como funciona hoy.</p>' +
        '<div id="almacen-general-box" style="display:' + (tenant.inventarioPorSede ? "block" : "none") + '">' +
        '<div class="checkbox-row" style="margin:14px 0 4px"><input type="checkbox" id="f_almacenGeneral" ' + (tenant.almacenGeneralActivo ? "checked" : "") + '/><label style="margin:0" for="f_almacenGeneral">🏭 Tener un Almacén General que reparte a cada sede</label></div>' +
        '<p class="text-muted" style="margin:4px 0 0;font-size:12.5px">Para cuando la compra de reactivos e insumos entra centralizada (no cada sede por su cuenta): aparece una ubicación más, "Almacén General", donde registras las entradas de compra — y de ahí trasladas a cada sede lo que necesite, dejando trazabilidad completa de qué salió del almacén y a qué sede llegó. Así tienes un control general (el almacén) y un control por sede, como manejan los laboratorios grandes.</p>' +
        "</div>";
    }
    if (tenant.tomasMuestraHabilitado) {
      html += '<h4 style="margin:18px 0 6px;font-size:13.5px">Tomas de Muestra</h4>' +
        (tomas.length
          ? '<div class="table-wrap"><table><thead><tr><th>Nombre</th>' + (tenant.multisede ? "<th>Sede</th>" : "") + "<th>Dirección</th><th>Responsable</th><th>Estado</th><th></th></tr></thead><tbody>" +
            tomas.map(function (t) {
              return "<tr><td>" + U.esc(t.nombre) + "</td>" + (tenant.multisede ? "<td>" + U.esc(t.sedeId ? C.sedeNombre(tenant, t.sedeId) : "Sin sede") + "</td>" : "") +
                "<td>" + U.esc(t.direccion || "—") + "</td><td>" + U.esc(t.responsable || "—") + "</td>" +
                "<td>" + (t.activa ? '<span class="badge badge-validado">Activa</span>' : '<span class="badge badge-suspendido">Inactiva</span>') + "</td>" +
                '<td><div class="flex gap-1 wrap"><button type="button" class="btn btn-ghost btn-sm" data-editar-toma="' + t.id + '">' + U.icon("edit") + "</button>" +
                '<button type="button" class="btn btn-ghost btn-sm" data-quitar-toma="' + t.id + '">' + U.icon("trash") + "</button></div></td></tr>";
            }).join("") + "</tbody></table></div>"
          : '<p class="text-muted" style="font-size:12.5px">Aún no has agregado ninguna toma de muestra.</p>') +
        '<button type="button" class="btn btn-outline btn-sm" id="btn-agregar-toma" style="margin-top:8px">' + U.icon("plus") + " Agregar Toma de Muestra</button>";
    }
    return html + "</div>";
  }

  function wireSedesCard(tenant, reabrir) {
    if (!tenant.multisede && !tenant.tomasMuestraHabilitado) return;
    var session = BIO_AUTH.getSession();
    var chkInventarioPorSede = document.getElementById("f_inventarioPorSede");
    var boxAlmacenGeneral = document.getElementById("almacen-general-box");
    var chkAlmacenGeneral = document.getElementById("f_almacenGeneral");
    if (chkInventarioPorSede) {
      chkInventarioPorSede.addEventListener("change", function () {
        tenant.inventarioPorSede = chkInventarioPorSede.checked;
        var patch = { inventarioPorSede: tenant.inventarioPorSede };
        // El Almacén General no tiene sentido sin inventario por sede — al
        // apagar esto, se apaga también aquello (y se oculta su casilla),
        // para no dejar una preferencia activa pero huérfana.
        if (!tenant.inventarioPorSede && tenant.almacenGeneralActivo) {
          tenant.almacenGeneralActivo = false;
          patch.almacenGeneralActivo = false;
          if (chkAlmacenGeneral) chkAlmacenGeneral.checked = false;
        }
        if (boxAlmacenGeneral) boxAlmacenGeneral.style.display = tenant.inventarioPorSede ? "block" : "none";
        S.updateTenant(tenant.id, patch);
        S.addAudit(session.tenantId, session.nombre, session.rol, "CONFIG_CHANGE", "laboratorio", tenant.id,
          tenant.inventarioPorSede ? "Activó inventario independiente por sede." : "Desactivó inventario independiente por sede (vuelve a ser compartido).");
        U.toast("Preferencia de inventario guardada.", "success");
      });
    }
    if (chkAlmacenGeneral) {
      chkAlmacenGeneral.addEventListener("change", function () {
        tenant.almacenGeneralActivo = chkAlmacenGeneral.checked;
        S.updateTenant(tenant.id, { almacenGeneralActivo: tenant.almacenGeneralActivo });
        S.addAudit(session.tenantId, session.nombre, session.rol, "CONFIG_CHANGE", "laboratorio", tenant.id,
          tenant.almacenGeneralActivo ? "Activó el Almacén General." : "Desactivó el Almacén General.");
        U.toast("Preferencia de inventario guardada.", "success");
      });
    }
    var btnAgregarSede = document.getElementById("btn-agregar-sede");
    if (btnAgregarSede) btnAgregarSede.addEventListener("click", function () { abrirFormSede(tenant, null, reabrir); });
    document.querySelectorAll("[data-editar-sede]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        abrirFormSede(tenant, C.sedePorId(tenant, btn.dataset.editarSede), reabrir);
      });
    });
    document.querySelectorAll("[data-quitar-sede]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var sede = C.sedePorId(tenant, btn.dataset.quitarSede);
        if (!sede) return;
        if (!confirm('¿Eliminar la sede "' + sede.nombre + '"? Solo se puede si ya no tiene tomas de muestra asignadas.')) return;
        var enUso = C.eliminarSede(tenant, sede.id);
        if (enUso) { U.toast("No se puede eliminar: todavía tiene " + enUso + " toma(s) de muestra asignada(s). Muévelas o elimínalas primero.", "error"); return; }
        S.updateTenant(tenant.id, { sedes: tenant.sedes });
        S.addAudit(session.tenantId, session.nombre, session.rol, "DELETE_SEDE", "sede", sede.id, 'Eliminó la sede "' + sede.nombre + '".');
        U.toast("Sede eliminada.", "success");
        reabrir();
      });
    });
    var btnAgregarToma = document.getElementById("btn-agregar-toma");
    if (btnAgregarToma) btnAgregarToma.addEventListener("click", function () { abrirFormTomaMuestra(tenant, null, reabrir); });
    document.querySelectorAll("[data-editar-toma]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        abrirFormTomaMuestra(tenant, C.tomaMuestraPorId(tenant, btn.dataset.editarToma), reabrir);
      });
    });
    document.querySelectorAll("[data-quitar-toma]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var toma = C.tomaMuestraPorId(tenant, btn.dataset.quitarToma);
        if (!toma) return;
        if (!confirm('¿Eliminar la toma de muestra "' + toma.nombre + '"? Las órdenes que ya la tengan asignada no se afectan — solo deja de poder elegirse para órdenes nuevas.')) return;
        C.eliminarTomaMuestra(tenant, toma.id);
        S.updateTenant(tenant.id, { tomasMuestra: tenant.tomasMuestra });
        S.addAudit(session.tenantId, session.nombre, session.rol, "DELETE_TOMA_MUESTRA", "toma_muestra", toma.id, 'Eliminó la toma de muestra "' + toma.nombre + '".');
        U.toast("Toma de muestra eliminada.", "success");
        reabrir();
      });
    });
  }

  function abrirFormSede(tenant, sede, onSaved) {
    var editando = !!sede;
    // Diseño propio de esta sede (colores y tipografía): opcional, igual
    // concepto que "Marca e Identidad Visual" del laboratorio en general
    // (ver Configuración), pero solo para ESTA sede — ver
    // tenantEfectivoParaSede en catalog.js, que lo aplica tanto al menú de
    // quien esté parado en esta sede como a los informes de sus órdenes.
    // Sin activar, la sede sigue heredando el diseño general tal cual,
    // sin ningún cambio.
    var b = (sede && sede.branding) || {};
    var colorPrimarioDef = b.colorPrimario || tenant.colorPrimario || "#f97316";
    var colorSecundarioDef = b.colorSecundario || tenant.colorSecundario || "#2e1065";
    // Logo propio de esta sede: INDEPENDIENTE del interruptor de "Diseño
    // propio" (colores/tipografía) de más abajo — pedido real: un
    // laboratorio puede querer un logo distinto por sede (ej. cada sede
    // opera con su propio nombre comercial) sin querer tocar los colores
    // ni la tipografía de ninguna. Si no se sube ninguno, la sede sigue
    // usando el logo general del laboratorio (ver tenantEfectivoParaSede
    // en catalog.js, que aplica el logo de la sede aunque su "diseño
    // propio" de colores esté apagado).
    var sedeLogoTemp = b.logoDataUrl || "";
    function sedeLogoPreviewMarkup() {
      if (!sedeLogoTemp) return '<span class="text-muted" style="font-size:12px">Sin logo propio — usa el logo general del laboratorio</span>';
      return '<img src="' + sedeLogoTemp + '" style="height:48px;border-radius:8px;display:block;margin-bottom:4px"/>' +
        '<button type="button" class="btn btn-ghost btn-sm" id="btn-sede-quitar-logo" style="padding:2px 8px;font-size:11px">' + U.icon("trash") + " Quitar logo</button>";
    }
    var wrap = U.openModal(
      '<h3 class="modal-title">' + (editando ? "Editar Sede" : "Agregar Sede") + "</h3>" +
      '<form id="sede-form"><div class="form-grid">' +
      F.inp("nombre", "Nombre de la Sede (ej: Sede Norte)", sede ? sede.nombre : "", true) +
      F.inp("ciudad", "Ciudad", sede ? sede.ciudad : "") +
      F.inp("direccion", "Dirección", sede ? sede.direccion : "") +
      U.telefonoInputHtml("sede_whatsapp", "WhatsApp de esta sede (opcional)", sede ? sede.telefono : "", tenant.pais) +
      "</div>" +
      '<p class="text-muted" style="margin:0 0 10px;font-size:12px">Elige la bandera del país y escribe solo el número — ya queda listo para WhatsApp. Si no pones uno aquí, esta sede sigue usando el WhatsApp general del laboratorio (Configuración → Datos del Laboratorio).</p>' +
      (editando ? '<label class="checkbox-row"><input type="checkbox" id="f_activa" ' + (sede.activa !== false ? "checked" : "") + '/> Sede activa (aparece para elegir en órdenes nuevas)</label>' : "") +
      '<div class="field" style="margin-top:12px"><label>🖼️ Logo propio de esta sede (opcional)</label><input type="file" id="f_sede_logo" accept="image/*"/>' +
      '<div id="sede-logo-preview" style="margin-top:6px">' + sedeLogoPreviewMarkup() + "</div></div>" +
      '<p class="text-muted" style="margin:4px 0 14px;font-size:12px">Independiente de los colores de abajo — si solo quieres que cada sede se vea con su propio logo, sin tocar nada más, súbelo aquí y deja el diseño de colores apagado.</p>' +
      '<div class="checkbox-row" style="margin-top:10px"><input type="checkbox" id="f_sede_diseno_activo" ' + (b.activo ? "checked" : "") + '/><label style="margin:0" for="f_sede_diseno_activo">🎨 Usar un diseño propio para esta sede (colores y tipografía)</label></div>' +
      '<p class="text-muted" style="margin:4px 0 10px;font-size:12px">Sin esto activado, la sede usa el mismo diseño general del laboratorio (Configuración → Marca e Identidad Visual). Con esto activado, cambia el color del menú y de los informes de quien esté trabajando en ESTA sede — también sirve para distinguirla de un vistazo en los listados de pacientes/órdenes.</p>' +
      '<div id="sede-diseno-box" class="' + (b.activo ? "" : "hidden") + '">' +
      '<div class="form-grid">' +
      '<div class="field"><label>Color Primario</label><input type="color" id="f_sede_colorPrimario" value="' + colorPrimarioDef + '"/></div>' +
      '<div class="field"><label>Color Secundario (fondo del menú)</label><input type="color" id="f_sede_colorSecundario" value="' + colorSecundarioDef + '"/></div>' +
      '<div class="field"><label>Color del Texto del Menú</label>' +
      '<div class="flex gap-2" style="align-items:center">' +
      '<input type="color" id="f_sede_colorTextoMenu" value="' + (b.colorTextoMenu || U.contrastColor(colorSecundarioDef)) + '"/>' +
      '<button type="button" class="btn btn-ghost btn-sm" id="btn-sede-texto-auto">Automático</button>' +
      "</div></div>" +
      '<div class="field"><label>Color de Títulos</label>' +
      '<div class="flex gap-2" style="align-items:center">' +
      '<input type="color" id="f_sede_colorTitulos" value="' + (b.colorTitulos || colorSecundarioDef) + '"/>' +
      '<button type="button" class="btn btn-ghost btn-sm" id="btn-sede-titulos-auto">Automático</button>' +
      "</div></div>" +
      '<div class="field"><label>Color de Subtítulos</label>' +
      '<div class="flex gap-2" style="align-items:center">' +
      '<input type="color" id="f_sede_colorSubtitulos" value="' + (b.colorSubtitulos || colorPrimarioDef) + '"/>' +
      '<button type="button" class="btn btn-ghost btn-sm" id="btn-sede-subtitulos-auto">Automático</button>' +
      "</div></div>" +
      '<div class="field"><label>Color de las Barras de Sección (informes)</label><input type="color" id="f_sede_colorBandaSeccion" value="' + (b.colorBandaSeccion || colorPrimarioDef) + '"/></div>' +
      '<div class="field"><label>Tipografía del Reporte</label><select id="f_sede_fuenteReporte">' +
      '<option value="helvetica"' + (!b.fuenteReporte || b.fuenteReporte === "helvetica" ? " selected" : "") + '>Helvetica (moderna, sin serifa)</option>' +
      '<option value="times"' + (b.fuenteReporte === "times" ? " selected" : "") + '>Times (clásica, con serifa)</option>' +
      '<option value="courier"' + (b.fuenteReporte === "courier" ? " selected" : "") + '>Courier (monoespaciada, tipo consola)</option>' +
      "</select></div>" +
      '<div class="field"><label>Tamaño de Letra del Reporte</label><select id="f_sede_tamanoFuenteReporte">' +
      '<option value="7"' + (b.tamanoFuenteReporte === 7 ? " selected" : "") + '>Pequeña</option>' +
      '<option value="8"' + (!b.tamanoFuenteReporte || b.tamanoFuenteReporte === 8 ? " selected" : "") + '>Normal</option>' +
      '<option value="9"' + (b.tamanoFuenteReporte === 9 ? " selected" : "") + '>Grande</option>' +
      '<option value="10"' + (b.tamanoFuenteReporte === 10 ? " selected" : "") + '>Muy grande</option>' +
      "</select></div>" +
      "</div></div>" +
      '<div class="flex gap-2 justify-between" style="margin-top:10px"><button type="button" class="btn btn-ghost" data-modal-close>Cancelar</button><button type="submit" class="btn btn-primary">' + U.icon("check") + " Guardar</button></div>" +
      "</form>"
    );
    var chkDiseno = wrap.querySelector("#f_sede_diseno_activo");
    var boxDiseno = wrap.querySelector("#sede-diseno-box");
    chkDiseno.addEventListener("change", function () { boxDiseno.classList.toggle("hidden", !chkDiseno.checked); });
    var btnTextoAuto = wrap.querySelector("#btn-sede-texto-auto");
    if (btnTextoAuto) btnTextoAuto.addEventListener("click", function () {
      wrap.querySelector("#f_sede_colorTextoMenu").value = U.contrastColor(wrap.querySelector("#f_sede_colorSecundario").value);
    });
    var btnTitulosAuto = wrap.querySelector("#btn-sede-titulos-auto");
    if (btnTitulosAuto) btnTitulosAuto.addEventListener("click", function () {
      wrap.querySelector("#f_sede_colorTitulos").value = wrap.querySelector("#f_sede_colorSecundario").value;
    });
    var btnSubtitulosAuto = wrap.querySelector("#btn-sede-subtitulos-auto");
    if (btnSubtitulosAuto) btnSubtitulosAuto.addEventListener("click", function () {
      wrap.querySelector("#f_sede_colorSubtitulos").value = wrap.querySelector("#f_sede_colorPrimario").value;
    });
    wrap.querySelector("#f_sede_logo").addEventListener("change", function (e) {
      var file = e.target.files[0];
      if (!file) return;
      U.redimensionarImagen(file, 300).then(function (dataUrl) {
        sedeLogoTemp = dataUrl;
        wrap.querySelector("#sede-logo-preview").innerHTML = sedeLogoPreviewMarkup();
        wrap.querySelector("#btn-sede-quitar-logo").addEventListener("click", quitarSedeLogo);
      }).catch(function () {
        U.toast("No se pudo procesar la imagen. Intenta con otro archivo.", "error");
      });
    });
    function quitarSedeLogo() {
      sedeLogoTemp = "";
      wrap.querySelector("#f_sede_logo").value = "";
      wrap.querySelector("#sede-logo-preview").innerHTML = sedeLogoPreviewMarkup();
    }
    var btnSedeQuitarLogo = wrap.querySelector("#btn-sede-quitar-logo");
    if (btnSedeQuitarLogo) btnSedeQuitarLogo.addEventListener("click", quitarSedeLogo);
    wrap.querySelector("#sede-form").addEventListener("submit", function (e) {
      e.preventDefault();
      var session = BIO_AUTH.getSession();
      var g = function (id) { return wrap.querySelector("#f_" + id).value.trim(); };
      var nombre = g("nombre");
      if (!nombre) { U.toast("Ponle un nombre a la sede.", "error"); return; }
      var datos = {
        nombre: nombre, ciudad: g("ciudad"), direccion: g("direccion"), telefono: U.leerTelefonoCompuesto(wrap, "sede_whatsapp"),
        branding: {
          activo: chkDiseno.checked,
          colorPrimario: wrap.querySelector("#f_sede_colorPrimario").value,
          colorSecundario: wrap.querySelector("#f_sede_colorSecundario").value,
          colorTextoMenu: wrap.querySelector("#f_sede_colorTextoMenu").value,
          colorTitulos: wrap.querySelector("#f_sede_colorTitulos").value,
          colorSubtitulos: wrap.querySelector("#f_sede_colorSubtitulos").value,
          colorBandaSeccion: wrap.querySelector("#f_sede_colorBandaSeccion").value,
          logoDataUrl: sedeLogoTemp,
          fuenteReporte: wrap.querySelector("#f_sede_fuenteReporte").value,
          tamanoFuenteReporte: parseInt(wrap.querySelector("#f_sede_tamanoFuenteReporte").value, 10) || 8
        }
      };
      if (editando) {
        if (wrap.querySelector("#f_activa")) datos.activa = wrap.querySelector("#f_activa").checked;
        C.actualizarSede(tenant, sede.id, datos);
        S.addAudit(session.tenantId, session.nombre, session.rol, "UPDATE_SEDE", "sede", sede.id, 'Actualizó la sede "' + nombre + '".');
      } else {
        var nueva = C.crearSede(tenant, datos);
        S.addAudit(session.tenantId, session.nombre, session.rol, "CREATE_SEDE", "sede", nueva.id, 'Creó la sede "' + nombre + '".');
      }
      S.updateTenant(tenant.id, { sedes: tenant.sedes });
      U.toast("Guardado.", "success");
      U.closeModal(wrap);
      onSaved();
    });
  }

  function abrirFormTomaMuestra(tenant, toma, onSaved) {
    var editando = !!toma;
    var sedes = C.sedesEfectivas(tenant);
    var wrap = U.openModal(
      '<h3 class="modal-title">' + (editando ? "Editar Toma de Muestra" : "Agregar Toma de Muestra") + "</h3>" +
      '<form id="toma-form"><div class="form-grid">' +
      F.inp("nombre", "Nombre (ej: Punto de toma Unicentro)", toma ? toma.nombre : "", true) +
      (tenant.multisede
        ? F.sel("sede", "Sede a la que pertenece", '<option value="">Sin sede (directo del laboratorio)</option>' +
            sedes.map(function (s) { return "<option value='" + s.id + "' " + (toma && toma.sedeId === s.id ? "selected" : "") + ">" + U.esc(s.nombre) + "</option>"; }).join(""))
        : "") +
      F.inp("direccion", "Dirección", toma ? toma.direccion : "") +
      F.inp("responsable", "Responsable (opcional)", toma ? toma.responsable : "") +
      "</div>" +
      (editando ? '<label class="checkbox-row"><input type="checkbox" id="f_activa" ' + (toma.activa !== false ? "checked" : "") + '/> Toma de muestra activa (aparece para elegir en órdenes nuevas)</label>' : "") +
      '<div class="flex gap-2 justify-between" style="margin-top:10px"><button type="button" class="btn btn-ghost" data-modal-close>Cancelar</button><button type="submit" class="btn btn-primary">' + U.icon("check") + " Guardar</button></div>" +
      "</form>"
    );
    wrap.querySelector("#toma-form").addEventListener("submit", function (e) {
      e.preventDefault();
      var session = BIO_AUTH.getSession();
      var g = function (id) { var el = wrap.querySelector("#f_" + id); return el ? el.value.trim() : ""; };
      var nombre = g("nombre");
      if (!nombre) { U.toast("Ponle un nombre a la toma de muestra.", "error"); return; }
      var datos = { nombre: nombre, sedeId: tenant.multisede ? g("sede") : "", direccion: g("direccion"), responsable: g("responsable") };
      if (editando) {
        if (wrap.querySelector("#f_activa")) datos.activa = wrap.querySelector("#f_activa").checked;
        C.actualizarTomaMuestra(tenant, toma.id, datos);
        S.addAudit(session.tenantId, session.nombre, session.rol, "UPDATE_TOMA_MUESTRA", "toma_muestra", toma.id, 'Actualizó la toma de muestra "' + nombre + '".');
      } else {
        var nueva = C.crearTomaMuestra(tenant, datos);
        S.addAudit(session.tenantId, session.nombre, session.rol, "CREATE_TOMA_MUESTRA", "toma_muestra", nueva.id, 'Creó la toma de muestra "' + nombre + '".');
      }
      S.updateTenant(tenant.id, { tomasMuestra: tenant.tomasMuestra });
      U.toast("Guardado.", "success");
      U.closeModal(wrap);
      onSaved();
    });
  }

  // ------------------------------------------------------------------
  // PERFILES DE IMPRESORA / TAMAÑO DE ETIQUETA (para stickers de muestra)
  // ------------------------------------------------------------------
  function perfilesEtiquetaCardHtml(tenant) {
    var perfiles = tenant.perfilesEtiqueta || [];
    return '<div class="card"><div class="card-header"><h3 class="card-title">🏷️ Impresoras y Tamaños de Etiqueta</h3></div>' +
      '<p class="text-muted" style="margin-top:0">Guarda aquí las impresoras/tamaños de sticker que uses (puede haber varias — una por área, por ejemplo). Al imprimir stickers de una orden, eliges cuál usar; el que marques como predeterminado sale seleccionado de una vez.</p>' +
      (perfiles.length
        ? '<div class="table-wrap"><table><thead><tr><th>Nombre</th><th>Tamaño</th><th>Predeterminado</th><th></th></tr></thead><tbody>' +
          perfiles.map(function (p) {
            return "<tr><td>" + U.esc(p.nombre) + "</td><td>" + p.anchoMm + " x " + p.altoMm + " mm</td>" +
              "<td>" + (p.predeterminado ? '<span class="badge badge-validado">Sí</span>' : "—") + "</td>" +
              '<td><button type="button" class="btn btn-ghost btn-sm" data-quitar-perfil-etiqueta="' + p.id + '">Eliminar</button></td></tr>';
          }).join("") + "</tbody></table></div>"
        : '<p class="text-muted" style="font-size:12.5px">Aún no has agregado ninguna — se está usando el tamaño estándar de BIOsoft (9 x 3,8 cm) mientras tanto.</p>') +
      '<button type="button" class="btn btn-outline btn-sm" id="btn-agregar-perfil-etiqueta" style="margin-top:10px">' + U.icon("plus") + " Agregar Impresora / Tamaño</button>" +
      "</div>";
  }

  function wirePerfilesEtiquetaCard(tenant, reabrir) {
    var btnAgregar = document.getElementById("btn-agregar-perfil-etiqueta");
    if (btnAgregar) btnAgregar.addEventListener("click", function () { abrirAgregarPerfilEtiqueta(tenant, reabrir); });
    document.querySelectorAll("[data-quitar-perfil-etiqueta]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var session = BIO_AUTH.getSession();
        var perfil = (tenant.perfilesEtiqueta || []).filter(function (p) { return p.id === btn.dataset.quitarPerfilEtiqueta; })[0];
        S.eliminarPerfilEtiqueta(tenant, btn.dataset.quitarPerfilEtiqueta);
        S.updateTenant(tenant.id, { perfilesEtiqueta: tenant.perfilesEtiqueta });
        if (perfil) S.addAudit(session.tenantId, session.nombre, session.rol, "REMOVE_LABEL_PROFILE", "catalogo", perfil.id, 'Eliminó el perfil de etiqueta "' + perfil.nombre + '".');
        U.toast("Perfil eliminado.", "success");
        reabrir();
      });
    });
  }

  // Orden de las Secciones en el Informe (ver Configuración → Diseño del
  // Reporte de Resultados → tenant.ordenSecciones, y C.ordenarSecciones/
  // moverSeccionOrden en catalog.js, usado por pdf.js al armar el informe
  // de resultados). Se repinta solo (no toda la pantalla de Configuración)
  // en cada clic, para no perder el scroll en un formulario largo.
  function wireOrdenSeccionesCard(tenant) {
    var box = document.getElementById("orden-secciones-box");
    if (!box) return;
    // Si el navegador todavía tiene en caché una versión vieja de
    // catalog.js (sin ordenarSecciones/moverSeccionOrden todavía), esto
    // quedaba en silencio como un recuadro vacío, sin ninguna pista de
    // qué pasó (bug real reportado: "no me deja seleccionar el orden" —
    // en realidad la lista nunca llegaba a pintarse). Ahora, si algo
    // falla al armar la lista, se avisa con un mensaje claro en vez de
    // quedar vacío sin explicación.
    if (typeof C.ordenarSecciones !== "function" || typeof C.moverSeccionOrden !== "function") {
      box.innerHTML = '<p class="text-muted">No se pudo cargar esta lista — hace falta refrescar la página (Ctrl+Shift+R / Cmd+Shift+R) para traer la última versión.</p>';
      return;
    }
    function render() {
      try {
        var todas = C.seccionesEfectivas(tenant);
        var porId = {};
        todas.forEach(function (s) { porId[s.id] = s; });
        var idsOrdenados = C.ordenarSecciones(todas.map(function (s) { return s.id; }), tenant);
        box.innerHTML = idsOrdenados.map(function (id, i) {
          var s = porId[id];
          if (!s) return "";
          return '<div class="flex gap-2 items-center" style="padding:6px 0;border-bottom:1px solid var(--border)">' +
            '<div class="flex gap-1">' +
            '<button type="button" class="btn btn-ghost btn-sm" data-mover-seccion="' + id + '" data-dir="-1" ' + (i === 0 ? "disabled" : "") + ' title="Subir">▲</button>' +
            '<button type="button" class="btn btn-ghost btn-sm" data-mover-seccion="' + id + '" data-dir="1" ' + (i === idsOrdenados.length - 1 ? "disabled" : "") + ' title="Bajar">▼</button>' +
            "</div><span>" + U.esc(s.nombre) + "</span></div>";
        }).join("");
        box.querySelectorAll("[data-mover-seccion]").forEach(function (b) {
          b.addEventListener("click", function () {
            var nuevoOrden = C.moverSeccionOrden(tenant, b.dataset.moverSeccion, parseInt(b.dataset.dir, 10));
            tenant.ordenSecciones = nuevoOrden;
            S.updateTenant(tenant.id, { ordenSecciones: nuevoOrden });
            render();
          });
        });
      } catch (err) {
        console.error("BIOsoft: no se pudo armar la lista de Orden de Secciones ->", err);
        box.innerHTML = '<p class="text-muted">No se pudo cargar esta lista — hace falta refrescar la página (Ctrl+Shift+R / Cmd+Shift+R) para traer la última versión.</p>';
      }
    }
    render();
  }

  // Lista de descuentos que cualquier usuario que no sea Administrador
  // puede elegir en Nueva Orden en vez de escribir uno libre (ver
  // campoDescuentoHtml en views-orders.js) — sin ninguno creado aquí, esos
  // usuarios no pueden aplicar ningún descuento en absoluto. Vive en
  // tenant.descuentosPreestablecidos — guardado y re-dibujado al instante
  // con cada cambio, igual que el resto de listas chicas de Configuración.
  function wireDescuentosPresetCard(tenant) {
    var box = document.getElementById("descuentos-preset-box");
    var btnAgregar = document.getElementById("btn-agregar-descuento-preset");
    if (!box || !btnAgregar) return;
    function render() {
      var presets = tenant.descuentosPreestablecidos || [];
      box.innerHTML = presets.length ? presets.map(function (d) {
        var etiqueta = d.tipo === "porcentaje" ? d.valor + "%" : "$" + Number(d.valor || 0).toLocaleString("es-CO") + " " + C.monedaBaseLabel(tenant);
        return '<div class="flex gap-2 items-center justify-between" style="padding:6px 0;border-bottom:1px solid var(--border)">' +
          "<span><b>" + U.esc(d.nombre) + "</b> — " + etiqueta + "</span>" +
          '<button type="button" class="btn btn-ghost btn-sm" data-quitar-descuento="' + d.id + '">' + U.icon("trash") + "</button>" +
          "</div>";
      }).join("") : '<p class="text-muted" style="margin:0">Aún no has creado ningún descuento preestablecido.</p>';
      box.querySelectorAll("[data-quitar-descuento]").forEach(function (b) {
        b.addEventListener("click", function () {
          S.eliminarDescuentoPreestablecido(tenant, b.dataset.quitarDescuento);
          S.updateTenant(tenant.id, { descuentosPreestablecidos: tenant.descuentosPreestablecidos });
          render();
        });
      });
    }
    btnAgregar.addEventListener("click", function () {
      var wrap = U.openModal(
        '<h3 class="modal-title">Agregar Descuento Preestablecido</h3>' +
        '<div class="field"><label>Nombre (lo que verá el cajero)</label><input id="dp-nombre" placeholder="Ej. Descuento Empleados"/></div>' +
        '<div class="form-grid">' +
        '<div class="field"><label>Tipo</label><select id="dp-tipo"><option value="porcentaje">Porcentaje (%)</option><option value="valor">Valor fijo</option></select></div>' +
        '<div class="field"><label>Valor</label><input id="dp-valor" type="number" step="any" min="0" placeholder="0"/></div>' +
        "</div>" +
        '<div class="flex gap-2 justify-between" style="margin-top:16px"><button class="btn btn-ghost" data-modal-close>Cancelar</button><button type="button" class="btn btn-primary" id="dp-guardar">' + U.icon("check") + " Agregar</button></div>"
      );
      wrap.querySelector("#dp-guardar").addEventListener("click", function () {
        var nombre = wrap.querySelector("#dp-nombre").value.trim();
        var tipo = wrap.querySelector("#dp-tipo").value;
        var valor = parseFloat(wrap.querySelector("#dp-valor").value) || 0;
        if (!nombre) { U.toast("Ponle un nombre al descuento.", "error"); return; }
        if (!valor) { U.toast("Indica el valor del descuento.", "error"); return; }
        S.agregarDescuentoPreestablecido(tenant, { nombre: nombre, tipo: tipo, valor: valor });
        S.updateTenant(tenant.id, { descuentosPreestablecidos: tenant.descuentosPreestablecidos });
        U.closeModal(wrap);
        render();
      });
    });
    render();
  }

  // Métodos de pago propios del laboratorio, además de los de siempre (ver
  // C.metodosPagoEfectivos/labelMetodoPago en catalog.js) — mismo patrón
  // que wireDescuentosPresetCard justo arriba.
  function wireMetodosPagoPersonalizadosCard(tenant) {
    var box = document.getElementById("metodos-pago-personalizados-box");
    var btnAgregar = document.getElementById("btn-agregar-metodo-pago");
    if (!box || !btnAgregar) return;
    function render() {
      var propios = tenant.metodosPagoPersonalizados || [];
      box.innerHTML = propios.length ? propios.map(function (m) {
        return '<div class="flex gap-2 items-center justify-between" style="padding:6px 0;border-bottom:1px solid var(--border)">' +
          "<span><b>" + U.esc(m.nombre) + '</b> <span class="text-muted" style="font-size:11.5px">(' + U.esc(m.codigo) + ")</span></span>" +
          '<button type="button" class="btn btn-ghost btn-sm" data-quitar-metodo-pago="' + U.esc(m.codigo) + '">' + U.icon("trash") + "</button>" +
          "</div>";
      }).join("") : '<p class="text-muted" style="margin:0">Aún no has agregado ningún método de pago propio.</p>';
      box.querySelectorAll("[data-quitar-metodo-pago]").forEach(function (b) {
        b.addEventListener("click", function () {
          if (!confirm('¿Quitar el método de pago "' + b.dataset.quitarMetodoPago + '"? Un pago que ya se registró con él sigue mostrándolo tal cual, solo deja de ofrecerse para pagos nuevos.')) return;
          S.eliminarMetodoPagoPersonalizado(tenant, b.dataset.quitarMetodoPago);
          S.updateTenant(tenant.id, { metodosPagoPersonalizados: tenant.metodosPagoPersonalizados });
          render();
        });
      });
    }
    btnAgregar.addEventListener("click", function () {
      var wrap = U.openModal(
        '<h3 class="modal-title">Agregar Método de Pago</h3>' +
        '<div class="field"><label>Nombre (lo que verá quien registre el pago)</label><input id="mp-nombre" placeholder="Ej. Zinli, Binance, Pago QR, Banco XYZ"/></div>' +
        '<div class="flex gap-2 justify-between" style="margin-top:16px"><button class="btn btn-ghost" data-modal-close>Cancelar</button><button type="button" class="btn btn-primary" id="mp-guardar">' + U.icon("check") + " Agregar</button></div>"
      );
      wrap.querySelector("#mp-guardar").addEventListener("click", function () {
        var nombre = wrap.querySelector("#mp-nombre").value.trim();
        if (!nombre) { U.toast("Ponle un nombre al método de pago.", "error"); return; }
        S.agregarMetodoPagoPersonalizado(tenant, nombre);
        S.updateTenant(tenant.id, { metodosPagoPersonalizados: tenant.metodosPagoPersonalizados });
        U.toast("Método de pago agregado.", "success");
        U.closeModal(wrap);
        render();
      });
    });
    render();
  }

  function abrirAgregarPerfilEtiqueta(tenant, onSaved) {
    var sugeridos = C.TAMANOS_ETIQUETA_SUGERIDOS;
    var wrap = U.openModal(
      '<h3 class="modal-title">Agregar Impresora / Tamaño de Etiqueta</h3>' +
      '<p class="text-muted" style="margin-top:0">BIOsoft genera el sticker ya ajustado a esta medida exacta y lo manda a imprimir por el navegador — funciona con cualquier impresora de etiquetas que ya tengas instalada en Windows (Xprinter, Zebra, TSC, etc.), solo necesitas el tamaño correcto de tu rollo.</p>' +
      '<form id="perfil-etiqueta-form">' +
      '<div class="field"><label>Nombre del perfil (ej. "Impresora de Recepción — Xprinter")</label><input id="f_nombrePerfil" list="impresoras-sugeridas" required/>' +
      '<datalist id="impresoras-sugeridas">' + C.IMPRESORAS_ETIQUETA_SUGERIDAS.map(function (o) { return "<option value='" + o + "'></option>"; }).join("") + "</datalist></div>" +
      '<div class="field"><label>Tamaño de la etiqueta</label><select id="f_tamanoPreset">' +
      sugeridos.map(function (t, i) { return "<option value='" + i + "'>" + U.esc(t.nombre) + " — " + t.anchoMm + " x " + t.altoMm + " mm</option>"; }).join("") +
      "<option value='personalizado'>Personalizado (otra medida)</option>" +
      "</select></div>" +
      '<div class="form-grid hidden" id="tamano-custom-box">' +
      '<div class="field"><label>Ancho (mm)</label><input type="number" id="f_anchoMm" min="10" step="0.1"/></div>' +
      '<div class="field"><label>Alto (mm)</label><input type="number" id="f_altoMm" min="10" step="0.1"/></div>' +
      "</div>" +
      '<div class="checkbox-row" style="margin-top:8px"><input type="checkbox" id="f_predeterminado"/><label style="margin:0" for="f_predeterminado">Usar como predeterminada</label></div>' +
      '<p class="text-muted" style="margin:6px 0 0;font-size:12px">Etiquetas muy pequeñas (menos de 2,5 cm de alto) imprimen menos información — solo N° de orden, paciente, tubo y código de barras — para que el texto siga siendo legible.</p>' +
      '<div class="flex gap-2 justify-between" style="margin-top:10px"><button type="button" class="btn btn-ghost" data-modal-close>Cancelar</button><button type="submit" class="btn btn-primary">' + U.icon("check") + " Guardar</button></div>" +
      "</form>"
    );
    wrap.querySelector("#f_tamanoPreset").addEventListener("change", function () {
      wrap.querySelector("#tamano-custom-box").classList.toggle("hidden", this.value !== "personalizado");
    });
    wrap.querySelector("#perfil-etiqueta-form").addEventListener("submit", function (e) {
      e.preventDefault();
      var nombre = wrap.querySelector("#f_nombrePerfil").value.trim();
      if (!nombre) { U.toast("Ponle un nombre al perfil.", "error"); return; }
      var presetVal = wrap.querySelector("#f_tamanoPreset").value;
      var anchoMm, altoMm;
      if (presetVal === "personalizado") {
        anchoMm = parseFloat(wrap.querySelector("#f_anchoMm").value);
        altoMm = parseFloat(wrap.querySelector("#f_altoMm").value);
        if (!anchoMm || !altoMm) { U.toast("Indica el ancho y el alto en milímetros.", "error"); return; }
      } else {
        var preset = sugeridos[parseInt(presetVal, 10)];
        anchoMm = preset.anchoMm; altoMm = preset.altoMm;
      }
      var session = BIO_AUTH.getSession();
      var nuevo = S.agregarPerfilEtiqueta(tenant, { nombre: nombre, anchoMm: anchoMm, altoMm: altoMm, predeterminado: wrap.querySelector("#f_predeterminado").checked });
      S.updateTenant(tenant.id, { perfilesEtiqueta: tenant.perfilesEtiqueta });
      S.addAudit(session.tenantId, session.nombre, session.rol, "ADD_LABEL_PROFILE", "catalogo", nuevo.id, 'Agregó el perfil de etiqueta "' + nombre + '" (' + anchoMm + " x " + altoMm + " mm).");
      U.toast("Perfil agregado.", "success");
      U.closeModal(wrap);
      onSaved();
    });
  }

  // ------------------------------------------------------------------
  // CONFIGURACIÓN DEL LABORATORIO
  // ------------------------------------------------------------------
  // Textarea de líneas "campoA | campoB" <-> arreglo de objetos — usado por
  // el editor de Servicios y Testimonios de "Página Web" (más abajo),
  // para no tener que armar una fila/botón "Agregar" por cada uno; una
  // línea por item es más rápido de escribir y de editar en bloque.
  function paresATexto(lista, campoA, campoB) {
    return (lista || []).map(function (x) { return (x[campoA] || "") + (x[campoB] ? " | " + x[campoB] : ""); }).join("\n");
  }
  function textoAPares(texto, campoA, campoB) {
    return (texto || "").split("\n").map(function (l) { return l.trim(); }).filter(Boolean).map(function (l) {
      var partes = l.split("|");
      var obj = {};
      obj[campoA] = (partes[0] || "").trim();
      obj[campoB] = (partes[1] || "").trim();
      return obj;
    });
  }

  window.BIO_VIEWS.config = function (root) {
    var session = BIO_AUTH.getSession();
    var tenant = S.getTenant(session.tenantId);
    var logoTemp = tenant.logoDataUrl;
    var logo2Temp = tenant.logoSecundarioDataUrl;
    var pwFotoHeroTemp = (tenant.paginaWeb && tenant.paginaWeb.fotoHero) || "";
    var pwFotoNosotrosTemp = (tenant.paginaWeb && tenant.paginaWeb.fotoNosotros) || "";
    var campos = tenant.camposReporte || {};

    // Publicidad de la función premium "Página Web" para un laboratorio que
    // todavía no la tiene autorizada (ver tenant.paginaWebAutorizada, que
    // solo el superadmin activa desde Laboratorios Cliente → Plan). En vez
    // de solo bloquear el checkbox con un mensaje seco, se aprovecha el
    // intento de marcarlo para mostrar el valor real de la función y
    // mandar la conversación directo a WhatsApp — mismo criterio de ventas
    // que "Resolver Límite de Usuarios" en Laboratorios Cliente.
    function abrirPromoPaginaWeb(tenant) {
      var msg = "Hola 👋 soy de " + (tenant && tenant.nombre ? tenant.nombre : "mi laboratorio") + " y quiero activar la Página Web real con consulta de resultados. ¿Me cuentan cómo la contrato?";
      var feats = [
        { ic: "🎨", t: "100% tuya y editable", d: "Tu logo, tus colores, servicios y testimonios — sin tocar código." },
        { ic: "🔐", t: "Portal de resultados", d: "El paciente consulta y descarga solo, con documento + código por WhatsApp." },
        { ic: "📍", t: "Mapa y dominio propio", d: "Ubicación con Google Maps, y hasta tu propio dominio (tulaboratorio.com)." },
        { ic: "📈", t: "Imagen de laboratorio grande", d: "Menos llamadas preguntando por resultados — se ve moderno y de vanguardia." }
      ];
      U.openModal(
        '<div style="margin:-26px -26px 16px;padding:28px 24px 22px;border-radius:var(--radius) var(--radius) 0 0;background:linear-gradient(135deg,#f97316,#db2777 65%,#7c3aed);color:#fff;text-align:center">' +
        '<span style="display:inline-block;background:rgba(255,255,255,.2);border:1px solid rgba(255,255,255,.35);color:#fff;font-size:11px;font-weight:800;letter-spacing:.03em;padding:4px 12px;border-radius:999px;margin-bottom:10px">💎 FUNCIÓN PREMIUM</span>' +
        '<h3 style="margin:0 0 4px;font-size:20px;font-weight:800;color:#fff">Lleva tu laboratorio a internet</h3>' +
        '<p style="margin:0;font-size:13px;color:rgba(255,255,255,.9)">Tu propia página web profesional, lista en minutos</p>' +
        "</div>" +
        '<div class="form-grid" style="margin-bottom:16px">' +
        feats.map(function (f) {
          return '<div style="background:var(--bg-soft,#f8fafc);border:1px solid #e2e8f0;border-radius:12px;padding:14px">' +
            '<div style="font-size:22px;margin-bottom:6px">' + f.ic + '</div>' +
            '<div style="font-weight:700;font-size:13px;margin-bottom:3px">' + f.t + '</div>' +
            '<div class="text-muted" style="font-size:12px;line-height:1.4">' + f.d + "</div></div>";
        }).join("") +
        "</div>" +
        '<p class="text-muted" style="text-align:center;font-size:12px;margin:0 0 14px">Escríbenos y te contamos el valor y cómo activarla para ' + U.esc((tenant && tenant.nombre) || "tu laboratorio") + '.</p>' +
        '<div class="flex gap-2 justify-between"><button class="btn btn-ghost" data-modal-close>Ahora no</button>' +
        '<a class="btn btn-whatsapp" href="https://wa.me/573505457420?text=' + encodeURIComponent(msg) + '" target="_blank" rel="noopener">' + U.icon("send") + " Quiero activarla</a></div>"
      );
    }

    function logoPreviewMarkup(dataUrl, removeAction) {
      if (!dataUrl) return '<span class="text-muted">Sin logo cargado</span>';
      return '<img src="' + dataUrl + '" style="height:52px;border-radius:8px;display:block;margin-bottom:4px"/>' +
        '<button type="button" class="btn btn-ghost btn-sm" data-action="' + removeAction + '" style="padding:2px 8px;font-size:11px">' + U.icon("trash") + " Quitar logo</button>";
    }

    function fotoPreviewMarkup(dataUrl, removeAction, placeholderTxt) {
      if (!dataUrl) return '<span class="text-muted" style="font-size:12px">' + placeholderTxt + "</span>";
      return '<img src="' + dataUrl + '" style="width:100%;max-width:280px;height:140px;object-fit:cover;border-radius:10px;display:block;margin-bottom:6px"/>' +
        '<button type="button" class="btn btn-ghost btn-sm" data-action="' + removeAction + '" style="padding:2px 8px;font-size:11px">' + U.icon("trash") + " Quitar foto</button>";
    }

    root.innerHTML =
      '<div class="card"><div class="card-header"><h3 class="card-title">📘 Manual de Usuario del Sistema</h3></div>' +
      '<p class="text-muted" style="margin-top:0">Guía paso a paso de cada módulo, con el logo y los colores de ' + U.esc(tenant.nombre || "tu laboratorio") + '. Ideal para capacitar a tu equipo o enviarla a un colaborador nuevo.</p>' +
      '<div class="flex gap-2 wrap">' +
      '<button type="button" class="btn btn-outline" id="btn-manual-descargar">' + U.icon("download") + ' Descargar PDF</button>' +
      '<button type="button" class="btn btn-primary" id="btn-manual-enviar">' + U.icon("send") + ' Enviar por WhatsApp o Correo</button>' +
      "</div></div>" +
      equiposCardHtml(tenant) +
      sedesCardHtml(tenant) +
      perfilesEtiquetaCardHtml(tenant) +
      '<form id="cfg-form">' +
      '<div class="card"><div class="card-header"><h3 class="card-title">Identidad y Datos del Laboratorio</h3></div>' +
        '<div class="form-grid">' +
          F.inp("nombre", "Nombre del Laboratorio", tenant.nombre, true) +
          F.inp("slogan", "Eslogan (aparece bajo el nombre en el encabezado de los resultados)", tenant.slogan) +
          F.inp("nit", "NIT / RIF / RUC", tenant.nit) +
          F.sel("pais", "País", ["CO", "VE", "EC"].map(function (p) { return '<option value="' + p + '" ' + (p === tenant.pais ? "selected" : "") + ">" + (p === "CO" ? "Colombia" : p === "VE" ? "Venezuela" : "Ecuador") + "</option>"; }).join("")) +
          '<div class="field"><label>Dirección (si es muy larga, sepárala en 2 líneas con Enter — así no se desborda en el encabezado de los resultados)</label><textarea id="f_direccion" rows="2">' + U.esc(tenant.direccion || "") + "</textarea></div>" +
          F.inp("telefonos", "Teléfonos", tenant.telefonos) +
          F.inp("email", "Correo del Laboratorio (aparece en reportes y documentos)", tenant.email) +
          F.inp("sitioWeb", "Sitio Web", tenant.sitioWeb) +
          // Resolución de Habilitación / Código REPS / Nivel de Complejidad
          // son conceptos regulatorios EXCLUSIVOS de Colombia (Resolución
          // 3100 y el sistema REPS del Ministerio de Salud) — no existen
          // como tales en Venezuela ni Ecuador, así que ahí solo
          // confundían al laboratorio pidiéndole datos que no tiene ni
          // necesita.
          (tenant.pais === "CO"
            ? F.inp("resolucionHabilitacion", "Resolución de Habilitación", tenant.resolucionHabilitacion) +
              F.inp("codigoREPS", "Código REPS / Registro Sanitario", tenant.codigoREPS) +
              F.sel("nivel", "Nivel de Complejidad", [1, 2].map(function (n) { return '<option value="' + n + '" ' + (n === tenant.nivel ? "selected" : "") + ">Nivel " + n + "</option>"; }).join(""))
            : "") +
          F.inp("bactNombre", "Bacteriólogo(a) Responsable", tenant.bacteriologoResponsable ? tenant.bacteriologoResponsable.nombre : "") +
          F.inp("bactRegistro", "Registro Profesional", tenant.bacteriologoResponsable ? tenant.bacteriologoResponsable.registro : "") +
        "</div>" +
        '<p class="text-muted" style="margin:2px 0 14px;font-size:12.5px">💡 El "Correo del Laboratorio" es el que verán los pacientes en los reportes y documentos — puede ser distinto del correo personal con el que cada usuario (administrador, ' + U.esc(C.rolLabel("bacteriologo", tenant.pais)) + ', etc.) inicia sesión. Para cambiar el correo de ingreso de un usuario, ve a "Usuarios del Laboratorio" → Editar.</p>' +
      "</div>" +
      '<div class="card"><div class="card-header"><h3 class="card-title">🎨 Marca e Identidad Visual</h3></div>' +
        '<div class="form-grid">' +
          '<div class="field"><label>Color Primario</label><input type="color" id="f_colorPrimario" value="' + (tenant.colorPrimario || "#f97316") + '"/></div>' +
          '<div class="field"><label>Color Secundario (fondo del menú)</label><input type="color" id="f_colorSecundario" value="' + (tenant.colorSecundario || "#2e1065") + '"/></div>' +
          '<div class="field"><label>Color del Texto del Menú</label>' +
            '<div class="flex gap-2" style="align-items:center">' +
              '<input type="color" id="f_colorTextoMenu" value="' + (tenant.colorTextoMenu || U.contrastColor(tenant.colorSecundario || "#2e1065")) + '"/>' +
              '<button type="button" class="btn btn-ghost btn-sm" id="btn-texto-auto">Automático</button>' +
            "</div>" +
          "</div>" +
          '<div class="field"><label>Color de Títulos</label>' +
            '<div class="flex gap-2" style="align-items:center">' +
              '<input type="color" id="f_colorTitulos" value="' + (tenant.colorTitulos || tenant.colorSecundario || "#2e1065") + '"/>' +
              '<button type="button" class="btn btn-ghost btn-sm" id="btn-titulos-auto">Automático</button>' +
            "</div>" +
          "</div>" +
          '<div class="field"><label>Color de Subtítulos</label>' +
            '<div class="flex gap-2" style="align-items:center">' +
              '<input type="color" id="f_colorSubtitulos" value="' + (tenant.colorSubtitulos || tenant.colorPrimario || "#f97316") + '"/>' +
              '<button type="button" class="btn btn-ghost btn-sm" id="btn-subtitulos-auto">Automático</button>' +
            "</div>" +
          "</div>" +
          '<div class="field"><label>Color de las Barras de Sección (informe de resultados)</label><input type="color" id="f_colorBandaSeccion" value="' + (tenant.colorBandaSeccion || tenant.colorPrimario || "#f97316") + '"/></div>' +
          '<div class="field"><label>Logo del Laboratorio</label><input type="file" id="f_logo" accept="image/*"/></div>' +
          '<div class="field"><label>Logo Secundario (opcional)</label><input type="file" id="f_logo2" accept="image/*"/></div>' +
          '<div class="field"><label>Tipografía del Reporte</label><select id="f_fuenteReporte">' +
            '<option value="helvetica"' + (!tenant.fuenteReporte || tenant.fuenteReporte === "helvetica" ? " selected" : "") + '>Helvetica (moderna, sin serifa)</option>' +
            '<option value="times"' + (tenant.fuenteReporte === "times" ? " selected" : "") + '>Times (clásica, con serifa)</option>' +
            '<option value="courier"' + (tenant.fuenteReporte === "courier" ? " selected" : "") + '>Courier (monoespaciada, tipo consola)</option>' +
          "</select></div>" +
          '<div class="field"><label>Tamaño de Letra del Reporte</label><select id="f_tamanoFuenteReporte">' +
            '<option value="7"' + (tenant.tamanoFuenteReporte === 7 ? " selected" : "") + '>Pequeña</option>' +
            '<option value="8"' + (!tenant.tamanoFuenteReporte || tenant.tamanoFuenteReporte === 8 ? " selected" : "") + '>Normal</option>' +
            '<option value="9"' + (tenant.tamanoFuenteReporte === 9 ? " selected" : "") + '>Grande</option>' +
            '<option value="10"' + (tenant.tamanoFuenteReporte === 10 ? " selected" : "") + '>Muy grande</option>' +
          "</select></div>" +
        "</div>" +
        '<p class="text-muted" style="margin:6px 0 0;font-size:12.5px">Ajusta aquí el color del texto del menú, de los títulos de cada sección (como "Identidad y Datos del Laboratorio") y de los subtítulos de cada recuadro (como "Marca e Identidad Visual") — todo se actualiza al instante en esta misma pantalla para que veas cómo queda antes de guardar.</p>' +
        '<div class="checkbox-row" style="margin-top:10px"><input type="checkbox" id="f_bandaSeccionSinColor" ' + (tenant.bandaSeccionSinColor ? "checked" : "") + '/><label style="margin:0" for="f_bandaSeccionSinColor">Barras de sección del informe sin color (solo texto en negrita con una línea fina)</label></div>' +
        '<p class="text-muted" style="margin:4px 0 0;font-size:12.5px">Por defecto, cada sección del informe de resultados (ej. "ENDOCRINOLOGÍA") sale en una barra sólida con el "Color de las Barras de Sección" de arriba (usa tu Color Primario si no le pones uno propio). Activa esta opción si prefieres un estilo más neutro/minimalista, sin ese bloque de color.</p>' +
        '<div class="flex gap-2 wrap" style="margin-top:8px" id="logos-preview-wrap">' +
        '<div><div class="text-muted" style="font-size:11px;margin-bottom:2px">Logo</div><div id="logo-preview">' + logoPreviewMarkup(logoTemp, "quitar-logo") + "</div></div>" +
        '<div><div class="text-muted" style="font-size:11px;margin-bottom:2px">Logo secundario</div><div id="logo2-preview">' + logoPreviewMarkup(logo2Temp, "quitar-logo2") + "</div></div>" +
        "</div>" +
        '<p class="text-muted" style="margin:8px 0 0;font-size:12.5px">El logo secundario es opcional — úsalo si tu laboratorio trabaja con un aliado (ej. otro laboratorio que procesa la muestra) y necesitas que su logo también aparezca en tus reportes, cotizaciones y recibos, junto al tuyo.</p>' +
        (tenant.multisede
          ? '<div class="field" style="margin-top:8px;max-width:360px"><label>¿Para qué sede aplica el logo secundario?</label><select id="f_logoSecundarioSedeId">' +
            '<option value="">Todas las sedes</option>' +
            C.sedesEfectivas(tenant).filter(function (s) { return s.activa !== false; }).map(function (s) {
              return '<option value="' + s.id + '" ' + (tenant.logoSecundarioSedeId === s.id ? "selected" : "") + ">" + U.esc(s.nombre) + "</option>";
            }).join("") +
            "</select>" +
            '<p class="text-muted" style="margin:4px 0 0;font-size:12px">Si tu acuerdo con el aliado es solo para una sede en particular (no para todo el laboratorio), elígela aquí — su logo solo aparecerá en el menú y los informes de ESA sede.</p></div>'
          : "") +
      "</div>" +
      '<div class="card"><div class="card-header"><h3 class="card-title">⚙️ Operación General</h3></div>' +
        '<div class="field" style="max-width:420px"><label>Ingreso del nombre del paciente</label><select id="f_ingresoNombrePaciente">' +
        '<option value="separado"' + (!tenant.ingresoNombrePaciente || tenant.ingresoNombrePaciente === "separado" ? " selected" : "") + '>Por partes (Primer Nombre, Segundo Nombre, Primer Apellido, Segundo Apellido)</option>' +
        '<option value="completo"' + (tenant.ingresoNombrePaciente === "completo" ? " selected" : "") + '>Un solo campo (Nombre Completo)</option>' +
        "</select></div>" +
        '<p class="text-muted" style="margin:4px 0 12px;font-size:12.5px">Con "Un solo campo", en Nuevo/Editar Paciente se escribe el nombre completo de una vez (ej. "Juan Carlos Pérez Gómez") y BIOsoft lo separa solo en nombres y apellidos — te muestra cómo quedó dividido antes de guardar, por si necesitas corregirlo. Internamente el dato se sigue guardando igual que con "Por partes" (nunca se pierde el detalle de cada nombre/apellido), así que puedes cambiar esta opción en cualquier momento sin afectar a los pacientes ya registrados.</p>' +
        '<div class="checkbox-row"><input type="checkbox" id="f_mostrarPrecioOrden" ' + (tenant.mostrarPrecioOrden ? "checked" : "") + '/><label style="margin:0" for="f_mostrarPrecioOrden">Permitir indicar el valor a cobrar al crear una orden</label></div>' +
        '<p class="text-muted" style="margin:4px 0 12px;font-size:12.5px">Actívalo si en tu laboratorio la persona que recibe al paciente (Recepción, un Bacteriólogo(a) o cualquiera que registre la orden) también le informa cuánto debe pagar en ese momento. Se queda desactivado por defecto — actívalo solo si lo necesitas.</p>' +
        '<div class="checkbox-row"><input type="checkbox" id="f_reportarCIM" ' + (tenant.reportarCIM ? "checked" : "") + '/><label style="margin:0" for="f_reportarCIM">Reportar Concentración Inhibitoria Mínima (CIM) en antibiogramas</label></div>' +
        '<p class="text-muted" style="margin:4px 0 0;font-size:12.5px">Actívalo solo si tu laboratorio determina la CIM (µg/mL) de cada antibiótico, además de Sensible/Intermedio/Resistente — agrega un campo opcional de CIM en la captura y el informe de todos los antibiogramas (Urocultivo, Hemocultivo, cultivos de secreción, Coprocultivo, etc.). Se queda desactivado por defecto, ya que muchos laboratorios trabajan solo con disco-difusión.</p>' +
        '<div class="checkbox-row"><input type="checkbox" id="f_calcularIndicesHematimetricos" ' + (tenant.calcularIndicesHematimetricos ? "checked" : "") + '/><label style="margin:0" for="f_calcularIndicesHematimetricos">Calcular automáticamente VCM, HCM y CHCM en el Cuadro Hemático</label></div>' +
        '<p class="text-muted" style="margin:4px 0 12px;font-size:12.5px">Actívalo si tu laboratorio hace el cuadro hemático de forma manual o si tu equipo no entrega estos índices — BIOsoft los calcula solo, a partir de Hemoglobina, Hematocrito y Eritrocitos (fórmulas estándar), y quedan como campos de solo lectura en la captura y marcados "(calculado)" en el informe. Se queda desactivado por defecto: si tu equipo ya entrega VCM/HCM/CHCM directamente, déjalo así y síguelos digitando igual que siempre.</p>' +
        '<div class="checkbox-row"><input type="checkbox" id="f_pdfAnexoHabilitado" ' + (tenant.pdfAnexoHabilitado ? "checked" : "") + '/><label style="margin:0" for="f_pdfAnexoHabilitado">Permitir anexar el PDF que genera el equipo, como respaldo del resultado</label></div>' +
        '<p class="text-muted" style="margin:4px 0 12px;font-size:12.5px">Actívalo si tu laboratorio tiene equipos (ej. inmunoanálisis, biología molecular) que generan su propio informe en PDF y quieres dejarlo anexado al informe final, sin marcar el examen como remitido a un laboratorio externo. No todos los exámenes lo necesitan: una vez activado, elige examen por examen cuáles lo permiten desde Catálogo → Valores de Referencia. Se queda desactivado por defecto — si tu laboratorio no usa esto, nadie ve el campo adicional al capturar resultados.</p>' +
      "</div>" +
      '<div class="card"><div class="card-header"><h3 class="card-title">🧾 Facturación y Recibos</h3></div>' +
        '<div class="checkbox-row"><input type="checkbox" id="f_reciboConvenioComoCredito" ' + (tenant.reciboConvenioComoCredito ? "checked" : "") + '/><label style="margin:0" for="f_reciboConvenioComoCredito">Recibo de Pago detallado (Valor Unitario por examen; convenios como crédito, sin método de pago)</label></div>' +
        '<p class="text-muted" style="margin:4px 0 12px;font-size:12.5px">Actívalo para que el Recibo de Pago muestre el precio de cada examen (columna "Valor Unitario" en vez de "Sección"). Si la orden pertenece a un convenio, el recibo muestra el nombre del convenio arriba, no pide método de pago (todo convenio se maneja a crédito) y dice "Saldo a Cargo del Convenio" en vez de "Pagado". Si es particular, se agrega el desglose de Valor Total / Abono / Saldo junto al método de pago.</p>' +
        '<div class="field" style="max-width:420px"><label>Formato de Factura / Recibo</label><select id="f_formatoFactura">' +
        '<option value="biosoft"' + (!tenant.formatoFactura || tenant.formatoFactura === "biosoft" ? " selected" : "") + '>Recibo de Pago BIOsoft (el de siempre)</option>' +
        '<option value="clasica"' + (tenant.formatoFactura === "clasica" ? " selected" : "") + '>Factura Estilo Clásico (código / descripción / precio / cant. / importe, con N° de Factura)</option>' +
        "</select></div>" +
        '<p class="text-muted" style="margin:4px 0 12px;font-size:12.5px">Con "Factura Estilo Clásico", al generar el Recibo de Pago de una orden por primera vez se abre un formulario para revisar el código, precio y cantidad de cada examen (por si necesitas facturar más de una unidad de un mismo examen) y agregar descuento, impuesto y observaciones — igual que una factura de venta tradicional. Solo se pide una vez por orden: al reenviarla, se reutiliza lo que ya se armó.</p>' +
        '<div class="field" style="max-width:420px"><label>Exámenes en la Factura / Recibo</label><select id="f_facturaAgrupacion">' +
        '<option value="examen"' + (!tenant.facturaAgrupacion || tenant.facturaAgrupacion === "examen" ? " selected" : "") + '>Un renglón por examen (el de siempre)</option>' +
        '<option value="familia"' + (tenant.facturaAgrupacion === "familia" ? " selected" : "") + '>Agrupados por sección/familia (Hematología, Química Sanguínea, etc.)</option>' +
        "</select></div>" +
        '<p class="text-muted" style="margin:4px 0 12px;font-size:12.5px">Cuando una orden tiene muchos exámenes (ej. un perfil o chequeo completo), agrupar por sección/familia deja la Factura o Recibo más corto y ordenado: una sola línea por sección (ej. "Química Sanguínea") con la suma de sus exámenes y, debajo, el detalle de cuáles incluye — en vez de un renglón por cada uno. Aplica tanto al Recibo de Pago de siempre como a la Factura Estilo Clásico (ahí puedes seguir ajustando el precio de cada sección agrupada antes de generarla, igual que hoy con cada examen).</p>' +
        '<div class="checkbox-row"><input type="checkbox" id="f_facturaConMembrete" ' + (tenant.facturaConMembrete !== false ? "checked" : "") + '/><label style="margin:0" for="f_facturaConMembrete">Incluir el membrete (logo, nombre y datos del laboratorio) en la Factura / Recibo</label></div>' +
        '<p class="text-muted" style="margin:4px 0 12px;font-size:12.5px">Desactívalo si vas a imprimir sobre un papel que ya viene membretado de fábrica — muy común en Venezuela con la "Forma Libre" numerada por el SENIAT (logo, RIF y N° de Factura ya impresos de la imprenta, como en tu ejemplo). Con esta opción apagada, BIOsoft NO dibuja ningún logo, dato del laboratorio ni número de factura/recibo propio — eso lo duplicaría o entraría en conflicto con el número oficial que ya trae tu hoja — el documento sale solo con los datos de la orden (cliente, exámenes, totales). Esto no afecta al Informe de Resultados ni a la Cotización, que tienen su propia opción de membrete más abajo.</p>' +
        '<div class="form-grid">' +
        '<div class="field"><label>Tamaño de la hoja</label><select id="f_facturaPapelTamano">' +
        '<option value="carta"' + ((!tenant.facturaPapelTamano || tenant.facturaPapelTamano === "carta") ? " selected" : "") + '>Carta (21,6 x 27,9 cm)</option>' +
        '<option value="oficio"' + (tenant.facturaPapelTamano === "oficio" ? " selected" : "") + '>Oficio (21,6 x 33 cm)</option>' +
        '<option value="media_carta"' + (tenant.facturaPapelTamano === "media_carta" ? " selected" : "") + '>Media Carta (14 x 21,6 cm)</option>' +
        '<option value="personalizado"' + (tenant.facturaPapelTamano === "personalizado" ? " selected" : "") + '>Personalizado (otra medida)</option>' +
        "</select></div>" +
        '<div class="field"><label>Orientación de impresión</label><select id="f_facturaPapelOrientacion">' +
        '<option value="vertical"' + (tenant.facturaPapelOrientacion !== "horizontal" ? " selected" : "") + '>Vertical</option>' +
        '<option value="horizontal"' + (tenant.facturaPapelOrientacion === "horizontal" ? " selected" : "") + '>Horizontal</option>' +
        "</select></div>" +
        "</div>" +
        '<div class="form-grid' + (tenant.facturaPapelTamano === "personalizado" ? "" : " hidden") + '" id="factura-papel-custom-box">' +
        '<div class="field"><label>Ancho (cm)</label><input type="text" inputmode="decimal" id="f_facturaPapelAnchoCm" value="' + (tenant.facturaPapelAnchoCm || "") + '"/></div>' +
        '<div class="field"><label>Alto (cm)</label><input type="text" inputmode="decimal" id="f_facturaPapelAltoCm" value="' + (tenant.facturaPapelAltoCm || "") + '"/></div>' +
        "</div>" +
        '<p class="text-muted" style="margin:4px 0 12px;font-size:12.5px">Elige el tamaño y la orientación con que se imprime tu Factura / Recibo de Caja — ej. "Media Carta" para un talonario más corto y económico (con o sin membrete), u "Oficio" si tu laboratorio imprime en ese tamaño. Si vas a imprimir sobre un papel pre-impreso que no coincide con ninguna medida de la lista, elige "Personalizado" y mide tú mismo el ancho y el alto de tu hoja (siempre en vertical, sin importar la orientación que vayas a usar — para eso está el campo de Orientación). No afecta al Informe de Resultados ni a la Cotización, que siempre salen en tamaño carta.</p>' +
        '<div id="factura-sin-membrete-opciones" class="' + (tenant.facturaConMembrete === false ? "" : "hidden") + '" style="margin:0 0 12px;padding-left:2px">' +
        '<div class="field" style="max-width:320px"><label>Espacio en blanco arriba de la hoja (cm)</label><input type="text" inputmode="decimal" id="f_facturaEspacioSuperior" value="' + (tenant.facturaMembreteEspacioSuperior != null ? tenant.facturaMembreteEspacioSuperior : 4.5) + '"/></div>' +
        '<p class="text-muted" style="margin:4px 0 12px;font-size:12.5px">Mide desde el borde superior de tu hoja pre-impresa hasta donde termina el encabezado (logo, RIF, N° de Factura…) y pon esa medida aquí — el contenido que genera BIOsoft (datos del cliente, exámenes, totales) empezará justo ahí debajo, para no pisar lo que ya está impreso. Imprime una hoja de prueba y ajusta el número si no queda exacto.</p>' +
        '<div class="field" style="max-width:320px"><label>Espacio en blanco abajo de la hoja (cm)</label><input type="text" inputmode="decimal" id="f_facturaEspacioInferior" value="' + (tenant.facturaMembreteEspacioInferior != null ? tenant.facturaMembreteEspacioInferior : 0) + '"/></div>' +
        '<p class="text-muted" style="margin:4px 0 0;font-size:12.5px">Mide desde el borde inferior de tu hoja pre-impresa hasta donde empieza el pie de página ya impreso (términos, totales, firma, etc.) y pon esa medida aquí — BIOsoft no imprimirá nada de ahí para abajo, para no pisarlo. Déjalo en 0 si tu hoja no tiene nada impreso al pie.</p>' +
        "</div>" +
        '<div class="field" style="max-width:420px"><label>Formato del N° de Orden</label><select id="f_formatoNumeroOrden">' +
        Object.keys(S.FORMATOS_NUMERO_ORDEN).map(function (k) { return '<option value="' + k + '" ' + ((tenant.formatoNumeroOrden || "diario") === k ? "selected" : "") + '>' + U.esc(S.FORMATOS_NUMERO_ORDEN[k].nombre) + "</option>"; }).join("") +
        "</select></div>" +
        '<p class="text-muted" style="margin:4px 0 0;font-size:12.5px">Elige cómo se numeran las nuevas órdenes de tu laboratorio. Cambiar el formato no afecta el número de las órdenes ya creadas — solo aplica a las que se creen de aquí en adelante.</p>' +
        '<div class="action-menu-group-title">Impuestos</div>' +
        '<div class="checkbox-row"><input type="checkbox" id="f_cobraIva" ' + (tenant.cobraIva ? "checked" : "") + '/><label style="margin:0" for="f_cobraIva">Discriminar impuesto en el Recibo de Pago / Factura</label></div>' +
        '<p class="text-muted" style="margin:4px 0 10px;font-size:12.5px">Actívalo si tu laboratorio debe mostrar el impuesto por separado en el Recibo de Pago / Factura. El Valor a Cobrar de cada orden se sigue digitando igual que siempre (el precio final que paga el paciente, con el impuesto ya incluido) — al activar esto, el documento simplemente desglosa ese mismo total en Subtotal + Impuesto + Total, sin cobrarle nada extra al paciente. El nombre y el porcentaje son libres: en Colombia, Ecuador y Venezuela se llama "IVA", pero puedes escribir el que use tu país o tu régimen tributario — y si tu servicio está excluido o exento, déjalo en 0% con un nombre como "IVA (Excluido)" para que se note claro en el documento en vez de ocultar la línea. Se queda desactivado por defecto — confírmalo con tu contador antes de activarlo.</p>' +
        '<div id="iva-porcentaje-row" class="form-grid ' + (tenant.cobraIva ? "" : "hidden") + '" style="max-width:420px;margin:0 0 12px">' +
        '<div class="field"><label>Nombre del Impuesto</label><input type="text" id="f_nombreImpuesto" maxlength="30" placeholder="Ej: IVA" value="' + U.esc(tenant.nombreImpuesto || C.nombreImpuestoSugerido(tenant.pais)) + '"/></div>' +
        '<div class="field"><label>Porcentaje (%)</label><input type="number" id="f_porcentajeIva" min="0" max="100" step="0.01" value="' + (tenant.porcentajeIva != null ? tenant.porcentajeIva : C.porcentajeIvaSugerido(tenant.pais)) + '"/></div>' +
        '</div>' +
        '<div class="action-menu-group-title">Cuota Administrativa (opcional)</div>' +
        '<div class="field" style="max-width:260px"><label>Valor a cobrar por la Cuota Administrativa</label><input type="number" id="f_cuotaAdministrativaValor" min="0" step="0.01" value="' + (tenant.cuotaAdministrativaValor || "") + '"/></div>' +
        '<p class="text-muted" style="margin:4px 0 0;font-size:12.5px">Si defines un valor aquí, vas a poder incluir la Cuota Administrativa como cargo adicional opcional al crear o editar una orden, y aparecerá como línea aparte tanto en el Recibo de Pago como en la Factura. Déjalo vacío o en 0 si tu laboratorio no cobra ninguna cuota administrativa.</p>' +
        '<div class="action-menu-group-title">Descuentos Preestablecidos (opcional)</div>' +
        '<p class="text-muted" style="margin-top:0;font-size:12.5px">Solo el Administrador puede aplicar un descuento libre al crear una orden — cualquier otro usuario (Bacteriólogo(a), Recepción/Auxiliar, Cajero(a)) solo puede elegir entre los descuentos que crees aquí. Si no creas ninguno, esos usuarios no van a poder aplicar ningún descuento.</p>' +
        '<div id="descuentos-preset-box" style="margin-bottom:10px"></div>' +
        '<button type="button" class="btn btn-outline btn-sm" id="btn-agregar-descuento-preset">' + U.icon("plus") + " Agregar Descuento</button>" +
        '<div class="action-menu-group-title">Métodos de Pago</div>' +
        '<p class="text-muted" style="margin-top:0;font-size:12.5px">Efectivo, Transferencia, Tarjeta Débito/Crédito' + (tenant.pais === "VE" ? ", Pago Móvil, Zelle y Cashea" : " y Zelle") + ' ya están disponibles siempre, en toda orden y cotización. Si tu laboratorio recibe pagos por otro medio (ej. Zinli, Binance, Pago QR, un banco en particular), agrégalo aquí y va a aparecer junto a los de siempre al registrar un pago — y en el desglose del Cierre de Caja.</p>' +
        '<div id="metodos-pago-personalizados-box" style="margin-bottom:10px"></div>' +
        '<button type="button" class="btn btn-outline btn-sm" id="btn-agregar-metodo-pago">' + U.icon("plus") + " Agregar Método de Pago</button>" +
        // "Cashea" (financiera de compra-ahora-paga-después muy usada en
        // Venezuela) ya aparece como método de pago disponible para
        // cualquier laboratorio de Venezuela (ver metodosPagoDisponibles()
        // en views-orders.js) — este campo, exclusivo también de
        // Venezuela, deja definir un recargo (%) que se le suma al valor a
        // pagar del Recibo/Factura cuando el cliente elige pagar con
        // Cashea, para cubrir la comisión que Cashea le cobra al
        // laboratorio. 0 o vacío significa "sin recargo".
        (tenant.pais === "VE"
          ? '<div class="action-menu-group-title">Cashea (opcional)</div>' +
            '<div class="field" style="max-width:260px"><label>Recargo por pago con Cashea (%)</label><input type="number" id="f_casheaRecargoPorcentaje" min="0" max="100" step="0.1" value="' + (tenant.casheaRecargoPorcentaje || "") + '"/></div>' +
            '<p class="text-muted" style="margin:4px 0 0;font-size:12.5px">Si defines un porcentaje aquí, cuando se elija "Cashea" como método de pago (en una orden o en el Cotizador), el precio de cada examen sube automáticamente ese porcentaje — repartido DENTRO del precio de cada examen, nunca como una línea aparte visible: el cliente nunca ve en el recibo ni en la factura que hubo un aumento por el método de pago. El detalle exacto de cuánto se cobró de más (examen por examen, con totales del periodo) solo lo puede ver el Administrador, en Cotizaciones → "💳 Informe Cashea". Déjalo vacío o en 0 si tu laboratorio no cobra ningún recargo por Cashea.</p>'
          : "") +
      "</div>" +
      '<div class="card"><div class="card-header"><h3 class="card-title">🌐 Página Web (sitio real, con consulta de resultados)' + (tenant.paginaWebAutorizada ? "" : ' <span class="badge" style="background:#fef3c7;color:#92400e;font-weight:700;vertical-align:middle">🔒 Premium</span>') + '</h3></div>' +
        '<p class="text-muted" style="margin:0 0 12px;font-size:12.5px">Tu propia página web pública (sitio-web.html), con tus secciones, tu ubicación en el mapa y un portal para que cada paciente consulte y descargue su resultado con su documento y el código que le enviamos por WhatsApp al crear su orden. 100% editable desde aquí, sin tocar código.</p>' +
        '<div class="checkbox-row"><input type="checkbox" id="f_pw_activo" ' + (tenant.paginaWeb && tenant.paginaWeb.activo ? "checked" : "") + '/><label style="margin:0" for="f_pw_activo">Activar mi Página Web real</label></div>' +
        '<p class="text-muted" style="margin:4px 0 12px;font-size:12.5px">Con esto activado, cada orden nueva genera su propio código de consulta (se envía por WhatsApp al crearla y queda impreso en el Recibo/Factura), y "Enviar Resultados" publica el PDF para que el paciente lo descargue solo.</p>' +
        '<div id="pw-campos-box" class="' + (tenant.paginaWeb && tenant.paginaWeb.activo ? "" : "hidden") + '">' +
        '<div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:10px;padding:12px 14px;margin-bottom:14px;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">' +
        '<div><div style="font-weight:700;font-size:13px">🔗 Tu Página Web ya está publicada aquí:</div><div class="text-muted" style="font-size:12px;word-break:break-all" id="pw-link-texto"></div></div>' +
        '<div class="flex gap-2"><a href="#" target="_blank" rel="noopener" class="btn btn-outline btn-sm" id="btn-pw-abrir">' + U.icon("eye") + ' Abrir</a>' +
        '<button type="button" class="btn btn-primary btn-sm" id="btn-pw-copiar">' + U.icon("clipboard") + " Copiar enlace</button></div>" +
        "</div>" +
        // El código de consulta solo se genera al CREAR una orden con la
        // Página Web ya activa — las órdenes de ANTES de activarla se
        // quedan sin código para siempre, y sus pacientes nunca podrían
        // consultar ahí un resultado que de hecho ya está validado. Este
        // botón las recorre todas, les genera el código y las publica, de
        // una sola vez (ver backfillCodigosYPublicarPaginaWeb en
        // views-reports.js) — pensado sobre todo para el momento en que un
        // laboratorio activa la Página Web por primera vez con órdenes
        // atrasadas, pero puede volver a correrse cuando sea sin ningún
        // riesgo (las que ya tienen código simplemente se saltan).
        '<div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:10px;padding:12px 14px;margin-bottom:14px;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">' +
        '<div><div style="font-weight:700;font-size:13px">📋 Resultados anteriores sin código de consulta</div>' +
        '<div class="text-muted" style="font-size:12px" id="pw-backfill-texto">Genera el código y publica en tu Página Web las órdenes validadas que se crearon antes de activarla (o que por algún motivo se quedaron sin código).</div></div>' +
        '<button type="button" class="btn btn-primary btn-sm" id="btn-pw-backfill">' + U.icon("send") + " Generar y publicar los pendientes</button>" +
        "</div>" +
        '<div class="form-grid">' +
        '<div class="field"><label>Dominio propio (opcional)</label><input id="f_pw_dominio" placeholder="Ej. laboratoriodivinamisericordia.com" value="' + U.esc((tenant.paginaWeb && tenant.paginaWeb.dominio) || "") + '"/></div>' +
        "</div>" +
        '<p class="text-muted" style="margin:4px 0 12px;font-size:12.5px">Déjalo vacío mientras configuras el dominio con tu proveedor — mientras tanto, el enlace que se envía a tus pacientes sigue funcionando igual, alojado por BIOsoft (bioauditoria.com/biosoft/sitio-web.html?t=' + U.esc(tenant.id) + "). Cuando tengas el dominio, pégalo aquí y apúntalo (registro CNAME) a bioauditoria.com — te ayudamos con ese paso si lo necesitas.</p>" +
        '<div class="field"><label>¿Tu sitio web lo hiciste aparte de BIOsoft? (opcional)</label><input id="f_pw_urlexterna" placeholder="Ej. https://tulaboratorio.vercel.app" value="' + U.esc((tenant.paginaWeb && tenant.paginaWeb.urlExterna) || "") + '"/></div>' +
        '<p class="text-muted" style="margin:4px 0 12px;font-size:12.5px">Si ya tienes tu propia página (ej. hecha en Vercel, Wix u otro) con tu propio portal de consulta de resultados, pega aquí su dirección completa — se usará esa en vez de la de arriba, en el recibo, el código de consulta y los mensajes de WhatsApp a tus pacientes. Sirve también como dirección temporal mientras compras tu dominio propio. Déjalo vacío si tu Página Web es la que armaste aquí mismo en BIOsoft.</p>' +
        '<div class="field"><label>Título principal (hero)</label><input id="f_pw_herotitulo" placeholder="Ej. Tu salud en buenas manos, resultados en los que puedes confiar" value="' + U.esc((tenant.paginaWeb && tenant.paginaWeb.heroTitulo) || "") + '"/></div>' +
        '<div class="field"><label>Subtítulo / frase de bienvenida</label><textarea id="f_pw_herosubtitulo" rows="2" placeholder="Ej. Más de 15 años al servicio de tu familia, con tecnología de punta.">' + U.esc((tenant.paginaWeb && tenant.paginaWeb.heroSubtitulo) || "") + "</textarea></div>" +
        '<div class="field"><label>Banner publicitario arriba del todo (opcional)</label><input id="f_pw_banner" placeholder="Ej. 🎉 20% de descuento en Chequeo Ejecutivo este mes" value="' + U.esc((tenant.paginaWeb && tenant.paginaWeb.bannerTexto) || "") + '"/></div>' +
        '<p class="text-muted" style="margin:4px 0 12px;font-size:12.5px">Una franja de color arriba de toda la página, con este texto — al hacer clic abre WhatsApp con el mismo mensaje. Déjalo vacío para no mostrar ningún banner.</p>' +
        '<div class="field"><label>Foto de portada (opcional)</label><input type="file" id="f_pw_fotohero" accept="image/*"/><div id="pw-foto-hero-preview" style="margin-top:8px">' + fotoPreviewMarkup(pwFotoHeroTemp, "quitar-pw-foto-hero", "Sin foto — se muestra un ícono genérico mientras tanto") + "</div></div>" +
        '<p class="text-muted" style="margin:4px 0 12px;font-size:12.5px">Aparece al lado del título principal. Una foto del laboratorio, el equipo o las instalaciones queda mejor que el ícono genérico.</p>' +
        '<div class="field"><label>Sobre tu laboratorio (sección "Tecnología")</label><textarea id="f_pw_sobrenosotros" rows="3" placeholder="Cuéntales qué los hace diferentes: equipos, experiencia, calidad...">' + U.esc((tenant.paginaWeb && tenant.paginaWeb.sobreNosotros) || "") + "</textarea></div>" +
        '<div class="field"><label>Foto de "Sobre Nosotros" (opcional)</label><input type="file" id="f_pw_fotonosotros" accept="image/*"/><div id="pw-foto-nosotros-preview" style="margin-top:8px">' + fotoPreviewMarkup(pwFotoNosotrosTemp, "quitar-pw-foto-nosotros", "Sin foto — se muestra un ícono genérico mientras tanto") + "</div></div>" +
        '<p class="text-muted" style="margin:4px 0 12px;font-size:12.5px">Aparece al lado del texto "Sobre Nosotros" — ideal una foto de tus equipos o del laboratorio por dentro.</p>' +
        '<div class="field"><label>Ubicación en Google Maps</label><input id="f_pw_mapsquery" placeholder="Pega tu dirección o el enlace de Google Maps" value="' + U.esc((tenant.paginaWeb && tenant.paginaWeb.mapsQuery) || "") + '"/></div>' +
        '<p class="text-muted" style="margin:4px 0 12px;font-size:12.5px">Puedes pegar tu dirección completa (ej. "Cra 10 # 20-30, Ciudad") o, si quieres el pin exacto, abre tu ubicación en Google Maps, dale "Compartir" y pega aquí el enlace que te da.</p>' +
        '<div class="field"><label>Horario de Atención (opcional)</label><textarea id="f_pw_horario" rows="2" placeholder="Un renglón por línea, así:&#10;Lunes a Viernes: 7:00am - 5:00pm&#10;Sábados: 7:00am - 12:00pm">' + U.esc((tenant.paginaWeb && tenant.paginaWeb.horario) || "") + "</textarea></div>" +
        '<p class="text-muted" style="margin:4px 0 12px;font-size:12.5px">Aparece en el pie de página de tu sitio, y la primera línea también arriba del todo, junto a tus redes sociales.</p>' +
        '<div class="field"><label>Cifras destacadas (opcional)</label><textarea id="f_pw_stats" rows="3" placeholder="Hasta 3, una por línea, así: Valor | Descripción corta&#10;Ej: 15+ | Años de experiencia&#10;Ej: 24h | Entrega de resultados">' + U.esc(paresATexto(tenant.paginaWeb && tenant.paginaWeb.stats, "valor", "etiqueta")) + "</textarea></div>" +
        '<p class="text-muted" style="margin:4px 0 12px;font-size:12.5px">Salen destacadas en la portada (ej. "15+ | Años de experiencia"). Déjalo vacío para mostrar unas genéricas mientras tanto.</p>' +
        '<div class="form-grid">' +
        '<div class="field"><label>Facebook (enlace, opcional)</label><input id="f_pw_facebook" placeholder="https://facebook.com/tulaboratorio" value="' + U.esc((tenant.paginaWeb && tenant.paginaWeb.facebook) || "") + '"/></div>' +
        '<div class="field"><label>Instagram (enlace, opcional)</label><input id="f_pw_instagram" placeholder="https://instagram.com/tulaboratorio" value="' + U.esc((tenant.paginaWeb && tenant.paginaWeb.instagram) || "") + '"/></div>' +
        '<div class="field"><label>TikTok (enlace, opcional)</label><input id="f_pw_tiktok" placeholder="https://tiktok.com/@tulaboratorio" value="' + U.esc((tenant.paginaWeb && tenant.paginaWeb.tiktok) || "") + '"/></div>' +
        "</div>" +
        '<div class="field"><label>Servicios / exámenes destacados</label><textarea id="f_pw_servicios" rows="5" placeholder="Un servicio por línea, así: Nombre | Descripción corta&#10;Ej: Hematología | Cuadro hemático, VSG y más.">' + U.esc(paresATexto(tenant.paginaWeb && tenant.paginaWeb.servicios, "nombre", "desc")) + "</textarea></div>" +
        '<p class="text-muted" style="margin:4px 0 12px;font-size:12.5px">Un servicio por línea: nombre, una barra vertical " | ", y la descripción corta. Déjalo vacío para mostrar una lista genérica mientras lo completas.</p>' +
        '<div class="field"><label>Testimonios (opcional)</label><textarea id="f_pw_testimonios" rows="4" placeholder="Un testimonio por línea, así: Texto del testimonio | Nombre del paciente">' + U.esc(paresATexto(tenant.paginaWeb && tenant.paginaWeb.testimonios, "texto", "nombre")) + "</textarea></div>" +
        "</div>" +
      "</div>" +
      '<div class="card"><div class="card-header"><h3 class="card-title">Diseño del Informe de Resultados</h3></div>' +
        '<div class="checkbox-row"><input type="checkbox" id="f_logoGrandeReporte" ' + (tenant.logoGrandeReporte ? "checked" : "") + '/><label style="margin:0" for="f_logoGrandeReporte">Mostrar tu logo grande y centrado en el encabezado del informe, como un membrete</label></div>' +
        '<p class="text-muted" style="margin:4px 0 12px;font-size:12.5px">En vez del logo chico a la izquierda, tu logo sale grande y centrado arriba de la página, con el nombre de tu laboratorio también centrado debajo — un encabezado tipo membrete. Necesitas tener un logo cargado arriba para que se vea.</p>' +
        '<div id="logo-grande-opciones" class="hidden" style="margin:0 0 12px;padding-left:2px">' +
        '<div class="checkbox-row"><input type="checkbox" id="f_logoAnchoCompleto" ' + (tenant.logoAnchoCompleto ? "checked" : "") + '/><label style="margin:0" for="f_logoAnchoCompleto">Que el logo ocupe todo el ancho de la hoja (en vez de un cuadro chico)</label></div>' +
        '<p class="text-muted" style="margin:4px 0 10px;font-size:12.5px">Para que se vea bien grande y nítido, sube un logo horizontal (más ancho que alto — como el que ya usas en tus recibos de papel), en formato PNG con fondo transparente si lo tienes. El sistema respeta las proporciones reales del archivo: no importa el tamaño exacto en píxeles, solo que sea horizontal para aprovechar bien el ancho.</p>' +
        '<div id="logo-ancho-pct-row" class="hidden field" style="margin:0 0 12px">' +
        '<label for="f_logoAnchoPorcentaje">Tamaño del logo: <span id="logo-ancho-pct-valor">' + (tenant.logoAnchoPorcentaje || 55) + '</span>% del ancho de la hoja</label>' +
        '<input type="range" id="f_logoAnchoPorcentaje" min="20" max="100" step="5" value="' + (tenant.logoAnchoPorcentaje || 55) + '" style="width:100%"/>' +
        '<p class="text-muted" style="margin:4px 0 0;font-size:12.5px">Ajusta el deslizante para agrandar o achicar el logo directamente. La altura se ajusta sola según las proporciones de tu archivo.</p>' +
        "</div>" +
        '<div class="checkbox-row"><input type="checkbox" id="f_ocultarNombreEncabezado" ' + (tenant.ocultarNombreEncabezado ? "checked" : "") + '/><label style="margin:0" for="f_ocultarNombreEncabezado">Ocultar el nombre del laboratorio en el encabezado (úsalo solo si tu logo ya trae el nombre escrito, para no repetirlo)</label></div>' +
        "</div>" +
        '<div class="field" style="max-width:420px;margin:0 0 12px">' +
        '<label for="f_firmaTamanoPorcentaje">Tamaño de la firma en el informe: <span id="firma-tamano-pct-valor">' + (tenant.firmaTamanoPorcentaje || 100) + '</span>%</label>' +
        '<input type="range" id="f_firmaTamanoPorcentaje" min="50" max="400" step="10" value="' + (tenant.firmaTamanoPorcentaje || 100) + '" style="width:100%"/>' +
        '<p class="text-muted" style="margin:4px 0 0;font-size:12.5px">Ajusta el deslizante para que la firma digital de cada bacteriólogo(a)/bioanalista salga más grande o más chica en el informe de resultados — 100% es el tamaño de siempre.</p>' +
        "</div>" +
        '<div class="checkbox-row"><input type="checkbox" id="f_membreteEnTodasLasHojas" ' + (tenant.membreteEnTodasLasHojas ? "checked" : "") + '/><label style="margin:0" for="f_membreteEnTodasLasHojas">Repetir el encabezado en todas las hojas del informe (no solo la primera)</label></div>' +
        '<p class="text-muted" style="margin:4px 0 12px;font-size:12.5px">Cuando un informe ocupa varias hojas, actívalo para que cada hoja adicional salga con un encabezado compacto (tu logo, nombre, y el paciente/orden) en vez de arrancar en blanco. Todas las hojas del informe siempre quedan numeradas "1/2, 2/2…" en el pie de página, con o sin esta opción.</p>' +
        '<div class="checkbox-row"><input type="checkbox" id="f_datosPacienteEstiloDiscreto" ' + (tenant.datosPacienteEstiloDiscreto ? "checked" : "") + '/><label style="margin:0" for="f_datosPacienteEstiloDiscreto">Estilo discreto e informe en negro puro (sin negrilla, letra más chica, sin el título "Informe de Resultados…")</label></div>' +
        '<p class="text-muted" style="margin:4px 0 12px;font-size:12.5px">Actívalo para un informe más sobrio y legible incluso en impresoras de baja calidad: quita el título "Informe de Resultados de Laboratorio Clínico", separa Edad y Sexo en su propia línea cada uno ("Edad: 52 años" / "Sexo: Masculino"), y TODO el texto del informe (nombre del paciente, datos, secciones, tabla de resultados, valores de referencia, firmas, pie de página) sale en negro puro y sin negrilla, en vez del gris tenue por defecto — los resultados fuera de rango se siguen resaltando en rojo. Además, si el informe queda parcial, el aviso "Hay exámenes en proceso" ya no sale arriba — sale debajo de la firma del bacteriólogo(a), en la última hoja, nombrando cuáles exámenes específicos faltan.</p>' +
        '<div class="checkbox-row"><input type="checkbox" id="f_ocultarInterpretacion" ' + (tenant.ocultarInterpretacion ? "checked" : "") + '/><label style="margin:0" for="f_ocultarInterpretacion">Ocultar la columna "Interpretación" en la tabla de resultados</label></div>' +
        '<p class="text-muted" style="margin:4px 0 12px;font-size:12.5px">Actívalo si prefieres que el informe no muestre la columna con el texto de interpretación (Normal, Alto, Bajo, etc.) junto a cada parámetro. El resultado fuera de rango se sigue viendo — el propio valor sale resaltado en rojo — solo se quita la columna de texto aparte. Aplica también a la tabla de paneles de alergia (ahí la columna "Clase" es la que se resalta en rojo).</p>' +
        '<div class="checkbox-row"><input type="checkbox" id="f_ocultarValorReferencia" ' + (tenant.ocultarValorReferencia ? "checked" : "") + '/><label style="margin:0" for="f_ocultarValorReferencia">Ocultar la columna "Valor de Referencia" en la tabla de resultados</label></div>' +
        '<p class="text-muted" style="margin:4px 0 12px;font-size:12.5px">Actívalo si prefieres que el informe no muestre el rango normal de cada parámetro — la tabla queda solo con Parámetro, Resultado (y, si la dejaste activa, Interpretación). Se puede combinar con la opción de arriba: si apagas las dos, la tabla queda solo con Parámetro y Resultado.</p>' +
        '<div class="field" style="margin:4px 0 6px"><label style="margin-bottom:4px">Datos adicionales que se muestran en el reporte del paciente</label>' +
        '<div class="checkbox-row"><input type="checkbox" id="f_campoEdadSexo" ' + (campos.edadSexo !== false ? "checked" : "") + '/><label style="margin:0" for="f_campoEdadSexo">Edad / Sexo</label></div>' +
        (tenant.pais === "CO" ? '<div class="checkbox-row"><input type="checkbox" id="f_campoEps" ' + (campos.eps !== false ? "checked" : "") + '/><label style="margin:0" for="f_campoEps">EPS / Asegurador</label></div>' : "") +
        '<div class="checkbox-row"><input type="checkbox" id="f_campoMedico" ' + (campos.medico !== false ? "checked" : "") + '/><label style="margin:0" for="f_campoMedico">Médico Remitente</label></div>' +
        '<div class="checkbox-row"><input type="checkbox" id="f_campoProcedencia" ' + (campos.procedencia !== false ? "checked" : "") + '/><label style="margin:0" for="f_campoProcedencia">Procedencia</label></div>' +
        '<div class="checkbox-row"><input type="checkbox" id="f_campoTomadoPor" ' + (campos.tomadoPor !== false ? "checked" : "") + '/><label style="margin:0" for="f_campoTomadoPor">Tomado por (solo si la orden lo tiene registrado)</label></div>' +
        '<p class="text-muted" style="margin:4px 0 0;font-size:12.5px">El nombre, documento, N° de orden y fecha siempre aparecen — son los datos básicos de identificación de cualquier informe. Desmarca aquí solo los que no necesites.</p>' +
        "</div>" +
        '<div class="field"><label>Pie de página personalizado (aparece justo antes de la firma en cada informe)</label><textarea id="f_piePaginaPersonalizado" rows="2" placeholder="Ej: Nuestro laboratorio garantiza la calidad de sus análisis y el cumplimiento del sistema de control de calidad.">' + U.esc(tenant.piePaginaPersonalizado || "") + "</textarea></div>" +
        '<p class="text-muted" style="margin:4px 0 0;font-size:12.5px">Déjalo vacío si no quieres ningún texto adicional — el pie de página estándar de BIOsoft se sigue mostrando siempre, con o sin este texto.</p>' +
        '<fieldset><legend>Orden de las Secciones en el Informe</legend>' +
        '<p class="text-muted" style="margin-top:0;font-size:12.5px">Define en qué orden aparecen las secciones (Hematología, Química Sanguínea, etc.) en el informe de resultados — ej. que Hematología siempre salga primero y Química después, sin importar en qué orden se agregaron los exámenes a esa orden en particular. Usa las flechas para acomodarlas a gusto; el cambio se guarda solo, al instante.</p>' +
        '<div id="orden-secciones-box"></div>' +
        "</fieldset>" +
      "</div>" +
      '<div class="card"><div class="card-header"><h3 class="card-title">Orden de Laboratorio (PDF)</h3></div>' +
        '<p class="text-muted" style="margin-top:0;font-size:12.5px">Afecta el PDF de "Orden de Laboratorio" que se genera desde "Más acciones" de una orden (imprimir, descargar o enviar por WhatsApp) — el documento con los exámenes solicitados, no el informe de resultados.</p>' +
        '<div class="field" style="max-width:320px"><label>Tamaño de impresión</label><select id="f_ordenLabTamano">' +
        '<option value="completa" ' + (tenant.ordenLaboratorioTamano !== "mediacarta" ? "selected" : "") + '>Página completa (carta)</option>' +
        '<option value="mediacarta" ' + (tenant.ordenLaboratorioTamano === "mediacarta" ? "selected" : "") + '>Media carta</option>' +
        "</select></div>" +
        '<p class="text-muted" style="margin:4px 0 12px;font-size:12.5px">Media carta ahorra papel — útil para laboratorios que la imprimen solo como soporte físico de lo que se va a procesar.</p>' +
        '<div class="checkbox-row"><input type="checkbox" id="f_ordenLabMostrarMuestra" ' + (tenant.ordenLaboratorioMostrarMuestra !== false ? "checked" : "") + '/><label style="margin:0" for="f_ordenLabMostrarMuestra">Mostrar la columna "Muestra / Tubo"</label></div>' +
        '<div class="checkbox-row" style="margin-top:6px"><input type="checkbox" id="f_ordenLabMostrarPrecio" ' + (tenant.ordenLaboratorioMostrarPrecio ? "checked" : "") + '/><label style="margin:0" for="f_ordenLabMostrarPrecio">Mostrar la columna "Precio" de cada examen</label></div>' +
        '<p class="text-muted" style="margin:4px 0 0;font-size:12.5px">Apagada por defecto — actívala si quieres que esta orden también sirva como cotización impresa para el paciente.</p>' +
      "</div>" +
      '<div class="card"><div class="card-header"><h3 class="card-title">Control de Calidad</h3></div>' +
        '<div class="checkbox-row"><input type="checkbox" id="f_qcPermitirFechaAtrasada" ' + (tenant.qcPermitirFechaAtrasada ? "checked" : "") + '/><label style="margin:0" for="f_qcPermitirFechaAtrasada">Permitir registrar un control de calidad con fecha anterior</label></div>' +
        '<p class="text-muted" style="margin:4px 0 0;font-size:12.5px">Útil cuando se olvida digitar el valor de un día — con esto activado, en Control de Calidad → "Captura de Hoy" aparece la opción de elegir una fecha pasada para registrarlo. Nunca se puede elegir hoy ni una fecha futura (esas siguen el flujo normal). Apagado por defecto.</p>' +
      "</div>" +
      '<div class="card"><div class="card-header"><h3 class="card-title">Seguridad — Clave de Administrador para Correcciones</h3></div>' +
        '<p class="text-muted" style="margin-top:0">Esta clave se solicita cuando un bacteriólogo necesita corregir un resultado ya validado, garantizando trazabilidad y control.</p>' +
        '<div class="form-grid">' +
          '<div class="field"><label>Clave Actual</label><div class="password-field-wrap"><input type="password" id="f_claveActual"/>' + U.passwordToggleBtnHtml() + "</div></div>" +
          '<div class="field"><label>Nueva Clave de Administrador</label><div class="password-field-wrap"><input type="password" id="f_claveNueva"/>' + U.passwordToggleBtnHtml() + "</div></div>" +
        "</div>" +
      "</div>" +
      '<div class="card"><div class="flex justify-end">' +
        '<button type="submit" class="btn btn-primary">' + U.icon("check") + " Guardar Configuración</button>" +
      "</div></div>" +
      "</form>";

    wireEquiposCard(tenant, function () { window.BIO_VIEWS.config(root); });
    wireSedesCard(tenant, function () { window.BIO_VIEWS.config(root); });
    wirePerfilesEtiquetaCard(tenant, function () { window.BIO_VIEWS.config(root); });
    wireOrdenSeccionesCard(tenant);
    wireDescuentosPresetCard(tenant);
    wireMetodosPagoPersonalizadosCard(tenant);

    actualizarLabelDocumento(document, "pais", "nit");
    document.getElementById("f_pais").addEventListener("change", function () { actualizarLabelDocumento(document, "pais", "nit"); });

    document.getElementById("btn-manual-descargar").addEventListener("click", function (e) {
      var btn = e.currentTarget;
      var htmlOriginal = btn.innerHTML;
      btn.disabled = true; btn.innerHTML = "Generando…";
      BIO_PDF_MANUAL.buildManualPDF(tenant).then(function (bytes) {
        U.downloadBytes(bytes, "Manual_de_Usuario_" + (tenant.nombre || "BIOsoft").replace(/\s+/g, "_") + ".pdf");
        U.toast("Manual descargado.", "success");
      }).finally(function () { btn.disabled = false; btn.innerHTML = htmlOriginal; });
    });
    document.getElementById("btn-manual-enviar").addEventListener("click", function () { abrirEnviarManual(tenant); });

    function previewTema() {
      U.applyTenantTheme({
        colorPrimario: document.getElementById("f_colorPrimario").value,
        colorSecundario: document.getElementById("f_colorSecundario").value,
        colorTextoMenu: document.getElementById("f_colorTextoMenu").value,
        colorTitulos: document.getElementById("f_colorTitulos").value,
        colorSubtitulos: document.getElementById("f_colorSubtitulos").value
      });
    }
    ["f_colorPrimario", "f_colorSecundario", "f_colorTextoMenu", "f_colorTitulos", "f_colorSubtitulos"].forEach(function (id) {
      document.getElementById(id).addEventListener("input", previewTema);
    });
    document.getElementById("btn-texto-auto").addEventListener("click", function () {
      document.getElementById("f_colorTextoMenu").value = U.contrastColor(document.getElementById("f_colorSecundario").value);
      previewTema();
    });
    document.getElementById("btn-titulos-auto").addEventListener("click", function () {
      document.getElementById("f_colorTitulos").value = document.getElementById("f_colorSecundario").value;
      previewTema();
    });
    document.getElementById("btn-subtitulos-auto").addEventListener("click", function () {
      document.getElementById("f_colorSubtitulos").value = document.getElementById("f_colorPrimario").value;
      previewTema();
    });

    function refrescarOpcionesLogoGrande() {
      document.getElementById("logo-grande-opciones").classList.toggle("hidden", !document.getElementById("f_logoGrandeReporte").checked);
      document.getElementById("logo-ancho-pct-row").classList.toggle("hidden", !document.getElementById("f_logoAnchoCompleto").checked);
    }
    refrescarOpcionesLogoGrande();
    document.getElementById("f_logoGrandeReporte").addEventListener("change", refrescarOpcionesLogoGrande);
    document.getElementById("f_logoAnchoCompleto").addEventListener("change", refrescarOpcionesLogoGrande);
    document.getElementById("f_facturaConMembrete").addEventListener("change", function () {
      document.getElementById("factura-sin-membrete-opciones").classList.toggle("hidden", this.checked);
    });
    document.getElementById("f_facturaPapelTamano").addEventListener("change", function () {
      document.getElementById("factura-papel-custom-box").classList.toggle("hidden", this.value !== "personalizado");
    });
    document.getElementById("f_cobraIva").addEventListener("change", function () {
      document.getElementById("iva-porcentaje-row").classList.toggle("hidden", !this.checked);
    });
    document.getElementById("f_pw_activo").addEventListener("change", function () {
      // Función premium: solo laboratorios que el superadmin autorizó
      // explícitamente (tenant.paginaWebAutorizada, ver "Plan" en
      // Laboratorios Cliente) pueden activarla de verdad. Si uno sin
      // autorizar intenta marcarla, se revierte el check y en vez de
      // activarse se le muestra la publicidad del servicio — así este
      // mismo checkbox ayuda a vender la función en vez de solo bloquearla.
      if (this.checked && !tenant.paginaWebAutorizada) {
        this.checked = false;
        abrirPromoPaginaWeb(tenant);
        return;
      }
      document.getElementById("pw-campos-box").classList.toggle("hidden", !this.checked);
    });
    // Muestra el enlace real de la Página Web (su dominio propio si ya lo
    // puso, o el alojado por BIOsoft mientras tanto) y lo mantiene al día
    // si edita el campo de dominio, sin tener que guardar primero para
    // verlo — "¿dónde veo el link de mi página?" era una pregunta
    // recurrente.
    var elPwDominio = document.getElementById("f_pw_dominio");
    var elPwUrlExterna = document.getElementById("f_pw_urlexterna");
    if (elPwDominio) {
      function actualizarEnlacePaginaWeb() {
        var externa = elPwUrlExterna ? elPwUrlExterna.value.trim() : "";
        var url;
        if (externa) {
          url = /^https?:\/\//i.test(externa) ? externa : ("https://" + externa);
        } else {
          var dominio = elPwDominio.value.trim().replace(/^https?:\/\//, "").replace(/\/$/, "");
          url = dominio ? "https://" + dominio : "https://bioauditoria.com/biosoft/sitio-web.html?t=" + tenant.id;
        }
        document.getElementById("pw-link-texto").textContent = url;
        document.getElementById("btn-pw-abrir").href = url;
      }
      actualizarEnlacePaginaWeb();
      elPwDominio.addEventListener("input", actualizarEnlacePaginaWeb);
      if (elPwUrlExterna) elPwUrlExterna.addEventListener("input", actualizarEnlacePaginaWeb);
      document.getElementById("btn-pw-copiar").addEventListener("click", function () {
        var url = document.getElementById("pw-link-texto").textContent;
        navigator.clipboard.writeText(url).then(function () {
          U.toast("Enlace copiado.", "success");
        }).catch(function () {
          U.toast("No se pudo copiar — selecciona y copia el enlace a mano.", "error");
        });
      });
      var btnPwBackfill = document.getElementById("btn-pw-backfill");
      if (btnPwBackfill) btnPwBackfill.addEventListener("click", function () {
        // La publicación solo funciona con tenant.paginaWeb.activo YA
        // guardado de verdad (no basta con haber marcado el checkbox en
        // esta misma pantalla sin guardar antes) — sin este aviso, el
        // botón generaría igual los códigos pero no publicaría nada, sin
        // ninguna pista de por qué.
        if (!(tenant.paginaWeb && tenant.paginaWeb.activo)) {
          U.toast('Primero guarda esta configuración con "Activar mi Página Web real" marcado — luego usa este botón.', "error");
          return;
        }
        if (!confirm("Esto revisa TODAS las órdenes de tu laboratorio, genera el código de consulta a las que no tengan (y ya tengan al menos un examen validado) y las publica en tu Página Web. Puede tardar varios minutos si tienes muchas órdenes atrasadas — no cierres esta pantalla mientras tanto. ¿Continuar?")) return;
        var textoOriginal = btnPwBackfill.innerHTML;
        btnPwBackfill.disabled = true;
        btnPwBackfill.innerHTML = "Buscando órdenes pendientes…";
        window.BIO_REPORTS.backfillCodigosYPublicarPaginaWeb(tenant, function (hechas, total) {
          btnPwBackfill.innerHTML = "Procesando " + hechas + " de " + total + "…";
        }).then(function (r) {
          btnPwBackfill.disabled = false; btnPwBackfill.innerHTML = textoOriginal;
          if (!r.total) { U.toast("No había ninguna orden pendiente — tu historial ya está al día.", "success"); return; }
          U.toast("Listo: " + r.hechas + " de " + r.total + " orden(es) generadas y publicadas" + (r.fallidas ? " (" + r.fallidas + " fallaron. " + (r.primerError || "Revisa la consola.") + ")" : "."), r.fallidas ? "error" : "success");
          S.addAudit(session.tenantId, session.nombre, session.rol, "BACKFILL_PAGINA_WEB", "configuracion", tenant.id,
            "Generó y publicó códigos de consulta para " + r.hechas + " de " + r.total + " orden(es) anteriores sin código.");
        }).catch(function (err) {
          btnPwBackfill.disabled = false; btnPwBackfill.innerHTML = textoOriginal;
          U.toast("No se pudo completar: " + (err && err.message ? err.message : "error desconocido") + ".", "error");
        });
      });
    }
    document.getElementById("f_logoAnchoPorcentaje").addEventListener("input", function (e) {
      document.getElementById("logo-ancho-pct-valor").textContent = e.target.value;
    });
    document.getElementById("f_firmaTamanoPorcentaje").addEventListener("input", function (e) {
      document.getElementById("firma-tamano-pct-valor").textContent = e.target.value;
    });

    document.getElementById("f_logo").addEventListener("change", function (e) {
      var file = e.target.files[0];
      if (!file) return;
      // Se redimensiona a máximo 300px de lado antes de guardarlo: una foto
      // de celular sin comprimir puede pesar varios MB y el guardado en el
      // servidor falla en silencio (Firestore no admite documentos de más
      // de 1 MiB) — sin este ajuste, el logo nuevo se ve en la pantalla
      // actual pero al recargar reaparece el logo anterior porque nunca se
      // llegó a guardar de verdad.
      U.redimensionarImagen(file, 300).then(function (dataUrl) {
        logoTemp = dataUrl;
        document.getElementById("logo-preview").innerHTML = logoPreviewMarkup(logoTemp, "quitar-logo");
      }).catch(function () {
        U.toast("No se pudo procesar la imagen. Intenta con otro archivo.", "error");
      });
    });

    document.getElementById("f_logo2").addEventListener("change", function (e) {
      var file = e.target.files[0];
      if (!file) return;
      U.redimensionarImagen(file, 300).then(function (dataUrl) {
        logo2Temp = dataUrl;
        document.getElementById("logo2-preview").innerHTML = logoPreviewMarkup(logo2Temp, "quitar-logo2");
      }).catch(function () {
        U.toast("No se pudo procesar la imagen. Intenta con otro archivo.", "error");
      });
    });

    document.getElementById("logos-preview-wrap").addEventListener("click", function (e) {
      var btn = e.target.closest("[data-action]");
      if (!btn) return;
      if (btn.dataset.action === "quitar-logo") {
        logoTemp = "";
        document.getElementById("f_logo").value = "";
        document.getElementById("logo-preview").innerHTML = logoPreviewMarkup(logoTemp, "quitar-logo");
      } else if (btn.dataset.action === "quitar-logo2") {
        logo2Temp = "";
        document.getElementById("f_logo2").value = "";
        document.getElementById("logo2-preview").innerHTML = logoPreviewMarkup(logo2Temp, "quitar-logo2");
      }
    });

    // Fotos de la Página Web (distintas del logo): se exportan como JPEG
    // comprimido, no PNG — ver redimensionarFoto en ui.js, pensado para
    // que dos fotos quepan en el mismo documento de Firestore junto con
    // todo lo demás de la página (límite de 1 MiB por documento).
    var elFotoHero = document.getElementById("f_pw_fotohero");
    if (elFotoHero) elFotoHero.addEventListener("change", function (e) {
      var file = e.target.files[0];
      if (!file) return;
      U.redimensionarFoto(file, 900, 0.78).then(function (dataUrl) {
        pwFotoHeroTemp = dataUrl;
        document.getElementById("pw-foto-hero-preview").innerHTML = fotoPreviewMarkup(pwFotoHeroTemp, "quitar-pw-foto-hero", "Sin foto — se muestra un ícono genérico mientras tanto");
      }).catch(function () { U.toast("No se pudo procesar la imagen. Intenta con otro archivo.", "error"); });
    });
    var elFotoNosotros = document.getElementById("f_pw_fotonosotros");
    if (elFotoNosotros) elFotoNosotros.addEventListener("change", function (e) {
      var file = e.target.files[0];
      if (!file) return;
      U.redimensionarFoto(file, 900, 0.78).then(function (dataUrl) {
        pwFotoNosotrosTemp = dataUrl;
        document.getElementById("pw-foto-nosotros-preview").innerHTML = fotoPreviewMarkup(pwFotoNosotrosTemp, "quitar-pw-foto-nosotros", "Sin foto — se muestra un ícono genérico mientras tanto");
      }).catch(function () { U.toast("No se pudo procesar la imagen. Intenta con otro archivo.", "error"); });
    });
    root.addEventListener("click", function (e) {
      var btn = e.target.closest("[data-action]");
      if (!btn) return;
      if (btn.dataset.action === "quitar-pw-foto-hero") {
        pwFotoHeroTemp = "";
        if (elFotoHero) elFotoHero.value = "";
        document.getElementById("pw-foto-hero-preview").innerHTML = fotoPreviewMarkup(pwFotoHeroTemp, "quitar-pw-foto-hero", "Sin foto — se muestra un ícono genérico mientras tanto");
      } else if (btn.dataset.action === "quitar-pw-foto-nosotros") {
        pwFotoNosotrosTemp = "";
        if (elFotoNosotros) elFotoNosotros.value = "";
        document.getElementById("pw-foto-nosotros-preview").innerHTML = fotoPreviewMarkup(pwFotoNosotrosTemp, "quitar-pw-foto-nosotros", "Sin foto — se muestra un ícono genérico mientras tanto");
      }
    });

    document.getElementById("cfg-form").addEventListener("submit", function (e) {
      e.preventDefault();
      var g = function (id) { var el = document.getElementById("f_" + id); return el ? el.value.trim() : ""; };
      tenant.nombre = g("nombre"); tenant.slogan = g("slogan"); tenant.nit = C.normalizarDocumentoTributario(g("nit"), g("pais")); tenant.pais = g("pais"); tenant.direccion = g("direccion");
      tenant.telefonos = g("telefonos"); tenant.email = g("email"); tenant.sitioWeb = g("sitioWeb");
      // Fuera de Colombia estos 3 campos no existen en el formulario (ver
      // arriba) — se dejan tal cual estaban guardados en vez de borrarlos,
      // por si el laboratorio cambia de país de vuelta a Colombia más
      // adelante.
      if (tenant.pais === "CO") {
        tenant.resolucionHabilitacion = g("resolucionHabilitacion"); tenant.codigoREPS = g("codigoREPS"); tenant.nivel = parseInt(g("nivel"), 10);
      }
      tenant.bacteriologoResponsable = { nombre: g("bactNombre"), registro: g("bactRegistro") };
      tenant.ingresoNombrePaciente = document.getElementById("f_ingresoNombrePaciente").value;
      tenant.mostrarPrecioOrden = document.getElementById("f_mostrarPrecioOrden").checked;
      tenant.reportarCIM = document.getElementById("f_reportarCIM").checked;
      tenant.calcularIndicesHematimetricos = document.getElementById("f_calcularIndicesHematimetricos").checked;
      tenant.reciboConvenioComoCredito = document.getElementById("f_reciboConvenioComoCredito").checked;
      tenant.pdfAnexoHabilitado = document.getElementById("f_pdfAnexoHabilitado").checked;
      tenant.formatoFactura = document.getElementById("f_formatoFactura").value;
      tenant.facturaAgrupacion = document.getElementById("f_facturaAgrupacion").value;
      tenant.facturaConMembrete = document.getElementById("f_facturaConMembrete").checked;
      // Texto + inputmode="decimal" (no type="number"): un campo numérico
      // nativo exige el punto como separador decimal aunque el teclado en
      // español muestre coma, y si el laboratorio escribe "21,6" el campo
      // simplemente no deja guardar el formulario, sin ningún aviso (bug
      // real reportado — "no me sale el tamaño personalizado"). U.parseMonto
      // acepta coma o punto, igual que los montos en bolívares/pesos.
      tenant.facturaMembreteEspacioSuperior = U.parseMonto(document.getElementById("f_facturaEspacioSuperior").value) || 4.5;
      tenant.facturaMembreteEspacioInferior = U.parseMonto(document.getElementById("f_facturaEspacioInferior").value);
      tenant.facturaPapelTamano = document.getElementById("f_facturaPapelTamano").value;
      tenant.facturaPapelOrientacion = document.getElementById("f_facturaPapelOrientacion").value;
      if (tenant.facturaPapelTamano === "personalizado") {
        var anchoCmPersonalizado = U.parseMonto(document.getElementById("f_facturaPapelAnchoCm").value);
        var altoCmPersonalizado = U.parseMonto(document.getElementById("f_facturaPapelAltoCm").value);
        // Antes, si se dejaban vacíos, se guardaba en silencio el tamaño
        // carta (21.6 x 27.9) como si el laboratorio lo hubiera elegido a
        // propósito — el PDF salía en carta de todos modos y parecía que
        // "Personalizado" simplemente no funcionaba (bug real reportado).
        // Ahora, igual que al agregar un perfil de etiqueta personalizado,
        // se exige indicar ambas medidas antes de guardar nada.
        if (!anchoCmPersonalizado || !altoCmPersonalizado) { U.toast("Indica el ancho y el alto de tu hoja personalizada, en centímetros.", "error"); return; }
        tenant.facturaPapelAnchoCm = anchoCmPersonalizado;
        tenant.facturaPapelAltoCm = altoCmPersonalizado;
      }
      tenant.formatoNumeroOrden = document.getElementById("f_formatoNumeroOrden").value;
      tenant.cobraIva = document.getElementById("f_cobraIva").checked;
      tenant.porcentajeIva = tenant.cobraIva ? (parseFloat(document.getElementById("f_porcentajeIva").value) || 0) : 0;
      tenant.nombreImpuesto = tenant.cobraIva ? (document.getElementById("f_nombreImpuesto").value.trim() || C.nombreImpuestoSugerido(tenant.pais)) : tenant.nombreImpuesto;
      var elCuotaAdmin = document.getElementById("f_cuotaAdministrativaValor");
      if (elCuotaAdmin) tenant.cuotaAdministrativaValor = parseFloat(elCuotaAdmin.value) || 0;
      var elCasheaRecargo = document.getElementById("f_casheaRecargoPorcentaje");
      if (elCasheaRecargo) tenant.casheaRecargoPorcentaje = parseFloat(elCasheaRecargo.value) || 0;
      tenant.paginaWeb = {
        // Segunda comprobación, del lado del guardado (la del checkbox de
        // arriba ya evita que se marque, pero esta es la que de verdad
        // importa): nunca guardar activo:true para un laboratorio sin
        // tenant.paginaWebAutorizada, sin importar qué quedó marcado en el
        // formulario.
        activo: !!(tenant.paginaWebAutorizada && document.getElementById("f_pw_activo").checked),
        dominio: g("pw_dominio"),
        urlExterna: g("pw_urlexterna"),
        heroTitulo: g("pw_herotitulo"),
        heroSubtitulo: g("pw_herosubtitulo"),
        bannerTexto: g("pw_banner"),
        fotoHero: pwFotoHeroTemp,
        sobreNosotros: g("pw_sobrenosotros"),
        fotoNosotros: pwFotoNosotrosTemp,
        mapsQuery: g("pw_mapsquery"),
        horario: g("pw_horario"),
        facebook: g("pw_facebook"),
        instagram: g("pw_instagram"),
        tiktok: g("pw_tiktok"),
        servicios: textoAPares(document.getElementById("f_pw_servicios").value, "nombre", "desc"),
        testimonios: textoAPares(document.getElementById("f_pw_testimonios").value, "texto", "nombre"),
        stats: textoAPares(document.getElementById("f_pw_stats").value, "valor", "etiqueta")
      };
      tenant.logoGrandeReporte = document.getElementById("f_logoGrandeReporte").checked;
      tenant.logoAnchoCompleto = document.getElementById("f_logoAnchoCompleto").checked;
      tenant.logoAnchoPorcentaje = parseInt(document.getElementById("f_logoAnchoPorcentaje").value, 10);
      tenant.ocultarNombreEncabezado = document.getElementById("f_ocultarNombreEncabezado").checked;
      tenant.firmaTamanoPorcentaje = parseInt(document.getElementById("f_firmaTamanoPorcentaje").value, 10) || 100;
      tenant.colorBandaSeccion = document.getElementById("f_colorBandaSeccion").value;
      tenant.bandaSeccionSinColor = document.getElementById("f_bandaSeccionSinColor").checked;
      tenant.membreteEnTodasLasHojas = document.getElementById("f_membreteEnTodasLasHojas").checked;
      tenant.datosPacienteEstiloDiscreto = document.getElementById("f_datosPacienteEstiloDiscreto").checked;
      tenant.ocultarInterpretacion = document.getElementById("f_ocultarInterpretacion").checked;
      tenant.ocultarValorReferencia = document.getElementById("f_ocultarValorReferencia").checked;
      tenant.ordenLaboratorioTamano = document.getElementById("f_ordenLabTamano").value;
      tenant.ordenLaboratorioMostrarMuestra = document.getElementById("f_ordenLabMostrarMuestra").checked;
      tenant.ordenLaboratorioMostrarPrecio = document.getElementById("f_ordenLabMostrarPrecio").checked;
      tenant.qcPermitirFechaAtrasada = document.getElementById("f_qcPermitirFechaAtrasada").checked;
      var campoEpsEl = document.getElementById("f_campoEps");
      tenant.camposReporte = {
        edadSexo: document.getElementById("f_campoEdadSexo").checked,
        eps: campoEpsEl ? campoEpsEl.checked : (campos.eps !== false),
        medico: document.getElementById("f_campoMedico").checked,
        procedencia: document.getElementById("f_campoProcedencia").checked,
        tomadoPor: document.getElementById("f_campoTomadoPor").checked
      };
      tenant.piePaginaPersonalizado = g("piePaginaPersonalizado");
      tenant.colorPrimario = document.getElementById("f_colorPrimario").value;
      tenant.colorSecundario = document.getElementById("f_colorSecundario").value;
      tenant.colorTextoMenu = document.getElementById("f_colorTextoMenu").value;
      tenant.colorTitulos = document.getElementById("f_colorTitulos").value;
      tenant.colorSubtitulos = document.getElementById("f_colorSubtitulos").value;
      tenant.logoDataUrl = logoTemp;
      tenant.logoSecundarioDataUrl = logo2Temp;
      var selLogoSecundarioSede = document.getElementById("f_logoSecundarioSedeId");
      tenant.logoSecundarioSedeId = selLogoSecundarioSede ? selLogoSecundarioSede.value : "";
      tenant.fuenteReporte = document.getElementById("f_fuenteReporte").value;
      tenant.tamanoFuenteReporte = parseInt(document.getElementById("f_tamanoFuenteReporte").value, 10) || 8;

      var claveActual = g("claveActual"), claveNueva = g("claveNueva");
      if (claveNueva) {
        if (claveActual !== tenant.claveAdmin) { U.toast("La clave actual de administrador no coincide.", "error"); return; }
        tenant.claveAdmin = claveNueva;
        S.addAudit(session.tenantId, session.nombre, session.rol, "CHANGE_ADMIN_PASSWORD", "laboratorio", tenant.id, "Cambió la clave de administrador del laboratorio.");
      }

      var submitBtn = document.querySelector("#cfg-form button[type=submit]");
      var textoOriginal = submitBtn.textContent;
      submitBtn.disabled = true; submitBtn.textContent = "Guardando…";

      // El logo (y el logo secundario) se "sanan" aquí antes de guardar,
      // aunque no se haya tocado el archivo en este guardado — un logo
      // viejo cargado antes de que existiera la compresión automática al
      // subir la imagen se quedaba pesado para siempre, y cualquier
      // guardado posterior de Configuración (aunque fuera solo para
      // cambiar un checkbox) lo mandaba tal cual, arriesgándose a superar
      // el límite de 1 MiB por documento de Firestore y tumbar TODO el
      // guardado sin aviso.
      Promise.all([
        U.recomprimirDataUrlSiHaceFalta(logoTemp, 300, 400000),
        U.recomprimirDataUrlSiHaceFalta(logo2Temp, 300, 400000)
      ]).then(function (logosListos) {
        tenant.logoDataUrl = logosListos[0];
        tenant.logoSecundarioDataUrl = logosListos[1];

        var patch = {
          nombre: tenant.nombre, slogan: tenant.slogan, nit: tenant.nit, pais: tenant.pais, direccion: tenant.direccion,
          telefonos: tenant.telefonos, email: tenant.email, sitioWeb: tenant.sitioWeb,
          resolucionHabilitacion: tenant.resolucionHabilitacion, codigoREPS: tenant.codigoREPS, nivel: tenant.nivel,
          bacteriologoResponsable: tenant.bacteriologoResponsable, ingresoNombrePaciente: tenant.ingresoNombrePaciente, mostrarPrecioOrden: tenant.mostrarPrecioOrden, reportarCIM: tenant.reportarCIM,
          calcularIndicesHematimetricos: tenant.calcularIndicesHematimetricos,
          reciboConvenioComoCredito: tenant.reciboConvenioComoCredito, pdfAnexoHabilitado: tenant.pdfAnexoHabilitado, formatoFactura: tenant.formatoFactura, facturaAgrupacion: tenant.facturaAgrupacion, facturaConMembrete: tenant.facturaConMembrete, facturaMembreteEspacioSuperior: tenant.facturaMembreteEspacioSuperior, facturaMembreteEspacioInferior: tenant.facturaMembreteEspacioInferior, facturaPapelTamano: tenant.facturaPapelTamano, facturaPapelOrientacion: tenant.facturaPapelOrientacion, facturaPapelAnchoCm: tenant.facturaPapelAnchoCm, facturaPapelAltoCm: tenant.facturaPapelAltoCm, formatoNumeroOrden: tenant.formatoNumeroOrden,
          cobraIva: tenant.cobraIva, porcentajeIva: tenant.porcentajeIva, nombreImpuesto: tenant.nombreImpuesto,
          cuotaAdministrativaValor: tenant.cuotaAdministrativaValor, casheaRecargoPorcentaje: tenant.casheaRecargoPorcentaje,
          logoGrandeReporte: tenant.logoGrandeReporte, logoAnchoCompleto: tenant.logoAnchoCompleto, logoAnchoPorcentaje: tenant.logoAnchoPorcentaje, ocultarNombreEncabezado: tenant.ocultarNombreEncabezado,
          firmaTamanoPorcentaje: tenant.firmaTamanoPorcentaje,
          colorBandaSeccion: tenant.colorBandaSeccion, bandaSeccionSinColor: tenant.bandaSeccionSinColor, membreteEnTodasLasHojas: tenant.membreteEnTodasLasHojas,
          datosPacienteEstiloDiscreto: tenant.datosPacienteEstiloDiscreto, ocultarInterpretacion: tenant.ocultarInterpretacion, ocultarValorReferencia: tenant.ocultarValorReferencia,
          ordenLaboratorioTamano: tenant.ordenLaboratorioTamano, ordenLaboratorioMostrarMuestra: tenant.ordenLaboratorioMostrarMuestra, ordenLaboratorioMostrarPrecio: tenant.ordenLaboratorioMostrarPrecio,
          qcPermitirFechaAtrasada: tenant.qcPermitirFechaAtrasada,
          camposReporte: tenant.camposReporte, fuenteReporte: tenant.fuenteReporte, tamanoFuenteReporte: tenant.tamanoFuenteReporte,
          piePaginaPersonalizado: tenant.piePaginaPersonalizado,
          colorPrimario: tenant.colorPrimario, colorSecundario: tenant.colorSecundario, colorTextoMenu: tenant.colorTextoMenu,
          colorTitulos: tenant.colorTitulos, colorSubtitulos: tenant.colorSubtitulos, logoDataUrl: tenant.logoDataUrl,
          logoSecundarioDataUrl: tenant.logoSecundarioDataUrl, logoSecundarioSedeId: tenant.logoSecundarioSedeId, paginaWeb: tenant.paginaWeb
        };
        if (claveNueva) patch.claveAdmin = tenant.claveAdmin;
        var resultado = S.updateTenant(tenant.id, patch);
        S.addAudit(session.tenantId, session.nombre, session.rol, "CONFIG_CHANGE", "laboratorio", tenant.id, "Actualizó la configuración e identidad visual del laboratorio.");
        BIO_UI.applyTenantTheme(tenant);
        BIO_ROUTER.renderShell();
        // Publica (o actualiza) la página web pública — mismo documento
        // público que usa la Demo Personalizada (ver demoSitioWeb.set en
        // store.js), con real:true y el contenido editado aquí, para que
        // sitio-web.html lo cargue sin sesión. Nunca bloquea el guardado
        // de la Configuración si falla (sin internet, etc.) — se puede
        // reintentar simplemente volviendo a guardar.
        if (tenant.paginaWeb && tenant.paginaWeb.activo) {
          S.demoSitioWeb.set(tenant.id, {
            nombre: tenant.nombre, colorPrimario: tenant.colorPrimario, logoDataUrl: tenant.logoDataUrl,
            direccion: tenant.direccion, telefonos: tenant.telefonos, email: tenant.email,
            real: true, dominio: tenant.paginaWeb.dominio, heroTitulo: tenant.paginaWeb.heroTitulo,
            heroSubtitulo: tenant.paginaWeb.heroSubtitulo, bannerTexto: tenant.paginaWeb.bannerTexto, fotoHero: tenant.paginaWeb.fotoHero,
            sobreNosotros: tenant.paginaWeb.sobreNosotros, fotoNosotros: tenant.paginaWeb.fotoNosotros,
            mapsQuery: tenant.paginaWeb.mapsQuery, horario: tenant.paginaWeb.horario,
            facebook: tenant.paginaWeb.facebook, instagram: tenant.paginaWeb.instagram, tiktok: tenant.paginaWeb.tiktok,
            servicios: tenant.paginaWeb.servicios, testimonios: tenant.paginaWeb.testimonios, stats: tenant.paginaWeb.stats
          }).catch(function (err) { console.warn("BIOsoft: no se pudo publicar la Página Web ->", err); });
        }
        // El toast de "Guardado" ya no se muestra a ciegas: espera a que la
        // escritura a Firestore de verdad se confirme (ver _fbPromise en
        // store.js). Antes, si esa escritura fallaba, el mensaje decía
        // "guardado" igual y el cambio se perdía apenas se recargaba la
        // página, sin ninguna pista de qué había pasado.
        //
        // PERO esa promesa de Firestore solo resuelve cuando el servidor
        // confirma la escritura — si el navegador está sin buena conexión,
        // Firestore la deja en su cola local y la promesa puede quedarse
        // pendiente indefinidamente (no falla, simplemente nunca se
        // resuelve), dejando el botón en "Guardando…" para siempre. Por
        // eso aquí se limita la ESPERA (no la escritura en sí, que sigue
        // su curso en segundo plano y Firestore la reintentará solo) a 8
        // segundos, para que el botón siempre vuelva a responder.
        var yaResolvio = false;
        var promesaFirestore = resultado._fbPromise || Promise.resolve();
        // Se engancha por separado (no como parte de la carrera) para que,
        // si el timeout gana la carrera y luego esta promesa igual
        // termina rechazada más tarde, no quede como "unhandled promise
        // rejection" en la consola — ya nadie más la va a escuchar.
        promesaFirestore.then(function () { yaResolvio = true; }, function () {});
        var promesaConLimite = Promise.race([
          promesaFirestore,
          new Promise(function (resolve) { setTimeout(resolve, 8000); })
        ]);
        return promesaConLimite.then(function () {
          submitBtn.disabled = false; submitBtn.textContent = textoOriginal;
          if (yaResolvio) {
            U.toast("Configuración guardada.", "success");
          } else {
            U.toast("Los cambios quedaron guardados en este dispositivo. Sigue intentando confirmar con el servidor — si tarda mucho, revisa tu conexión a internet y vuelve a guardar.", "success");
          }
        }).catch(function (err) {
          submitBtn.disabled = false; submitBtn.textContent = textoOriginal;
          var msg = err && err.message && /longer than|exceeds the maximum|too large/i.test(err.message)
            ? "El logo que subiste es muy pesado y no se pudo guardar — usa una imagen más liviana (menos de 1 MB) y vuelve a intentar."
            : "No se pudo guardar en el servidor" + (err && err.code ? " (código: " + err.code + ")" : "") + ". Los cambios quedaron solo en este dispositivo — inténtalo de nuevo con conexión estable.";
          U.toast(msg, "error");
        });
      }).catch(function (err) {
        // Red de seguridad final: si algo revienta de forma síncrona en
        // cualquier punto de esta cadena (antes de llegar siquiera al
        // límite de 8 segundos), el botón igual se libera en vez de
        // quedarse en "Guardando…" para siempre sin ninguna pista.
        console.error("BIOsoft: error inesperado guardando Configuración ->", err);
        submitBtn.disabled = false; submitBtn.textContent = textoOriginal;
        U.toast("Ocurrió un error inesperado al guardar" + (err && err.message ? " (" + err.message + ")" : "") + ". Inténtalo de nuevo.", "error");
      });
    });
  };

  // "2. Elige dónde enviarlo" — bloque compartido por todos los documentos
  // que este panel genera y descarga (Manual, Contrato, Licencia, Guía de
  // Conexión, Recibo de Pago de mensualidad). En los navegadores/
  // dispositivos que soportan compartir archivos (Web Share API —
  // celular/tablet, Android e iPhone recientes), el PDF recién generado
  // se comparte YA ADJUNTO con un solo clic, a través del menú nativo del
  // sistema (ahí aparece WhatsApp, Gmail, etc.) — sin que quien envía
  // tenga que ir a buscar el archivo recién descargado y adjuntarlo a
  // mano. Donde no se soporta (la mayoría de computadores de escritorio),
  // "Enviar por WhatsApp" (wa.me, con el mensaje ya escrito) sigue siendo
  // el respaldo de siempre: un enlace wa.me SOLO admite texto, nunca un
  // archivo — es una restricción de WhatsApp/el navegador, no algo que
  // BIOsoft pueda evitar ahí. Mismo criterio que ya usa "Enviar
  // Resultados" (ver views-reports.js).
  function bloquePaso2EnviarHtml(idPrefix) {
    return '<div id="' + idPrefix + '-step2" class="hidden" style="margin-top:16px;border-top:1px solid var(--border);padding-top:14px">' +
      '<p style="margin:0 0 4px"><b>2. Elige dónde enviarlo</b></p>' +
      (U.soportaCompartirArchivos()
        ? '<p class="text-muted" style="margin:0 0 8px;font-size:12.5px">Un solo clic: comparte el PDF ya adjunto con el menú del sistema — ahí puedes elegir WhatsApp.</p>' +
          U.botonCompartirPDFHtml(idPrefix + "-compartir", "btn-whatsapp btn-block") +
          '<p class="text-muted" style="margin:10px 0 4px;font-size:12.5px">¿No aparece WhatsApp ahí? Ábrelo tú mismo(a) con el mensaje ya escrito (adjunta el PDF descargado a mano):</p>'
        : '<p class="text-muted" style="margin:0 0 4px;font-size:12.5px">Se abrirá el correo o WhatsApp ya redactado — solo adjunta el PDF que acabas de descargar antes de darle enviar.</p>') +
      U.emailProviderButtonsHtml(idPrefix) +
      '<a class="btn btn-whatsapp btn-block" id="' + idPrefix + '-wa" target="_blank" rel="noopener" style="margin-top:8px">' + U.icon("send") + " Enviar por WhatsApp</a>" +
      "</div>";
  }

  // Revela y cablea el bloque anterior justo después de generar el PDF.
  // opts: { bytes, filename, mensaje, email, asunto, whatsapp }.
  function wirePaso2Enviar(wrap, idPrefix, opts) {
    wrap.querySelector("#" + idPrefix + "-step2").classList.remove("hidden");
    var cuerpo = opts.mensaje + "\n\n(Adjunte el archivo PDF que se acaba de descargar a su equipo)";
    U.wireEmailProviderButtons(wrap, idPrefix, opts.email, opts.asunto, cuerpo);
    var waBtn = wrap.querySelector("#" + idPrefix + "-wa");
    if (opts.whatsapp) {
      var numero = opts.whatsapp.replace(/\D/g, "");
      if (numero.length === 10 && numero.charAt(0) === "3") numero = "57" + numero;
      waBtn.href = "https://wa.me/" + numero + "?text=" + encodeURIComponent(opts.mensaje + "\n\n(Adjunte el PDF que se acaba de descargar antes de enviar)");
    } else {
      waBtn.classList.add("hidden");
    }
    var btnCompartir = wrap.querySelector("#" + idPrefix + "-compartir");
    if (btnCompartir) btnCompartir.addEventListener("click", function () { U.compartirPDF(opts.bytes, opts.filename, opts.mensaje); });
  }

  function abrirEnviarManual(tenant) {
    var mensajeDefault = "Hola 👋 Te comparto el Manual de Usuario de BIOsoft de " + (tenant.nombre || "nuestro laboratorio") + ". Ahí encuentras el paso a paso de cada módulo del sistema. Cualquier duda, aquí estamos.";
    var wrap = U.openModal(
      '<h3 class="modal-title">Enviar Manual de Usuario</h3>' +
      '<div class="form-grid">' +
      '<div class="field"><label>Correo del destinatario</label><input id="man-email" type="email" placeholder="colaborador@correo.com"/></div>' +
      '<div class="field"><label>WhatsApp del destinatario</label><input id="man-whatsapp" placeholder="Ej: 3001234567"/></div>' +
      "</div>" +
      '<div class="field"><label>Mensaje</label><textarea id="man-msg">' + U.esc(mensajeDefault) + "</textarea></div>" +
      '<div class="flex gap-2 justify-between"><button class="btn btn-ghost" data-modal-close>Cancelar</button><button class="btn btn-primary" id="man-go">' + U.icon("download") + " 1. Descargar PDF</button></div>" +
      bloquePaso2EnviarHtml("man")
    );
    wrap.querySelector("#man-go").addEventListener("click", function (e) {
      var email = wrap.querySelector("#man-email").value.trim();
      var whatsapp = wrap.querySelector("#man-whatsapp").value.trim();
      var msg = wrap.querySelector("#man-msg").value;
      if (!email && !whatsapp) { U.toast("Ingresa un correo o un número de WhatsApp.", "error"); return; }
      var btn = e.currentTarget;
      var htmlOriginal = btn.innerHTML;
      btn.disabled = true; btn.innerHTML = "Generando…";
      BIO_PDF_MANUAL.buildManualPDF(tenant).then(function (bytes) {
      var nombreArchivo = "Manual_de_Usuario_" + (tenant.nombre || "BIOsoft").replace(/\s+/g, "_") + ".pdf";
      U.downloadBytes(bytes, nombreArchivo);
      wirePaso2Enviar(wrap, "man", { bytes: bytes, filename: nombreArchivo, mensaje: msg, email: email, asunto: "Manual de Usuario — " + (tenant.nombre || "BIOsoft"), whatsapp: whatsapp });
      U.toast("PDF descargado. Elige por dónde enviarlo.", "success");
      }).finally(function () { btn.disabled = false; btn.innerHTML = htmlOriginal; });
    });
  }

  // ------------------------------------------------------------------
  // AUDITORÍA / TRAZABILIDAD
  // ------------------------------------------------------------------
  // auditLog ya NO llega sincronizado en tiempo real con el resto del
  // laboratorio (ver el comentario en initRealtime(), store.js) — crece
  // para siempre y antes se releía POR COMPLETO en cada inicio de sesión
  // de CADA usuario, aunque casi nadie visita esta pantalla (es la de
  // mayor volumen de lecturas de toda la app en un laboratorio con
  // historial largo). Ahora se trae una sola vez, solo cuando de verdad se
  // entra a "Trazabilidad" — en modo demo sigue viniendo directo de
  // memoria (sin ningún costo de red), igual que siempre.
  window.BIO_VIEWS.auditoria = function (root) {
    var session = BIO_AUTH.getSession();
    var tenant = S.getTenant(session.tenantId);
    var filtro = "";
    var logCompleto = null;
    var cargando = true;
    var error = "";

    function build() {
      if (cargando) { root.innerHTML = '<div class="card"><p class="text-muted">Cargando trazabilidad…</p></div>'; return; }
      if (error) { root.innerHTML = '<div class="card"><p class="text-muted">No se pudo cargar la trazabilidad: ' + U.esc(error) + '</p></div>'; return; }
      var log = (logCompleto || []).filter(function (a) {
        if (!filtro) return true;
        var f = filtro.toLowerCase();
        return (a.usuario || "").toLowerCase().indexOf(f) !== -1 || (a.accion || "").toLowerCase().indexOf(f) !== -1 || (a.detalle || "").toLowerCase().indexOf(f) !== -1;
      });
      // Del más reciente al más antiguo — llegan en el mismo orden en que
      // se fueron guardando (la más vieja primero), así que sin este
      // ordenamiento había que bajar hasta el final de una trazabilidad
      // larga para ver lo que acababa de pasar.
      log = log.slice().sort(function (a, b) { return (b.fecha || "").localeCompare(a.fecha || ""); });
      root.innerHTML =
        '<div class="card"><div class="card-header"><h3 class="card-title">Trazabilidad de Acciones (' + log.length + ')</h3>' +
        '<input id="aud-search" placeholder="Buscar por usuario, acción o detalle…" style="width:280px" value="' + U.esc(filtro) + '"/></div>' +
        '<div class="table-wrap"><table><thead><tr><th>Fecha y Hora</th><th>Usuario</th><th>Rol</th><th>Acción</th><th>Detalle</th></tr></thead><tbody>' +
        (log.length ? log.map(function (a) {
          return "<tr><td>" + U.fmtFecha(a.fecha) + "</td><td>" + U.esc(a.usuario) + "</td><td>" + U.esc(a.rol === "sistema" || a.rol === "superadmin" ? a.rol : C.rolLabel(a.rol, tenant && tenant.pais)) + "</td><td><code>" + a.accion + "</code></td><td>" + U.esc(a.detalle) + "</td></tr>";
        }).join("") : '<tr><td colspan="5" class="text-muted">Sin registros.</td></tr>') +
        "</tbody></table></div></div>";
      document.getElementById("aud-search").addEventListener("input", function (e) { filtro = e.target.value; build(); });
    }

    if (S.isRealMode()) {
      S.listAuditRemoto().then(function (log) {
        logCompleto = log; cargando = false; build();
      }).catch(function (err) {
        cargando = false; error = (err && err.message) || String(err); build();
      });
    } else {
      logCompleto = S.listAudit(session.tenantId);
      cargando = false;
    }
    build();
  };

  // ------------------------------------------------------------------
  // LABORATORIOS CLIENTE (SUPERADMIN — CONSOLA BIOSOFT)
  // ------------------------------------------------------------------
  window.BIO_VIEWS.tenants = function (root) {
    var tenants = [];
    var cargando = true;
    var unsubTenants = null;

    function cargar() {
      // conLimiteDeTiempo: sin esto, una conexión mala a mitad de camino
      // podía dejar listConConteos() (la consulta más cara de BIOsoft, ver
      // su comentario) pendiente PARA SIEMPRE — ni resuelve ni rechaza, así
      // que "Cargando laboratorios…" se quedaba pegado sin ningún aviso
      // (bug real reportado). Ver el comentario del helper en store.js.
      // 45s en vez de los 15s por defecto: la PRIMERA vez que se usa esta
      // pantalla (o tras agregar un laboratorio nuevo) puede tener que
      // migrar a varios tenants sin contador todavía — ahora en tandas
      // pequeñas (ver TANDA_MIGRACION en store.js), así que en una
      // conexión floja de verdad conviene esperar un poco más antes de
      // rendirse, en vez de cortar justo cuando ya iba a mitad de camino.
      S.conLimiteDeTiempo(function () { return S.tenantsGlobal.listConConteos(); }, 45000).then(function (list) {
        tenants = list;
        cargando = false;
        build();
      }).catch(function (err) {
        cargando = false;
        console.error("BIOsoft: no se pudieron cargar los laboratorios cliente ->", err.code, err.message);
        root.innerHTML = '<div class="card"><p class="text-muted">No se pudieron cargar los laboratorios cliente: ' + U.esc(S.mensajeErrorFirestore(err)) + '</p><button type="button" class="btn btn-outline btn-sm" id="btn-reintentar-tenants" style="margin-top:8px">' + U.icon("history") + ' Reintentar</button></div>';
        var btnReintentar = document.getElementById("btn-reintentar-tenants");
        if (btnReintentar) btnReintentar.addEventListener("click", function () { cargando = true; build(); cargar(); });
      });
    }

    // Un laboratorio "ya es cliente" (pagó y está usando el sistema, esté
    // al día o en mora) en cuanto tiene una fecha de corte real asignada
    // (tenant.fechaProximoPago) y no sigue en la prueba gratis — eso es
    // justo lo que deja puesto "Registrar Pago" la primera vez que se usa
    // (ver abrirRegistrarPago más abajo), así que el paso de "potencial" a
    // "cliente" ocurre SOLO con registrar su primer pago, sin que haga
    // falta ningún campo ni botón nuevo. Mientras tanto (en prueba gratis,
    // prueba vencida, o creado pero sin ningún pago registrado todavía) es
    // un prospecto: se registró o se le creó la cuenta, pero aún no se ha
    // decidido ni ha pagado nada.
    function esClientePagante(t) {
      return !t.esPruebaGratis && !!t.fechaProximoPago;
    }

    function build() {
      if (cargando) { root.innerHTML = '<div class="card"><p class="text-muted">Cargando laboratorios…</p></div>'; return; }
      var tenantsVEconRifSinFormato = tenants.filter(function (t) { return t.pais === "VE" && t.nit && C.normalizarDocumentoTributario(t.nit, "VE") !== t.nit; });
      // Un laboratorio con más usuarios ACTIVOS que los que permite su plan
      // (ej. reactivó usuarios sin que nadie lo notara, antes de que
      // "Activar" empezara a comprobar el límite) necesita que alguien
      // decida qué hacer — ni BIOsoft ni el laboratorio deben dejarlo así
      // indefinidamente, así que se avisa arriba de todo, bien visible.
      var tenantsSobreLimite = tenants.filter(function (t) { return t.maxUsuarios && (t._usuarios || 0) > t.maxUsuarios; });
      var tenantsActivos = tenants.filter(esClientePagante);
      var tenantsPotenciales = tenants.filter(function (t) { return !esClientePagante(t); });

      // Misma fila de siempre, ahora factorizada aparte para poder pintarla
      // tanto en la tabla de Clientes Activos como en la de Potenciales sin
      // duplicar el template.
      function filaTenantHtml(t) {
        var plan = BIO_PLANES.porId(t.planId);
        var usuariosActivos = t._usuarios || 0;
        var limite = t.maxUsuarios;
        var usuariosTxt = limite ? usuariosActivos + " / " + limite : String(usuariosActivos);
        var sobreLimite = limite && usuariosActivos > limite;
        var estado = BIO_PLANES.estadoCuenta(t);
        var estadoInfo = BIO_PLANES.ESTADOS_CUENTA[estado];
        var necesitaRecordatorio = estado === "vencido" || estado === "por_vencer";
        var necesitaRecordatorioPrueba = estado === "en_prueba" || estado === "prueba_vencida";
        var diasPruebaTxt = estado === "en_prueba" ? " (" + BIO_PLANES.diasRestantes(t.fechaFinPrueba) + " día(s) restante(s))" : "";
        // Logo del laboratorio, listo para "tomarlo de ahí" fácil: un clic
        // lo abre a tamaño completo en otra pestaña (con nombre de archivo
        // puesto para el que sí respeta "descargar" al vuelo, como Chrome/
        // Android) — en el celular, con mantener presionado y "Guardar
        // imagen" alcanza, sin tener que pedírselo de nuevo al laboratorio
        // cliente. Pensado para agregarlo luego en "Nuestros Clientes" de
        // la landing (Configuración → Página Web, superadmin). Sin logo
        // propio, no se muestra nada (nada que descargar).
        var logoMiniHtml = t.logoDataUrl
          ? '<a href="' + U.esc(t.logoDataUrl) + '" download="Logo_' + U.esc((t.nombre || "laboratorio").replace(/\s+/g, "_")) + '" target="_blank" title="Ver/descargar el logo de ' + U.esc(t.nombre || "") + '" style="display:inline-block;flex-shrink:0">' +
            '<img src="' + U.esc(t.logoDataUrl) + '" alt="" style="width:34px;height:34px;border-radius:50%;object-fit:cover;background:#fff;border:1px solid var(--border,#e2e8f0);vertical-align:middle"/></a>'
          : "";
        return "<tr><td><div class='flex gap-2' style='align-items:center'>" + logoMiniHtml + "<div><b>" + U.esc(t.nombre) + "</b><div class='text-muted' style='font-size:11px'>" + U.esc(C.documentoTributarioLabel(t.pais)) + " " + U.esc(t.nit || "—") + "</div></div></div></td><td>" + t.pais + "</td>" +
          "<td>" + (t.planId === "personalizado" ? "👤 Personalizado" : plan ? U.esc(plan.nombre) : '<span class="text-muted">Sin asignar</span>') + "</td>" +
          "<td><span class='badge " + estadoInfo.badge + "'>" + estadoInfo.label + diasPruebaTxt + "</span>" +
          (necesitaRecordatorio ? ' <button class="btn btn-ghost btn-sm" data-recordar-pago="' + t.id + '" title="Recordar pago por WhatsApp">' + U.icon("send") + "</button>" : "") +
          (necesitaRecordatorioPrueba ? ' <button class="btn btn-ghost btn-sm" data-recordar-prueba="' + t.id + '" title="Recordar por WhatsApp que elija un plan">' + U.icon("send") + "</button>" : "") + "</td>" +
          "<td>" + (t.esPruebaGratis ? (t.fechaFinPrueba ? U.fmtFechaCorta(t.fechaFinPrueba) : "—") : (t.fechaProximoPago ? U.fmtFechaCorta(t.fechaProximoPago) : "—")) + "</td>" +
          "<td>" + (sobreLimite ? '<span class="badge badge-urgente">' + usuariosTxt + '</span>' : usuariosTxt) + "</td>" +
          '<td><div class="flex gap-2 wrap">' +
          '<button class="btn btn-outline btn-sm" data-editar-plan="' + t.id + '">' + U.icon("edit") + " Plan</button>" +
          (t.planId ? '<button class="btn btn-outline btn-sm" data-registrar-pago-tenant="' + t.id + '" title="Registrar el pago recibido, generar su recibo y activar el siguiente período">' + U.icon("check") + " Registrar Pago</button>" : "") +
          (sobreLimite ? '<button class="btn btn-danger btn-sm" data-resolver-limite="' + t.id + '">⚠️ Resolver Límite</button>' : "") +
          '<button class="btn btn-primary btn-sm" data-mas-acciones="' + t.id + '">' + U.icon("more") + " Más acciones</button>" +
          "</div></td></tr>";
      }

      function renderTablaTenants(titulo, lista, textoVacio) {
        return '<div class="card"><div class="card-header"><h3 class="card-title">' + titulo + " (" + lista.length + ')</h3></div>' +
          '<div class="table-wrap"><table><thead><tr><th>Laboratorio</th><th>País</th><th>Plan</th><th>Estado de Pago</th><th>Próximo Pago</th><th>Usuarios</th><th></th></tr></thead><tbody>' +
          (lista.length ? lista.map(filaTenantHtml).join("") : '<tr><td colspan="7" class="text-muted">' + U.esc(textoVacio) + "</td></tr>") +
          "</tbody></table></div></div>";
      }

      root.innerHTML =
        (tenantsSobreLimite.length ?
          '<div class="card" style="border:1.5px solid var(--danger)"><div class="card-header"><h3 class="card-title">⚠️ Laboratorios con más usuarios activos que su plan (' + tenantsSobreLimite.length + ')</h3></div>' +
          '<p class="text-muted" style="margin-top:0">Pueden haber quedado así antes de que "Activar" empezara a respetar el límite del plan. Resuélvelo con cada uno: desactiva usuarios para ajustarlo, o propónle subir de plan.</p>' +
          '<div class="table-wrap"><table><thead><tr><th>Laboratorio</th><th>Plan</th><th>Usuarios Activos</th><th></th></tr></thead><tbody>' +
          tenantsSobreLimite.map(function (t) {
            var planT = BIO_PLANES.porId(t.planId);
            return "<tr><td><b>" + U.esc(t.nombre) + "</b></td><td>" + (t.planId === "personalizado" ? "👤 Personalizado" : planT ? U.esc(planT.nombre) : '<span class="text-muted">Sin asignar</span>') + "</td>" +
              "<td><span class='badge badge-urgente'>" + (t._usuarios || 0) + " / " + t.maxUsuarios + "</span></td>" +
              "<td><button class='btn btn-primary btn-sm' data-resolver-limite='" + t.id + "'>⚠️ Resolver Ahora</button></td></tr>";
          }).join("") + "</tbody></table></div></div>"
          : "") +
        '<div class="card"><div class="card-header"><h3 class="card-title">Laboratorios Cliente (' + tenants.length + ')</h3>' +
        '<div class="flex gap-2 wrap">' +
        (tenantsVEconRifSinFormato.length ? '<button class="btn btn-outline btn-sm" id="btn-corregir-rif" title="Anteponer el prefijo V- a los RIF de Venezuela que aún no lo tienen">🔧 Corregir Formato RIF (' + tenantsVEconRifSinFormato.length + ")</button>" : "") +
        '<button class="btn btn-outline" id="btn-enlace-autoregistro" title="Envíaselo a un laboratorio que quiera empezar — llena sus propios datos y crea su cuenta solo, sin que tú tengas que crearla">' + U.icon("send") + ' Enlace de Auto-Registro</button>' +
        '<button class="btn btn-primary" id="btn-new-tenant">' + U.icon("plus") + ' Crear Nuevo Laboratorio</button>' +
        "</div></div>" +
        '<p class="text-muted" style="margin:0">Separados en dos grupos: los que ya pagaron y están usando el sistema (abajo), y los potenciales que se registraron o se crearon pero aún no han hecho ningún pago. En cuanto le registres el primer pago a uno, pasa solo al grupo de Clientes Activos.</p>' +
        "</div>" +
        renderTablaTenants("💼 Clientes Activos — Ya Pagaron", tenantsActivos, "Aún no hay ningún cliente que haya registrado un pago.") +
        renderTablaTenants("🧲 Clientes Potenciales — Aún No Han Pagado", tenantsPotenciales, "No hay prospectos pendientes de decidirse en este momento.");
      document.getElementById("btn-new-tenant").addEventListener("click", openNewTenant);
      document.getElementById("btn-enlace-autoregistro").addEventListener("click", abrirEnlaceAutoRegistro);
      var btnCorregirRif = document.getElementById("btn-corregir-rif");
      if (btnCorregirRif) {
        btnCorregirRif.addEventListener("click", function () {
          btnCorregirRif.disabled = true;
          tenantsVEconRifSinFormato.forEach(function (t) {
            var nitCorregido = C.normalizarDocumentoTributario(t.nit, "VE");
            S.updateTenant(t.id, { nit: nitCorregido });
          });
          U.toast(tenantsVEconRifSinFormato.length + " laboratorio(s) de Venezuela corregido(s) al formato RIF (V-…).", "success");
          cargar();
        });
      }
      root.querySelectorAll("[data-editar-plan]").forEach(function (b) {
        b.addEventListener("click", function () {
          abrirEditarPlan(tenants.filter(function (t) { return t.id === b.dataset.editarPlan; })[0]);
        });
      });
      root.querySelectorAll("[data-registrar-pago-tenant]").forEach(function (b) {
        b.addEventListener("click", function () {
          abrirRegistrarPago(tenants.filter(function (t) { return t.id === b.dataset.registrarPagoTenant; })[0]);
        });
      });
      root.querySelectorAll("[data-mas-acciones]").forEach(function (b) {
        b.addEventListener("click", function () {
          abrirMasAccionesTenant(tenants.filter(function (t) { return t.id === b.dataset.masAcciones; })[0]);
        });
      });
      root.querySelectorAll("[data-resolver-limite]").forEach(function (b) {
        b.addEventListener("click", function () {
          abrirResolverLimiteUsuarios(tenants.filter(function (t) { return t.id === b.dataset.resolverLimite; })[0]);
        });
      });
      root.querySelectorAll("[data-recordar-pago]").forEach(function (b) {
        b.addEventListener("click", function () {
          recordarPagoPorWhatsapp(tenants.filter(function (t) { return t.id === b.dataset.recordarPago; })[0]);
        });
      });
      root.querySelectorAll("[data-recordar-prueba]").forEach(function (b) {
        b.addEventListener("click", function () {
          abrirRecordarPrueba(tenants.filter(function (t) { return t.id === b.dataset.recordarPrueba; })[0]);
        });
      });
    }

    // Menú compacto de "Más acciones" — reemplaza la fila de 8-10 botones
    // sueltos que antes tenía cada laboratorio en esta tabla (Plan, Datos,
    // Contrato, Licencia, Manual, Reenviar Acceso, Diagnóstico, Permisos,
    // CRM), agrupados aquí por tipo para que se vean organizados y fáciles
    // de encontrar en vez de amontonados. "Plan" se queda como botón visible
    // aparte por ser la acción más frecuente (cambiar el plan/estado de pago).
    function abrirMenuAcciones(titulo, grupos) {
      var acciones = [];
      var bodyHtml = grupos.map(function (g) {
        var itemsHtml = g.acciones.map(function (a) {
          var idx = acciones.length;
          acciones.push(a);
          return '<button type="button" class="action-menu-row' + (a.danger ? " danger" : "") + '" data-accion-idx="' + idx + '">' +
            '<span class="action-menu-icon">' + U.icon(a.icon || "file") + '</span><span>' + U.esc(a.label) + '</span></button>';
        }).join("");
        return (g.titulo ? '<div class="action-menu-group-title">' + U.esc(g.titulo) + '</div>' : "") + itemsHtml;
      }).join("");
      var wrap = U.openModal(
        '<h3 class="modal-title">' + U.esc(titulo) + '</h3><div class="action-menu-list">' + bodyHtml + "</div>" +
        '<div class="flex justify-between" style="margin-top:14px"><button class="btn btn-ghost" data-modal-close>Cerrar</button><span></span></div>'
      );
      wrap.querySelectorAll("[data-accion-idx]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var accion = acciones[parseInt(btn.dataset.accionIdx, 10)];
          U.closeModal(wrap);
          accion.onClick();
        });
      });
      return wrap;
    }

    function abrirMasAccionesTenant(tenant) {
      var sobreLimiteTenant = !!(tenant.maxUsuarios && (tenant._usuarios || 0) > tenant.maxUsuarios);
      abrirMenuAcciones("Más acciones — " + tenant.nombre, [
        { titulo: "Documentos", acciones: [
          { label: "Enviar Contrato de Prestación de Servicios", icon: "file", onClick: function () { abrirEnviarContrato(tenant); } },
          { label: "Enviar Licencia de Funcionamiento de Software", icon: "award", onClick: function () { abrirEnviarLicencia(tenant); } },
          { label: "Enviar Manual de Usuario", icon: "send", onClick: function () { abrirEnviarManual(tenant); } },
          { label: "Enviar Guía de Conexión de Equipo", icon: "send", onClick: function () { abrirEnviarGuiaConexion(tenant); } }
        ]},
        { titulo: "Mercadeo", acciones: [
          { label: "Generar Demo Personalizada de Página Web", icon: "send", onClick: function () { abrirGenerarDemoPersonalizada(tenant); } }
        ]},
        { titulo: "Acceso y Soporte", acciones: [
          { label: "Editar Datos del Laboratorio", icon: "edit", onClick: function () { abrirEditarDatos(tenant); } },
          { label: "Reenviar Acceso al Administrador", icon: "send", onClick: function () { abrirReenviarAcceso(tenant); } },
          { label: "Diagnóstico de Acceso", icon: "search", onClick: function () { abrirDiagnosticoAcceso(tenant); } },
          { label: "Reparar Permisos Operativos", icon: "settings", onClick: function () { abrirRepararPermisos(tenant); } }
        ].concat(sobreLimiteTenant ? [{ label: "⚠️ Resolver Límite de Usuarios", icon: "edit", onClick: function () { abrirResolverLimiteUsuarios(tenant); } }] : [])},
        { titulo: "Catálogo", acciones: [
          { label: "Plantilla de Precios y Valores de Referencia (Excel)", icon: "download", onClick: function () { abrirPlantillaCatalogo(tenant); } },
          { label: "Sedes y Tomas de Muestra", icon: "building", onClick: function () { abrirConfigurarMultisede(tenant); } }
        ]},
        { titulo: "CRM", acciones: [
          { label: "Crear / Vincular en el CRM", icon: "send", onClick: function () {
            sincronizarConCRM(tenant).then(function (r) {
              U.toast(r.creado ? "Cliente creado en el CRM." : "Este laboratorio ya está en el CRM.", "success");
            }).catch(function (err) { U.toast("No se pudo sincronizar con el CRM: " + err.message, "error"); });
          } }
        ]},
        { titulo: "Zona de Riesgo", acciones: [
          { label: "Eliminar Laboratorio", icon: "trash", danger: true, onClick: function () { abrirEliminarLaboratorio(tenant); } }
        ]}
      ]);
    }

    // Activa/desactiva, SOLO el superadmin y laboratorio por laboratorio,
    // las dos funciones de Sedes/Tomas de Muestra (ver su comentario en
    // catalog.js). Apagado por defecto: un laboratorio nuevo o ya existente
    // que nunca se toque aquí no ve ni un campo nuevo en ningún lado. Una
    // vez activado, el propio Administrador del laboratorio crea y
    // administra sus sedes/tomas de muestra desde su Configuración — este
    // modal solo prende/apaga el interruptor, no administra los datos.
    function abrirConfigurarMultisede(tenant) {
      var wrap = U.openModal(
        '<h3 class="modal-title">' + U.icon("building") + " Sedes y Tomas de Muestra — " + U.esc(tenant.nombre) + "</h3>" +
        '<p class="text-muted" style="margin-top:0">Actívalas solo para el laboratorio que de verdad las necesite — quedan apagadas por defecto y no afectan a ningún otro laboratorio. Una vez activada cualquiera de las dos, el Administrador de ' + U.esc(tenant.nombre) + ' encontrará "Sedes y Tomas de Muestra" en su Configuración para crearlas y administrarlas él mismo.</p>' +
        '<div class="card" style="background:var(--surface-2);box-shadow:none;margin-bottom:10px">' +
        '<label class="checkbox-row"><input type="checkbox" id="f_multisede" ' + (tenant.multisede ? "checked" : "") + '/> <b>Multisede</b> — el laboratorio tiene varias sedes/sucursales, cada una con sus propios usuarios</label>' +
        '<p class="text-muted" style="margin:4px 0 0 26px;font-size:12px">Ej. una misma razón social con "Sede Norte" y "Sede Centro". El paciente sigue siendo uno solo para todo el laboratorio; cada orden queda marcada con la sede donde se tomó.</p>' +
        "</div>" +
        '<div class="card" style="background:var(--surface-2);box-shadow:none">' +
        '<label class="checkbox-row"><input type="checkbox" id="f_tomasMuestra" ' + (tenant.tomasMuestraHabilitado ? "checked" : "") + '/> <b>Tomas de Muestra</b> — el laboratorio quiere diferenciar varios puntos de recolección</label>' +
        '<p class="text-muted" style="margin:4px 0 0 26px;font-size:12px">Útil incluso en un laboratorio de una sola sede (ej. su propia sala + 2 puntos externos). Si además activas Multisede, cada toma de muestra se anida dentro de una sede concreta.</p>' +
        "</div>" +
        '<div class="card" style="background:var(--surface-2);box-shadow:none;margin-top:10px">' +
        '<label class="checkbox-row"><input type="checkbox" id="f_veterinaria" ' + (tenant.veterinariaHabilitada ? "checked" : "") + '/> <b>🐾 Veterinaria</b> — el laboratorio también atiende mascotas</label>' +
        '<p class="text-muted" style="margin:4px 0 0 26px;font-size:12px">Agrega el selector "Tipo de Paciente" (Humano/Animal) en Nuevo Paciente, el botón "Duplicar para Veterinaria" en el Catálogo, y el sello "INFORME VETERINARIO" en el informe de resultados. Apagado, el laboratorio no ve nada de esto, exactamente como hoy.</p>' +
        "</div>" +
        '<div class="flex gap-2 justify-between" style="margin-top:16px"><button class="btn btn-ghost" data-modal-close>Cancelar</button><button type="button" class="btn btn-primary" id="btn-guardar-multisede">' + U.icon("check") + " Guardar</button></div>"
      );
      wrap.querySelector("#btn-guardar-multisede").addEventListener("click", function () {
        var session = BIO_AUTH.getSession();
        var multisede = wrap.querySelector("#f_multisede").checked;
        var tomasMuestraHabilitado = wrap.querySelector("#f_tomasMuestra").checked;
        var veterinariaHabilitada = wrap.querySelector("#f_veterinaria").checked;
        var cambios = [];
        if (multisede !== !!tenant.multisede) cambios.push(multisede ? "activó Multisede" : "desactivó Multisede");
        if (tomasMuestraHabilitado !== !!tenant.tomasMuestraHabilitado) cambios.push(tomasMuestraHabilitado ? "activó Tomas de Muestra" : "desactivó Tomas de Muestra");
        if (veterinariaHabilitada !== !!tenant.veterinariaHabilitada) cambios.push(veterinariaHabilitada ? "activó Veterinaria" : "desactivó Veterinaria");
        tenant.multisede = multisede;
        tenant.tomasMuestraHabilitado = tomasMuestraHabilitado;
        tenant.veterinariaHabilitada = veterinariaHabilitada;
        S.updateTenant(tenant.id, { multisede: multisede, tomasMuestraHabilitado: tomasMuestraHabilitado, veterinariaHabilitada: veterinariaHabilitada });
        // addAudit() exige un tenantId real para escribir (el superadmin no
        // tiene uno propio — session.tenantId es null) — se usa el del
        // LABORATORIO para que el cambio quede visible en SU Trazabilidad,
        // con el autor identificado como soporte/superadmin, no como si lo
        // hubiera hecho alguien del propio laboratorio.
        if (cambios.length) S.addAudit(tenant.id, session.nombre + " (Soporte BIOsoft)", "superadmin", "CONFIGURE_MULTISEDE", "laboratorio", tenant.id, "El superadmin " + cambios.join(" y ") + " para este laboratorio.");
        U.toast("Guardado.", "success");
        U.closeModal(wrap);
      });
    }

    // El primer plan (ordenado por límite de usuarios) que alcanza a cubrir
    // esta cantidad de usuarios activos — "Corporativo" tiene
    // limiteUsuarios null (sin tope), así que siempre califica como última
    // opción si ningún otro plan alcanza.
    function planSugeridoParaUsuarios(cantidadUsuarios) {
      var candidatos = BIO_PLANES.PLANES.filter(function (p) { return p.limiteUsuarios == null || p.limiteUsuarios >= cantidadUsuarios; });
      candidatos.sort(function (a, b) { return (a.limiteUsuarios == null ? Infinity : a.limiteUsuarios) - (b.limiteUsuarios == null ? Infinity : b.limiteUsuarios); });
      return candidatos[0] || null;
    }

    // Un laboratorio quedó con más usuarios ACTIVOS que los que permite su
    // plan (ver el badge rojo "X / Y" en la tabla) — casi siempre porque
    // reactivó a alguien que antes había desactivado, antes de que
    // "Activar" empezara a respetar el límite (ver views-admin.js ->
    // BIO_VIEWS.usuarios). Este panel le da al superadmin las DOS salidas
    // reales: desactivar a quien sobre, o proponerle al laboratorio subir
    // de plan para que le quede cubierto sin tocar a nadie.
    function abrirResolverLimiteUsuarios(tenant) {
      var wrapCargando = U.openModal('<h3 class="modal-title">Cargando usuarios de ' + U.esc(tenant.nombre) + '…</h3><p class="text-muted">Un momento.</p>');
      conLimiteDeTiempo(function () { return S.tenantsGlobal.listUsuarios(tenant.id); }).then(function (usuarios) {
        U.closeModal(wrapCargando);
        var activos = usuarios.filter(function (u) { return u.activo; });
        var limite = tenant.maxUsuarios || 0;
        var exceso = Math.max(0, activos.length - limite);
        if (!exceso) { U.toast("Este laboratorio ya está dentro de su límite de usuarios.", "success"); cargar(); return; }
        var planActual = BIO_PLANES.porId(tenant.planId);
        var planSugerido = planSugeridoParaUsuarios(activos.length);
        var numeroTenant = (tenant.telefonos || "").replace(/\D/g, "");
        var msgUpgrade = "Hola 👋 Notamos que " + tenant.nombre + " tiene " + activos.length + " usuarios activos, " + exceso + " más de los " + limite +
          " incluidos en su plan actual" + (planActual ? " (" + planActual.nombre + ")" : "") + ". Si prefieren mantenerlos a todos, podemos subirlos al Plan " +
          (planSugerido ? planSugerido.nombre + " (" + planSugerido.usuarios + ")" : "siguiente") + " para que les quede todo cubierto, sin tener que desactivar a nadie. ¿Les interesa?";
        var wrap = U.openModal(
          '<h3 class="modal-title">⚠️ ' + U.esc(tenant.nombre) + ' tiene ' + exceso + ' usuario(s) más de los contratados</h3>' +
          '<p class="text-muted" style="margin-top:0">Su plan actual' + (planActual ? " (<b>" + U.esc(planActual.nombre) + "</b>)" : "") +
          ' permite <b>' + limite + ' usuario(s) activo(s)</b>, pero tiene <b>' + activos.length + ' activos</b> ahora mismo. Elige cómo ajustarlo:</p>' +
          '<div class="card" style="background:var(--surface-2);margin-bottom:14px">' +
          '<p style="margin:0 0 4px;font-weight:700;font-size:13.5px">Opción 1 — Desactivar usuarios para ajustarse al plan</p>' +
          '<p class="text-muted" style="margin:0 0 10px;font-size:12.5px">Marca a quién(es) desactivar — con <b>' + exceso + '</b> queda exacto en ' + limite + '/' + limite + '.</p>' +
          '<div class="table-wrap"><table><thead><tr><th></th><th>Nombre</th><th>Usuario</th><th>Rol</th></tr></thead><tbody>' +
          activos.map(function (u) {
            return '<tr><td><input type="checkbox" class="chk-resolver-desactivar" data-id="' + u.id + '" data-nombre="' + U.esc(u.nombre || u.username) + '"/></td>' +
              "<td>" + U.esc(u.nombre || "—") + "</td><td>" + U.esc(u.username) + "</td><td>" + U.esc(C.rolLabel(u.rol, tenant.pais)) + "</td></tr>";
          }).join("") + "</tbody></table></div>" +
          '<p id="resolver-limite-contador" class="text-muted" style="margin:10px 0 0;font-size:12.5px;font-weight:600"></p>' +
          '<button type="button" class="btn btn-danger btn-block" id="btn-resolver-desactivar" style="margin-top:10px" disabled>Desactivar Seleccionados</button>' +
          "</div>" +
          '<div class="card" style="background:var(--surface-2)">' +
          '<p style="margin:0 0 4px;font-weight:700;font-size:13.5px">Opción 2 — Subir de plan para cubrir a todos</p>' +
          '<p class="text-muted" style="margin:0 0 10px;font-size:12.5px">' +
          (planSugerido ? "Con " + activos.length + " usuarios activos, el Plan <b>" + U.esc(planSugerido.nombre) + "</b> (" + U.esc(planSugerido.usuarios) + ") es el que les cubre sin desactivar a nadie." : "Ningún plan cubre esta cantidad de usuarios — habla con el laboratorio para un acuerdo especial.") +
          "</p>" +
          (numeroTenant
            ? '<a class="btn btn-whatsapp btn-block" href="https://wa.me/' + numeroTenant + '?text=' + encodeURIComponent(msgUpgrade) + '" target="_blank" rel="noopener">' + U.icon("send") + " Proponer Subir de Plan por WhatsApp</a>"
            : '<p class="text-muted" style="font-size:12px;margin:0">Este laboratorio no tiene un WhatsApp registrado — edítalo en "Editar Datos del Laboratorio" para poder escribirle desde aquí.</p>') +
          "</div>" +
          '<div class="flex justify-between" style="margin-top:16px"><button class="btn btn-ghost" data-modal-close>Cerrar</button><span></span></div>'
        );
        var checks = wrap.querySelectorAll(".chk-resolver-desactivar");
        var contador = wrap.querySelector("#resolver-limite-contador");
        var btnDesactivar = wrap.querySelector("#btn-resolver-desactivar");
        function actualizarContador() {
          var seleccionados = Array.prototype.filter.call(checks, function (c) { return c.checked; });
          var n = seleccionados.length;
          contador.textContent = n === 0 ? "Ningún usuario seleccionado todavía." :
            n < exceso ? "Seleccionaste " + n + " de " + exceso + " necesarios para quedar dentro del plan." :
            "Seleccionaste " + n + " — con esto queda " + (limite + Math.max(0, n - exceso)) + "/" + limite + (n === exceso ? " (exacto)" : "") + ".";
          contador.style.color = n >= exceso ? "var(--success)" : "";
          btnDesactivar.disabled = n === 0;
          btnDesactivar.textContent = n === 0 ? "Desactivar Seleccionados" : "Desactivar " + n + " Usuario(s) Seleccionado(s)";
        }
        checks.forEach(function (c) { c.addEventListener("change", actualizarContador); });
        actualizarContador();
        btnDesactivar.addEventListener("click", function () {
          var seleccionados = Array.prototype.filter.call(checks, function (c) { return c.checked; });
          if (!seleccionados.length) return;
          if (!confirm("¿Desactivar " + seleccionados.length + " usuario(s) de " + tenant.nombre + "? Podrán reactivarse después si hace falta.")) return;
          btnDesactivar.disabled = true; btnDesactivar.textContent = "Desactivando…";
          Promise.all(seleccionados.map(function (c) { return S.tenantsGlobal.desactivarUsuario(tenant.id, c.dataset.id, c.dataset.nombre); }))
            .then(function () {
              U.toast(seleccionados.length + " usuario(s) desactivado(s) correctamente.", "success");
              U.closeModal(wrap);
              cargar();
            }).catch(function (err) {
              btnDesactivar.disabled = false; btnDesactivar.textContent = "Desactivar " + seleccionados.length + " Usuario(s) Seleccionado(s)";
              U.toast("No se pudo desactivar: " + S.mensajeErrorFirestore(err), "error");
            });
        });
      }).catch(function (err) {
        U.closeModal(wrapCargando);
        U.toast("No se pudieron cargar los usuarios: " + S.mensajeErrorFirestore(err), "error");
      });
    }

    // Pensado para corregir un laboratorio duplicado (ej. el mismo quedó
    // creado dos o tres veces por un reenvío del formulario de
    // auto-registro, ver activar.js) ANTES de que tenga ningún uso real —
    // no para "dar de baja" a un cliente que sí llegó a usar BIOsoft, por
    // eso se bloquea de plano (sin forma de saltárselo desde aquí) si el
    // laboratorio ya tiene al menos un paciente o una orden registrada,
    // para proteger información clínica real de un borrado accidental.
    function abrirEliminarLaboratorio(tenant) {
      var pacientes = tenant._pacientes || 0;
      var ordenes = tenant._ordenes || 0;
      if (pacientes > 0 || ordenes > 0) {
        U.openModal(
          '<h3 class="modal-title">No se puede eliminar ' + U.esc(tenant.nombre) + '</h3>' +
          '<p class="text-muted" style="margin-top:0">Este laboratorio ya tiene <b>' + pacientes + ' paciente(s)</b> y <b>' + ordenes + ' orden(es)</b> registrada(s) — para proteger información clínica real, aquí solo se puede eliminar un laboratorio que todavía no tiene ningún uso (por ejemplo, un duplicado creado por error, recién registrado y nunca usado).</p>' +
          '<div class="flex justify-between" style="margin-top:14px"><button class="btn btn-ghost" data-modal-close>Cerrar</button><span></span></div>'
        );
        return;
      }
      var usuarios = tenant._usuarios || 0;
      var wrap = U.openModal(
        '<h3 class="modal-title">🗑️ Eliminar ' + U.esc(tenant.nombre) + '</h3>' +
        '<p class="text-muted" style="margin-top:0">Este laboratorio todavía no tiene pacientes ni órdenes registradas' + (usuarios ? (" — pero sí tiene " + usuarios + " usuario(s) creado(s)") : "") + '. Esta acción borra el laboratorio y todos sus datos (usuarios, configuración, catálogo propio, etc.) de forma <b>permanente — no se puede deshacer</b>.</p>' +
        '<label class="checkbox-row" style="margin-top:6px"><input type="checkbox" id="el-confirmo"/> Confirmo que quiero eliminar este laboratorio de forma permanente</label>' +
        '<div class="flex gap-2 justify-between" style="margin-top:16px"><button class="btn btn-ghost" data-modal-close>Cancelar</button><button class="btn btn-danger" id="el-confirmar" disabled>' + U.icon("trash") + ' Eliminar Laboratorio</button></div>'
      );
      var chk = wrap.querySelector("#el-confirmo");
      var btn = wrap.querySelector("#el-confirmar");
      chk.addEventListener("change", function () { btn.disabled = !chk.checked; });
      btn.addEventListener("click", function () {
        btn.disabled = true; btn.textContent = "Eliminando…";
        conLimiteDeTiempo(function () { return S.tenantsGlobal.eliminar(tenant.id); }).then(function () {
          U.closeModal(wrap);
          U.toast("Laboratorio eliminado.", "success");
          cargar();
        }).catch(function (err) {
          btn.disabled = false; btn.textContent = "Eliminar Laboratorio";
          U.toast("No se pudo eliminar: " + S.mensajeErrorFirestore(err), "error");
        });
      });
    }

    function recordarPagoPorWhatsapp(tenant) {
      var plan = BIO_PLANES.porId(tenant.planId);
      var numero = (tenant.telefonos || "").replace(/\D/g, "");
      if (!numero) { U.toast("Este laboratorio no tiene un número de WhatsApp registrado.", "error"); return; }
      var msg = "Hola 👋 Te escribimos de BIOsoft: la mensualidad de " + (plan ? "tu Plan " + plan.nombre : "tu plan") + " en " + tenant.nombre +
        (tenant.fechaProximoPago ? " vence el " + U.fmtFechaCorta(tenant.fechaProximoPago) : " está próxima a vencer") + ". ¿Te ayudamos a coordinar el pago?";
      window.open("https://wa.me/" + numero + "?text=" + encodeURIComponent(msg), "_blank");
    }

    // BIOsoft es 100% del lado del cliente (sin backend propio) — no existe
    // hoy un "cronómetro" que mande el correo solo, sin que nadie lo revise,
    // exactamente al minuto en que se cumplen los 3 días. Este botón es la
    // forma real de cumplir esa promesa: un clic, desde este panel, manda
    // AMBOS canales (WhatsApp + correo) ya redactados — pensado para
    // revisarlo aquí todos los días y recordarle a quien esté por vencer o
    // ya haya vencido su prueba que elija un plan.
    function abrirRecordarPrueba(tenant) {
      var estado = BIO_PLANES.estadoCuenta(tenant);
      var dias = tenant.fechaFinPrueba ? BIO_PLANES.diasRestantes(tenant.fechaFinPrueba) : null;
      var numero = (tenant.telefonos || "").replace(/\D/g, "");
      var mensaje = estado === "prueba_vencida"
        ? "Hola 👋 Te escribimos de BIOsoft: la prueba gratis de " + tenant.nombre + " ya terminó. Si te gustó cómo funciona con tus propios datos, elige un plan y seguimos sin perder nada de lo que ya cargaste. ¿Cuál plan te sirve más?"
        : "Hola 👋 Te escribimos de BIOsoft: la prueba gratis de " + tenant.nombre + " termina en " + dias + " día(s). Cuéntanos qué te pareció y, si quieres continuar, elige un plan para no perder lo que ya cargaste. ¿Te ayudamos a elegir?";
      var wrap = U.openModal(
        '<h3 class="modal-title">Recordar prueba a ' + U.esc(tenant.nombre) + '</h3>' +
        '<p class="text-muted" style="margin-top:0">' + (estado === "prueba_vencida" ? "Su prueba gratis ya venció." : "Su prueba gratis termina en " + dias + " día(s).") + " Envía el mensaje por WhatsApp y/o por correo — ambos ya redactados, listos para mandar.</p>" +
        '<div class="field"><label>Mensaje</label><textarea id="rp-msg">' + U.esc(mensaje) + "</textarea></div>" +
        (numero ? '<a class="btn btn-whatsapp btn-block" id="rp-wa" target="_blank" rel="noopener">' + U.icon("send") + " Enviar por WhatsApp</a>" : '<p class="text-muted" style="font-size:12.5px">Este laboratorio no tiene un número de WhatsApp registrado.</p>') +
        (tenant.email ? U.emailProviderButtonsHtml("rp-mail") : '<p class="text-muted" style="font-size:12.5px">Este laboratorio no tiene un correo registrado.</p>') +
        '<div class="flex justify-between" style="margin-top:14px"><button type="button" class="btn btn-ghost" data-modal-close>Cerrar</button><span></span></div>'
      );
      var msgBox = wrap.querySelector("#rp-msg");
      var waBtn = wrap.querySelector("#rp-wa");
      if (waBtn) {
        var actualizarWaHref = function () { waBtn.href = "https://wa.me/" + numero + "?text=" + encodeURIComponent(msgBox.value); };
        actualizarWaHref();
        msgBox.addEventListener("input", actualizarWaHref);
      }
      if (tenant.email) {
        var asunto = "Tu prueba gratis de BIOsoft " + (estado === "prueba_vencida" ? "ya terminó" : "está por terminar");
        ["gmail", "outlook", "mailto"].forEach(function (proveedor) {
          var btn = wrap.querySelector("#rp-mail-" + proveedor);
          if (btn) btn.addEventListener("click", function () { window.open(U.emailLinks(tenant.email, asunto, msgBox.value)[proveedor], "_blank"); });
        });
      }
    }

    function abrirEditarPlan(tenant) {
      var wrap = U.openModal(
        '<h3 class="modal-title">Plan de ' + U.esc(tenant.nombre) + '</h3>' +
        '<p class="text-muted" style="margin-top:0">Este límite controla cuántos usuarios puede crear el laboratorio desde su propio panel. Cámbialo cuando el cliente suba (o baje) de plan.</p>' +
        '<form id="plan-form">' +
        F.sel("planId", "Plan Contratado", [""].concat(BIO_PLANES.PLANES.map(function (p) { return p.id; })).concat(["personalizado"]).map(function (id) {
          // "personalizado" es un plan a la medida, fuera de los 4 planes de
          // lista (ver BIO_PLANES.PLANES en planes.js) — para cuando se
          // negocia un número de usuarios distinto al de cualquier franja
          // (ej. 7 usuarios, que no coincide ni con Equipo ni con Avanzado).
          // No tiene precio de lista: el precio final se negocia aparte y
          // se deja constancia en el contrato, no aquí.
          if (id === "personalizado") {
            return "<option value='personalizado' " + (tenant.planId === "personalizado" ? "selected" : "") + ">👤 Personalizado (número de usuarios negociado)</option>";
          }
          var p = BIO_PLANES.porId(id);
          return "<option value='" + id + "' " + (id === (tenant.planId || "") ? "selected" : "") + ">" + (p ? p.nombre + " (" + p.usuarios + ")" : "— Sin asignar —") + "</option>";
        }).join("")) +
        '<div id="precio-plan-box" class="form-grid"></div>' +
        '<div class="field"><label>Límite de usuarios (se ajusta solo según el plan, o edítalo manual — con "Personalizado" queda libre para escribir el número negociado)</label><input type="number" id="f_maxUsuarios" min="1" value="' + (tenant.maxUsuarios || "") + '"/></div>' +
        '<div class="field"><label class="flex gap-2" style="align-items:center;font-weight:400"><input type="checkbox" id="f_paginaWebAutorizada" ' + (tenant.paginaWebAutorizada ? "checked" : "") + ' style="width:auto"/> 🌐 Autorizar "Página Web" (función premium: sitio real + consulta de resultados)</label></div>' +
        '<p class="text-muted" style="margin:-4px 0 10px;font-size:12px">Sin esto marcado, el laboratorio ve la función en Configuración pero, al intentar activarla, le aparece la publicidad para contratarla — no la puede activar él mismo. Márcalo solo cuando ya la haya contratado.</p>' +
        (window.BIO_CONTABILIDAD && window.BIO_CONTABILIDAD.paisTieneContabilidad(tenant.pais)
          ? '<div class="field"><label class="flex gap-2" style="align-items:center;font-weight:400"><input type="checkbox" id="f_moduloContableAutorizado" ' + (tenant.moduloContableAutorizado ? "checked" : "") + ' style="width:auto"/> 📊 Autorizar "Módulo Contable" (función premium: Plan de Cuentas, libros y estados financieros)</label></div>' +
            '<p class="text-muted" style="margin:-4px 0 10px;font-size:12px">Sin esto marcado, el laboratorio ve el ítem en el menú con un candado 🔒 y, al hacer clic, le aparece la publicidad para contratarlo. Márcalo solo cuando ya lo haya contratado.</p>'
          : "") +
        '<fieldset><legend>Facturación y Fechas de Pago</legend><div class="form-grid">' +
        '<div class="field"><label>Fecha de inicio del plan</label><input type="date" id="f_fechaInicioPlan" value="' + (tenant.fechaInicioPlan || "") + '"/></div>' +
        '<div class="field"><label>Próxima fecha de pago (corte)</label><input type="date" id="f_fechaProximoPago" value="' + (tenant.fechaProximoPago || "") + '"/></div>' +
        '<div class="field"><label>Ciclo de cobro habitual (días)</label><input type="number" id="f_cicloCobroDias" min="1" value="' + (tenant.cicloCobroDias || 30) + '"/></div>' +
        '<div class="field"><label>Meses de membresía gratis (si aplica)</label><input type="number" id="f_mesesMembresiaGratis" min="1" value="' + (tenant.mesesMembresiaGratis || "") + '"/></div>' +
        '<div class="field"><label>Meses de cortesía sin cobro (regalo)</label><input type="number" id="f_mesesCortesia" min="0" value="' + (tenant.mesesCortesia || "") + '"/></div>' +
        '<div class="field"><label>Cobro por conexión de equipos (interfaz con analizadores)</label><select id="f_cobroEquipos">' +
        '<option value="" ' + ((tenant.cobroEquiposModo || "") === "" ? "selected" : "") + '>Según el plan contratado (por defecto)</option>' +
        '<option value="cobrar" ' + (tenant.cobroEquiposModo === "cobrar" ? "selected" : "") + '>Sí cobrar — $' + BIO_PLANES.INTERFAZ_EQUIPOS.costoPorEquipoUsd + ' USD (≈ $' + BIO_PLANES.INTERFAZ_EQUIPOS.costoPorEquipoCopFmt + ' COP) por equipo, pago único</option>' +
        '<option value="no_cobrar" ' + (tenant.cobroEquiposModo === "no_cobrar" ? "selected" : "") + '>No cobrar — incluido sin costo para este laboratorio</option>' +
        "</select></div>" +
        "</div>" +
        '<p class="text-muted" style="margin:2px 0 8px;font-size:12px">Estas fechas se fijan automáticamente según lo elegido la primera vez que envíes el contrato, pero puedes ajustarlas manualmente aquí. El cobro por conexión de equipos es independiente del plan: a algunos laboratorios se les cobra por equipo conectado y a otros no, sin importar el plan que tengan.</p>' +
        '<div class="field"><label class="flex gap-2" style="align-items:center;font-weight:400"><input type="checkbox" id="f_suspendido" ' + (tenant.suspendido ? "checked" : "") + ' style="width:auto"/> Suspender acceso del laboratorio (bloquea el ingreso por falta de pago)</label></div>' +
        "</fieldset>" +
        '<div class="flex gap-2 justify-between" style="margin-top:6px"><button type="button" class="btn btn-ghost" data-modal-close>Cancelar</button><button type="submit" class="btn btn-primary">' + U.icon("check") + " Guardar</button></div>" +
        "</form>"
      );
      // Valor del plan + descuento adicional negociado por laboratorio (ej.
      // un cliente antiguo, una cortesía puntual): se guarda como % en
      // tenant.descuentoPlan y de ahí en adelante el Contrato SIEMPRE cita
      // el valor YA descontado (ver pdf-contrato.js -> buildContratoPDF),
      // nunca el precio de lista, dejando constancia del descuento
      // aplicado. Solo el texto del "valor final" se reconstruye en cada
      // tecla (actualizarValorFinal) — el campo de descuento en sí NUNCA se
      // vuelve a crear mientras se escribe, para no perder el foco a mitad
      // de tecleo (bug real ya visto antes en otros formularios de esta
      // pantalla con el mismo patrón de "reconstruir todo en cada evento").
      var descuentoActual = tenant.descuentoPlan || 0;
      function actualizarValorFinal() {
        var p = BIO_PLANES.porId(wrap.querySelector("#f_planId").value);
        var txt = wrap.querySelector("#precio-final-txt");
        var inputDescuento = wrap.querySelector("#f_descuentoPlan");
        if (!p || !txt || !inputDescuento) return;
        descuentoActual = Math.max(0, Math.min(100, parseFloat(inputDescuento.value) || 0));
        var precioFinalCop = Math.round(p.precio * (1 - descuentoActual / 100));
        var precioFinalUsd = Math.round(p.usd * (1 - descuentoActual / 100));
        txt.innerHTML = "$" + precioFinalCop.toLocaleString("es-CO") + ' COP <span class="text-muted" style="font-weight:400">(aprox. $' + precioFinalUsd + " USD)</span>";
      }
      function renderInfoPlan() {
        var p = BIO_PLANES.porId(wrap.querySelector("#f_planId").value);
        var box = wrap.querySelector("#precio-plan-box");
        if (!p) { box.innerHTML = ""; return; }
        box.innerHTML =
          '<div class="field"><label>Valor mensual de lista del Plan</label><p style="margin:4px 0 0;font-weight:700">$' + p.precioFmt + ' COP <span class="text-muted" style="font-weight:400">(aprox. $' + p.usd + ' USD)</span></p></div>' +
          '<div class="field"><label>Descuento adicional para este laboratorio (%)</label><input type="number" id="f_descuentoPlan" min="0" max="100" step="0.5" value="' + descuentoActual + '"/></div>' +
          '<div class="field"><label>Valor mensual final a cobrar</label><p id="precio-final-txt" style="margin:4px 0 0;font-weight:700;color:var(--brand-primary)"></p></div>';
        wrap.querySelector("#f_descuentoPlan").addEventListener("input", actualizarValorFinal);
        actualizarValorFinal();
      }
      renderInfoPlan();
      wrap.querySelector("#f_planId").addEventListener("change", function () {
        // "Personalizado" nunca pisa el límite de usuarios ya escrito — es
        // justo el punto de este plan: el número lo define el superadmin a
        // mano, no una franja fija (ver F.sel("planId"...) más arriba).
        if (this.value !== "personalizado") {
          var p = BIO_PLANES.porId(this.value);
          wrap.querySelector("#f_maxUsuarios").value = p ? p.limiteUsuarios : "";
        }
        renderInfoPlan();
      });
      wrap.querySelector("#plan-form").addEventListener("submit", function (e) {
        e.preventDefault();
        var planId = wrap.querySelector("#f_planId").value;
        var maxUsuarios = parseInt(wrap.querySelector("#f_maxUsuarios").value, 10);
        var estabaSuspendido = !!tenant.suspendido;
        var quedaSuspendido = wrap.querySelector("#f_suspendido").checked;
        tenant.planId = planId || null;
        tenant.maxUsuarios = maxUsuarios || null;
        tenant.paginaWebAutorizada = wrap.querySelector("#f_paginaWebAutorizada").checked;
        var elModuloContable = wrap.querySelector("#f_moduloContableAutorizado");
        var yaEstabaAutorizadoContable = !!tenant.moduloContableAutorizado;
        if (elModuloContable) tenant.moduloContableAutorizado = elModuloContable.checked;
        // La primera vez que se autoriza, se siembra el Plan de Cuentas
        // por defecto del país del laboratorio — sembrarPlanPorDefecto ya
        // revisa que no haya cuentas creadas antes de insertar nada, así
        // que nunca duplica ni pisa un plan que el laboratorio ya haya
        // editado si se desautoriza y se vuelve a autorizar después.
        if (elModuloContable && tenant.moduloContableAutorizado && !yaEstabaAutorizadoContable) {
          S.contabilidad.sembrarPlanPorDefecto(tenant.id, tenant.pais).catch(function (err) { console.warn("BIOsoft: no se pudo sembrar el Plan de Cuentas ->", err); });
        }
        // Si el superadmin retira la autorización (ej. el cliente dejó de
        // pagar esa función), la página real también se apaga de inmediato
        // — sin esto, tenant.paginaWeb.activo seguía en true (quedó
        // guardado la última vez que el propio laboratorio la activó) y el
        // sitio público seguía funcionando igual, aunque ya no estuviera
        // autorizada. El merge:true en demoSitioWeb.set es a propósito:
        // apaga "real" sin borrar el logo/servicios/testimonios ya
        // publicados, para que si se reactiva la autorización más
        // adelante, el sitio vuelva a aparecer tal cual estaba, sin que el
        // laboratorio tenga que volver a cargar nada.
        if (!tenant.paginaWebAutorizada && tenant.paginaWeb && tenant.paginaWeb.activo) {
          tenant.paginaWeb = Object.assign({}, tenant.paginaWeb, { activo: false });
          S.demoSitioWeb.set(tenant.id, { real: false }, true).catch(function (err) { console.warn("BIOsoft: no se pudo apagar la Página Web pública ->", err); });
        }
        tenant.fechaInicioPlan = wrap.querySelector("#f_fechaInicioPlan").value || null;
        tenant.fechaProximoPago = wrap.querySelector("#f_fechaProximoPago").value || null;
        tenant.cicloCobroDias = parseInt(wrap.querySelector("#f_cicloCobroDias").value, 10) || 30;
        tenant.mesesMembresiaGratis = parseInt(wrap.querySelector("#f_mesesMembresiaGratis").value, 10) || null;
        tenant.mesesCortesia = parseInt(wrap.querySelector("#f_mesesCortesia").value, 10) || null;
        tenant.descuentoPlan = descuentoActual || null;
        tenant.cobroEquiposModo = wrap.querySelector("#f_cobroEquipos").value || null;
        tenant.suspendido = quedaSuspendido;
        if (quedaSuspendido && !estabaSuspendido) tenant.fechaSuspension = new Date().toISOString().slice(0, 10);
        if (!quedaSuspendido) tenant.fechaSuspension = null;
        // BIO_PLANES.estadoCuenta() revisa esPruebaGratis ANTES que
        // fechaProximoPago — si un laboratorio empezó con prueba gratis y
        // el superadmin le asigna un plan real aquí, hay que apagar esa
        // bandera; si no, el badge seguía mostrando "Prueba vencida" para
        // siempre según la fecha de fin de prueba (ya vieja), sin importar
        // qué plan o fecha de pago se le asignara después — el estado de
        // cuenta nunca se "actualizaba" a los ojos del cliente (bug real
        // reportado: cliente cambió de plan y guardó, pero seguía
        // apareciendo "Prueba vencida"). Solo se apaga al asignar un plan
        // real — dejar el plan en blanco no la vuelve a prender.
        if (planId) tenant.esPruebaGratis = false;
        S.updateTenant(tenant.id, {
          planId: tenant.planId, maxUsuarios: tenant.maxUsuarios, fechaInicioPlan: tenant.fechaInicioPlan,
          fechaProximoPago: tenant.fechaProximoPago, cicloCobroDias: tenant.cicloCobroDias,
          mesesMembresiaGratis: tenant.mesesMembresiaGratis, mesesCortesia: tenant.mesesCortesia,
          descuentoPlan: tenant.descuentoPlan, cobroEquiposModo: tenant.cobroEquiposModo,
          suspendido: tenant.suspendido, fechaSuspension: tenant.fechaSuspension, esPruebaGratis: tenant.esPruebaGratis,
          paginaWebAutorizada: tenant.paginaWebAutorizada, paginaWeb: tenant.paginaWeb,
          moduloContableAutorizado: tenant.moduloContableAutorizado
        });
        U.toast("Plan actualizado.", "success");
        U.closeModal(wrap);
      });
    }

    // Registrar el pago de la mensualidad de un laboratorio: pide la fecha
    // en que realmente pagó (muchos no pagan justo el día de corte — a
    // veces unos días tarde, a veces varios ciclos), genera su Recibo de
    // Pago en PDF listo para enviar, y activa el siguiente período
    // calculando solo la nueva fecha de corte (BIO_PLANES.
    // proximaFechaCobroTrasPago — ver planes.js: mantiene siempre el mismo
    // "día de corte" del laboratorio sin importar el atraso, en vez de
    // correrlo cada vez que alguien paga tarde). Si el laboratorio estaba
    // suspendido por falta de pago, este registro lo reactiva de una vez —
    // mismo flujo de "1. Generar y Descargar" / "2. Elige dónde enviarlo"
    // que ya usan Contrato y Licencia, para que se sienta igual de
    // conocido al usarlo.
    function abrirRegistrarPago(tenant) {
      var plan = BIO_PLANES.porId(tenant.planId);
      if (!plan) { U.toast('Asigna primero un plan a este laboratorio (botón "Plan").', "error"); return; }
      var descuentoPlanActual = tenant.descuentoPlan || 0;
      var precioEfectivoCop = descuentoPlanActual ? Math.round(plan.precio * (1 - descuentoPlanActual / 100)) : plan.precio;
      var precioEfectivoUsd = descuentoPlanActual ? Math.round(plan.usd * (1 - descuentoPlanActual / 100)) : plan.usd;
      var precioEfectivoFmt = precioEfectivoCop.toLocaleString("es-CO");
      var hoyISO = new Date().toISOString().slice(0, 10);
      var estadoActual = BIO_PLANES.estadoCuenta(tenant);
      var fechaCorteActualTxt = tenant.fechaProximoPago ? U.fmtFechaCorta(tenant.fechaProximoPago) : "—";
      var avisoAtraso = (estadoActual === "vencido" || tenant.suspendido)
        ? '<p class="text-danger" style="margin:4px 0 0;font-size:12.5px">⚠ Este laboratorio tiene el pago vencido' + (tenant.suspendido ? " y está SUSPENDIDO" : "") + " — al registrar el pago " + (tenant.suspendido ? "se reactivará su acceso y " : "") + "se calculará la próxima fecha de corte respetando su día de corte habitual, no desde hoy.</p>"
        : "";
      function construirMensaje(totalFmt, totalUsd, proximaFecha) {
        return "Hola 👋 Te confirmamos la recepción de tu pago a BIOsoft — Plan " + plan.nombre + " ($" + totalFmt + " COP, aprox. $" + totalUsd + " USD). Adjunto el recibo. Tu próxima fecha de corte es el " + U.fmtFechaCorta(proximaFecha) + ".";
      }
      var wrap = U.openModal(
        '<h3 class="modal-title">Registrar Pago — ' + U.esc(tenant.nombre) + '</h3>' +
        '<p class="text-muted" style="margin-top:0">Plan: <b>' + U.esc(plan.nombre) + '</b> (' + U.esc(plan.usuarios) + ') · Valor a cobrar: <b>$' + precioEfectivoFmt + ' COP</b> (aprox. $' + precioEfectivoUsd + ' USD)' +
        (descuentoPlanActual ? ' · incluye descuento adicional del <b>' + descuentoPlanActual + '%</b>' : '') +
        '</p>' +
        '<p class="text-muted" style="margin:0 0 10px;font-size:12.5px">Fecha de corte actual (antes de este pago): <b>' + fechaCorteActualTxt + '</b> · Estado: <b>' + U.esc(BIO_PLANES.ESTADOS_CUENTA[estadoActual].label) + '</b></p>' +
        avisoAtraso +
        '<div class="form-grid" style="margin-top:10px">' +
        '<div class="field"><label>Fecha en que pagó</label><input type="date" id="rp-fecha-pago" value="' + hoyISO + '" max="' + hoyISO + '"/></div>' +
        '<div class="field"><label>Nueva fecha de corte (se calcula sola, pero puedes ajustarla)</label><input type="date" id="rp-nueva-fecha"/></div>' +
        '<div class="field"><label>Correo del destinatario</label><input id="rp-email" type="email" value="' + U.esc(tenant.email || "") + '"/></div>' +
        '<div class="field"><label>WhatsApp del destinatario</label><input id="rp-whatsapp" value="' + U.esc(tenant.telefonos || "") + '"/></div>' +
        "</div>" +
        '<div class="field"><label>Mensaje</label><textarea id="rp-msg"></textarea></div>' +
        '<div class="flex gap-2 justify-between"><button class="btn btn-ghost" data-modal-close>Cancelar</button><button class="btn btn-primary" id="rp-go">' + U.icon("download") + " 1. Generar Recibo y Activar Período</button></div>" +
        bloquePaso2EnviarHtml("rp"),
        { lg: true }
      );
      var nuevaFechaEditadaManualmente = false;
      function recalcularNuevaFecha() {
        if (nuevaFechaEditadaManualmente) return;
        var fechaPago = wrap.querySelector("#rp-fecha-pago").value || hoyISO;
        wrap.querySelector("#rp-nueva-fecha").value = BIO_PLANES.proximaFechaCobroTrasPago(tenant, fechaPago);
      }
      recalcularNuevaFecha();
      wrap.querySelector("#rp-msg").value = construirMensaje(precioEfectivoFmt, precioEfectivoUsd, wrap.querySelector("#rp-nueva-fecha").value);
      wrap.querySelector("#rp-fecha-pago").addEventListener("change", function () {
        recalcularNuevaFecha();
        if (!msgEditadoManualmenteRP) wrap.querySelector("#rp-msg").value = construirMensaje(precioEfectivoFmt, precioEfectivoUsd, wrap.querySelector("#rp-nueva-fecha").value);
      });
      var msgEditadoManualmenteRP = false;
      wrap.querySelector("#rp-msg").addEventListener("input", function () { msgEditadoManualmenteRP = true; });
      wrap.querySelector("#rp-nueva-fecha").addEventListener("change", function () {
        nuevaFechaEditadaManualmente = true;
        if (!msgEditadoManualmenteRP) wrap.querySelector("#rp-msg").value = construirMensaje(precioEfectivoFmt, precioEfectivoUsd, wrap.querySelector("#rp-nueva-fecha").value);
      });
      wrap.querySelector("#rp-go").addEventListener("click", function (e) {
        var email = wrap.querySelector("#rp-email").value.trim();
        var whatsapp = wrap.querySelector("#rp-whatsapp").value.trim();
        var msg = wrap.querySelector("#rp-msg").value;
        var fechaPagoElegida = wrap.querySelector("#rp-fecha-pago").value || hoyISO;
        var nuevaFechaElegida = wrap.querySelector("#rp-nueva-fecha").value;
        if (!nuevaFechaElegida) { U.toast("La nueva fecha de corte es obligatoria.", "error"); return; }
        if (!email && !whatsapp) { U.toast("Ingresa un correo o un número de WhatsApp.", "error"); return; }
        var btn = e.currentTarget;
        var htmlOriginal = btn.innerHTML;
        btn.disabled = true; btn.innerHTML = "Generando…";
        try {
          var estabaSuspendido = !!tenant.suspendido;
          var pago = { fecha: fechaPagoElegida, concepto: "Mensualidad", totalFmt: precioEfectivoFmt, totalUSD: precioEfectivoUsd, proximaFecha: nuevaFechaElegida };
          var bytes = BIO_PDF_CRM.buildReciboPDF(tenantParaDocs(tenant), plan, pago);
          var nombreArchivo = "Recibo_BIOsoft_" + (tenant.nombre || "Cliente").replace(/\s+/g, "_") + ".pdf";
          U.downloadBytes(bytes, nombreArchivo);
          tenant.fechaProximoPago = nuevaFechaElegida;
          tenant.suspendido = false;
          tenant.fechaSuspension = null;
          S.updateTenant(tenant.id, { fechaProximoPago: tenant.fechaProximoPago, suspendido: false, fechaSuspension: null });
          wirePaso2Enviar(wrap, "rp", { bytes: bytes, filename: nombreArchivo, mensaje: msg, email: email, asunto: "Recibo de Pago — BIOsoft (" + plan.nombre + ")", whatsapp: whatsapp });
          U.toast("Pago registrado" + (estabaSuspendido ? " y acceso reactivado" : "") + " — próxima fecha de corte: " + U.fmtFechaCorta(nuevaFechaElegida) + ".", "success");
          build();
        } catch (err) {
          console.error("BIOsoft: no se pudo registrar el pago ->", err);
          U.toast("No se pudo registrar el pago: " + (err && err.message ? err.message : err) + ". Si el problema sigue, recarga la página (Ctrl+Shift+R) e inténtalo de nuevo.", "error");
        } finally {
          btn.disabled = false; btn.innerHTML = htmlOriginal;
        }
      });
    }

    function abrirEditarDatos(tenant) {
      var wrap = U.openModal(
        '<h3 class="modal-title">Datos de ' + U.esc(tenant.nombre) + '</h3>' +
        '<p class="text-muted" style="margin-top:0">Corrige aquí cualquier dato del registro. Al guardar, la próxima vez que generes el contrato saldrá con la información actualizada.</p>' +
        '<form id="datos-form"><div class="form-grid">' +
        F.inp("nombre", "Nombre del Laboratorio", tenant.nombre || "", true) +
        F.inp("nit", "NIT / RIF / RUC", tenant.nit || "") +
        F.sel("pais", "País", ["CO", "VE", "EC"].map(function (p) {
          return "<option value='" + p + "' " + (p === tenant.pais ? "selected" : "") + ">" + (p === "CO" ? "Colombia" : p === "VE" ? "Venezuela" : "Ecuador") + "</option>";
        }).join("")) +
        F.inp("direccion", "Dirección", tenant.direccion || "") +
        F.inp("telefonos", "Teléfonos (WhatsApp)", tenant.telefonos || "") +
        F.inp("telefonoFijo", "Teléfono Fijo", tenant.telefonoFijo || "") +
        F.inp("email", "Correo del Laboratorio (aparece en reportes y documentos)", tenant.email || "") +
        F.inp("contactoNombre", "Nombre del Contacto", tenant.contactoNombre || "") +
        "</div>" +
        '<div class="flex gap-2 justify-between" style="margin-top:6px"><button type="button" class="btn btn-ghost" data-modal-close>Cancelar</button><button type="submit" class="btn btn-primary">' + U.icon("check") + " Guardar</button></div>" +
        "</form>"
      );
      actualizarLabelDocumento(wrap, "pais", "nit");
      wrap.querySelector("#f_pais").addEventListener("change", function () { actualizarLabelDocumento(wrap, "pais", "nit"); });
      wrap.querySelector("#datos-form").addEventListener("submit", function (e) {
        e.preventDefault();
        var g = function (id) { return wrap.querySelector("#f_" + id).value.trim(); };
        if (!g("nombre")) { U.toast("El nombre del laboratorio es obligatorio.", "error"); return; }
        tenant.nombre = g("nombre");
        tenant.nit = C.normalizarDocumentoTributario(g("nit"), g("pais"));
        tenant.pais = g("pais");
        tenant.direccion = g("direccion");
        tenant.telefonos = g("telefonos");
        tenant.telefonoFijo = g("telefonoFijo");
        tenant.email = g("email");
        tenant.contactoNombre = g("contactoNombre");
        S.updateTenant(tenant.id, {
          nombre: tenant.nombre, nit: tenant.nit, pais: tenant.pais, direccion: tenant.direccion,
          telefonos: tenant.telefonos, telefonoFijo: tenant.telefonoFijo, email: tenant.email, contactoNombre: tenant.contactoNombre
        });
        U.toast("Datos actualizados. Ya puedes volver a generar el contrato.", "success");
        U.closeModal(wrap);
      });
    }

    // Crea el registro en el CRM (crmClientes) vinculado a este laboratorio si
    // todavía no existe uno — evita duplicados comprobando por tenantId antes
    // de crear. El estado de pago (fechas, suspensión) sigue viviendo SOLO en
    // el laboratorio: el CRM lo lee en vivo desde ahí (ver views-crm.js), así
    // que aquí no se copian esos campos, solo la identidad del cliente.
    function sincronizarConCRM(tenant) {
      return S.crm.list().then(function (clientes) {
        var yaExiste = clientes.filter(function (c) { return c.tenantId === tenant.id; })[0];
        if (yaExiste) return { creado: false };
        return S.crm.create({
          origen: "laboratorio_cliente",
          estado: "activo",
          tenantId: tenant.id,
          laboratorio: { nombre: tenant.nombre, nit: tenant.nit, ciudad: tenant.direccion || "", pais: tenant.pais },
          contacto: { nombre: tenant.contactoNombre || tenant.nombre, whatsapp: tenant.telefonos, correo: tenant.email },
          planId: tenant.planId || "",
          seccionesIds: [],
          notas: "Sincronizado automáticamente desde Laboratorios Cliente."
        }).then(function () { return { creado: true }; });
      });
    }

    function tenantParaDocs(tenant, extra) {
      // Antes esto dejaba SIEMPRE la frase genérica "según la configuración
      // de tu laboratorio" en la cláusula SEXTA del Contrato — un cliente
      // real la señaló como "campo de plantilla sin completar" al revisar
      // el texto con su abogado. Ahora se listan las secciones REALES ya
      // configuradas para este laboratorio (ver C.seccionesEfectivas), con
      // esa frase genérica solo como respaldo si por algún motivo no hay
      // ninguna.
      var nombresSecciones = C.seccionesEfectivas(tenant).map(function (s) { return s.nombre; });
      var doc = {
        laboratorio: { nombre: tenant.nombre, nit: tenant.nit, pais: tenant.pais, ciudad: tenant.direccion || "" },
        contacto: { nombre: tenant.contactoNombre || tenant.nombre, whatsapp: tenant.telefonos, correo: tenant.email },
        seccionesTexto: nombresSecciones.length ? nombresSecciones.join(", ") : "según la configuración de tu laboratorio"
      };
      // El laboratorio puede operar bajo un nombre comercial, pero firmar
      // legalmente como una persona natural distinta, con su propio
      // documento de identidad (ver "Generar el Contrato a nombre de una
      // persona natural" en abrirEnviarContrato, y pdf-contrato.js ->
      // buildContratoPDF/buildLicenciaPDF/buildReciboPDF). Una vez
      // guardada en el laboratorio, esa persona se aplica AUTOMÁTICAMENTE
      // a cualquier documento que se genere después (Licencia, Recibo de
      // Pago, Guía de Conexión), no solo al Contrato — para que todos
      // identifiquen siempre a la misma persona, de forma consistente.
      // "extra.personaNatural" permite pasar un valor explícito (ej. el
      // que se acaba de editar en el propio modal de "Enviar Contrato",
      // antes de que quede guardado en el laboratorio) que tiene prioridad
      // sobre lo ya guardado, incluso para "apagarlo" (null) en esta
      // generación puntual sin borrar lo guardado.
      if (extra && "personaNatural" in extra) {
        if (extra.personaNatural) doc.personaNatural = extra.personaNatural;
      } else if (tenant.personaNaturalContrato && tenant.personaNaturalNombre) {
        doc.personaNatural = { nombre: tenant.personaNaturalNombre, documento: tenant.personaNaturalDocumento, tipoDocumento: tenant.personaNaturalTipoDocumento || "Cédula de Ciudadanía" };
      }
      return doc;
    }

    // El N.° de Licencia debe ser el MISMO siempre para un laboratorio, sin
    // importar cuántas veces se reimprima el Contrato o la Licencia por
    // separado — se genera una única vez (ver pdf-contrato.js ->
    // generarNumeroLicencia) y de ahí en adelante se lee siempre del propio
    // tenant, nunca se recalcula.
    function numeroLicenciaDe(tenant) {
      if (!tenant.licenciaNumero) {
        tenant.licenciaNumero = BIO_PDF_CRM.generarNumeroLicencia(tenant);
        tenant.licenciaFechaExpedicion = tenant.licenciaFechaExpedicion || new Date().toISOString();
        S.updateTenant(tenant.id, { licenciaNumero: tenant.licenciaNumero, licenciaFechaExpedicion: tenant.licenciaFechaExpedicion });
      }
      return tenant.licenciaNumero;
    }

    function abrirEnviarContrato(tenant) {
      var plan = BIO_PLANES.porId(tenant.planId);
      if (!plan) { U.toast('Asigna primero un plan a este laboratorio (botón "Plan").', "error"); return; }
      var modalidadActual = ["semestral", "sin_implementacion", "contado"].indexOf(tenant.modalidadPago) !== -1 ? tenant.modalidadPago : "mensual";
      var cicloDiasActual = tenant.cicloCobroDias || 30;
      var mesesMembresiaActual = tenant.mesesMembresiaGratis || 6;
      var mesesCortesiaActual = tenant.mesesCortesia || 0;
      var fechaInicioActual = tenant.fechaInicioPlan || new Date().toISOString().slice(0, 10);
      // El valor mensual que se muestra aquí y se cita en el mensaje
      // predeterminado es siempre el YA descontado (ver "Editar Plan" ->
      // tenant.descuentoPlan) — el mismo valor que pdf-contrato.js va a
      // imprimir en el Contrato, para que lo que ve el superadmin aquí
      // coincida exactamente con lo que recibe el cliente.
      var descuentoPlanActual = tenant.descuentoPlan || 0;
      var precioEfectivoCop = descuentoPlanActual ? Math.round(plan.precio * (1 - descuentoPlanActual / 100)) : plan.precio;
      var precioEfectivoUsd = descuentoPlanActual ? Math.round(plan.usd * (1 - descuentoPlanActual / 100)) : plan.usd;
      var precioEfectivoFmt = precioEfectivoCop.toLocaleString("es-CO");
      var cobraEquiposActual = BIO_PLANES.cobraPorEquipos(tenant);
      function construirMensaje(modalidad, ciclo, mesesMembresia, mesesCortesia) {
        return "Hola 👋 Te comparto el contrato de prestación de servicios de BIOsoft para " + (tenant.nombre || "tu laboratorio") +
          ", Plan " + plan.nombre + " ($" + precioEfectivoFmt + " COP/mes, aprox. $" + precioEfectivoUsd + " USD). " + (modalidad === "semestral"
            ? "Tienes membresía gratis por " + mesesMembresia + " meses de una vez."
            : modalidad === "sin_implementacion"
            ? "No pagas cuota de implementación, solo tu mensualidad."
            : modalidad === "contado"
            ? "Pagas la cuota de implementación en un solo pago (pago único, se cobra una sola vez)."
            : "El cobro es cada " + ciclo + " días calendario.") +
          (mesesCortesia > 0 ? " Además, te regalamos " + mesesCortesia + " mes(es) sin cobro de mensualidad." : "") +
          " Cualquier duda, aquí estamos.";
      }
      var mensajeDefault = construirMensaje(modalidadActual, cicloDiasActual, mesesMembresiaActual, mesesCortesiaActual);
      var wrap = U.openModal(
        '<h3 class="modal-title">Enviar Contrato — ' + U.esc(tenant.nombre) + '</h3>' +
        '<p class="text-muted" style="margin-top:0">Plan: <b>' + U.esc(plan.nombre) + '</b> (' + U.esc(plan.usuarios) + ') · Valor mensual: <b>$' + precioEfectivoFmt + ' COP</b> (aprox. $' + precioEfectivoUsd + ' USD)' +
        (descuentoPlanActual ? ' · incluye descuento adicional del <b>' + descuentoPlanActual + '%</b>' : '') +
        ' — <a href="#" id="con-editar-descuento">editar descuento</a>.</p>' +
        '<p class="text-muted" style="margin:0 0 10px;font-size:12.5px">Cobro por conexión de equipos: <b>' +
        (cobraEquiposActual ? ("Sí — $" + BIO_PLANES.INTERFAZ_EQUIPOS.costoPorEquipoUsd + " USD (≈ $" + BIO_PLANES.INTERFAZ_EQUIPOS.costoPorEquipoCopFmt + " COP) por equipo, pago único") : "No incluido para este laboratorio") +
        '</b> — <a href="#" id="con-editar-equipos">cambiar</a>.</p>' +
        '<div class="form-grid">' +
        '<div class="field"><label>Modalidad de pago</label><select id="con-modalidad">' +
        '<option value="mensual" ' + (modalidadActual === "mensual" ? "selected" : "") + '>Mes a mes (implementación fraccionada en 2 cuotas)</option>' +
        '<option value="contado" ' + (modalidadActual === "contado" ? "selected" : "") + '>Implementación en un solo pago (pago único, se cobra una sola vez)</option>' +
        '<option value="sin_implementacion" ' + (modalidadActual === "sin_implementacion" ? "selected" : "") + '>Sin cobro de implementación (mensualidad normal desde el inicio)</option>' +
        '<option value="semestral" ' + (modalidadActual === "semestral" ? "selected" : "") + '>Membresía gratis de una vez (sin implementación)</option>' +
        "</select></div>" +
        '<div class="field"><label>Fecha de inicio de cobro</label><input type="date" id="con-fecha-inicio" value="' + fechaInicioActual + '"/></div>' +
        '<div class="field ' + (modalidadActual === "semestral" ? "hidden" : "") + '" id="con-ciclo-box"><label>Ciclo de cobro (días)</label><input type="number" id="con-ciclo" min="1" value="' + cicloDiasActual + '"/></div>' +
        '<div class="field ' + (modalidadActual === "semestral" ? "" : "hidden") + '" id="con-meses-box"><label>Meses de membresía gratis</label><input type="number" id="con-meses" min="1" value="' + mesesMembresiaActual + '"/></div>' +
        '<div class="field"><label>Meses de cortesía sin cobro (regalo)</label><input type="number" id="con-meses-cortesia" min="0" value="' + mesesCortesiaActual + '"/></div>' +
        '<div class="field"><label>Correo del destinatario</label><input id="con-email" type="email" value="' + U.esc(tenant.email || "") + '"/></div>' +
        '<div class="field"><label>WhatsApp del destinatario</label><input id="con-whatsapp" value="' + U.esc(tenant.telefonos || "") + '"/></div>' +
        "</div>" +
        '<p class="text-muted" style="margin:2px 0 10px;font-size:12px">La fecha de inicio de cobro no tiene que ser hoy — si la implementación toma unos días, ponla más adelante para que el cliente no pierda esos días de uso gratis. Las "Meses de cortesía" retrasan el primer cobro sin afectar la modalidad elegida.</p>' +
        '<div class="field" style="margin-bottom:0"><label class="flex gap-2" style="align-items:center;font-weight:400"><input type="checkbox" id="con-persona-natural" style="width:auto" ' + (tenant.personaNaturalContrato ? "checked" : "") + '/> Generar el Contrato a nombre de una persona natural (no del laboratorio)</label>' +
        '<span class="text-muted" style="font-size:11.5px;display:block;margin-top:2px">Útil cuando el laboratorio opera bajo un nombre comercial, pero quien firma legalmente el Contrato es otra persona, identificada con su propio documento — distinto al ' + C.documentoTributarioLabel(tenant.pais) + ' del laboratorio.</span></div>' +
        '<div class="form-grid ' + (tenant.personaNaturalContrato ? "" : "hidden") + '" id="con-persona-natural-box" style="margin-top:8px">' +
        '<div class="field"><label>Nombre completo de la persona</label><input id="con-pn-nombre" value="' + U.esc(tenant.personaNaturalNombre || "") + '"/></div>' +
        '<div class="field"><label>Tipo de documento</label><select id="con-pn-tipo-documento">' +
        ["Cédula de Ciudadanía", "Cédula de Extranjería", C.documentoTributarioLabel(tenant.pais)].filter(function (v, i, arr) { return arr.indexOf(v) === i; }).map(function (tipo) {
          return '<option value="' + U.esc(tipo) + '" ' + ((tenant.personaNaturalTipoDocumento || "Cédula de Ciudadanía") === tipo ? "selected" : "") + ">" + U.esc(tipo) + "</option>";
        }).join("") +
        "</select></div>" +
        '<div class="field"><label>N° de documento personal</label><input id="con-pn-documento" value="' + U.esc(tenant.personaNaturalDocumento || "") + '"/></div>' +
        "</div>" +
        '<div class="field"><label>Mensaje</label><textarea id="con-msg">' + U.esc(mensajeDefault) + "</textarea></div>" +
        '<div class="flex gap-2 justify-between"><button class="btn btn-ghost" data-modal-close>Cancelar</button><button class="btn btn-primary" id="con-go">' + U.icon("download") + " 1. Generar y Descargar</button></div>" +
        bloquePaso2EnviarHtml("con"),
        { lg: true }
      );
      wrap.querySelector("#con-editar-descuento").addEventListener("click", function (e) {
        e.preventDefault();
        U.closeModal(wrap);
        abrirEditarPlan(tenant);
      });
      wrap.querySelector("#con-editar-equipos").addEventListener("click", function (e) {
        e.preventDefault();
        U.closeModal(wrap);
        abrirEditarPlan(tenant);
      });
      var msgEditadoManualmente = false;
      wrap.querySelector("#con-msg").addEventListener("input", function () {
        msgEditadoManualmente = this.value !== construirMensaje(
          wrap.querySelector("#con-modalidad").value,
          parseInt(wrap.querySelector("#con-ciclo").value, 10) || 30,
          parseInt(wrap.querySelector("#con-meses").value, 10) || 6,
          parseInt(wrap.querySelector("#con-meses-cortesia").value, 10) || 0
        );
      });
      function actualizarMensajePreview() {
        if (msgEditadoManualmente) return;
        wrap.querySelector("#con-msg").value = construirMensaje(
          wrap.querySelector("#con-modalidad").value,
          parseInt(wrap.querySelector("#con-ciclo").value, 10) || 30,
          parseInt(wrap.querySelector("#con-meses").value, 10) || 6,
          parseInt(wrap.querySelector("#con-meses-cortesia").value, 10) || 0
        );
      }
      wrap.querySelector("#con-modalidad").addEventListener("change", function () {
        var esSemestral = this.value === "semestral";
        wrap.querySelector("#con-ciclo-box").classList.toggle("hidden", esSemestral);
        wrap.querySelector("#con-meses-box").classList.toggle("hidden", !esSemestral);
        actualizarMensajePreview();
      });
      wrap.querySelector("#con-persona-natural").addEventListener("change", function () {
        wrap.querySelector("#con-persona-natural-box").classList.toggle("hidden", !this.checked);
      });
      ["#con-ciclo", "#con-meses", "#con-meses-cortesia"].forEach(function (sel) {
        wrap.querySelector(sel).addEventListener("input", actualizarMensajePreview);
      });
      wrap.querySelector("#con-go").addEventListener("click", function (e) {
        var email = wrap.querySelector("#con-email").value.trim();
        var whatsapp = wrap.querySelector("#con-whatsapp").value.trim();
        var msg = wrap.querySelector("#con-msg").value;
        var modalidadElegida = wrap.querySelector("#con-modalidad").value;
        var fechaInicioElegida = wrap.querySelector("#con-fecha-inicio").value || new Date().toISOString().slice(0, 10);
        var cicloElegido = parseInt(wrap.querySelector("#con-ciclo").value, 10) || 30;
        var mesesElegidos = parseInt(wrap.querySelector("#con-meses").value, 10) || 6;
        var mesesCortesiaElegidos = parseInt(wrap.querySelector("#con-meses-cortesia").value, 10) || 0;
        var personaNaturalMarcada = wrap.querySelector("#con-persona-natural").checked;
        var pnNombre = wrap.querySelector("#con-pn-nombre").value.trim();
        var pnDocumento = wrap.querySelector("#con-pn-documento").value.trim();
        var pnTipoDocumento = wrap.querySelector("#con-pn-tipo-documento").value;
        if (!email && !whatsapp) { U.toast("Ingresa un correo o un número de WhatsApp.", "error"); return; }
        if (personaNaturalMarcada && !pnNombre) { U.toast("Escribe el nombre de la persona natural a nombre de quien se genera el Contrato.", "error"); return; }
        var btn = e.currentTarget;
        var htmlOriginal = btn.innerHTML;
        btn.disabled = true; btn.innerHTML = "Generando…";
        try {
          var opts = { cicloCobroDias: cicloElegido, mesesMembresia: mesesElegidos, mesesCortesia: mesesCortesiaElegidos, numeroLicencia: numeroLicenciaDe(tenant), descuentoPlan: descuentoPlanActual, cobraEquipos: cobraEquiposActual };
          var personaNaturalElegida = personaNaturalMarcada && pnNombre ? { nombre: pnNombre, documento: pnDocumento, tipoDocumento: pnTipoDocumento } : null;
          var bytes = BIO_PDF_CRM.buildContratoPDF(tenantParaDocs(tenant, { personaNatural: personaNaturalElegida }), plan, modalidadElegida, opts);
          var nombreArchivo = "Contrato_BIOsoft_" + (tenant.nombre || "Cliente").replace(/\s+/g, "_") + ".pdf";
          U.downloadBytes(bytes, nombreArchivo);
          var inicio = new Date(fechaInicioElegida + "T12:00:00");
          var diasHastaProximoPago = mesesCortesiaElegidos > 0 ? mesesCortesiaElegidos * 30 : (modalidadElegida === "semestral" ? mesesElegidos * 30 : cicloElegido);
          tenant.fechaInicioPlan = fechaInicioElegida;
          tenant.fechaProximoPago = new Date(inicio.getTime() + diasHastaProximoPago * 864e5).toISOString().slice(0, 10);
          tenant.modalidadPago = modalidadElegida;
          tenant.cicloCobroDias = cicloElegido;
          tenant.mesesCortesia = mesesCortesiaElegidos || null;
          if (modalidadElegida === "semestral") tenant.mesesMembresiaGratis = mesesElegidos;
          // Se recuerda la elección de "persona natural" (y sus datos) para
          // que la próxima vez que se abra "Enviar Contrato" para este
          // mismo laboratorio (ej. al regenerarlo por un cambio de plan) ya
          // quede preseleccionada, sin tener que volver a digitarla.
          tenant.personaNaturalContrato = personaNaturalMarcada;
          tenant.personaNaturalNombre = personaNaturalMarcada ? pnNombre : "";
          tenant.personaNaturalDocumento = personaNaturalMarcada ? pnDocumento : "";
          tenant.personaNaturalTipoDocumento = personaNaturalMarcada ? pnTipoDocumento : "";
          var patchContrato = {
            fechaInicioPlan: tenant.fechaInicioPlan, fechaProximoPago: tenant.fechaProximoPago,
            modalidadPago: tenant.modalidadPago, cicloCobroDias: tenant.cicloCobroDias, mesesCortesia: tenant.mesesCortesia,
            personaNaturalContrato: tenant.personaNaturalContrato, personaNaturalNombre: tenant.personaNaturalNombre, personaNaturalDocumento: tenant.personaNaturalDocumento,
            personaNaturalTipoDocumento: tenant.personaNaturalTipoDocumento
          };
          if (modalidadElegida === "semestral") patchContrato.mesesMembresiaGratis = tenant.mesesMembresiaGratis;
          S.updateTenant(tenant.id, patchContrato);
          wirePaso2Enviar(wrap, "con", { bytes: bytes, filename: nombreArchivo, mensaje: msg, email: email, asunto: "Contrato de Servicios — BIOsoft (" + plan.nombre + ")", whatsapp: whatsapp });
          U.toast("Contrato generado. Elige por dónde enviarlo.", "success");
        } catch (err) {
          // Antes, cualquier error aquí (ej. un caché viejo del navegador que
          // todavía no tiene alguna función nueva) quedaba en silencio: el
          // botón volvía a la normalidad sin ningún aviso y parecía que "no
          // pasó nada" al hacer clic — ahora se avisa explícitamente para
          // poder diagnosticarlo, en vez de que se vea como que no funciona.
          console.error("BIOsoft: no se pudo generar el contrato ->", err);
          U.toast("No se pudo generar el contrato: " + (err && err.message ? err.message : err) + ". Si el problema sigue, recarga la página (Ctrl+Shift+R) e inténtalo de nuevo.", "error");
        } finally {
          btn.disabled = false; btn.innerHTML = htmlOriginal;
        }
      });
    }

    // Certificado "Licencia de Funcionamiento de Software" — un documento
    // aparte del Contrato (que ya trae su propia cláusula de Licencia de
    // Uso citando el mismo N.° de licencia), pensado para que el laboratorio
    // lo pueda enmarcar o mostrar como comprobante formal de que su
    // software está debidamente licenciado. Mismo flujo de "generar,
    // descargar y elegir por dónde enviarlo" que ya usa el Contrato.
    function abrirEnviarLicencia(tenant) {
      var plan = BIO_PLANES.porId(tenant.planId);
      if (!plan) { U.toast('Asigna primero un plan a este laboratorio (botón "Plan").', "error"); return; }
      var mensajeDefault = "Hola 👋 Te compartimos la Licencia de Funcionamiento de Software N.° " + numeroLicenciaDe(tenant) +
        " de BIOsoft para " + (tenant.nombre || "tu laboratorio") + " — el certificado oficial de tu licencia, Plan " + plan.nombre + ".";
      var wrap = U.openModal(
        '<h3 class="modal-title">Enviar Licencia de Funcionamiento — ' + U.esc(tenant.nombre) + '</h3>' +
        '<p class="text-muted" style="margin-top:0">N.° de Licencia: <b>' + U.esc(numeroLicenciaDe(tenant)) + '</b> · Plan: <b>' + U.esc(plan.nombre) + '</b> (' + U.esc(plan.usuarios) + ').</p>' +
        '<div class="form-grid">' +
        '<div class="field"><label>Correo del destinatario</label><input id="lic-email" type="email" value="' + U.esc(tenant.email || "") + '"/></div>' +
        '<div class="field"><label>WhatsApp del destinatario</label><input id="lic-whatsapp" value="' + U.esc(tenant.telefonos || "") + '"/></div>' +
        "</div>" +
        '<div class="field"><label>Mensaje</label><textarea id="lic-msg">' + U.esc(mensajeDefault) + "</textarea></div>" +
        '<div class="flex gap-2 justify-between"><button class="btn btn-ghost" data-modal-close>Cancelar</button><button class="btn btn-primary" id="lic-go">' + U.icon("download") + " 1. Generar y Descargar</button></div>" +
        bloquePaso2EnviarHtml("lic"),
        { lg: true }
      );
      wrap.querySelector("#lic-go").addEventListener("click", function (e) {
        var email = wrap.querySelector("#lic-email").value.trim();
        var whatsapp = wrap.querySelector("#lic-whatsapp").value.trim();
        var msg = wrap.querySelector("#lic-msg").value;
        if (!email && !whatsapp) { U.toast("Ingresa un correo o un número de WhatsApp.", "error"); return; }
        var btn = e.currentTarget;
        var htmlOriginal = btn.innerHTML;
        btn.disabled = true; btn.innerHTML = "Generando…";
        BIO_PDF_CRM.buildLicenciaPDF(tenantParaDocs(tenant), plan, {
          numero: numeroLicenciaDe(tenant), fechaExpedicion: tenant.licenciaFechaExpedicion, tenantId: tenant.id
        }).then(function (bytes) {
          var nombreArchivo = "Licencia_BIOsoft_" + (tenant.nombre || "Cliente").replace(/\s+/g, "_") + ".pdf";
          U.downloadBytes(bytes, nombreArchivo);
          wirePaso2Enviar(wrap, "lic", { bytes: bytes, filename: nombreArchivo, mensaje: msg, email: email, asunto: "Licencia de Funcionamiento de Software — BIOsoft (" + numeroLicenciaDe(tenant) + ")", whatsapp: whatsapp });
          U.toast("Licencia generada. Elige por dónde enviarla.", "success");
        }).catch(function (err) {
          console.error("BIOsoft: no se pudo generar la licencia ->", err);
          U.toast("No se pudo generar la licencia: " + (err && err.message ? err.message : err) + ". Si el problema sigue, recarga la página (Ctrl+Shift+R) e inténtalo de nuevo.", "error");
        }).finally(function () {
          btn.disabled = false; btn.innerHTML = htmlOriginal;
        });
      });
    }

    // Se envía ANTES de mandar la carpeta técnica de equipo-interfaz-lis/,
    // a laboratorios sin experiencia con computadores — les explica en
    // lenguaje simple qué va a pasar (se les acompaña en vivo, paso a paso)
    // y qué necesitan tener listo, para que no les tome por sorpresa ver
    // una "ventana negra". El tipo de equipo/conexión es libre porque
    // aplica a cualquier marca (Mindray, Dymind, Dirui, etc.), no solo al
    // BS-220.
    function abrirEnviarGuiaConexion(tenant) {
      var TIPOS = BIO_PDF_CRM.TIPOS_CONEXION_EQUIPO;
      var mensajeDefault = "Hola 👋 Antes de conectar tu equipo a BIOsoft, te comparto esta guía rápida con todo el proceso, para que sepas qué esperar. Cuando la leas, escríbenos y coordinamos la sesión guiada.";
      var wrap = U.openModal(
        '<h3 class="modal-title">Enviar Guía de Conexión de Equipo — ' + U.esc(tenant.nombre) + '</h3>' +
        '<p class="text-muted" style="margin-top:0">Documento para enviar ANTES de empezar el proceso técnico — explica el paso a paso en lenguaje simple, sin tecnicismos.</p>' +
        '<div class="form-grid">' +
        '<div class="field"><label>Nombre del equipo *</label><input id="gc-equipo" placeholder="Ej: Mindray BS-220 — Química" required/></div>' +
        '<div class="field"><label>Tipo de conexión</label><select id="gc-tipo">' +
        Object.keys(TIPOS).map(function (k) { return '<option value="' + k + '">' + U.esc(TIPOS[k].etiqueta) + "</option>"; }).join("") +
        "</select></div>" +
        '<div class="field"><label>Correo del destinatario</label><input id="gc-email" type="email" value="' + U.esc(tenant.email || "") + '"/></div>' +
        '<div class="field"><label>WhatsApp del destinatario</label><input id="gc-whatsapp" value="' + U.esc(tenant.telefonos || "") + '"/></div>' +
        "</div>" +
        '<div class="field"><label>Mensaje</label><textarea id="gc-msg">' + U.esc(mensajeDefault) + "</textarea></div>" +
        '<div class="flex gap-2 justify-between"><button class="btn btn-ghost" data-modal-close>Cancelar</button><button class="btn btn-primary" id="gc-go">' + U.icon("download") + " 1. Generar y Descargar</button></div>" +
        bloquePaso2EnviarHtml("gc"),
        { lg: true }
      );
      wrap.querySelector("#gc-go").addEventListener("click", function (e) {
        var nombreEquipo = wrap.querySelector("#gc-equipo").value.trim();
        var tipoConexion = wrap.querySelector("#gc-tipo").value;
        var email = wrap.querySelector("#gc-email").value.trim();
        var whatsapp = wrap.querySelector("#gc-whatsapp").value.trim();
        var msg = wrap.querySelector("#gc-msg").value;
        if (!nombreEquipo) { U.toast("Escribe el nombre del equipo.", "error"); return; }
        if (!email && !whatsapp) { U.toast("Ingresa un correo o un número de WhatsApp.", "error"); return; }
        var btn = e.currentTarget;
        var htmlOriginal = btn.innerHTML;
        btn.disabled = true; btn.innerHTML = "Generando…";
        try {
          var bytes = BIO_PDF_CRM.buildGuiaConexionPDF(tenantParaDocs(tenant), { nombreEquipo: nombreEquipo, tipoConexion: tipoConexion });
          var nombreArchivo = "Guia_Conexion_Equipo_" + (tenant.nombre || "Cliente").replace(/\s+/g, "_") + ".pdf";
          U.downloadBytes(bytes, nombreArchivo);
          wirePaso2Enviar(wrap, "gc", { bytes: bytes, filename: nombreArchivo, mensaje: msg, email: email, asunto: "Guía de Conexión de tu Equipo — BIOsoft", whatsapp: whatsapp });
          U.toast("Guía generada. Elige por dónde enviarla.", "success");
        } catch (err) {
          console.error("BIOsoft: no se pudo generar la guía de conexión ->", err);
          U.toast("No se pudo generar la guía: " + (err && err.message ? err.message : err) + ". Si el problema sigue, recarga la página (Ctrl+Shift+R) e inténtalo de nuevo.", "error");
        } finally {
          btn.disabled = false; btn.innerHTML = htmlOriginal;
        }
      });
    }

    // Mensaje de bienvenida con el link de ingreso, las credenciales del
    // administrador y cómo instalar el ícono en escritorio/celular — para que
    // el administrador pueda empezar a usar BIOsoft por primera vez sin
    // tener que pedirnos nada más.
    function appLoginUrl() {
      return location.origin + location.pathname;
    }
    function instruccionesInstalacion() {
      return "💻 Para acceder más rápido desde el computador (queda como un programa en tu escritorio):\n" +
        "1. Abre el link de ingreso en Chrome o Edge.\n" +
        "2. Haz clic en el ícono de instalar (⊕) que aparece al final de la barra de direcciones, o en el menú ⋮ elige \"Instalar BIOsoft\".\n" +
        "3. Listo — queda un ícono de BIOsoft en tu escritorio.\n\n" +
        "📱 Para poner el ícono en la pantalla de inicio de tu celular:\n" +
        "• Android (Chrome): abre el link, toca el menú ⋮ y elige \"Agregar a pantalla de inicio\".\n" +
        "• iPhone (Safari): abre el link, toca el botón compartir 📤 y elige \"Agregar a pantalla de inicio\".";
    }
    function mensajeBienvenida(tenant, credenciales) {
      var url = appLoginUrl();
      return "Hola 👋 ¡Bienvenido a BIOsoft! Tu laboratorio \"" + (tenant.nombre || "") + "\" ya está listo para usarse.\n\n" +
        "🔗 Link de ingreso: " + url + "\n" +
        "👤 Usuario: " + credenciales.username + "\n" +
        "🔑 Contraseña: " + credenciales.password + "\n" +
        "🛡️ Clave de administrador (para autorizar correcciones de resultados): " + (tenant.claveAdmin || "") + "\n\n" +
        "Guarda este mensaje — lo necesitarás cada vez que quieras ingresar.\n\n" +
        instruccionesInstalacion() + "\n\n" +
        "Cualquier duda, aquí estamos para ayudarte. ¡Éxitos con tu laboratorio! 🚀";
    }
    function mensajeRecordatorioAcceso(tenant, username) {
      var url = appLoginUrl();
      return "Hola 👋 Te recordamos tus datos de acceso a BIOsoft para \"" + (tenant.nombre || "") + "\".\n\n" +
        "🔗 Link de ingreso: " + url + "\n" +
        "👤 Usuario: " + username + "\n\n" +
        "🔒 Por tu seguridad no guardamos tu contraseña. Si no la recuerdas, entra al link de arriba y usa la opción \"¿Olvidaste tu contraseña?\" para crear una nueva en segundos (o pídenos que te enviemos el enlace directo).\n" +
        "🛡️ Clave de administrador (para autorizar correcciones de resultados): " + (tenant.claveAdmin || "") + "\n\n" +
        instruccionesInstalacion() + "\n\n" +
        "Cualquier duda, aquí estamos para ayudarte. 🚀";
    }

    // Modal genérico de "componer y enviar" un mensaje de texto por correo o
    // WhatsApp, reutilizado por la bienvenida al crear el laboratorio y por
    // el recordatorio de acceso — evita duplicar el cableado de los botones
    // de correo/WhatsApp (que deben leer el mensaje ACTUAL del textarea, no
    // uno fijo del momento en que se abrió el modal).
    function abrirEnviarMensajeTexto(opts) {
      var wrap = U.openModal(
        '<h3 class="modal-title">' + opts.titulo + '</h3>' +
        '<p class="text-muted" style="margin-top:0">' + opts.descripcion + '</p>' +
        '<div class="form-grid">' +
        '<div class="field"><label>Correo del destinatario</label><input id="txt-email" type="email" value="' + U.esc(opts.tenant.email || "") + '"/></div>' +
        '<div class="field"><label>WhatsApp del destinatario</label><input id="txt-whatsapp" value="' + U.esc(opts.tenant.telefonos || "") + '"/></div>' +
        "</div>" +
        '<div class="field"><label>Mensaje</label><textarea id="txt-msg" rows="14">' + U.esc(opts.mensaje) + "</textarea></div>" +
        (opts.botonExtraHtml || "") +
        U.emailProviderButtonsHtml("txt") +
        '<a class="btn btn-whatsapp btn-block" id="txt-wa" target="_blank" rel="noopener" style="margin-top:8px">' + U.icon("send") + " Enviar por WhatsApp</a>" +
        '<div class="flex justify-between" style="margin-top:16px"><span></span><button type="button" class="btn btn-primary" id="txt-continuar">' + U.icon("check") + " " + (opts.botonContinuarLabel || "Listo") + "</button></div>",
        { lg: true }
      );
      if (opts.wireExtra) opts.wireExtra(wrap);
      // Se conectan los botones de correo directamente (en vez de usar
      // U.wireEmailProviderButtons, que fija el cuerpo del mensaje una sola
      // vez) para que siempre tomen el correo y el mensaje actuales del
      // formulario, por si el usuario los edita antes de enviar.
      ["gmail", "outlook", "mailto"].forEach(function (prov) {
        wrap.querySelector("#txt-" + prov).addEventListener("click", function () {
          var links = U.emailLinks(wrap.querySelector("#txt-email").value.trim(), opts.asuntoCorreo, wrap.querySelector("#txt-msg").value);
          window.open(links[prov], "_blank");
        });
      });
      var waBtn = wrap.querySelector("#txt-wa");
      function actualizarWhatsapp() {
        var whatsapp = wrap.querySelector("#txt-whatsapp").value.trim();
        if (!whatsapp) { waBtn.classList.add("hidden"); return; }
        var numero = whatsapp.replace(/\D/g, "");
        if (numero.length === 10 && numero.charAt(0) === "3") numero = "57" + numero;
        waBtn.href = "https://wa.me/" + numero + "?text=" + encodeURIComponent(wrap.querySelector("#txt-msg").value);
        waBtn.classList.remove("hidden");
      }
      actualizarWhatsapp();
      wrap.querySelector("#txt-msg").addEventListener("input", actualizarWhatsapp);
      wrap.querySelector("#txt-whatsapp").addEventListener("input", actualizarWhatsapp);
      wrap.querySelector("#txt-continuar").addEventListener("click", function () {
        U.closeModal(wrap);
        if (opts.alContinuar) opts.alContinuar();
      });
      return wrap;
    }

    // El enlace apunta a demo-sitio.html, al lado de app.html en el mismo
    // despliegue — se arma a partir de la URL actual en vez de dejarlo fijo,
    // para que funcione igual sin importar el dominio/entorno donde corra
    // BIOsoft.
    function linkDemoSitioWeb(tenantId) {
      return location.href.replace(/app\.html.*$/, "") + "demo-sitio.html?t=" + encodeURIComponent(tenantId);
    }
    function mensajeDemoSitioWeb(tenant, link) {
      return "Hola" + (tenant.contactoNombre ? " " + tenant.contactoNombre : "") + "! 👋 Aquí tienes una demo de cómo se vería la página web de " + (tenant.nombre || "tu laboratorio") + " — ya armada con tu propio logo y tus colores, para que te la imagines de verdad:\n\n" + link +
        "\n\nIncluye un portal donde tus pacientes consultan sus resultados con una clave, un botón para cotizar directo por WhatsApp (sin mostrar precios en la página) y un Orientador que resuelve dudas sobre preparación de exámenes.\n\n" +
        "Recuerda: todo es 100% personalizable — colores, logo, servicios, ofertas y la información que tú quieras mostrar. Cualquier duda, quedamos atentos 🙌";
    }
    // Copia a la colección pública demoSitioWeb (ver store.js) SOLO los
    // datos ya públicos del laboratorio (nombre, logo, color, contacto) —
    // nunca su NIT ni nada interno — para que demo-sitio.html pueda leerlos
    // sin que el cliente tenga que iniciar sesión.
    function abrirGenerarDemoPersonalizada(tenant) {
      U.toast("Generando tu demo personalizada…", "success");
      S.demoSitioWeb.set(tenant.id, {
        nombre: tenant.nombre || "",
        logoDataUrl: tenant.logoDataUrl || "",
        colorPrimario: tenant.colorPrimario || "#f97316",
        telefonos: tenant.telefonos || "",
        direccion: tenant.direccion || "",
        email: tenant.email || ""
      }).then(function () {
        var link = linkDemoSitioWeb(tenant.id);
        abrirEnviarMensajeTexto({
          titulo: "🌐 Demo Personalizada — " + U.esc(tenant.nombre),
          descripcion: "Ya quedó lista la demo con el logo y los colores de " + U.esc(tenant.nombre) + ". Revisa el mensaje y envíalo por el canal que prefieras.",
          tenant: tenant,
          mensaje: mensajeDemoSitioWeb(tenant, link),
          asuntoCorreo: "Así se vería la página web de " + (tenant.nombre || "tu laboratorio"),
          botonExtraHtml:
            '<a href="' + U.esc(link) + '" target="_blank" rel="noopener" class="btn btn-outline btn-block" style="margin-bottom:8px">' + U.icon("file") + ' Ver la demo ahora</a>' +
            '<button type="button" class="btn btn-outline btn-block" id="btn-copiar-link-demo" style="margin-bottom:10px">' + U.icon("download") + ' Copiar solo el enlace</button>',
          wireExtra: function (wrap) {
            wrap.querySelector("#btn-copiar-link-demo").addEventListener("click", function () {
              navigator.clipboard.writeText(link).then(function () { U.toast("Enlace copiado.", "success"); }).catch(function () { U.toast("No se pudo copiar. Selecciónalo manualmente.", "error"); });
            });
          }
        });
      }).catch(function (err) {
        U.toast("No se pudo generar la demo: " + S.mensajeErrorFirestore(err), "error");
      });
    }

    function abrirBienvenidaLaboratorio(tenant, credenciales, alContinuar) {
      abrirEnviarMensajeTexto({
        titulo: "🎉 Enviar bienvenida a " + U.esc(tenant.nombre),
        descripcion: "Envíale al administrador el link de ingreso, sus credenciales y cómo dejar BIOsoft instalado en su computador y celular.",
        tenant: tenant,
        mensaje: mensajeBienvenida(tenant, credenciales),
        asuntoCorreo: "Bienvenido a BIOsoft — Datos de ingreso de " + (tenant.nombre || ""),
        botonContinuarLabel: "Listo, continuar",
        alContinuar: alContinuar
      });
    }

    // Reenvía el link de ingreso al administrador de un laboratorio YA
    // creado — por ejemplo cuando olvidó dónde entrar o perdió el mensaje
    // original. La contraseña real nunca se guarda (Firebase Auth), así que
    // el mensaje lo remite a "¿Olvidaste tu contraseña?" e incluye un botón
    // para disparar directamente el correo de restablecimiento.
    function abrirReenviarAcceso(tenant) {
      U.toast("Buscando el usuario administrador…", "success");
      conLimiteDeTiempo(function () { return S.tenantsGlobal.listUsuarios(tenant.id); }).then(function (usuarios) {
        var admin = usuarios.filter(function (u) { return u.rol === "admin"; })[0];
        if (!admin) { abrirCrearAdministrador(tenant, usuarios); return; }
        abrirEnviarMensajeTexto({
          titulo: "🔁 Reenviar acceso a " + U.esc(tenant.nombre),
          descripcion: "Le recordamos al administrador (" + U.esc(admin.nombre || admin.username) + ") el link de ingreso y su usuario. Si no recuerda la contraseña, puedes enviarle de una vez el enlace para crear una nueva.",
          tenant: tenant,
          mensaje: mensajeRecordatorioAcceso(tenant, admin.username),
          asuntoCorreo: "Recordatorio de acceso a BIOsoft — " + (tenant.nombre || ""),
          botonContinuarLabel: "Listo",
          botonExtraHtml: '<button type="button" class="btn btn-outline btn-block" id="txt-reset-pass" style="margin-bottom:10px">🔑 Enviar enlace para restablecer contraseña (' + U.esc(admin.username) + ")</button>",
          wireExtra: function (wrap) {
            wrap.querySelector("#txt-reset-pass").addEventListener("click", function (e) {
              var btn = e.currentTarget;
              btn.disabled = true;
              BIO_AUTH.recuperarContrasena(admin.username).then(function (res) {
                btn.disabled = false;
                U.toast(res.ok ? "Enlace de restablecimiento enviado a " + admin.username + "." : res.error, res.ok ? "success" : "error");
              });
            });
          }
        });
      }).catch(function (err) {
        U.toast("No se pudo cargar el usuario administrador: " + S.mensajeErrorFirestore(err), "error");
      });
    }

    // Un usuario puede tener su cuenta de Firebase Auth funcionando
    // perfectamente (la contraseña es correcta, incluso después de un
    // restablecimiento) y aun así el sistema le diga "usuario no encontrado
    // o inactivo" — porque falta, además, el documento que enlaza esa
    // cuenta con este laboratorio. Esta herramienta detecta ese caso
    // exacto por usuario, y permite repararlo con un clic.
    // Firestore puede dejar una promesa pendiente PARA SIEMPRE si la
    // conexión del superadmin está mala a mitad de camino (no falla, no
    // avisa nada: simplemente nunca resuelve) — el mismo problema real ya
    // resuelto para "Guardar Configuración" más abajo (ver
    // promesaConLimite), aplicado aquí a Diagnóstico de Acceso y Reparar
    // Permisos Operativos: ambos podían quedarse pegados en
    // "Revisando…"/"Reparando…" sin ningún aviso, de forma indistinguible
    // de un bug real — caso reportado puntual con un laboratorio en
    // particular, probablemente por una conexión débil del celular en ese
    // momento. Esto limita solo la ESPERA (no cancela la operación real,
    // que Firestore puede seguir intentando sola) a 8 segundos: pasado
    // ese tiempo, se libera el botón con un mensaje claro para reintentar
    // en vez de quedarse pegado sin explicación.
    // Recibe la promesa YA empezada (uso de siempre) o, mejor, una función
    // que la arranca (func () { return S.tenantsGlobal.algo(...); }) — así,
    // si ALGO sale mal ANTES de que exista la promesa (ej. un tenant.id raro
    // que hace que Firestore reviente de una vez al armar la consulta, en
    // vez de devolver una promesa que luego falla), ese error también se
    // atrapa aquí y se avisa, en vez de quedar como una excepción suelta que
    // detiene el script a mitad de camino y deja el modal pegado en
    // "Revisando…"/"Reparando…" para siempre, sin ningún aviso — exactamente
    // el síntoma reportado, e indistinguible a simple vista del caso de
    // conexión lenta que este helper ya cubría.
    function conLimiteDeTiempo(promesaOFuncion) {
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
          }, 8000);
        })
      ]);
    }

    function abrirDiagnosticoAcceso(tenant) {
      var wrapCargando = U.openModal('<h3 class="modal-title">🔍 Diagnóstico de Acceso — ' + U.esc(tenant.nombre) + '</h3><p class="text-muted">Revisando el enlace de acceso de cada usuario…</p>');
      function cargarYMostrar() {
        conLimiteDeTiempo(function () { return S.tenantsGlobal.diagnosticarAcceso(tenant.id); }).then(function (resultados) {
          U.closeModal(wrapCargando);
          var wrap = U.openModal(
            '<h3 class="modal-title">🔍 Diagnóstico de Acceso — ' + U.esc(tenant.nombre) + '</h3>' +
            '<p class="text-muted" style="margin-top:0">Si un usuario ya cambió su contraseña (incluso con el enlace de restablecimiento) y el sistema le sigue diciendo "usuario no encontrado o inactivo", casi siempre es porque le falta este enlace — no un problema con su contraseña.</p>' +
            '<div class="table-wrap"><table><thead><tr><th>Usuario</th><th>Nombre</th><th>Activo</th><th>Enlace de acceso</th><th></th></tr></thead><tbody>' +
            resultados.map(function (r, i) {
              var estadoTxt = r.estado === "ok" ? "<span class='badge badge-validado'>✓ En orden</span>"
                : r.estado === "otro_tenant" ? "<span class='badge badge-urgente'>⚠️ Apunta a otro laboratorio</span>"
                : "<span class='badge badge-urgente'>❌ Falta el perfil de acceso</span>";
              return "<tr><td>" + U.esc(r.usuario.username) + "</td><td>" + U.esc(r.usuario.nombre || "—") + "</td><td>" + (r.usuario.activo === false ? "❌ Inactivo" : "✓ Activo") + "</td><td>" + estadoTxt + "</td>" +
                "<td>" + (r.estado !== "ok" ? "<button class='btn btn-outline btn-sm' data-reparar='" + i + "'>🔧 Reparar</button>" : "") + "</td></tr>";
            }).join("") + "</tbody></table></div>" +
            (resultados.length ? "" : '<p class="text-muted">Este laboratorio no tiene usuarios todavía.</p>') +
            '<div class="flex justify-between" style="margin-top:16px"><button class="btn btn-ghost" data-modal-close>Cerrar</button></div>',
            { lg: true }
          );
          wrap.querySelectorAll("[data-reparar]").forEach(function (b) {
            b.addEventListener("click", function () {
              var r = resultados[Number(b.dataset.reparar)];
              b.disabled = true; b.textContent = "Reparando…";
              conLimiteDeTiempo(function () { return S.tenantsGlobal.repararPerfilAcceso(tenant.id, r.usuario); }).then(function () {
                U.toast(r.usuario.nombre + " ya puede entrar con su usuario y contraseña actuales.", "success");
                U.closeModal(wrap);
                wrapCargando = U.openModal('<h3 class="modal-title">🔍 Diagnóstico de Acceso — ' + U.esc(tenant.nombre) + '</h3><p class="text-muted">Actualizando…</p>');
                cargarYMostrar();
              }).catch(function (err) {
                b.disabled = false; b.textContent = "🔧 Reparar";
                U.toast("No se pudo reparar: " + S.mensajeErrorFirestore(err), "error");
              });
            });
          });
        }).catch(function (err) {
          U.closeModal(wrapCargando);
          U.toast("No se pudo cargar el diagnóstico: " + S.mensajeErrorFirestore(err), "error");
        });
      }
      cargarYMostrar();
    }

    // Cuando un laboratorio reporta que su personal tiene fallas de acceso,
    // en vez de pedirle que edite usuario por usuario, este botón corrige
    // de un clic los permisos operativos de TODO su personal — ver store.js
    // -> repararPermisosOperativos. Todo Auxiliar/Asistente (Recepción) ya
    // tiene siempre acceso a Pacientes, Órdenes y Resultados (borrador o
    // preliminar) sin que dependa de ningún permiso guardado — si un
    // laboratorio reporta que a su auxiliar no le aparece nada de eso, lo
    // más probable es que su perfil de acceso esté roto (ver el diagnóstico
    // "sin_perfil"/"otro_tenant" más arriba en esta pantalla), no que le
    // falte un permiso que reparar aquí.
    function abrirRepararPermisos(tenant) {
      var wrap = U.openModal(
        '<h3 class="modal-title">🔧 Reparar Permisos Operativos — ' + U.esc(tenant.nombre) + '</h3>' +
        '<p class="text-muted" style="margin-top:0">Esto va a dejar así, de una vez, a TODO el personal de este laboratorio:</p>' +
        '<ul style="margin:0 0 12px;padding-left:20px;font-size:13.5px;color:var(--text-muted)">' +
        '<li>Todo <b>Bacteriólogo(a)/Bioanalista</b> queda con <b>todas las secciones</b> y <b>todos los permisos adicionales</b> (puede crear pacientes, crear órdenes, ingresar resultados y validar/firmar).</li>' +
        "</ul>" +
        '<p class="text-muted" style="font-size:13.5px">Todo Auxiliar/Asistente (Recepción) ya tiene de por sí acceso a Pacientes, Órdenes y Resultados (borrador o preliminar — nunca validar/firmar), así que no hay nada que reparar en ellos aquí. No toca contraseñas, firmas ni ningún otro dato de los usuarios.</p>' +
        '<div class="flex gap-2 justify-between" style="margin-top:6px"><button class="btn btn-ghost" data-modal-close>Cancelar</button>' +
        '<button class="btn btn-primary" id="btn-confirmar-reparar">' + U.icon("check") + " Reparar Ahora</button></div>"
      );
      wrap.querySelector("#btn-confirmar-reparar").addEventListener("click", function (e) {
        var btn = e.currentTarget;
        btn.disabled = true; btn.textContent = "Reparando…";
        conLimiteDeTiempo(function () { return S.tenantsGlobal.repararPermisosOperativos(tenant.id); }).then(function (res) {
          U.closeModal(wrap);
          U.toast(res.reparados ? "Listo: se corrigieron los permisos de " + res.reparados + " usuario(s)." : "Todo el personal ya tenía los permisos correctos — no había nada que corregir.", "success");
        }).catch(function (err) {
          btn.disabled = false; btn.textContent = "Reparar Ahora";
          U.toast("No se pudo reparar: " + S.mensajeErrorFirestore(err), "error");
        });
      });
    }

    // -------------------------------------------------------------------
    // PLANTILLA DE PRECIOS Y VALORES DE REFERENCIA (Excel) — exclusiva del
    // superadmin: descarga un Excel con el catálogo COMPLETO de UN
    // laboratorio (precios + valores de referencia, incluyendo rangos por
    // género/edad si ya tiene) y permite volver a subirlo para actualizar
    // ese mismo laboratorio de una sola vez. Cada laboratorio ya tiene su
    // propia versión self-service de la hoja de Precios (ver "Cotizador"
    // en views-cotizador.js) — esto es lo mismo, pero accionable por el
    // superadmin en nombre de cualquier laboratorio, y sumando además los
    // Valores de Referencia (que ningún laboratorio puede cargar en lote
    // hoy, solo examen por examen desde "Valores de Referencia del
    // Catálogo"). IMPORTANTE: nunca pasa por fbWrite()/fbColl() ni por
    // S.cotizador (esas rutas asumen el tenant de la sesión ACTUAL) — usa
    // S.tenantsGlobal.getOnce/listPreciosOnce/bulkSetPreciosOnce y
    // S.updateTenant(tenant.id, …), que sí aceptan un tenantId explícito,
    // distinto al del superadmin (que no tiene tenant propio).
    // -------------------------------------------------------------------
    function parseNumeroLatam(v) {
      if (typeof v === "number") return v;
      var s = String(v == null ? "" : v).trim();
      if (!s) return NaN;
      return parseFloat(s.replace(/[^0-9,.\-]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", "."));
    }

    function abrirPlantillaCatalogo(tenant) {
      var monedaActual = C.monedaBaseLabel(tenant);
      var wrap = U.openModal(
        '<h3 class="modal-title">📊 Plantilla de Precios y Valores de Referencia — ' + U.esc(tenant.nombre) + '</h3>' +
        '<p class="text-muted" style="margin-top:0">Descarga un Excel con el catálogo completo de este laboratorio — precios y valores de referencia, incluyendo los rangos por género/edad que ya tenga configurados — complétalo o corrígelo, y vuélvelo a subir aquí para actualizar a este laboratorio de una sola vez. Solo tú, como superadministrador, puedes hacer esto desde aquí.</p>' +
        '<p style="background:var(--surface-2);border-radius:8px;padding:8px 12px;font-size:13px;margin:0 0 10px">💱 Este laboratorio maneja sus precios en <b>' + U.esc(monedaActual) + '</b> — la plantilla lo deja marcado en la columna de precio y te lo vuelve a preguntar al subir el archivo, para no mezclar monedas por error.</p>' +
        '<div class="flex gap-2 wrap" style="margin-bottom:10px">' +
        '<button type="button" class="btn btn-outline btn-sm" id="pc-descargar">' + U.icon("download") + ' Descargar Plantilla Excel</button>' +
        '<label class="btn btn-outline btn-sm" style="cursor:pointer">' + U.icon("plus") + ' Subir Excel Completado<input type="file" id="pc-input" accept=".xlsx,.xls" style="display:none"/></label>' +
        "</div>" +
        '<p class="text-muted" style="font-size:12px;line-height:1.55">La hoja <b>Precios</b> trae ID Examen, CUPS, Examen, Sección y Precio Actual — deja el precio en blanco para NO cambiarlo. La hoja <b>Valores de Referencia</b> trae una fila base por cada parámetro numérico (Género "Ambos", sin edad) y, debajo, una fila adicional por cada rango que ya tenga por género/edad. Para agregar un rango nuevo, copia una fila del mismo examen/parámetro y llena Género y/o Edad Mín/Máx. Para quitar un rango existente, borra esa fila antes de subir. No cambies las columnas "ID Examen" ni "Código Parámetro" — identifican cada fila al volver a subir el archivo.</p>' +
        '<p class="text-muted" style="font-size:12px;line-height:1.55">💡 También puedes subir directamente <b>la propia lista de precios del laboratorio</b>, tal cual la tenga armada (una columna con el nombre del examen y otra con el precio, sin usar esta plantilla) — BIOsoft reconoce cada examen por su nombre: si ya existe en el catálogo de este laboratorio le actualiza el precio, y si no existe lo crea como examen propio nuevo, marcado como "Desde Excel".</p>' +
        '<div class="flex gap-2 justify-between" style="margin-top:10px"><button class="btn btn-ghost" data-modal-close>Cerrar</button><span id="pc-estado" class="text-muted" style="font-size:12.5px"></span></div>'
      );

      function estado(msg) { wrap.querySelector("#pc-estado").textContent = msg || ""; }

      wrap.querySelector("#pc-descargar").addEventListener("click", function (e) {
        var btn = e.currentTarget;
        btn.disabled = true;
        estado("Preparando plantilla…");
        conLimiteDeTiempo(function () {
          return Promise.all([S.tenantsGlobal.getOnce(tenant.id), S.tenantsGlobal.listPreciosOnce(tenant.id)]);
        }).then(function (res) {
          btn.disabled = false;
          estado("");
          generarYDescargarPlantilla(res[0] || tenant, res[1] || []);
        }).catch(function (err) {
          btn.disabled = false;
          estado("");
          U.toast("No se pudo preparar la plantilla: " + S.mensajeErrorFirestore(err), "error");
        });
      });

      wrap.querySelector("#pc-input").addEventListener("change", function (e) {
        var file = e.target.files[0];
        e.target.value = "";
        if (!file) return;
        estado("Leyendo archivo…");
        leerArchivoCatalogo(file, function (err, datos) {
          estado("");
          if (err) { U.toast(err, "error"); return; }
          U.closeModal(wrap);
          if (datos.modoSimple) { abrirConfirmarListaSimple(tenant, datos.filasSimples); return; }
          abrirConfirmarMoneda(tenant, monedaActual, datos);
        });
      });
    }

    // Paso intermedio, solo si el archivo trae precios: confirma en QUÉ
    // moneda están escritos los números antes de aplicar nada — nunca
    // convierte valores (eso exigiría una tasa de cambio y arriesgaría un
    // error costoso), solo evita que una lista de precios en una moneda
    // distinta a la que usa el laboratorio se cargue por error pensando
    // que es la misma. Si no hay precios en el archivo (solo Valores de
    // Referencia), se salta directo a la confirmación.
    function abrirConfirmarMoneda(tenant, monedaActual, datos) {
      if (!datos.pares.length) { abrirConfirmarCatalogo(tenant, datos, monedaActual); return; }
      var MONEDAS = ["COP", "Bs", "USD", "EUR"];
      var opciones = MONEDAS.indexOf(monedaActual) === -1 ? [monedaActual].concat(MONEDAS) : MONEDAS;
      var wrap = U.openModal(
        '<h3 class="modal-title">💱 ¿En qué moneda vienen estos precios?</h3>' +
        '<p class="text-muted" style="margin-top:0">El archivo trae <b>' + datos.pares.length + ' precio(s)</b>. Este laboratorio maneja los suyos en <b>' + U.esc(monedaActual) + '</b> — confirma que el archivo también está en esa moneda, o indica cuál es.</p>' +
        '<div class="field"><label>Moneda de los precios de este archivo</label><select id="pc-moneda">' +
        opciones.map(function (m) { return '<option value="' + U.esc(m) + '" ' + (m === monedaActual ? "selected" : "") + '>' + U.esc(m) + "</option>"; }).join("") +
        "</select></div>" +
        '<p class="text-muted" id="pc-moneda-aviso" style="font-size:12.5px"></p>' +
        '<div class="flex gap-2 justify-between" style="margin-top:10px"><button class="btn btn-ghost" data-modal-close>Cancelar</button><button class="btn btn-primary" id="pc-moneda-continuar">Continuar →</button></div>'
      );
      function revisar() {
        var elegida = wrap.querySelector("#pc-moneda").value;
        wrap.querySelector("#pc-moneda-aviso").innerHTML = elegida === monedaActual ? "" :
          "⚠️ Elegiste <b>" + U.esc(elegida) + "</b>, pero este laboratorio maneja sus precios en <b>" + U.esc(monedaActual) + "</b>. Los números se van a guardar TAL CUAL vienen en el archivo — el sistema no convierte monedas. Solo continúa si estás seguro de que lo que escribiste ahí ya está en " + U.esc(monedaActual) + ", o si de verdad quieres cambiarle la moneda a este laboratorio en Configuración antes de aplicar.";
      }
      wrap.querySelector("#pc-moneda").addEventListener("change", revisar);
      revisar();
      wrap.querySelector("#pc-moneda-continuar").addEventListener("click", function () {
        var elegida = wrap.querySelector("#pc-moneda").value;
        U.closeModal(wrap);
        abrirConfirmarCatalogo(tenant, datos, elegida);
      });
    }

    function generarYDescargarPlantilla(tenant, precios) {
      var examenes = C.examenesEfectivos(tenant);
      var preciosPorExamId = {};
      precios.forEach(function (p) { preciosPorExamId[p.examId] = p.precio; });

      // La moneda va EN el nombre de la columna (ej. "Precio Actual (COP)")
      // para que quede imposible de ignorar al llenar la plantilla — el
      // parseo en leerArchivoCatalogo() no exige este texto exacto, busca
      // cualquier columna que EMPIECE con "Precio Actual", así que esto es
      // solo para que se vea claro, no para que el parseo dependa de ella.
      var colPrecio = "Precio Actual (" + C.monedaBaseLabel(tenant) + ")";
      var filasPrecios = examenes.map(function (e) {
        var fila = { "ID Examen": e.id, CUPS: e.cups || "", Examen: e.nombre, "Sección": C.seccionNombre(e.seccion, tenant) };
        fila[colPrecio] = preciosPorExamId[e.id] != null ? preciosPorExamId[e.id] : "";
        return fila;
      });

      // Filas de EJEMPLO, siempre primero: el laboratorio las ve apenas abre
      // la hoja (antes de llegar a su propio catálogo), demostrando en vivo
      // los 3 casos — fila base, rango solo por género, rango solo por edad
      // — en vez de que solo quede descrito en la hoja de Instrucciones.
      // "ID Examen" = "EJEMPLO" es un valor centinela: leerArchivoCatalogo()
      // (más abajo en este archivo) SIEMPRE ignora cualquier fila con ese
      // ID Examen al subir el archivo, así que estas filas son inofensivas
      // aunque el laboratorio olvide borrarlas.
      var filaRefCols = function (datos) {
        return {
          "ID Examen": datos.id, Examen: datos.examen, "Sección": datos.seccion || "",
          "Código Parámetro": datos.codigo, "Parámetro": datos.parametro, Unidad: datos.unidad || "",
          "Género": datos.genero, "Edad Mín (años)": datos.edadMin != null ? datos.edadMin : "",
          "Edad Máx (años)": datos.edadMax != null ? datos.edadMax : "", Etiqueta: datos.etiqueta || "",
          "Mínimo": datos.min, "Máximo": datos.max, "Texto de Referencia": datos.refText || ""
        };
      };
      var filasRef = [
        filaRefCols({ id: "EJEMPLO", examen: "👉 EJEMPLO (borra estas filas antes de guardar)", codigo: "DEMO", parametro: "Hemoglobina (de ejemplo)", unidad: "g/dL", genero: "Ambos", min: 12, max: 16, refText: "FILA BASE: el valor general, para cualquier paciente que no entre en ninguna fila de abajo" }),
        filaRefCols({ id: "EJEMPLO", examen: "👉 EJEMPLO", codigo: "DEMO", parametro: "Hemoglobina (de ejemplo)", unidad: "g/dL", genero: "Femenino", etiqueta: "Mujeres", min: 12, max: 15, refText: "Agrega una fila así (mismo ID Examen y Código Parámetro) para un rango SOLO en mujeres" }),
        filaRefCols({ id: "EJEMPLO", examen: "👉 EJEMPLO", codigo: "DEMO", parametro: "Hemoglobina (de ejemplo)", unidad: "g/dL", genero: "Masculino", etiqueta: "Hombres", min: 13.5, max: 17.5, refText: "Y otra fila así para un rango SOLO en hombres" }),
        filaRefCols({ id: "EJEMPLO", examen: "👉 EJEMPLO", codigo: "DEMO", parametro: "Hemoglobina (de ejemplo)", unidad: "g/dL", genero: "Ambos", edadMin: 0, edadMax: 12, etiqueta: "Niños", min: 11, max: 14, refText: "O por EDAD: una fila con Edad Mín/Máx para un rango solo en menores de 12 años (deja Género en \"Ambos\" si no también depende del género)" }),
        // Caso hormonas "por condición" (ej. Progesterona, Beta-hCG, TSH en
        // embarazo): varias filas con el MISMO Género (y sin edad) pero
        // distinta Etiqueta — como ninguna de las dos se distingue por
        // sexo/edad, BIOsoft no puede elegir sola cuál aplica: al capturar
        // ESTE resultado, le aparece al bacteriólogo(a)/bioanalista un
        // selector con cada Etiqueta para que escoja la condición de la
        // paciente a mano (ver "Captura de Resultados"). Es la MISMA
        // mecánica de arriba (Género/Edad/Etiqueta) — el selector aparece
        // solo porque, para esta paciente, dos o más filas calzan igual.
        filaRefCols({ id: "EJEMPLO", examen: "👉 EJEMPLO", codigo: "DEMO2", parametro: "Progesterona (de ejemplo)", unidad: "ng/mL", genero: "Femenino", etiqueta: "Fase Folicular", min: 0.1, max: 0.9, refText: "Rango por CONDICIÓN, no por sexo/edad — mismo Género en las 3 filas de abajo" }),
        filaRefCols({ id: "EJEMPLO", examen: "👉 EJEMPLO", codigo: "DEMO2", parametro: "Progesterona (de ejemplo)", unidad: "ng/mL", genero: "Femenino", etiqueta: "Fase Lútea", min: 5, max: 20, refText: "Al validar este examen, el sistema le muestra al bacteriólogo(a) un selector con \"Fase Folicular / Fase Lútea / Embarazo (1er Trimestre)\" para elegir cuál aplica" }),
        filaRefCols({ id: "EJEMPLO", examen: "👉 EJEMPLO", codigo: "DEMO2", parametro: "Progesterona (de ejemplo)", unidad: "ng/mL", genero: "Femenino", etiqueta: "Embarazo (1er Trimestre)", min: 11, max: 44, refText: "Así de simple: agrega una fila por cada condición, todas con el mismo Género y la Etiqueta que describa la condición" })
      ];
      examenes.forEach(function (e) {
        (e.parametros || []).forEach(function (p) {
          if (p.tipo !== "numerico") return;
          filasRef.push(filaRefCols({
            id: e.id, examen: e.nombre, seccion: C.seccionNombre(e.seccion, tenant), codigo: p.codigo, parametro: p.nombre, unidad: p.unidad,
            genero: "Ambos", min: p.min, max: p.max, refText: p.refText
          }));
          C.getBandas(tenant, e.id, p.codigo).forEach(function (b) {
            filasRef.push(filaRefCols({
              id: e.id, examen: e.nombre, seccion: C.seccionNombre(e.seccion, tenant), codigo: p.codigo, parametro: p.nombre, unidad: p.unidad,
              genero: b.genero === "Femenino" ? "Femenino" : b.genero === "Masculino" ? "Masculino" : "Ambos",
              edadMin: b.edadMinAnios, edadMax: b.edadMaxAnios, etiqueta: b.etiqueta, min: b.min, max: b.max, refText: b.refText
            }));
          });
        });
      });

      var filasInstrucciones = [
        { Instrucciones: "Plantilla de " + (tenant.nombre || "este laboratorio") + " — generada " + new Date().toLocaleString("es-CO") + "." },
        { Instrucciones: "" },
        { Instrucciones: "═══ HOJA \"Precios\" ═══" },
        { Instrucciones: "Este laboratorio maneja sus precios en " + C.monedaBaseLabel(tenant) + " — por eso la columna se llama \"Precio Actual (" + C.monedaBaseLabel(tenant) + ")\". Escribe todos los precios en esa misma moneda; el sistema NO convierte monedas." },
        { Instrucciones: "Edita esa columna con el precio. Deja una celda en blanco para NO cambiar ese precio." },
        { Instrucciones: "" },
        { Instrucciones: "═══ HOJA \"Valores de Referencia\" ═══" },
        { Instrucciones: "Las primeras filas de esa hoja son un EJEMPLO en vivo (ID Examen = \"EJEMPLO\") — bórralas cuando entiendas el formato; si las dejas, el sistema las ignora solas al subir el archivo." },
        { Instrucciones: "Cada parámetro numérico ya trae su fila BASE (Género = Ambos, sin edad) con el valor general — edita Mínimo/Máximo ahí para cambiar el valor de siempre." },
        { Instrucciones: "¿Necesitas un rango DIFERENTE para mujeres u hombres? Copia esa fila base, pégala debajo, y en la copia: deja el MISMO \"ID Examen\" y \"Código Parámetro\", cambia \"Género\" a Femenino o Masculino, y pon el Mínimo/Máximo de ese caso." },
        { Instrucciones: "¿Necesitas un rango DIFERENTE por EDAD (ej. niños, adultos mayores)? Igual que arriba, pero en vez de cambiar Género, llena \"Edad Mín (años)\" y/o \"Edad Máx (años)\" — puedes combinar género y edad en la misma fila si lo necesitas." },
        { Instrucciones: "¿Y un parámetro con varios rangos por CONDICIÓN CLÍNICA, no por sexo/edad (ej. hormonas como Progesterona, Beta-hCG o TSH, que cambian según fase del ciclo o trimestre de embarazo)? Agrega una fila por cada condición con el MISMO Género (ej. todas \"Femenino\") y SIN edad, cambiando solo la \"Etiqueta\" (ej. \"Fase Folicular\", \"Fase Lútea\", \"Embarazo 1er Trimestre\") — mira el ejemplo con Código Parámetro \"DEMO2\" más abajo." },
        { Instrucciones: "En ese caso, como el sistema no puede adivinar solo cuál condición aplica, al capturar ESE resultado le aparece al bacteriólogo(a)/bioanalista un selector con las Etiquetas que pusiste, para que elija a mano cuál le corresponde a esa paciente." },
        { Instrucciones: "\"Género\" solo acepta: Ambos, Femenino o Masculino (no importan mayúsculas/minúsculas)." },
        { Instrucciones: "\"Etiqueta\" y \"Texto de Referencia\" son opcionales para un rango por género/edad (el sistema arma un texto automático con el Mínimo/Máximo si los dejas en blanco) — pero la Etiqueta es OBLIGATORIA para que un rango por condición se distinga de los demás en el selector." },
        { Instrucciones: "Al validar un resultado, BIOsoft elige la fila que mejor calce con el paciente (género y edad); si más de una calza igual, pregunta cuál condición aplica (ver arriba); si ninguna calza, usa la fila BASE — nunca se mezclan dos filas para el mismo resultado." },
        { Instrucciones: "Para QUITAR un rango de género/edad/condición que ya existía, simplemente borra esa fila antes de subir el archivo (la fila BASE no se puede quitar así — déjale siempre un Mínimo y un Máximo)." },
        { Instrucciones: "" },
        { Instrucciones: "═══ GENERAL ═══" },
        { Instrucciones: "No cambies ni borres las columnas \"ID Examen\" ni \"Código Parámetro\" de tus propias filas — identifican cada fila al volver a subir el archivo." },
        { Instrucciones: "Los exámenes o parámetros que NO aparecen en el archivo quedan exactamente como estaban — subir el archivo nunca borra nada que no esté mencionado en él." },
        { Instrucciones: "No subas la plantilla de un laboratorio en la pantalla de otro — cada uno tiene su propio catálogo." }
      ];

      var wsInstrucciones = XLSX.utils.json_to_sheet(filasInstrucciones);
      wsInstrucciones["!cols"] = [{ wch: 115 }];
      var wsPrecios = XLSX.utils.json_to_sheet(filasPrecios);
      wsPrecios["!cols"] = [{ wch: 14 }, { wch: 10 }, { wch: 42 }, { wch: 18 }, { wch: 14 }];
      var wsRef = XLSX.utils.json_to_sheet(filasRef);
      // Mismo orden de columnas que filaRefCols(), para que cada ancho le
      // caiga a la columna correcta — si se le agrega o reordena una
      // columna a filaRefCols() hay que actualizar este arreglo igual.
      wsRef["!cols"] = [
        { wch: 12 }, { wch: 40 }, { wch: 16 }, { wch: 14 }, { wch: 22 }, { wch: 10 },
        { wch: 11 }, { wch: 13 }, { wch: 13 }, { wch: 14 }, { wch: 10 }, { wch: 10 }, { wch: 48 }
      ];

      var wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, wsInstrucciones, "Instrucciones");
      XLSX.utils.book_append_sheet(wb, wsPrecios, "Precios");
      XLSX.utils.book_append_sheet(wb, wsRef, "Valores de Referencia");
      XLSX.writeFile(wb, "Plantilla_" + (tenant.nombre || "Laboratorio").replace(/[^a-z0-9]+/gi, "_") + "_BIOsoft.xlsx");
    }

    // Detecta y lee una lista de precios "cruda" (sin la estructura de la
    // plantilla de este panel): busca, en cada hoja del archivo, una fila de
    // encabezado con una columna de nombre de examen y una de precio, entre
    // las primeras 15 filas (igual criterio que ubicarEncabezado() en
    // views-cotizador.js, pero por NOMBRE en vez de por CUPS — así sirve
    // también para laboratorios fuera de Colombia, que no manejan CUPS).
    // Devuelve [{ nombre, precio }] o null si ninguna hoja tiene algo
    // reconocible.
    function leerListaSimple(wb) {
      var out = [];
      wb.SheetNames.forEach(function (nombreHoja) {
        var filas = XLSX.utils.sheet_to_json(wb.Sheets[nombreHoja], { header: 1, defval: "" });
        var maxFilasABuscar = Math.min(filas.length, 15);
        var encabezado = null;
        for (var f = 0; f < maxFilasABuscar && !encabezado; f++) {
          var fila = filas[f] || [];
          var colNombre = -1, colPrecio = -1;
          for (var c = 0; c < fila.length; c++) {
            var t = U.normalizar(String(fila[c] || "")).toLowerCase();
            if (colNombre === -1 && (t.indexOf("examen") !== -1 || t.indexOf("prueba") !== -1 || t.indexOf("nombre") !== -1 || t.indexOf("descripcion") !== -1)) colNombre = c;
            if (colPrecio === -1 && (t.indexOf("precio") !== -1 || t.indexOf("tarifa") !== -1 || t.indexOf("valor") !== -1)) colPrecio = c;
          }
          if (colNombre !== -1 && colPrecio !== -1) encabezado = { fila: f, colNombre: colNombre, colPrecio: colPrecio };
        }
        if (!encabezado) return;
        for (var i = encabezado.fila + 1; i < filas.length; i++) {
          var nombre = String((filas[i] || [])[encabezado.colNombre] || "").trim();
          var precio = parseNumeroLatam((filas[i] || [])[encabezado.colPrecio]);
          if (!nombre || isNaN(precio)) continue;
          out.push({ nombre: nombre, precio: precio });
        }
      });
      return out.length ? out : null;
    }

    function leerArchivoCatalogo(file, cb) {
      var reader = new FileReader();
      reader.onload = function (ev) {
        try {
          var wb = XLSX.read(new Uint8Array(ev.target.result), { type: "array" });
          var hojaPrecios = wb.Sheets["Precios"];
          var hojaRef = wb.Sheets["Valores de Referencia"];
          if (!hojaPrecios && !hojaRef) {
            // No es la plantilla que genera este mismo panel (con sus hojas
            // "Precios"/"Valores de Referencia" e "ID Examen") — es muy común
            // que el cliente simplemente mande SU PROPIA lista de precios tal
            // cual la tiene armada (ej. una columna con el nombre del examen y
            // otra con el precio, sin ningún código). En vez de rechazarla,
            // se intenta leer en "modo simple": busca, en la primera hoja con
            // datos, una fila de encabezado con una columna de nombre
            // (Examen/Prueba/Descripción) y una de precio (Precio/Tarifa/
            // Valor) — y resuelve cada examen por NOMBRE contra el catálogo
            // efectivo de este laboratorio en abrirConfirmarListaSimple(),
            // creando como examen propio nuevo (marcado origen "excel") el
            // que no encuentre.
            var filasSimples = leerListaSimple(wb);
            if (!filasSimples) { cb('No encontramos las hojas "Precios"/"Valores de Referencia" de la plantilla, ni columnas reconocibles de nombre de examen y precio en el archivo. Descarga la plantilla para ver el formato esperado, o revisa que tu lista tenga una columna de nombre y una de precio.'); return; }
            cb(null, { modoSimple: true, filasSimples: filasSimples });
            return;
          }

          // "EJEMPLO" es el ID Examen centinela de las filas de demostración
          // que trae la propia plantilla (ver generarYDescargarPlantilla) —
          // se ignoran siempre, aunque el laboratorio se le haya olvidado
          // borrarlas antes de subir el archivo.
          var esFilaEjemplo = function (examId) { return /^ejemplo$/i.test(examId); };

          var pares = [];
          if (hojaPrecios) {
            var filasPreciosJson = XLSX.utils.sheet_to_json(hojaPrecios, { defval: "" });
            // La columna de precio se llama "Precio Actual (COP)" (con la
            // moneda del laboratorio — ver generarYDescargarPlantilla), así
            // que se busca por prefijo en vez de un nombre exacto: sigue
            // funcionando aunque el archivo venga de un laboratorio con otra
            // moneda, o de una versión anterior de la plantilla.
            var colPrecioEncontrada = filasPreciosJson.length ? Object.keys(filasPreciosJson[0]).filter(function (k) { return /^precio actual/i.test(k); })[0] : null;
            filasPreciosJson.forEach(function (fila) {
              var examId = String(fila["ID Examen"] || "").trim();
              var precio = parseNumeroLatam(colPrecioEncontrada ? fila[colPrecioEncontrada] : fila["Precio Actual"]);
              if (!examId || esFilaEjemplo(examId) || isNaN(precio)) return;
              pares.push({ examId: examId, precio: precio });
            });
          }

          var gruposRef = {}; // "examId::codigo" -> { examId, codigo, filas: [...] }
          if (hojaRef) {
            XLSX.utils.sheet_to_json(hojaRef, { defval: "" }).forEach(function (fila) {
              var examId = String(fila["ID Examen"] || "").trim();
              var codigo = String(fila["Código Parámetro"] || "").trim();
              if (!examId || !codigo || esFilaEjemplo(examId)) return;
              var key = examId + "::" + codigo;
              gruposRef[key] = gruposRef[key] || { examId: examId, codigo: codigo, filas: [] };
              gruposRef[key].filas.push({
                etiqueta: String(fila["Etiqueta"] || "").trim(),
                genero: String(fila["Género"] || "").trim(),
                edadMin: fila["Edad Mín (años)"],
                edadMax: fila["Edad Máx (años)"],
                min: fila["Mínimo"],
                max: fila["Máximo"],
                refText: String(fila["Texto de Referencia"] || "").trim()
              });
            });
          }

          if (!pares.length && !Object.keys(gruposRef).length) { cb("El archivo no trae filas con datos reconocibles. Descarga la plantilla para ver el formato esperado."); return; }
          cb(null, { pares: pares, grupos: Object.keys(gruposRef).map(function (k) { return gruposRef[k]; }) });
        } catch (err) {
          cb("No se pudo leer el archivo: " + err.message);
        }
      };
      reader.readAsArrayBuffer(file);
    }

    // Clasifica las filas de un mismo examen+parámetro en "base" (sin
    // etiqueta, género Ambos, sin edad) y "bandas" (todo lo demás) — igual
    // criterio que usa la plantilla al generarse. Devuelve también
    // advertencias puntuales (fila con solo un extremo min/max, sin poder
    // interpretarla) sin descartar el resto del grupo.
    function clasificarFilasRef(grupo, advertencias) {
      var base = null, bandas = [];
      grupo.filas.forEach(function (f) {
        var esBase = !f.etiqueta && (!f.genero || /^ambos$/i.test(f.genero)) && (f.edadMin === "" || f.edadMin == null) && (f.edadMax === "" || f.edadMax == null);
        var min = parseNumeroLatam(f.min), max = parseNumeroLatam(f.max);
        if (esBase) {
          if (f.min === "" && f.max === "") { base = { limpiar: true }; return; } // ambos en blanco -> restablecer a fábrica
          if (isNaN(min) || isNaN(max)) { advertencias.push(grupo.examId + "/" + grupo.codigo + ": fila base con Mínimo/Máximo incompleto — se dejó sin cambios."); return; }
          base = { min: min, max: max, refText: f.refText };
        } else {
          if (isNaN(min) || isNaN(max)) { advertencias.push(grupo.examId + "/" + grupo.codigo + ": una fila de rango con Mínimo/Máximo incompleto — se omitió esa fila."); return; }
          var genero = /^femenino$/i.test(f.genero) ? "Femenino" : /^masculino$/i.test(f.genero) ? "Masculino" : "ambos";
          var edadMin = f.edadMin === "" || f.edadMin == null ? null : parseNumeroLatam(f.edadMin);
          var edadMax = f.edadMax === "" || f.edadMax == null ? null : parseNumeroLatam(f.edadMax);
          bandas.push({ etiqueta: f.etiqueta, genero: genero, edadMinAnios: isNaN(edadMin) ? null : edadMin, edadMaxAnios: isNaN(edadMax) ? null : edadMax, min: min, max: max, refText: f.refText });
        }
      });
      return { base: base, bandas: bandas };
    }

    function abrirConfirmarCatalogo(tenant, datos, monedaElegida) {
      var session = BIO_AUTH.getSession();
      var advertencias = [];
      var cambiosRef = datos.grupos.map(function (g) { return Object.assign({ examId: g.examId, codigo: g.codigo }, clasificarFilasRef(g, advertencias)); });

      var wrap = U.openModal(
        '<h3 class="modal-title">Confirmar cambios — ' + U.esc(tenant.nombre) + '</h3>' +
        '<p class="text-muted" style="margin-top:0">Esto va a aplicar, de una sola vez, para <b>' + U.esc(tenant.nombre) + '</b>:</p>' +
        '<ul style="margin:0 0 10px;padding-left:20px;font-size:13.5px">' +
        '<li><b>' + datos.pares.length + '</b> precio(s)' + (datos.pares.length && monedaElegida ? ' en <b>' + U.esc(monedaElegida) + "</b>" : "") + '</li>' +
        '<li><b>' + cambiosRef.filter(function (c) { return c.base; }).length + '</b> valor(es) de referencia base</li>' +
        '<li><b>' + cambiosRef.reduce(function (n, c) { return n + c.bandas.length; }, 0) + '</b> rango(s) por género/edad (reemplazan a los que ya tuviera cada parámetro mencionado en el archivo)</li>' +
        "</ul>" +
        (advertencias.length ? '<div class="field" style="background:#fef3c7;border-radius:8px;padding:10px 12px;margin-bottom:10px"><p style="margin:0 0 4px;font-weight:700;font-size:13px">⚠️ ' + advertencias.length + ' fila(s) con datos incompletos (se omitieron, el resto se aplica igual):</p><p class="text-muted" style="margin:0;font-size:12px;max-height:120px;overflow-y:auto">' + advertencias.map(U.esc).join("<br/>") + "</p></div>" : "") +
        '<p class="text-muted" style="font-size:12.5px">Los exámenes/parámetros que NO aparecen en el archivo quedan exactamente como estaban — esto no borra nada que no esté mencionado en las filas subidas.</p>' +
        '<div class="flex gap-2 justify-between" style="margin-top:10px"><button class="btn btn-ghost" data-modal-close>Cancelar</button><button class="btn btn-primary" id="pc-aplicar">' + U.icon("check") + " Aplicar a " + U.esc(tenant.nombre) + "</button></div>"
      );

      wrap.querySelector("#pc-aplicar").addEventListener("click", function (e) {
        var btn = e.currentTarget;
        btn.disabled = true; btn.textContent = "Aplicando…";
        conLimiteDeTiempo(function () { return S.tenantsGlobal.getOnce(tenant.id); }).then(function (fresco) {
          var t = fresco || tenant;
          cambiosRef.forEach(function (c) {
            if (c.base) {
              if (c.base.limpiar) {
                C.clearOverride(t, c.examId, c.codigo);
              } else {
                var efectivo = (C.examenEfectivo(c.examId, t) || {}).parametros || [];
                var actual = efectivo.filter(function (p) { return p.codigo === c.codigo; })[0] || {};
                C.setOverride(t, c.examId, c.codigo, {
                  nombre: actual.nombre, min: c.base.min, max: c.base.max,
                  refText: c.base.refText || (c.base.min + " - " + c.base.max + " " + (actual.unidad || "")),
                  calculado: !!actual.calculado, formula: actual.formula || "",
                  ocultarEnInforme: !!actual.ocultarEnInforme, ocultarInterpretacionEnInforme: !!actual.ocultarInterpretacionEnInforme
                });
              }
            }
            C.setBandas(t, c.examId, c.codigo, c.bandas);
          });
          var tareas = [S.updateTenant(t.id, { refOverrides: t.refOverrides || {}, refBandas: t.refBandas || {} })._fbPromise || Promise.resolve()];
          if (datos.pares.length) tareas.push(S.tenantsGlobal.bulkSetPreciosOnce(t.id, datos.pares, "excel"));
          return conLimiteDeTiempo(function () { return Promise.all(tareas); });
        }).then(function () {
          U.closeModal(wrap);
          U.toast("Catálogo de " + tenant.nombre + " actualizado.", "success");
          S.tenantsGlobal.addAuditOnce(tenant.id, session.nombre, session.rol, "UPDATE_CATALOGO_EXCEL", "catalogo", tenant.id,
            "Cargó desde Excel " + datos.pares.length + " precio(s) y " + cambiosRef.length + " parámetro(s) de valores de referencia para " + tenant.nombre + ".").catch(function () {});
        }).catch(function (err) {
          btn.disabled = false; btn.textContent = "Aplicar a " + tenant.nombre;
          U.toast("No se pudo aplicar: " + S.mensajeErrorFirestore(err), "error");
        });
      });
    }

    /* Confirmación para una lista de precios "cruda" (ver leerListaSimple)
       — a diferencia de abrirConfirmarCatalogo(), aquí cada examen se
       resuelve por NOMBRE contra el catálogo efectivo de ESTE laboratorio:
       si ya existe (de fábrica o propio) solo se le actualiza el precio; si
       no existe, se crea como examen propio nuevo (un único campo de texto
       libre "Resultado" — sin datos de parámetros/referencia en el archivo
       no hay nada más que inventar) marcado origen "excel", igual que
       cualquier otro examen cargado por Excel. */
    function abrirConfirmarListaSimple(tenant, filasSimples) {
      var session = BIO_AUTH.getSession();
      var existentes = [], nuevos = [], ambiguos = [];
      filasSimples.forEach(function (f) {
        var matches = C.examenesConMismoNombre(tenant, f.nombre);
        if (matches.length === 1) existentes.push({ examId: matches[0].id, precio: f.precio });
        else if (matches.length > 1) ambiguos.push(f);
        else nuevos.push(f);
      });
      var secciones = C.seccionesEfectivas(tenant);

      var wrap = U.openModal(
        '<h3 class="modal-title">Confirmar lista de precios — ' + U.esc(tenant.nombre) + '</h3>' +
        '<p class="text-muted" style="margin-top:0">Encontramos <b>' + filasSimples.length + ' fila(s)</b> con nombre de examen y precio en el archivo:</p>' +
        '<ul style="margin:0 0 10px;padding-left:20px;font-size:13.5px">' +
        '<li><b>' + existentes.length + "</b> ya existen en el catálogo de " + U.esc(tenant.nombre) + " — se les actualizará el precio</li>" +
        '<li><b>' + nuevos.length + '</b> no existen todavía — se crearán como examen propio nuevo, marcados <span class="badge badge-preliminar">📊 Excel</span></li>' +
        (ambiguos.length ? "<li><b>" + ambiguos.length + "</b> coinciden con más de un examen del catálogo — no se tocarán, revísalos a mano desde el Catálogo</li>" : "") +
        "</ul>" +
        (nuevos.length ? '<div class="field" style="max-width:360px"><label>Sección para los ' + nuevos.length + ' examen(es) nuevo(s)</label><select id="cls-seccion">' +
          secciones.map(function (s) { return "<option value='" + s.id + "'>" + U.esc(s.nombre) + "</option>"; }).join("") +
          "</select></div>" +
          '<p class="text-muted" style="font-size:12px;margin:4px 0 10px">Se crean con un único campo de texto libre ("Resultado") — entra luego a Catálogo → Valores de Referencia de cada uno para configurarle su rango/unidad, si aplica.</p>'
          : "") +
        (nuevos.length ? '<details style="margin-bottom:10px"><summary style="cursor:pointer;font-size:12.5px;color:var(--text-muted)">Ver los ' + nuevos.length + " examen(es) nuevo(s)</summary>" +
          '<div class="table-wrap" style="max-height:260px;overflow-y:auto;margin-top:6px"><table><thead><tr><th>Examen</th><th>Precio</th></tr></thead><tbody>' +
          nuevos.map(function (f) { return "<tr><td>" + U.esc(f.nombre) + "</td><td>" + f.precio + "</td></tr>"; }).join("") +
          "</tbody></table></div></details>" : "") +
        (ambiguos.length ? '<details style="margin-bottom:10px"><summary style="cursor:pointer;font-size:12.5px;color:#b45309">⚠️ Ver los ' + ambiguos.length + " caso(s) ambiguo(s)</summary><p class=\"text-muted\" style=\"font-size:12px\">" + ambiguos.map(function (f) { return U.esc(f.nombre); }).join(", ") + "</p></details>" : "") +
        '<div class="flex gap-2 justify-between" style="margin-top:10px"><button class="btn btn-ghost" data-modal-close>Cancelar</button><button class="btn btn-primary" id="cls-aplicar">' + U.icon("check") + " Aplicar a " + U.esc(tenant.nombre) + "</button></div>"
      );

      wrap.querySelector("#cls-aplicar").addEventListener("click", function (e) {
        var btn = e.currentTarget;
        btn.disabled = true; btn.textContent = "Aplicando…";
        var seccionElegida = nuevos.length ? wrap.querySelector("#cls-seccion").value : "";
        conLimiteDeTiempo(function () { return S.tenantsGlobal.getOnce(tenant.id); }).then(function (fresco) {
          var t = fresco || tenant;
          var usadosCodigo = {};
          var gruposNuevos = nuevos.map(function (f) {
            return {
              codigoExcel: codigoExamenDesdeNombre(f.nombre, usadosCodigo),
              nombre: f.nombre, seccion: seccionElegida, cups: "", metodo: "", muestra: "", tubo: "seco",
              parametros: [C.texto("RESULTADO", "Resultado", "")]
            };
          });
          if (gruposNuevos.length) C.bulkUpsertExamenesPersonalizadosCompletos(t, gruposNuevos);
          var idsNuevosPorCodigo = {};
          (t.examenesPersonalizados || []).forEach(function (ex) { idsNuevosPorCodigo[ex.codigoExcel] = ex.id; });
          var paresPrecio = existentes.map(function (m) { return { examId: m.examId, precio: m.precio }; });
          gruposNuevos.forEach(function (g, i) {
            var id = idsNuevosPorCodigo[g.codigoExcel];
            if (id) paresPrecio.push({ examId: id, precio: nuevos[i].precio });
          });
          var tareas = [];
          if (gruposNuevos.length) tareas.push(S.updateTenant(t.id, { examenesPersonalizados: t.examenesPersonalizados })._fbPromise || Promise.resolve());
          if (paresPrecio.length) tareas.push(S.tenantsGlobal.bulkSetPreciosOnce(t.id, paresPrecio, "excel"));
          return conLimiteDeTiempo(function () { return Promise.all(tareas); });
        }).then(function () {
          U.closeModal(wrap);
          U.toast(existentes.length + " precio(s) actualizado(s) y " + nuevos.length + " examen(es) nuevo(s) creado(s) para " + tenant.nombre + ".", "success");
          S.tenantsGlobal.addAuditOnce(tenant.id, session.nombre, session.rol, "UPDATE_CATALOGO_EXCEL", "catalogo", tenant.id,
            "Cargó desde una lista de precios simple: " + existentes.length + " precio(s) actualizado(s) y " + nuevos.length + " examen(es) propio(s) nuevo(s) para " + tenant.nombre + ".").catch(function () {});
        }).catch(function (err) {
          btn.disabled = false; btn.textContent = "Aplicar a " + tenant.nombre;
          U.toast("No se pudo aplicar: " + S.mensajeErrorFirestore(err), "error");
        });
      });
    }

    // Crea un usuario administrador para un laboratorio YA existente que se
    // quedó sin ninguno (ej. se borró por error, o nunca se creó). No toca
    // ni reemplaza el documento del laboratorio ni a sus demás usuarios: solo
    // agrega el usuario nuevo (misma ruta que usa Crear Nuevo Laboratorio,
    // pero pasando el tenantId existente en vez de crear uno desde cero).
    function abrirCrearAdministrador(tenant, usuariosExistentes) {
      usuariosExistentes = usuariosExistentes || [];
      var sugerido = usuariosExistentes.length === 1 ? usuariosExistentes[0] : null;
      var wrap = U.openModal(
        '<h3 class="modal-title">Restablecer Administrador de ' + U.esc(tenant.nombre) + '</h3>' +
        '<p class="text-muted" style="margin-top:0">Este laboratorio no tiene ningún usuario con rol de administrador. Crea uno para restablecer el acceso — si en este laboratorio solo hay una persona, puede ser la misma que ya usa el sistema como ' + U.esc(C.rolLabel("bacteriologo", tenant.pais)) + ', usando su correo personal como usuario de ingreso. Si ese correo ya es su cuenta actual, te ofreceremos darle también el rol de Administrador en vez de crear una cuenta nueva.</p>' +
        '<form id="crear-admin-form"><div class="form-grid">' +
          F.inp("nombre", "Nombre completo", (sugerido && sugerido.nombre) || "", true) +
          F.inp("user", "Correo electrónico (usuario de ingreso)", (sugerido && sugerido.username) || "", true, "email") +
          F.inp("pass", "Contraseña (mínimo 6 caracteres, solo si es una cuenta nueva)", "", false) +
        "</div>" +
        '<div class="flex gap-2 justify-between" style="margin-top:6px"><button type="button" class="btn btn-ghost" data-modal-close>Cancelar</button><button type="submit" class="btn btn-primary">' + U.icon("check") + " Crear Administrador</button></div>" +
        "</form>"
      );
      wrap.querySelector("#crear-admin-form").addEventListener("submit", function (e) {
        e.preventDefault();
        var g = function (id) { return wrap.querySelector("#f_" + id).value.trim(); };
        var existente = usuariosExistentes.filter(function (u) { return (u.username || "").toLowerCase() === g("user").toLowerCase(); })[0];
        if (!g("nombre") || !g("user")) { U.toast("Completa el nombre y el correo.", "error"); return; }
        if (g("user").indexOf("@") === -1) { U.toast("El usuario debe ser un correo electrónico válido.", "error"); return; }
        if (!existente && (!g("pass") || g("pass").length < 6)) { U.toast("La contraseña debe tener al menos 6 caracteres.", "error"); return; }
        var submitBtn = wrap.querySelector('button[type="submit"]');
        submitBtn.disabled = true; submitBtn.textContent = existente ? "Actualizando…" : "Creando…";

        // Si ese correo ya es la cuenta de alguien más en ESTE mismo laboratorio
        // (típicamente la única bacterióloga en un plan de un solo usuario), no
        // tiene caso intentar crear una cuenta nueva con el mismo correo — se
        // le da directamente también el rol de Administrador a esa cuenta.
        if (existente) {
          S.tenantsGlobal.promoverUsuarioAAdmin(tenant.id, existente.id).then(function () {
            U.toast(existente.nombre + " ahora también tiene acceso como Administrador, con la misma cuenta y contraseña que ya usaba.", "success");
            U.closeModal(wrap);
            cargar();
          }).catch(function (err) {
            submitBtn.disabled = false; submitBtn.textContent = "Crear Administrador";
            U.toast((err && err.message) || "No se pudo actualizar el usuario.", "error");
          });
          return;
        }

        S.provisionRealAccount({
          tenantId: tenant.id,
          userData: { username: g("user"), password: g("pass"), nombre: g("nombre"), rol: "admin", secciones: [] }
        }).then(function () {
          U.toast("Administrador creado. Ya puede ingresar con ese correo y esa contraseña.", "success");
          U.closeModal(wrap);
          cargar();
        }).catch(function (err) {
          submitBtn.disabled = false; submitBtn.textContent = "Crear Administrador";
          var msg = (err && err.code === "auth/email-already-in-use")
            ? "Ese correo ya tiene una cuenta en otro laboratorio distinto a este. Usa un correo diferente para el administrador de " + U.esc(tenant.nombre) + "."
            : (err && err.message) || "No se pudo crear el administrador.";
          U.toast(msg, "error");
        });
      });
    }

    // Para no tener que crear cada laboratorio nuevo a mano (rellenando su
    // formulario uno por uno): este botón da un enlace y un mensaje listos
    // para enviarle a un laboratorio que quiera empezar, para que llene sus
    // propios datos y cree su cuenta él mismo — el mismo formulario público
    // de autoactivación (activar.html) que ya usa la landing y el CRM
    // (ver abrirEnviarEnlaceRegistro en views-crm.js), pero aquí sin
    // necesitar tener antes un contacto cargado en el CRM: sirve para
    // cualquier prospecto, aunque todavía no esté registrado en ningún
    // lado.
    function abrirEnlaceAutoRegistro() {
      var link = "https://bioauditoria.com/biosoft/activar.html";
      var mensaje = "Hola 👋 Te comparto el enlace para activar tu BIOsoft — lo activas tú mismo, con tus propios datos, en menos de 5 minutos:\n\n" +
        link + "\n\n" +
        "Completa los datos de tu laboratorio, crea tu usuario y contraseña, y tu BIOsoft queda funcionando al instante. Luego, desde Configuración, ajustas tu logo y colores con calma. Cualquier duda mientras lo llenas, aquí estamos.";
      var wrap = U.openModal(
        '<h3 class="modal-title">Enlace de Auto-Registro</h3>' +
        '<p class="text-muted" style="margin-top:0">Envíaselo a un laboratorio que quiera empezar: completa sus propios datos, crea su usuario y contraseña, y su BIOsoft queda activo al instante — sin que tengas que crear nada tú.</p>' +
        '<div class="field"><label>Enlace</label><input id="ar-link" value="' + U.esc(link) + '" readonly/></div>' +
        '<div class="field"><label>Mensaje sugerido (puedes editarlo antes de enviarlo)</label><textarea id="ar-mensaje" rows="6">' + U.esc(mensaje) + "</textarea></div>" +
        '<div class="flex gap-2 wrap" style="margin-top:6px">' +
        '<button class="btn btn-outline btn-sm" id="btn-copiar-link">' + U.icon("clipboard") + " Copiar Enlace</button>" +
        '<button class="btn btn-outline btn-sm" id="btn-copiar-mensaje">' + U.icon("clipboard") + " Copiar Mensaje</button>" +
        '<button class="btn btn-whatsapp btn-sm" id="btn-enviar-wa">' + U.icon("send") + " Enviar por WhatsApp</button>" +
        "</div>" +
        '<div class="flex justify-between" style="margin-top:16px"><button class="btn btn-ghost" data-modal-close>Cerrar</button></div>'
      );
      wrap.querySelector("#btn-copiar-link").addEventListener("click", function () {
        navigator.clipboard.writeText(link).then(function () { U.toast("Enlace copiado.", "success"); }).catch(function () { U.toast("No se pudo copiar. Selecciónalo manualmente.", "error"); });
      });
      wrap.querySelector("#btn-copiar-mensaje").addEventListener("click", function () {
        var texto = wrap.querySelector("#ar-mensaje").value;
        navigator.clipboard.writeText(texto).then(function () { U.toast("Mensaje copiado.", "success"); }).catch(function () { U.toast("No se pudo copiar. Selecciónalo manualmente.", "error"); });
      });
      wrap.querySelector("#btn-enviar-wa").addEventListener("click", function () {
        var texto = wrap.querySelector("#ar-mensaje").value;
        window.open("https://wa.me/?text=" + encodeURIComponent(texto), "_blank");
      });
    }

    function openNewTenant() {
      var wrap = U.openModal(
        '<h3 class="modal-title">Crear Nuevo Laboratorio Cliente</h3>' +
        '<p class="text-muted" style="margin-top:0">Esto crea una cuenta real, accesible desde cualquier dispositivo (no es una cuenta demo).</p>' +
        '<form id="tenant-form">' +
          '<div class="form-grid">' +
            F.inp("nombre", "Nombre del Laboratorio", "", true) +
            F.inp("nit", "NIT / RIF / RUC", "") +
            F.sel("pais", "País", ["CO", "VE", "EC"].map(function (p) { return "<option value='" + p + "'>" + (p === "CO" ? "Colombia" : p === "VE" ? "Venezuela" : "Ecuador") + "</option>"; }).join("")) +
            F.inp("direccion", "Dirección", "") + F.inp("telefonos", "Teléfonos", "") + F.inp("telefonoFijo", "Teléfono Fijo", "") +
            F.inp("email", "Correo del Laboratorio (aparece en reportes y documentos)", "") +
            F.sel("nivel", "Nivel", [1, 2].map(function (n) { return "<option value='" + n + "'>Nivel " + n + "</option>"; }).join("")) +
            F.sel("planId", "Plan Contratado", BIO_PLANES.PLANES.map(function (p) { return "<option value='" + p.id + "'>" + p.nombre + " (" + p.usuarios + ")</option>"; }).join("")) +
          "</div>" +
          '<fieldset><legend>Usuario Administrador Inicial</legend><div class="form-grid">' +
            F.inp("adminNombre", "Nombre del Administrador", "", true) + F.inp("adminUser", "Correo electrónico (será su usuario de ingreso — puede ser su correo personal)", "", true, "email") + F.inp("adminPass", "Contraseña (mínimo 6 caracteres)", "", true) +
          "</div>" +
          '<p class="text-muted" style="margin:2px 0 0;font-size:12.5px">💡 El correo de ingreso del administrador puede ser distinto al "Correo del Laboratorio": el de ingreso es personal y privado, mientras que el del laboratorio es el que verán los pacientes en los reportes.</p>' +
          "</fieldset>" +
          '<fieldset><legend>Facturación</legend><div class="form-grid">' +
            F.sel("tipoContratacion", "Tipo de contratación", "<option value='prueba_gratis'>🎁 Prueba gratis (" + BIO_PLANES.DIAS_PRUEBA_GRATIS + " días, sin tarjeta ni plan)</option><option value='mensual'>Pago mes a mes (implementación fraccionada)</option><option value='membresia_gratis'>Membresía gratis de una vez (sin implementación)</option>") +
            '<div class="field hidden" id="nt-ciclo-box"><label>Ciclo de cobro (días)</label><input type="number" id="f_cicloCobroDias" min="1" value="30"/></div>' +
            '<div class="field hidden" id="nt-meses-box"><label>Meses de membresía gratis</label><input type="number" id="f_mesesMembresia" min="1" value="6"/></div>' +
          "</div>" +
          '<p class="text-muted" id="nt-prueba-nota" style="margin:2px 0 0;font-size:12.5px">💡 El laboratorio queda activo de inmediato con sus propios datos reales. A los ' + BIO_PLANES.DIAS_PRUEBA_GRATIS + ' días, el sistema deja de dejarlos operar hasta que elijan un plan — desde "Laboratorios Cliente" puedes recordarles por WhatsApp que elijan uno antes de que termine.</p>' +
          "</fieldset>" +
          '<div class="flex gap-2 justify-between"><button type="button" class="btn btn-ghost" data-modal-close>Cancelar</button><button type="submit" class="btn btn-primary">' + U.icon("check") + " Crear Laboratorio</button></div>" +
        "</form>", { lg: true }
      );
      actualizarLabelDocumento(wrap, "pais", "nit");
      wrap.querySelector("#f_pais").addEventListener("change", function () { actualizarLabelDocumento(wrap, "pais", "nit"); });
      wrap.querySelector("#f_tipoContratacion").addEventListener("change", function () {
        var esPrueba = this.value === "prueba_gratis";
        var esMembresia = this.value === "membresia_gratis";
        wrap.querySelector("#nt-ciclo-box").classList.toggle("hidden", esMembresia || esPrueba);
        wrap.querySelector("#nt-meses-box").classList.toggle("hidden", !esMembresia);
        wrap.querySelector("#nt-prueba-nota").classList.toggle("hidden", !esPrueba);
      });
      wrap.querySelector("#nt-prueba-nota").classList.remove("hidden");
      wrap.querySelector("#tenant-form").addEventListener("submit", function (e) {
        e.preventDefault();
        var submitBtn = wrap.querySelector('button[type="submit"]');
        // Mismo freno contra reenvíos ya aplicado en activar.html (causa
        // real de laboratorios duplicados): sin esto, un doble Enter o un
        // doble clic que alcance a pasar antes de deshabilitar el botón
        // podía disparar dos creaciones en paralelo.
        if (submitBtn.disabled) return;
        var g = function (id) { return wrap.querySelector("#f_" + id).value.trim(); };
        wrap.querySelector("#f_nit").value = C.normalizarDocumentoTributario(g("nit"), g("pais"));
        if (!g("nombre") || !g("adminUser") || !g("adminPass")) { U.toast("Completa los campos obligatorios.", "error"); return; }
        if (g("adminUser").indexOf("@") === -1) { U.toast("El usuario del administrador debe ser un correo electrónico válido.", "error"); return; }
        if (g("adminPass").length < 6) { U.toast("La contraseña debe tener al menos 6 caracteres.", "error"); return; }
        submitBtn.disabled = true; submitBtn.textContent = "Creando…";
        var planElegido = BIO_PLANES.porId(g("planId"));
        var tipoContratacion = g("tipoContratacion");
        var esMembresia = tipoContratacion === "membresia_gratis";
        var esPrueba = tipoContratacion === "prueba_gratis";
        var cicloCobroDias = parseInt(g("cicloCobroDias"), 10) || 30;
        var mesesMembresia = parseInt(g("mesesMembresia"), 10) || 6;
        var hoy = new Date();
        var finPrueba = new Date(hoy.getTime() + BIO_PLANES.DIAS_PRUEBA_GRATIS * 864e5);
        S.provisionRealAccount({
          tenantData: {
            nombre: g("nombre"), nit: g("nit"), pais: g("pais"), direccion: g("direccion"), telefonos: g("telefonos"), telefonoFijo: g("telefonoFijo"), email: g("email"), nivel: parseInt(g("nivel"), 10),
            contactoNombre: g("adminNombre"),
            planId: planElegido ? planElegido.id : null, maxUsuarios: planElegido ? planElegido.limiteUsuarios : null,
            cicloCobroDias: (esMembresia || esPrueba) ? null : cicloCobroDias, mesesMembresiaGratis: esMembresia ? mesesMembresia : null,
            esPruebaGratis: esPrueba,
            fechaInicioPrueba: esPrueba ? hoy.toISOString().slice(0, 10) : null,
            fechaFinPrueba: esPrueba ? finPrueba.toISOString().slice(0, 10) : null
          },
          userData: { username: g("adminUser"), password: g("adminPass"), nombre: g("adminNombre"), rol: "admin", secciones: [] }
        }).then(function (res) {
          U.toast(esPrueba
            ? "Laboratorio creado en prueba gratis de " + BIO_PLANES.DIAS_PRUEBA_GRATIS + " días. Clave de administrador para correcciones: " + res.tenant.claveAdmin
            : "Laboratorio creado. Clave de administrador para correcciones: " + res.tenant.claveAdmin, "success");
          U.closeModal(wrap);
          cargar();
          sincronizarConCRM(res.tenant).catch(function (err) { console.error("BIOsoft: no se pudo sincronizar con el CRM ->", err); });
          abrirBienvenidaLaboratorio(res.tenant, { username: g("adminUser"), password: g("adminPass") }, function () {
            if (planElegido && !esPrueba) abrirEnviarContrato(res.tenant);
          });
        }).catch(function (err) {
          submitBtn.disabled = false; submitBtn.textContent = "Crear Laboratorio";
          var msg = (err && err.code === "auth/email-already-in-use") ? "Ese correo ya tiene una cuenta." : (err && err.message) || "No se pudo crear el laboratorio.";
          U.toast(msg, "error");
        });
      });
    }
    // Antes el primer render de esta pantalla lo disparaba la respuesta de
    // cargar() (listConConteos(): la consulta más cara de todo BIOsoft —
    // ver su comentario en store.js) — mientras esa respuesta no llegaba,
    // #content quedaba en blanco (router.js lo vacía ANTES de llamar a
    // esta función), así que cambiar a "Laboratorios Cliente" se sentía
    // congelado/sin responder, sobre todo la primera vez en la sesión o
    // cuando ya venció la caché de 25s (bug real reportado: "se demora
    // mucho tiempo en responder"). build() ya sabía pintar "Cargando
    // laboratorios…" con cargando=true (ver más arriba) — solo faltaba
    // llamarlo UNA vez aquí, de inmediato, antes de disparar cargar().
    build();
    cargar();
    unsubTenants = S.tenantsGlobal.watch(function () { cargar(); });
  };
})();
