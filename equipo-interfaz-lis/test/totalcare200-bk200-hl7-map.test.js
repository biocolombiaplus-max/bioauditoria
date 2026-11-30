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
  assert.deepStrictEqual(porExamen["QUI-001"], { GLU: "76.47" });
  assert.deepStrictEqual(porExamen["QUI-008"], { CREA: "0.79" });
  assert.deepStrictEqual(porExamen["QUI-013"], { AST: "17.78" });
  assert.deepStrictEqual(porExamen["QUI-014"], { ALT: "21.80" });
  assert.deepStrictEqual(porExamen["QUI-019"], { LDH: "283.37" });
  assert.deepStrictEqual(ignorados, []);
});

correr("convierte \"UREA\" (338) a BUN con la fórmula del laboratorio (× 0.467)", () => {
  const { porExamen } = mapearResultados(segmentosOBX);
  // 20.1915597991713 * 0.467 = 9.42946...
  assert.deepStrictEqual(porExamen["QUI-009"], { BUN: "9.43" });
});

correr("todos los códigos de MAPEO apuntan a un examId y codigo no vacíos (sanity check del archivo)", () => {
  Object.keys(MAPEO).forEach((codigo) => {
    const m = MAPEO[codigo];
    assert.ok(m.examId && /^[A-Z]+-\d+$/.test(m.examId), `${codigo} -> examId inválido: ${m.examId}`);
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
