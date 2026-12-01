/* Interfaz BIOsoft — Escritura en Firestore, replicando EXACTAMENTE el mismo
 * contrato de datos que usa el navegador (biosoft/js/store.js:
 * recibirResultadoEquipo / saveOrder / addAudit), para que un resultado
 * recibido del equipo se vea en BIOsoft idéntico a como si un humano lo
 * hubiera guardado como borrador.
 *
 * Se autentica como un usuario BIOsoft normal (Bacteriólogo/a dedicado al
 * equipo, creado en "Usuarios del Laboratorio" — ver README.md), igual que
 * la app web. Esto es intencional: así se reutilizan, sin cambios, las
 * mismas reglas de seguridad de Firestore que ya protegen los datos de cada
 * laboratorio — no hace falta backend nuevo ni una clave de administrador
 * de Firebase en la computadora del equipo.
 *
 * ⚠️ A diferencia de versiones anteriores de este archivo, esto NO usa el
 * paquete npm "firebase" — habla directo por HTTPS con las APIs REST de
 * Identity Toolkit (inicio de sesión) y Firestore (leer/escribir), con el
 * módulo nativo "https" de Node. Motivo real encontrado en sitio (Divina
 * Misericordia, 30/nov/2026): el SDK de "firebase" fallaba de forma
 * intermitente en esa PC con errores confusos ("auth/api-key-not-valid",
 * alternado con "auth/network-request-failed") usando la MISMA clave/
 * usuario/contraseña que, probados directo por HTTPS con el módulo nativo,
 * SÍ funcionaban siempre (confirmado con curl/node -e manual antes de
 * decidir este cambio). Es decir: no era la clave ni la red — era un bug/
 * incompatibilidad del propio paquete "firebase" con fetch/undici en esa
 * máquina. Quitar esa dependencia también simplifica la instalación en
 * cualquier PC nueva (ya no hace falta "npm install firebase").
 */
"use strict";
const https = require("https");

// Misma configuración pública que biosoft/js/firebase-config.js — no es
// secreta (la seguridad real la dan las Reglas de Firestore), así que es
// seguro que viva también en esta computadora.
const FIREBASE_CONFIG = {
  apiKey: "AIzaSyD3GrNA36sy4iCszTuPN5Ol2H3KTNbyUQM",
  projectId: "biosoft-produccion"
};

/** POST/PATCH genérico por HTTPS con el módulo nativo de Node (nunca
 * fetch/undici — ver nota arriba sobre por qué). Devuelve el cuerpo ya
 * parseado como JSON (objeto o arreglo, según lo que responda la API). */
function httpsJSON(options, bodyObj) {
  return new Promise((resolve, reject) => {
    const bodyStr = bodyObj !== undefined ? JSON.stringify(bodyObj) : undefined;
    const headers = Object.assign({ Accept: "application/json" }, options.headers);
    if (bodyStr) {
      headers["Content-Type"] = "application/json";
      headers["Content-Length"] = Buffer.byteLength(bodyStr);
    }
    const req = https.request(Object.assign({}, options, { headers }), (res) => {
      let data = "";
      res.on("data", (chunk) => { data += chunk; });
      res.on("end", () => {
        let parsed;
        try { parsed = data ? JSON.parse(data) : {}; } catch (e) { parsed = { _raw: data }; }
        if (res.statusCode >= 200 && res.statusCode < 300) resolve(parsed);
        else reject(new Error(`HTTP ${res.statusCode} en ${options.path} -> ${JSON.stringify(parsed)}`));
      });
    });
    req.on("error", reject);
    if (bodyStr) req.write(bodyStr);
    req.end();
  });
}

/** JS -> valor tipado de Firestore (API REST). */
function toFirestoreValue(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === "string") return { stringValue: v };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toFirestoreValue) } };
  if (typeof v === "object") return { mapValue: { fields: toFirestoreFields(v) } };
  return { stringValue: String(v) };
}
function toFirestoreFields(obj) {
  const fields = {};
  Object.keys(obj || {}).forEach((k) => { if (obj[k] !== undefined) fields[k] = toFirestoreValue(obj[k]); });
  return fields;
}
/** Valor tipado de Firestore -> JS plano (igual criterio que usa el sitio
 * web propio de cada laboratorio al leer resultadosPublicos vía REST —
 * ver assets/js/biosoft.js de cualquier sitio personalizado). */
function fromFirestoreValue(v) {
  if (!v) return null;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("nullValue" in v) return null;
  if ("timestampValue" in v) return v.timestampValue;
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(fromFirestoreValue);
  if ("mapValue" in v) return fromFirestoreFields(v.mapValue.fields);
  return null;
}
function fromFirestoreFields(fields) {
  const obj = {};
  Object.keys(fields || {}).forEach((k) => { obj[k] = fromFirestoreValue(fields[k]); });
  return obj;
}

function crearClienteBiosoft() {
  // auth y db son A PROPÓSITO el mismo objeto compartido: iniciarSesion()
  // guarda el idToken ahí, y las funciones de Firestore de más abajo lo
  // necesitan para autenticar cada pedido (Authorization: Bearer ...).
  const cliente = { apiKey: FIREBASE_CONFIG.apiKey, projectId: FIREBASE_CONFIG.projectId, idToken: null };
  return { app: cliente, auth: cliente, db: cliente };
}

async function iniciarSesion(auth, email, password) {
  const resp = await httpsJSON({
    hostname: "identitytoolkit.googleapis.com",
    path: `/v1/accounts:signInWithPassword?key=${encodeURIComponent(auth.apiKey)}`,
    method: "POST"
  }, { email, password, returnSecureToken: true });
  if (!resp.idToken) throw new Error("Firebase no devolvió un idToken al iniciar sesión: " + JSON.stringify(resp));
  auth.idToken = resp.idToken;
  return { uid: resp.localId, email: resp.email };
}

async function buscarOrdenPorNumero(db, tenantId, numeroOrden) {
  // El "parent" de runQuery tiene que ser la ruta de un DOCUMENTO (o la raíz
  // de la base de datos), nunca de una colección — la colección a consultar
  // ("orders") va aparte, en structuredQuery.from. Bug real encontrado en
  // sitio (Divina Misericordia, 1/dic/2026): tenía "/orders" pegado también
  // en el parent, y Firestore lo rechazaba con 400 INVALID_ARGUMENT
  // ("Document parent name ... lacks \"/\""), porque esa ruta termina en una
  // colección (número impar de segmentos) en vez de en un documento.
  const resp = await httpsJSON({
    hostname: "firestore.googleapis.com",
    path: `/v1/projects/${db.projectId}/databases/(default)/documents/tenants/${encodeURIComponent(tenantId)}:runQuery`,
    method: "POST",
    headers: { Authorization: `Bearer ${db.idToken}` }
  }, {
    structuredQuery: {
      from: [{ collectionId: "orders" }],
      where: { fieldFilter: { field: { fieldPath: "numeroOrden" }, op: "EQUAL", value: { stringValue: String(numeroOrden) } } },
      limit: 1
    }
  });
  const filas = Array.isArray(resp) ? resp : [resp];
  const fila = filas.find((f) => f && f.document);
  if (!fila) return null;
  const id = fila.document.name.split("/").pop();
  return { id, data: fromFirestoreFields(fila.document.fields) };
}

function nowISO() { return new Date().toISOString(); }

/** Reemplaza POR COMPLETO los campos del documento (mismo comportamiento
 * que setDoc() sin merge, usado antes vía el SDK) — necesario porque tanto
 * reescribir la orden entera como crear el registro de auditoría asumen
 * "lo que mando es el documento completo". */
async function guardarDocumento(db, tenantId, coleccion, docId, dataObj) {
  await httpsJSON({
    hostname: "firestore.googleapis.com",
    path: `/v1/projects/${db.projectId}/databases/(default)/documents/tenants/${encodeURIComponent(tenantId)}/${coleccion}/${encodeURIComponent(docId)}`,
    method: "PATCH",
    headers: { Authorization: `Bearer ${db.idToken}` }
  }, { fields: toFirestoreFields(dataObj) });
}

// Mismo formato de id que BIO_STORE.uid("log") en store.js, para que la
// pantalla de Trazabilidad de BIOsoft lo muestre igual que un registro
// generado desde el navegador (ahí sí espera un campo "id" en los datos,
// no solo la clave del documento de Firestore).
async function registrarAuditoria(db, tenantId, { usuario, accion, entidadId, detalle }) {
  const auditId = "log_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
  await guardarDocumento(db, tenantId, "auditLog", auditId, {
    id: auditId, tenantId, fecha: nowISO(), usuario: usuario || "Interfaz de equipo", rol: "equipo",
    accion, entidad: "resultado", entidadId, detalle
  });
}

// Estados que ya se consideran "entregados" en algún grado — un resultado
// automático del equipo NUNCA los sobrescribe en silencio. "preliminar"
// cuenta porque ese resultado ya se le pudo haber enviado al paciente como
// anticipo; solo un bacteriólogo humano puede corregirlo desde BIOsoft,
// nunca una retransmisión del equipo.
const ESTADOS_CERRADOS_A_EQUIPO = ["preliminar", "validado", "remitido"];
// Ventana de antigüedad máxima de una orden para aceptarle un resultado
// automático. Sin esto, un mensaje repetido o atascado en el buffer del
// equipo (ej. tras un apagón, reinicio, o una cubeta vieja en cola) podría
// reescribir en silencio una orden de hace semanas que ya se entregó al
// paciente — el mismo riesgo que las interfaces bidireccionales de los LIS
// grandes evitan con "host query" (el equipo solo puede resultar lo que el
// LIS le confirmó como pendiente DEL DÍA). Sin ese query bidireccional
// aquí, el resguardo equivalente es rechazar por antigüedad y dejarlo
// trazado en Auditoría para que un humano lo revise, en vez de aplicarlo
// solo o perderlo en un log de consola que nadie del laboratorio ve.
const HORAS_MAX_ANTIGUEDAD_ORDEN_EQUIPO = 96; // 4 días — cubre fines de semana/festivos sin ser tan laxo que pierda su propósito.

/**
 * Busca la orden por número, ubica el examen por examId, y si NO está ya
 * cerrada (preliminar/validado/remitido) ni la orden es demasiado vieja,
 * escribe los valores recibidos dejándolo en estado "en_proceso"
 * (borrador) — NUNCA "preliminar" ni "validado": eso lo decide siempre un
 * bacteriólogo humano desde BIOsoft, con su clic.
 */
async function recibirResultadoEquipo(db, { tenantId, numeroOrden, examId, valoresPorCodigo, equipoNombre }) {
  const encontrada = await buscarOrdenPorNumero(db, tenantId, numeroOrden);
  if (!encontrada) return { ok: false, error: `No se encontró la orden ${numeroOrden} en este laboratorio.` };

  const order = encontrada.data;
  const ex = (order.examenes || []).find((e) => e.examId === examId);
  if (!ex) return { ok: false, error: `La orden ${numeroOrden} no tiene el examen ${examId}.` };
  if (ESTADOS_CERRADOS_A_EQUIPO.includes(ex.estado)) {
    const error = `El examen ya está "${ex.estado}"; no se sobrescribe automáticamente.`;
    await registrarAuditoria(db, tenantId, {
      usuario: equipoNombre, accion: "REJECT_DEVICE_RESULT", entidadId: `${encontrada.id}:${examId}`,
      detalle: `Rechazó un resultado automático del equipo ${equipoNombre || "conectado"} para la orden ${numeroOrden} — ${error}`
    });
    return { ok: false, error };
  }
  const horasDesdeOrden = (Date.now() - Date.parse(order.fechaOrden)) / 36e5;
  if (horasDesdeOrden > HORAS_MAX_ANTIGUEDAD_ORDEN_EQUIPO) {
    const error = `La orden ${numeroOrden} tiene más de ${HORAS_MAX_ANTIGUEDAD_ORDEN_EQUIPO} horas (creada el ${String(order.fechaOrden).slice(0, 10)}) — se rechaza por seguridad, para evitar sobrescribir una orden vieja por un mensaje repetido o atascado del equipo. Si el resultado sí es válido, captúralo manualmente en BIOsoft.`;
    await registrarAuditoria(db, tenantId, {
      usuario: equipoNombre, accion: "REJECT_DEVICE_RESULT", entidadId: `${encontrada.id}:${examId}`, detalle: error
    });
    return { ok: false, error };
  }

  // MEZCLA (upsert) los valores nuevos sobre los que ya tenía el examen, en
  // vez de reemplazar el arreglo completo — bug real detectado: un panel
  // como Electrolitos (Na/K/Cl) puede llegar en VARIOS mensajes separados,
  // uno por parámetro (el equipo reabre la conexión para cada uno).
  // Reemplazar ex.valores entero en cada mensaje BORRABA los parámetros ya
  // recibidos (ej. llega K, luego llega Cl y el K desaparece) — el
  // bacteriólogo terminaba viendo el panel incompleto sin ninguna forma de
  // saber que ya había llegado y se perdió.
  const valoresPrevios = {};
  (ex.valores || []).forEach((v) => { valoresPrevios[v.codigo] = v.valor; });
  Object.keys(valoresPorCodigo).forEach((codigo) => { valoresPrevios[codigo] = String(valoresPorCodigo[codigo]); });
  ex.valores = Object.keys(valoresPrevios).map((codigo) => ({ codigo, valor: valoresPrevios[codigo] }));
  ex.estado = "en_proceso";
  ex.recibidoDeEquipo = true;
  ex.equipoOrigen = equipoNombre || "Equipo conectado";
  ex.ingresadoPor = equipoNombre || "Interfaz de equipo";
  ex.fechaIngreso = nowISO();

  // Escritura del documento COMPLETO (igual que saveOrder en store.js) —
  // Firestore no permite reemplazar un elemento puntual dentro de un array
  // por índice, así que se reescribe el arreglo "examenes" entero ya
  // modificado, dentro del documento completo de la orden.
  await guardarDocumento(db, tenantId, "orders", encontrada.id, order);

  await registrarAuditoria(db, tenantId, {
    usuario: equipoNombre, accion: "RECEIVE_DEVICE_RESULT", entidadId: `${encontrada.id}:${examId}`,
    detalle: `Resultado recibido automáticamente del equipo ${equipoNombre || "conectado"} para la orden ${numeroOrden}. Queda como borrador, pendiente de revisión y validación por un bacteriólogo.`
  });

  return { ok: true };
}

module.exports = { crearClienteBiosoft, iniciarSesion, buscarOrdenPorNumero, recibirResultadoEquipo };
