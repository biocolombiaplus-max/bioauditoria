/* BIOsoft — Catálogo de secciones, exámenes y datos de referencia (CO/VE/EC)
   Los códigos CUPS incluidos son de referencia general (Res. 3100/4678 y actualizaciones).
   El administrador de cada laboratorio puede editarlos desde el panel de Catálogo
   para ajustarlos a la normativa vigente y a su manual tarifario. */
(function (global) {
  "use strict";

  var PAISES = [{ id: "CO", nombre: "Colombia" }, { id: "VE", nombre: "Venezuela" }, { id: "EC", nombre: "Ecuador" }];

  /* En qué moneda pagó el paciente ESTA orden en concreto — no es lo mismo
     que tenant.monedaBase (en qué moneda el laboratorio tiene cargados sus
     precios) ni que tenant.monedaAdicional (el equivalente que se muestra
     solo como referencia informativa). En Venezuela es normal que un mismo
     laboratorio reciba pagos en bolívares, dólares o incluso pesos
     colombianos (zona de frontera) según lo que traiga cada paciente, así
     que se registra por orden para poder cuadrar caja al final del día. */
  var MONEDAS_PAGO = [
    { id: "VES", nombre: "Bolívares (VES)" },
    { id: "USD", nombre: "Dólares (USD)" },
    { id: "COP", nombre: "Pesos Colombianos (COP)" }
  ];
  function monedaPagoLabel(codigo) {
    var m = MONEDAS_PAGO.filter(function (x) { return x.id === codigo; })[0];
    return m ? m.nombre : (codigo || "—");
  }

  /* El título del profesional que valida resultados y el del auxiliar de
     laboratorio varían según el país — se llaman distinto aunque cumplan el
     mismo rol dentro de BIOsoft (que internamente sigue usando "bacteriologo"
     y "recepcion" como identificadores fijos, solo cambia la etiqueta visible). */
  var ROL_LABEL_POR_PAIS = {
    CO: { admin: "Administrador", bacteriologo: "Bacteriólogo(a)", recepcion: "Auxiliar de Laboratorio", cajero: "Cajero(a)", aliado: "Aliado / Convenio (solo consulta)", contador: "Contador(a) Público(a)" },
    VE: { admin: "Administrador", bacteriologo: "Bioanalista", recepcion: "Asistente de Laboratorio", cajero: "Cajero(a)", aliado: "Aliado / Convenio (solo consulta)", contador: "Contador(a) Público(a)" },
    EC: { admin: "Administrador", bacteriologo: "Técnico(a) de Laboratorio", recepcion: "Asistente de Laboratorio", cajero: "Cajero(a)", aliado: "Aliado / Convenio (solo consulta)", contador: "Contador(a)" },
    MX: { admin: "Administrador", bacteriologo: "Químico(a) Clínico(a)", recepcion: "Auxiliar de Laboratorio", cajero: "Cajero(a)", aliado: "Aliado / Convenio (solo consulta)", contador: "Contador(a) Público(a)" }
  };
  function rolLabel(rol, pais) {
    var mapa = ROL_LABEL_POR_PAIS[pais] || ROL_LABEL_POR_PAIS.CO;
    return mapa[rol] || rol;
  }

  /* Título profesional que aparece bajo la firma en el PDF de resultados —
     distinto del rótulo corto de rolLabel() (usado en menús y tablas): aquí
     va el nombre completo de la profesión tal como se reconoce en cada país,
     ya que en Venezuela quien firma es un(a) Bioanalista, no un(a)
     "Bacteriólogo(a) y Laboratorista Clínico" (título colombiano). */
  var TITULO_FIRMA_POR_PAIS = {
    CO: "Bacteriólogo(a) y Laboratorista Clínico",
    VE: "Licenciado(a) en Bioanálisis",
    EC: "Técnico(a) de Laboratorio Clínico",
    MX: "Químico(a) Farmacéutico(a) Biólogo(a)"
  };
  function tituloFirmaProfesional(pais) {
    return TITULO_FIRMA_POR_PAIS[pais] || TITULO_FIRMA_POR_PAIS.CO;
  }

  /* El identificador tributario del laboratorio también cambia de nombre
     según el país (aunque el campo interno siga llamándose "nit" en el
     modelo de datos, por compatibilidad con los laboratorios ya creados). */
  var DOCUMENTO_TRIBUTARIO_POR_PAIS = { CO: "NIT", VE: "RIF", EC: "RUC", MX: "RFC", PE: "RUC", AR: "CUIT", BO: "NIT", BR: "CNPJ" };
  function documentoTributarioLabel(pais) {
    return DOCUMENTO_TRIBUTARIO_POR_PAIS[pais] || "NIT / RIF / RUC";
  }
  /* El RIF venezolano se identifica con un prefijo de letra y guion (V- para
     persona natural, J- jurídica, E- extranjero, G- gubernamental, P-
     pasaporte). Si el usuario solo escribió los números, se asume persona
     natural y se antepone "V-"; si ya trae un prefijo válido, se respeta tal
     cual (en mayúscula) en vez de sobrescribirlo. */
  function normalizarDocumentoTributario(valor, pais) {
    var v = (valor || "").trim();
    if (pais !== "VE" || !v) return v;
    if (/^[A-Za-z]-/.test(v)) return v.toUpperCase();
    var soloDigitos = v.replace(/\D/g, "");
    return soloDigitos ? "V-" + soloDigitos : v;
  }

  // Ajuste puntual pedido por el laboratorio BIOMOL (identificado por
  // nombre de tenant, no por id — ver tenant.nombre): en sus documentos,
  // el tipo de documento del paciente se ve sin la "V" de nacionalidad
  // venezolana delante de "CI" (ej. "CI 12345678" en vez de "VCI
  // 12345678"). Es solo para BIOMOL — cualquier otro laboratorio sigue
  // viendo "VCI" exactamente como siempre, ya que esa "V" sí les sirve
  // para distinguir nacional ("VCI") de extranjero ("ECI").
  function esTenantBiomol(tenant) {
    return !!(tenant && tenant.nombre && /biomol/i.test(tenant.nombre));
  }
  // Texto de "tipo de documento + número" tal como debe IMPRIMIRSE en los
  // documentos del paciente (informes, recibos, facturas, consentimientos,
  // remisiones) — reemplaza el "persona.tipoDocumento + ' ' +
  // persona.numeroDocumento" que se repetía suelto en cada archivo, para
  // que este ajuste (y cualquier otro parecido a futuro) quede en un solo
  // lugar. "persona" es cualquier objeto con esos 2 campos (un paciente o
  // un acudiente) — nunca se guarda el valor ajustado, solo se calcula al
  // mostrarlo, así que el dato real en la base de datos no cambia.
  function documentoVisible(tenant, persona) {
    var tipo = (persona && persona.tipoDocumento) || "";
    if (esTenantBiomol(tenant) && tipo === "VCI") tipo = "CI";
    return tipo + " " + ((persona && persona.numeroDocumento) || "");
  }

  var SECCIONES = [
    { id: "hematologia", nombre: "Hematología", icono: "droplet", emoji: "🩸" },
    { id: "coagulacion", nombre: "Coagulación / Hemostasia", icono: "activity", emoji: "🧬" },
    { id: "banco", nombre: "Banco de Sangre / Inmunohematología", icono: "shield", emoji: "🛡️" },
    { id: "quimica", nombre: "Química Sanguínea", icono: "flask", emoji: "🧪" },
    { id: "uroanalisis", nombre: "Uroanálisis", icono: "beaker", emoji: "💧" },
    { id: "coprologia", nombre: "Coprología y Parasitología", icono: "leaf", emoji: "🦠" },
    { id: "inmunologia", nombre: "Inmunología y Serología", icono: "shield-check", emoji: "🧫" },
    { id: "microbiologia", nombre: "Microbiología y Bacteriología", icono: "microscope", emoji: "🔬" },
    { id: "hormonas", nombre: "Endocrinología (Hormonas)", icono: "atom", emoji: "⚛️" },
    { id: "marcadores", nombre: "Marcadores Tumorales", icono: "target", emoji: "🎯" },
    { id: "gases", nombre: "Gases Arteriales y Electrolitos", icono: "wind", emoji: "💨" },
    { id: "especiales", nombre: "Química Especial (Segundo Nivel)", icono: "flask-conical", emoji: "⚗️" },
    { id: "pruebasrapidas", nombre: "Pruebas Rápidas / POCT", icono: "zap", emoji: "⚡" },
    { id: "veterinaria", nombre: "Veterinaria", icono: "heart", emoji: "🐾" }
  ];

  /* Tipos de tubo/recipiente para toma de muestra, usados en la captura de
     resultados y en la impresión de stickers para rotular tubos. */
  var TUBOS = {
    edta: { nombre: "Tapa Lila (EDTA)", color: "#7c3aed" },
    citrato: { nombre: "Tapa Celeste (Citrato de Sodio)", color: "#38bdf8" },
    seco: { nombre: "Tapa Roja (Seco / Sin anticoagulante)", color: "#dc2626" },
    gel: { nombre: "Tapa Amarilla (Gel Separador / SST)", color: "#eab308" },
    fluoruro: { nombre: "Tapa Gris (Fluoruro de Sodio)", color: "#9ca3af" },
    heparina: { nombre: "Tapa Verde (Heparina de Litio)", color: "#16a34a" },
    orina: { nombre: "Frasco de Orina", color: "#fbbf24" },
    orina24h: { nombre: "Recipiente de Orina 24 Horas", color: "#f59e0b" },
    heces: { nombre: "Frasco de Coprológico", color: "#92400e" },
    hisopo: { nombre: "Hisopo / Tórula Estéril", color: "#64748b" },
    esputo: { nombre: "Frasco Estéril de Esputo", color: "#475569" },
    hemocultivo: { nombre: "Frasco de Hemocultivo", color: "#0f172a" },
    capilar: { nombre: "Muestra Capilar (Lanceta)", color: "#f472b6" },
    vph: { nombre: "Kit de Toma para VPH (Cepillo + Medio de Transporte)", color: "#db2777" },
    citologia: { nombre: "Kit de Citología en Base Líquida (Papanicolau)", color: "#be185d" },
    urotainer: { nombre: "Urotainer / Frasco Estéril para Urocultivo", color: "#ca8a04" },
    hisopo_viral: { nombre: "Hisopo con Medio de Transporte Viral (VTM)", color: "#0369a1" }
  };

  /* "formula" (opcional, ej. "COLT - HDL - (TGD/5)" para el LDL calculado
     por Friedewald): si se pasa, el parámetro queda marcado como
     calculado — su valor se obtiene automáticamente de otros parámetros
     del catálogo (por su código) en vez de digitarse a mano. Ver
     evaluarFormula() más abajo y su uso en la captura de resultados
     (views-results.js). */
  function num(codigo, nombre, unidad, min, max, refText, formula) {
    var p = { codigo: codigo, nombre: nombre, unidad: unidad, tipo: "numerico", min: min, max: max, refText: refText || (min + " - " + max + " " + unidad) };
    if (formula) { p.calculado = true; p.formula = formula; }
    return p;
  }
  function cual(codigo, nombre, opciones, normal, refText) {
    return { codigo: codigo, nombre: nombre, unidad: "", tipo: "cualitativo", opciones: opciones, normal: normal, refText: refText || ("Normal: " + normal) };
  }
  function desc(codigo, nombre, opciones, refText) {
    return { codigo: codigo, nombre: nombre, unidad: "", tipo: "descriptivo", opciones: opciones, refText: refText || "" };
  }
  /* sugerencias (opcional): activa, sobre el textarea de este parámetro, un
     bloque de selección rápida de un catálogo maestro (ver más abajo,
     ej. "urocultivo" -> germenes más frecuentemente aislados en orina) —
     el bacteriólogo sigue pudiendo escribir libremente, es solo un atajo. */
  function texto(codigo, nombre, refText, sugerencias) {
    return { codigo: codigo, nombre: nombre, unidad: "", tipo: "texto", refText: refText || "", sugerencias: sugerencias || null };
  }
  /* Parámetro tipo "panel": en vez de un único valor, el bacteriólogo elige
     un subconjunto de ítems de un catálogo maestro (antibióticos o
     alérgenos) — distinto en cada caso, según el germen aislado o el panel
     solicitado — y captura un resultado por cada ítem elegido. Ver
     antibioticosEfectivos/alergenosEfectivos y RESULTADOS_ANTIBIOGRAMA/
     claseIgE más abajo. */
  function panel(codigo, nombre, panelTipo, refText) {
    return { codigo: codigo, nombre: nombre, unidad: "", tipo: "panel", panelTipo: panelTipo, refText: refText || "" };
  }

  var EXAMENES = [
    // ---------------- HEMATOLOGÍA ----------------
    {
      id: "HEM-001", seccion: "hematologia", nombre: "Cuadro Hemático (Hemograma IV)", cups: "902210", nivel: 1,
      muestra: "Sangre total EDTA", metodo: "Citometría de flujo / Impedancia", tubo: "edta",
      parametros: [
        num("HB", "Hemoglobina", "g/dL", 12.0, 16.0),
        num("HTO", "Hematocrito", "%", 36, 48),
        // Necesario como base para calcular VCM/HCM/CHCM (ver
        // tenant.calcularIndicesHematimetricos en examenParaPaciente) —
        // antes el cuadro hemático no traía el conteo de eritrocitos en
        // absoluto, así que ese cálculo no tenía de dónde salir.
        num("ERI", "Eritrocitos", "x10⁶/µL", 4.5, 5.9),
        num("LEU", "Leucocitos", "x10³/µL", 4.5, 11.0),
        num("NEUT", "Neutrófilos", "%", 40, 70),
        num("LINF", "Linfocitos", "%", 20, 45),
        num("MONO", "Monocitos", "%", 2, 10),
        num("EOS", "Eosinófilos", "%", 0, 6),
        num("BASO", "Basófilos", "%", 0, 2),
        num("PLT", "Plaquetas", "x10³/µL", 150, 450),
        num("VCM", "VCM", "fL", 80, 100),
        num("HCM", "HCM", "pg", 27, 33),
        num("CHCM", "CHCM", "g/dL", 32, 36),
        num("RDW", "RDW", "%", 11.5, 14.5)
      ]
    },
    { id: "HEM-002", seccion: "hematologia", nombre: "Recuento de Reticulocitos", cups: "902241", nivel: 1, muestra: "Sangre total EDTA", metodo: "Coloración vital", tubo: "edta",
      parametros: [num("RETIC", "Reticulocitos", "%", 0.5, 2.5)] },
    { id: "HEM-003", seccion: "hematologia", nombre: "Velocidad de Sedimentación Globular (VSG)", cups: "903230", nivel: 1, muestra: "Sangre total citrato", metodo: "Westergren", tubo: "citrato",
      parametros: [num("VSG", "VSG 1 hora", "mm/h", 0, 20, "0-20 mm/h (mujer un poco mayor)")] },
    // Extendido morfológico estructurado: en vez de un único campo de
    // texto libre donde el bacteriólogo(a) tenía que redactar todo el
    // hallazgo a mano, cada característica que normalmente se reporta en
    // un extendido de sangre periférica (serie roja, serie blanca y
    // plaquetas) tiene su propio selector — mismo mecanismo de "cual"
    // (cualitativo, con NORMAL/ANORMAL automático) que ya se usa en Grupo
    // Sanguíneo, Coombs, etc., así que se diligencia con un clic en vez de
    // escribir un párrafo, y se sigue pudiendo editar/corregir igual que
    // cualquier otro parámetro. Los hallazgos que pueden coexistir varios
    // a la vez (formas eritrocitarias raras, inclusiones, formas
    // inmaduras) quedan como texto libre porque un solo selector no
    // alcanza a capturar combinaciones.
    { id: "HEM-004", seccion: "hematologia", nombre: "Extendido de Sangre Periférica", cups: "902225", nivel: 1, muestra: "Sangre total EDTA", metodo: "Microscopía óptica", tubo: "edta",
      parametros: [
        cual("MORFO-GEN", "Morfología eritrocitaria", ["Normocítico normocrómico", "Normocítico hipocrómico", "Microcítico hipocrómico", "Microcítico normocrómico", "Macrocítico normocrómico", "Macrocítico hipocrómico", "Anisocitosis marcada (dimorfismo)"], "Normocítico normocrómico"),
        cual("HIPOCROMIA", "Hipocromía", ["Ausente", "+", "++", "+++", "++++"], "Ausente"),
        cual("ANISOCITOSIS", "Anisocitosis", ["Ausente", "+", "++", "+++"], "Ausente"),
        cual("POIQUILOCITOSIS", "Poiquilocitosis", ["Ausente", "+", "++", "+++"], "Ausente"),
        cual("POLICROMASIA", "Policromatofilia", ["Ausente", "+", "++", "+++"], "Ausente"),
        texto("FORMAS-ERITROCITARIAS", "Formas eritrocitarias anormales (esquistocitos, esferocitos, dianocitos, dacriocitos, drepanocitos, equinocitos, ovalocitos, rouleaux…)", "Ninguna"),
        texto("INCLUSIONES-ERITROCITARIAS", "Inclusiones eritrocitarias (punteado basófilo, Howell-Jolly, anillos de Cabot…)", "Ninguna"),
        cual("GRANULACIONES-TOXICAS", "Granulaciones tóxicas (neutrófilos)", ["Ausentes", "+", "++", "+++"], "Ausentes"),
        cual("VACUOLIZACION", "Vacuolización citoplasmática", ["Ausente", "Presente"], "Ausente"),
        cual("DOHLE", "Cuerpos de Döhle", ["Ausentes", "Presentes"], "Ausentes"),
        cual("HIPERSEGMENTACION", "Hipersegmentación neutrofílica", ["Ausente", "Presente"], "Ausente"),
        cual("LINFOCITOS-REACTIVOS", "Linfocitos reactivos/atípicos", ["Ausentes", "Presentes"], "Ausentes"),
        texto("FORMAS-INMADURAS", "Formas inmaduras / blastos (cayados, metamielocitos, mielocitos, promielocitos, blastos…)", "Ninguna"),
        cual("PLAQUETAS-RECUENTO", "Recuento plaquetario estimado", ["Adecuado para el frotis", "Disminuido", "Aumentado"], "Adecuado para el frotis"),
        cual("PLAQUETAS-MORFO", "Morfología plaquetaria", ["Normal", "Macroplaquetas", "Microplaquetas"], "Normal"),
        cual("PLAQUETAS-AGREGADOS", "Agregados plaquetarios", ["Ausentes", "Presentes"], "Ausentes"),
        texto("CONCLUSION", "Impresión diagnóstica / Conclusión", "Sin alteraciones morfológicas relevantes")
      ] },
    { id: "HEM-005", seccion: "hematologia", nombre: "Recuento de Plaquetas (aislado)", cups: "902217", nivel: 1, muestra: "Sangre total EDTA", metodo: "Impedancia", tubo: "edta",
      parametros: [num("PLT", "Plaquetas", "x10³/µL", 150, 450)] },

    // ---------------- COAGULACIÓN ----------------
    { id: "COA-001", seccion: "coagulacion", nombre: "Tiempo de Protrombina (PT/INR)", cups: "903707", nivel: 1, muestra: "Plasma citratado", metodo: "Coagulométrico", tubo: "citrato",
      parametros: [num("PT", "Tiempo de Protrombina", "seg", 10, 14), num("INR", "INR", "", 0.8, 1.2, "0.8 - 1.2")] },
    { id: "COA-002", seccion: "coagulacion", nombre: "Tiempo Parcial de Tromboplastina (PTT)", cups: "903714", nivel: 1, muestra: "Plasma citratado", metodo: "Coagulométrico", tubo: "citrato",
      parametros: [num("PTT", "PTT", "seg", 25, 35)] },
    { id: "COA-003", seccion: "coagulacion", nombre: "Fibrinógeno", cups: "903721", nivel: 2, muestra: "Plasma citratado", metodo: "Clauss", tubo: "citrato",
      parametros: [num("FIB", "Fibrinógeno", "mg/dL", 200, 400)] },
    { id: "COA-004", seccion: "coagulacion", nombre: "Dímero D", cups: "903723", nivel: 2, muestra: "Plasma citratado", metodo: "Inmunoturbidimetría", tubo: "citrato",
      parametros: [num("DIMD", "Dímero D", "ng/mL", 0, 500)] },
    { id: "COA-005", seccion: "coagulacion", nombre: "Tiempo de Trombina", cups: "903725", nivel: 2, muestra: "Plasma citratado", metodo: "Coagulométrico", tubo: "citrato",
      parametros: [num("TT", "Tiempo de Trombina", "seg", 14, 21)] },

    // ---------------- BANCO DE SANGRE ----------------
    { id: "BAN-001", seccion: "banco", nombre: "Grupo Sanguíneo y Factor Rh", cups: "903610", nivel: 1, muestra: "Sangre total EDTA", metodo: "Hemaglutinación", tubo: "edta",
      parametros: [cual("GRUPO", "Grupo ABO", ["O", "A", "B", "AB"], "—", "—"), cual("RH", "Factor Rh", ["Positivo", "Negativo"], "Positivo")] },
    { id: "BAN-002", seccion: "banco", nombre: "Coombs Directo", cups: "903622", nivel: 1, muestra: "Sangre total EDTA", metodo: "Antiglobulina directa", tubo: "edta",
      parametros: [cual("COOMBSD", "Resultado", ["Negativo", "Positivo"], "Negativo")] },
    { id: "BAN-003", seccion: "banco", nombre: "Coombs Indirecto", cups: "903634", nivel: 1, muestra: "Suero", metodo: "Antiglobulina indirecta", tubo: "gel",
      parametros: [cual("COOMBSI", "Resultado", ["Negativo", "Positivo"], "Negativo")] },
    { id: "BAN-004", seccion: "banco", nombre: "Prueba Cruzada (Compatibilidad)", cups: "903640", nivel: 2, muestra: "Sangre total EDTA", metodo: "Hemaglutinación en gel", tubo: "edta",
      parametros: [cual("CRUZADA", "Compatibilidad", ["Compatible", "Incompatible"], "Compatible")] },

    // ---------------- QUÍMICA SANGUÍNEA ----------------
    { id: "QUI-001", seccion: "quimica", nombre: "Glucosa Basal", cups: "903841", nivel: 1, muestra: "Suero (fluoruro de sodio recomendado)", metodo: "Enzimático colorimétrico", tubo: "fluoruro",
      parametros: [num("GLU", "Glucosa", "mg/dL", 70, 100)] },
    { id: "QUI-002", seccion: "quimica", nombre: "Glucosa 2 Horas Postprandial", cups: "903847", nivel: 1, muestra: "Suero (fluoruro de sodio recomendado)", metodo: "Enzimático colorimétrico", tubo: "fluoruro",
      parametros: [num("GLU2H", "Glucosa 2h", "mg/dL", 70, 140)] },
    { id: "QUI-003", seccion: "quimica", nombre: "Hemoglobina Glicosilada (HbA1c)", cups: "903872", nivel: 1, muestra: "Sangre total EDTA", metodo: "HPLC / Turbidimetría", tubo: "edta",
      parametros: [num("HBA1C", "HbA1c", "%", 4.0, 5.6)] },
    { id: "QUI-004", seccion: "quimica", nombre: "Colesterol Total", cups: "903818", nivel: 1, muestra: "Suero", metodo: "Enzimático colorimétrico", tubo: "seco",
      parametros: [num("COLT", "Colesterol Total", "mg/dL", 0, 200)] },
    { id: "QUI-005", seccion: "quimica", nombre: "Colesterol HDL", cups: "903820", nivel: 1, muestra: "Suero", metodo: "Enzimático directo", tubo: "seco",
      parametros: [num("HDL", "HDL", "mg/dL", 40, 60)] },
    { id: "QUI-006", seccion: "quimica", nombre: "Colesterol LDL (calculado)", cups: "903822", nivel: 1, muestra: "Suero", metodo: "Fórmula de Friedewald", tubo: "seco",
      parametros: [num("LDL", "LDL", "mg/dL", 0, 130, null, "COLT - HDL - (TGD/5)")] },
    { id: "QUI-007", seccion: "quimica", nombre: "Triglicéridos", cups: "903824", nivel: 1, muestra: "Suero", metodo: "Enzimático colorimétrico", tubo: "seco",
      parametros: [num("TGD", "Triglicéridos", "mg/dL", 0, 150)] },
    { id: "QUI-008", seccion: "quimica", nombre: "Creatinina", cups: "903895", nivel: 1, muestra: "Suero", metodo: "Jaffé cinético", tubo: "seco",
      parametros: [num("CREA", "Creatinina", "mg/dL", 0.6, 1.3)] },
    { id: "QUI-009", seccion: "quimica", nombre: "Nitrógeno Ureico (BUN)", cups: "903872", nivel: 1, muestra: "Suero", metodo: "Enzimático UV", tubo: "seco",
      parametros: [num("BUN", "BUN", "mg/dL", 7, 20)] },
    { id: "QUI-010", seccion: "quimica", nombre: "Ácido Úrico", cups: "903890", nivel: 1, muestra: "Suero", metodo: "Enzimático colorimétrico", tubo: "seco",
      parametros: [num("AURI", "Ácido Úrico", "mg/dL", 3.5, 7.2)] },
    { id: "QUI-011", seccion: "quimica", nombre: "Bilirrubinas Total y Directa", cups: "903810", nivel: 1, muestra: "Suero", metodo: "Colorimétrico (Jendrassik-Grof)", tubo: "seco",
      parametros: [num("BT", "Bilirrubina Total", "mg/dL", 0.2, 1.2), num("BD", "Bilirrubina Directa", "mg/dL", 0.0, 0.3), num("BI", "Bilirrubina Indirecta", "mg/dL", 0.1, 0.9)] },
    { id: "QUI-012", seccion: "quimica", nombre: "Proteínas Totales y Albúmina", cups: "903833", nivel: 1, muestra: "Suero", metodo: "Biuret / Verde de Bromocresol", tubo: "seco",
      parametros: [num("PT_", "Proteínas Totales", "g/dL", 6.4, 8.3), num("ALB", "Albúmina", "g/dL", 3.5, 5.0), num("GLOB", "Globulinas", "g/dL", 2.0, 3.5, null, "PT_ - ALB")] },
    { id: "QUI-013", seccion: "quimica", nombre: "AST (TGO)", cups: "903840", nivel: 1, muestra: "Suero", metodo: "UV cinético IFCC", tubo: "seco",
      parametros: [num("AST", "AST/TGO", "U/L", 5, 40)] },
    { id: "QUI-014", seccion: "quimica", nombre: "ALT (TGP)", cups: "903835", nivel: 1, muestra: "Suero", metodo: "UV cinético IFCC", tubo: "seco",
      parametros: [num("ALT", "ALT/TGP", "U/L", 5, 41)] },
    { id: "QUI-015", seccion: "quimica", nombre: "Fosfatasa Alcalina", cups: "903849", nivel: 1, muestra: "Suero", metodo: "Cinético colorimétrico", tubo: "seco",
      parametros: [num("FA", "Fosfatasa Alcalina", "U/L", 40, 130)] },
    { id: "QUI-016", seccion: "quimica", nombre: "Gamma Glutamil Transferasa (GGT)", cups: "903850", nivel: 1, muestra: "Suero", metodo: "Cinético colorimétrico", tubo: "seco",
      parametros: [num("GGT", "GGT", "U/L", 8, 61)] },
    { id: "QUI-017", seccion: "quimica", nombre: "Amilasa", cups: "903806", nivel: 2, muestra: "Suero", metodo: "Cinético colorimétrico", tubo: "seco",
      parametros: [num("AMIL", "Amilasa", "U/L", 28, 100)] },
    { id: "QUI-018", seccion: "quimica", nombre: "Lipasa", cups: "903868", nivel: 2, muestra: "Suero", metodo: "Cinético colorimétrico", tubo: "seco",
      parametros: [num("LIP", "Lipasa", "U/L", 13, 60)] },
    { id: "QUI-019", seccion: "quimica", nombre: "Deshidrogenasa Láctica (LDH)", cups: "903869", nivel: 2, muestra: "Suero", metodo: "Cinético UV", tubo: "seco",
      parametros: [num("LDH", "LDH", "U/L", 120, 246)] },
    { id: "QUI-020", seccion: "quimica", nombre: "CPK Total", cups: "903815", nivel: 2, muestra: "Suero", metodo: "Cinético UV", tubo: "seco",
      parametros: [num("CPK", "CPK Total", "U/L", 30, 200)] },
    { id: "QUI-021", seccion: "quimica", nombre: "CPK-MB", cups: "903816", nivel: 2, muestra: "Suero", metodo: "Inmunoinhibición", tubo: "seco",
      parametros: [num("CPKMB", "CPK-MB", "U/L", 0, 25)] },
    { id: "QUI-022", seccion: "quimica", nombre: "Troponina I", cups: "903629", nivel: 2, muestra: "Suero", metodo: "Quimioluminiscencia", tubo: "gel",
      parametros: [num("TROP", "Troponina I", "ng/mL", 0, 0.04)] },
    { id: "QUI-023", seccion: "quimica", nombre: "Calcio Sérico", cups: "903812", nivel: 1, muestra: "Suero", metodo: "Colorimétrico (Arsenazo III)", tubo: "seco",
      parametros: [num("CA", "Calcio", "mg/dL", 8.5, 10.5)] },
    { id: "QUI-024", seccion: "quimica", nombre: "Fósforo Sérico", cups: "903880", nivel: 1, muestra: "Suero", metodo: "Colorimétrico UV", tubo: "seco",
      parametros: [num("P", "Fósforo", "mg/dL", 2.5, 4.5)] },
    { id: "QUI-025", seccion: "quimica", nombre: "Magnesio Sérico", cups: "903874", nivel: 2, muestra: "Suero", metodo: "Colorimétrico", tubo: "seco",
      parametros: [num("MG", "Magnesio", "mg/dL", 1.6, 2.6)] },
    { id: "QUI-026", seccion: "quimica", nombre: "Hierro Sérico", cups: "903860", nivel: 2, muestra: "Suero", metodo: "Colorimétrico Ferrozina", tubo: "seco",
      parametros: [num("FE", "Hierro", "µg/dL", 50, 170)] },
    { id: "QUI-027", seccion: "quimica", nombre: "Ferritina", cups: "904238", nivel: 2, muestra: "Suero", metodo: "Quimioluminiscencia", tubo: "gel",
      parametros: [num("FERR", "Ferritina", "ng/mL", 15, 200)] },
    { id: "QUI-028", seccion: "quimica", nombre: "Colinesterasa Sérica", cups: "903828", nivel: 2, muestra: "Suero", metodo: "Cinético colorimétrico", tubo: "seco",
      parametros: [num("CHE", "Colinesterasa", "U/L", 5300, 12900)] },
    { id: "QUI-029", seccion: "quimica", nombre: "Homocisteína", cups: "903862", nivel: 2, muestra: "Suero", metodo: "Quimioluminiscencia", tubo: "gel",
      parametros: [num("HCY", "Homocisteína", "µmol/L", 5, 15)] },
    { id: "QUI-030", seccion: "quimica", nombre: "Osmolaridad Sérica", cups: "903878", nivel: 2, muestra: "Suero", metodo: "Descenso crioscópico", tubo: "seco",
      parametros: [num("OSM", "Osmolaridad", "mOsm/kg", 275, 295)] },
    { id: "QUI-031", seccion: "quimica", nombre: "Amonio (Amoniaco)", cups: "903807", nivel: 2, muestra: "Plasma EDTA en frío", metodo: "Enzimático UV", tubo: "edta",
      parametros: [num("NH3", "Amonio", "µg/dL", 15, 45)] },
    { id: "QUI-032", seccion: "quimica", nombre: "Transferrina y Capacidad de Fijación de Hierro (TIBC)", cups: "903898", nivel: 2, muestra: "Suero", metodo: "Inmunoturbidimetría", tubo: "seco",
      parametros: [num("TRANSF", "Transferrina", "mg/dL", 200, 360), num("TIBC", "TIBC", "µg/dL", 250, 450)] },
    { id: "QUI-033", seccion: "quimica", nombre: "Haptoglobina", cups: "903863", nivel: 2, muestra: "Suero", metodo: "Inmunoturbidimetría", tubo: "gel",
      parametros: [num("HAPTO", "Haptoglobina", "mg/dL", 30, 200)] },
    { id: "QUI-034", seccion: "quimica", nombre: "Lipoproteína (a)", cups: "903826", nivel: 2, muestra: "Suero", metodo: "Inmunoturbidimetría", tubo: "gel",
      parametros: [num("LPA", "Lipoproteína (a)", "mg/dL", 0, 30)] },
    { id: "QUI-035", seccion: "quimica", nombre: "Apolipoproteínas A1 y B", cups: "903827", nivel: 2, muestra: "Suero", metodo: "Inmunoturbidimetría", tubo: "gel",
      parametros: [num("APOA1", "Apolipoproteína A1", "mg/dL", 110, 205), num("APOB", "Apolipoproteína B", "mg/dL", 55, 130)] },
    { id: "QUI-036", seccion: "quimica", nombre: "Zinc Sérico", cups: "903899", nivel: 2, muestra: "Suero", metodo: "Espectrofotometría de absorción atómica", tubo: "seco",
      parametros: [num("ZN", "Zinc", "µg/dL", 60, 130)] },

    // ---------------- UROANÁLISIS ----------------
    { id: "URO-001", seccion: "uroanalisis", nombre: "Parcial de Orina", cups: "907106", nivel: 1, muestra: "Orina espontánea", metodo: "Físico-químico + sedimento", tubo: "orina",
      parametros: [
        cual("COLOR", "Color", ["Amarillo", "Amarillo claro", "Ámbar", "Rojizo", "Otro"], "Amarillo"),
        cual("ASPECTO", "Aspecto", ["Claro", "Ligeramente turbio", "Turbio"], "Claro"),
        num("DENS", "Densidad", "", 1.005, 1.030),
        num("PH", "pH", "", 5.0, 8.0),
        cual("PROT", "Proteínas", ["Negativo", "Trazas", "1+", "2+", "3+"], "Negativo"),
        cual("GLUO", "Glucosa", ["Negativo", "Trazas", "1+", "2+", "3+"], "Negativo"),
        cual("CET", "Cetonas", ["Negativo", "Trazas", "1+", "2+", "3+"], "Negativo"),
        cual("SANG", "Sangre", ["Negativo", "Trazas", "1+", "2+", "3+"], "Negativo"),
        cual("NIT", "Nitritos", ["Negativo", "Positivo"], "Negativo"),
        num("LEUO", "Leucocitos (sedimento)", "x campo", 0, 5),
        num("HEMO", "Hematíes (sedimento)", "x campo", 0, 3),
        texto("SEDOBS", "Otros hallazgos del sedimento", "Sin hallazgos patológicos")
      ]
    },
    { id: "URO-002", seccion: "uroanalisis", nombre: "Microalbuminuria", cups: "907113", nivel: 2, muestra: "Orina 24h / muestra aislada", metodo: "Inmunoturbidimetría", tubo: "orina",
      parametros: [num("MALB", "Microalbuminuria", "mg/L", 0, 20)] },
    { id: "URO-003", seccion: "uroanalisis", nombre: "Depuración de Creatinina en Orina 24h", cups: "903897", nivel: 2, muestra: "Orina 24 horas", metodo: "Cálculo con creatinina sérica", tubo: "orina24h",
      parametros: [num("DEPCR", "Depuración de Creatinina", "mL/min", 90, 130)] },
    { id: "URO-004", seccion: "uroanalisis", nombre: "Proteinuria de 24 Horas", cups: "907114", nivel: 2, muestra: "Orina 24 horas", metodo: "Colorimétrico (Rojo de Pirogalol)", tubo: "orina24h",
      parametros: [num("PROT24", "Proteínas en Orina 24h", "mg/24h", 0, 150)] },
    { id: "URO-005", seccion: "uroanalisis", nombre: "Relación Proteína/Creatinina en Orina", cups: "907116", nivel: 2, muestra: "Orina espontánea", metodo: "Cálculo", tubo: "orina",
      parametros: [num("PROTCREA", "Relación Proteína/Creatinina", "mg/g", 0, 150)] },

    // ---------------- COPROLOGÍA Y PARASITOLOGÍA ----------------
    { id: "COP-001", seccion: "coprologia", nombre: "Coprológico (Examen General de Heces)", cups: "907205", nivel: 1, muestra: "Materia fecal", metodo: "Macroscópico / microscópico", tubo: "heces",
      parametros: [
        desc("COLOR", "Color", ["Amarillo", "Amarillo Verdoso", "Café", "Verde", "Negro", "Otro"]),
        desc("CONSIST", "Consistencia", ["Formada", "Blanda", "Pastosa / Semiformada", "Semilíquida", "Líquida"]),
        cual("MOCO", "Moco", ["Ausente", "Presente"], "Ausente"),
        cual("SANGREF", "Sangre", ["Ausente", "Presente"], "Ausente"),
        cual("RESTAL", "Restos Alimenticios", ["Ausentes", "Presentes"], "Ausentes"),
        cual("LEUF", "Leucocitos", ["Ausentes", "Escasos (1-3 x campo)", "Moderados (4-10 x campo)", "Abundantes (>10 x campo)"], "Ausentes"),
        cual("HEMF", "Hematíes", ["Ausentes", "Escasos (1-3 x campo)", "Moderados (4-10 x campo)", "Abundantes (>10 x campo)"], "Ausentes"),
        cual("LEVAF", "Levaduras", ["Ausentes", "Escasas", "Abundantes"], "Ausentes"),
        panel("PARASITOS", "Parásitos y Elementos Parasitarios", "parasito", "Se reporta por cruces (+ a ++++) según la cantidad de formas parasitarias observadas por campo, o \"Negativo\" si no se observa ninguna.")
      ]
    },
    { id: "COP-002", seccion: "coprologia", nombre: "Sangre Oculta en Heces", cups: "907211", nivel: 1, muestra: "Materia fecal", metodo: "Inmunocromatografía", tubo: "heces",
      parametros: [cual("SOH", "Resultado", ["Negativo", "Positivo"], "Negativo")] },
    { id: "COP-003", seccion: "coprologia", nombre: "Coproparasitológico Seriado (x3)", cups: "907212", nivel: 1, muestra: "Materia fecal (3 muestras)", metodo: "Concentración + directo", tubo: "heces",
      parametros: [panel("PARASITOS", "Parásitos y Elementos Parasitarios", "parasito", "Se reporta por cruces (+ a ++++) según la cantidad de formas parasitarias observadas por campo, o \"Negativo\" si no se observa ninguna.")] },
    { id: "COP-004", seccion: "coprologia", nombre: "Test de Graham (Escobillado Perianal)", cups: "907214", nivel: 1, muestra: "Escobillado perianal", metodo: "Microscopía directa", tubo: "hisopo",
      parametros: [cual("GRAHAM", "Huevos de Enterobius vermicularis", ["No se observan", "Se observan"], "No se observan")] },
    { id: "COP-005", seccion: "coprologia", nombre: "Grasas en Materia Fecal (Esteatocrito)", cups: "907216", nivel: 2, muestra: "Materia fecal", metodo: "Esteatocrito ácido", tubo: "heces",
      parametros: [num("ESTEAT", "Esteatocrito", "%", 0, 3)] },
    { id: "COP-006", seccion: "coprologia", nombre: "Rotavirus / Adenovirus en Heces (Prueba Rápida)", cups: "907218", nivel: 1, muestra: "Materia fecal", metodo: "Inmunocromatografía", tubo: "heces",
      parametros: [cual("ROTAADENO", "Resultado", ["Negativo", "Positivo"], "Negativo")] },
    { id: "COP-007", seccion: "coprologia", nombre: "Antígeno de Helicobacter Pylori en Heces", cups: "907219", nivel: 2, muestra: "Materia fecal", metodo: "Inmunocromatografía / ELISA", tubo: "heces",
      parametros: [cual("HPYLAG", "Resultado", ["Negativo", "Positivo"], "Negativo")] },

    // ---------------- INMUNOLOGÍA Y SEROLOGÍA ----------------
    { id: "INM-001", seccion: "inmunologia", nombre: "VDRL / RPR", cups: "906909", nivel: 1, muestra: "Suero", metodo: "Floculación", tubo: "gel",
      parametros: [cual("VDRL", "Resultado", ["No Reactivo", "Reactivo"], "No Reactivo")] },
    { id: "INM-002", seccion: "inmunologia", nombre: "Prueba Treponémica (FTA-ABS/TPHA)", cups: "906915", nivel: 2, muestra: "Suero", metodo: "Inmunofluorescencia / Hemaglutinación", tubo: "gel",
      parametros: [cual("TREPO", "Resultado", ["No Reactivo", "Reactivo"], "No Reactivo")] },
    { id: "INM-003", seccion: "inmunologia", nombre: "Prueba Rápida VIH", cups: "906965", nivel: 1, muestra: "Suero / sangre total", metodo: "Inmunocromatografía", tubo: "gel",
      parametros: [cual("VIH", "Resultado", ["No Reactivo", "Reactivo"], "No Reactivo")] },
    { id: "INM-004", seccion: "inmunologia", nombre: "Antígeno de Superficie Hepatitis B (HBsAg)", cups: "906038", nivel: 1, muestra: "Suero", metodo: "Inmunocromatografía / ELISA", tubo: "gel",
      parametros: [cual("HBSAG", "Resultado", ["No Reactivo", "Reactivo"], "No Reactivo")] },
    { id: "INM-005", seccion: "inmunologia", nombre: "Anticuerpos Anti-VHC (Hepatitis C)", cups: "906042", nivel: 2, muestra: "Suero", metodo: "ELISA / Inmunocromatografía", tubo: "gel",
      parametros: [cual("VHC", "Resultado", ["No Reactivo", "Reactivo"], "No Reactivo")] },
    { id: "INM-006", seccion: "inmunologia", nombre: "Prueba de Embarazo en Sangre (BHCG cualitativa)", cups: "903942", nivel: 1, muestra: "Suero", metodo: "Inmunocromatografía", tubo: "gel",
      parametros: [cual("BHCGQ", "Resultado", ["Negativo", "Positivo"], "Negativo")] },
    { id: "INM-007", seccion: "inmunologia", nombre: "BHCG Cuantitativa", cups: "903944", nivel: 2, muestra: "Suero", metodo: "Quimioluminiscencia", tubo: "gel",
      parametros: [num("BHCG", "BHCG", "mUI/mL", 0, 5)] },
    { id: "INM-008", seccion: "inmunologia", nombre: "Proteína C Reactiva (PCR)", cups: "906030", nivel: 1, muestra: "Suero", metodo: "Turbidimetría", tubo: "gel",
      parametros: [num("PCR", "PCR", "mg/L", 0, 10)] },
    { id: "INM-009", seccion: "inmunologia", nombre: "Antiestreptolisinas O (ASTO)", cups: "906010", nivel: 1, muestra: "Suero", metodo: "Turbidimetría / Látex", tubo: "gel",
      parametros: [num("ASTO", "ASTO", "UI/mL", 0, 200)] },
    { id: "INM-010", seccion: "inmunologia", nombre: "Factor Reumatoide", cups: "906027", nivel: 1, muestra: "Suero", metodo: "Turbidimetría / Látex", tubo: "gel",
      parametros: [num("FR", "Factor Reumatoide", "UI/mL", 0, 14)] },
    { id: "INM-011", seccion: "inmunologia", nombre: "Anticuerpos Antinucleares (ANA)", cups: "906104", nivel: 2, muestra: "Suero", metodo: "Inmunofluorescencia indirecta", tubo: "gel",
      parametros: [cual("ANA", "Resultado", ["Negativo", "Positivo"], "Negativo")] },
    { id: "INM-012", seccion: "inmunologia", nombre: "Reacciones Febriles (Widal)", cups: "906909", nivel: 1, muestra: "Suero", metodo: "Aglutinación en placa", tubo: "gel",
      parametros: [texto("WIDAL", "Títulos", "No reactivo / Títulos < 1:80")] },
    { id: "INM-013", seccion: "inmunologia", nombre: "Anticuerpos Totales Anti-VHA (Hepatitis A)", cups: "906040", nivel: 2, muestra: "Suero", metodo: "ELISA / Quimioluminiscencia", tubo: "gel",
      parametros: [cual("VHA", "Resultado", ["No Reactivo", "Reactivo"], "No Reactivo")] },
    { id: "INM-014", seccion: "inmunologia", nombre: "Anticuerpos de Superficie Anti-HBs", cups: "906039", nivel: 1, muestra: "Suero", metodo: "Quimioluminiscencia", tubo: "gel",
      parametros: [num("ANTIHBS", "Anti-HBs", "mUI/mL", 10, 1000, "≥10 mUI/mL: Inmunidad protectora")] },
    { id: "INM-015", seccion: "inmunologia", nombre: "Anticuerpo Core Anti-HBc Total", cups: "906041", nivel: 2, muestra: "Suero", metodo: "Quimioluminiscencia", tubo: "gel",
      parametros: [cual("ANTIHBC", "Resultado", ["No Reactivo", "Reactivo"], "No Reactivo")] },
    { id: "INM-016", seccion: "inmunologia", nombre: "IgG / IgM Toxoplasma gondii", cups: "906120", nivel: 2, muestra: "Suero", metodo: "Quimioluminiscencia", tubo: "gel",
      parametros: [cual("TOXOIGG", "Toxoplasma IgG", ["No Reactivo", "Reactivo"], "No Reactivo"), cual("TOXOIGM", "Toxoplasma IgM", ["No Reactivo", "Reactivo"], "No Reactivo")] },
    { id: "INM-017", seccion: "inmunologia", nombre: "IgG / IgM Rubéola", cups: "906130", nivel: 2, muestra: "Suero", metodo: "Quimioluminiscencia", tubo: "gel",
      parametros: [cual("RUBIGG", "Rubéola IgG", ["No Reactivo", "Reactivo"], "No Reactivo"), cual("RUBIGM", "Rubéola IgM", ["No Reactivo", "Reactivo"], "No Reactivo")] },
    { id: "INM-018", seccion: "inmunologia", nombre: "IgG / IgM Citomegalovirus (CMV)", cups: "906135", nivel: 2, muestra: "Suero", metodo: "Quimioluminiscencia", tubo: "gel",
      parametros: [cual("CMVIGG", "CMV IgG", ["No Reactivo", "Reactivo"], "No Reactivo"), cual("CMVIGM", "CMV IgM", ["No Reactivo", "Reactivo"], "No Reactivo")] },
    { id: "INM-019", seccion: "inmunologia", nombre: "Dengue: Antígeno NS1 + IgG/IgM", cups: "906700", nivel: 1, muestra: "Suero", metodo: "Inmunocromatografía", tubo: "gel",
      parametros: [cual("DENNS1", "Antígeno NS1", ["Negativo", "Positivo"], "Negativo"), cual("DENIGM", "Dengue IgM", ["No Reactivo", "Reactivo"], "No Reactivo"), cual("DENIGG", "Dengue IgG", ["No Reactivo", "Reactivo"], "No Reactivo")] },
    { id: "INM-020", seccion: "inmunologia", nombre: "Chikungunya IgM", cups: "906705", nivel: 2, muestra: "Suero", metodo: "ELISA / Inmunocromatografía", tubo: "gel",
      parametros: [cual("CHIKIGM", "Resultado", ["No Reactivo", "Reactivo"], "No Reactivo")] },
    { id: "INM-021", seccion: "inmunologia", nombre: "Zika IgM", cups: "906710", nivel: 2, muestra: "Suero", metodo: "ELISA / Inmunocromatografía", tubo: "gel",
      parametros: [cual("ZIKAIGM", "Resultado", ["No Reactivo", "Reactivo"], "No Reactivo")] },
    { id: "INM-022", seccion: "inmunologia", nombre: "IgG / IgM Chagas (Trypanosoma cruzi)", cups: "906715", nivel: 1, muestra: "Suero", metodo: "ELISA / Inmunocromatografía", tubo: "gel",
      parametros: [cual("CHAGIGG", "Chagas IgG", ["No Reactivo", "Reactivo"], "No Reactivo"), cual("CHAGIGM", "Chagas IgM", ["No Reactivo", "Reactivo"], "No Reactivo")] },
    { id: "INM-023", seccion: "inmunologia", nombre: "Anti-CCP (Péptido Citrulinado)", cups: "906108", nivel: 2, muestra: "Suero", metodo: "Quimioluminiscencia", tubo: "gel",
      parametros: [num("CCP", "Anti-CCP", "U/mL", 0, 20)] },
    { id: "INM-024", seccion: "inmunologia", nombre: "Complemento C3 y C4", cups: "906150", nivel: 2, muestra: "Suero", metodo: "Inmunoturbidimetría", tubo: "gel",
      parametros: [num("C3", "Complemento C3", "mg/dL", 90, 180), num("C4", "Complemento C4", "mg/dL", 10, 40)] },
    { id: "INM-025", seccion: "inmunologia", nombre: "Inmunoglobulinas G, A, M", cups: "906155", nivel: 2, muestra: "Suero", metodo: "Inmunoturbidimetría", tubo: "gel",
      parametros: [num("IGG", "IgG", "mg/dL", 700, 1600), num("IGA", "IgA", "mg/dL", 70, 400), num("IGM", "IgM", "mg/dL", 40, 230)] },
    { id: "INM-026", seccion: "inmunologia", nombre: "IgE Total", cups: "906160", nivel: 2, muestra: "Suero", metodo: "Quimioluminiscencia", tubo: "gel",
      parametros: [num("IGE", "IgE Total", "UI/mL", 0, 100)] },
    { id: "INM-028", seccion: "inmunologia", nombre: "Panel de Alergia — IgE Específica (Alérgenos)", cups: "906165", nivel: 2, muestra: "Suero", metodo: "Inmunoensayo Cuantitativo IgE Específica (ImmunoCAP / Polycheck)", tubo: "gel",
      parametros: [panel("ALERG", "Panel de Alérgenos", "alergia", "Clase 0 (Negativo) a Clase 6 (Título extremadamente alto) según concentración de IgE")] },
    { id: "INM-027", seccion: "inmunologia", nombre: "Anticuerpos Anti-DNA de Doble Cadena (Anti-dsDNA)", cups: "906112", nivel: 2, muestra: "Suero", metodo: "Quimioluminiscencia / ELISA", tubo: "gel",
      parametros: [num("DSDNA", "Anti-dsDNA", "UI/mL", 0, 30)] },

    // ---------------- MICROBIOLOGÍA Y BACTERIOLOGÍA ----------------
    { id: "MIC-001", seccion: "microbiologia", nombre: "Urocultivo y Antibiograma", cups: "907310", nivel: 1, muestra: "Orina limpia / sondaje", metodo: "Cultivo en agar CLED + antibiograma", tubo: "orina",
      parametros: [texto("UROCULT", "Recuento y germen aislado", "< 10.000 UFC/mL — Sin crecimiento significativo", "urocultivo"), panel("ATB", "Antibiograma", "antibiograma", "Sensible / Intermedio / Resistente según CLSI vigente")] },
    { id: "MIC-002", seccion: "microbiologia", nombre: "Coprocultivo", cups: "907320", nivel: 2, muestra: "Materia fecal", metodo: "Cultivo selectivo (SS, XLD, Mac Conkey)", tubo: "heces",
      parametros: [texto("COPROCULT", "Germen aislado", "Flora habitual, no se aíslan patógenos", "coprocultivo"), panel("ATB_COPRO", "Antibiograma", "antibiograma", "Sensible / Intermedio / Resistente según CLSI vigente")] },
    { id: "MIC-003", seccion: "microbiologia", nombre: "Cultivo de Secreción Vaginal", cups: "907330", nivel: 1, muestra: "Secreción vaginal", metodo: "Cultivo + Gram", tubo: "hisopo",
      parametros: [texto("SVAG", "Resultado", "Flora vaginal habitual", "vaginal"), panel("ATB_VAG", "Antibiograma", "antibiograma", "Sensible / Intermedio / Resistente según CLSI vigente")] },
    { id: "MIC-004", seccion: "microbiologia", nombre: "Cultivo de Secreción Faríngea", cups: "907335", nivel: 1, muestra: "Hisopado faríngeo", metodo: "Cultivo en agar sangre", tubo: "hisopo",
      parametros: [texto("SFAR", "Resultado", "Flora faríngea habitual", "faringeo"), panel("ATB_FAR", "Antibiograma", "antibiograma", "Sensible / Intermedio / Resistente según CLSI vigente")] },
    { id: "MIC-005", seccion: "microbiologia", nombre: "Coloración de Gram", cups: "907110", nivel: 1, muestra: "Según origen", metodo: "Microscopía directa", tubo: "hisopo",
      parametros: [texto("GRAM", "Descripción", "Sin microorganismos observados")] },
    { id: "MIC-006", seccion: "microbiologia", nombre: "KOH (Hongos y Levaduras)", cups: "907115", nivel: 1, muestra: "Escama / secreción", metodo: "Microscopía directa con KOH", tubo: "hisopo",
      parametros: [cual("KOH", "Resultado", ["Negativo", "Positivo"], "Negativo")] },
    { id: "MIC-007", seccion: "microbiologia", nombre: "Baciloscopia (BK) Directa", cups: "907360", nivel: 1, muestra: "Esputo", metodo: "Ziehl-Neelsen", tubo: "esputo",
      parametros: [cual("BK", "Bacilos ácido alcohol resistentes", ["No se observan (0)", "1-9 BAAR (Positivo +)", "10-99 BAAR (Positivo ++)", ">99 BAAR (Positivo +++)"], "No se observan (0)")] },
    { id: "MIC-008", seccion: "microbiologia", nombre: "Hemocultivo (Aerobio/Anaerobio)", cups: "907340", nivel: 2, muestra: "Sangre venosa", metodo: "Sistema automatizado + subcultivo", tubo: "hemocultivo",
      parametros: [texto("HEMOC", "Resultado", "Negativo a las 5-7 días de incubación", "hemocultivo"), panel("ATB_HEMO", "Antibiograma", "antibiograma", "Sensible / Intermedio / Resistente según CLSI vigente")] },
    { id: "MIC-009", seccion: "microbiologia", nombre: "Cultivo de Esputo", cups: "907345", nivel: 2, muestra: "Esputo", metodo: "Cultivo en agar sangre/chocolate", tubo: "esputo",
      parametros: [texto("ESPUC", "Germen aislado", "Flora respiratoria habitual", "respiratorio"), panel("ATB_ESPU", "Antibiograma", "antibiograma", "Sensible / Intermedio / Resistente según CLSI vigente")] },
    { id: "MIC-010", seccion: "microbiologia", nombre: "Antígeno Estreptococo Grupo A (Prueba Rápida Faríngea)", cups: "907337", nivel: 1, muestra: "Hisopado faríngeo", metodo: "Inmunocromatografía", tubo: "hisopo",
      parametros: [cual("STREPA", "Resultado", ["Negativo", "Positivo"], "Negativo")] },
    { id: "MIC-011", seccion: "microbiologia", nombre: "Cultivo de Punta de Catéter", cups: "907350", nivel: 2, muestra: "Punta de catéter estéril", metodo: "Técnica de Maki (rodado en placa)", tubo: "hisopo",
      parametros: [texto("CATCULT", "Resultado", "< 15 UFC — No significativo", "piel_heridas"), panel("ATB_CAT", "Antibiograma", "antibiograma", "Sensible / Intermedio / Resistente según CLSI vigente")] },
    { id: "MIC-012", seccion: "microbiologia", nombre: "Cultivo y Frotis de Secreción Ótica", cups: "907338", nivel: 1, muestra: "Hisopado ótico", metodo: "Cultivo + Gram", tubo: "hisopo",
      parametros: [texto("OTICO", "Resultado", "Flora habitual del conducto", "otico"), panel("ATB_OTI", "Antibiograma", "antibiograma", "Sensible / Intermedio / Resistente según CLSI vigente")] },
    { id: "MIC-013", seccion: "microbiologia", nombre: "Micológico Directo y Cultivo (Piel/Uñas/Cabello)", cups: "907365", nivel: 1, muestra: "Escamas / uña / cabello", metodo: "KOH + Cultivo en Sabouraud", tubo: "hisopo",
      parametros: [texto("MICOL", "Resultado", "No se observan estructuras fúngicas")] },
    { id: "MIC-014", seccion: "microbiologia", nombre: "Gota Gruesa y Extendido de Malaria", cups: "907370", nivel: 1, muestra: "Sangre total EDTA", metodo: "Microscopía (Coloración de Giemsa)", tubo: "edta",
      parametros: [cual("MALARIA", "Resultado", ["No se observan hemoparásitos", "Se observan hemoparásitos"], "No se observan hemoparásitos")] },
    // Un solo examen con las DOS técnicas que casi siempre se piden juntas
    // para flujo vaginal (así lo reportan la mayoría de laboratorios en
    // Colombia: un reporte, dos secciones) — evita que el bacteriólogo
    // tenga que diligenciar dos exámenes sueltos y que el paciente reciba
    // dos informes separados para una sola muestra. Los campos van
    // agrupados por técnica, en el mismo orden en que se observan al
    // microscopio: primero el Examen en Fresco (motilidad/Trichomonas,
    // células clave, levaduras — se pierden si se demora el montaje, por
    // eso siempre se mira primero), después la Coloración de Gram (flora
    // bacteriana, Nugent simplificado). Los campos semicuantitativos
    // (Escasos/Moderados/Abundantes) usan desc() en vez de cual() porque
    // ahí NO hay un único valor "normal" — depende del hallazgo combinado,
    // no de cada campo por separado (por eso la interpretación global va
    // aparte, en FV_INTERP).
    { id: "MIC-015", seccion: "microbiologia", nombre: "Frotis de Flujo Vaginal (Fresco y Gram)", cups: "907118", nivel: 1, muestra: "Secreción vaginal", metodo: "Microscopía directa (fresco) + Coloración de Gram", tubo: "hisopo",
      parametros: [
        num("FV_LEUFRES", "Leucocitos (Examen en Fresco)", "x campo", 0, 10),
        num("FV_HEMFRES", "Hematíes (Examen en Fresco)", "x campo", 0, 3),
        desc("FV_EPITFRES", "Células Epiteliales (Examen en Fresco)", ["Escasas", "Moderadas", "Abundantes"]),
        desc("FV_FLORAFRES", "Flora Bacteriana (Examen en Fresco)", ["Escasa", "Moderada", "Abundante"]),
        cual("FV_TRICH", "Trichomonas vaginalis", ["Negativo", "Positivo"], "Negativo"),
        cual("FV_LEVAFRES", "Levaduras y/o Pseudohifas (Examen en Fresco)", ["Negativo", "Positivo"], "Negativo"),
        cual("FV_CLAVEFRES", "Células Clave / Guía (Examen en Fresco)", ["Negativo", "Positivo"], "Negativo"),
        texto("FV_OBSFRES", "Observaciones del Examen en Fresco", "Sin otros hallazgos"),
        desc("FV_LACTO", "Bacilos Gram Positivos (Lactobacilos)", ["Abundantes", "Moderados", "Escasos", "Ausentes"]),
        desc("FV_COCOSPOS", "Cocos Gram Positivos", ["Ausentes", "Escasos", "Moderados", "Abundantes"]),
        desc("FV_BACLNEG", "Bacilos Gram Negativos", ["Ausentes", "Escasos", "Moderados", "Abundantes"]),
        cual("FV_DIPLO", "Diplococos Gram Negativos Intracelulares (sugestivos de N. gonorrhoeae)", ["Negativo", "Positivo"], "Negativo"),
        cual("FV_LEVAGRAM", "Levaduras y/o Pseudohifas (Gram)", ["Negativo", "Positivo"], "Negativo"),
        cual("FV_CLAVEGRAM", "Células Clave / Guía (Gram)", ["Negativo", "Positivo"], "Negativo"),
        num("FV_LEUGRAM", "Leucocitos (Gram)", "x campo", 0, 10),
        cual("FV_INTERP", "Interpretación de Flora Vaginal", ["Flora normal (Lactobacilos predominantes)", "Flora intermedia", "Vaginosis bacteriana"], "Flora normal (Lactobacilos predominantes)"),
        texto("FV_OBSGRAM", "Observaciones de la Coloración de Gram", "Sin otros hallazgos")
      ]
    },

    // ---------------- ENDOCRINOLOGÍA / HORMONAS ----------------
    { id: "HOR-001", seccion: "hormonas", nombre: "Hormona Estimulante de Tiroides (TSH)", cups: "904125", nivel: 1, muestra: "Suero", metodo: "Quimioluminiscencia", tubo: "gel",
      parametros: [num("TSH", "TSH", "µUI/mL", 0.4, 4.5)] },
    { id: "HOR-002", seccion: "hormonas", nombre: "T4 Libre", cups: "904132", nivel: 1, muestra: "Suero", metodo: "Quimioluminiscencia", tubo: "gel",
      parametros: [num("T4L", "T4 Libre", "ng/dL", 0.8, 1.8)] },
    { id: "HOR-003", seccion: "hormonas", nombre: "T3 Total", cups: "904129", nivel: 2, muestra: "Suero", metodo: "Quimioluminiscencia", tubo: "gel",
      parametros: [num("T3", "T3 Total", "ng/dL", 80, 200)] },
    { id: "HOR-004", seccion: "hormonas", nombre: "Prolactina", cups: "904147", nivel: 2, muestra: "Suero", metodo: "Quimioluminiscencia", tubo: "gel",
      parametros: [num("PRL", "Prolactina", "ng/mL", 4.0, 23.0)] },
    { id: "HOR-005", seccion: "hormonas", nombre: "Hormona Folículo Estimulante (FSH)", cups: "904138", nivel: 2, muestra: "Suero", metodo: "Quimioluminiscencia", tubo: "gel",
      parametros: [num("FSH", "FSH", "mUI/mL", 1.5, 12.4)] },
    { id: "HOR-006", seccion: "hormonas", nombre: "Hormona Luteinizante (LH)", cups: "904141", nivel: 2, muestra: "Suero", metodo: "Quimioluminiscencia", tubo: "gel",
      parametros: [num("LH", "LH", "mUI/mL", 1.7, 8.6)] },
    { id: "HOR-007", seccion: "hormonas", nombre: "Estradiol", cups: "904135", nivel: 2, muestra: "Suero", metodo: "Quimioluminiscencia", tubo: "gel",
      parametros: [num("E2", "Estradiol", "pg/mL", 12.5, 166)] },
    { id: "HOR-008", seccion: "hormonas", nombre: "Progesterona", cups: "904144", nivel: 2, muestra: "Suero", metodo: "Quimioluminiscencia", tubo: "gel",
      parametros: [num("PROG", "Progesterona", "ng/mL", 0.2, 25)] },
    { id: "HOR-009", seccion: "hormonas", nombre: "Testosterona Total", cups: "904150", nivel: 2, muestra: "Suero", metodo: "Quimioluminiscencia", tubo: "gel",
      parametros: [num("TESTO", "Testosterona Total", "ng/dL", 280, 1100, "280 - 1100 ng/dL (hombre adulto)")] },
    { id: "HOR-010", seccion: "hormonas", nombre: "Cortisol Basal (8 AM)", cups: "904120", nivel: 2, muestra: "Suero", metodo: "Quimioluminiscencia", tubo: "gel",
      parametros: [num("CORT", "Cortisol", "µg/dL", 5, 25)] },
    { id: "HOR-011", seccion: "hormonas", nombre: "Insulina Basal", cups: "904139", nivel: 2, muestra: "Suero", metodo: "Quimioluminiscencia", tubo: "gel",
      parametros: [num("INSU", "Insulina", "µU/mL", 2.6, 24.9)] },
    { id: "HOR-012", seccion: "hormonas", nombre: "Hormona Antimülleriana (AMH)", cups: "904170", nivel: 2, muestra: "Suero", metodo: "Quimioluminiscencia", tubo: "gel",
      parametros: [num("AMH", "AMH", "ng/mL", 1.0, 4.0)] },
    { id: "HOR-013", seccion: "hormonas", nombre: "17-OH Progesterona", cups: "904145", nivel: 2, muestra: "Suero", metodo: "Quimioluminiscencia", tubo: "gel",
      parametros: [num("OHPROG", "17-OH Progesterona", "ng/mL", 0.1, 1.0)] },
    { id: "HOR-014", seccion: "hormonas", nombre: "Péptido C", cups: "904142", nivel: 2, muestra: "Suero", metodo: "Quimioluminiscencia", tubo: "gel",
      parametros: [num("PEPC", "Péptido C", "ng/mL", 0.9, 4.0)] },
    { id: "HOR-015", seccion: "hormonas", nombre: "Aldosterona", cups: "904118", nivel: 2, muestra: "Suero", metodo: "Quimioluminiscencia", tubo: "gel",
      parametros: [num("ALDO", "Aldosterona", "ng/dL", 4, 31)] },
    { id: "HOR-016", seccion: "hormonas", nombre: "Renina Activa", cups: "904148", nivel: 2, muestra: "Plasma EDTA", metodo: "Quimioluminiscencia", tubo: "edta",
      parametros: [num("RENINA", "Renina Activa", "ng/mL/h", 0.5, 4.0)] },
    { id: "HOR-017", seccion: "hormonas", nombre: "Somatomedina C (IGF-1)", cups: "904137", nivel: 2, muestra: "Suero", metodo: "Quimioluminiscencia", tubo: "gel",
      parametros: [num("IGF1", "IGF-1", "ng/mL", 90, 360)] },
    { id: "HOR-018", seccion: "hormonas", nombre: "Hormona de Crecimiento (GH)", cups: "904136", nivel: 2, muestra: "Suero", metodo: "Quimioluminiscencia", tubo: "gel",
      parametros: [num("GH", "Hormona de Crecimiento", "ng/mL", 0, 5)] },
    { id: "HOR-019", seccion: "hormonas", nombre: "DHEA-S (Sulfato de Dehidroepiandrosterona)", cups: "904131", nivel: 2, muestra: "Suero", metodo: "Quimioluminiscencia", tubo: "gel",
      parametros: [num("DHEAS", "DHEA-S", "µg/dL", 35, 430)] },
    { id: "HOR-020", seccion: "hormonas", nombre: "Androstenediona", cups: "904119", nivel: 2, muestra: "Suero", metodo: "Quimioluminiscencia", tubo: "gel",
      parametros: [num("ANDRO", "Androstenediona", "ng/mL", 0.3, 3.3)] },

    // ---------------- MARCADORES TUMORALES ----------------
    { id: "MAR-001", seccion: "marcadores", nombre: "Antígeno Prostático Específico Total (PSA)", cups: "902551", nivel: 2, muestra: "Suero", metodo: "Quimioluminiscencia", tubo: "gel",
      parametros: [num("PSA", "PSA Total", "ng/mL", 0, 4.0)] },
    { id: "MAR-002", seccion: "marcadores", nombre: "PSA Libre", cups: "902552", nivel: 2, muestra: "Suero", metodo: "Quimioluminiscencia", tubo: "gel",
      parametros: [num("PSAL", "PSA Libre", "ng/mL", 0, 0.93)] },
    { id: "MAR-003", seccion: "marcadores", nombre: "CA 125", cups: "902560", nivel: 2, muestra: "Suero", metodo: "Quimioluminiscencia", tubo: "gel",
      parametros: [num("CA125", "CA 125", "U/mL", 0, 35)] },
    { id: "MAR-004", seccion: "marcadores", nombre: "CA 19-9", cups: "902563", nivel: 2, muestra: "Suero", metodo: "Quimioluminiscencia", tubo: "gel",
      parametros: [num("CA199", "CA 19-9", "U/mL", 0, 37)] },
    { id: "MAR-005", seccion: "marcadores", nombre: "CA 15-3", cups: "902566", nivel: 2, muestra: "Suero", metodo: "Quimioluminiscencia", tubo: "gel",
      parametros: [num("CA153", "CA 15-3", "U/mL", 0, 31.3)] },
    { id: "MAR-006", seccion: "marcadores", nombre: "Antígeno Carcinoembrionario (CEA)", cups: "902557", nivel: 2, muestra: "Suero", metodo: "Quimioluminiscencia", tubo: "gel",
      parametros: [num("CEA", "CEA", "ng/mL", 0, 5.0)] },
    { id: "MAR-007", seccion: "marcadores", nombre: "Alfafetoproteína (AFP)", cups: "902554", nivel: 2, muestra: "Suero", metodo: "Quimioluminiscencia", tubo: "gel",
      parametros: [num("AFP", "AFP", "ng/mL", 0, 10)] },
    { id: "MAR-008", seccion: "marcadores", nombre: "HE4 (Proteína del Epidídimo Humano 4)", cups: "902570", nivel: 2, muestra: "Suero", metodo: "Quimioluminiscencia", tubo: "gel",
      parametros: [num("HE4", "HE4", "pmol/L", 0, 70)] },
    { id: "MAR-009", seccion: "marcadores", nombre: "CA 72-4", cups: "902568", nivel: 2, muestra: "Suero", metodo: "Quimioluminiscencia", tubo: "gel",
      parametros: [num("CA724", "CA 72-4", "U/mL", 0, 6.9)] },
    { id: "MAR-010", seccion: "marcadores", nombre: "Beta 2 Microglobulina", cups: "902572", nivel: 2, muestra: "Suero", metodo: "Quimioluminiscencia", tubo: "gel",
      parametros: [num("B2M", "Beta 2 Microglobulina", "mg/L", 0.8, 2.2)] },

    // ---------------- GASES Y ELECTROLITOS ----------------
    { id: "GAS-001", seccion: "gases", nombre: "Gases Arteriales", cups: "903910", nivel: 2, muestra: "Sangre arterial heparinizada", metodo: "Electrodo ion-selectivo", tubo: "heparina",
      parametros: [
        num("PH_", "pH", "", 7.35, 7.45),
        num("PCO2", "pCO2", "mmHg", 35, 45),
        num("PO2", "pO2", "mmHg", 80, 100),
        num("HCO3", "HCO3⁻", "mEq/L", 22, 26),
        num("SATO2", "Saturación O2", "%", 95, 100)
      ]
    },
    { id: "GAS-002", seccion: "gases", nombre: "Electrolitos (Na, K, Cl)", cups: "903875", nivel: 1, muestra: "Suero", metodo: "Electrodo ion-selectivo", tubo: "seco",
      parametros: [num("NA", "Sodio", "mEq/L", 135, 145), num("K", "Potasio", "mEq/L", 3.5, 5.1), num("CL", "Cloro", "mEq/L", 98, 107)] },
    { id: "GAS-003", seccion: "gases", nombre: "Lactato", cups: "903870", nivel: 2, muestra: "Sangre arterial / venosa", metodo: "Enzimático", tubo: "heparina",
      parametros: [num("LACT", "Lactato", "mmol/L", 0.5, 2.2)] },

    // ---------------- QUÍMICA ESPECIAL (2° NIVEL) ----------------
    { id: "ESP-001", seccion: "especiales", nombre: "Vitamina B12", cups: "903790", nivel: 2, muestra: "Suero", metodo: "Quimioluminiscencia", tubo: "gel",
      parametros: [num("B12", "Vitamina B12", "pg/mL", 200, 900)] },
    { id: "ESP-002", seccion: "especiales", nombre: "Ácido Fólico", cups: "903792", nivel: 2, muestra: "Suero", metodo: "Quimioluminiscencia", tubo: "gel",
      parametros: [num("FOLI", "Ácido Fólico", "ng/mL", 3.1, 20.5)] },
    { id: "ESP-003", seccion: "especiales", nombre: "Vitamina D (25-OH)", cups: "903795", nivel: 2, muestra: "Suero", metodo: "Quimioluminiscencia", tubo: "gel",
      parametros: [num("VITD", "25-OH Vitamina D", "ng/mL", 30, 100)] },
    { id: "ESP-004", seccion: "especiales", nombre: "Paratohormona (PTH)", cups: "904160", nivel: 2, muestra: "Suero/Plasma EDTA", metodo: "Quimioluminiscencia", tubo: "edta",
      parametros: [num("PTH", "PTH Intacta", "pg/mL", 15, 65)] },
    { id: "ESP-005", seccion: "especiales", nombre: "Anticuerpos Anti-TPO", cups: "904128", nivel: 2, muestra: "Suero", metodo: "Quimioluminiscencia", tubo: "gel",
      parametros: [num("TPO", "Anti-TPO", "UI/mL", 0, 34)] },
    { id: "ESP-006", seccion: "especiales", nombre: "Electroforesis de Proteínas", cups: "903834", nivel: 2, muestra: "Suero", metodo: "Electroforesis capilar", tubo: "seco",
      parametros: [texto("EFP", "Bandas e interpretación", "Patrón electroforético sin alteraciones")] },
    { id: "ESP-007", seccion: "especiales", nombre: "Procalcitonina", cups: "903870", nivel: 2, muestra: "Suero", metodo: "Quimioluminiscencia", tubo: "gel",
      parametros: [num("PCT", "Procalcitonina", "ng/mL", 0, 0.05)] },
    { id: "ESP-008", seccion: "especiales", nombre: "Ceruloplasmina", cups: "903838", nivel: 2, muestra: "Suero", metodo: "Inmunoturbidimetría", tubo: "gel",
      parametros: [num("CERULO", "Ceruloplasmina", "mg/dL", 20, 60)] },
    { id: "ESP-009", seccion: "especiales", nombre: "Alfa-1 Antitripsina", cups: "903839", nivel: 2, muestra: "Suero", metodo: "Inmunoturbidimetría", tubo: "gel",
      parametros: [num("A1AT", "Alfa-1 Antitripsina", "mg/dL", 90, 200)] },
    { id: "ESP-010", seccion: "especiales", nombre: "Cobre Sérico", cups: "903843", nivel: 2, muestra: "Suero", metodo: "Espectrofotometría de absorción atómica", tubo: "seco",
      parametros: [num("CU", "Cobre", "µg/dL", 70, 140)] },
    { id: "ESP-011", seccion: "especiales", nombre: "Péptido Natriurético NT-proBNP", cups: "903632", nivel: 2, muestra: "Suero", metodo: "Quimioluminiscencia", tubo: "gel",
      parametros: [num("NTPROBNP", "NT-proBNP", "pg/mL", 0, 125)] },

    // ---------------- PRUEBAS RÁPIDAS / POCT ----------------
    { id: "POC-001", seccion: "pruebasrapidas", nombre: "Prueba Rápida de Embarazo en Orina", cups: "903941", nivel: 1, muestra: "Orina", metodo: "Inmunocromatografía", tubo: "orina",
      parametros: [cual("BHCGO", "Resultado", ["Negativo", "Positivo"], "Negativo")] },
    { id: "POC-002", seccion: "pruebasrapidas", nombre: "Glucometría Capilar", cups: "903842", nivel: 1, muestra: "Sangre capilar", metodo: "Tira reactiva / glucómetro", tubo: "capilar",
      parametros: [num("GLUCAP", "Glucosa capilar", "mg/dL", 70, 100)] },
    { id: "POC-003", seccion: "pruebasrapidas", nombre: "Prueba Rápida COVID-19 (Antígeno)", cups: "906980", nivel: 1, muestra: "Hisopado nasofaríngeo", metodo: "Inmunocromatografía", tubo: "hisopo",
      parametros: [cual("COVAG", "Resultado", ["No detectado", "Detectado"], "No detectado")] },
    { id: "POC-004", seccion: "pruebasrapidas", nombre: "Prueba Rápida Dual VIH/Sífilis", cups: "906966", nivel: 1, muestra: "Sangre total", metodo: "Inmunocromatografía", tubo: "capilar",
      parametros: [cual("DUAL_VIH", "VIH", ["No Reactivo", "Reactivo"], "No Reactivo"), cual("DUAL_SIF", "Sífilis", ["No Reactivo", "Reactivo"], "No Reactivo")] },
    { id: "POC-005", seccion: "pruebasrapidas", nombre: "Prueba Rápida de Malaria", cups: "907371", nivel: 1, muestra: "Sangre capilar", metodo: "Inmunocromatografía", tubo: "capilar",
      parametros: [cual("MALRAP", "Resultado", ["Negativo", "Positivo"], "Negativo")] },
    { id: "POC-006", seccion: "pruebasrapidas", nombre: "Prueba Rápida Dengue NS1/IgG/IgM", cups: "906701", nivel: 1, muestra: "Sangre capilar", metodo: "Inmunocromatografía", tubo: "capilar",
      parametros: [cual("DENRAP", "Resultado", ["Negativo", "Positivo"], "Negativo")] },
    { id: "POC-007", seccion: "pruebasrapidas", nombre: "Cetonas en Sangre Capilar", cups: "903844", nivel: 1, muestra: "Sangre capilar", metodo: "Tira reactiva", tubo: "capilar",
      parametros: [num("CETCAP", "Cetonas Capilares", "mmol/L", 0, 0.6)] },
    { id: "POC-008", seccion: "pruebasrapidas", nombre: "Hemoglobina Capilar (POCT)", cups: "902212", nivel: 1, muestra: "Sangre capilar", metodo: "Hemoglobinómetro portátil", tubo: "capilar",
      parametros: [num("HBCAP", "Hemoglobina Capilar", "g/dL", 12.0, 16.0)] }
  ];

  var TIPOS_DOCUMENTO = {
    CO: [
      { v: "CC", t: "Cédula de Ciudadanía" },
      { v: "TI", t: "Tarjeta de Identidad" },
      { v: "RC", t: "Registro Civil" },
      { v: "CE", t: "Cédula de Extranjería" },
      { v: "PA", t: "Pasaporte" },
      { v: "PEP", t: "Permiso Especial de Permanencia" },
      { v: "PPT", t: "Permiso por Protección Temporal" },
      { v: "MSI", t: "Menor Sin Identificación" },
      { v: "ASO", t: "Adulto Sin Identificación" },
      { v: "CD", t: "Carné Diplomático" },
      { v: "SC", t: "Salvoconducto" }
    ],
    VE: [
      { v: "VCI", t: "Cédula de Identidad (V)" },
      { v: "ECI", t: "Cédula de Identidad (E - Extranjero)" },
      { v: "PA", t: "Pasaporte" },
      { v: "RIF", t: "RIF" },
      // Pensado para un paciente MENOR de edad: a diferencia de una Cédula,
      // su número casi nunca se conoce de memoria al momento de tomar la
      // muestra (y muchos niños todavía no tienen una) — con este tipo
      // elegido, el Número de Documento deja de ser obligatorio (ver
      // actualizarRequeridoDocumento en views-dashboard-patients.js). Solo
      // aplica a Venezuela; el resto de países sigue sin este tipo.
      { v: "DI", t: "Documento de Identidad (Menor)" }
    ],
    EC: [
      { v: "CI", t: "Cédula de Identidad" },
      { v: "PA", t: "Pasaporte" },
      { v: "RUC", t: "RUC" }
    ],
    MX: [
      { v: "CURP", t: "CURP" },
      { v: "INE", t: "INE / IFE" },
      { v: "PA", t: "Pasaporte" },
      { v: "ACTA", t: "Acta de Nacimiento (menores)" }
    ]
  };

  var TIPOS_AFILIACION = {
    CO: ["Contributivo", "Subsidiado", "Vinculado", "Particular", "Medicina Prepagada", "Póliza / Seguro Privado", "SOAT", "ARL", "Otro"],
    VE: ["Seguro Privado", "IVSS", "Particular", "Otro"],
    EC: ["IESS", "ISSFA", "ISSPOL", "Seguro Privado", "Particular", "Otro"],
    MX: ["IMSS", "ISSSTE", "INSABI / Seguro Popular", "Seguro Privado", "Particular", "Otro"]
  };

  // Etiqueta de la división administrativa de primer nivel (departamento/
  // estado/provincia) y de segundo nivel (municipio/cantón), según el país
  // del paciente — para que el formulario de registro use el nombre correcto
  // en cada uno de los 4 países que maneja BIOsoft, en vez de un genérico
  // "Departamento" que no aplica igual en todos lados.
  var DIVISION_ADMINISTRATIVA_LABEL = { CO: "Departamento", VE: "Estado", EC: "Provincia", MX: "Estado" };
  var SUBDIVISION_LABEL = { CO: "Municipio", VE: "Municipio", EC: "Cantón", MX: "Municipio" };

  // Departamentos/estados/provincias con sus principales municipios/
  // cantones (capital + ciudades más grandes) — NO es el listado completo
  // de cada país (Colombia sola tiene cerca de 1.100 municipios, México
  // cerca de 2.500), así que el formulario de registro del paciente
  // siempre deja una opción "Otro municipio (escribir)" para cualquiera
  // que no aparezca aquí. El objetivo es agilizar el registro para la
  // gran mayoría de pacientes con una lista corta y confiable, no
  // reemplazar una división político-administrativa oficial completa.
  var DEPARTAMENTOS_MUNICIPIOS = {
    CO: {
      "Bogotá D.C.": ["Bogotá D.C."],
      "Amazonas": ["Leticia", "Puerto Nariño"],
      "Antioquia": ["Medellín", "Bello", "Itagüí", "Envigado", "Apartadó", "Turbo", "Rionegro", "Sabaneta", "Caucasia"],
      "Arauca": ["Arauca", "Saravena", "Tame"],
      "Atlántico": ["Barranquilla", "Soledad", "Malambo", "Sabanalarga", "Puerto Colombia"],
      "Bolívar": ["Cartagena", "Magangué", "Turbaco", "El Carmen de Bolívar"],
      "Boyacá": ["Tunja", "Duitama", "Sogamoso", "Chiquinquirá"],
      "Caldas": ["Manizales", "La Dorada", "Chinchiná", "Villamaría"],
      "Caquetá": ["Florencia", "San Vicente del Caguán"],
      "Casanare": ["Yopal", "Aguazul", "Villanueva"],
      "Cauca": ["Popayán", "Santander de Quilichao", "Puerto Tejada"],
      "Cesar": ["Valledupar", "Aguachica", "Codazzi"],
      "Chocó": ["Quibdó", "Istmina"],
      "Córdoba": ["Montería", "Cereté", "Lorica", "Sahagún"],
      "Cundinamarca": ["Soacha", "Zipaquirá", "Facatativá", "Chía", "Girardot", "Fusagasugá", "Mosquera", "Madrid"],
      "Guainía": ["Inírida"],
      "Guaviare": ["San José del Guaviare"],
      "Huila": ["Neiva", "Pitalito", "Garzón"],
      "La Guajira": ["Riohacha", "Maicao", "Uribia"],
      "Magdalena": ["Santa Marta", "Ciénaga", "Fundación"],
      "Meta": ["Villavicencio", "Acacías", "Granada"],
      "Nariño": ["Pasto", "Tumaco", "Ipiales"],
      "Norte de Santander": ["Cúcuta", "Villa del Rosario", "Ocaña", "Pamplona"],
      "Putumayo": ["Mocoa", "Puerto Asís"],
      "Quindío": ["Armenia", "Calarcá", "Montenegro"],
      "Risaralda": ["Pereira", "Dosquebradas", "Santa Rosa de Cabal"],
      "San Andrés y Providencia": ["San Andrés", "Providencia"],
      "Santander": ["Bucaramanga", "Floridablanca", "Girón", "Piedecuesta", "Barrancabermeja"],
      "Sucre": ["Sincelejo", "Corozal"],
      "Tolima": ["Ibagué", "Espinal", "Melgar"],
      "Valle del Cauca": ["Cali", "Palmira", "Buenaventura", "Tuluá", "Cartago", "Buga", "Yumbo"],
      "Vaupés": ["Mitú"],
      "Vichada": ["Puerto Carreño"]
    },
    VE: {
      "Distrito Capital": ["Caracas"],
      "Amazonas": ["Puerto Ayacucho"],
      "Anzoátegui": ["Barcelona", "Puerto La Cruz", "El Tigre"],
      "Apure": ["San Fernando de Apure"],
      "Aragua": ["Maracay", "Turmero", "La Victoria"],
      "Barinas": ["Barinas"],
      "Bolívar": ["Ciudad Bolívar", "Ciudad Guayana", "Puerto Ordaz"],
      "Carabobo": ["Valencia", "Puerto Cabello", "Guacara"],
      "Cojedes": ["San Carlos"],
      "Delta Amacuro": ["Tucupita"],
      "Falcón": ["Coro", "Punto Fijo"],
      "Guárico": ["San Juan de los Morros", "Calabozo"],
      "La Guaira": ["La Guaira", "Maiquetía"],
      "Lara": ["Barquisimeto", "Carora"],
      "Mérida": ["Mérida", "El Vigía"],
      "Miranda": ["Los Teques", "Guarenas", "Guatire", "Petare"],
      "Monagas": ["Maturín"],
      "Nueva Esparta": ["La Asunción", "Porlamar"],
      "Portuguesa": ["Guanare", "Acarigua"],
      "Sucre": ["Cumaná", "Carúpano"],
      "Táchira": ["San Cristóbal", "Táriba"],
      "Trujillo": ["Trujillo", "Valera"],
      "Yaracuy": ["San Felipe"],
      "Zulia": ["Maracaibo", "Cabimas", "Ciudad Ojeda"]
    },
    EC: {
      "Azuay": ["Cuenca", "Gualaceo"],
      "Bolívar": ["Guaranda"],
      "Cañar": ["Azogues"],
      "Carchi": ["Tulcán"],
      "Chimborazo": ["Riobamba"],
      "Cotopaxi": ["Latacunga"],
      "El Oro": ["Machala", "Pasaje", "Santa Rosa"],
      "Esmeraldas": ["Esmeraldas"],
      "Galápagos": ["Puerto Baquerizo Moreno"],
      "Guayas": ["Guayaquil", "Durán", "Milagro", "Samborondón"],
      "Imbabura": ["Ibarra", "Otavalo"],
      "Loja": ["Loja"],
      "Los Ríos": ["Babahoyo", "Quevedo"],
      "Manabí": ["Portoviejo", "Manta", "Chone"],
      "Morona Santiago": ["Macas"],
      "Napo": ["Tena"],
      "Orellana": ["Puerto Francisco de Orellana"],
      "Pastaza": ["Puyo"],
      "Pichincha": ["Quito", "Sangolquí", "Cayambe"],
      "Santa Elena": ["Santa Elena", "La Libertad"],
      "Santo Domingo de los Tsáchilas": ["Santo Domingo"],
      "Sucumbíos": ["Nueva Loja (Lago Agrio)"],
      "Tungurahua": ["Ambato"],
      "Zamora Chinchipe": ["Zamora"]
    },
    MX: {
      "Ciudad de México": ["Ciudad de México"],
      "Aguascalientes": ["Aguascalientes"],
      "Baja California": ["Tijuana", "Mexicali", "Ensenada"],
      "Baja California Sur": ["La Paz", "Los Cabos"],
      "Campeche": ["Campeche", "Ciudad del Carmen"],
      "Chiapas": ["Tuxtla Gutiérrez", "Tapachula", "San Cristóbal de las Casas"],
      "Chihuahua": ["Chihuahua", "Ciudad Juárez"],
      "Coahuila": ["Saltillo", "Torreón", "Monclova"],
      "Colima": ["Colima", "Manzanillo"],
      "Durango": ["Durango", "Gómez Palacio"],
      "Estado de México": ["Toluca", "Ecatepec", "Naucalpan", "Nezahualcóyotl", "Tlalnepantla"],
      "Guanajuato": ["León", "Guanajuato", "Irapuato", "Celaya"],
      "Guerrero": ["Chilpancingo", "Acapulco"],
      "Hidalgo": ["Pachuca"],
      "Jalisco": ["Guadalajara", "Zapopan", "Puerto Vallarta"],
      "Michoacán": ["Morelia", "Uruapan"],
      "Morelos": ["Cuernavaca"],
      "Nayarit": ["Tepic"],
      "Nuevo León": ["Monterrey", "San Nicolás de los Garza", "Guadalupe"],
      "Oaxaca": ["Oaxaca de Juárez"],
      "Puebla": ["Puebla", "Tehuacán"],
      "Querétaro": ["Querétaro"],
      "Quintana Roo": ["Cancún", "Chetumal", "Playa del Carmen"],
      "San Luis Potosí": ["San Luis Potosí"],
      "Sinaloa": ["Culiacán", "Mazatlán"],
      "Sonora": ["Hermosillo", "Ciudad Obregón"],
      "Tabasco": ["Villahermosa"],
      "Tamaulipas": ["Reynosa", "Matamoros", "Tampico", "Nuevo Laredo"],
      "Tlaxcala": ["Tlaxcala"],
      "Veracruz": ["Veracruz", "Xalapa", "Coatzacoalcos"],
      "Yucatán": ["Mérida", "Valladolid"],
      "Zacatecas": ["Zacatecas"]
    }
  };

  // Las 20 localidades oficiales de Bogotá D.C. — cuando el paciente vive en
  // Bogotá, se pide la localidad en vez (o además) del municipio, porque
  // Bogotá es un único municipio/distrito y la localidad es el nivel que de
  // verdad sirve para georreferenciar al paciente dentro de la ciudad.
  var LOCALIDADES_BOGOTA = [
    "Usaquén", "Chapinero", "Santa Fe", "San Cristóbal", "Usme", "Tunjuelito", "Bosa", "Kennedy",
    "Fontibón", "Engativá", "Suba", "Barrios Unidos", "Teusaquillo", "Los Mártires", "Antonio Nariño",
    "Puente Aranda", "La Candelaria", "Rafael Uribe Uribe", "Ciudad Bolívar", "Sumapaz"
  ];

  var EPS_COLOMBIA = [
    "Nueva EPS", "EPS Sura", "Sanitas", "Compensar", "Famisanar", "Salud Total",
    "Coosalud", "Mutual Ser", "Comfenalco Valle", "Aliansalud", "Capital Salud",
    "Emssanar", "Asmet Salud", "Savia Salud", "Comfaoriente", "Particular", "Otra / No aplica"
  ];

  var PROCEDENCIAS = ["Ambulatorio", "Hospitalizado", "Urgencias", "Consulta Externa", "Domiciliario"];
  var PRIORIDADES = ["Rutina", "Urgente"];

  // La Resolución 3100 de 2019 (códigos CUPS) es una norma exclusivamente
  // colombiana — mencionarla en el catálogo de un laboratorio de
  // Venezuela/Ecuador no aporta nada y puede confundir. Por eso esto ahora
  // es una función que recibe el país, no un texto fijo.
  function catalogoDisclaimer(pais) {
    if (pais === "CO") return "Catálogo de referencia: los códigos CUPS mostrados son una guía general. Verifícalos y actualízalos según la Resolución 3100 de 2019 (y sus actualizaciones) y tu manual tarifario antes de facturar.";
    return "Catálogo de referencia: los códigos y valores mostrados son una guía general. Verifícalos y actualízalos según tu manual tarifario antes de facturar.";
  }

  // -------------------------------------------------------------------
  // RIPS (Registro Individual de Prestación de Servicios de Salud) — SOLO
  // COLOMBIA. Tablas de referencia para armar el RIPS en formato JSON de la
  // Resolución 2275 de 2023 de MinSalud. Los códigos aquí son la mejor
  // referencia disponible al momento de construir esto, pero MinSalud
  // actualiza el Anexo Técnico periódicamente: SIEMPRE verifica los códigos
  // vigentes en el Anexo Técnico oficial antes de transmitir un RIPS real.
  // BIOsoft arma la estructura y los datos; la validación final y la
  // asignación del CUV (Código Único de Validación) las hace la plataforma
  // de MinSalud al recibir el archivo, no BIOsoft.
  // -------------------------------------------------------------------
  var RIPS_DISCLAIMER = "El RIPS generado por BIOsoft sigue la estructura JSON de la Resolución 2275 de 2023. Verifica los códigos (tipo de usuario, vía de ingreso, finalidad, etc.) contra el Anexo Técnico vigente de MinSalud antes de transmitir, y súbelo a la plataforma oficial para que te asigne el CUV — BIOsoft no transmite ni valida el RIPS ante MinSalud.";

  // Nuestro tipo de documento interno (ver TIPOS_DOCUMENTO.CO) → código RIPS oficial.
  var RIPS_TIPO_DOC = { CC: "CC", TI: "TI", RC: "RC", CE: "CE", PA: "PA", PEP: "PE", PPT: "PT", MSI: "MS", ASO: "AS", CD: "CD", SC: "SC" };
  function ripsTipoDocumento(tipoDocumentoLocal) {
    return RIPS_TIPO_DOC[tipoDocumentoLocal] || tipoDocumentoLocal;
  }

  // Nuestro tipo de afiliación (ver TIPOS_AFILIACION.CO) → código de tipo de
  // usuario RIPS (2 dígitos). Mapeo de mejor esfuerzo — confirmar contra el
  // Anexo Técnico vigente, MinSalud ha cambiado esta tabla varias veces.
  var RIPS_TIPO_USUARIO = {
    "Contributivo": "01", "Subsidiado": "02", "Vinculado": "03", "Particular": "04",
    "Medicina Prepagada": "05", "Póliza / Seguro Privado": "06", "SOAT": "07", "ARL": "08", "Otro": "10"
  };
  function ripsTipoUsuario(tipoAfiliacion) {
    return RIPS_TIPO_USUARIO[tipoAfiliacion] || "10";
  }

  // Nuestra "Procedencia" de la orden → vía de ingreso RIPS.
  var RIPS_VIA_INGRESO = { "Urgencias": "01", "Ambulatorio": "02", "Consulta Externa": "02", "Hospitalizado": "03", "Domiciliario": "04" };
  function ripsViaIngreso(procedencia) {
    return RIPS_VIA_INGRESO[procedencia] || "02";
  }

  var RIPS_ZONA_RESIDENCIAL = [{ v: "U", t: "Urbana" }, { v: "R", t: "Rural" }];

  // Municipios más comunes (código DANE de 5 dígitos) para agilizar el
  // registro del paciente. No es el listado completo de los ~1.100
  // municipios de Colombia — el laboratorio puede escribir cualquier otro
  // código DANE directamente si el municipio no aparece aquí.
  var MUNICIPIOS_DANE_COMUNES = [
    { cod: "11001", nombre: "Bogotá D.C." }, { cod: "05001", nombre: "Medellín" }, { cod: "76001", nombre: "Cali" },
    { cod: "08001", nombre: "Barranquilla" }, { cod: "13001", nombre: "Cartagena" }, { cod: "68001", nombre: "Bucaramanga" },
    { cod: "54001", nombre: "Cúcuta" }, { cod: "66001", nombre: "Pereira" }, { cod: "73001", nombre: "Ibagué" },
    { cod: "17001", nombre: "Manizales" }, { cod: "41001", nombre: "Neiva" }, { cod: "52001", nombre: "Pasto" },
    { cod: "23001", nombre: "Montería" }, { cod: "20001", nombre: "Valledupar" }, { cod: "70001", nombre: "Sincelejo" },
    { cod: "63001", nombre: "Armenia" }, { cod: "27001", nombre: "Quibdó" }, { cod: "19001", nombre: "Popayán" },
    { cod: "50001", nombre: "Villavicencio" }, { cod: "44001", nombre: "Riohacha" }, { cod: "47001", nombre: "Santa Marta" },
    { cod: "54874", nombre: "Villa del Rosario (N. de S.)" }, { cod: "76520", nombre: "Palmira" }, { cod: "05360", nombre: "Itagüí" },
    { cod: "25754", nombre: "Soacha" }, { cod: "08758", nombre: "Soledad" }
  ];

  // Finalidad de la tecnología en salud — para un laboratorio clínico casi
  // siempre es "Diagnóstico" (15). Se deja como tabla por si el laboratorio
  // necesita reportar tamizaje u otro caso particular.
  var RIPS_FINALIDAD_TECNOLOGIA = [
    { v: "15", t: "Diagnóstico" }, { v: "16", t: "Tamizaje / Detección temprana" }, { v: "01", t: "Promoción de la salud" }
  ];

  // Proveedores tecnológicos de facturación electrónica más usados en
  // Colombia, habilitados/autorizados por la DIAN, para que cada laboratorio
  // seleccione el suyo (cada cliente de BIOsoft puede tener uno distinto).
  // Esta lista es informativa: BIOsoft no está afiliado ni recibe comisión
  // de ninguno, y no integra automáticamente con ellos todavía — queda el
  // dato guardado, listo para cuando se conecte la integración por API.
  var PROVEEDORES_FACTURACION_CO = [
    { id: "alegra", nombre: "Alegra", url: "https://www.alegra.com" },
    { id: "siigo", nombre: "Siigo", url: "https://www.siigo.com" },
    { id: "factus", nombre: "Factus (ADN Software)", url: "https://factus.com.co" },
    { id: "world_office", nombre: "World Office", url: "https://www.worldoffice.com.co" },
    { id: "nubox", nombre: "Nubox", url: "https://www.nubox.com/co" },
    { id: "arus", nombre: "ARUS", url: "https://www.arus.com.co" },
    { id: "the_factory_hka", nombre: "The Factory HKA", url: "https://thefactoryhka.com.co" },
    { id: "softpymes", nombre: "Softpymes", url: "https://www.softpymes.com.co" },
    { id: "facturador_dian", nombre: "Facturador Gratuito de la DIAN", url: "https://catalogo-vfe.dian.gov.co" },
    { id: "otro", nombre: "Otro proveedor", url: "" },
    { id: "ninguno", nombre: "Aún no tengo proveedor", url: "" }
  ];

  // Lo mismo que arriba, para laboratorios en Ecuador — proveedores
  // tecnológicos autorizados por el SRI para emitir comprobantes
  // electrónicos. Igual de informativa: BIOsoft no está afiliado ni
  // integra automáticamente con ninguno todavía.
  var PROVEEDORES_FACTURACION_EC = [
    { id: "contifico", nombre: "Contífico", url: "https://www.contifico.com" },
    { id: "nubox_ec", nombre: "Nubox Ecuador", url: "https://www.nubox.com/ec" },
    { id: "defactura", nombre: "Defactura", url: "https://www.defactura.com" },
    { id: "facturero", nombre: "Facturero.ec", url: "https://www.facturero.ec" },
    { id: "sri_gratuito", nombre: "Facturación gratuita del SRI", url: "https://www.sri.gob.ec" },
    { id: "otro", nombre: "Otro proveedor", url: "" },
    { id: "ninguno", nombre: "Aún no tengo proveedor", url: "" }
  ];

  /* Catálogo ÚNICO de permisos adicionales por pantalla — un Administrador
     puede otorgarle cualquiera de estos, uno por uno, a CUALQUIER usuario
     que no sea ya Administrador (Bacteriólogo(a)/Bioanalista, Recepción/
     Auxiliar/Asistente, o Cajero(a)), sin importar el menú reducido que
     tenga por defecto su rol — útil en laboratorios pequeños donde la
     misma persona hace de todo. Cada permiso queda guardado en
     usuario.permisosExtra (arreglo de estos "route") y se puede agregar o
     quitar en cualquier momento editando al usuario, sin tocarle el resto
     de su acceso. "usuarios", "config", "auditoria", "catalogo" y
     "medicos" NUNCA aparecen aquí a propósito: manejar otros usuarios, la
     configuración del laboratorio, la trazabilidad y el catálogo de
     valores de referencia se quedan exclusivos del Administrador, sin
     importar los permisos extra que se marquen.

     Validar/firmar un resultado sigue siendo SIEMPRE exclusivo de
     Administrador y Bacteriólogo(a)/Bioanalista, sin excepción, sin
     importar qué permisos extra tenga cualquier otro usuario (ver
     views-results.js -> puedeValidar y firestore.rules -> esRecepcion()):
     un permiso extra de "Resultados" solo deja VER la bandeja y capturar
     en borrador/preliminar, nunca validar. Pacientes, Órdenes y Resultados
     (borrador/preliminar) ya son parte del acceso BASE de Recepción/
     Auxiliar/Asistente (ver router.js -> NAV y ALLOWED_ROUTES) — no hace
     falta marcarlos aquí para ese rol en particular, aunque sí aparecen
     disponibles para Bacteriólogo(a)/Bioanalista y Cajero(a). */
  var PERMISOS_EXTRA_DISPONIBLES = [
    { route: "pacientes", label: "Pacientes", icon: "users" },
    { route: "ordenes", label: "Órdenes de Laboratorio", icon: "clipboard" },
    { route: "resultados", label: "Resultados (bandeja, solo borrador/preliminar)", navLabel: "Resultados", icon: "flask" },
    { route: "hojas-trabajo", label: "Hojas de Trabajo", icon: "printer" },
    { route: "reportes", label: "Reportes y Envíos", icon: "send" },
    { route: "caja", label: "Caja (abrir, mover y cerrar turno)", navLabel: "Caja", icon: "wallet" },
    { route: "productividad", label: "Productividad Mensual", icon: "activity" },
    { route: "calidad", label: "Control de Calidad", icon: "shield" },
    { route: "cotizador", label: "Cotizaciones", icon: "file" },
    { route: "marketing", label: "Marketing Digital", icon: "trending" },
    { route: "inventario", label: "Inventario y Reactivos", icon: "layers" },
    { route: "facturacion", label: "Facturación y RIPS", icon: "file", soloCO: true },
    { route: "contabilidad", label: "Módulo Contable", icon: "file-text", requiereModuloContable: true }
  ];

  /* Tamaños de etiqueta térmica más comunes en laboratorios de la región,
     para el selector rápido al agregar un "Perfil de Impresora" (ver
     "Impresoras y Tamaños de Etiqueta" en Configuración) — el laboratorio
     igual puede escribir cualquier medida personalizada si la suya no está
     en la lista. El tamaño "Sticker BIOsoft estándar" es el que el sistema
     usaba antes de que esto fuera configurable, así nadie pierde su diseño
     actual al actualizar. */

  /* Lo opuesto a PERMISOS_EXTRA_DISPONIBLES: rutas que SÍ son parte del
     acceso base de un rol (por eso no aparecen en absoluto como "permiso
     extra" para ofrecer), pero que el Administrador puede optar por
     QUITARLE puntualmente a un usuario en particular, por rol — ej. un
     laboratorio que no quiere que todo su personal de Recepción/Auxiliar/
     Asistente gestione campañas de Marketing Digital, sin tener que
     tocarle el resto de su acceso normal (pacientes, órdenes, resultados,
     hojas de trabajo y reportes nunca son restringibles — son el acceso
     operativo mínimo de ese rol). Se guarda en usuario.permisosRestringidos
     (arreglo de estos "route") y, igual que los permisos extra, se puede
     agregar o quitar en cualquier momento editando al usuario. */
  var PERMISOS_BASE_RESTRINGIBLES = {
    recepcion: [{ route: "marketing", label: "Marketing Digital", icon: "trending" }]
  };
  var TAMANOS_ETIQUETA_SUGERIDOS = [
    { nombre: "5,5 x 1,9 cm", anchoMm: 55, altoMm: 19 },
    { nombre: "5,7 x 1,9 cm (rollo térmico típico, ej. Xprinter)", anchoMm: 57, altoMm: 19 },
    { nombre: "4 x 2 cm", anchoMm: 40, altoMm: 20 },
    { nombre: "5 x 2,5 cm", anchoMm: 50, altoMm: 25 },
    { nombre: "5 x 3 cm", anchoMm: 50, altoMm: 30 },
    { nombre: "Sticker BIOsoft estándar (9 x 3,8 cm)", anchoMm: 90, altoMm: 38 },
    { nombre: "6 x 4 cm", anchoMm: 60, altoMm: 40 },
    { nombre: "10 x 5 cm (etiqueta grande)", anchoMm: 100, altoMm: 50 }
  ];
  /* Solo como referencia/sugerencia al nombrar un perfil — BIOsoft imprime
     generando un PDF al tamaño exacto de la etiqueta y dejando que el
     navegador lo mande a cualquier impresora ya instalada en el sistema
     operativo (no habla directo con el hardware), así que en la práctica
     funciona con cualquier marca que tenga su driver instalado en Windows. */
  var IMPRESORAS_ETIQUETA_SUGERIDAS = ["Xprinter (térmica USB)", "Xprinter XP-420B", "Zebra GK420d / ZD220", "TSC TE244 / TTP-244", "Godex G500", "Brother QL-800 / QL-820NWB", "Honeywell PC42t", "Datamax M-Class Mark II (DMX-M-4206)"];

  function seccionNombre(id, tenant) {
    var s = SECCIONES.filter(function (x) { return x.id === id; })[0];
    if (s) return s.nombre;
    var propia = tenant && tenant.seccionesPersonalizadas ? tenant.seccionesPersonalizadas.filter(function (x) { return x.id === id; })[0] : null;
    return propia ? propia.nombre : id;
  }

  /* Un laboratorio puede crear sus propias categorías/secciones además de
     las que ya trae BIOsoft (Hematología, Química Sanguínea, etc.), para
     agrupar exámenes que no encajan en ninguna de las existentes. Quedan
     unificadas con las demás: aparecen en el mismo selector, se pueden
     asignar a usuarios y se ordenan igual en órdenes, resultados e informes. */
  function seccionesEfectivas(tenant) {
    return tenant && tenant.seccionesPersonalizadas && tenant.seccionesPersonalizadas.length ? SECCIONES.concat(tenant.seccionesPersonalizadas) : SECCIONES;
  }
  function crearSeccionPersonalizada(tenant, nombre) {
    tenant.seccionesPersonalizadas = tenant.seccionesPersonalizadas || [];
    var base = (nombre || "").trim();
    var slug = base.toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 24);
    var id = "SEC_" + (slug || "PROPIA") + "_" + Date.now().toString(36).toUpperCase().slice(-4);
    var nueva = { id: id, nombre: base, icono: "flask-conical", emoji: "🧪" };
    tenant.seccionesPersonalizadas.push(nueva);
    return nueva;
  }

  // -------------------------------------------------------------------
  // SEDES Y TOMAS DE MUESTRA (opcional, por laboratorio — ver
  // tenant.multisede y tenant.tomasMuestraHabilitado). Apagado por defecto:
  // un laboratorio sin estos flags (todos los que ya existían antes de
  // este cambio) no ve ni una pantalla ni un campo nuevo en ningún lado —
  // solo el superadmin puede activarlos, laboratorio por laboratorio,
  // desde "Laboratorios Cliente" (ver abrirConfigurarSedes en
  // views-admin.js).
  //
  // Modelo (igual al de los grandes LIS del mundo): el PACIENTE es único
  // para toda la razón social — nunca se duplica ni se le asigna una sede
  // fija, porque puede atenderse en cualquier sede del mismo laboratorio y
  // su historial clínico debe seguir siendo uno solo. Es cada ORDEN la que
  // guarda dónde se tomó ESA muestra en particular (order.sedeId /
  // order.tomaMuestraId, fijados al crearla — ver createOrder en
  // store.js), porque ahí sí ocurrió en un lugar y un momento concretos.
  //
  // Una sede puede tener varias tomas de muestra adentro (ej. "Sede Norte"
  // con su propio punto + 2 domicilios externos); un laboratorio de una
  // sola sede puede activar solo tomasMuestraHabilitado sin multisede —
  // sus tomas quedan con sedeId vacío, colgando directo del laboratorio en
  // vez de una sede concreta. Cada USUARIO puede quedar asignado a una
  // sede (user.sedeId, ver crearUsuario/actualizarUsuario en store.js):
  // vacío significa "ve todas las sedes" — así quedan siempre el
  // Administrador y cualquier laboratorio que no use esto.
  // -------------------------------------------------------------------
  function sedesEfectivas(tenant) {
    return (tenant && tenant.sedes) || [];
  }
  function sedePorId(tenant, sedeId) {
    return sedesEfectivas(tenant).filter(function (s) { return s.id === sedeId; })[0] || null;
  }
  function crearSede(tenant, datos) {
    tenant.sedes = tenant.sedes || [];
    var id = "SEDE_" + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 5).toUpperCase();
    var nueva = {
      id: id, nombre: (datos.nombre || "").trim(), direccion: (datos.direccion || "").trim(),
      ciudad: (datos.ciudad || "").trim(), telefono: (datos.telefono || "").trim(), activa: true,
      branding: datos.branding || null
    };
    tenant.sedes.push(nueva);
    return nueva;
  }
  function actualizarSede(tenant, sedeId, patch) {
    var s = sedePorId(tenant, sedeId);
    if (!s) return null;
    Object.assign(s, patch);
    return s;
  }
  // El llamador (views-admin.js) es quien revisa, ANTES de llamar a esta
  // función, que la sede no tenga usuarios ni órdenes asignadas (esos datos
  // viven en colecciones aparte — users/orders — que catalog.js no puede
  // ver; aquí solo se revisa lo que sí vive dentro del propio tenant: sus
  // tomas de muestra). Devuelve cuántas tomas de muestra siguen apuntando a
  // esta sede (0 si se pudo eliminar).
  function eliminarSede(tenant, sedeId) {
    var enUso = tomasMuestraEfectivas(tenant, sedeId).length;
    if (enUso) return enUso;
    if (tenant.sedes) tenant.sedes = tenant.sedes.filter(function (s) { return s.id !== sedeId; });
    return 0;
  }
  // sedeId === undefined -> todas las tomas de muestra del laboratorio;
  // "" (vacío) -> solo las que cuelgan directo del laboratorio, sin sede.
  function tomasMuestraEfectivas(tenant, sedeId) {
    var todas = (tenant && tenant.tomasMuestra) || [];
    if (sedeId === undefined) return todas;
    return todas.filter(function (t) { return (t.sedeId || "") === (sedeId || ""); });
  }
  function tomaMuestraPorId(tenant, tomaId) {
    return ((tenant && tenant.tomasMuestra) || []).filter(function (t) { return t.id === tomaId; })[0] || null;
  }
  function crearTomaMuestra(tenant, datos) {
    tenant.tomasMuestra = tenant.tomasMuestra || [];
    var id = "TOMA_" + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 5).toUpperCase();
    var nueva = {
      id: id, nombre: (datos.nombre || "").trim(), sedeId: datos.sedeId || "",
      direccion: (datos.direccion || "").trim(), responsable: (datos.responsable || "").trim(), activa: true
    };
    tenant.tomasMuestra.push(nueva);
    return nueva;
  }
  function actualizarTomaMuestra(tenant, tomaId, patch) {
    var t = tomaMuestraPorId(tenant, tomaId);
    if (!t) return null;
    Object.assign(t, patch);
    return t;
  }
  function eliminarTomaMuestra(tenant, tomaId) {
    if (tenant.tomasMuestra) tenant.tomasMuestra = tenant.tomasMuestra.filter(function (t) { return t.id !== tomaId; });
  }
  // Nombre amigable para mostrar en tablas/reportes/PDF — nunca revienta si
  // la orden es de antes de activar esto (sin sedeId/tomaMuestraId) ni si el
  // laboratorio luego borró la sede/toma que esa orden vieja tenía guardada.
  function sedeNombre(tenant, sedeId) {
    if (!sedeId) return "";
    var s = sedePorId(tenant, sedeId);
    return s ? s.nombre : "Sede eliminada";
  }
  // Un color distinto por sede, automático (sin que el laboratorio tenga
  // que configurar nada) — para la etiqueta de color en pacientes/órdenes
  // que distingue de un vistazo de qué sede es cada registro, sobre todo
  // útil cuando una sede envía muestras a otra para procesarse y conviene
  // ver ambas a la vez sin confundirlas. Estable mientras no se reordenen
  // las sedes (se agregan siempre al final, nunca se reinsertan).
  var PALETA_COLOR_SEDE = ["#2563eb", "#059669", "#d97706", "#db2777", "#7c3aed", "#0891b2", "#dc2626", "#65a30d", "#9333ea", "#0d9488"];
  // Si el laboratorio le configuró su propio "Diseño" a esta sede (ver
  // sede.branding y tenantEfectivoParaSede más abajo), el color de su
  // etiqueta pasa a ser el MISMO Color Primario de ese diseño — así la
  // etiqueta que distingue la sede en pacientes/órdenes/bandeja coincide
  // con el color que esa sede ya usa en su propio menú y sus informes, en
  // vez de ser un color aparte sin relación. Sin diseño propio, sigue
  // siendo automático (de la paleta), sin que el laboratorio tenga que
  // configurar nada.
  function sedeColor(tenant, sedeId) {
    if (!sedeId) return "";
    var s = sedePorId(tenant, sedeId);
    if (s && s.branding && s.branding.activo && s.branding.colorPrimario) return s.branding.colorPrimario;
    var idx = sedesEfectivas(tenant).map(function (x) { return x.id; }).indexOf(sedeId);
    return idx === -1 ? "#6b7280" : PALETA_COLOR_SEDE[idx % PALETA_COLOR_SEDE.length];
  }
  // Devuelve un tenant "efectivo" para dibujar el menú de la app o un
  // informe de ESTA sede en particular: si el laboratorio le activó su
  // propio diseño (sede.branding.activo), se superponen sus colores y
  // tipografía sobre una copia del tenant general — el resto (nombre,
  // NIT, dirección, etc.) sigue siendo el del laboratorio, solo cambia la
  // parte visual que la sede personalizó. El logo propio de la sede
  // (sede.branding.logoDataUrl) es INDEPENDIENTE de ese interruptor de
  // colores — un laboratorio puede querer un logo distinto por sede sin
  // tocar los colores de ninguna, así que se aplica siempre que esté
  // cargado, con o sin el diseño de colores activado. Sin diseño propio
  // ni logo propio en esta sede (el caso de siempre, sin ninguna sede
  // configurada así) devuelve el MISMO tenant sin tocarlo, para no gastar
  // una copia de más en el caso común.
  function tenantEfectivoParaSede(tenant, sedeId) {
    if (!tenant || !sedeId) return tenant;
    var s = sedePorId(tenant, sedeId);
    var overrides = {};
    var hayOverrides = false;
    // WhatsApp propio de esta sede (ej. cada sede atiende su propio
    // número) — caso real pedido: un laboratorio con varias sedes quiere
    // que el contacto que aparece en los documentos de CADA sede sea el
    // de esa sede puntual, no siempre el general del laboratorio. Si la
    // sede no tiene uno propio, sigue heredando tenant.telefonos tal cual
    // (ver abrirFormSede en views-admin.js, que guarda sede.telefono ya
    // completo con indicativo, ej. "+58 4241234567").
    if (s && s.telefono) { overrides.telefonos = s.telefono; hayOverrides = true; }
    if (s && s.branding) {
      if (s.branding.logoDataUrl) { overrides.logoDataUrl = s.branding.logoDataUrl; hayOverrides = true; }
      if (s.branding.activo) {
        var b = s.branding;
        var campos = ["colorPrimario", "colorSecundario", "colorBandaSeccion", "colorTextoMenu", "colorTitulos", "colorSubtitulos", "fuenteReporte", "tamanoFuenteReporte"];
        campos.forEach(function (c) { if (b[c] != null && b[c] !== "") { overrides[c] = b[c]; hayOverrides = true; } });
      }
    }
    // El Logo Secundario (ver Configuración → Marca e Identidad Visual)
    // puede quedar limitado a UNA sola sede en particular
    // (tenant.logoSecundarioSedeId) — ej. el laboratorio aliado que procesa
    // las muestras de esa sede puntual, que no tiene nada que ver con las
    // demás. Si está limitado así y esta sede no es la elegida, su logo no
    // debe aparecer en el menú ni en los informes de esa otra sede.
    if (tenant.logoSecundarioSedeId && tenant.logoSecundarioSedeId !== sedeId) {
      overrides.logoSecundarioDataUrl = "";
      hayOverrides = true;
    }
    if (!hayOverrides) return tenant;
    return Object.assign({}, tenant, overrides);
  }
  // Etiqueta HTML lista para usar junto al nombre de un paciente/orden,
  // coloreada según la sede — devuelve "" si no aplica (laboratorio sin
  // Multisede, o registro sin sede asignada), para que el llamador nunca
  // tenga que repetir esa condición.
  function sedeTagHtml(tenant, sedeId) {
    if (!tenant || !tenant.multisede || !sedeId) return "";
    var nombre = sedeNombre(tenant, sedeId);
    var color = sedeColor(tenant, sedeId);
    // Border-radius pequeño (no 999px) y texto truncado con "…" si el
    // nombre de la sede es largo: con el pill totalmente redondeado, un
    // nombre largo hacía que la etiqueta se viera como un óvalo deforme
    // con el texto apretado adentro. El nombre completo siempre queda
    // disponible al pasar el mouse (title).
    return '<span class="badge-sede" style="display:inline-block;max-width:150px;padding:2px 9px;border-radius:6px;font-size:10.5px;font-weight:700;color:#fff;background:' + color + ';white-space:nowrap;overflow:hidden;text-overflow:ellipsis;vertical-align:middle" title="Sede: ' + nombre.replace(/"/g, "&quot;") + '">' + nombre + "</span>";
  }
  // Sede donde de verdad se PROCESA este examen puntual: por defecto la
  // misma donde se tomó la muestra (order.sedeId), salvo que el examen
  // tenga su propia sede de procesamiento asignada (ex.sedeProcesamientoId)
  // — el caso real de una sede que toma la muestra pero envía algunos
  // exámenes a otra sede del mismo laboratorio para procesarlos (ej. un
  // cultivo que solo procesa la sede central). Es justo lo que decide en
  // qué bandeja de resultados aparece cada examen (ver renderBandeja en
  // views-results.js) — nunca la sede de toma por sí sola.
  function sedeProcesamientoDelExamen(ex, order) {
    return (ex && ex.sedeProcesamientoId) || (order && order.sedeId) || "";
  }
  function tomaMuestraNombre(tenant, tomaId) {
    if (!tomaId) return "";
    var t = tomaMuestraPorId(tenant, tomaId);
    return t ? t.nombre : "Toma de muestra eliminada";
  }
  // -------------------------------------------------------------------
  // CATÁLOGOS MAESTROS PARA PARÁMETROS TIPO "panel" (antibiograma / alergia).
  // Igual que con las secciones, cada laboratorio puede agregar sus propios
  // antibióticos o alérgenos además de los que ya trae BIOsoft, y quedan
  // disponibles para todos los exámenes tipo panel de ese laboratorio.
  // -------------------------------------------------------------------
  var ANTIBIOTICOS_BASE = [
    { codigo: "AMP", nombre: "Ampicilina" }, { codigo: "SAM", nombre: "Ampicilina/Sulbactam" },
    { codigo: "AMC", nombre: "Amoxicilina/Ácido Clavulánico" }, { codigo: "TZP", nombre: "Piperacilina/Tazobactam" },
    { codigo: "CZO", nombre: "Cefazolina" }, { codigo: "CXM", nombre: "Cefuroxima" }, { codigo: "FOX", nombre: "Cefoxitin" },
    { codigo: "CRO", nombre: "Ceftriaxona" }, { codigo: "CAZ", nombre: "Ceftazidima" }, { codigo: "FEP", nombre: "Cefepime" },
    { codigo: "ETP", nombre: "Ertapenem" }, { codigo: "IPM", nombre: "Imipenem" }, { codigo: "MEM", nombre: "Meropenem" },
    { codigo: "GEN", nombre: "Gentamicina" }, { codigo: "AMK", nombre: "Amikacina" },
    { codigo: "CIP", nombre: "Ciprofloxacina" }, { codigo: "LVX", nombre: "Levofloxacina" },
    { codigo: "NIT", nombre: "Nitrofurantoína" }, { codigo: "SXT", nombre: "Trimetoprim Sulfametoxazol" },
    { codigo: "VAN", nombre: "Vancomicina" }, { codigo: "CLI", nombre: "Clindamicina" }, { codigo: "ERY", nombre: "Eritromicina" },
    { codigo: "OXA", nombre: "Oxacilina" }, { codigo: "PEN", nombre: "Penicilina" }, { codigo: "LZD", nombre: "Linezolid" },
    { codigo: "CST", nombre: "Colistina" }, { codigo: "FOS", nombre: "Fosfomicina" }, { codigo: "DOX", nombre: "Doxiciclina" },
    { codigo: "AZM", nombre: "Azitromicina" }, { codigo: "TCY", nombre: "Tetraciclina" }
  ];
  /* Los primeros 8 son los que más se piden en la práctica diaria (uro/
     hemocultivos comunes) — se muestran como accesos rápidos ("chips") antes
     de que el bacteriólogo tenga que buscar en el resto del catálogo. */
  var ANTIBIOTICOS_FRECUENTES = ["AMP", "SAM", "CRO", "CAZ", "FEP", "GEN", "CIP", "SXT"];
  var RESULTADOS_ANTIBIOGRAMA = ["Sensible", "Intermedio", "Resistente"];

  var ALERGENOS_BASE = [
    { codigo: "K202", nombre: "CCD (Determinantes de Carbohidratos)" }, { codigo: "D201", nombre: "Blomia Tropicalis" },
    { codigo: "D01", nombre: "Dermatophagoides Pteronyssinus" }, { codigo: "D02", nombre: "Dermatophagoides Farinae" },
    { codigo: "E02", nombre: "Epitelio de Perro" }, { codigo: "E01", nombre: "Epitelio de Gato" },
    { codigo: "EX10", nombre: "Mezcla de Epitelios de Roedores" }, { codigo: "E213", nombre: "Plumas de Loro" },
    { codigo: "EX78", nombre: "Mezcla de Plumas" }, { codigo: "M03", nombre: "Aspergillus Fumigatus" },
    { codigo: "M02", nombre: "Cladosporium" }, { codigo: "M01", nombre: "Penicillium Notatum" },
    { codigo: "GX8", nombre: "Mezcla de Hierbas" }, { codigo: "W01", nombre: "Polen de Ambrosía" },
    { codigo: "W06", nombre: "Polen de Artemisa" }, { codigo: "T03", nombre: "Polen de Abedul" },
    { codigo: "T19", nombre: "Polen de Acacia" }, { codigo: "T07", nombre: "Polen de Roble Blanco" },
    { codigo: "I71", nombre: "Mosquito" }, { codigo: "IX267", nombre: "Mezcla de Cucaracha" }, { codigo: "K82", nombre: "Látex" }
  ];
  var ALERGENOS_FRECUENTES = ["D01", "D02", "D201", "E01", "E02", "M03", "GX8", "IX267"];

  /* Tabla de clasificación por concentración de IgE específica (kU/L),
     estándar de la industria (ImmunoCAP/Polycheck) — igual en todos los
     laboratorios, no depende del alérgeno concreto. */
  var CLASE_IGE_TABLA = [
    { clase: 0, min: null, max: 0.35, texto: "No se detectó anticuerpo específico" },
    { clase: 1, min: 0.35, max: 0.7, texto: "Anticuerpo muy débil" },
    { clase: 2, min: 0.7, max: 3.5, texto: "Detección débil de anticuerpo" },
    { clase: 3, min: 3.5, max: 17.5, texto: "Detección clara de anticuerpo" },
    { clase: 4, min: 17.5, max: 50, texto: "Fuerte detección de anticuerpo" },
    { clase: 5, min: 50, max: 100, texto: "Detección muy fuerte de anticuerpo" },
    { clase: 6, min: 100, max: null, texto: "Títulos extremadamente altos de anticuerpo" }
  ];
  function claseIgE(valor) {
    var n = parseFloat(valor);
    if (isNaN(n)) return null;
    var tramo = CLASE_IGE_TABLA.filter(function (t) { return (t.min == null || n >= t.min) && (t.max == null || n < t.max); })[0] || CLASE_IGE_TABLA[CLASE_IGE_TABLA.length - 1];
    return { clase: tramo.clase, texto: tramo.texto, interpretacion: tramo.clase === 0 ? "Negativo" : "Positivo" };
  }

  // Parásitos y elementos parasitarios más reportados en coproparasitológico
  // en Colombia, Venezuela, Ecuador y México (protozoarios y helmintos
  // intestinales de distribución regional común) — igual patrón que
  // antibióticos/alérgenos: catálogo base + los que cada laboratorio agregue
  // quedan disponibles para la próxima vez.
  var PARASITOS_BASE = [
    { codigo: "PAR001", nombre: "Entamoeba histolytica/dispar (quistes)" },
    { codigo: "PAR002", nombre: "Entamoeba histolytica/dispar (trofozoítos)" },
    { codigo: "PAR003", nombre: "Entamoeba coli (quistes)" },
    { codigo: "PAR004", nombre: "Giardia lamblia (quistes)" },
    { codigo: "PAR005", nombre: "Giardia lamblia (trofozoítos)" },
    { codigo: "PAR006", nombre: "Blastocystis hominis" },
    { codigo: "PAR007", nombre: "Endolimax nana (quistes)" },
    { codigo: "PAR008", nombre: "Iodamoeba bütschlii (quistes)" },
    { codigo: "PAR009", nombre: "Chilomastix mesnili" },
    { codigo: "PAR010", nombre: "Cryptosporidium spp." },
    { codigo: "PAR011", nombre: "Cyclospora cayetanensis" },
    { codigo: "PAR012", nombre: "Áscaris lumbricoides (huevos)" },
    { codigo: "PAR013", nombre: "Trichuris trichiura (huevos)" },
    { codigo: "PAR014", nombre: "Uncinarias — Ancylostoma/Necator (huevos)" },
    { codigo: "PAR015", nombre: "Strongyloides stercoralis (larvas)" },
    { codigo: "PAR016", nombre: "Hymenolepis nana (huevos)" },
    { codigo: "PAR017", nombre: "Hymenolepis diminuta (huevos)" },
    { codigo: "PAR018", nombre: "Taenia spp. (huevos/proglótides)" },
    { codigo: "PAR019", nombre: "Enterobius vermicularis (huevos)" }
  ];
  var PARASITOS_FRECUENTES = ["PAR001", "PAR004", "PAR006", "PAR012", "PAR013", "PAR014", "PAR003", "PAR016"];
  // Escala de cruces con la que se reporta la cantidad de formas parasitarias
  // observadas por campo — estándar en los informes de coproparasitológico.
  var CRUCES_PARASITO = ["+", "++", "+++", "++++"];
  // Código fijo del ítem especial "Negativo" (ver panelBoxHtml/panelTablaHtml
  // en views-results.js): en vez de dejar el panel vacío (que se vería como
  // "sin diligenciar"), agregar este ítem dice explícitamente que sí se
  // revisó la muestra y no se encontró ningún parásito.
  var PARASITO_NEGATIVO_CODIGO = "NEGATIVO";
  var PARASITO_NEGATIVO_NOMBRE = "Negativo para parásitos y elementos parasitarios";

  /* Helpers genéricos para trabajar con un parámetro tipo "panel" sin que
     views-results.js/pdf.js necesiten saber si es antibiograma, alergia o
     parasitología. */
  function panelCatalogo(tenant, panelTipo) {
    if (panelTipo === "alergia") return alergenosEfectivos(tenant);
    if (panelTipo === "parasito") return parasitosEfectivos(tenant);
    return antibioticosEfectivos(tenant);
  }
  function panelFrecuentes(panelTipo) {
    if (panelTipo === "alergia") return ALERGENOS_FRECUENTES;
    if (panelTipo === "parasito") return PARASITOS_FRECUENTES;
    return ANTIBIOTICOS_FRECUENTES;
  }
  function panelAgregarPersonalizado(tenant, panelTipo, nombre) {
    if (panelTipo === "alergia") return crearAlergenoPersonalizado(tenant, nombre);
    if (panelTipo === "parasito") return crearParasitoPersonalizado(tenant, nombre);
    return crearAntibioticoPersonalizado(tenant, nombre);
  }
  // Campo de tenant donde vive el catálogo personalizado de cada tipo de
  // panel — el mismo mapa que ya usaba views-results.js a mano (ver
  // "campoPersonalizado" en wirePanelBox) para decidir dónde guardar al
  // agregar; aquí se reutiliza para poder EDITAR (renombrar) o ELIMINAR un
  // ítem ya agregado al catálogo del laboratorio, algo que antes no existía
  // — solo se podía agregar, nunca corregir un nombre ni quitar uno de más.
  var CAMPO_PANEL_PERSONALIZADO_POR_TIPO = { alergia: "alergenosPersonalizados", parasito: "parasitosPersonalizados", antibiograma: "antibioticosPersonalizados" };
  function campoPanelPersonalizado(panelTipo) { return CAMPO_PANEL_PERSONALIZADO_POR_TIPO[panelTipo] || CAMPO_PANEL_PERSONALIZADO_POR_TIPO.antibiograma; }
  // Un ítem "base" (ALERGENOS_BASE/PARASITOS_BASE/ANTIBIOTICOS_BASE) es
  // compartido por TODOS los laboratorios — nunca se puede editar ni
  // eliminar desde un tenant puntual, solo los que ESE laboratorio agregó
  // por su cuenta (tenant.alergenosPersonalizados y equivalentes).
  function panelEsPersonalizado(tenant, panelTipo, codigo) {
    var campo = campoPanelPersonalizado(panelTipo);
    return !!(tenant && tenant[campo] && tenant[campo].some(function (it) { return it.codigo === codigo; }));
  }
  function panelEditarPersonalizado(tenant, panelTipo, codigo, nuevoNombre) {
    var campo = campoPanelPersonalizado(panelTipo);
    var lista = (tenant && tenant[campo]) || [];
    var item = lista.filter(function (it) { return it.codigo === codigo; })[0];
    if (!item) return null;
    var base = (nuevoNombre || "").trim();
    if (base) item.nombre = base;
    return item;
  }
  function panelEliminarPersonalizado(tenant, panelTipo, codigo) {
    var campo = campoPanelPersonalizado(panelTipo);
    if (!tenant || !tenant[campo]) return;
    tenant[campo] = tenant[campo].filter(function (it) { return it.codigo !== codigo; });
  }
  /* El valor de un parámetro "panel" se guarda como el JSON de un arreglo de
     ítems, dentro del mismo "valor" string de siempre — así no hay que tocar
     el modelo de datos de la orden (ex.valores sigue siendo {codigo, valor}). */
  function parsePanelValor(valor) {
    if (!valor) return [];
    try {
      var arr = JSON.parse(valor);
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }
  function panelCompleto(valor, panelTipo) {
    var items = parsePanelValor(valor);
    if (!items.length) return false;
    if (panelTipo === "alergia") return items.every(function (it) { return it.valor !== "" && it.valor != null && !isNaN(parseFloat(it.valor)); });
    return items.every(function (it) { return !!it.resultado; });
  }

  // -------------------------------------------------------------------
  // ANTIBIOGRAMA POR MICROORGANISMO — un cultivo (urocultivo, coprocultivo,
  // etc.) puede aislar 2 o más gérmenes a la vez (ej. una infección mixta),
  // y cada uno necesita su PROPIO antibiograma, con su PROPIO panel de
  // antibióticos — en la práctica real NO siempre son los mismos
  // antibióticos para cada germen (ej. un gramnegativo y un grampositivo
  // casi nunca comparten el mismo panel) — igual que lo reportan los
  // laboratorios de referencia grandes. El campo de texto donde se eligen
  // los gérmenes (ver sugerencias/segmentosGermen) ya identifica cuántos y
  // cuáles son.
  //
  // Un ítem del panel de antibiograma sigue siendo "un antibiótico, un
  // resultado" de siempre ({codigo, nombre, resultado, cim}) — con 2+
  // gérmenes, cada ítem SOLO agrega a qué germen pertenece (it.organismoIdx,
  // la posición del germen dentro de segmentosGermen) para poder agregar el
  // MISMO antibiótico varias veces, una por cada germen al que en verdad se
  // le hizo esa prueba, sin forzar una lista compartida. Con 0 o 1 germen
  // ningún ítem trae organismoIdx — se sigue viendo y guardando EXACTAMENTE
  // igual que siempre.
  function segmentosGermen(texto) {
    return (texto || "").split(/\s*—\s*/).map(function (s) { return s.trim(); }).filter(Boolean);
  }
  // Encuentra, dentro de los parámetros YA capturados de un examen, el
  // campo de texto con sugerencias de microorganismos (ej. "urocultivo") y
  // devuelve la lista de gérmenes que contiene — [] si no hay ninguno
  // seleccionado todavía (o el examen no tiene ese tipo de campo).
  function organismosDeExamen(exCat, valores) {
    var campoGermen = exCat.parametros.filter(function (p) { return (p.tipo === "texto" || p.tipo === "descriptivo") && p.sugerencias; })[0];
    if (!campoGermen) return [];
    var entry = (valores || []).filter(function (v) { return v.codigo === campoGermen.codigo; })[0];
    return segmentosGermen(entry ? entry.valor : "");
  }

  function antibioticosEfectivos(tenant) {
    return tenant && tenant.antibioticosPersonalizados && tenant.antibioticosPersonalizados.length ? ANTIBIOTICOS_BASE.concat(tenant.antibioticosPersonalizados) : ANTIBIOTICOS_BASE;
  }
  function crearAntibioticoPersonalizado(tenant, nombre) {
    tenant.antibioticosPersonalizados = tenant.antibioticosPersonalizados || [];
    var base = (nombre || "").trim();
    var existente = antibioticosEfectivos(tenant).filter(function (a) { return a.nombre.toLowerCase() === base.toLowerCase(); })[0];
    if (existente) return existente;
    var codigo = "ATB_" + Date.now().toString(36).toUpperCase().slice(-6);
    var nuevo = { codigo: codigo, nombre: base };
    tenant.antibioticosPersonalizados.push(nuevo);
    return nuevo;
  }

  function alergenosEfectivos(tenant) {
    return tenant && tenant.alergenosPersonalizados && tenant.alergenosPersonalizados.length ? ALERGENOS_BASE.concat(tenant.alergenosPersonalizados) : ALERGENOS_BASE;
  }
  function crearAlergenoPersonalizado(tenant, nombre) {
    tenant.alergenosPersonalizados = tenant.alergenosPersonalizados || [];
    var base = (nombre || "").trim();
    var existente = alergenosEfectivos(tenant).filter(function (a) { return a.nombre.toLowerCase() === base.toLowerCase(); })[0];
    if (existente) return existente;
    var codigo = "ALG_" + Date.now().toString(36).toUpperCase().slice(-6);
    var nuevo = { codigo: codigo, nombre: base };
    tenant.alergenosPersonalizados.push(nuevo);
    return nuevo;
  }

  function parasitosEfectivos(tenant) {
    return tenant && tenant.parasitosPersonalizados && tenant.parasitosPersonalizados.length ? PARASITOS_BASE.concat(tenant.parasitosPersonalizados) : PARASITOS_BASE;
  }
  function crearParasitoPersonalizado(tenant, nombre) {
    tenant.parasitosPersonalizados = tenant.parasitosPersonalizados || [];
    var base = (nombre || "").trim();
    var existente = parasitosEfectivos(tenant).filter(function (a) { return a.nombre.toLowerCase() === base.toLowerCase(); })[0];
    if (existente) return existente;
    var codigo = "PAR_" + Date.now().toString(36).toUpperCase().slice(-6);
    var nuevo = { codigo: codigo, nombre: base };
    tenant.parasitosPersonalizados.push(nuevo);
    return nuevo;
  }

  /* Microorganismos más frecuentemente aislados en urocultivo (uropatógenos
     comunitarios y nosocomiales), para la selección rápida del campo
     "Recuento y germen aislado" — igual patrón que antibióticos/alérgenos:
     catálogo base + los que cada laboratorio agregue quedan disponibles para
     la próxima vez. Frecuencia relativa según la bibliografía de
     microbiología clínica de uso general en Colombia; no reemplaza el
     criterio del bacteriólogo sobre el caso concreto. */
  // "grupo" es solo para AGRUPAR visualmente los botones de selección rápida
  // (bacilos gram negativos / cocos gram positivos / hongos) y así sea más
  // fácil de escanear para el bacteriólogo — no tiene ningún efecto clínico
  // ni se usa para calcular nada, es puramente de organización visual.
  // Catálogo ampliado (caso real pedido: "una lista desplegable muy
  // profesional de 100 gérmenes más comunes... como hacen los grandes
  // laboratorios del mundo") — la selección rápida (GERMENES_*_FRECUENTES)
  // se queda corta a propósito para que siga siendo rápida de escanear;
  // el catálogo completo de aquí abajo es el que alimenta el buscador
  // "Buscar otro microorganismo…", muchísimo más completo que antes.
  var GERMENES_URINARIOS_BASE = [
    { codigo: "ECOLI", nombre: "Escherichia coli", grupo: "Bacilos Gram Negativos" },
    { codigo: "KPNEU", nombre: "Klebsiella pneumoniae", grupo: "Bacilos Gram Negativos" },
    { codigo: "PMIRA", nombre: "Proteus mirabilis", grupo: "Bacilos Gram Negativos" },
    { codigo: "PAERU", nombre: "Pseudomonas aeruginosa", grupo: "Bacilos Gram Negativos" },
    { codigo: "KOXY", nombre: "Klebsiella oxytoca", grupo: "Bacilos Gram Negativos" },
    { codigo: "ECLOA", nombre: "Enterobacter cloacae", grupo: "Bacilos Gram Negativos" },
    { codigo: "CFREU", nombre: "Citrobacter freundii", grupo: "Bacilos Gram Negativos" },
    { codigo: "UR_PVULG", nombre: "Proteus vulgaris", grupo: "Bacilos Gram Negativos" },
    { codigo: "UR_EAERO", nombre: "Enterobacter aerogenes", grupo: "Bacilos Gram Negativos" },
    { codigo: "UR_CKOSE", nombre: "Citrobacter koseri", grupo: "Bacilos Gram Negativos" },
    { codigo: "UR_MMORG", nombre: "Morganella morganii", grupo: "Bacilos Gram Negativos" },
    { codigo: "UR_PSTUA", nombre: "Providencia stuartii", grupo: "Bacilos Gram Negativos" },
    { codigo: "UR_PRETT", nombre: "Providencia rettgeri", grupo: "Bacilos Gram Negativos" },
    { codigo: "UR_ABAUM", nombre: "Acinetobacter baumannii", grupo: "Bacilos Gram Negativos" },
    { codigo: "UR_SMARC", nombre: "Serratia marcescens", grupo: "Bacilos Gram Negativos" },
    { codigo: "UR_RAORN", nombre: "Raoultella ornithinolytica", grupo: "Bacilos Gram Negativos" },
    { codigo: "EFAEC", nombre: "Enterococcus faecalis", grupo: "Cocos Gram Positivos" },
    { codigo: "UR_EFAEM", nombre: "Enterococcus faecium", grupo: "Cocos Gram Positivos" },
    { codigo: "SSAPR", nombre: "Staphylococcus saprophyticus", grupo: "Cocos Gram Positivos" },
    { codigo: "SAUR", nombre: "Staphylococcus aureus", grupo: "Cocos Gram Positivos" },
    { codigo: "UR_SEPID", nombre: "Staphylococcus epidermidis", grupo: "Cocos Gram Positivos" },
    { codigo: "SAGAL", nombre: "Streptococcus agalactiae (Grupo B)", grupo: "Cocos Gram Positivos" },
    { codigo: "UR_SVIRI", nombre: "Streptococcus grupo viridans", grupo: "Cocos Gram Positivos" },
    { codigo: "CALB", nombre: "Candida albicans", grupo: "Hongos / Levaduras" },
    { codigo: "UR_CGLAB", nombre: "Candida glabrata", grupo: "Hongos / Levaduras" },
    { codigo: "UR_CTROP", nombre: "Candida tropicalis", grupo: "Hongos / Levaduras" },
    { codigo: "UR_CKRUS", nombre: "Candida krusei", grupo: "Hongos / Levaduras" }
  ];
  var GERMENES_URINARIOS_FRECUENTES = ["ECOLI", "KPNEU", "PMIRA", "EFAEC", "SSAPR", "PAERU", "SAUR", "CALB"];
  var GERMENES_URINARIOS_GRUPOS_ORDEN = ["Bacilos Gram Negativos", "Cocos Gram Positivos", "Hongos / Levaduras"];

  function germenesUrinariosEfectivos(tenant) {
    return tenant && tenant.germenesUrinariosPersonalizados && tenant.germenesUrinariosPersonalizados.length ? GERMENES_URINARIOS_BASE.concat(tenant.germenesUrinariosPersonalizados) : GERMENES_URINARIOS_BASE;
  }
  function crearGermenUrinarioPersonalizado(tenant, nombre) {
    tenant.germenesUrinariosPersonalizados = tenant.germenesUrinariosPersonalizados || [];
    var base = (nombre || "").trim();
    var existente = germenesUrinariosEfectivos(tenant).filter(function (g) { return g.nombre.toLowerCase() === base.toLowerCase(); })[0];
    if (existente) return existente;
    var codigo = "GUR_" + Date.now().toString(36).toUpperCase().slice(-6);
    var nuevo = { codigo: codigo, nombre: base };
    tenant.germenesUrinariosPersonalizados.push(nuevo);
    return nuevo;
  }

  /* Mismos microorganismos "más frecuentes por selección rápida" que el
     urocultivo de arriba, pero para el resto de cultivos con antibiograma
     que un laboratorio de microbiología clínica maneja a diario —
     hemocultivo, cultivo de secreción/herida, faríngeo, ótico, vaginal,
     respiratorio bajo (esputo) y coprocultivo. Cada uno trae los
     aislamientos más comunes para ESE tipo de muestra en particular (los
     patógenos típicos de una herida no son los de un hemocultivo ni los
     de un urocultivo) — igual que en un laboratorio de referencia grande,
     donde el listado de "gérmenes esperados" que ofrece el software
     cambia según de dónde viene la muestra. Frecuencia relativa según
     bibliografía de microbiología clínica de uso general; no reemplaza el
     criterio del bacteriólogo sobre el caso concreto. */
  var GERMENES_HEMOCULTIVO_BASE = [
    { codigo: "H_SAUR", nombre: "Staphylococcus aureus", grupo: "Cocos Gram Positivos" },
    { codigo: "H_SCON", nombre: "Staphylococcus coagulasa negativo (ej. epidermidis)", grupo: "Cocos Gram Positivos" },
    { codigo: "H_SPNEU", nombre: "Streptococcus pneumoniae", grupo: "Cocos Gram Positivos" },
    { codigo: "H_EFAEC", nombre: "Enterococcus faecalis", grupo: "Cocos Gram Positivos" },
    { codigo: "H_EFAEM", nombre: "Enterococcus faecium", grupo: "Cocos Gram Positivos" },
    { codigo: "H_SPYO", nombre: "Streptococcus pyogenes (Grupo A)", grupo: "Cocos Gram Positivos" },
    { codigo: "H_SAGAL", nombre: "Streptococcus agalactiae (Grupo B)", grupo: "Cocos Gram Positivos" },
    { codigo: "H_SVIRI", nombre: "Streptococcus grupo viridans", grupo: "Cocos Gram Positivos" },
    { codigo: "H_LMONO", nombre: "Listeria monocytogenes", grupo: "Cocos Gram Positivos" },
    { codigo: "H_ECOLI", nombre: "Escherichia coli", grupo: "Bacilos Gram Negativos" },
    { codigo: "H_KPNEU", nombre: "Klebsiella pneumoniae", grupo: "Bacilos Gram Negativos" },
    { codigo: "H_ECLOA", nombre: "Enterobacter cloacae", grupo: "Bacilos Gram Negativos" },
    { codigo: "H_PMIRA", nombre: "Proteus mirabilis", grupo: "Bacilos Gram Negativos" },
    { codigo: "H_PAERU", nombre: "Pseudomonas aeruginosa", grupo: "Bacilos Gram Negativos" },
    { codigo: "H_ABAUM", nombre: "Acinetobacter baumannii", grupo: "Bacilos Gram Negativos" },
    { codigo: "H_SMARC", nombre: "Serratia marcescens", grupo: "Bacilos Gram Negativos" },
    { codigo: "H_SALM", nombre: "Salmonella spp.", grupo: "Bacilos Gram Negativos" },
    { codigo: "H_HINFL", nombre: "Haemophilus influenzae", grupo: "Bacilos Gram Negativos" },
    { codigo: "H_NMENI", nombre: "Neisseria meningitidis", grupo: "Bacilos Gram Negativos" },
    { codigo: "H_BFRAG", nombre: "Bacteroides fragilis (anaerobio)", grupo: "Bacilos Gram Negativos" },
    { codigo: "H_CPERF", nombre: "Clostridium perfringens (anaerobio)", grupo: "Cocos Gram Positivos" },
    { codigo: "H_CALB", nombre: "Candida albicans", grupo: "Hongos / Levaduras" },
    { codigo: "H_CGLAB", nombre: "Candida glabrata", grupo: "Hongos / Levaduras" },
    { codigo: "H_CPARA", nombre: "Candida parapsilosis", grupo: "Hongos / Levaduras" }
  ];
  var GERMENES_HEMOCULTIVO_FRECUENTES = ["H_SAUR", "H_SCON", "H_ECOLI", "H_KPNEU", "H_EFAEC", "H_PAERU", "H_SPNEU", "H_CALB"];

  var GERMENES_RESPIRATORIO_BASE = [
    { codigo: "R_SPNEU", nombre: "Streptococcus pneumoniae", grupo: "Cocos Gram Positivos" },
    { codigo: "R_SAUR", nombre: "Staphylococcus aureus", grupo: "Cocos Gram Positivos" },
    { codigo: "R_HINFL", nombre: "Haemophilus influenzae", grupo: "Bacilos Gram Negativos" },
    { codigo: "R_KPNEU", nombre: "Klebsiella pneumoniae", grupo: "Bacilos Gram Negativos" },
    { codigo: "R_PAERU", nombre: "Pseudomonas aeruginosa", grupo: "Bacilos Gram Negativos" },
    { codigo: "R_MCATA", nombre: "Moraxella catarrhalis", grupo: "Bacilos Gram Negativos" },
    { codigo: "R_ABAUM", nombre: "Acinetobacter baumannii", grupo: "Bacilos Gram Negativos" },
    { codigo: "R_ECLOA", nombre: "Enterobacter cloacae", grupo: "Bacilos Gram Negativos" },
    { codigo: "R_SMALT", nombre: "Stenotrophomonas maltophilia", grupo: "Bacilos Gram Negativos" },
    { codigo: "R_LPNEU", nombre: "Legionella pneumophila", grupo: "Bacilos Gram Negativos" },
    { codigo: "R_MTUBE", nombre: "Mycobacterium tuberculosis", grupo: "Bacilos Gram Negativos" },
    { codigo: "R_MPNEU", nombre: "Mycoplasma pneumoniae", grupo: "Otros Patógenos Respiratorios" },
    { codigo: "R_CPNEU", nombre: "Chlamydophila pneumoniae", grupo: "Otros Patógenos Respiratorios" },
    { codigo: "R_CALB", nombre: "Candida albicans (colonización)", grupo: "Hongos / Levaduras" },
    { codigo: "R_AFUMI", nombre: "Aspergillus fumigatus", grupo: "Hongos / Levaduras" }
  ];
  var GERMENES_RESPIRATORIO_FRECUENTES = ["R_SPNEU", "R_HINFL", "R_KPNEU", "R_PAERU", "R_SAUR", "R_MCATA"];

  var GERMENES_FARINGEO_BASE = [
    { codigo: "F_SPYO", nombre: "Streptococcus pyogenes (Grupo A)", grupo: "Cocos Gram Positivos" },
    { codigo: "F_SAUR", nombre: "Staphylococcus aureus", grupo: "Cocos Gram Positivos" },
    { codigo: "F_SAGAL", nombre: "Streptococcus agalactiae (Grupo B)", grupo: "Cocos Gram Positivos" },
    { codigo: "F_HINFL", nombre: "Haemophilus influenzae", grupo: "Bacilos Gram Negativos" },
    { codigo: "F_MCATA", nombre: "Moraxella catarrhalis", grupo: "Bacilos Gram Negativos" },
    { codigo: "F_NGONO", nombre: "Neisseria gonorrhoeae (faríngea)", grupo: "Bacilos Gram Negativos" },
    { codigo: "F_CDIPH", nombre: "Corynebacterium diphtheriae", grupo: "Bacilos Gram Negativos" },
    { codigo: "F_FNECR", nombre: "Fusobacterium necrophorum", grupo: "Bacilos Gram Negativos" },
    { codigo: "F_CALB", nombre: "Candida albicans", grupo: "Hongos / Levaduras" }
  ];
  var GERMENES_FARINGEO_FRECUENTES = ["F_SPYO", "F_SAUR", "F_HINFL", "F_CALB"];

  var GERMENES_OTICO_BASE = [
    { codigo: "O_PAERU", nombre: "Pseudomonas aeruginosa", grupo: "Bacilos Gram Negativos" },
    { codigo: "O_PMIRA", nombre: "Proteus mirabilis", grupo: "Bacilos Gram Negativos" },
    { codigo: "O_KPNEU", nombre: "Klebsiella pneumoniae", grupo: "Bacilos Gram Negativos" },
    { codigo: "O_HINFL", nombre: "Haemophilus influenzae", grupo: "Bacilos Gram Negativos" },
    { codigo: "O_MCATA", nombre: "Moraxella catarrhalis", grupo: "Bacilos Gram Negativos" },
    { codigo: "O_SAUR", nombre: "Staphylococcus aureus", grupo: "Cocos Gram Positivos" },
    { codigo: "O_SEPID", nombre: "Staphylococcus epidermidis", grupo: "Cocos Gram Positivos" },
    { codigo: "O_SPNEU", nombre: "Streptococcus pneumoniae (otitis media)", grupo: "Cocos Gram Positivos" },
    { codigo: "O_CALB", nombre: "Candida albicans", grupo: "Hongos / Levaduras" },
    { codigo: "O_ANIGER", nombre: "Aspergillus niger (otomicosis)", grupo: "Hongos / Levaduras" },
    { codigo: "O_AFLAV", nombre: "Aspergillus flavus (otomicosis)", grupo: "Hongos / Levaduras" }
  ];
  var GERMENES_OTICO_FRECUENTES = ["O_PAERU", "O_SAUR", "O_PMIRA", "O_CALB", "O_ANIGER"];

  var GERMENES_PIEL_HERIDAS_BASE = [
    { codigo: "P_SAUR", nombre: "Staphylococcus aureus", grupo: "Cocos Gram Positivos" },
    { codigo: "P_SCON", nombre: "Staphylococcus coagulasa negativo (ej. epidermidis)", grupo: "Cocos Gram Positivos" },
    { codigo: "P_SPYO", nombre: "Streptococcus pyogenes", grupo: "Cocos Gram Positivos" },
    { codigo: "P_SAGAL", nombre: "Streptococcus agalactiae (Grupo B)", grupo: "Cocos Gram Positivos" },
    { codigo: "P_EFAEC", nombre: "Enterococcus faecalis", grupo: "Cocos Gram Positivos" },
    { codigo: "P_ECOLI", nombre: "Escherichia coli", grupo: "Bacilos Gram Negativos" },
    { codigo: "P_PMIRA", nombre: "Proteus mirabilis", grupo: "Bacilos Gram Negativos" },
    { codigo: "P_PAERU", nombre: "Pseudomonas aeruginosa", grupo: "Bacilos Gram Negativos" },
    { codigo: "P_KPNEU", nombre: "Klebsiella pneumoniae", grupo: "Bacilos Gram Negativos" },
    { codigo: "P_ECLOA", nombre: "Enterobacter cloacae", grupo: "Bacilos Gram Negativos" },
    { codigo: "P_ABAUM", nombre: "Acinetobacter baumannii", grupo: "Bacilos Gram Negativos" },
    { codigo: "P_MMORG", nombre: "Morganella morganii", grupo: "Bacilos Gram Negativos" },
    { codigo: "P_BFRAG", nombre: "Bacteroides fragilis (anaerobio)", grupo: "Bacilos Gram Negativos" },
    { codigo: "P_CPERF", nombre: "Clostridium perfringens (anaerobio)", grupo: "Cocos Gram Positivos" },
    { codigo: "P_CALB", nombre: "Candida albicans", grupo: "Hongos / Levaduras" }
  ];
  var GERMENES_PIEL_HERIDAS_FRECUENTES = ["P_SAUR", "P_SCON", "P_PAERU", "P_ECOLI", "P_PMIRA", "P_EFAEC", "P_SPYO"];

  var GERMENES_VAGINAL_BASE = [
    { codigo: "V_CALB", nombre: "Candida albicans", grupo: "Hongos / Levaduras" },
    { codigo: "V_CGLAB", nombre: "Candida glabrata", grupo: "Hongos / Levaduras" },
    { codigo: "V_SAGAL", nombre: "Streptococcus agalactiae (Grupo B)", grupo: "Cocos Gram Positivos" },
    { codigo: "V_SAUR", nombre: "Staphylococcus aureus", grupo: "Cocos Gram Positivos" },
    { codigo: "V_EFAEC", nombre: "Enterococcus faecalis", grupo: "Cocos Gram Positivos" },
    { codigo: "V_ECOLI", nombre: "Escherichia coli", grupo: "Bacilos Gram Negativos" },
    { codigo: "V_GVAG", nombre: "Gardnerella vaginalis", grupo: "Bacilos Gram Negativos" },
    { codigo: "V_KPNEU", nombre: "Klebsiella pneumoniae", grupo: "Bacilos Gram Negativos" },
    { codigo: "V_PMIRA", nombre: "Proteus mirabilis", grupo: "Bacilos Gram Negativos" },
    { codigo: "V_TVAG", nombre: "Trichomonas vaginalis", grupo: "Otros Microorganismos" },
    { codigo: "V_UUREA", nombre: "Ureaplasma urealyticum", grupo: "Otros Microorganismos" },
    { codigo: "V_MHOMI", nombre: "Mycoplasma hominis", grupo: "Otros Microorganismos" }
  ];
  var GERMENES_VAGINAL_FRECUENTES = ["V_CALB", "V_SAGAL", "V_GVAG", "V_ECOLI", "V_EFAEC", "V_SAUR"];

  var GERMENES_COPROCULTIVO_BASE = [
    { codigo: "C_SALM", nombre: "Salmonella spp. (no tifoidea)", grupo: "Enterobacterias Patógenas" },
    { codigo: "C_STYPH", nombre: "Salmonella Typhi", grupo: "Enterobacterias Patógenas" },
    { codigo: "C_SHIG", nombre: "Shigella spp.", grupo: "Enterobacterias Patógenas" },
    { codigo: "C_ECOLIE", nombre: "Escherichia coli enteropatógena", grupo: "Enterobacterias Patógenas" },
    { codigo: "C_ECOLIO157", nombre: "Escherichia coli O157:H7 (enterohemorrágica)", grupo: "Enterobacterias Patógenas" },
    { codigo: "C_YENT", nombre: "Yersinia enterocolitica", grupo: "Enterobacterias Patógenas" },
    { codigo: "C_CJEJ", nombre: "Campylobacter jejuni", grupo: "Otros Patógenos Entéricos" },
    { codigo: "C_VCHOL", nombre: "Vibrio cholerae", grupo: "Otros Patógenos Entéricos" },
    { codigo: "C_VPARA", nombre: "Vibrio parahaemolyticus", grupo: "Otros Patógenos Entéricos" },
    { codigo: "C_AHYDR", nombre: "Aeromonas hydrophila", grupo: "Otros Patógenos Entéricos" },
    { codigo: "C_CDIFF", nombre: "Clostridioides difficile", grupo: "Otros Patógenos Entéricos" },
    { codigo: "C_BCERE", nombre: "Bacillus cereus", grupo: "Otros Patógenos Entéricos" }
  ];
  var GERMENES_COPROCULTIVO_FRECUENTES = ["C_SALM", "C_SHIG", "C_ECOLIE", "C_CJEJ", "C_YENT", "C_VCHOL"];

  /* Tabla que conecta cada "tipo de muestra" (el mismo texto que se pasa
     como 4º argumento de texto(), ej. "hemocultivo") con su catálogo base,
     sus accesos rápidos y el orden de sus grupos — así sugerenciasHtml() en
     views-results.js no necesita saber nada de microbiología, solo pedir
     "dame los gérmenes típicos de este tipo de muestra". "urocultivo" no
     está aquí porque ya tiene sus propias funciones dedicadas de siempre
     (germenesUrinariosEfectivos) por compatibilidad — germenesEfectivos()
     de abajo lo redirige ahí. */
  var GERMENES_POR_TIPO_BASE = {
    hemocultivo: GERMENES_HEMOCULTIVO_BASE, respiratorio: GERMENES_RESPIRATORIO_BASE,
    faringeo: GERMENES_FARINGEO_BASE, otico: GERMENES_OTICO_BASE,
    piel_heridas: GERMENES_PIEL_HERIDAS_BASE, vaginal: GERMENES_VAGINAL_BASE,
    coprocultivo: GERMENES_COPROCULTIVO_BASE
  };
  var GERMENES_POR_TIPO_FRECUENTES = {
    hemocultivo: GERMENES_HEMOCULTIVO_FRECUENTES, respiratorio: GERMENES_RESPIRATORIO_FRECUENTES,
    faringeo: GERMENES_FARINGEO_FRECUENTES, otico: GERMENES_OTICO_FRECUENTES,
    piel_heridas: GERMENES_PIEL_HERIDAS_FRECUENTES, vaginal: GERMENES_VAGINAL_FRECUENTES,
    coprocultivo: GERMENES_COPROCULTIVO_FRECUENTES
  };

  /* Versión genérica de germenesUrinariosEfectivos()/crearGermenUrinarioPersonalizado()
     para cualquier tipo de muestra — "urocultivo" sigue viviendo en
     tenant.germenesUrinariosPersonalizados (el campo de siempre, para no
     migrar datos de laboratorios que ya lo vienen usando); los demás tipos
     nuevos usan tenant.germenesPersonalizadosPorTipo[tipo], una sola
     bandeja compartida para todos los tipos de muestra que se agreguen de
     aquí en adelante. */
  function germenesEfectivos(tenant, tipo) {
    if (tipo === "urocultivo") return germenesUrinariosEfectivos(tenant);
    var base = GERMENES_POR_TIPO_BASE[tipo] || [];
    var custom = (tenant && tenant.germenesPersonalizadosPorTipo && tenant.germenesPersonalizadosPorTipo[tipo]) || [];
    return base.concat(custom);
  }
  function germenesFrecuentes(tipo) {
    if (tipo === "urocultivo") return GERMENES_URINARIOS_FRECUENTES;
    return GERMENES_POR_TIPO_FRECUENTES[tipo] || [];
  }
  // Antes usaba un único orden de grupos genérico para TODOS los tipos de
  // muestra ("Bacilos Gram Negativos" / "Cocos Gram Positivos" / "Hongos
  // / Levaduras") — pero coprocultivo agrupa sus patógenos distinto
  // ("Enterobacterias Patógenas" / "Otros Patógenos Entéricos"), ninguno
  // de esos nombres coincidía con el orden genérico, así que NINGÚN
  // botón de selección rápida llegaba a mostrarse ahí (bug real detectado
  // al revisar este módulo: la fila de "Germen aislado — selección
  // rápida" de Coprocultivo salía completamente vacía). Ahora el orden se
  // calcula solo, por el orden en que aparecen los grupos en el catálogo
  // base de cada tipo — nunca más se queda desincronizado al agregar un
  // tipo de muestra o un grupo nuevo (ej. "Otros Microorganismos" en
  // vaginal, "Otros Patógenos Respiratorios" en respiratorio).
  function germenesGruposOrden(tipo) {
    if (tipo === "urocultivo") return GERMENES_URINARIOS_GRUPOS_ORDEN;
    var base = GERMENES_POR_TIPO_BASE[tipo];
    if (!base) return [];
    var orden = [];
    base.forEach(function (g) { if (g.grupo && orden.indexOf(g.grupo) === -1) orden.push(g.grupo); });
    return orden;
  }
  function crearGermenPersonalizado(tenant, tipo, nombre) {
    if (tipo === "urocultivo") return crearGermenUrinarioPersonalizado(tenant, nombre);
    tenant.germenesPersonalizadosPorTipo = tenant.germenesPersonalizadosPorTipo || {};
    tenant.germenesPersonalizadosPorTipo[tipo] = tenant.germenesPersonalizadosPorTipo[tipo] || [];
    var base = (nombre || "").trim();
    var existente = germenesEfectivos(tenant, tipo).filter(function (g) { return g.nombre.toLowerCase() === base.toLowerCase(); })[0];
    if (existente) return existente;
    var codigo = "GRM_" + Date.now().toString(36).toUpperCase().slice(-6);
    var nuevo = { codigo: codigo, nombre: base };
    tenant.germenesPersonalizadosPorTipo[tipo].push(nuevo);
    return nuevo;
  }

  /* No permite borrar una categoría que todavía tiene exámenes propios
     asignados, para no dejar exámenes "huérfanos" apuntando a una sección
     que ya no existe. Devuelve el número de exámenes que la están usando
     (0 si se pudo eliminar). */
  function eliminarSeccionPersonalizada(tenant, seccionId) {
    var enUso = (tenant.examenesPersonalizados || []).filter(function (e) { return e.seccion === seccionId; }).length;
    if (enUso) return enUso;
    if (tenant.seccionesPersonalizadas) tenant.seccionesPersonalizadas = tenant.seccionesPersonalizadas.filter(function (s) { return s.id !== seccionId; });
    return 0;
  }

  function examenPorId(id) {
    return EXAMENES.filter(function (e) { return e.id === id; })[0];
  }

  /* Un laboratorio puede dejar de ofrecer un examen de FÁBRICA (compartido
     con todo BIOsoft) sin afectar a los demás laboratorios — ej. porque ya
     no lo procesa o lo reemplazó por una versión propia con otro nombre
     (caso real: reemplazar "Cuadro Hemático (Hemograma IV)" por un
     "Hemograma V" propio). No aplica a exámenes propios (esos se borran
     directo con eliminarExamenPersonalizado) ni afecta órdenes ya creadas
     con ese examen — solo dejan de ofrecerse para órdenes/cotizaciones
     NUEVAS (ver examenesDisponibles). */
  function ocultarExamenFabrica(tenant, examId) {
    tenant.examenesOcultos = tenant.examenesOcultos || [];
    if (tenant.examenesOcultos.indexOf(examId) === -1) tenant.examenesOcultos.push(examId);
  }
  function mostrarExamenFabrica(tenant, examId) {
    if (tenant.examenesOcultos) tenant.examenesOcultos = tenant.examenesOcultos.filter(function (id) { return id !== examId; });
  }
  function examenOculto(tenant, examId) {
    return !!(tenant && tenant.examenesOcultos && tenant.examenesOcultos.indexOf(examId) !== -1);
  }

  /* Excepción puntual a tenant.catalogoSoloPropios ("Mostrar solo mis
     exámenes", ver examenesDisponibles): un laboratorio que ya subió su
     propio catálogo puede igual querer seguir ofreciendo UNO que otro
     examen de fábrica de BIOsoft (ej. Hemograma, Uroanálisis,
     Coproanálisis) porque prefiere su plantilla de resultados ya
     diseñada, sin tener que recrearlo a mano como examen propio — lo que
     le haría perder justamente esa plantilla. Solo tiene efecto mientras
     catalogoSoloPropios esté activo; con el interruptor apagado el
     catálogo de fábrica completo ya se ofrece igual. 100% reversible. */
  function incluirExamenFabricaEnSoloPropios(tenant, examId) {
    tenant.examenesFabricaIncluidos = tenant.examenesFabricaIncluidos || [];
    if (tenant.examenesFabricaIncluidos.indexOf(examId) === -1) tenant.examenesFabricaIncluidos.push(examId);
  }
  function quitarExamenFabricaDeSoloPropios(tenant, examId) {
    if (tenant.examenesFabricaIncluidos) tenant.examenesFabricaIncluidos = tenant.examenesFabricaIncluidos.filter(function (id) { return id !== examId; });
  }
  function examenFabricaIncluidoEnSoloPropios(tenant, examId) {
    return !!(tenant && tenant.examenesFabricaIncluidos && tenant.examenesFabricaIncluidos.indexOf(examId) !== -1);
  }

  /* Todo el catálogo, más los exámenes 100% propios del laboratorio, con el
     nombre/método que cada laboratorio haya personalizado (ver
     renombrarExamen/cambiarMetodoExamen) — para listados/buscadores que
     necesitan mostrar el catálogo completo ya "vestido" con esos ajustes.
     Incluye los exámenes de fábrica que el laboratorio ocultó (para que el
     editor de catálogo los siga mostrando y se puedan reactivar) — usa
     examenesDisponibles() en su lugar donde se eligen exámenes para una
     orden/cotización nueva. */
  function examenesEfectivos(tenant) {
    if (!tenant) return EXAMENES;
    var propios = tenant.examenesPersonalizados || [];
    return EXAMENES.concat(propios).map(function (e) { return examenEfectivo(e.id, tenant); });
  }

  // Normaliza un nombre de examen para comparar duplicados (sin tildes,
  // mayúsculas ni espacios de más) — "Colesterol Total" y "colesterol  total"
  // deben detectarse como el mismo examen.
  function normalizarNombreExamen(nombre) {
    return (nombre || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim().replace(/\s+/g, " ");
  }
  // Busca, entre los exámenes que el laboratorio de verdad puede ELEGIR
  // hoy (examenesDisponibles — ver nota en gruposExamenesDuplicados sobre
  // por qué no es examenesEfectivos), cuáles tienen el MISMO nombre que
  // "nombre" — para avisar ANTES de crear o importar por Excel un examen
  // que terminaría duplicando uno que ya existe (ej. crear "Colesterol
  // Total" propio cuando BIOsoft ya trae uno con ese nombre). Sin este
  // aviso, el laboratorio termina con dos exámenes distintos para lo mismo
  // y, si alguna orden llega a incluir ambos por error, ese examen sale
  // impreso DOS VECES en el informe de resultados.
  function examenesConMismoNombre(tenant, nombre, excluirId) {
    var buscado = normalizarNombreExamen(nombre);
    if (!buscado) return [];
    return examenesDisponibles(tenant).filter(function (e) { return e.id !== excluirId && normalizarNombreExamen(e.nombre) === buscado; });
  }
  // Todos los grupos de 2+ exámenes con el mismo nombre que YA existen hoy
  // en el catálogo efectivo del laboratorio — para señalarlos en la
  // pantalla de Catálogo y que el laboratorio pueda revisarlos/eliminar el
  // que sobra, aunque hayan quedado duplicados desde antes de este aviso
  // (ej. una Plantilla de Excel subida hace tiempo que repitió un examen
  // que BIOsoft ya traía de fábrica).
  //
  // Se revisa sobre examenesDisponibles() (lo que de verdad se puede
  // ELEGIR en una orden/cotización nueva), no sobre el catálogo completo:
  // con "Mostrar solo mis exámenes (Excel/propios)" activado, el catálogo
  // de fábrica queda oculto y nunca puede entrar en la misma orden que un
  // examen propio — un "duplicado" contra fábrica en ese modo no es un
  // problema real (nunca saldría dos veces en un informe) y solo
  // confundía al laboratorio con una alerta sobre algo que ni siquiera
  // está usando. Igual pasa con un examen de fábrica que el laboratorio ya
  // ocultó a mano (examenesOcultos): tampoco puede colarse en una orden
  // nueva. Solo quedan como duplicado real dos exámenes que SÍ se pueden
  // elegir juntos hoy.
  function gruposExamenesDuplicados(tenant) {
    var porNombre = {};
    examenesDisponibles(tenant).forEach(function (e) {
      var k = normalizarNombreExamen(e.nombre);
      if (!k) return;
      (porNombre[k] = porNombre[k] || []).push(e);
    });
    return Object.keys(porNombre).map(function (k) { return porNombre[k]; }).filter(function (g) { return g.length > 1; });
  }

  /* Los exámenes que realmente se pueden elegir para una orden o cotización
     NUEVA: el catálogo efectivo, sin los exámenes de fábrica que el
     laboratorio ocultó.

     tenant.catalogoSoloPropios (interruptor en Configuración → Catálogo,
     pensado para el laboratorio que subió su propio Excel de exámenes y
     precios y no quiere que se mezcle con el catálogo de fábrica de
     BIOsoft que todo laboratorio trae por defecto): si está activo, se
     ignora el catálogo de fábrica COMPLETO (sin importar lo que cada
     examen tenga en examenesOcultos) y solo quedan los exámenes propios
     del laboratorio — los creados a mano y los que llegaron por Excel
     (ver subirExcelExamenes en views-admin.js, que los marca con
     e.origen = "excel") — MÁS los exámenes puntuales de fábrica que el
     laboratorio haya decidido seguir ofreciendo con
     incluirExamenFabricaEnSoloPropios (tenant.examenesFabricaIncluidos),
     para el caso de querer mantener uno que otro con su plantilla
     original de BIOsoft (ej. Hemograma, Uroanálisis, Coproanálisis).
     Apagarlo vuelve a mostrar todo de inmediato, sin
     perder ningún dato — ni el catálogo de fábrica ni los exámenes
     propios se borran, solo se deja de ofrecer uno de los dos grupos. */
  function examenesDisponibles(tenant) {
    if (!tenant) return EXAMENES;
    if (tenant.catalogoSoloPropios) {
      var incluidos = tenant.examenesFabricaIncluidos || [];
      return examenesEfectivos(tenant).filter(function (e) {
        return esExamenPropio(e.id, tenant) || (incluidos.indexOf(e.id) !== -1 && !examenOculto(tenant, e.id));
      });
    }
    return examenesEfectivos(tenant).filter(function (e) { return !examenOculto(tenant, e.id); });
  }

  function tuboInfo(key) {
    return TUBOS[key] || { nombre: key || "No especificado", color: "#94a3b8" };
  }

  /* Un laboratorio puede configurar UNA moneda adicional para su cotizador
     (tenant.monedaAdicional = { codigo, tasa }), útil sobre todo en
     Venezuela/Ecuador donde el cliente quiere ver el equivalente en otra
     moneda.

     "tasa" SIEMPRE se digita como la publica el Banco Central (o cualquier
     casa de cambio): cuántas unidades de la moneda LOCAL equivalen a 1
     unidad de la moneda DURA — ej. "787,5196 Bs por 1 USD" — sin importar
     cuál de las dos sea la moneda en la que el laboratorio tiene cargados
     sus precios (tenant.monedaBase). Antes "tasa" se interpretaba siempre
     como "cuántos [base] = 1 [adicional]", lo cual daba un resultado
     absurdo (dividido al revés) apenas la moneda base fuera la dura y la
     adicional la local — ej. precios en USD con una moneda adicional Bs
     (caso real: Yamdan) calculaba $4 ≈ 0,005 Bs en vez de ≈ 3.150 Bs.
     Ahora se detecta cuál de las dos monedas configuradas es la dura
     (USD/EUR) y se multiplica o divide según corresponda — el número que
     el laboratorio digita es siempre el mismo que ve publicado, sin
     importar en qué moneda tenga sus precios. Si ninguna de las dos es una
     moneda dura reconocida (ej. Bs vs COP), se mantiene el sentido
     original (cuántos [base] = 1 [adicional]) por no haber una dirección
     "natural" clara. Devuelve "" si no hay ninguna configurada, para poder
     concatenar siempre sin condicionales. */
  var MONEDAS_DURAS = ["USD", "EUR"];
  // Valor NUMÉRICO puro de la conversión (sin formatear a texto) — lo usa
  // fmtMonedaAdicional() de abajo para el texto informativo de siempre
  // ("~ 1.715,78 VES"), y también un recibo que necesite mostrar ese
  // monto convertido como la cifra GRANDE/principal (ej. el recibo de pago
  // en Venezuela, donde el bolívar debe verse primero aunque el
  // laboratorio tenga sus precios cargados en dólares). Devuelve null si
  // no hay moneda adicional configurada, para poder distinguirlo de un
  // monto que sí se pudo convertir pero dio 0.
  function convertirMonedaAdicional(tenant, montoBase) {
    var m = tenant && tenant.monedaAdicional;
    if (!m || !m.codigo || !m.tasa) return null;
    var base = monedaBaseLabel(tenant);
    var baseEsDura = MONEDAS_DURAS.indexOf(base) !== -1;
    var adicionalEsDura = MONEDAS_DURAS.indexOf(m.codigo) !== -1;
    return (baseEsDura && !adicionalEsDura) ? montoBase * m.tasa : montoBase / m.tasa;
  }
  function fmtMonedaAdicional(tenant, montoBase) {
    var valor = convertirMonedaAdicional(tenant, montoBase);
    if (valor === null) return "";
    // "~" y no "≈": este texto termina impreso en PDFs con las fuentes base
    // de jsPDF (Helvetica/WinAnsi), que no soportan "≈" — sale como un
    // carácter corrupto (bug real reportado, ver la nota en
    // pdf-contrato.js sobre no usar caracteres fuera de WinAnsi).
    return "~ " + valor.toLocaleString("es-CO", { maximumFractionDigits: 2 }) + " " + tenant.monedaAdicional.codigo;
  }

  /* "Súper Caja": varias monedas de pago configurables por laboratorio
     (tenant.monedasCaja = [{codigo, tasa}]), pensadas para laboratorios de
     Venezuela donde el cliente paga UNA misma orden combinando bolívares +
     dólares + pesos colombianos + varios métodos de pago en un solo cobro
     (ver el componente de pago en ui.js y su uso en "Registrar Pago" /
     "Agregar Abono" en views-orders.js, que la pantalla de Caja reutiliza
     tal cual). Es independiente de tenant.monedaAdicional (el equivalente
     informativo de siempre en cotizaciones/PDFs, que sigue funcionando
     igual) — un laboratorio puede tener solo una, solo la otra, o ambas.
     Misma convención de "tasa" que monedaAdicional, para no obligar al
     laboratorio a aprender dos reglas distintas: cuántas unidades de esa
     moneda equivalen a 1 unidad de la moneda DURA (USD/EUR) entre ella y
     la moneda base (tenant.monedaBase). */
  function monedasCajaEfectivas(tenant) {
    var lista = (tenant && Array.isArray(tenant.monedasCaja)) ? tenant.monedasCaja : [];
    return lista.filter(function (m) { return m && m.codigo && m.tasa > 0; });
  }
  // Todas las monedas en las que un laboratorio puede recibir pago: su
  // moneda base, más las configuradas en "Monedas para la Súper Caja"
  // (tenant.monedasCaja) y, si todavía no está ahí, la "moneda adicional"
  // clásica del Cotizador (tenant.monedaAdicional) — exactamente la misma
  // lista que arma monedasDisponiblesPago() en ui.js para el widget de
  // pago multi-moneda, para que CUALQUIER pantalla que necesite mostrar
  // "en qué monedas se puede pagar" (Nueva Orden, Caja, recibos) use
  // siempre la misma fuente y nunca se vea distinta entre pantallas.
  function monedasPagoEfectivas(tenant) {
    var base = monedaBaseLabel(tenant);
    var extra = monedasCajaEfectivas(tenant).filter(function (m) { return m.codigo !== base; });
    var yaIncluida = {};
    extra.forEach(function (m) { yaIncluida[m.codigo] = true; });
    var adicional = tenant && tenant.monedaAdicional;
    if (adicional && adicional.codigo && adicional.tasa && adicional.codigo !== base && !yaIncluida[adicional.codigo]) {
      extra = extra.concat([{ codigo: adicional.codigo, tasa: adicional.tasa }]);
    }
    return [{ codigo: base, tasa: 1 }].concat(extra);
  }
  // Monto en la moneda BASE del laboratorio que equivale a 1 unidad de
  // "moneda" — reutiliza la MISMA fórmula ya probada de
  // convertirMonedaAdicional (tratando temporalmente a "moneda" como si
  // fuera la moneda adicional del tenant), para no duplicar en dos sitios
  // la lógica de cuál de las dos es la moneda "dura".
  function convertirBaseAMonedaCaja(tenant, moneda, montoEnBase) {
    if (!moneda || !moneda.codigo) return null;
    var base = monedaBaseLabel(tenant);
    if (moneda.codigo === base) return montoEnBase;
    if (!moneda.tasa) return null;
    return convertirMonedaAdicional({ monedaBase: base, monedaAdicional: moneda }, montoEnBase);
  }
  // La operación inversa: cuánto es, en la moneda base del laboratorio, un
  // monto recibido en "moneda" — lo que en realidad necesita la Súper Caja
  // para sumar en una sola unidad los abonos recibidos en varias monedas.
  function convertirMonedaCajaABase(tenant, moneda, montoEnEsaMoneda) {
    if (!moneda || !moneda.codigo) return montoEnEsaMoneda;
    var base = monedaBaseLabel(tenant);
    if (moneda.codigo === base) return montoEnEsaMoneda;
    if (!moneda.tasa) return null;
    var unoEnEsaMoneda = convertirBaseAMonedaCaja(tenant, moneda, 1);
    return unoEnEsaMoneda ? montoEnEsaMoneda / unoEnEsaMoneda : null;
  }

  /* El equivalente de un monto en TODAS las monedas configuradas para
     recibir pago (tenant.monedasCaja de la "Súper Caja" + la "moneda
     adicional" clásica si no está ya ahí — ver monedasPagoEfectivas más
     arriba), no solo en una — para que una cotización/recibo/factura que
     muestre un equivalente en otra moneda lo muestre en TODAS las que el
     laboratorio tenga configuradas (bug real reportado: un laboratorio
     con COP y VES en su Súper Caja solo veía el equivalente en VES en
     sus cotizaciones — "moneda adicional" nunca se enteraba de las demás
     monedas de la Súper Caja). Antes esta lógica solo vivía, duplicada,
     dentro de views-orders.js (equivalentesTodasMonedasTexto) — ahora
     vive acá para que CUALQUIER pantalla o PDF pueda reutilizarla.
     equivalentesOtrasMonedas() devuelve la lista cruda (por si quien
     llama necesita el valor numérico, o armar su propio layout línea por
     línea); textoEquivalentesOtrasMonedas() la arma ya unida en un solo
     texto, lista para imprimir. */
  function equivalentesOtrasMonedas(tenant, montoBase) {
    var base = monedaBaseLabel(tenant);
    var otras = monedasPagoEfectivas(tenant).filter(function (m) { return m.codigo !== base; });
    return otras.map(function (m) {
      var v = convertirBaseAMonedaCaja(tenant, m, montoBase || 0);
      return (v === null || v === undefined || isNaN(v)) ? null : { codigo: m.codigo, valor: v, texto: m.codigo + " " + v.toLocaleString("es-CO", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) };
    }).filter(Boolean);
  }
  // "~" y no "≈" por defecto (ver fmtMonedaAdicional): este texto puede
  // terminar impreso en un PDF con las fuentes base de jsPDF, que no
  // soportan "≈" — quien llama desde una pantalla HTML puede pasar "≈"
  // como prefijo si lo prefiere.
  function textoEquivalentesOtrasMonedas(tenant, montoBase, prefijo) {
    var lista = equivalentesOtrasMonedas(tenant, montoBase);
    if (!lista.length) return "";
    return (prefijo || "~") + " " + lista.map(function (x) { return x.texto; }).join("  ·  ");
  }

  /* Copago: la parte del valor de una orden que, aunque pertenezca a un
     convenio (empresa aliada, EPS, etc.), el PACIENTE paga directamente de
     su bolsillo — el resto queda a cargo del convenio (a crédito, ver
     tenant.reciboConvenioComoCredito en views-orders.js). No todos los
     convenios tienen copago: se activa puntualmente por convenio
     (convenio.tieneCopago) con un valor fijo o un % sobre el total (ver
     "Nuevo Convenio / Tarifa" -> abrirFormConvenio en views-cotizador.js).
     Nunca puede superar el valor total de la orden (ej. un copago fijo
     configurado en $50.000 sobre una orden de $30.000 se topa en $30.000,
     no tendría sentido "copagar" más de lo que cuesta la orden). */
  function calcularCopago(convenio, valorTotal) {
    if (!convenio || !convenio.tieneCopago || !convenio.copagoValor || !valorTotal) return 0;
    var valor = convenio.copagoTipo === "porcentaje" ? valorTotal * (convenio.copagoValor / 100) : convenio.copagoValor;
    return Math.max(0, Math.min(Math.round(valor), valorTotal));
  }

  /* Pagos parciales (abonos): cuánto debe pagar en EFECTIVO el paciente
     por esta orden — nunca la parte que ya quedó a crédito de un convenio
     (esa se cobra aparte, ver "Cartera de Clientes"). Se basa en cómo
     quedó ARREGLADO el pago la primera vez que se confirmó (order.pago:
     tieneCopago/esCredito/valorCopago, ver abrirReciboOrden en
     views-orders.js) — no se recalcula contra el convenio actual, para
     que un cambio posterior en su configuración de copago no altere lo
     que ya se le cobró a un paciente en el pasado. Si la orden todavía no
     tiene ningún pago confirmado, se asume que se debe el valor completo
     (aún no se sabe si tendrá copago o será 100% crédito). */
  function montoAdeudarPaciente(order) {
    if (!order || !order.pago) return (order && order.valorCobrar) || 0;
    if (order.pago.tieneCopago) return order.pago.valorCopago || 0;
    if (order.pago.esCredito) return 0;
    return order.valorCobrar || 0;
  }
  /* Suma de todos los abonos (pagos parciales) registrados para la orden
     — ver "Agregar Abono" en views-orders.js. order.abonos siempre
     incluye el primer pago confirmado (completo o parcial) como su
     primer elemento, así que esto SIEMPRE refleja el total realmente
     recibido hasta ahora, sin importar en cuántas partes se haya pagado. */
  function totalAbonado(order) {
    return ((order && order.abonos) || []).reduce(function (a, x) { return a + (x.monto || 0); }, 0);
  }
  /* Cuánto le sigue debiendo el paciente en efectivo a esta orden —
     nunca negativo (un abono de más se topa aquí en $0, no en saldo a
     favor; BIOsoft todavía no maneja saldos a favor). */
  function saldoPendienteOrden(order) {
    return Math.max(0, montoAdeudarPaciente(order) - totalAbonado(order));
  }

  /* Código de consulta pública de resultados (ver "Página Web" en
     Configuración y sitio-web.js): se genera UNA vez, al crear la orden,
     y es lo que el paciente usa junto a su documento para ver/descargar su
     resultado desde la página web del laboratorio, sin tener que llamar ni
     escribir — ver resultadosPublicos en firestore.rules. 6 dígitos
     numéricos (como una clave de verificación de banco o de WhatsApp: fácil
     de leer y de digitar desde un papel o una foto del recibo). Que nunca
     se repita NO depende de esto (6 dígitos solos se agotarían rápido) —
     lo garantiza S.reservarCodigoConsulta en store.js, que reclama el
     código en una colección aparte de Firestore (codigosConsulta) y
     reintenta con uno nuevo si ya estaba tomado, antes de asignarlo a la
     orden. */
  function generarCodigoConsulta() {
    var out = "";
    for (var i = 0; i < 6; i++) out += Math.floor(Math.random() * 10);
    return out;
  }

  /* En qué moneda tiene el laboratorio cargados TODOS sus precios (la moneda
     "base") — no siempre es la moneda oficial de su país: un laboratorio
     venezolano puede manejar sus precios en Bs. o directo en USD (muy común
     por la inflación), así que se deja elegir explícitamente en
     tenant.monedaBase; si nunca lo eligió, se usa un valor por país solo
     como sugerencia inicial razonable. Se usa únicamente para el RÓTULO que
     ve el usuario junto a sus precios (ej. "Precio (Bs)") — nunca cambia el
     número guardado, que siempre es el mismo tal como se digitó. */
  var MONEDA_BASE_SUGERIDA_POR_PAIS = { CO: "COP", VE: "Bs", EC: "USD", MX: "MXN" };
  function monedaBaseLabel(tenant) {
    if (tenant && tenant.monedaBase) return tenant.monedaBase;
    return MONEDA_BASE_SUGERIDA_POR_PAIS[tenant && tenant.pais] || "COP";
  }
  // Cuántos decimales tiene REALMENTE un número — para no forzar siempre
  // "2" en toLocaleString y así terminar recortando precios que el cliente
  // cargó con más decimales (típico al convertir/calcular precios en
  // bolívares, donde 2 decimales se quedan cortos) — caso real reportado:
  // un cliente carga precios con 3-4 decimales y el PDF los mostraba
  // redondeados a 2, así que la suma de las filas impresas ya no coincidía
  // con el total impreso (cada fila perdía unos centavos al redondear antes
  // de sumar). Antes de contar los decimales, se redondea a "max" — un
  // monto que viene de SUMAR varios pagos o de convertir de moneda (ej. la
  // Caja) casi siempre trae ruido de coma flotante (19.2 puede terminar
  // guardado como 19.200000000000003), y sin este redondeo ese ruido se
  // cuela como si fueran "decimales reales" y se ve feo (otro caso real
  // reportado: "USD 19,200000" en vez de "USD 19,20"). String(n) en JS ya
  // da la representación más corta que reproduce el mismo número (no
  // inventa decimales de más), así que esto simplemente cuenta los que el
  // número YA tiene, una vez limpio.
  function decimalesReales(n, max) {
    max = max == null ? 6 : max;
    var factor = Math.pow(10, max);
    var limpio = Math.round(Math.abs(n) * factor) / factor;
    var s = String(limpio);
    if (s.indexOf("e") !== -1 || s.indexOf("E") !== -1) return max; // número muy pequeño/grande en notación científica
    var i = s.indexOf(".");
    var dec = i === -1 ? 0 : s.length - i - 1;
    return Math.min(dec, max);
  }
  // Cuántos decimales usar para UNA moneda en particular — cada
  // laboratorio puede fijarlo explícitamente (Cotizador → "Tu moneda y la
  // tasa de cambio" / "Monedas para la Súper Caja"), moneda por moneda,
  // porque a unos les gusta ver el precio completo con todos sus
  // decimales y a otros les estorban (caso real pedido: "que cada
  // laboratorio pueda elegir la cantidad de decimales en cada moneda").
  // null = no lo configuró, así que se sigue usando el comportamiento
  // automático de siempre (ver fmtMonedaBase/fmtEnMoneda) — ningún
  // laboratorio que nunca toque esto nota ningún cambio.
  function decimalesConfigurados(tenant, codigoMoneda) {
    var mapa = tenant && tenant.decimalesMoneda;
    if (!mapa || typeof mapa[codigoMoneda] !== "number") return null;
    return Math.max(0, Math.min(8, Math.round(mapa[codigoMoneda])));
  }
  // Formato de dinero en la moneda BASE del laboratorio (precios, totales,
  // recibos, facturas...) — usado en vez de un "$" suelto específicamente
  // para Venezuela: un laboratorio venezolano trabaja todo el tiempo con
  // varias monedas a la vez (bolívares, dólares, pesos colombianos en la
  // frontera) y un simple "$" ahí es ambiguo — el cliente no sabe si es
  // pesos o dólares (caso real reportado). Con el código de la moneda
  // siempre al lado (Bs/USD/COP, según tenant.monedaBase) no hay forma de
  // confundirse. Colombia/Ecuador/México NO cambian — ahí "$" nunca fue
  // ambiguo (una sola moneda relevante en el día a día del laboratorio),
  // así que se ven exactamente igual que siempre. Los precios enteros
  // siguen sin ",00" de sobra, y los que sí tienen decimales muestran TODOS
  // los que de verdad tienen (mínimo 2, como cualquier reporte financiero),
  // nunca recortados a 2 si el cliente cargó más (ver decimalesReales) —
  // TODO esto solo mientras el laboratorio no haya fijado explícitamente
  // los decimales de su moneda base (ver decimalesConfigurados): si lo
  // hizo, manda esa cantidad siempre, sin excepción, y el monto se
  // REDONDEA de verdad a esos decimales (no solo visualmente) para que
  // sumas de varios montos cuadren exacto con el total mostrado — el
  // mismo criterio "a lo pro" de una empresa grande.
  function fmtMonedaBase(tenant, n) {
    n = n || 0;
    var codigo = monedaBaseLabel(tenant);
    var decFijo = decimalesConfigurados(tenant, codigo);
    var dec, valor;
    if (decFijo != null) {
      dec = decFijo;
      var factor = Math.pow(10, dec);
      valor = Math.round(n * factor) / factor;
    } else {
      dec = Math.round(n) === n ? 0 : Math.max(2, decimalesReales(n, 6));
      valor = n;
    }
    var texto = valor.toLocaleString("es-CO", { minimumFractionDigits: dec, maximumFractionDigits: dec });
    if (tenant && tenant.pais === "VE") return codigo + " " + texto;
    return "$" + texto;
  }
  // Formato de dinero en UNA MONEDA EN PARTICULAR (no necesariamente la
  // base del laboratorio) — lo usan los reportes que desglosan montos por
  // moneda de pago (Cierre de Caja, Cartera, Facturación, la pantalla de
  // Caja…). Por defecto siempre 2 decimales fijos, como cualquier reporte
  // financiero; si el laboratorio fijó los decimales de ESA moneda
  // (decimalesConfigurados), se respeta esa cantidad y se redondea de
  // verdad el monto — mismo criterio que fmtMonedaBase, para que la Caja
  // "cuadre" exacto con lo que el cajero contó físicamente.
  function fmtEnMoneda(tenant, codigo, n) {
    n = n || 0;
    var dec = decimalesConfigurados(tenant, codigo);
    if (dec == null) dec = 2;
    var factor = Math.pow(10, dec);
    var valor = Math.round(n * factor) / factor;
    return (codigo || "") + " " + valor.toLocaleString("es-CO", { minimumFractionDigits: dec, maximumFractionDigits: dec });
  }

  /* IVA (Impuesto al Valor Agregado) — tenant.cobraIva (activarlo o no) y
     tenant.porcentajeIva (el %, editable libremente) se configuran en
     Configuración → Operación → "Impuestos" (ver views-admin.js). El
     porcentaje sugerido por país es solo el valor INICIAL que se le
     propone a un laboratorio que todavía no lo ha definido — una vez que
     lo guarda, tenant.porcentajeIva manda siempre, sin importar si cambia
     la tarifa oficial de su país más adelante (cada laboratorio decide
     cuándo actualizarlo). */
  var PORCENTAJE_IVA_SUGERIDO_POR_PAIS = { CO: 19, EC: 15, VE: 16, MX: 16 };
  function porcentajeIvaSugerido(pais) { return PORCENTAJE_IVA_SUGERIDO_POR_PAIS[pais] || 0; }

  /* El nombre del impuesto también es editable (tenant.nombreImpuesto) —
     no es lo mismo en todos los países ("IVA" en Colombia/Ecuador/
     Venezuela hoy, pero mañana BIOsoft puede llegar a un país donde se
     llame distinto, ej. "IGV" o "ITBIS"), y algunos laboratorios necesitan
     dejarlo dicho tal cual lo exige su régimen tributario (ej. "IVA
     (Excluido)" para servicios de salud exentos en Colombia, en vez de
     ocultar la línea por completo). "IVA" es solo la sugerencia inicial —
     una vez guardado, tenant.nombreImpuesto manda siempre. */
  var NOMBRE_IMPUESTO_SUGERIDO_POR_PAIS = { CO: "IVA", EC: "IVA", VE: "IVA", MX: "IVA" };
  function nombreImpuestoSugerido(pais) { return NOMBRE_IMPUESTO_SUGERIDO_POR_PAIS[pais] || "IVA"; }
  function nombreImpuesto(tenant) {
    return (tenant && tenant.nombreImpuesto && tenant.nombreImpuesto.trim()) || nombreImpuestoSugerido(tenant && tenant.pais);
  }

  /* Descompone un monto que YA incluye el IVA (el Valor a Cobrar de la
     orden, exactamente lo que paga el paciente — nunca cambia) en
     Subtotal + IVA + Total, para mostrarlo desglosado en el Recibo de
     Pago / Factura. A propósito NUNCA se suma el IVA como un cargo
     adicional sobre el total: eso obligaría a tocar cada cálculo de
     abonos/saldo/cartera de todo el sistema, que siempre asume que
     order.valorCobrar es el monto final — en vez de eso, el IVA sale
     "incluido en el precio" (como ya es costumbre en servicios al
     consumidor en Colombia/Ecuador/Venezuela), solo se discrimina para
     que el documento se vea profesional. Si el laboratorio no activó
     "Cobrar IVA", devuelve el mismo monto como "subtotal" sin IVA, para
     poder usar este mismo resultado siempre sin condicionales en el PDF. */
  function desgloseIva(tenant, montoConIvaIncluido) {
    var total = montoConIvaIncluido || 0;
    var pct = (tenant && tenant.cobraIva) ? (tenant.porcentajeIva || 0) : 0;
    if (!pct) return { subtotal: total, iva: 0, total: total, porcentaje: 0 };
    var subtotal = total / (1 + pct / 100);
    return { subtotal: subtotal, iva: total - subtotal, total: total, porcentaje: pct };
  }

  /* Convierte un monto en la moneda BASE del laboratorio a bolívares —
     usado en los documentos de pago de Venezuela, donde por norma fiscal
     el total SIEMPRE debe verse en Bs, sin importar en qué moneda tenga
     el laboratorio cargados sus precios (ver monedaBaseLabel más arriba).
     Si la moneda base YA es bolívares, es el mismo monto tal cual. Si es
     otra (típicamente USD), hace falta que el laboratorio tenga
     configurada su "Moneda Adicional" (Cotizador → Lista de Precios) EN
     bolívares, con una tasa — si no la configuró, devuelve null (no hay
     forma de saber el equivalente) para que quien llama decida cómo
     avisarlo, en vez de inventar un número. */
  function esCodigoBolivar(codigo) { return /^(bs|ves)/i.test(codigo || ""); }
  function montoEnBolivares(tenant, montoEnMonedaBase) {
    var base = monedaBaseLabel(tenant);
    if (esCodigoBolivar(base)) return montoEnMonedaBase;
    var m = tenant && tenant.monedaAdicional;
    if (!m || !esCodigoBolivar(m.codigo) || !m.tasa) return null;
    return convertirMonedaAdicional(tenant, montoEnMonedaBase);
  }

  /* Texto corto y discreto con la tasa de cambio configurada (la misma de
     Cotizador → Lista de Precios), para dejarla visible — pero sin
     resaltar — junto al monto en bolívares de un documento de pago. "~" y
     no "≈" por la misma razón de siempre: las fuentes base de jsPDF no
     soportan "≈" (ver la nota en fmtMonedaAdicional más arriba). Devuelve
     "" si no hay moneda adicional configurada. */
  function textoTasaCambio(tenant) {
    var m = tenant && tenant.monedaAdicional;
    if (!m || !m.codigo || !m.tasa) return "";
    var base = monedaBaseLabel(tenant);
    var baseEsDura = MONEDAS_DURAS.indexOf(base) !== -1;
    var dura = baseEsDura ? base : m.codigo;
    var local = baseEsDura ? m.codigo : base;
    return "Tasa: 1 " + dura + " = " + m.tasa.toLocaleString("es-CO", { maximumFractionDigits: 4 }) + " " + local;
  }

  /* Un resultado numérico a veces se reporta como un rango (ej. "6-8 x
     campo" en un sedimento urinario) en vez de un solo número — se
     necesitan AMBOS extremos para compararlos contra el rango de
     referencia (ver calcularFlag), no solo el primero. Devuelve
     { lo, hi } (iguales si el valor es un solo número) o null si no se
     pudo leer ningún número. */
  function extremosNumericos(valor) {
    var texto = String(valor).trim();
    var m = texto.match(/^(-?\d+(?:[.,]\d+)?)\s*-\s*(\d+(?:[.,]\d+)?)$/);
    if (m) {
      var a = parseFloat(m[1].replace(",", ".")), b = parseFloat(m[2].replace(",", "."));
      if (!isNaN(a) && !isNaN(b)) return { lo: Math.min(a, b), hi: Math.max(a, b) };
    }
    var n = parseFloat(texto.replace(",", "."));
    return isNaN(n) ? null : { lo: n, hi: n };
  }

  /* Devuelve { texto, clase } — texto es lo que se muestra (NORMAL/ALTO/BAJO,
     o la etiqueta que el laboratorio haya definido en sus propios rangos de
     interpretación, ej. "Prediabetes"), y clase es "normal"/"alto"/"bajo"/
     "anormal" para el color del badge, independiente del texto exacto. */
  function calcularFlag(param, valor) {
    if (valor === "" || valor === null || typeof valor === "undefined") return { texto: "", clase: "" };
    if (param.tipo === "numerico") {
      var extremos = extremosNumericos(valor);
      if (!extremos) return { texto: "", clase: "" };
      if (param.rangosInterpretacion && param.rangosInterpretacion.length) {
        // Con un rango reportado (ej. "1-4"), se usa el extremo más alto
        // para ubicar el tramo — el mismo criterio "no perderse una
        // alerta" que se usa más abajo contra min/max.
        var r = rangoParaValor(param.rangosInterpretacion, extremos.hi);
        // Un tramo marcado "Normal" no tiene nada que alertar — mostrar su
        // etiqueta en la columna de Interpretación es engañoso cuando esa
        // etiqueta en realidad nombra un GRUPO de referencia (ej. "Hombre
        // adulto", "Mujer Adulta") y no un diagnóstico, más aún porque el
        // tramo se elige solo por el VALOR (no sabe si el paciente es
        // hombre o mujer) — puede "acertar" el grupo equivocado (bug real
        // reportado). Solo se muestra la etiqueta cuando el tramo SÍ es
        // una alerta real (ej. "Prediabetes", "Diabetes"), que es el caso
        // para el que existe esta columna.
        if (r) return { texto: r.esNormal ? "" : r.etiqueta, clase: r.esNormal ? "normal" : "alto" };
      }
      // Comparar ambos extremos (no solo el primer número) evita marcar
      // "NORMAL" un resultado que en realidad se sale de rango en parte de
      // lo reportado — ej. "1-4" contra una referencia de "0-3" antes daba
      // NORMAL (solo miraba el "1"), debiendo salir ALTO porque el "4" ya
      // supera el máximo (bug real reportado).
      if (extremos.lo < param.min) return { texto: "BAJO", clase: "bajo" };
      if (extremos.hi > param.max) return { texto: "ALTO", clase: "alto" };
      return { texto: "NORMAL", clase: "normal" };
    }
    if (param.tipo === "cualitativo") {
      var esNormal = valor === param.normal;
      return { texto: esNormal ? "NORMAL" : "ANORMAL", clase: esNormal ? "normal" : "anormal" };
    }
    return { texto: "", clase: "" };
  }

  /* Cada laboratorio puede tener sus propios valores de referencia (según
     equipo/metodología). Los ajustes se guardan por laboratorio (tenant) y
     se combinan aquí con los valores de fábrica del catálogo, sin modificar
     el catálogo global compartido. */
  function overrideKey(examId, codigo) { return examId + "::" + codigo; }

  // -------------------------------------------------------------------
  // RANGOS DE INTERPRETACIÓN (opcional, por laboratorio y por parámetro).
  // A diferencia de las bandas por género/edad (que eligen UN min/max según
  // el paciente), esto divide el eje del RESULTADO en tramos con su propia
  // etiqueta — ej. HbA1c: 0-5.6% "Normal", 5.7-6.4% "Prediabetes", ≥6.5%
  // "Diabetes". No dependen del paciente, solo del valor capturado.
  // -------------------------------------------------------------------
  function getRangosInterpretacion(tenant, examId, codigo) {
    return (tenant && tenant.refRangos && tenant.refRangos[overrideKey(examId, codigo)]) || [];
  }
  function setRangosInterpretacion(tenant, examId, codigo, rangos) {
    tenant.refRangos = tenant.refRangos || {};
    if (rangos && rangos.length) tenant.refRangos[overrideKey(examId, codigo)] = rangos;
    else delete tenant.refRangos[overrideKey(examId, codigo)];
  }
  function tieneRangosInterpretacion(tenant, examId, codigo) {
    return getRangosInterpretacion(tenant, examId, codigo).length > 0;
  }
  function rangoParaValor(rangos, n) {
    return rangos.filter(function (r) { return (r.min == null || n >= r.min) && (r.max == null || n <= r.max); })[0] || null;
  }
  /* Arma el texto de referencia combinando todos los tramos (para mostrarlo
     antes de tener un resultado capturado), ej: "Normal: <5.7 % · Prediabetes:
     5.7 - 6.4 % · Diabetes: ≥6.5 %". La etiqueta y el rango numérico SIEMPRE
     se muestran (antes, si el tramo tenía "Texto de Referencia" propio, este
     reemplazaba por completo la etiqueta — con varios tramos parecidos entre
     sí, ej. distintas fases del ciclo menstrual, el reporte terminaba
     mostrando fragmentos sueltos sin decir a cuál grupo pertenecía cada uno,
     bug real reportado); el texto de referencia, si lo hay, se agrega entre
     paréntesis como aclaración adicional, sin tapar nada de lo demás. */
  function textoReferenciaRangos(rangos, unidad) {
    var u = unidad ? " " + unidad : "";
    return rangos.map(function (r) {
      var rango = r.min == null ? "<" + r.max + u : r.max == null ? "≥" + r.min + u : r.min + " - " + r.max + u;
      var base = (r.etiqueta ? r.etiqueta + ": " : "") + rango;
      return r.refText ? base + " (" + r.refText + ")" : base;
    }).join(" · ");
  }

  function parametroEfectivo(examId, param, tenant) {
    var overrides = tenant && tenant.refOverrides ? tenant.refOverrides[overrideKey(examId, param.codigo)] : null;
    var efectivo = overrides ? Object.assign({}, param, overrides) : param;
    var rangos = tenant ? getRangosInterpretacion(tenant, examId, param.codigo) : [];
    if (rangos.length) {
      efectivo = Object.assign({}, efectivo, { refText: textoReferenciaRangos(rangos, efectivo.unidad), rangosInterpretacion: rangos });
    }
    return efectivo;
  }

  /* Además del valor de referencia de cada parámetro, un laboratorio puede
     personalizar la ESTRUCTURA del examen: en qué orden salen sus campos,
     ocultar alguno que no use, o agregar un campo propio que el catálogo
     global no trae. Todo eso vive en tenant.examCustom[examId], separado de
     tenant.refOverrides (que solo son los valores numéricos/texto). */
  function examCustomDe(examId, tenant) {
    return tenant && tenant.examCustom ? tenant.examCustom[examId] : null;
  }

  /* Un laboratorio puede además crear exámenes 100% propios, que el catálogo
     global de BIOsoft no trae en absoluto (ej. una prueba especializada que
     solo ese laboratorio procesa). Viven en tenant.examenesPersonalizados,
     con su propia identidad (id, nombre, sección, CUPS, muestra, tubo,
     método, parámetros) — separados del catálogo global igual que todo lo
     demás en este archivo. */
  function examenPersonalizadoPorId(examId, tenant) {
    return tenant && tenant.examenesPersonalizados ? tenant.examenesPersonalizados.filter(function (e) { return e.id === examId; })[0] : null;
  }
  function esExamenPropio(examId, tenant) {
    return !examenPorId(examId) && !!examenPersonalizadoPorId(examId, tenant);
  }

  function examenEfectivo(examId, tenant) {
    var exCat = examenPorId(examId) || (tenant && examenPersonalizadoPorId(examId, tenant));
    if (!exCat) return exCat;
    // "parametros" puede faltar en un examen propio que se guardó a medias
    // (ej. se creó y se cerró el editor de "Valores de Referencia" antes de
    // agregarle campos) — antes esto rompía por completo la captura de
    // resultados de ESE examen (y de paso, por el forEach compartido, la de
    // toda la orden). Se normaliza aquí, en el único lugar de origen, para
    // que examenEfectivo()/examenParaPaciente() SIEMPRE devuelvan un
    // arreglo (nunca undefined) sin importar qué camino tome la función más
    // abajo — el resto del sistema (captura, PDF, editor de catálogo)
    // puede confiar en eso siempre. No se muta exCat directamente porque
    // puede ser la referencia compartida del catálogo global.
    if (!Array.isArray(exCat.parametros)) exCat = Object.assign({}, exCat, { parametros: [] });
    if (!tenant) return exCat;
    var custom = examCustomDe(examId, tenant);
    // Si el laboratorio solo configuró "Rangos de Interpretación" (sin tocar
    // refOverrides ni personalizar el examen de ninguna otra forma), esto
    // también debe entrar a mapear los parámetros — si no, esos rangos
    // quedan definidos pero nunca se aplican, tanto en captura como en el PDF.
    if (!tenant.refOverrides && !tenant.refRangos && !custom) return exCat;

    var clone = Object.assign({}, exCat);
    var parametros = exCat.parametros.map(function (p) { return parametroEfectivo(examId, p, tenant); });

    if (custom) {
      if (custom.ocultos && custom.ocultos.length) {
        parametros = parametros.filter(function (p) { return custom.ocultos.indexOf(p.codigo) === -1; });
      }
      if (Array.isArray(custom.personalizados) && custom.personalizados.length) {
        parametros = parametros.concat(custom.personalizados.map(function (p) { return parametroEfectivo(examId, p, tenant); }));
      }
      if (custom.orden && custom.orden.length) {
        var pos = custom.orden;
        parametros = parametros.slice().sort(function (a, b) {
          var ia = pos.indexOf(a.codigo), ib = pos.indexOf(b.codigo);
          if (ia === -1 && ib === -1) return 0;
          if (ia === -1) return 1;
          if (ib === -1) return -1;
          return ia - ib;
        });
      }
    }
    if (custom && custom.nombre) clone.nombre = custom.nombre;
    if (custom && custom.metodo) clone.metodo = custom.metodo;
    if (custom && custom.seccion) clone.seccion = custom.seccion;
    if (custom && custom.tubo) clone.tubo = custom.tubo;
    clone.parametros = parametros;
    return clone;
  }

  // Agrupa los exámenes de una orden por su sección/familia (Hematología,
  // Química Sanguínea, etc.) — usado en el Recibo de Pago y la Factura
  // Clásica cuando el laboratorio activa "Exámenes en la Factura" =
  // "Agrupados por sección/familia" (Configuración → Operación), para que
  // una orden con muchos exámenes (ej. un perfil o chequeo completo) quede
  // en una sola línea por sección en vez de un renglón por cada examen.
  // items: [{examId, valor}], valor ya en la unidad final a mostrar (el
  // llamador decide si ya trae cantidad/factores aplicados). Devuelve
  // [{familia, examenes: [nombre,...], valor}], en el orden en que cada
  // familia aparece por primera vez (nunca alfabético, para no reordenar
  // la orden original de la factura).
  function agruparPorFamilia(items, tenant) {
    var ordenFamilias = [];
    var porFamilia = {};
    items.forEach(function (it) {
      var exCat = examenEfectivo(it.examId, tenant);
      var familiaNombre = (exCat && exCat.seccion) ? seccionNombre(exCat.seccion, tenant) : "Otros";
      if (!porFamilia[familiaNombre]) {
        porFamilia[familiaNombre] = { familia: familiaNombre, examenes: [], valor: 0 };
        ordenFamilias.push(familiaNombre);
      }
      porFamilia[familiaNombre].examenes.push(exCat ? exCat.nombre : it.examId);
      porFamilia[familiaNombre].valor += it.valor || 0;
    });
    return ordenFamilias.map(function (f) { return porFamilia[f]; });
  }

  // "PDF del equipo" (ver tenant.pdfAnexoHabilitado en Configuración →
  // Operación, y "PDF del equipo" en views-results.js): no todos los
  // laboratorios lo necesitan, y de los que sí, no todos sus exámenes se
  // procesan con un equipo que genere su propio PDF — por eso es un
  // interruptor general Y, dentro de eso, examen por examen (ver el
  // checkbox en Catálogo → Valores de Referencia de cada examen). Sin el
  // interruptor general activo, esto nunca se evalúa (false para
  // cualquier examen), así que un laboratorio que no lo usa no ve rastro
  // de la función en ningún lado.
  function examenPermiteAnexo(tenant, examId) {
    return !!(tenant && tenant.pdfAnexoHabilitado && tenant.examenesConAnexo && tenant.examenesConAnexo[examId]);
  }
  function setExamenPermiteAnexo(tenant, examId, permite) {
    tenant.examenesConAnexo = tenant.examenesConAnexo || {};
    if (permite) tenant.examenesConAnexo[examId] = true; else delete tenant.examenesConAnexo[examId];
  }

  function tieneOverride(examId, tenant) {
    if (!tenant) return false;
    if (!examenPorId(examId)) return true; // es un examen 100% propio del laboratorio
    var custom = examCustomDe(examId, tenant);
    if (custom && (custom.nombre || custom.metodo || custom.seccion || custom.tubo || (custom.ocultos && custom.ocultos.length) || (custom.personalizados && custom.personalizados.length) || (custom.orden && custom.orden.length))) return true;
    if (!tenant.refOverrides) return false;
    return (Array.isArray(examenPorId(examId).parametros) ? examenPorId(examId).parametros : []).some(function (p) { return !!tenant.refOverrides[overrideKey(examId, p.codigo)]; });
  }

  /* Cambia el método/técnica usado para un examen SOLO para este laboratorio
     (ej. "ELISA", "Electroquimioluminiscencia"). Es opcional: si se deja
     vacío no se muestra nada — ni en pantalla ni en el informe PDF. Pasa una
     cadena vacía/null para quitarlo. */
  function cambiarMetodoExamen(tenant, examId, metodo) {
    var c = asegurarExamCustom(tenant, examId);
    if (metodo && metodo.trim()) c.metodo = metodo.trim(); else delete c.metodo;
  }

  /* Recategoriza un examen de FÁBRICA a otra sección (existente o una que
     el laboratorio haya creado con "Nueva Categoría") SOLO para este
     laboratorio — no toca el catálogo global ni afecta a otros
     laboratorios. Las órdenes YA CREADAS con este examen guardan su
     propia sección al momento de crearse (ver "seccion" en
     views-orders.js al armar order.examenes) y no se ven afectadas por
     este cambio — ni en captura de resultados, ni en hojas de trabajo, ni
     en el informe PDF, todos los cuales usan esa sección ya guardada en
     la orden. Solo las órdenes/cotizaciones NUEVAS que se creen después
     usan la sección recategorizada. Pasa la sección de fábrica del examen
     para quitar la recategorización. */
  function cambiarSeccionExamen(tenant, examId, seccionId) {
    var exCat = examenPorId(examId);
    var c = asegurarExamCustom(tenant, examId);
    if (seccionId && exCat && seccionId !== exCat.seccion) c.seccion = seccionId; else delete c.seccion;
  }

  /* Cambia el tubo de recolección de un examen de FÁBRICA SOLO para este
     laboratorio — la práctica varía por país/laboratorio (ej. Glucosa
     viene de fábrica en tapa gris/fluoruro, pero en Colombia y Venezuela
     muchos laboratorios la toman en tapa roja o amarilla). Se aplica de
     inmediato al elegir exámenes para una orden nueva, a la etiqueta/
     sticker de tubo impresa y a la hoja de remisión — no afecta a otros
     laboratorios ni el catálogo global. */
  function cambiarTuboExamen(tenant, examId, tuboKey) {
    var exCat = examenPorId(examId);
    var c = asegurarExamCustom(tenant, examId);
    if (tuboKey && exCat && tuboKey !== exCat.tubo) c.tubo = tuboKey; else delete c.tubo;
  }

  function crearExamenPersonalizado(tenant, datos) {
    tenant.examenesPersonalizados = tenant.examenesPersonalizados || [];
    var id = "PROPIO_" + Date.now().toString(36).toUpperCase() + "_" + Math.floor(100 + Math.random() * 900);
    var nuevo = Object.assign({ cups: "", nivel: 1, muestra: "", metodo: "", tubo: "seco", parametros: [] }, datos, { id: id });
    tenant.examenesPersonalizados.push(nuevo);
    return nuevo;
  }
  // Busca si un examen YA existe en el catálogo (de fábrica o propio del
  // laboratorio) — primero por CUPS (si el archivo trae uno y coincide),
  // si no por nombre normalizado (sin tildes/mayúsculas) — para nunca
  // duplicar un examen que el laboratorio ya tenía cargado de antes.
  function examenCatalogoPorNombreOCups(tenant, nombre, cups) {
    var cupsNorm = (cups || "").trim();
    if (cupsNorm) {
      var porCupsFabrica = EXAMENES.filter(function (e) { return e.cups === cupsNorm; })[0];
      if (porCupsFabrica) return porCupsFabrica;
      var porCupsPropio = (tenant.examenesPersonalizados || []).filter(function (e) { return e.cups === cupsNorm; })[0];
      if (porCupsPropio) return porCupsPropio;
    }
    var nombreNorm = quitarAcentos(nombre).trim();
    if (!nombreNorm) return null;
    var porNombreFabrica = EXAMENES.filter(function (e) { return quitarAcentos(e.nombre).trim() === nombreNorm; })[0];
    if (porNombreFabrica) return porNombreFabrica;
    return (tenant.examenesPersonalizados || []).filter(function (e) { return quitarAcentos(e.nombre).trim() === nombreNorm; })[0] || null;
  }
  /* Al subir el Excel de tarifas de un Laboratorio de Referencia (ver
     subirExcelReferencia en views-cotizador.js), cada examen que remites
     debe poder elegirse también al armar una orden — si no, quedaba solo
     como una fila de precio dentro de "Lab. Referencia", sin forma de
     agregarlo de verdad a la orden de un paciente (caso real pedido).
     Por cada fila del archivo: si YA existe en el catálogo (de fábrica o
     propio, por CUPS o por nombre), no se toca nada — se usa tal cual
     está; si no existe, se crea como examen propio, marcado
     examenReferencia:true + el laboratorio al que se remite, para que se
     distinga con su propia insignia (ver badge "🔬 Examen de Referencia"
     en el selector de exámenes) de un examen que el laboratorio sí
     procesa internamente. La sección se adivina igual que
     promoverACatalogoPropio en views-cotizador.js: por CUPS si coincide
     con uno de fábrica, si no por palabras clave del nombre, y si
     ninguna de las dos acierta cae en una sección "Ref. <Laboratorio>"
     dedicada (nunca mezclada con "Mi Lista de Precios"), 100%
     reasignable después desde Catálogo.
     filas: [{codigoRef, nombre, cups, precioCompra}]. Devuelve
     { codigoRef: { examId, creado } } para que el llamador pueda guardar
     el vínculo y avisar cuántos exámenes nuevos quedaron disponibles. */
  function sincronizarCatalogoDesdeReferencia(tenant, labId, nombreLab, filas) {
    var examenPorCups = {};
    EXAMENES.forEach(function (ex) { examenPorCups[ex.cups] = ex; });
    var seccionCatchAll = null;
    function seccionDestino(cups, nombre) {
      var factoryExam = cups ? examenPorCups[cups] : null;
      if (factoryExam) return factoryExam.seccion;
      var porNombre = seccionPorNombre(nombre);
      if (porNombre) return porNombre;
      if (!seccionCatchAll) {
        var nombreSeccion = "Ref. " + nombreLab;
        seccionCatchAll = (tenant.seccionesPersonalizadas || []).filter(function (s) { return s.nombre === nombreSeccion; })[0];
        if (!seccionCatchAll) seccionCatchAll = crearSeccionPersonalizada(tenant, nombreSeccion);
      }
      return seccionCatchAll.id;
    }
    var resultado = {};
    filas.forEach(function (f) {
      var existente = examenCatalogoPorNombreOCups(tenant, f.nombre, f.cups);
      if (existente) { resultado[f.codigoRef] = { examId: existente.id, creado: false }; return; }
      var nuevo = crearExamenPersonalizado(tenant, {
        nombre: f.nombre, seccion: seccionDestino(f.cups, f.nombre), cups: f.cups || "",
        metodo: "", muestra: "", tubo: "seco", parametros: [texto("RESULTADO", "Resultado", "")],
        examenReferencia: true, laboratorioReferenciaId: labId, laboratorioReferencia: nombreLab
      });
      resultado[f.codigoRef] = { examId: nuevo.id, creado: true };
    });
    return resultado;
  }
  /* "Duplicar para Veterinaria" (ver botón 🐾 en Catálogo → Valores de
     Referencia): clona un examen (de fábrica o propio) tal como está HOY
     para ese laboratorio — mismos parámetros, unidades y valores de
     referencia — como un examen 100% propio, nuevo e independiente, en la
     sección "Veterinaria". A partir de ahí se edita como cualquier examen
     propio (Valores de Referencia del Catálogo) sin afectar en nada al
     examen humano original. Útil para exámenes casi idénticos entre
     humano y animal pero con rangos de referencia distintos (ej. un
     Cuadro Hemático de perro parte de la misma plantilla humana, pero con
     sus propios valores normales). Queda marcado con veterinario:true
     para que Nueva Orden solo lo ofrezca cuando el paciente sea un
     animal (ver tipoPaciente en el paciente y su uso en views-orders.js),
     y para que el informe (PDF) sepa mostrar el sello "INFORME
     VETERINARIO" y los datos de especie/raza/dueño en vez de los campos
     clínicos humanos. */
  function duplicarExamenVeterinario(tenant, examId, nombreNuevo) {
    var ex = examenEfectivo(examId, tenant);
    if (!ex) return null;
    var parametrosClonados = (ex.parametros || []).map(function (p) { return Object.assign({}, p); });
    return crearExamenPersonalizado(tenant, {
      nombre: nombreNuevo || (ex.nombre + " (Veterinario)"),
      seccion: "veterinaria", cups: "", nivel: ex.nivel || 1, muestra: ex.muestra || "", metodo: ex.metodo || "", tubo: ex.tubo || "seco",
      parametros: parametrosClonados, veterinario: true
    });
  }
  function actualizarExamenPersonalizado(tenant, examId, datos) {
    var ex = examenPersonalizadoPorId(examId, tenant);
    if (!ex) return null;
    Object.assign(ex, datos, { id: examId, parametros: ex.parametros });
    return ex;
  }
  function eliminarExamenPersonalizado(tenant, examId) {
    if (tenant.examenesPersonalizados) tenant.examenesPersonalizados = tenant.examenesPersonalizados.filter(function (e) { return e.id !== examId; });
    if (tenant.examCustom) delete tenant.examCustom[examId];
    if (tenant.ordenExamenes) tenant.ordenExamenes = tenant.ordenExamenes.filter(function (id) { return id !== examId; });
  }

  /* "Subir Excel de Exámenes" (ver abrirSubirExcelExamenes en
     views-admin.js): crea o ACTUALIZA de una sola vez varios exámenes
     propios completos (con todos sus parámetros/valores de referencia),
     a partir de un archivo que el propio laboratorio arma y vuelve a
     subir cuando quiera cambiar algo — igual de "plantilla real" que ya
     funciona "Subir Excel de Precios" en Cotizador.
     grupos: [{ codigoExcel, nombre, seccion, cups, metodo, muestra, tubo,
     parametros }] — codigoExcel es el identificador que el propio archivo
     trae (columna "Código Examen"): es lo que permite que volver a subir
     el MISMO archivo, con una fila editada, ACTUALICE el examen que ya
     existía en vez de crear uno repetido. Cada re-subida REEMPLAZA por
     completo los parámetros de ese examen (como una plantilla de verdad:
     lo que ya no está en el archivo, deja de estar en el examen) — a
     diferencia de los campos personalizados que se agregan a mano uno por
     uno en "Valores de Referencia del Catálogo", pensados para ajustes
     puntuales, no para administrar el examen completo desde afuera.
     Todo examen tocado por esta función queda con origen:"excel", para
     que se distinga con su propia insignia de los creados a mano
     ("Examen propio") sin dejar de aparecer junto a ellos y al catálogo
     de fábrica de BIOsoft — nunca lo reemplaza ni lo oculta.
     Devuelve { creados, actualizados }. */
  /* Diccionario de palabras clave para "adivinar" la sección de un
     examen propio por su NOMBRE, para cuando su CUPS no coincide con
     nada del catálogo de fábrica — el caso más común al migrar la lista
     de precios completa de un laboratorio de referencia: el catálogo de
     fábrica de BIOsoft solo trae un set base (~150 exámenes), así que la
     enorme mayoría de un catálogo de referencia real (puede traer
     miles) no va a tener NINGÚN CUPS en común con él. Sin esto, todos
     esos exámenes quedarían amontonados en una sola sección genérica.
     No pretende ser perfecto ni cubrir cada examen — uno que no calza
     con ninguna palabra se queda en la sección genérica, 100%
     reasignable a mano después desde Catálogo. */
  var PALABRAS_SECCION = {
    hematologia: ["hemograma", "cuadro hematico", "hemoglobina", "hematocrito", "leucocitos", "plaquetas", "reticulocitos", "extendido de sangre", "eritrosedimentacion", "vsg", "frotis de sangre", "indices eritrocitarios"],
    coagulacion: ["protrombina", "ptt", "tiempo de tromboplastina", "inr", "fibrinogeno", "dimero d", "tiempo de trombina", "factor v", "factor viii", "factor ix", "coagulacion"],
    banco: ["grupo sanguineo", "hemoclasificacion", "coombs", "banco de sangre", "anticuerpos irregulares", "rh factor"],
    quimica: ["glicemia", "glucosa", "colesterol", "trigliceridos", "creatinina", "nitrogeno ureico", "bun", "acido urico", "bilirrubina", "transaminasa", "tgo", "tgp", " ast ", " alt ", "fosfatasa alcalina", "proteinas totales", "albumina", "amilasa", "lipasa", "deshidrogenasa lactica", "ldh", "cpk", "creatin quinasa", "calcio", "fosforo", "magnesio", "hierro", "ferritina", "perfil lipidico", "perfil hepatico", "perfil renal", "electroforesis de proteinas"],
    uroanalisis: ["parcial de orina", "uroanalisis", "sedimento urinario", "microalbuminuria", "proteinuria", "depuracion de creatinina", "orina de 24 horas"],
    coprologia: ["coprologico", "coproscopico", "parasitos", "parasitologico", "sangre oculta en heces", "en heces", "giardia", "rotavirus"],
    inmunologia: ["anticuerpos", "iga ", "igg", "igm", "ige", "alergeno", "serologia", "elisa", "vdrl", "widal", "proteina c reactiva", "factor reumatoideo", "ana(", "complemento", "helicobacter", "ebna", "citomegalovirus", "toxoplasma", "rubeola"],
    microbiologia: ["cultivo", "urocultivo", "coprocultivo", "hemocultivo", "antibiograma", "gram", "koh", "micologico", "baciloscopia", "bk ", "cultivo y antibiograma"],
    hormonas: ["tsh", "triyodotironina", "tiroxina", " t3 ", " t4 ", "cortisol", "prolactina", "testosterona", "progesterona", "estradiol", "fsh", "lh ", "insulina", "hormona", "paratohormona", " pth ", "beta hcg", "gonadotropina"],
    marcadores: ["psa", "antigeno prostatico", "cea", "afp", "ca 19-9", "ca 125", "ca 15-3", "ca 72-4", "ca 27-29", "marcador tumoral"],
    gases: ["gases arteriales", "electrolitos"]
  };
  function quitarAcentos(s) {
    return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  }
  function seccionPorNombre(nombre) {
    var n = " " + quitarAcentos(nombre) + " ";
    var secciones = Object.keys(PALABRAS_SECCION);
    for (var i = 0; i < secciones.length; i++) {
      var palabras = PALABRAS_SECCION[secciones[i]];
      for (var j = 0; j < palabras.length; j++) {
        if (n.indexOf(quitarAcentos(palabras[j])) !== -1) return secciones[i];
      }
    }
    return null;
  }

  /* Reubica, EN SU LUGAR, cada examen propio/Excel
     (tenant.examenesPersonalizados): primero por CUPS, si coincide con
     uno del catálogo de fábrica, a la MISMA sección que ese examen de
     fábrica usa (ej. un CUPS de Hematología cae en Hematología, aunque
     el examen propio tenga otro nombre); si no, por palabras clave de
     su NOMBRE (ver seccionPorNombre) — pero solo para los que siguen en
     la sección genérica "Mi Lista de Precios" (o sin sección), nunca
     para uno que el laboratorio ya reasignó a mano a otra sección. Antes
     de esto, dejaba todo amontonado en una sola sección genérica.
     Pensado para arreglar de una vez un catálogo propio que quedó mal
     organizado por haberse creado ANTES de que esta regla existiera (ver
     promoverACatalogoPropio en views-cotizador.js, que ya aplica esto
     mismo a los NUEVOS). Devuelve cuántos exámenes se reubicaron. */
  function reclasificarExamenesPropiosPorCups(tenant) {
    if (!tenant.examenesPersonalizados || !tenant.examenesPersonalizados.length) return 0;
    var examenPorCups = {};
    EXAMENES.forEach(function (ex) { examenPorCups[ex.cups] = ex; });
    var catchAll = (tenant.seccionesPersonalizadas || []).filter(function (s) { return s.nombre === "Mi Lista de Precios"; })[0];
    var catchAllId = catchAll ? catchAll.id : null;
    var movidos = 0;
    tenant.examenesPersonalizados.forEach(function (ex) {
      var factoryExam = ex.cups ? examenPorCups[ex.cups] : null;
      var destino = factoryExam ? factoryExam.seccion
        : (!ex.seccion || ex.seccion === catchAllId) ? seccionPorNombre(ex.nombre) : null;
      if (destino && destino !== ex.seccion) { ex.seccion = destino; movidos++; }
    });
    return movidos;
  }

  function bulkUpsertExamenesPersonalizadosCompletos(tenant, grupos) {
    tenant.examenesPersonalizados = tenant.examenesPersonalizados || [];
    var creados = 0, actualizados = 0;
    grupos.forEach(function (g) {
      var codigoNorm = (g.codigoExcel || "").trim().toUpperCase();
      var existente = tenant.examenesPersonalizados.filter(function (e) {
        return (e.codigoExcel || "").trim().toUpperCase() === codigoNorm;
      })[0];
      var datos = {
        nombre: g.nombre, seccion: g.seccion, cups: g.cups || "", metodo: g.metodo || "",
        muestra: g.muestra || "", tubo: g.tubo || "seco", parametros: g.parametros,
        codigoExcel: g.codigoExcel, origen: "excel"
      };
      if (existente) {
        Object.assign(existente, datos, { id: existente.id });
        actualizados++;
      } else {
        var id = "PROPIO_" + Date.now().toString(36).toUpperCase() + "_" + Math.floor(100 + Math.random() * 900) + "_" + creados;
        tenant.examenesPersonalizados.push(Object.assign({ id: id }, datos));
        creados++;
      }
    });
    return { creados: creados, actualizados: actualizados };
  }

  /* Botón de emergencia para un examen de FÁBRICA que el laboratorio
     personalizó (nombre, método, campos ocultos/agregados/reordenados,
     valores min/max, bandas por género/edad, rangos de interpretación): lo
     deja exactamente como viene de fábrica en BIOsoft, por si alguna
     personalización quedó mal armada y está causando problemas al capturar
     resultados — sin tener que ir borrando override por override a mano.
     Solo aplica a exámenes del catálogo global (con "factory" al que volver);
     un examen 100% propio del laboratorio no tiene fábrica a la que
     restablecer — para ese caso existe eliminarExamenPersonalizado. */
  function restablecerExamenAFabrica(tenant, examId) {
    if (tenant.examCustom) delete tenant.examCustom[examId];
    var prefijo = examId + "::";
    ["refOverrides", "refRangos", "refBandas"].forEach(function (campo) {
      if (!tenant[campo]) return;
      Object.keys(tenant[campo]).forEach(function (key) {
        if (key.indexOf(prefijo) === 0) delete tenant[campo][key];
      });
    });
  }

  /* Cambia el nombre visible de un examen SOLO para este laboratorio (el
     catálogo global de BIOsoft no se toca). Pasa una cadena vacía/null para
     restablecer el nombre de fábrica. */
  function renombrarExamen(tenant, examId, nombre) {
    var c = asegurarExamCustom(tenant, examId);
    if (nombre && nombre.trim()) c.nombre = nombre.trim(); else delete c.nombre;
  }

  // Se MEZCLA con el override que ya hubiera (no lo reemplaza entero): así,
  // un modal que solo toca una parte del parámetro (ej. "Editar opciones"
  // de una lista desplegable) no borra en silencio lo que otro modal ya
  // había guardado para ese mismo parámetro (ej. el nombre personalizado o
  // si está oculto en el informe). Para BORRAR un campo puntual del
  // override, pásalo explícitamente en el patch (ej. formula: "").
  function setOverride(tenant, examId, codigo, patch) {
    tenant.refOverrides = tenant.refOverrides || {};
    var key = overrideKey(examId, codigo);
    tenant.refOverrides[key] = Object.assign({}, tenant.refOverrides[key], patch);
  }

  function clearOverride(tenant, examId, codigo) {
    if (tenant.refOverrides) delete tenant.refOverrides[overrideKey(examId, codigo)];
  }

  function asegurarExamCustom(tenant, examId) {
    tenant.examCustom = tenant.examCustom || {};
    tenant.examCustom[examId] = tenant.examCustom[examId] || {};
    return tenant.examCustom[examId];
  }

  /* orden: arreglo completo de códigos de parámetro en el orden deseado
     (incluye tanto los de fábrica como los personalizados que ya existan). */
  function ordenarCampos(tenant, examId, ordenCodigos) {
    asegurarExamCustom(tenant, examId).orden = ordenCodigos;
  }
  function ocultarCampo(tenant, examId, codigo) {
    var c = asegurarExamCustom(tenant, examId);
    c.ocultos = c.ocultos || [];
    if (c.ocultos.indexOf(codigo) === -1) c.ocultos.push(codigo);
  }
  function mostrarCampo(tenant, examId, codigo) {
    var c = examCustomDe(examId, tenant);
    if (c && c.ocultos) c.ocultos = c.ocultos.filter(function (x) { return x !== codigo; });
  }
  function agregarCampoPersonalizado(tenant, examId, campo) {
    var c = asegurarExamCustom(tenant, examId);
    c.personalizados = c.personalizados || [];
    c.personalizados.push(campo);
  }

  // Un solo clic para dejar el Coprológico (COP-001) organizado y fácil de
  // diligenciar, como lo trabajan los laboratorios de referencia grandes —
  // ver el botón "✨ Usar Plantilla Profesional de Coprológico" en
  // Catálogo → Valores de Referencia de ese examen. Idempotente: aplicarla
  // dos veces no duplica nada. No toca ningún otro examen ni laboratorio —
  // solo pasa algo si ESTE laboratorio hace clic en ese botón.
  //   1. Agrupa los campos de fábrica que ya existían (Color, Consistencia,
  //      Moco, Sangre, Restos Alimenticios / Leucocitos, Hematíes,
  //      Levaduras) en "Examen Macroscópico" y "Examen Microscópico" —
  //      cualquier texto de referencia, nombre u otro ajuste que el
  //      laboratorio ya les hubiera puesto se respeta tal cual (setOverride
  //      solo AGREGA el campo "grupo", nunca reemplaza lo demás).
  //   2. Oculta el panel de cruces "Parásitos y Elementos Parasitarios" (el
  //      de fábrica, pensado para reportar + / ++ / +++ / ++++ organismo
  //      por organismo) y lo reemplaza por dos campos de lista desplegable
  //      mucho más rápidos de diligenciar en el día a día — igual que ya
  //      puede hacer cualquier laboratorio a mano con "Agregar Campo
  //      Personalizado", pero con los parásitos más comunes ya cargados:
  //      Protozoarios (Quistes/Trofozoítos) y Helmintos (Huevos/Larvas).
  //      "Otro (ver observaciones)" deja escribir cualquier hallazgo que no
  //      esté en la lista, y el laboratorio puede ampliar esa lista cuando
  //      quiera con "📋 Editar opciones".
  function aplicarPlantillaCoprologico(tenant) {
    var examId = "COP-001";
    var GRUPO_MACRO = "1. Examen Macroscópico";
    var GRUPO_MICRO = "2. Examen Microscópico (Solución Salina / Lugol)";
    var GRUPO_PARASITOS = "3. Parasitología — Examen Directo";
    ["COLOR", "CONSIST", "MOCO", "SANGREF", "RESTAL"].forEach(function (codigo) { setOverride(tenant, examId, codigo, { grupo: GRUPO_MACRO }); });
    ["LEUF", "HEMF", "LEVAF"].forEach(function (codigo) { setOverride(tenant, examId, codigo, { grupo: GRUPO_MICRO }); });
    ocultarCampo(tenant, examId, "PARASITOS");
    var c = asegurarExamCustom(tenant, examId);
    c.personalizados = (c.personalizados || []).filter(function (p) { return p.codigo !== "PROTOZOOS" && p.codigo !== "HELMINTOS"; });
    c.personalizados.push(
      { codigo: "PROTOZOOS", nombre: "Protozoarios (Quistes / Trofozoítos)", tipo: "cualitativo", grupo: GRUPO_PARASITOS,
        opciones: ["No se observan", "Entamoeba histolytica/dispar", "Entamoeba coli", "Endolimax nana", "Giardia lamblia", "Blastocystis hominis", "Chilomastix mesnili", "Iodamoeba bütschlii", "Cryptosporidium sp.", "Otro (ver observaciones)"],
        normal: "No se observan", refText: "No se observan" },
      { codigo: "HELMINTOS", nombre: "Helmintos (Huevos / Larvas)", tipo: "cualitativo", grupo: GRUPO_PARASITOS,
        opciones: ["No se observan", "Ascaris lumbricoides", "Trichuris trichiura", "Uncinarias (Ancylostoma/Necator)", "Enterobius vermicularis", "Hymenolepis nana", "Taenia sp.", "Strongyloides stercoralis", "Otro (ver observaciones)"],
        normal: "No se observan", refText: "No se observan" }
    );
    ordenarCampos(tenant, examId, ["COLOR", "CONSIST", "MOCO", "SANGREF", "RESTAL", "LEUF", "HEMF", "LEVAF", "PROTOZOOS", "HELMINTOS"]);
  }
  // Un solo clic para dejar el Parcial de Orina (URO-001) organizado por
  // secciones — Examen Físico / Examen Químico / Examen Microscópico —
  // exactamente como lo reportan los laboratorios de referencia grandes
  // (ver el botón "✨ Usar Plantilla Profesional de Uroanálisis" en
  // Catálogo → Valores de Referencia de ese examen). Mismo mecanismo que
  // aplicarPlantillaCoprologico: idempotente, no toca ningún otro examen
  // ni laboratorio, y nunca modifica un examen de orina 100% personalizado
  // que el laboratorio haya creado desde cero (eso es un examId distinto,
  // en tenant.examenesPersonalizados, que esta función ni siquiera toca).
  //   1. Agrupa los campos de fábrica que ya existían (Color, Aspecto,
  //      Densidad, pH, Glucosa, Nitritos, Proteínas, Cetonas, Sangre,
  //      Leucocitos y Hematíes del sedimento, Otros hallazgos) en sus 3
  //      secciones — cualquier texto de referencia, nombre u otro ajuste
  //      que el laboratorio ya les hubiera puesto se respeta tal cual
  //      (setOverride solo AGREGA el campo "grupo", nunca reemplaza lo
  //      demás), y ningún valor YA CAPTURADO/VALIDADO se toca ni se pierde
  //      (siguen guardados por el mismo código de siempre).
  //   2. Agrega los campos estándar que todavía faltaban para un reporte
  //      completo: Cantidad y Olor (examen físico); Bilirrubina,
  //      Hemoglobina, Urobilinógeno y Leucocitos por tira reactiva (examen
  //      químico); Células Epiteliales Planas, Bacterias y Filamentos de
  //      Mucina (examen microscópico) — todos opcionales de diligenciar,
  //      con sus opciones y valor normal ya cargados.
  function aplicarPlantillaUroanalisis(tenant) {
    var examId = "URO-001";
    var GRUPO_FISICO = "1. Examen Físico";
    var GRUPO_QUIMICO = "2. Examen Químico";
    var GRUPO_MICRO = "3. Examen Microscópico";
    ["COLOR", "ASPECTO"].forEach(function (codigo) { setOverride(tenant, examId, codigo, { grupo: GRUPO_FISICO }); });
    ["DENS", "PH", "GLUO", "NIT", "SANG", "PROT", "CET"].forEach(function (codigo) { setOverride(tenant, examId, codigo, { grupo: GRUPO_QUIMICO }); });
    ["LEUO", "HEMO", "SEDOBS"].forEach(function (codigo) { setOverride(tenant, examId, codigo, { grupo: GRUPO_MICRO }); });
    var c = asegurarExamCustom(tenant, examId);
    var nuevosCodigos = ["CANTIDAD", "OLOR", "BILI", "HGB", "UROB", "LEUQ", "CELEPIT", "BACT", "FILMUC"];
    c.personalizados = (c.personalizados || []).filter(function (p) { return nuevosCodigos.indexOf(p.codigo) === -1; });
    c.personalizados.push(
      { codigo: "CANTIDAD", nombre: "Cantidad", tipo: "descriptivo", grupo: GRUPO_FISICO, refText: "" },
      { codigo: "OLOR", nombre: "Olor", tipo: "cualitativo", grupo: GRUPO_FISICO,
        opciones: ["Sui Generis", "Amoniacal", "Fétido", "Afrutado", "Otro"], normal: "Sui Generis", refText: "Normal: Sui Generis" },
      { codigo: "BILI", nombre: "Bilirrubina", tipo: "cualitativo", grupo: GRUPO_QUIMICO,
        opciones: ["Negativo", "Trazas", "1+", "2+", "3+"], normal: "Negativo", refText: "Normal: Negativo" },
      { codigo: "HGB", nombre: "Hemoglobina", tipo: "cualitativo", grupo: GRUPO_QUIMICO,
        opciones: ["Negativo", "Trazas", "1+", "2+", "3+"], normal: "Negativo", refText: "Normal: Negativo" },
      { codigo: "UROB", nombre: "Urobilinógeno", tipo: "cualitativo", grupo: GRUPO_QUIMICO,
        opciones: ["Normal", "Aumentado"], normal: "Normal", refText: "Normal: Normal" },
      { codigo: "LEUQ", nombre: "Leucocitos (tira reactiva)", tipo: "cualitativo", grupo: GRUPO_QUIMICO,
        opciones: ["Negativo", "Trazas", "1+", "2+", "3+"], normal: "Negativo", refText: "Normal: Negativo" },
      { codigo: "CELEPIT", nombre: "Células Epiteliales Planas", tipo: "cualitativo", grupo: GRUPO_MICRO,
        opciones: ["Ausentes", "Escasas", "Moderadas", "Abundantes"], normal: "Escasas", refText: "Normal: Escasas" },
      { codigo: "BACT", nombre: "Bacterias", tipo: "cualitativo", grupo: GRUPO_MICRO,
        opciones: ["Ausentes", "Escasas", "Moderadas", "Abundantes"], normal: "Escasas", refText: "Normal: Escasas" },
      { codigo: "FILMUC", nombre: "Filamentos de Mucina", tipo: "cualitativo", grupo: GRUPO_MICRO,
        opciones: ["Ausentes", "Escasos", "Moderados", "Abundantes"], normal: "Escasos", refText: "Normal: Escasos" }
    );
    ordenarCampos(tenant, examId, [
      "CANTIDAD", "COLOR", "ASPECTO", "OLOR",
      "DENS", "PH", "GLUO", "BILI", "HGB", "UROB", "NIT", "LEUQ", "SANG", "PROT", "CET",
      "CELEPIT", "BACT", "LEUO", "HEMO", "FILMUC", "SEDOBS"
    ]);
  }
  function quitarCampoPersonalizado(tenant, examId, codigo) {
    var c = examCustomDe(examId, tenant);
    if (c && c.personalizados) c.personalizados = c.personalizados.filter(function (p) { return p.codigo !== codigo; });
    if (tenant.refOverrides) delete tenant.refOverrides[overrideKey(examId, codigo)];
  }

  // -------------------------------------------------------------------
  // RANGOS DE REFERENCIA POR GÉNERO Y/O EDAD (opcional, por laboratorio).
  // Un parámetro numérico puede tener, además de su rango general (el que
  // ya cubren refOverrides), una lista de "bandas" más específicas — por
  // ejemplo Hemoglobina 12-16 g/dL en mujeres y 13.5-17.5 en hombres. Al
  // capturar o imprimir un resultado se elige la banda más específica que
  // calce con el sexo y la edad del paciente; si ninguna calza, se usa el
  // rango general de siempre. Vive en tenant.refBandas, separado de
  // refOverrides, para no afectar en nada a los laboratorios que no la usan.
  // -------------------------------------------------------------------
  function getBandas(tenant, examId, codigo) {
    return (tenant && tenant.refBandas && tenant.refBandas[overrideKey(examId, codigo)]) || [];
  }
  function setBandas(tenant, examId, codigo, bandas) {
    tenant.refBandas = tenant.refBandas || {};
    if (bandas && bandas.length) tenant.refBandas[overrideKey(examId, codigo)] = bandas;
    else delete tenant.refBandas[overrideKey(examId, codigo)];
  }
  function tieneBandas(tenant, examId, codigo) {
    return getBandas(tenant, examId, codigo).length > 0;
  }
  function edadEnAniosDecimal(fechaNacimiento) {
    if (!fechaNacimiento) return null;
    var nac = new Date(fechaNacimiento + "T00:00:00");
    if (isNaN(nac.getTime())) return null;
    return (Date.now() - nac.getTime()) / (365.25 * 86400000);
  }
  /* Igual que edadEnAniosDecimal(), pero con el mismo respaldo que
     U.edadTexto(): si el paciente no tiene fecha de nacimiento registrada
     (la fecha de nacimiento ya no es obligatoria — algunos laboratorios
     solo conocen la edad aproximada) usa el campo edadAnios guardado a
     mano en su lugar, para que las bandas de referencia por edad
     (pediátrico/adulto/etc.) sigan funcionando para esos pacientes. */
  function edadDecimalDelPaciente(paciente) {
    if (!paciente) return null;
    var porFecha = edadEnAniosDecimal(paciente.fechaNacimiento);
    if (porFecha != null) return porFecha;
    if (paciente.edadAnios != null && paciente.edadAnios !== "") {
      var n = parseFloat(paciente.edadAnios);
      return isNaN(n) ? null : n;
    }
    return null;
  }
  // A un paciente menor de edad no se le puede facturar directamente (no
  // tiene capacidad legal) — se usa junto con paciente.acudiente (nombre,
  // documento, parentesco, teléfono del padre/madre/acudiente, capturados
  // al crear/editar el paciente) para que la factura salga a nombre de
  // quien sí puede responder por el pago. "< 18" exactamente (no <=), para
  // que el día del cumpleaños 18 ya cuente como mayor de edad. Si no hay
  // ninguna edad registrada (ni fecha de nacimiento ni edad a mano), se
  // asume mayor de edad (false) — no se puede exigir un acudiente de un
  // dato que el laboratorio ni siquiera tiene.
  function esMenorDeEdad(paciente) {
    var edad = edadDecimalDelPaciente(paciente);
    return edad != null && edad < 18;
  }

  /* A quién se le factura de verdad una orden de este paciente, cuando no
     es de un convenio (ahí el convenio siempre manda, ver pdf-factura-
     clasica.js/pdf-recibo-orden.js) — dos casos, nunca los dos a la vez:

     1. El paciente (de cualquier edad) PIDIÓ explícitamente facturar a un
        tercero — otra persona o una empresa/razón social — (ver
        "🧾 Facturar a Nombre de un Tercero" en el formulario de Paciente,
        paciente.facturarTerceroActivo/paciente.facturarTercero). Gana
        siempre que esté activo, sin importar la edad: es una decisión
        explícita de ESTE paciente en particular, no un supuesto del
        sistema.
     2. Si no pidió tercero pero SÍ es menor de edad y tiene acudiente
        registrado (paciente.acudiente): se le sigue facturando al
        padre/madre/acudiente, como ya funcionaba.

     Nunca ambos — un paciente con tercero activo no necesita (ni usa) los
     datos del acudiente para facturación, así tenga los dos guardados. */
  function responsableFacturacion(paciente) {
    if (!paciente) return null;
    if (paciente.facturarTerceroActivo && paciente.facturarTercero && paciente.facturarTercero.nombre) {
      return { tipo: "tercero", datos: paciente.facturarTercero };
    }
    if (esMenorDeEdad(paciente) && paciente.acudiente && paciente.acudiente.nombre) {
      return { tipo: "menor", datos: paciente.acudiente };
    }
    return null;
  }
  function especificidadBanda(b) {
    var s = 0;
    if (b.genero && b.genero !== "ambos") s += 2;
    if (b.edadMinAnios != null || b.edadMaxAnios != null) s += 1;
    return s;
  }
  /* Todas las bandas que calzan con el sexo/edad del paciente (puede haber
     más de una — ej. las fases del ciclo menstrual, que no se pueden
     distinguir solo por sexo/edad y necesitan que quien captura el
     resultado elija cuál aplica). Un paciente sin sexo/edad registrada, o
     "Indeterminado", solo puede calzar con bandas "ambos" sin restricción
     de edad. */
  function candidatosBanda(bandas, paciente) {
    if (!bandas || !bandas.length) return [];
    var sexo = paciente && (paciente.sexo === "Masculino" || paciente.sexo === "Femenino") ? paciente.sexo : null;
    var edad = paciente ? edadDecimalDelPaciente(paciente) : null;
    return bandas.filter(function (b) {
      var okGenero = !b.genero || b.genero === "ambos" || b.genero === sexo;
      var okEdadMin = b.edadMinAnios == null || (edad != null && edad >= b.edadMinAnios);
      var okEdadMax = b.edadMaxAnios == null || (edad != null && edad <= b.edadMaxAnios);
      return okGenero && okEdadMin && okEdadMax;
    });
  }
  /* Entre las bandas que calzan con el paciente, elige la más específica.
     Cuando hay varias igual de específicas (ej. varias fases del ciclo,
     todas "ambos" sin edad) gana la primera definida — es solo el valor
     por defecto mientras quien captura el resultado no elija otra
     manualmente (ver candidatosBanda + el selector en captura). */
  function seleccionarBanda(bandas, paciente) {
    var candidatas = candidatosBanda(bandas, paciente);
    if (!candidatas.length) return null;
    candidatas = candidatas.slice().sort(function (a, b) { return especificidadBanda(b) - especificidadBanda(a); });
    return candidatas[0];
  }
  /* "etiqueta" es normalmente el texto real de la banda (ej. "Fase
     Folicular"), pero cuando el laboratorio no le puso una, la pantalla de
     captura la identifica por su posición dentro del arreglo ("#0", "#1"…)
     — ver el "Opción N" del selector en views-results.js. Sin este segundo
     camino, elegir manualmente una banda sin etiqueta no tenía ningún
     efecto: la búsqueda por texto fallaba en silencio (porque comparaba
     contra un etiqueta vacío) y siempre se volvía a la banda por defecto. */
  function bandaPorEtiqueta(bandas, etiqueta, paciente) {
    if (!bandas || !etiqueta) return null;
    if (etiqueta.charAt(0) === "#") {
      var idx = parseInt(etiqueta.slice(1), 10);
      return isNaN(idx) ? null : (bandas[idx] || null);
    }
    var conEtiqueta = bandas.filter(function (b) { return b.etiqueta && b.etiqueta === etiqueta; });
    if (conEtiqueta.length <= 1) return conEtiqueta[0] || null;
    // Dos o más bandas pueden compartir la MISMA etiqueta a propósito (ej.
    // "ADULTOS" separado en Femenino/Masculino con rangos distintos, como
    // en las fases del ciclo menstrual que sí necesitan elegirse a mano
    // entre varias "ambos") — antes esto tomaba siempre la PRIMERA definida
    // sin mirar el sexo/edad real del paciente, así que un paciente
    // guardado una vez quedaba "pegado" para siempre a esa primera banda
    // en vez de la que de verdad le corresponde (bug real: un paciente
    // masculino mostrando el rango de la banda "ADULTOS" femenina). Aquí sí
    // se filtra por sexo/edad entre las que comparten etiqueta, y solo si
    // ninguna calza (ej. las fases del ciclo, todas "ambos") se usa la
    // primera como siempre.
    var queTambienCalzan = paciente ? candidatosBanda(conEtiqueta, paciente) : [];
    return queTambienCalzan[0] || conEtiqueta[0];
  }
  /* A partir de los valores ya guardados de un examen, arma el mapa
     {codigo: etiqueta} de las categorías (bandas) que se eligieron
     manualmente al capturar — para volver a mostrarlas igual al reabrir la
     orden, sin tener que re-adivinarlas. */
  function categoriasDeValores(valores) {
    var m = {};
    (valores || []).forEach(function (v) { if (v.categoria) m[v.codigo] = v.categoria; });
    return m;
  }
  /* Devuelve el parámetro (ya con overrides de fábrica/laboratorio
     aplicados) con su min/max/refText ajustados a la banda de género/edad
     que le corresponda al paciente, si el laboratorio configuró alguna para
     ese parámetro. Si "categoriaElegida" viene (una etiqueta de banda
     elegida a mano, ej. "Fase Folicular"), esa gana sobre la selección
     automática. Si no hay bandas, o ninguna calza, devuelve el parámetro
     tal cual (el rango general de siempre). El parámetro devuelto trae
     "bandaEtiqueta" cuando una banda aplicó, para que la pantalla de
     captura sepa qué mostrar seleccionado en el desplegable. */
  function parametroParaPaciente(examId, param, tenant, paciente, categoriaElegida) {
    var bandas = getBandas(tenant, examId, param.codigo);
    if (!bandas.length) return param;
    var banda = categoriaElegida ? bandaPorEtiqueta(bandas, categoriaElegida, paciente) : null;
    if (!banda) banda = seleccionarBanda(bandas, paciente);
    if (!banda) return param;
    // Si el parámetro también tiene "Rangos de Interpretación" (tramos con
    // su propia etiqueta, ej. "Prediabetes" — ver parametroEfectivo), ese
    // texto ya combinado es lo que debe imprimirse — no se reemplaza en
    // silencio por el texto de la banda de género/edad. Antes, tener ambas
    // cosas configuradas en el mismo parámetro hacía que los Rangos de
    // Interpretación quedaran guardados pero nunca se vieran en el PDF
    // (bug real reportado). El min/max de la banda sí se sigue aplicando,
    // como respaldo para cuando el resultado no cae en ningún tramo.
    var tieneRangos = param.rangosInterpretacion && param.rangosInterpretacion.length;
    // Cuando la banda es específica de un sexo, se aclara "(M)"/"(F)" junto
    // a la etiqueta en el texto impreso — ej. "ADULTOS (M): 4.3 - 5.8" en
    // vez de solo "ADULTOS: 4.3 - 5.8", que es ambiguo cuando el laboratorio
    // configuró una banda "ADULTOS" distinta por cada sexo (como hacen los
    // informes de los laboratorios de referencia grandes, y para que nunca
    // quede duda de cuál de las dos se está mostrando).
    var sufijoGenero = banda.genero && banda.genero !== "ambos" ? " (" + (banda.genero === "Masculino" ? "M" : "F") + ")" : "";
    return Object.assign({}, param, {
      min: banda.min, max: banda.max,
      refText: tieneRangos ? param.refText : (banda.refText || ((banda.etiqueta ? banda.etiqueta + sufijoGenero + ": " : "") + banda.min + " - " + banda.max + " " + (param.unidad || ""))),
      bandaEtiqueta: banda.etiqueta || ("#" + bandas.indexOf(banda))
    });
  }
  /* Índices hematimétricos del Cuadro Hemático (VCM/HCM/CHCM), calculados a
     partir de Hemoglobina (HB), Hematocrito (HTO) y Eritrocitos (ERI) con
     las fórmulas estándar — mismo mecanismo de "parámetro calculado" que ya
     usan LDL (Friedewald) y Globulinas (ver num() y evaluarFormula() más
     abajo), pero aplicado condicionalmente: muchos laboratorios hacen el
     cuadro hemático manual o su equipo no entrega estos índices, por eso
     NO quedan "calculado" en la definición base del catálogo (arriba) —
     solo se activan para el laboratorio que prenda
     tenant.calcularIndicesHematimetricos en Configuración, ver
     examenParaPaciente() más abajo. Así, por defecto, VCM/HCM/CHCM se
     siguen digitando a mano exactamente como siempre. */
  var FORMULAS_INDICES_HEMATIMETRICOS = {
    VCM: "(HTO * 10) / ERI",
    HCM: "(HB * 10) / ERI",
    CHCM: "(HB * 100) / HTO"
  };
  /* Igual que examenEfectivo, pero además resuelve las bandas de
     género/edad de cada parámetro para un paciente concreto — es lo que
     debe usarse en captura de resultados e informes PDF. "categoriasElegidas"
     es un mapa opcional {codigo: etiqueta} con las categorías ya elegidas a
     mano (ver categoriasDeValores). */
  function examenParaPaciente(examId, tenant, paciente, categoriasElegidas) {
    var ex = examenEfectivo(examId, tenant);
    if (!ex) return ex;
    var tieneBandas = !!(tenant && tenant.refBandas);
    var tieneIndicesCalculados = !!(tenant && tenant.calcularIndicesHematimetricos && examId === "HEM-001");
    if (!tieneBandas && !tieneIndicesCalculados) return ex;
    var clone = Object.assign({}, ex);
    clone.parametros = (Array.isArray(ex.parametros) ? ex.parametros : []).map(function (p) {
      var efectivo = tieneBandas ? parametroParaPaciente(examId, p, tenant, paciente, categoriasElegidas ? categoriasElegidas[p.codigo] : null) : p;
      var formula = tieneIndicesCalculados && FORMULAS_INDICES_HEMATIMETRICOS[p.codigo];
      if (formula) efectivo = Object.assign({}, efectivo, { calculado: true, formula: formula });
      return efectivo;
    });
    return clone;
  }

  /* Reordena un arreglo de objetos (exámenes de una orden, filas de un
     examen del catálogo, etc.) según la preferencia de orden GLOBAL del
     laboratorio (tenant.ordenExamenes: arreglo de examId). Los exámenes que
     no estén en esa lista conservan su orden relativo, al final.

     Si el laboratorio nunca personalizó el orden (el caso de la gran
     mayoría — tenant.ordenExamenes vacío), ANTES esta función no hacía
     nada y dejaba los exámenes en el orden en que se agregaron a ESA
     orden en particular — que depende de en qué secuencia la persona que
     la creó hizo clic en cada examen, y por eso dos órdenes con exactamente
     los mismos exámenes podían salir en un orden distinto cada vez (bug
     real: "a veces sale desordenado"). Ahora, sin configuración alguna,
     cae en el orden NATURAL y ESTABLE del catálogo del laboratorio
     (examenesEfectivos: primero los de BIOsoft en su orden de siempre,
     luego los propios del laboratorio en el orden en que los creó/
     importó) — el mismo punto de partida que ya usaba moverExamen() al
     personalizar el orden por primera vez — para que el informe de
     resultados (y la captura, y el catálogo) siempre salga igual, sin
     depender de cómo se armó cada orden. */
  function ordenarPorExamen(items, tenant, getExamId) {
    var orden = (tenant && tenant.ordenExamenes && tenant.ordenExamenes.length)
      ? tenant.ordenExamenes
      : examenesEfectivos(tenant).map(function (e) { return e.id; });
    return items.slice().sort(function (a, b) {
      var ia = orden.indexOf(getExamId(a)), ib = orden.indexOf(getExamId(b));
      if (ia === -1 && ib === -1) return 0;
      if (ia === -1) return 1;
      if (ib === -1) return -1;
      return ia - ib;
    });
  }

  /* Igual que ordenarPorExamen, pero para las SECCIONES del informe de
     resultados (ej. que "Hematología" siempre salga antes que "Química
     Sanguínea", sin importar en qué orden se agregaron los exámenes a esa
     orden en particular) — ver tenant.ordenSecciones, configurable desde
     Configuración → Diseño del Reporte de Resultados → "Orden de las
     Secciones". Sin personalizar (el caso de la gran mayoría), cae en el
     orden natural del catálogo (seccionesEfectivas), igual que
     ordenarPorExamen. Recibe directamente los ids de sección (strings),
     no objetos, porque así es como ya los maneja pdf.js (Object.keys de
     los exámenes agrupados por sección). */
  function ordenarSecciones(seccionIds, tenant) {
    var orden = (tenant && tenant.ordenSecciones && tenant.ordenSecciones.length)
      ? tenant.ordenSecciones
      : seccionesEfectivas(tenant).map(function (s) { return s.id; });
    return seccionIds.slice().sort(function (a, b) {
      var ia = orden.indexOf(a), ib = orden.indexOf(b);
      if (ia === -1 && ib === -1) return 0;
      if (ia === -1) return 1;
      if (ib === -1) return -1;
      return ia - ib;
    });
  }

  /* Mueve UNA sección un puesto arriba/abajo (direccion: -1/+1) dentro del
     orden guardado en tenant.ordenSecciones — si el laboratorio nunca lo
     personalizó, arranca del orden natural del catálogo, igual que
     moverExamen() en views-admin.js. Devuelve el nuevo arreglo completo de
     ids, listo para guardar tal cual en tenant.ordenSecciones. */
  function moverSeccionOrden(tenant, seccionId, direccion) {
    var todas = seccionesEfectivas(tenant).map(function (s) { return s.id; });
    var orden = (tenant.ordenSecciones && tenant.ordenSecciones.length) ? tenant.ordenSecciones.slice() : todas.slice();
    todas.forEach(function (id) { if (orden.indexOf(id) === -1) orden.push(id); });
    var pos = orden.indexOf(seccionId);
    var destino = pos + direccion;
    if (pos === -1 || destino < 0 || destino >= orden.length) return orden;
    var tmp = orden[pos]; orden[pos] = orden[destino]; orden[destino] = tmp;
    return orden;
  }

  /* Evalúa una fórmula aritmética simple (ej. "COLT - HDL - (TGD/5)") para
     un parámetro calculado — +, -, *, /, paréntesis, decimales y códigos
     de otros parámetros como variables. Deliberadamente NO usa eval()/
     Function(): es un parser propio, chico, para no ejecutar código
     arbitrario a partir de un texto que el usuario escribió en un campo
     de Configuración. "valores" es un mapa código -> valor ya capturado
     (de cualquier examen de la misma orden, no solo del mismo examen —
     ver captura de resultados). Lanza un Error con mensaje
     "FALTA:<código>" si falta el valor de alguna variable que usa la
     fórmula (el llamador lo usa para mostrar qué falta por diligenciar
     en vez de un resultado), o un mensaje descriptivo si la fórmula
     misma está mal escrita. */
  function evaluarFormula(formula, valores) {
    var s = String(formula || "").replace(/\s+/g, "");
    if (!s) throw new Error("Fórmula vacía.");
    var pos = 0;
    function peek() { return s[pos]; }
    function esDigito(c) { return c >= "0" && c <= "9"; }
    function esLetraCodigo(c) { return /[A-Za-z0-9_]/.test(c || ""); }
    function parseFactor() {
      var c = peek();
      if (c === undefined) throw new Error("Fórmula incompleta.");
      if (c === "-") { pos++; return -parseFactor(); }
      if (c === "+") { pos++; return parseFactor(); }
      if (c === "(") {
        pos++;
        var v = parseExpr();
        if (peek() !== ")") throw new Error('Falta un ")" en la fórmula.');
        pos++;
        return v;
      }
      if (esDigito(c) || c === ".") {
        var inicio = pos;
        while (pos < s.length && (esDigito(s[pos]) || s[pos] === ".")) pos++;
        return parseFloat(s.slice(inicio, pos));
      }
      if (/[A-Za-z_]/.test(c)) {
        var inicioCod = pos;
        while (pos < s.length && esLetraCodigo(s[pos])) pos++;
        var codigo = s.slice(inicioCod, pos);
        if (!(codigo in valores) || valores[codigo] === "" || valores[codigo] === null || valores[codigo] === undefined) {
          throw new Error("FALTA:" + codigo);
        }
        var num = parseFloat(valores[codigo]);
        if (isNaN(num)) throw new Error("FALTA:" + codigo);
        return num;
      }
      throw new Error('Carácter inesperado "' + c + '" en la fórmula.');
    }
    // Potencia/exponente ("^", ej. RAZON^ISI para calcular el I.N.R. a
    // partir de la Razón de Protrombina y el ISI del reactivo) — se ubica
    // entre parseFactor y parseTermino para que ligue MÁS fuerte que × y ÷
    // (2*3^2 = 18, no 36) y asociando a la derecha (2^3^2 = 2^9, como en
    // cualquier calculadora científica).
    function parsePotencia() {
      var v = parseFactor();
      if (peek() === "^") {
        pos++;
        var v2 = parsePotencia();
        v = Math.pow(v, v2);
      }
      return v;
    }
    function parseTermino() {
      var v = parsePotencia();
      while (peek() === "*" || peek() === "/") {
        var op = peek(); pos++;
        var v2 = parsePotencia();
        if (op === "*") v = v * v2; else v = v / v2;
      }
      return v;
    }
    function parseExpr() {
      var v = parseTermino();
      while (peek() === "+" || peek() === "-") {
        var op = peek(); pos++;
        var v2 = parseTermino();
        if (op === "+") v = v + v2; else v = v - v2;
      }
      return v;
    }
    var resultado = parseExpr();
    if (pos < s.length) throw new Error('Fórmula inválida cerca de "' + s.slice(pos) + '".');
    return resultado;
  }
  /* Códigos de parámetro (variables) que usa una fórmula — para mostrar,
     ANTES de intentar calcular, qué datos hacen falta (ej. "Se calcula
     cuando completes: Colesterol Total, HDL, Triglicéridos") sin tener
     que provocar el error de evaluarFormula() solo para leer los
     nombres. */
  function variablesDeFormula(formula) {
    var m = String(formula || "").match(/[A-Za-z_][A-Za-z0-9_]*/g);
    return m || [];
  }

  function round2(n) { return Math.round((n || 0) * 100) / 100; }
  // Separa un abono en sus líneas por moneda/método (ver
  // abono.detalleMultiMoneda, que guarda la Súper Caja — ui.js) para poder
  // mostrar "cuánto se recibió en cada moneda/método", no solo el total ya
  // convertido a la moneda base. Un abono viejo (de antes de la Súper Caja)
  // no tiene detalle — se trata como una sola línea en la moneda base. Si
  // el cliente pagó de más y le dieron vuelto (abono.monto, lo que de
  // verdad quedó aplicado a la orden, es MENOR a lo recibido), cada línea
  // se escala proporcionalmente para que la suma siga cuadrando exacto con
  // abono.monto — el vuelto no se registra en qué moneda se devolvió, así
  // que no hay forma de restarlo de una moneda en particular.
  // Vivía duplicada en views-caja.js (el cierre de un turno puntual) — se
  // trajo aquí para que "Reportes Administrativos → Cierre de Caja" (un
  // rango de fechas libre, de todo el laboratorio) use la MISMA lógica en
  // vez de su propio cálculo viejo de antes de la Súper Caja, que ignoraba
  // abono.detalleMultiMoneda y por eso no reflejaba bien un pago dividido
  // entre varias monedas/métodos (ej. parte en Cashea, parte en USD).
  function lineasAbono(tenant, abono) {
    var detalle = (abono.detalleMultiMoneda && abono.detalleMultiMoneda.length)
      ? abono.detalleMultiMoneda
      : [{ moneda: monedaBaseLabel(tenant), metodoPago: abono.metodoPago, monto: abono.monto, montoBase: abono.monto }];
    var recibidoTotalBase = detalle.reduce(function (a, d) { return a + (d.montoBase != null ? d.montoBase : d.monto || 0); }, 0);
    var factor = (recibidoTotalBase > 0 && (abono.monto || 0) < recibidoTotalBase - 0.009) ? (abono.monto / recibidoTotalBase) : 1;
    return detalle.map(function (d) {
      var base = d.montoBase != null ? d.montoBase : (d.monto || 0);
      return {
        moneda: d.moneda || monedaBaseLabel(tenant),
        metodoPago: d.metodoPago || abono.metodoPago,
        monto: round2((d.monto || 0) * factor),
        montoBase: round2(base * factor)
      };
    }).filter(function (l) { return l.montoBase > 0.009; });
  }

  // -----------------------------------------------------------------------
  // MÉTODOS DE PAGO: los de siempre (fijos, los usa cualquier laboratorio)
  // más los que cada laboratorio quiera agregar (tenant.metodosPagoPersonalizados
  // — ver "Métodos de Pago" en Configuración, views-admin.js). Antes la
  // lista vivía repetida y ligeramente distinta en cada archivo (recibo de
  // orden, recibo de cotización, cotizador, caja…) — ahora es un solo lugar,
  // y cualquier laboratorio puede agregar el suyo propio (ej. "Zinli",
  // "Binance", "Pago QR") sin que BIOsoft tenga que salir a programarlo.
  // "cashea" sigue siendo exclusivo de Venezuela; "mixto" nunca se ofrece
  // para elegir a mano, solo es la etiqueta de un pago ya combinado entre
  // varias monedas/métodos en la Súper Caja.
  var METODOS_PAGO_BASE = {
    efectivo: "Efectivo", transferencia: "Transferencia", tarjeta: "Tarjeta Débito/Crédito",
    zelle: "Zelle", pago_movil: "Pago Móvil", cashea: "Cashea", mixto: "Mixto (ver detalle)", otro: "Otro"
  };
  function metodosPagoPersonalizados(tenant) {
    return (tenant && Array.isArray(tenant.metodosPagoPersonalizados)) ? tenant.metodosPagoPersonalizados : [];
  }
  // Todos los métodos que el laboratorio puede ofrecer para elegir, en
  // orden: primero los de siempre, luego los suyos propios en el orden en
  // que los agregó. [{codigo, nombre, personalizado}]
  function metodosPagoEfectivos(tenant) {
    var base = Object.keys(METODOS_PAGO_BASE)
      .filter(function (k) { return k !== "mixto" && (k !== "cashea" || (tenant && tenant.pais === "VE")); })
      .map(function (k) { return { codigo: k, nombre: METODOS_PAGO_BASE[k], personalizado: false }; });
    return base.concat(metodosPagoPersonalizados(tenant).map(function (m) { return { codigo: m.codigo, nombre: m.nombre, personalizado: true }; }));
  }
  // El nombre a mostrar para un código de método ya guardado (en un pago,
  // un movimiento de caja, un asiento, etc.) — revisa primero los de
  // siempre, luego los personalizados de este laboratorio, y si ninguno
  // coincide (ej. un laboratorio borró un método personalizado que sigue
  // en pagos viejos) muestra el código tal cual, nunca un "—" que oculte
  // el dato real.
  function labelMetodoPago(tenant, codigo) {
    if (!codigo) return "—";
    if (METODOS_PAGO_BASE[codigo]) return METODOS_PAGO_BASE[codigo];
    var propio = metodosPagoPersonalizados(tenant).filter(function (m) { return m.codigo === codigo; })[0];
    return propio ? propio.nombre : codigo;
  }
  // Código interno (slug) a partir del nombre que escriba el laboratorio —
  // sin tildes/espacios/mayúsculas, y sin chocar con uno de siempre ni con
  // otro personalizado ya guardado (le agrega "_2", "_3"... si hace falta).
  function slugMetodoPago(nombre, existentes) {
    var base = String(nombre || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
      .replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "metodo";
    var ocupados = Object.keys(METODOS_PAGO_BASE).concat((existentes || []).map(function (m) { return m.codigo; }));
    var candidato = base, i = 1;
    while (ocupados.indexOf(candidato) !== -1) { i++; candidato = base + "_" + i; }
    return candidato;
  }

  // Tamaño de hoja para la Factura/Recibo "sin membrete" (papel pre-impreso
  // de fábrica, ver tenant.facturaConMembrete en Configuración → Operación):
  // cada laboratorio puede tener un papel distinto al estándar carta (ej. un
  // talonario a media carta) — [ancho, alto] en puntos, SIEMPRE en el mismo
  // orden (el más angosto primero); jsPDF se encarga de voltearlo según la
  // orientación elegida (ver formatoPapelFactura).
  var TAMANOS_PAPEL_FACTURA = { carta: [612, 792], oficio: [612, 936], media_carta: [396, 612] };
  function formatoPapelFactura(tenant) {
    var dims;
    if (tenant && tenant.facturaPapelTamano === "personalizado" && tenant.facturaPapelAnchoCm && tenant.facturaPapelAltoCm) {
      dims = [tenant.facturaPapelAnchoCm * 28.3465, tenant.facturaPapelAltoCm * 28.3465];
    } else {
      dims = TAMANOS_PAPEL_FACTURA[tenant && tenant.facturaPapelTamano] || TAMANOS_PAPEL_FACTURA.carta;
    }
    return { format: dims, orientation: (tenant && tenant.facturaPapelOrientacion === "horizontal") ? "l" : "p" };
  }

  global.BIO_CATALOG = {
    PAISES: PAISES,
    MONEDAS_PAGO: MONEDAS_PAGO, monedaPagoLabel: monedaPagoLabel,
    monedasCajaEfectivas: monedasCajaEfectivas, monedasPagoEfectivas: monedasPagoEfectivas, convertirBaseAMonedaCaja: convertirBaseAMonedaCaja, convertirMonedaCajaABase: convertirMonedaCajaABase,
    lineasAbono: lineasAbono,
    evaluarFormula: evaluarFormula, variablesDeFormula: variablesDeFormula,
    rolLabel: rolLabel,
    tituloFirmaProfesional: tituloFirmaProfesional,
    documentoTributarioLabel: documentoTributarioLabel,
    normalizarDocumentoTributario: normalizarDocumentoTributario,
    esTenantBiomol: esTenantBiomol, documentoVisible: documentoVisible,
    metodosPagoEfectivos: metodosPagoEfectivos, labelMetodoPago: labelMetodoPago, slugMetodoPago: slugMetodoPago,
    formatoPapelFactura: formatoPapelFactura,
    SECCIONES: SECCIONES,
    PERMISOS_EXTRA_DISPONIBLES: PERMISOS_EXTRA_DISPONIBLES,
    PERMISOS_BASE_RESTRINGIBLES: PERMISOS_BASE_RESTRINGIBLES,
    TAMANOS_ETIQUETA_SUGERIDOS: TAMANOS_ETIQUETA_SUGERIDOS,
    IMPRESORAS_ETIQUETA_SUGERIDAS: IMPRESORAS_ETIQUETA_SUGERIDAS,
    TUBOS: TUBOS,
    EXAMENES: EXAMENES,
    TIPOS_DOCUMENTO: TIPOS_DOCUMENTO,
    TIPOS_AFILIACION: TIPOS_AFILIACION,
    DIVISION_ADMINISTRATIVA_LABEL: DIVISION_ADMINISTRATIVA_LABEL,
    SUBDIVISION_LABEL: SUBDIVISION_LABEL,
    DEPARTAMENTOS_MUNICIPIOS: DEPARTAMENTOS_MUNICIPIOS,
    LOCALIDADES_BOGOTA: LOCALIDADES_BOGOTA,
    EPS_COLOMBIA: EPS_COLOMBIA,
    PROCEDENCIAS: PROCEDENCIAS,
    PRIORIDADES: PRIORIDADES,
    catalogoDisclaimer: catalogoDisclaimer,
    seccionNombre: seccionNombre,
    seccionesEfectivas: seccionesEfectivas,
    crearSeccionPersonalizada: crearSeccionPersonalizada,
    eliminarSeccionPersonalizada: eliminarSeccionPersonalizada,
    sedesEfectivas: sedesEfectivas,
    sedePorId: sedePorId,
    crearSede: crearSede,
    actualizarSede: actualizarSede,
    eliminarSede: eliminarSede,
    tomasMuestraEfectivas: tomasMuestraEfectivas,
    tomaMuestraPorId: tomaMuestraPorId,
    crearTomaMuestra: crearTomaMuestra,
    actualizarTomaMuestra: actualizarTomaMuestra,
    eliminarTomaMuestra: eliminarTomaMuestra,
    sedeNombre: sedeNombre, sedeColor: sedeColor, sedeTagHtml: sedeTagHtml, sedeProcesamientoDelExamen: sedeProcesamientoDelExamen,
    tenantEfectivoParaSede: tenantEfectivoParaSede,
    tomaMuestraNombre: tomaMuestraNombre,
    // Constructores de parámetro (ver su definición arriba, cerca de
    // EXAMENES) — se exportan para que "Subir Excel de Exámenes"
    // (views-admin.js) arme cada parámetro con la MISMA forma exacta que
    // usa el catálogo de fábrica, en vez de duplicar esa lógica aparte.
    num: num,
    cual: cual,
    desc: desc,
    texto: texto,
    examenPorId: examenPorId,
    examenesEfectivos: examenesEfectivos,
    examenesConMismoNombre: examenesConMismoNombre,
    gruposExamenesDuplicados: gruposExamenesDuplicados,
    examenesDisponibles: examenesDisponibles,
    ocultarExamenFabrica: ocultarExamenFabrica,
    mostrarExamenFabrica: mostrarExamenFabrica,
    incluirExamenFabricaEnSoloPropios: incluirExamenFabricaEnSoloPropios,
    quitarExamenFabricaDeSoloPropios: quitarExamenFabricaDeSoloPropios,
    examenFabricaIncluidoEnSoloPropios: examenFabricaIncluidoEnSoloPropios,
    examenOculto: examenOculto,
    examenPersonalizadoPorId: examenPersonalizadoPorId,
    esExamenPropio: esExamenPropio,
    crearExamenPersonalizado: crearExamenPersonalizado, duplicarExamenVeterinario: duplicarExamenVeterinario,
    actualizarExamenPersonalizado: actualizarExamenPersonalizado,
    eliminarExamenPersonalizado: eliminarExamenPersonalizado, restablecerExamenAFabrica: restablecerExamenAFabrica,
    bulkUpsertExamenesPersonalizadosCompletos: bulkUpsertExamenesPersonalizadosCompletos,
    reclasificarExamenesPropiosPorCups: reclasificarExamenesPropiosPorCups,
    examenCatalogoPorNombreOCups: examenCatalogoPorNombreOCups,
    sincronizarCatalogoDesdeReferencia: sincronizarCatalogoDesdeReferencia,
    seccionPorNombre: seccionPorNombre,
    cambiarMetodoExamen: cambiarMetodoExamen,
    cambiarSeccionExamen: cambiarSeccionExamen,
    cambiarTuboExamen: cambiarTuboExamen,
    tuboInfo: tuboInfo,
    fmtMonedaAdicional: fmtMonedaAdicional, convertirMonedaAdicional: convertirMonedaAdicional, monedaBaseLabel: monedaBaseLabel, fmtMonedaBase: fmtMonedaBase, calcularCopago: calcularCopago,
    equivalentesOtrasMonedas: equivalentesOtrasMonedas, textoEquivalentesOtrasMonedas: textoEquivalentesOtrasMonedas,
    decimalesConfigurados: decimalesConfigurados, fmtEnMoneda: fmtEnMoneda,
    porcentajeIvaSugerido: porcentajeIvaSugerido, desgloseIva: desgloseIva, montoEnBolivares: montoEnBolivares, textoTasaCambio: textoTasaCambio,
    nombreImpuestoSugerido: nombreImpuestoSugerido, nombreImpuesto: nombreImpuesto,
    montoAdeudarPaciente: montoAdeudarPaciente, totalAbonado: totalAbonado, saldoPendienteOrden: saldoPendienteOrden,
    generarCodigoConsulta: generarCodigoConsulta,
    calcularFlag: calcularFlag,
    examenEfectivo: examenEfectivo,
    agruparPorFamilia: agruparPorFamilia,
    parametroEfectivo: parametroEfectivo,
    tieneOverride: tieneOverride,
    examenPermiteAnexo: examenPermiteAnexo, setExamenPermiteAnexo: setExamenPermiteAnexo,
    setOverride: setOverride,
    clearOverride: clearOverride,
    renombrarExamen: renombrarExamen,
    ordenarCampos: ordenarCampos,
    ocultarCampo: ocultarCampo,
    mostrarCampo: mostrarCampo,
    agregarCampoPersonalizado: agregarCampoPersonalizado,
    aplicarPlantillaCoprologico: aplicarPlantillaCoprologico,
    aplicarPlantillaUroanalisis: aplicarPlantillaUroanalisis,
    quitarCampoPersonalizado: quitarCampoPersonalizado,
    ordenarPorExamen: ordenarPorExamen, ordenarSecciones: ordenarSecciones, moverSeccionOrden: moverSeccionOrden,
    getBandas: getBandas,
    setBandas: setBandas,
    tieneBandas: tieneBandas,
    edadEnAniosDecimal: edadEnAniosDecimal,
    edadDecimalDelPaciente: edadDecimalDelPaciente,
    esMenorDeEdad: esMenorDeEdad,
    responsableFacturacion: responsableFacturacion,
    seleccionarBanda: seleccionarBanda,
    candidatosBanda: candidatosBanda,
    bandaPorEtiqueta: bandaPorEtiqueta,
    categoriasDeValores: categoriasDeValores,
    parametroParaPaciente: parametroParaPaciente,
    examenParaPaciente: examenParaPaciente,
    getRangosInterpretacion: getRangosInterpretacion,
    setRangosInterpretacion: setRangosInterpretacion,
    tieneRangosInterpretacion: tieneRangosInterpretacion,
    rangoParaValor: rangoParaValor,
    textoReferenciaRangos: textoReferenciaRangos,
    RESULTADOS_ANTIBIOGRAMA: RESULTADOS_ANTIBIOGRAMA,
    CLASE_IGE_TABLA: CLASE_IGE_TABLA,
    claseIgE: claseIgE,
    antibioticosEfectivos: antibioticosEfectivos,
    crearAntibioticoPersonalizado: crearAntibioticoPersonalizado,
    alergenosEfectivos: alergenosEfectivos,
    crearAlergenoPersonalizado: crearAlergenoPersonalizado,
    parasitosEfectivos: parasitosEfectivos,
    crearParasitoPersonalizado: crearParasitoPersonalizado,
    CRUCES_PARASITO: CRUCES_PARASITO,
    PARASITO_NEGATIVO_CODIGO: PARASITO_NEGATIVO_CODIGO,
    PARASITO_NEGATIVO_NOMBRE: PARASITO_NEGATIVO_NOMBRE,
    GERMENES_URINARIOS_FRECUENTES: GERMENES_URINARIOS_FRECUENTES,
    GERMENES_URINARIOS_GRUPOS_ORDEN: GERMENES_URINARIOS_GRUPOS_ORDEN,
    germenesUrinariosEfectivos: germenesUrinariosEfectivos,
    crearGermenUrinarioPersonalizado: crearGermenUrinarioPersonalizado,
    germenesEfectivos: germenesEfectivos,
    germenesFrecuentes: germenesFrecuentes,
    germenesGruposOrden: germenesGruposOrden,
    crearGermenPersonalizado: crearGermenPersonalizado,
    panelCatalogo: panelCatalogo,
    panelFrecuentes: panelFrecuentes,
    panelAgregarPersonalizado: panelAgregarPersonalizado,
    panelEsPersonalizado: panelEsPersonalizado,
    panelEditarPersonalizado: panelEditarPersonalizado,
    panelEliminarPersonalizado: panelEliminarPersonalizado,
    parsePanelValor: parsePanelValor,
    segmentosGermen: segmentosGermen,
    organismosDeExamen: organismosDeExamen,
    panelCompleto: panelCompleto,
    RIPS_DISCLAIMER: RIPS_DISCLAIMER,
    ripsTipoDocumento: ripsTipoDocumento,
    ripsTipoUsuario: ripsTipoUsuario,
    ripsViaIngreso: ripsViaIngreso,
    RIPS_ZONA_RESIDENCIAL: RIPS_ZONA_RESIDENCIAL,
    MUNICIPIOS_DANE_COMUNES: MUNICIPIOS_DANE_COMUNES,
    RIPS_FINALIDAD_TECNOLOGIA: RIPS_FINALIDAD_TECNOLOGIA,
    PROVEEDORES_FACTURACION_CO: PROVEEDORES_FACTURACION_CO,
    PROVEEDORES_FACTURACION_EC: PROVEEDORES_FACTURACION_EC
  };
})(window);
