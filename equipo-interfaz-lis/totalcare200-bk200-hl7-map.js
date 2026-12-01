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
 *
 * ⚠️ Los "codigo" y "examId" de este mapeo son los que usa EL CATÁLOGO
 * PROPIO de Divina Misericordia, no necesariamente los de fábrica de
 * BIOsoft — este laboratorio personalizó varios exámenes (ver "Plantilla
 * de Precios y Valores de Referencia" de este tenant, descargada el
 * 1/dic/2026), y cada examen personalizado tiene su propio código
 * aleatorio (ej. "PERS_GLICEMIA_VVXL"). Si este mismo archivo de mapeo se
 * reutiliza algún día para OTRO laboratorio con otro Total Care 200, hay
 * que revisar de nuevo los códigos de SU catálogo — nunca asumir que son
 * los mismos.
 */
"use strict";

/** código del equipo (OBX-3, ya viene solo) -> { examId: examen de BIOsoft
 * (catalog.js), codigo: código del parámetro DENTRO de ese examen, factor:
 * multiplicador opcional }. */
const MAPEO = {
  "326": { examId: "QUI-010", codigo: "AURI", factor: 1 }, // ACIDO URIC
  // Confirmado con el catálogo real de Divina Misericordia (1/dic/2026):
  // "Glicemia" (QUI-001) está personalizado ahí, y su código de parámetro
  // es "PERS_GLICEMIA_VVXL", no "GLU" (el de fábrica). Sin este ajuste el
  // valor SÍ se guardaba en BIOsoft pero no se veía en la pantalla, porque
  // buscaba un código que no coincidía (bug real detectado en sitio).
  "327": { examId: "QUI-001", codigo: "PERS_GLICEMIA_VVXL", factor: 1 }, // GLIC (Glucosa)
  "336": { examId: "QUI-008", codigo: "CREA", factor: 1 }, // CREATININA
  "344": { examId: "QUI-013", codigo: "AST", factor: 1 }, // TGO
  "345": { examId: "QUI-014", codigo: "ALT", factor: 1 }, // TGP
  "355": { examId: "QUI-019", codigo: "LDH", factor: 1 }, // LDH
  // Confirmado con el laboratorio (1/dic/2026): el "338" (que el equipo
  // etiqueta "UREA" en pantalla) se reporta DIRECTO, sin ninguna
  // conversión, en su examen personalizado "Urea" (examId
  // "PROPIO_MSS6HGPU_436", código "PERS_UREA_HY4C") — NO en "Nitrógeno
  // Ureico (BUN)" (QUI-009) como se había asumido antes de ver una orden
  // real: el laboratorio pide "Urea" en el equipo, no "BUN", así que ya no
  // aplica el factor 0.467 de conversión Urea->BUN.
  "338": { examId: "PROPIO_MSS6HGPU_436", codigo: "PERS_UREA_HY4C", factor: 1 }, // UREA (directo, sin conversión)
  // Segunda tanda, confirmada con una captura de control que incluyó todos
  // estos a la vez (1/dic/2026) — cada uno comparado 1 a 1 contra el
  // catálogo real de Divina Misericordia (misma plantilla Excel usada para
  // Glicemia/Urea arriba). Sin ambigüedad: cada código del equipo solo
  // coincidía con UN examen de este laboratorio.
  "252": { examId: "QUI-023", codigo: "CA", factor: 1 }, // CALCIO
  "291": { examId: "QUI-018", codigo: "LIP", factor: 1 }, // LIPASA
  "296": { examId: "QUI-025", codigo: "MG", factor: 1 }, // MAGNESIO
  "328": { examId: "QUI-004", codigo: "COLT", factor: 1 }, // COLEST (Colesterol Total)
  "329": { examId: "QUI-007", codigo: "TGD", factor: 1 }, // TRIG (Triglicéridos)
  "335": { examId: "QUI-024", codigo: "P", factor: 1 }, // FOSFORO
  "341": { examId: "QUI-012", codigo: "ALB", factor: 1 }, // ALBUMINA
  "342": { examId: "QUI-012", codigo: "PT_", factor: 1 }, // PROTEINAS (Proteínas Totales — mismo examen QUI-012 que Albúmina)
  "343": { examId: "QUI-016", codigo: "GGT", factor: 1 }, // GGT
  "350": { examId: "QUI-026", codigo: "FE", factor: 1 }, // HIERRO
  // El catálogo de Divina Misericordia tiene DOS exámenes "CPK-MB": uno en
  // Química Sanguínea (QUI-021) y otro personalizado en Enzimas Cardíacas
  // (PROPIO_MSQKI9KZ_773) — confirmado en sitio que esta orden usa el de
  // Enzimas Cardíacas (el QUI-021 quedó vacío igual que pasó antes con
  // Glicemia/Urea apuntando al examen equivocado).
  "352": { examId: "PROPIO_MSQKI9KZ_773", codigo: "PERS_CPK_MB_K3S2", factor: 1 }, // CKMB
  "375": { examId: "QUI-015", codigo: "FA", factor: 1 }, // FOS ALC (Fosfatasa Alcalina)
  "383": { examId: "PROPIO_MSQJ8PIJ_443", codigo: "PERS_COLESTEROL_VLDL_KCGR", factor: 1 }, // VLDL (dentro del examen personalizado "Lipidograma")
  // Confirmado con el laboratorio (1/dic/2026): su catálogo tenía DOS
  // exámenes posibles para Potasio/Cloro (el panel "Electrolitos (Na, K,
  // Cl)" de Gases Arteriales, o el examen suelto en Electrolitos Séricos)
  // — el laboratorio confirmó que para este equipo de química van al
  // examen SUELTO, no al panel de gases arteriales.
  "284": { examId: "PROPIO_MSS2LQS1_135", codigo: "PERS_POTASIO_MCAY", factor: 1 }, // POTASIO
  "357": { examId: "PROPIO_MSS2O409_364", codigo: "PERS_CLORO_SERICO_P5MQ", factor: 1 } // CLORO
  // (El rango de LDH que reporta el equipo, 200~480, es más alto que el
  // default de BIOsoft en QUI-019, 120-246 — es la misma magnitud (U/L),
  // solo que el rango normal de LDH varía mucho según el método del
  // equipo. Es normal, y se ajusta desde Configuración → Valores de
  // Referencia, igual que con cualquier otro equipo nuevo — no es un
  // error de mapeo.)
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
