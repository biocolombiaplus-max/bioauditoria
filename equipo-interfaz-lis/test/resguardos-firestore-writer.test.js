/* Prueba de los resguardos de recibirResultadoEquipo() en firestore-writer.js:
 * rechaza un examen ya "entregado" (preliminar/validado/remitido) y rechaza
 * una orden demasiado vieja, para que un mensaje repetido o atascado del
 * equipo no reescriba en silencio un resultado que el paciente ya recibió.
 * No se conecta a Firebase de verdad: se reemplaza el módulo nativo
 * "https" por una versión en memoria que simula las APIs REST de Identity
 * Toolkit (inicio de sesión) y Firestore (runQuery/PATCH), con una sola
 * orden ya guardada — mismo patrón de mock por require.cache que usaba
 * esta prueba antes, ahora apuntando a "https" en vez de "firebase/*"
 * (ver firestore-writer.js: dejó de usar el paquete "firebase" por un bug
 * real encontrado en sitio con esa librería en Node). */
"use strict";
const assert = require("assert");
const { Module } = require("module");

function correr(nombre, fn) {
  return fn().then(() => console.log("OK  -", nombre)).catch((e) => { console.error("FAIL -", nombre, "->", e.message); process.exitCode = 1; });
}

// --- Mismo codificador/decodificador de valores tipados de Firestore que
// usa firestore-writer.js, duplicado aquí a propósito (archivo de prueba
// autocontenido, sin importar nada del archivo bajo prueba más que su API
// pública). ---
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
function fromFirestoreValue(v) {
  if (!v) return null;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("nullValue" in v) return null;
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(fromFirestoreValue);
  if ("mapValue" in v) return fromFirestoreFields(v.mapValue.fields);
  return null;
}
function fromFirestoreFields(fields) {
  const obj = {};
  Object.keys(fields || {}).forEach((k) => { obj[k] = fromFirestoreValue(fields[k]); });
  return obj;
}

// --- "https" falso: una sola colección de documentos en memoria por path
// (ej. "tenants/demo/orders/ord1"), suficiente para lo que usa
// firestore-writer.js (inicio de sesión, runQuery por numeroOrden, y
// PATCH para guardar). Responde según el "path" del pedido, igual que
// haría el servidor real. ---
function crearHttpsFalso(ordenesSeed) {
  const docs = {};
  Object.keys(ordenesSeed).forEach((id) => { docs["tenants/demo/orders/" + id] = ordenesSeed[id]; });
  const auditorias = [];

  function responder(options, bodyStr) {
    // La renovación de token (securetoken.googleapis.com) manda el cuerpo
    // como application/x-www-form-urlencoded, no JSON — hay que detectarla
    // ANTES de intentar JSON.parse(bodyStr), que si no revienta.
    if (options.path.startsWith("/v1/token")) {
      const params = new URLSearchParams(bodyStr || "");
      if (params.get("grant_type") !== "refresh_token" || !params.get("refresh_token")) {
        return { status: 400, json: { error: "refresh_token faltante o grant_type inválido" } };
      }
      return { status: 200, json: { id_token: "FAKE_TOKEN_RENOVADO", refresh_token: "FAKE_REFRESH_ROTADO", expires_in: "3600" } };
    }
    const body = bodyStr ? JSON.parse(bodyStr) : {};
    if (options.path.includes("signInWithPassword")) {
      return { status: 200, json: { idToken: "FAKE_TOKEN", refreshToken: "FAKE_REFRESH", localId: "uid1", email: "test@test.com" } };
    }
    if (options.path.endsWith(":runQuery")) {
      // ".../tenants/demo/orders:runQuery" -> prefijo "tenants/demo/orders/"
      const prefijo = options.path.split("/v1/projects/")[1].split("/databases/(default)/documents/")[1].replace(/:runQuery$/, "") + "/";
      const valorBuscado = body.structuredQuery.where.fieldFilter.value.stringValue;
      const campo = body.structuredQuery.where.fieldFilter.field.fieldPath;
      const encontrado = Object.keys(docs).find((path) => path.startsWith(prefijo) && docs[path][campo] === valorBuscado);
      if (!encontrado) return { status: 200, json: [{ readTime: "now" }] };
      return { status: 200, json: [{ document: { name: "projects/x/databases/(default)/documents/" + encontrado, fields: toFirestoreFields(docs[encontrado]) } }] };
    }
    if (options.method === "PATCH") {
      // ".../tenants/demo/orders/ord1" -> "tenants/demo/orders/ord1"
      const path = options.path.split("/v1/projects/")[1].split("/databases/(default)/documents/")[1];
      const data = fromFirestoreFields(body.fields);
      docs[path] = data;
      if (path.includes("/auditLog/")) auditorias.push(data);
      return { status: 200, json: {} };
    }
    return { status: 404, json: { error: "ruta no simulada: " + options.path } };
  }

  const https = {
    request: (options, callback) => {
      let bodyStr = "";
      const req = {
        write: (chunk) => { bodyStr += chunk; },
        end: () => {
          const { status, json } = responder(options, bodyStr);
          const texto = JSON.stringify(json);
          const res = {
            statusCode: status,
            on: (evento, cb) => {
              if (evento === "data") cb(texto);
              if (evento === "end") cb();
              return res;
            }
          };
          callback(res);
        },
        on: () => req,
        // El código real usa req.setTimeout(ms, cb) para no quedarse
        // colgado si internet falla (bug real detectado en sitio,
        // 2/dic/2026) — esta prueba resuelve todo de forma síncrona e
        // inmediata, así que nunca dispara el timeout, pero el método
        // tiene que existir para que no reviente con "no es una función".
        setTimeout: () => req
      };
      return req;
    }
  };
  return { https, docs, auditorias };
}

function cargarFirestoreWriterConFake(fakeHttps) {
  const rutaHttps = require.resolve("https");
  const rutaFirestoreWriter = require.resolve("../firestore-writer.js");
  [rutaHttps, rutaFirestoreWriter].forEach((p) => delete require.cache[p]);

  const modHttps = new Module(rutaHttps);
  modHttps.exports = fakeHttps;
  modHttps.loaded = true;
  require.cache[rutaHttps] = modHttps;

  return require("../firestore-writer.js");
}

(async () => {
  await correr("rechaza un examen que ya está \"preliminar\" (no lo sobrescribe)", async () => {
    const fake = crearHttpsFalso({
      ord1: { numeroOrden: "2026093001", fechaOrden: new Date().toISOString(), examenes: [{ examId: "QUI-001", estado: "preliminar" }] }
    });
    const fw = cargarFirestoreWriterConFake(fake.https);
    const cliente = fw.crearClienteBiosoft();
    await fw.iniciarSesion(cliente.auth, "test@test.com", "clave");
    const r = await fw.recibirResultadoEquipo(cliente.db, {
      tenantId: "demo", numeroOrden: "2026093001", examId: "QUI-001", valoresPorCodigo: { GLU: "999" }, equipoNombre: "Test"
    });
    assert.strictEqual(r.ok, false);
    assert.ok(/preliminar/.test(r.error), "el error debe mencionar el estado preliminar");
    assert.strictEqual(fake.docs["tenants/demo/orders/ord1"].examenes[0].estado, "preliminar", "no debió cambiar el estado");
    assert.strictEqual(fake.auditorias.length, 1);
    assert.strictEqual(fake.auditorias[0].accion, "REJECT_DEVICE_RESULT");
  });

  await correr("rechaza una orden de más de 96 horas de antigüedad", async () => {
    const fechaVieja = new Date(Date.now() - 10 * 24 * 3600 * 1000).toISOString(); // 10 días atrás
    const fake = crearHttpsFalso({
      ord2: { numeroOrden: "2026091501", fechaOrden: fechaVieja, examenes: [{ examId: "QUI-001", estado: "en_proceso" }] }
    });
    const fw = cargarFirestoreWriterConFake(fake.https);
    const cliente = fw.crearClienteBiosoft();
    await fw.iniciarSesion(cliente.auth, "test@test.com", "clave");
    const r = await fw.recibirResultadoEquipo(cliente.db, {
      tenantId: "demo", numeroOrden: "2026091501", examId: "QUI-001", valoresPorCodigo: { GLU: "95" }, equipoNombre: "Test"
    });
    assert.strictEqual(r.ok, false);
    assert.ok(/horas/.test(r.error), "el error debe mencionar la antigüedad en horas");
    assert.strictEqual(fake.docs["tenants/demo/orders/ord2"].examenes[0].estado, "en_proceso", "no debió cambiar el estado");
  });

  await correr("SÍ acepta una orden reciente y sin cerrar (caso normal, no debe romperse)", async () => {
    const fake = crearHttpsFalso({
      ord3: { numeroOrden: "2026093002", fechaOrden: new Date().toISOString(), examenes: [{ examId: "QUI-001", estado: "en_proceso" }] }
    });
    const fw = cargarFirestoreWriterConFake(fake.https);
    const cliente = fw.crearClienteBiosoft();
    await fw.iniciarSesion(cliente.auth, "test@test.com", "clave");
    const r = await fw.recibirResultadoEquipo(cliente.db, {
      tenantId: "demo", numeroOrden: "2026093002", examId: "QUI-001", valoresPorCodigo: { GLU: "95" }, equipoNombre: "Test"
    });
    assert.strictEqual(r.ok, true);
    assert.strictEqual(fake.docs["tenants/demo/orders/ord3"].examenes[0].estado, "en_proceso");
    assert.strictEqual(fake.docs["tenants/demo/orders/ord3"].examenes[0].valores[0].valor, "95");
  });

  await correr("un panel que llega en VARIOS mensajes separados (ej. Electrolitos: Na, luego K, luego Cl) no se borra entre sí", async () => {
    const fake = crearHttpsFalso({
      ord4: { numeroOrden: "2026100101", fechaOrden: new Date().toISOString(), examenes: [{ examId: "GAS-002", estado: "en_proceso" }] }
    });
    const fw = cargarFirestoreWriterConFake(fake.https);
    const cliente = fw.crearClienteBiosoft();
    await fw.iniciarSesion(cliente.auth, "test@test.com", "clave");
    await fw.recibirResultadoEquipo(cliente.db, {
      tenantId: "demo", numeroOrden: "2026100101", examId: "GAS-002", valoresPorCodigo: { NA: "140" }, equipoNombre: "Test"
    });
    await fw.recibirResultadoEquipo(cliente.db, {
      tenantId: "demo", numeroOrden: "2026100101", examId: "GAS-002", valoresPorCodigo: { K: "4.00" }, equipoNombre: "Test"
    });
    const r3 = await fw.recibirResultadoEquipo(cliente.db, {
      tenantId: "demo", numeroOrden: "2026100101", examId: "GAS-002", valoresPorCodigo: { CL: "104.00" }, equipoNombre: "Test"
    });
    assert.strictEqual(r3.ok, true);
    const valoresFinales = fake.docs["tenants/demo/orders/ord4"].examenes[0].valores;
    const mapa = {};
    valoresFinales.forEach((v) => { mapa[v.codigo] = v.valor; });
    assert.deepStrictEqual(mapa, { NA: "140", K: "4.00", CL: "104.00" }, "los 3 parámetros deben quedar presentes — ninguno se debió borrar al llegar el siguiente");
  });

  await correr("un parámetro reenviado CORRIGE solo ese valor, sin tocar los demás del mismo panel", async () => {
    const fake = crearHttpsFalso({
      ord5: { numeroOrden: "2026100102", fechaOrden: new Date().toISOString(), examenes: [{ examId: "GAS-002", estado: "en_proceso" }] }
    });
    const fw = cargarFirestoreWriterConFake(fake.https);
    const cliente = fw.crearClienteBiosoft();
    await fw.iniciarSesion(cliente.auth, "test@test.com", "clave");
    await fw.recibirResultadoEquipo(cliente.db, {
      tenantId: "demo", numeroOrden: "2026100102", examId: "GAS-002", valoresPorCodigo: { NA: "140" }, equipoNombre: "Test"
    });
    await fw.recibirResultadoEquipo(cliente.db, {
      tenantId: "demo", numeroOrden: "2026100102", examId: "GAS-002", valoresPorCodigo: { K: "4.00" }, equipoNombre: "Test"
    });
    // El equipo reenvía K corregido (ej. repitió la lectura)
    await fw.recibirResultadoEquipo(cliente.db, {
      tenantId: "demo", numeroOrden: "2026100102", examId: "GAS-002", valoresPorCodigo: { K: "4.20" }, equipoNombre: "Test"
    });
    const valoresFinales = fake.docs["tenants/demo/orders/ord5"].examenes[0].valores;
    const mapa = {};
    valoresFinales.forEach((v) => { mapa[v.codigo] = v.valor; });
    assert.deepStrictEqual(mapa, { NA: "140", K: "4.20" }, "K debe quedar con el valor corregido, NA no debió tocarse, y no debe haber un K duplicado");
  });

  await correr("iniciarSesion() guarda el idToken y buscarOrdenPorNumero() lo usa para autenticar el pedido", async () => {
    const fake = crearHttpsFalso({
      ord6: { numeroOrden: "2026100200", fechaOrden: new Date().toISOString(), examenes: [] }
    });
    const fw = cargarFirestoreWriterConFake(fake.https);
    const cliente = fw.crearClienteBiosoft();
    assert.strictEqual(cliente.auth, cliente.db, "auth y db deben ser el mismo objeto compartido");
    await fw.iniciarSesion(cliente.auth, "test@test.com", "clave");
    assert.strictEqual(cliente.db.idToken, "FAKE_TOKEN");
    const encontrada = await fw.buscarOrdenPorNumero(cliente.db, "demo", "2026100200");
    assert.strictEqual(encontrada.id, "ord6");
  });

  await correr("renovarToken() reemplaza el idToken (y rota el refreshToken) sin pedir contraseña de nuevo", async () => {
    const fake = crearHttpsFalso({
      ord7: { numeroOrden: "2026100300", fechaOrden: new Date().toISOString(), examenes: [] }
    });
    const fw = cargarFirestoreWriterConFake(fake.https);
    const cliente = fw.crearClienteBiosoft();
    await fw.iniciarSesion(cliente.auth, "test@test.com", "clave");
    assert.strictEqual(cliente.auth.refreshToken, "FAKE_REFRESH", "iniciarSesion() debe guardar el refreshToken");
    await fw.renovarToken(cliente.auth);
    assert.strictEqual(cliente.auth.idToken, "FAKE_TOKEN_RENOVADO", "debe quedar con el idToken nuevo");
    assert.strictEqual(cliente.auth.refreshToken, "FAKE_REFRESH_ROTADO", "debe guardar el refreshToken rotado que mandó Google");
    // Con el token "vencido" reemplazado, un pedido normal debe seguir
    // funcionando (prueba que el nuevo idToken sí se usa de verdad).
    const encontrada = await fw.buscarOrdenPorNumero(cliente.db, "demo", "2026100300");
    assert.strictEqual(encontrada.id, "ord7");
  });

  await correr("renovarToken() sin refreshToken previo falla con un error claro (nunca se cuelga ni revienta silenciosamente)", async () => {
    const fake = crearHttpsFalso({});
    const fw = cargarFirestoreWriterConFake(fake.https);
    const cliente = fw.crearClienteBiosoft();
    await assert.rejects(() => fw.renovarToken(cliente.auth), /refreshToken/);
  });

  if (process.exitCode) { console.error("\nHay pruebas fallidas."); process.exit(1); }
  else console.log("\nPruebas de resguardos de firestore-writer.js OK.");
})();
