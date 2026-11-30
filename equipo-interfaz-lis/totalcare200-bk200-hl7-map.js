/* Interfaz BIOsoft — Mapeo de parámetros: "Total Care 200" (marca
 * "TotalCare"/"Bio Suministros Katy", firmware SHY-200-KZ-V1.2.0) ->
 * BIOsoft, vía HL7/MLLP sobre TCP-IP.
 *
 * CONFIRMADO con una captura real en sitio (Laboratorio Divina
 * Misericordia, 30/nov/2026) usando capturar-hl7.js en modo servidor,
 * puerto 8087, con el propio equipo configurado en su pantalla
 * "Procesamiento de datos -> Exportar datos" (Modo: TCP/IP, Servidor IP:
 * 127.0.0.1, Puerto: 8087 — el equipo es quien marca COMO CLIENTE hacia el
 * middleware, igual que la mayoría).
 *
 * Dato curioso confirmado por el propio mensaje HL7 (segmento MSH): el
 * equipo se identifica internamente como "BIOBASE^BK-200" — es decir,
 * "Total Care 200" / "SHY-200-KZ" es una marca blanca de un analizador
 * chino "BIOBASE BK-200". Ningún dato se adivinó de internet: todo lo de
 * abajo sale de un mensaje real, no de documentación de BIOBASE.
 *
 * Estructura real observada (distinta de la de mindray-bs220-hl7-map.js en
 * un detalle importante):
 *   OBX|0|NM|326|ACIDO URIC|4.89...|mg/dL|2~6|N||||4.89...|20261130131153||1000|
 *        |  |   |___|_________|
 *        |  |   |   OBX-4: nombre del parámetro (no el código)
 *        |  |   OBX-3: el código YA viene solo (sin "^nombre" como en
 *        |  |          otros equipos) — "326", "327", etc.
 *        |  OBX-2: tipo de dato
 * El número de muestra NO viene en PID-3 ni en OBR-2 (ambos vienen
 * vacíos) — viene en OBR-3 (Filler Order Number), ej. "OBR|3002||3002|...".
 * Ver el fallback agregado a extraerNumeroOrden() en index-hl7.js.
 *
 * ⚠️ Esta captura fue de UN panel de química básica (7 parámetros). Si el
 * laboratorio pide otros parámetros de química que este equipo también
 * mida (colesterol, triglicéridos, bilirrubinas, etc.), sus códigos AÚN NO
 * se conocen — van a aparecer como "ignorados" en el log hasta que se
 * capture una muestra que los incluya y se agreguen aquí confirmados,
 * nunca adivinados.
 */
"use strict";

/** código del equipo (OBX-3, ya viene solo) -> { examId: examen de BIOsoft
 * (catalog.js), codigo: código del parámetro DENTRO de ese examen, factor:
 * multiplicador opcional }. */
const MAPEO = {
  "326": { examId: "QUI-010", codigo: "AURI", factor: 1 }, // ACIDO URIC
  "327": { examId: "QUI-001", codigo: "GLU", factor: 1 }, // GLIC (Glucosa)
  "336": { examId: "QUI-008", codigo: "CREA", factor: 1 }, // CREATININA
  "344": { examId: "QUI-013", codigo: "AST", factor: 1 }, // TGO
  "345": { examId: "QUI-014", codigo: "ALT", factor: 1 }, // TGP
  "355": { examId: "QUI-019", codigo: "LDH", factor: 1 }, // LDH
  // Confirmado con el laboratorio (Divina Misericordia): el "338" (que
  // el equipo etiqueta "UREA" en pantalla) ya sale calibrado directo en
  // escala de BUN de este equipo — SIN conversión — y se reporta en su
  // examen "Nitrógeno Ureico (BUN)" (QUI-009, personalizado en su
  // catálogo). Aunque el nombre en pantalla diga "Urea" y el rango que
  // trae el equipo (15~40) se parezca al típico de Urea (no de BUN), el
  // laboratorio confirmó que el valor que reporta ya es BUN tal cual —
  // factor 1, igual que los demás parámetros.
  "338": { examId: "QUI-009", codigo: "BUN", factor: 1 } // UREA (ya en escala BUN) -> BUN
  // (El rango de LDH que reporta el equipo, 200~480, es más alto que el
  // default de BIOsoft en QUI-019, 120-246 — a diferencia de Urea/BUN esto
  // SÍ es la misma magnitud (U/L), solo que el rango normal de LDH varía
  // mucho según el método del equipo. Es normal, y se ajusta desde
  // Configuración → Valores de Referencia, igual que con cualquier otro
  // equipo nuevo — no es un error de mapeo.)
};

/** Recibe los segmentos OBX ya separados en arreglos de campos (por "|") y
 * devuelve {porExamen: {examId: {codigo: valor}}, ignorados} — el
 * contrato multi-examen que espera index-hl7.js (ver agruparPorExamen()). */
function mapearResultados(segmentosOBX) {
  const porExamen = {};
  const ignorados = [];
  for (const campos of segmentosOBX) {
    // Igual que en mindray-bs220-hl7-map.js: se le quita cualquier
    // "^algo" por si acaso, aunque este equipo ya manda el código solo.
    const idCampo = (campos[3] || "").split("^")[0];
    const valorCrudo = campos[5];
    const m = MAPEO[idCampo];
    if (!m) { ignorados.push(idCampo); continue; }
    const n = parseFloat(valorCrudo);
    // El equipo manda el valor con muchísimos más decimales de los que se
    // reportan en la práctica (ej. "4.8945760727894" en vez de "4.89") —
    // se redondea a 2 decimales para que se vea profesional en BIOsoft.
    const valor = isNaN(n) ? valorCrudo : (n * m.factor).toFixed(2);
    if (!porExamen[m.examId]) porExamen[m.examId] = {};
    porExamen[m.examId][m.codigo] = valor;
  }
  return { porExamen, ignorados };
}

module.exports = { MAPEO, mapearResultados };
