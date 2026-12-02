/* Interfaz BIOsoft <-> equipo HL7 (ej. Dymind DF52) — punto de entrada del
 * middleware para equipos que hablan HL7/MLLP en vez de ASTM E1394 (ver
 * index.js para la versión ASTM). Misma filosofía: nunca deja un resultado
 * como "preliminar" ni "validado" automáticamente, siempre como borrador
 * ("en_proceso"), pendiente de que un bacteriólogo lo revise desde BIOsoft.
 *
 * ⚠️ Antes de usarlo con pacientes reales, lee README.md. El framing MLLP
 * y la estructura de segmentos HL7 son el estándar de la industria, pero
 * el mapeo de parámetros (mapeo-generico-hl7-template.js) y de dónde sale
 * el número de orden (función extraerNumeroOrden abajo) son suposiciones
 * de mejor esfuerzo — CONFÍRMALAS con capturar-hl7.js antes de confiar en
 * esto para un resultado real de un paciente.
 */
"use strict";
const fs = require("fs");
const path = require("path");
const net = require("net");
const { crearClienteBiosoft, iniciarSesionConReintentos, programarRenovacionSesion, recibirResultadoEquipo } = require("./firestore-writer");

const VT = 0x0b, FS = 0x1c, CR = 0x0d;

/* Igual que en index.js: el nombre del archivo de configuración se puede
 * pasar como argumento, para poder correr varios equipos HL7 al mismo
 * tiempo, cada uno con su propio archivo:
 *   node index-hl7.js config-dymind.json */
function cargarConfig() {
  const nombreArchivo = process.argv[2] || "config-hl7.json";
  const configPath = path.join(__dirname, nombreArchivo);
  if (!fs.existsSync(configPath)) {
    console.error(`No existe ${nombreArchivo}. Copia config-hl7.example.json a ese nombre y complétalo con tus datos (ver README.md).`);
    process.exit(1);
  }
  return JSON.parse(fs.readFileSync(configPath, "utf8"));
}

function cargarMapeo(config) {
  const nombreArchivo = config.archivoMapeo || "mapeo-generico-hl7-template";
  return require("./" + nombreArchivo);
}

function construirACK(controlIdOriginal) {
  const ahora = new Date().toISOString().replace(/[-:T.Z]/g, "").slice(0, 14);
  const msh = `MSH|^~\\&|BIOSOFT|BIOSOFT|||${ahora}||ACK|ACK${Date.now()}|P|2.3.1`;
  const msa = `MSA|AA|${controlIdOriginal || ""}`;
  const cuerpo = [msh, msa].join(String.fromCharCode(CR));
  return Buffer.concat([Buffer.from([VT]), Buffer.from(cuerpo, "utf8"), Buffer.from([FS, CR])]);
}

function crearReceptorHL7(onMensaje) {
  let buffer = Buffer.alloc(0);
  function feed(chunk) {
    buffer = Buffer.concat([buffer, chunk]);
    while (true) {
      const inicio = buffer.indexOf(VT);
      if (inicio === -1) { if (buffer.length > 0) buffer = Buffer.alloc(0); return; }
      const finFS = buffer.indexOf(FS, inicio);
      if (finFS === -1) return;
      const texto = buffer.slice(inicio + 1, finFS).toString("utf8");
      buffer = buffer.slice(finFS + 2);
      onMensaje(texto);
    }
  }
  return { feed };
}

/** El número de orden suele venir en PID-3 (identificador del paciente/
 * muestra) — si tu equipo lo pone en otro segmento/campo (ej. OBR-2, el
 * "Placer Order Number"), ajusta aquí. Es justo el tipo de detalle que hay
 * que confirmar con la captura real (ver README). */
function extraerNumeroOrden(segmentos) {
  const pid = segmentos.find((s) => s[0] === "PID");
  if (pid && pid[3]) return pid[3];
  const obr = segmentos.find((s) => s[0] === "OBR");
  if (obr && obr[2]) return obr[2];
  // Confirmado con una captura real de un Total Care 200 (OEM "BIOBASE
  // BK-200"): ese equipo deja PID-3 y OBR-2 vacíos y pone el número de
  // muestra en OBR-3 (Filler Order Number) en su lugar — ej.
  // "OBR|3002||3002|BIOBASE^BK-200|...". Este fallback solo se intenta
  // cuando los dos anteriores ya fallaron, así que no cambia nada para un
  // equipo que ya funcionaba con PID-3/OBR-2.
  if (obr && obr[3]) return obr[3];
  return null;
}

/* Igual que agruparPorExamen() en index.js (versión ASTM): un mapeo
 * "clásico" de un solo panel (ej. hemograma Dymind, un solo examId) expone
 * mapeo.EXAM_ID_BIOSOFT y devuelve {valores, ignorados}; un mapeo
 * MULTI-EXAMEN (ej. química, donde cada segmento OBX puede pertenecer a un
 * examen distinto de BIOsoft) devuelve en su lugar {porExamen: {examId:
 * {codigo: valor}}, ignorados} — ver mapeo-generico-hl7-multiexamen-template.js.
 * Esto normaliza ambas formas para que procesarMensaje() no tenga que
 * saber cuál está usando cada equipo. */
function agruparPorExamen(resultadoMapeo, examIdLegacy) {
  if (resultadoMapeo.porExamen) return resultadoMapeo.porExamen;
  if (!examIdLegacy) return {};
  return { [examIdLegacy]: resultadoMapeo.valores || {} };
}

// Deduplicación por MSH-10 (Message Control ID) — un equipo que no recibe
// el ACK a tiempo (ej. una pausa de red) suele reintentar el MISMO mensaje;
// sin esto, cada reintento generaría otra escritura y otra línea de
// Auditoría idénticas. Es una protección adicional a los resguardos de
// recibirResultadoEquipo() (estado cerrado / orden vieja) — esos cubren
// una orden ya resultada hace tiempo, esto cubre un reintento inmediato
// del mismo mensaje en la MISMA sesión de este middleware. Se guarda solo
// en memoria (se reinicia si se reinicia el proceso) a propósito: no
// amerita una colección nueva de Firestore solo para esto.
const CONTROL_IDS_VISTOS_MAX = 500;
const controlIdsVistos = [];
const controlIdsVistosSet = new Set();
function yaFueProcesado(controlId) {
  return !!controlId && controlIdsVistosSet.has(controlId);
}
function marcarProcesado(controlId) {
  if (!controlId || controlIdsVistosSet.has(controlId)) return;
  controlIdsVistosSet.add(controlId);
  controlIdsVistos.push(controlId);
  if (controlIdsVistos.length > CONTROL_IDS_VISTOS_MAX) controlIdsVistosSet.delete(controlIdsVistos.shift());
}

async function procesarMensaje(config, mapeo, db, texto) {
  const segmentos = texto.split(/[\r\n]+/).filter(Boolean).map((s) => s.split("|"));
  let controlId = "";
  const msh = segmentos.find((s) => s[0] === "MSH");
  if (msh && msh[9]) controlId = msh[9];

  // Se marca ANTES de procesar (no después de que termine con éxito): así
  // una ráfaga de reintentos que lleguen casi al mismo tiempo, mientras el
  // primero todavía se está escribiendo en Firestore, también queda
  // cubierta — no solo los reintentos que llegan después de terminar.
  if (yaFueProcesado(controlId)) {
    console.warn(`[BIOsoft-HL7] Mensaje con control ID "${controlId}" ya se procesó antes en esta sesión — se ignora para no duplicar el resultado (se responde con ACK de todos modos, para que el equipo no siga reintentando).`);
    return controlId;
  }
  marcarProcesado(controlId);

  const numeroOrden = extraerNumeroOrden(segmentos);
  if (!numeroOrden) {
    console.warn("[BIOsoft-HL7] Mensaje recibido sin número de orden reconocible en PID-3/OBR-2 — se ignora. Segmentos:", JSON.stringify(segmentos));
    return controlId;
  }

  const segmentosOBX = segmentos.filter((s) => s[0] === "OBX");
  const resultadoMapeo = mapeo.mapearResultados(segmentosOBX);
  const ignorados = resultadoMapeo.ignorados || [];
  if (ignorados.length) {
    console.warn(`[BIOsoft-HL7] Orden ${numeroOrden}: ${ignorados.length} campo(s) del equipo no reconocido(s), se ignoraron:`, ignorados.join(", "));
  }

  const porExamen = agruparPorExamen(resultadoMapeo, mapeo.EXAM_ID_BIOSOFT);
  const examIds = Object.keys(porExamen).filter((examId) => Object.keys(porExamen[examId] || {}).length);
  if (!examIds.length) {
    console.warn(`[BIOsoft-HL7] Orden ${numeroOrden}: no se reconoció ningún valor mapeable — no se escribe nada.`);
    return controlId;
  }

  for (const examId of examIds) {
    const valores = porExamen[examId];
    console.log(`[BIOsoft-HL7] Orden ${numeroOrden}, examen ${examId}: enviando ${Object.keys(valores).length} valor(es) a BIOsoft ->`, valores);
    const resultado = await recibirResultadoEquipo(db, {
      tenantId: config.tenantId, numeroOrden, examId, valoresPorCodigo: valores, equipoNombre: config.nombreEquipo
    });
    if (resultado.ok) console.log(`[BIOsoft-HL7] Orden ${numeroOrden}, examen ${examId}: guardado como borrador en BIOsoft. Pendiente de revisión por un bacteriólogo.`);
    else console.error(`[BIOsoft-HL7] Orden ${numeroOrden}, examen ${examId}: NO se pudo guardar -> ${resultado.error}`);
  }

  return controlId;
}

function wireSocket(config, mapeo, db, socket) {
  const receptor = crearReceptorHL7((texto) => {
    procesarMensaje(config, mapeo, db, texto)
      .then((controlId) => { socket.write(construirACK(controlId)); })
      .catch((e) => console.error("[BIOsoft-HL7] Error procesando mensaje:", e));
  });
  socket.on("data", (chunk) => receptor.feed(chunk));
  socket.on("error", (e) => console.error("[BIOsoft-HL7] Error de socket:", e.message));
  socket.on("close", () => console.log("[BIOsoft-HL7] Conexión cerrada por el equipo."));
}

/* "Modo servidor" (por defecto, compatible con todo config*.json ya
 * existente que nunca tuvo este campo): esta computadora escucha, el
 * equipo se conecta a ella — lo más común para HL7 (ej. Mindray BS-220,
 * Dymind DF52, que traen una pantalla "IP host LIS"/"Puerto" apuntando
 * hacia afuera).
 *
 * "Modo cliente" (config.modo = "cliente", + config.ipEquipo): AL REVÉS —
 * el equipo es el que escucha en su propia IP (ej. un analizador que se
 * configura con su propia IP de red fija y un puerto "LIS/Host", sin
 * ningún campo para apuntar a un servidor externo — confirmado así en un
 * Mindray BC-760 real en sitio: pantalla de Comunicación solo trae la IP
 * del EQUIPO, máscara, puerta de enlace y puerto, nunca un destino). Aquí
 * es este middleware el que se conecta HACIA el equipo, igual que
 * `capturar-hl7.js cliente <ip> <puerto>` (ver ese archivo para probar
 * primero sin credenciales de BIOsoft). */
function abrirConexion(config, onSocket) {
  const puerto = config.puerto || 5001;
  if (config.modo === "cliente") {
    if (!config.ipEquipo) { console.error('[BIOsoft-HL7] config.modo es "cliente" pero falta "ipEquipo" en la configuración.'); process.exit(1); }
    console.log(`[BIOsoft-HL7] Modo cliente: conectando a ${config.ipEquipo}:${puerto}...`);
    const socket = net.createConnection({ host: config.ipEquipo, port: puerto }, () => {
      console.log(`[BIOsoft-HL7] Conectado a ${config.ipEquipo}:${puerto}. Esperando transmisiones del equipo...`);
    });
    onSocket(socket);
    socket.on("error", (e) => console.error(`[BIOsoft-HL7] No se pudo conectar a ${config.ipEquipo}:${puerto} -> ${e.message}`));
    // El equipo (o la red) puede cerrar la conexión en cualquier momento
    // (reinicio del equipo, corte de red) — a diferencia del modo servidor
    // (donde el equipo simplemente vuelve a conectarse cuando quiera), en
    // modo cliente hay que reintentar NOSOTROS la conexión, o el
    // middleware se queda "corriendo" pero sordo para siempre.
    socket.on("close", () => {
      console.warn("[BIOsoft-HL7] Conexión con el equipo cerrada — reintentando en 10 segundos...");
      setTimeout(() => abrirConexion(config, onSocket), 10000);
    });
  } else {
    const server = net.createServer((socket) => {
      console.log(`[BIOsoft-HL7] Equipo conectado desde ${socket.remoteAddress}:${socket.remotePort}`);
      onSocket(socket);
    });
    server.listen(puerto, () => {
      console.log(`[BIOsoft-HL7] Escuchando en el puerto ${puerto}. Configura esta IP y este puerto como "servidor LIS" en el equipo.`);
    });
    server.on("error", (e) => console.error("[BIOsoft-HL7] Error al escuchar:", e.message));
  }
}

async function main() {
  const config = cargarConfig();
  const mapeo = cargarMapeo(config);
  console.log(`[BIOsoft-HL7] Usando mapeo de parámetros: ${config.archivoMapeo || "mapeo-generico-hl7-template"}`);
  console.log(`[BIOsoft-HL7] Modo de conexión: ${config.modo === "cliente" ? "cliente (nos conectamos al equipo)" : "servidor (el equipo se conecta a nosotros)"}`);

  console.log("[BIOsoft-HL7] Conectando con BIOsoft...");
  const { auth, db } = crearClienteBiosoft();
  await iniciarSesionConReintentos(auth, config.usuarioEmail, config.usuarioPassword, (msg) => console.warn("[BIOsoft-HL7]", msg));
  console.log("[BIOsoft-HL7] Sesión iniciada como", config.usuarioEmail);
  // El idToken vence a los 60 minutos — este middleware queda corriendo
  // todo el día, así que hay que renovarlo solo antes de que eso pase (ver
  // programarRenovacionSesion en firestore-writer.js).
  programarRenovacionSesion(auth, (msg) => console.log("[BIOsoft-HL7]", msg), (msg) => console.error("[BIOsoft-HL7]", msg));

  abrirConexion(config, (socket) => wireSocket(config, mapeo, db, socket));
}

// Solo arranca de verdad (abre el puerto TCP, inicia sesión en Firebase)
// al ejecutar "node index-hl7.js" directamente — ver el mismo patrón en
// index.js (versión ASTM) para más detalle de por qué esto hace falta
// para poder probar extraerNumeroOrden()/agruparPorExamen() sin necesitar
// una conexión de red real ni credenciales de BIOsoft.
if (require.main === module) {
  main().catch((e) => {
    console.error("[BIOsoft-HL7] Error fatal al iniciar:", e);
    process.exit(1);
  });
}

module.exports = { extraerNumeroOrden, agruparPorExamen, procesarMensaje, cargarMapeo, construirACK };
