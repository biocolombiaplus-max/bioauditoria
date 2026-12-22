/* BIOsoft — Módulo Contable: motor de partida doble (plan de cuentas,
   libro diario, libro mayor, balance de comprobación, estado de
   resultados y balance general), más las plantillas de Plan de Cuentas
   por defecto de cada país donde el módulo está disponible (Colombia y
   Venezuela, por ahora).

   Es un libro de uso INTERNO del laboratorio, pensado para que el
   administrador y su contador lleven un control profesional de ingresos,
   gastos y resultados — no reemplaza la declaración de impuestos oficial
   ante la autoridad tributaria de cada país (mismo criterio ya usado en
   "FV Borrador" — ver views-facturacion.js): el administrador y su
   contador son quienes validan y ajustan el Plan de Cuentas a su
   necesidad real antes de confiar en los reportes para una decisión
   oficial.

   Este archivo NO toca Firestore ni el DOM — es puro cálculo sobre los
   datos que le pasen (cuentas/asientos), para poder probarlo aparte con
   un script de Node antes de conectarlo a la UI (ver store.js para la
   persistencia y views-contabilidad.js para la pantalla). */
(function (global) {
  "use strict";

  // Clase contable (primer dígito del código, igual convención en los dos
  // países) -> a qué lado del balance/estado de resultados pertenece.
  var TIPOS = { activo: 1, pasivo: 2, patrimonio: 3, ingreso: 4, gasto: 5, costo: 6 };

  /* Plan de Cuentas por defecto, uno por país soportado. Los códigos
     siguen la lógica de clases 1-6 del PUC colombiano (Decreto 2650 de
     1993) — en Venezuela no hay un plan único obligatorio por ley, pero
     esta misma numeración por clases es de uso extendido en la práctica
     contable venezolana, así que se usa igual para no duplicar la lógica
     del motor y para que sea igual de fácil de entender en los dos
     países. "naturaleza" es explícita por cuenta (no se deriva solo del
     tipo) porque hay cuentas "contra" cuya naturaleza es la opuesta a su
     clase (ej. Depreciación Acumulada es clase 1/Activo pero su saldo
     normal es crédito; Devoluciones en Ventas es clase 4/Ingreso pero su
     saldo normal es débito). */
  var PLAN_CUENTAS_DEFECTO = {
    CO: [
      { codigo: "1105", nombre: "Caja General", tipo: "activo", naturaleza: "debito" },
      { codigo: "1110", nombre: "Bancos", tipo: "activo", naturaleza: "debito" },
      { codigo: "1305", nombre: "Clientes (Cuentas por Cobrar - Particulares)", tipo: "activo", naturaleza: "debito" },
      { codigo: "1306", nombre: "Cuentas por Cobrar - Convenios y Aliados", tipo: "activo", naturaleza: "debito" },
      { codigo: "1307", nombre: "Cuentas por Cobrar - Cashea", tipo: "activo", naturaleza: "debito" },
      { codigo: "1355", nombre: "Anticipo de Impuestos y Contribuciones", tipo: "activo", naturaleza: "debito" },
      { codigo: "1435", nombre: "Inventario de Reactivos e Insumos", tipo: "activo", naturaleza: "debito" },
      { codigo: "1524", nombre: "Equipo de Laboratorio (Propiedad, Planta y Equipo)", tipo: "activo", naturaleza: "debito" },
      { codigo: "1592", nombre: "Depreciación Acumulada", tipo: "activo", naturaleza: "credito" },
      { codigo: "2205", nombre: "Proveedores Nacionales", tipo: "pasivo", naturaleza: "credito" },
      { codigo: "2365", nombre: "Retención en la Fuente por Pagar", tipo: "pasivo", naturaleza: "credito" },
      { codigo: "2367", nombre: "IVA por Pagar", tipo: "pasivo", naturaleza: "credito" },
      { codigo: "2370", nombre: "Retenciones y Aportes de Nómina por Pagar", tipo: "pasivo", naturaleza: "credito" },
      { codigo: "2505", nombre: "Obligaciones Laborales por Pagar", tipo: "pasivo", naturaleza: "credito" },
      { codigo: "2595", nombre: "Otros Pasivos", tipo: "pasivo", naturaleza: "credito" },
      { codigo: "3115", nombre: "Capital Social / Aportes del Propietario", tipo: "patrimonio", naturaleza: "credito" },
      { codigo: "3605", nombre: "Utilidades Acumuladas (Ejercicios Anteriores)", tipo: "patrimonio", naturaleza: "credito" },
      { codigo: "4135", nombre: "Ingresos por Servicios de Laboratorio Clínico", tipo: "ingreso", naturaleza: "credito" },
      { codigo: "4140", nombre: "Ingresos por Convenios y Aliados", tipo: "ingreso", naturaleza: "credito" },
      { codigo: "4210", nombre: "Otros Ingresos", tipo: "ingreso", naturaleza: "credito" },
      { codigo: "4275", nombre: "Devoluciones y Descuentos en Ventas", tipo: "ingreso", naturaleza: "debito" },
      { codigo: "5105", nombre: "Gastos de Personal", tipo: "gasto", naturaleza: "debito" },
      { codigo: "5110", nombre: "Honorarios Profesionales", tipo: "gasto", naturaleza: "debito" },
      { codigo: "5115", nombre: "Impuestos (Industria, Comercio y Otros)", tipo: "gasto", naturaleza: "debito" },
      { codigo: "5120", nombre: "Arrendamientos", tipo: "gasto", naturaleza: "debito" },
      { codigo: "5135", nombre: "Servicios Públicos", tipo: "gasto", naturaleza: "debito" },
      { codigo: "5140", nombre: "Mantenimiento y Reparaciones", tipo: "gasto", naturaleza: "debito" },
      { codigo: "5145", nombre: "Seguros", tipo: "gasto", naturaleza: "debito" },
      { codigo: "5195", nombre: "Gastos Diversos", tipo: "gasto", naturaleza: "debito" },
      { codigo: "5305", nombre: "Gastos Financieros (Comisiones Bancarias y Cashea)", tipo: "gasto", naturaleza: "debito" },
      { codigo: "6135", nombre: "Costo de Reactivos e Insumos Consumidos", tipo: "costo", naturaleza: "debito" },
      { codigo: "6140", nombre: "Costo de Exámenes Remitidos a Terceros", tipo: "costo", naturaleza: "debito" }
    ],
    VE: [
      { codigo: "1105", nombre: "Caja General", tipo: "activo", naturaleza: "debito" },
      { codigo: "1110", nombre: "Bancos", tipo: "activo", naturaleza: "debito" },
      { codigo: "1305", nombre: "Cuentas por Cobrar - Clientes", tipo: "activo", naturaleza: "debito" },
      { codigo: "1306", nombre: "Cuentas por Cobrar - Convenios y Aliados", tipo: "activo", naturaleza: "debito" },
      { codigo: "1307", nombre: "Cuentas por Cobrar - Cashea", tipo: "activo", naturaleza: "debito" },
      { codigo: "1355", nombre: "Anticipo de Impuestos", tipo: "activo", naturaleza: "debito" },
      { codigo: "1435", nombre: "Inventario de Reactivos e Insumos", tipo: "activo", naturaleza: "debito" },
      { codigo: "1524", nombre: "Mobiliario y Equipo de Laboratorio", tipo: "activo", naturaleza: "debito" },
      { codigo: "1592", nombre: "Depreciación Acumulada", tipo: "activo", naturaleza: "credito" },
      { codigo: "2205", nombre: "Proveedores Nacionales", tipo: "pasivo", naturaleza: "credito" },
      { codigo: "2367", nombre: "IVA Débito Fiscal por Pagar", tipo: "pasivo", naturaleza: "credito" },
      { codigo: "2370", nombre: "Retenciones de IVA e ISLR por Pagar", tipo: "pasivo", naturaleza: "credito" },
      { codigo: "2505", nombre: "Prestaciones Sociales y Nómina por Pagar", tipo: "pasivo", naturaleza: "credito" },
      { codigo: "2595", nombre: "Otros Pasivos", tipo: "pasivo", naturaleza: "credito" },
      { codigo: "3115", nombre: "Capital Social", tipo: "patrimonio", naturaleza: "credito" },
      { codigo: "3605", nombre: "Utilidades Acumuladas (Ejercicios Anteriores)", tipo: "patrimonio", naturaleza: "credito" },
      { codigo: "4135", nombre: "Ingresos por Servicios de Laboratorio Clínico", tipo: "ingreso", naturaleza: "credito" },
      { codigo: "4140", nombre: "Ingresos por Convenios y Aliados", tipo: "ingreso", naturaleza: "credito" },
      { codigo: "4210", nombre: "Otros Ingresos", tipo: "ingreso", naturaleza: "credito" },
      { codigo: "4275", nombre: "Devoluciones y Descuentos en Ventas", tipo: "ingreso", naturaleza: "debito" },
      { codigo: "5105", nombre: "Gastos de Personal", tipo: "gasto", naturaleza: "debito" },
      { codigo: "5110", nombre: "Honorarios Profesionales (Bioanalistas)", tipo: "gasto", naturaleza: "debito" },
      { codigo: "5115", nombre: "Impuestos Municipales", tipo: "gasto", naturaleza: "debito" },
      { codigo: "5120", nombre: "Arrendamientos", tipo: "gasto", naturaleza: "debito" },
      { codigo: "5135", nombre: "Servicios Básicos (Electricidad, Agua, Internet)", tipo: "gasto", naturaleza: "debito" },
      { codigo: "5140", nombre: "Mantenimiento y Reparaciones", tipo: "gasto", naturaleza: "debito" },
      { codigo: "5145", nombre: "Seguros", tipo: "gasto", naturaleza: "debito" },
      { codigo: "5195", nombre: "Gastos Diversos", tipo: "gasto", naturaleza: "debito" },
      { codigo: "5305", nombre: "Gastos Financieros (Comisiones Bancarias y Cashea)", tipo: "gasto", naturaleza: "debito" },
      { codigo: "6135", nombre: "Costo de Reactivos e Insumos Consumidos", tipo: "costo", naturaleza: "debito" },
      { codigo: "6140", nombre: "Costo de Exámenes Remitidos a Terceros", tipo: "costo", naturaleza: "debito" }
    ]
  };
  // Países donde el Módulo Contable está disponible hoy — ver también
  // router.js (candado del menú) y views-admin.js (autorización en Plan).
  var PAISES_CON_CONTABILIDAD = ["CO", "VE"];
  function paisTieneContabilidad(pais) { return PAISES_CON_CONTABILIDAD.indexOf(pais) !== -1; }
  function planCuentasPorDefecto(pais) {
    return (PLAN_CUENTAS_DEFECTO[pais] || PLAN_CUENTAS_DEFECTO.CO).map(function (c) { return Object.assign({}, c); });
  }
  // Sugerencia de naturaleza para una cuenta NUEVA que el administrador
  // cree a mano, según la clase elegida — una cuenta "contra" poco común
  // la puede cambiar él mismo, esto es solo el valor por defecto del
  // formulario.
  function naturalezaSugerida(tipo) {
    return (tipo === "activo" || tipo === "gasto" || tipo === "costo") ? "debito" : "credito";
  }

  // Mapeo por defecto de método de pago -> cuenta donde cae el dinero
  // recibido, usado por el asiento automático de ingresos (ver store.js).
  // Cashea no cae directo a Caja/Bancos: es una financiera que le paga al
  // laboratorio DESPUÉS (descontando su comisión), así que lo correcto es
  // una cuenta de Cuentas por Cobrar propia, no Caja ni Bancos — de ahí la
  // pregunta real del usuario de "cuánto está debiendo Cashea".
  var CUENTA_POR_METODO_DEFECTO = {
    efectivo: "1105", transferencia: "1110", tarjeta: "1110", pago_movil: "1110", zelle: "1110",
    cashea: "1307", otro: "1110", mixto: "1110"
  };

  function round2(n) { return Math.round((n || 0) * 100) / 100; }

  /* Valida que un conjunto de líneas de un asiento (cada una con
     cuentaCodigo y, SOLO uno de los dos, debito o credito) cumpla la
     partida doble: al menos 2 líneas con monto, cada línea con un único
     lado, y el total débito = total crédito. Es la única regla que de
     verdad "protege" la contabilidad de quedar descuadrada — se corre
     tanto en el asiento manual (Libro Diario) como en cualquier asiento
     automático. */
  function validarLineasAsiento(lineas) {
    var limpias = (lineas || []).map(function (l) {
      return { cuentaCodigo: l.cuentaCodigo, debito: round2(l.debito || 0), credito: round2(l.credito || 0), detalle: l.detalle || "" };
    }).filter(function (l) { return l.cuentaCodigo && (l.debito > 0.009 || l.credito > 0.009); });
    if (limpias.length < 2) return { valido: false, error: "Un asiento necesita al menos 2 líneas con monto." };
    for (var i = 0; i < limpias.length; i++) {
      if (limpias[i].debito > 0.009 && limpias[i].credito > 0.009) {
        return { valido: false, error: "Cada línea va solo a un lado: Débito o Crédito, nunca los dos." };
      }
    }
    var totalDebito = round2(limpias.reduce(function (a, l) { return a + l.debito; }, 0));
    var totalCredito = round2(limpias.reduce(function (a, l) { return a + l.credito; }, 0));
    if (Math.abs(totalDebito - totalCredito) > 0.009) {
      return { valido: false, error: "El asiento no cuadra: Débito $" + totalDebito.toLocaleString("es-CO") + " vs. Crédito $" + totalCredito.toLocaleString("es-CO") + ". Deben ser iguales." };
    }
    return { valido: true, lineas: limpias, total: totalDebito };
  }

  /* El saldo de una cuenta, según su naturaleza, a partir de lo acumulado
     en Débito y en Crédito. Una cuenta de naturaleza "debito" (Activo,
     Gasto, Costo) crece con el débito; una de naturaleza "credito"
     (Pasivo, Patrimonio, Ingreso) crece con el crédito — restarle el lado
     contrario da su saldo real. */
  function saldoCuenta(naturaleza, totalDebito, totalCredito) {
    return naturaleza === "credito" ? round2(totalCredito - totalDebito) : round2(totalDebito - totalCredito);
  }

  /* Arma el Libro Mayor: para cada cuenta del Plan de Cuentas, su saldo
     inicial (todo lo contabilizado ANTES de "desde"), sus movimientos
     dentro de la ventana [desde, hasta] y su saldo final. Los asientos ya
     deben venir filtrados a este tenant/laboratorio — esta función es
     pura, no conoce Firestore. "asientos": [{fecha (ISO), lineas:[...]}]. */
  function calcularLibroMayor(cuentas, asientos, desde, hasta) {
    var porCuenta = {};
    cuentas.forEach(function (c) {
      porCuenta[c.codigo] = { cuenta: c, saldoInicial: 0, debitos: 0, creditos: 0, movimientos: [] };
    });
    var ordenados = asientos.slice().sort(function (a, b) { return (a.fecha || "").localeCompare(b.fecha || ""); });
    ordenados.forEach(function (asiento) {
      var fechaDia = (asiento.fecha || "").slice(0, 10);
      var enVentana = fechaDia >= desde && fechaDia <= hasta;
      var esAnterior = fechaDia < desde;
      (asiento.lineas || []).forEach(function (l) {
        var fila = porCuenta[l.cuentaCodigo];
        if (!fila) return; // cuenta que ya no existe en el plan vigente — no debería pasar, pero no se cae el reporte por eso
        if (esAnterior) {
          fila.saldoInicial = round2(fila.saldoInicial + saldoCuenta(fila.cuenta.naturaleza, l.debito || 0, l.credito || 0));
        } else if (enVentana) {
          fila.debitos = round2(fila.debitos + (l.debito || 0));
          fila.creditos = round2(fila.creditos + (l.credito || 0));
          fila.movimientos.push({ fecha: asiento.fecha, numero: asiento.numero, concepto: asiento.concepto, origen: asiento.origen, debito: l.debito || 0, credito: l.credito || 0, detalle: l.detalle || "" });
        }
      });
    });
    return Object.keys(porCuenta).map(function (cod) {
      var f = porCuenta[cod];
      f.saldoFinal = round2(f.saldoInicial + saldoCuenta(f.cuenta.naturaleza, f.debitos, f.creditos));
      return f;
    }).sort(function (a, b) { return a.cuenta.codigo.localeCompare(b.cuenta.codigo); });
  }

  /* Balance de Comprobación: una fila por cuenta con movimiento (saldo
     inicial, movimiento débito/crédito del periodo, saldo final) más los
     totales de control — en una contabilidad bien cuadrada, el total de
     Saldo Inicial Débito siempre debe ser igual al de Crédito, y lo mismo
     para Saldo Final (el total de Movimiento Débito = Movimiento Crédito
     ya lo garantiza validarLineasAsiento en cada asiento individual). */
  function calcularBalanceComprobacion(libroMayor) {
    var filas = libroMayor.filter(function (f) { return Math.abs(f.saldoInicial) > 0.009 || f.debitos > 0.009 || f.creditos > 0.009 || Math.abs(f.saldoFinal) > 0.009; });
    function lado(valor, naturaleza) {
      // Reparte un saldo (ya en su signo natural) a la columna Débito o
      // Crédito que le corresponde, para la tabla tradicional de 2
      // columnas de un balance de comprobación.
      if (Math.abs(valor) < 0.009) return { debito: 0, credito: 0 };
      var esDebito = (naturaleza === "debito") === (valor >= 0);
      return esDebito ? { debito: Math.abs(valor), credito: 0 } : { debito: 0, credito: Math.abs(valor) };
    }
    var totales = { siDebito: 0, siCredito: 0, movDebito: 0, movCredito: 0, sfDebito: 0, sfCredito: 0 };
    var tabla = filas.map(function (f) {
      var si = lado(f.saldoInicial, f.cuenta.naturaleza);
      var sf = lado(f.saldoFinal, f.cuenta.naturaleza);
      totales.siDebito = round2(totales.siDebito + si.debito); totales.siCredito = round2(totales.siCredito + si.credito);
      totales.movDebito = round2(totales.movDebito + f.debitos); totales.movCredito = round2(totales.movCredito + f.creditos);
      totales.sfDebito = round2(totales.sfDebito + sf.debito); totales.sfCredito = round2(totales.sfCredito + sf.credito);
      return { cuenta: f.cuenta, saldoInicial: si, movDebito: f.debitos, movCredito: f.creditos, saldoFinal: sf };
    });
    return { filas: tabla, totales: totales, cuadra: Math.abs(totales.sfDebito - totales.sfCredito) < 0.01 };
  }

  /* Estado de Resultados del periodo: Ingresos - Devoluciones - Costos -
     Gastos = Utilidad (o Pérdida) del Ejercicio. Cada grupo lista sus
     cuentas con movimiento (el saldo del periodo, no el acumulado — ver
     saldoCuenta aplicada solo sobre debitos/creditos del rango). */
  function calcularEstadoResultados(libroMayor) {
    function grupo(tipo) {
      var cuentas = libroMayor.filter(function (f) { return f.cuenta.tipo === tipo && (f.debitos > 0.009 || f.creditos > 0.009); });
      var filas = cuentas.map(function (f) {
        return { cuenta: f.cuenta, valor: saldoCuenta(f.cuenta.naturaleza, f.debitos, f.creditos) };
      });
      var total = round2(filas.reduce(function (a, x) { return a + x.valor; }, 0));
      return { filas: filas, total: total };
    }
    var ingresos = grupo("ingreso");
    var costos = grupo("costo");
    var gastos = grupo("gasto");
    var utilidadBruta = round2(ingresos.total - costos.total);
    var utilidadNeta = round2(utilidadBruta - gastos.total);
    return { ingresos: ingresos, costos: costos, gastos: gastos, utilidadBruta: utilidadBruta, utilidadNeta: utilidadNeta };
  }

  /* Balance General a una fecha de corte: Activo, Pasivo y Patrimonio con
     sus saldos FINALES acumulados (no solo del periodo, ver
     calcularLibroMayor con desde="" para traer todo el historial hasta
     "hasta"), más la Utilidad del Ejercicio (calculada aparte con
     calcularEstadoResultados, aquí recibida ya calculada) sumada al
     Patrimonio — mientras no se haga un cierre contable formal de fin de
     año (fuera del alcance de esta primera versión), la utilidad del
     periodo en curso se muestra como una línea más de Patrimonio, igual
     que hace cualquier contabilidad antes de su cierre anual. */
  function calcularBalanceGeneral(libroMayorTotal, utilidadDelEjercicio) {
    function grupo(tipo) {
      var cuentas = libroMayorTotal.filter(function (f) { return f.cuenta.tipo === tipo && Math.abs(f.saldoFinal) > 0.009; });
      var filas = cuentas.map(function (f) { return { cuenta: f.cuenta, valor: f.saldoFinal }; });
      var total = round2(filas.reduce(function (a, x) { return a + x.valor; }, 0));
      return { filas: filas, total: total };
    }
    var activo = grupo("activo");
    var pasivo = grupo("pasivo");
    var patrimonio = grupo("patrimonio");
    var totalPatrimonioConUtilidad = round2(patrimonio.total + (utilidadDelEjercicio || 0));
    var totalPasivoPatrimonio = round2(pasivo.total + totalPatrimonioConUtilidad);
    return {
      activo: activo, pasivo: pasivo, patrimonio: patrimonio,
      utilidadDelEjercicio: utilidadDelEjercicio || 0,
      totalPatrimonioConUtilidad: totalPatrimonioConUtilidad,
      totalActivo: activo.total, totalPasivoPatrimonio: totalPasivoPatrimonio,
      cuadra: Math.abs(activo.total - totalPasivoPatrimonio) < 0.01
    };
  }

  global.BIO_CONTABILIDAD = {
    TIPOS: TIPOS,
    PAISES_CON_CONTABILIDAD: PAISES_CON_CONTABILIDAD, paisTieneContabilidad: paisTieneContabilidad,
    planCuentasPorDefecto: planCuentasPorDefecto, naturalezaSugerida: naturalezaSugerida,
    CUENTA_POR_METODO_DEFECTO: CUENTA_POR_METODO_DEFECTO,
    validarLineasAsiento: validarLineasAsiento, saldoCuenta: saldoCuenta,
    calcularLibroMayor: calcularLibroMayor, calcularBalanceComprobacion: calcularBalanceComprobacion,
    calcularEstadoResultados: calcularEstadoResultados, calcularBalanceGeneral: calcularBalanceGeneral
  };
})(window);
