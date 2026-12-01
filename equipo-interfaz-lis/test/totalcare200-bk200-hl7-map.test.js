/* Prueba del mapeo multi-examen del Total Care 200 (OEM "BIOBASE BK-200")
 * usando el mensaje HL7 REAL capturado en sitio con capturar-hl7.js en
 * Laboratorio Divina Misericordia (muestra 3002, paciente MARIA RICON,
 * 30/nov/2026) — no son segmentos sintéticos, son los campos tal cual
 * llegaron, solo con el nombre del paciente cambiado por privacidad. */
"use strict";
const assert = require("assert");
const { mapearResultados, MAPEO } = require("../totalcare200-bk200-hl7-map");
const { extraerNumeroOrden } = require("../index-hl7");

function correr(nombre, fn) {
  try { fn(); console.log("OK  -", nombre); }
  catch (e) { console.error("FAIL -", nombre, "->", e.message); process.exitCode = 1; }
}

// Segmentos del mensaje real, ya separados por "|" (igual que hace
// index-hl7.js con texto.split(/[\r\n]+/).filter(Boolean).map((s) => s.split("|"))).
const segmentoPID = ["PID", "5", "", "", "PACIENTE DE PRUEBA", "", "O", "", "", "", "", "", "", "", "", "", "", ""];
const segmentoOBR = ["OBR", "3002", "", "3002", "BIOBASE^BK-200", "N", "20261130131153", "20261130131153", "", "", "", "", "", "", "serum", "1000"];
const segmentosOBX = [
  ["OBX", "0", "NM", "326", "ACIDO URIC", "4.8945760727894", "mg/dL", "2~6", "N", "", "", "", "4.8945760727894", "20261130131153", "", "1000", ""],
  ["OBX", "1", "NM", "327", "GLIC", "76.4685914168834", "mg/dL", "70~110", "N", "", "", "", "76.4685914168834", "20261130131153", "", "1000", ""],
  ["OBX", "2", "NM", "336", "CREATININA", "0.790146623825412", "mg/dL", "0.6~1.4", "N", "", "", "", "0.790146623825412", "20261130131153", "", "1000", ""],
  ["OBX", "3", "NM", "338", "UREA", "20.1915597991713", "mg/dL", "15~40", "N", "", "", "", "20.1915597991713", "20261130131153", "", "1000", ""],
  ["OBX", "4", "NM", "344", "TGO", "17.776843168455", "U/L", "0~40", "N", "", "", "", "17.776843168455", "20261130131153", "", "1000", ""],
  ["OBX", "5", "NM", "345", "TGP", "21.798009544277", "U/L", "0~40", "N", "", "", "", "21.798009544277", "20261130131153", "", "1000", ""],
  ["OBX", "6", "NM", "355", "LDH.", "283.374682990199", "U/L", "200~480", "N", "", "", "", "283.374682990199", "20261130131153", "", "1000", ""]
];

correr("mapea los 7 parámetros confirmados a sus examId de BIOsoft, redondeados a 2 decimales", () => {
  const { porExamen, ignorados } = mapearResultados(segmentosOBX);
  assert.deepStrictEqual(porExamen["QUI-010"], { AURI: "4.89" });
  assert.deepStrictEqual(porExamen["QUI-001"], { PERS_GLICEMIA_VVXL: "76.47" });
  assert.deepStrictEqual(porExamen["QUI-008"], { CREA: "0.79" });
  assert.deepStrictEqual(porExamen["QUI-013"], { AST: "17.78" });
  assert.deepStrictEqual(porExamen["QUI-014"], { ALT: "21.80" });
  assert.deepStrictEqual(porExamen["QUI-019"], { LDH: "283.37" });
  assert.deepStrictEqual(ignorados, []);
});

correr("reporta \"UREA\" (338) directo, sin conversión, al examen personalizado \"Urea\" del laboratorio", () => {
  const { porExamen } = mapearResultados(segmentosOBX);
  assert.deepStrictEqual(porExamen["PROPIO_MSS6HGPU_436"], { PERS_UREA_HY4C: "20.19" });
});

// Segunda captura real (muestra de control, Divina Misericordia,
// 1/dic/2026), con los 15 parámetros nuevos agregados a la MAPEO de
// arriba, más los 7 ya confirmados antes — todos en el mismo mensaje.
const segmentosOBX2 = [
  ["OBX", "0", "NM", "252", "CALCIO", "10.0752214055977", "mg/dL", "8.5~10.5", "N", "", "", "", "10.0752214055977", "20261201171225", "", "1000", ""],
  ["OBX", "1", "NM", "284", "POTASIO", "4.08293074433205", "mEq/L", "3.5~5.5", "N", "", "", "", "4.08293074433205", "20261201171225", "", "1000", ""],
  ["OBX", "2", "NM", "291", "LIPASA", "28.7703562396267", "U/L", "3.1~60", "N", "", "", "", "28.7703562396267", "20261201171225", "", "1000", ""],
  ["OBX", "3", "NM", "296", "MAGNESIO", "2.29358760708382", "mg/dL", "1.6~2.4", "N", "", "", "", "2.29358760708382", "20261201171225", "", "1000", ""],
  ["OBX", "4", "NM", "326", "ACIDO URIC", "4.8382155239516", "mg/dL", "2~6", "N", "", "", "", "4.8382155239516", "20261201171225", "", "1000", ""],
  ["OBX", "5", "NM", "327", "GLIC", "107.888440864947", "mg/dL", "70~110", "N", "", "", "", "107.888440864947", "20261201171225", "", "1000", ""],
  ["OBX", "6", "NM", "328", "COLEST", "205.660976693645", "mg/dL", "2~200", "H", "", "", "", "205.660976693645", "20261201171225", "", "1000", ""],
  ["OBX", "7", "NM", "329", "TRIG", "106.400179593012", "mg/dL", "0~150", "N", "", "", "", "106.400179593012", "20261201171225", "", "1000", ""],
  ["OBX", "8", "NM", "335", "FOSFORO", "9.2249291255052", "mg/dL", "2.5~5.6", "H", "", "", "", "9.2249291255052", "20261201171225", "", "1000", ""],
  ["OBX", "9", "NM", "336", "CREATININA", "0.878124672135676", "mg/dL", "0.6~1.4", "N", "", "", "", "0.878124672135676", "20261201171225", "", "1000", ""],
  ["OBX", "10", "NM", "338", "UREA", "39.7239175541651", "mg/dL", "15~40", "N", "", "", "", "39.7239175541651", "20261201171225", "", "1000", ""],
  ["OBX", "11", "NM", "341", "ALBUMINA", "3.60076841730674", "g/L", "3.5~5.5", "N", "", "", "", "3.60076841730674", "20261201171225", "", "1000", ""],
  ["OBX", "12", "NM", "342", "PROTEINAS", "6.44669583444007", "g/L", "6~8", "N", "", "", "", "6.44669583444007", "20261201171225", "", "1000", ""],
  ["OBX", "13", "NM", "343", "GGT.", "11.8752533261981", "U/L", "7~50", "N", "", "", "", "11.8752533261981", "20261201171225", "", "1000", ""],
  ["OBX", "14", "NM", "344", "TGO", "14.653960103151", "U/L", "0~40", "N", "", "", "", "14.653960103151", "20261201171225", "", "1000", ""],
  ["OBX", "15", "NM", "345", "TGP", "28.593344240034", "U/L", "0~40", "N", "", "", "", "28.593344240034", "20261201171225", "", "1000", ""],
  ["OBX", "16", "NM", "350", "HIERRO.", "197.992853436814", "ug/dL", "50~170", "H", "", "", "", "197.992853436814", "20261201171225", "", "1000", ""],
  ["OBX", "17", "NM", "352", "CKMB.", "11.9613475679461", "U/L", "0~25", "N", "", "", "", "11.9613475679461", "20261201171225", "", "1000", ""],
  ["OBX", "18", "NM", "355", "LDH.", "349.309751934104", "U/L", "200~480", "N", "", "", "", "349.309751934104", "20261201171225", "", "1000", ""],
  ["OBX", "19", "NM", "357", "CLORO", "104.882014212101", "mEq/L", "95~115", "N", "", "", "", "104.882014212101", "20261201171225", "", "1000", ""],
  ["OBX", "20", "NM", "375", "FOS ALC.", "155.161621289705", "U/L", "65~300", "N", "", "", "", "155.161621289705", "20261201171225", "", "1000", ""],
  ["OBX", "21", "NM", "383", "VLDL", "21.2800359186024", "mg/dL", "0~0", "H", "", "", "", "21.2800359186024", "20261201171225", "", "1000", ""]
];

correr("mapea los 15 parámetros nuevos de la segunda captura real (incluyendo Potasio y Cloro, confirmados al examen suelto)", () => {
  const { porExamen, ignorados } = mapearResultados(segmentosOBX2);
  assert.deepStrictEqual(porExamen["QUI-023"], { CA: "10.08" });
  assert.deepStrictEqual(porExamen["PROPIO_MSS2LQS1_135"], { PERS_POTASIO_MCAY: "4.08" });
  assert.deepStrictEqual(porExamen["QUI-018"], { LIP: "28.77" });
  assert.deepStrictEqual(porExamen["QUI-025"], { MG: "2.29" });
  assert.deepStrictEqual(porExamen["QUI-004"], { COLT: "205.66" });
  assert.deepStrictEqual(porExamen["QUI-007"], { TGD: "106.40" });
  assert.deepStrictEqual(porExamen["QUI-024"], { P: "9.22" });
  assert.deepStrictEqual(porExamen["QUI-012"], { ALB: "3.60", PT_: "6.45" });
  assert.deepStrictEqual(porExamen["QUI-016"], { GGT: "11.88" });
  assert.deepStrictEqual(porExamen["QUI-026"], { FE: "197.99" });
  assert.deepStrictEqual(porExamen["PROPIO_MSQKI9KZ_773"], { PERS_CPK_MB_K3S2: "11.96" });
  assert.deepStrictEqual(porExamen["PROPIO_MSS2O409_364"], { PERS_CLORO_SERICO_P5MQ: "104.88" });
  assert.deepStrictEqual(porExamen["QUI-015"], { FA: "155.16" });
  assert.deepStrictEqual(porExamen["PROPIO_MSQJ8PIJ_443"], { PERS_COLESTEROL_VLDL_KCGR: "21.28" });
  assert.deepStrictEqual(ignorados, []);
});

correr("todos los códigos de MAPEO apuntan a un examId y codigo no vacíos (sanity check del archivo)", () => {
  // examId acepta tanto el formato de fábrica ("QUI-001") como el de un
  // examen personalizado del laboratorio ("PROPIO_xxxxx_nnn", ver
  // catalog.js -> crearExamenPersonalizado).
  Object.keys(MAPEO).forEach((codigo) => {
    const m = MAPEO[codigo];
    assert.ok(m.examId && /^([A-Z]+-\d+|PROPIO_[A-Z0-9]+_\d+)$/.test(m.examId), `${codigo} -> examId inválido: ${m.examId}`);
    assert.ok(m.codigo, `${codigo} -> falta codigo`);
  });
});

correr("extraerNumeroOrden() cae a OBR-3 cuando PID-3 y OBR-2 vienen vacíos (como en este equipo)", () => {
  assert.strictEqual(extraerNumeroOrden([segmentoPID, segmentoOBR]), "3002");
});

correr("extraerNumeroOrden() sigue prefiriendo PID-3 cuando sí viene (no rompe equipos que ya funcionaban)", () => {
  const pidConOrden = segmentoPID.slice(); pidConOrden[3] = "ORDEN-DE-PID";
  assert.strictEqual(extraerNumeroOrden([pidConOrden, segmentoOBR]), "ORDEN-DE-PID");
});

correr("extraerNumeroOrden() sigue prefiriendo OBR-2 sobre OBR-3 cuando sí viene", () => {
  const obrConPlacer = segmentoOBR.slice(); obrConPlacer[2] = "ORDEN-DE-OBR2";
  assert.strictEqual(extraerNumeroOrden([segmentoPID, obrConPlacer]), "ORDEN-DE-OBR2");
});

if (process.exitCode) { console.error("\nHay pruebas fallidas."); process.exit(1); }
else console.log("\nPruebas del mapeo Total Care 200 / BIOBASE BK-200 (HL7) OK.");
