/* BIOsoft — Manual de Usuario en PDF: guía paso a paso de cada módulo,
   generado con la marca del laboratorio para que el admin lo envíe
   fácilmente a su equipo por WhatsApp o correo. */
(function (global) {
  "use strict";

  function hexToRgb(hex) {
    hex = (hex || "#f97316").replace("#", "");
    return [parseInt(hex.substring(0, 2), 16), parseInt(hex.substring(2, 4), 16), parseInt(hex.substring(4, 6), 16)];
  }

  function img(src, caption) { return { src: src, caption: caption }; }

  var SECCIONES = [
    {
      titulo: "1. Ingresar al sistema",
      imagenes: [img("assets/manual/ingreso-login.jpg", "Pantalla de inicio de sesión")],
      intro: "Cada persona del equipo tiene su propio usuario y contraseña. Así queda registrado quién hizo cada acción.",
      pasos: [
        "Abre el enlace de BIOsoft de tu laboratorio en el navegador (funciona en computador, tablet o celular).",
        "Ingresa tu usuario y contraseña en la pantalla de inicio de sesión.",
        "Si olvidaste tu contraseña, usa el enlace “¿Olvidaste tu contraseña?” para restablecerla por correo.",
        "Al entrar, verás el menú lateral con solo las secciones que tu rol puede usar (Recepción, Bacteriólogo o Administrador).",
        "Consejo: BIOsoft tiene Modo Offline — si se va la luz o el internet, puedes seguir capturando resultados con normalidad (incluso desde el celular). Verás un aviso en pantalla mientras estés sin conexión, y todo se sincroniza solo apenas vuelva la señal."
      ]
    },
    {
      titulo: "2. Configuración Inicial de tu Laboratorio",
      imagenes: [
        img("assets/manual/configuracion.jpg", "Identidad, datos fiscales y marca visual de tu laboratorio"),
        img("assets/manual/usuarios.jpg", "Usuarios del Laboratorio — el acceso de cada persona de tu equipo")
      ],
      intro: "Solo para Administradores: esto se hace UNA VEZ, antes de empezar a trabajar, para que todo el sistema (pantallas, PDF, informes) lleve la identidad de tu laboratorio.",
      pasos: [
        "Ve a “Configuración del Laboratorio” y completa Identidad y Datos: nombre, eslogan (aparece bajo el nombre en el encabezado de los informes de resultados), NIT/RIF/RUC, país, dirección, teléfonos, correo, sitio web, resolución de habilitación, código REPS y nivel de complejidad.",
        "Sube tu logo y elige los colores institucionales (primario, secundario, texto del menú, títulos y subtítulos) — se aplican de inmediato a toda la app y a los PDF que genera el sistema.",
        "Si trabajas con un aliado (ej. otro laboratorio que procesa la muestra) puedes subir también un Logo Secundario — aparece junto al tuyo en reportes, cotizaciones y recibos; si tu laboratorio tiene Multisede activado (ver sección 3) y el acuerdo con ese aliado es solo para una sede en particular, puedes limitarlo a esa sede en vez de aplicarlo a todo el laboratorio. También puedes elegir la Tipografía del Reporte (Helvetica, Times o Courier) para que combine con la imagen de tu laboratorio.",
        "En “Diseño del Reporte de Resultados” puedes activar que tu logo salga grande y centrado en el encabezado del informe (como un membrete, en vez del logo chico a la izquierda), elegir qué Datos Adicionales se muestran en el reporte del paciente (Edad/Sexo, Médico Remitente, Procedencia, Tomado por — quién tomó la muestra, ver sección 7 — y, solo para laboratorios de Colombia, EPS/Asegurador; esa opción no existe para Venezuela ni Ecuador, donde la EPS no aplica), definir un pie de página propio (ej. tu promesa de calidad) que aparece justo antes de la firma en cada informe, y acomodar con las flechas “Orden de las Secciones en el Informe” en qué orden salen las secciones (ej. que Hematología siempre salga primero y Química después) — el cambio se guarda solo, al instante.",
        "En “Operación”, activa “Permitir anexar el PDF que genera el equipo” solo si tu laboratorio necesita adjuntar, como respaldo, el PDF que imprime directamente un analizador (ej. un equipo de gases arteriales) — una vez activado, en “Valores de Referencia” (sección 5) eliges examen por examen cuáles sí lo requieren; si nunca usas esto, déjalo apagado y ningún examen mostrará ese campo.",
        "Define la clave de administrador: se pedirá cada vez que un bacteriólogo necesite corregir un resultado ya validado, para mantener la trazabilidad.",
        "Ve a “Usuarios del Laboratorio” y haz clic en “Nuevo Usuario” para crear el acceso de cada persona de tu equipo: nombre, usuario, contraseña y rol (Administrador, Bacteriólogo, Recepción, Cajero(a) o Aliado).",
        "Al crear o editar un usuario que no sea Administrador, puedes darle Permisos Adicionales (acceso puntual a pantallas que su rol no tiene por defecto, ej. Cotizaciones para un Auxiliar) o, al contrario, Quitarle Permisos que su rol sí trae de base (ej. que un Auxiliar/Asistente no vea “Marketing Digital”) — se marcan uno por uno, por persona, y se pueden cambiar en cualquier momento editándolo de nuevo.",
        "Si tu laboratorio tiene Multisede activado, aquí mismo le asignas a cada usuario su Sede a la que pertenece (ver sección 3) — y, si hace falta, le das permiso de ver todas las sedes aunque tenga una fija.",
        "Para cada Bacteriólogo(a), asígnale las secciones que puede capturar y validar (Hematología, Química Sanguínea, etc.) y carga su firma digital — aparecerá en los informes que valide.",
        "Consejo: desde esta misma pantalla puedes descargar este Manual de Usuario en PDF o enviarlo por WhatsApp/correo a cualquier persona de tu equipo, ya con el logo y los colores de tu laboratorio."
      ]
    },
    {
      titulo: "3. Multisede — Varias Sedes de tu Laboratorio",
      imagenes: [],
      intro: "Para laboratorios con más de una sucursal: cada sede puede tener su propio diseño visual (hasta su propio logo), su propia lista de precios, su propio inventario y su propio personal — todo dentro de la misma cuenta de BIOsoft, sin duplicar nada.",
      pasos: [
        "Actívalo desde “Configuración del Laboratorio” → tarjeta “Sedes” → interruptor “Multisede” — a partir de ahí, Órdenes, Pacientes, Resultados, Hojas de Trabajo y Reportes se pueden filtrar por sede.",
        "Agrega cada sede con “Agregar Sede”: nombre (ej. “Sede Norte”), ciudad, dirección y teléfono. Cada una recibe automáticamente un color distinto (visible junto a sus pacientes y órdenes) para diferenciarlas de un vistazo.",
        "Diseño propio por sede (opcional): dentro de “Editar Sede”, activa “🎨 Usar un diseño propio para esta sede” para darle sus propios colores, tipografía y hasta su propio logo — útil si cada sede opera con su propia marca/nombre comercial. Sin activarlo, la sede sigue usando el mismo diseño general del laboratorio. Se refleja en el menú de quien trabaje en esa sede y en el informe de resultados de sus órdenes.",
        "Asigna a cada usuario su sede fija desde “Usuarios del Laboratorio” → “Sede a la que pertenece” (ver sección 2): ese usuario solo verá y podrá trabajar los pacientes y órdenes de ESA sede — nunca los de otra, ni por error. Déjalo en “Todas las sedes” para que el usuario (típicamente el Administrador) siga viendo el laboratorio completo.",
        "Si un usuario con sede fija necesita, de vez en cuando, consultar otras sedes (ej. un coordinador), marca “Permitir que vea todas las sedes” al editarlo — obtiene el mismo selector “Todas las sedes / una en particular” que ya tiene el Administrador en el Panel Principal, sin perder su sede fija para el trabajo del día a día.",
        "Al crear una orden en un laboratorio Multisede, se elige en cuál sede se tomó la muestra (queda fija para esa orden); un usuario con sede fija ya la ve preseleccionada y bloqueada, sin tener que elegir nada.",
        "Si un examen puntual de una orden se procesa en OTRA sede distinta a donde se tomó la muestra (ej. un cultivo que solo procesa la sede central), elige “🔀 Sede que procesa este examen” en su tarjeta de captura — ese examen aparecerá en la bandeja de resultados de la sede que de verdad lo procesa, no en la de toma.",
        "Lista de Precios por Sede (opcional): en Cotizaciones → Lista de Precios, cada sede puede tener sus propios precios para algunos exámenes (ej. por diferencia de costos entre ciudades) — el resto sigue heredando el precio general del laboratorio, sin tener que repetirlo todo.",
        "Inventario por Sede (opcional): actívalo en Configuración → Sedes → “Manejar el inventario por sede” si cada sede compra y controla sus propios insumos por separado — comparten el mismo catálogo de insumos y recetas por examen, pero cada una con su propio stock.",
        "Tomas de Muestra (opcional, para puntos externos de recolección, ej. un stand en un centro comercial): en Configuración → Sedes → “Tomas de Muestra”, agrega cada punto y, si usas Multisede, a cuál sede pertenece. Esto funciona incluso sin Multisede activado, si solo necesitas varios puntos de recolección para un único laboratorio."
      ]
    },
    {
      titulo: "4. Equipos Conectados — Interfaz con Analizadores de Laboratorio",
      imagenes: [
        img("assets/manual/equipos-conectados-modal.jpg", "Conectar un Equipo — registra tu analizador (ej. Mindray BC-10) y obtén su clave de interfaz"),
        img("assets/manual/equipos-conectados-lista.jpg", "Equipos Conectados — control de todos los analizadores enlazados a tu laboratorio")
      ],
      intro: "Función premium (incluida sin costo en el plan Plus; con costo adicional en Básico e Intermedio): conecta un analizador de laboratorio (por ejemplo, un equipo de hematología) para que los resultados lleguen directamente a BIOsoft, sin digitarlos a mano.",
      pasos: [
        "Ve a “Configuración del Laboratorio” — “Equipos Conectados” — “Conectar un Equipo”.",
        "Ponle un nombre al equipo, indica la sección (ej. Hematología) y el examen del catálogo al que corresponde (ej. Cuadro Hemático).",
        "Al guardar, BIOsoft genera una clave de interfaz única — la necesitarás para configurar el programa (middleware) que conecta el equipo físico con tu laboratorio.",
        "Crea, en “Usuarios del Laboratorio”, un usuario Bacteriólogo(a) dedicado exclusivamente a ese equipo, asignado solo a su sección — esas credenciales son las que usa la interfaz para conectarse de forma segura.",
        "Cuando el equipo transmite un resultado, este llega a BIOsoft como borrador con la etiqueta “Recibido de [equipo]” — nunca se valida ni se envía solo: un bacteriólogo humano siempre debe revisarlo y confirmarlo antes de firmarlo.",
        "Cada equipo conectado tiene un costo adicional de $10 USD/mes en los planes Básico e Intermedio; en el plan Plus está incluido sin costo."
      ]
    },
    {
      titulo: "5. Personaliza tu Catálogo de Exámenes y Valores de Referencia",
      imagenes: [
        img("assets/manual/catalogo-lista.jpg", "Busca, filtra o agrega exámenes y categorías nuevas"),
        img("assets/manual/catalogo-editor-examen.jpg", "Cambia el nombre y agrega el método/técnica de cualquier examen"),
        img("assets/manual/catalogo-rangos-genero-edad.jpg", "Rangos por género/edad con categoría — ideal para hormonas que varían según la fase (ej. FSH, LH)"),
        img("assets/manual/catalogo-rangos-interpretacion.jpg", "Rangos de Interpretación — ej. Hemoglobina Glicosilada: Normal / Prediabetes / Diabetes"),
        img("assets/manual/catalogo-captura-categoria.jpg", "Así se ve al capturar el resultado: aparece un selector para elegir qué categoría aplica")
      ],
      intro: "BIOsoft trae un catálogo completo de exámenes con sus valores de referencia estándar. Aquí lo ajustas exactamente a como trabaja tu laboratorio, sin afectar el catálogo general de BIOsoft — los cambios se aplican solo a tu cuenta.",
      pasos: [
        "Ve a “Valores de Referencia” y busca el examen por nombre o código CUPS, o filtra por sección.",
        "Haz clic en “Editar” para cambiar el nombre con el que tu laboratorio conoce el examen, agregar el método/técnica que usas (ej. ELISA, Quimioluminiscencia) o ajustar el mínimo, máximo y texto de referencia de cada parámetro según tu equipo.",
        "Si tu laboratorio procesa un examen que el catálogo no trae, usa “Agregar Examen Nuevo” para crearlo desde cero: nombre, sección, CUPS, muestra, tubo y todos los parámetros que necesites.",
        "Si necesitas una categoría que no está en la lista (Hematología, Química Sanguínea, etc.), créala con “Nueva Categoría” — queda disponible de inmediato en órdenes, resultados, usuarios y reportes.",
        "Para parámetros que varían según el sexo o la edad del paciente (ej. Hemoglobina distinta en hombres y mujeres), usa el botón “Por género/edad” y define cada rango — el sistema elige automáticamente el que corresponde a cada paciente.",
        "Para casos donde el rango no se puede saber solo con el sexo/edad (ej. las fases del ciclo menstrual en hormonas como FSH o LH), ponle una Etiqueta a cada rango (Fase Folicular, Ovulación, Lútea…). Al capturar el resultado, el sistema mostrará un selector para elegir cuál corresponde a esa paciente.",
        "Para exámenes con interpretación por tramos en vez del simple Bajo/Normal/Alto (ej. Hemoglobina Glicosilada: Normal / Prediabetes / Diabetes), usa el botón “Rangos de Interpretación” y define cada tramo con su propia etiqueta — se aplica solo según el valor que se capture.",
        "Para un parámetro que se calcula a partir de otros (ej. el Colesterol LDL, por la fórmula de Friedewald, o las Globulinas como Proteínas Totales menos Albúmina), usa el botón “Valor Calculado” y escribe la fórmula usando el código de cada parámetro como si fuera una variable (ej. COLT - HDL - (TGD/5)) — admite + − × ÷ ^ (exponente/potencia) y paréntesis, y puede referenciar parámetros de otros exámenes de la misma orden, no solo del examen actual, e incluso otro parámetro que a su vez también sea un Valor Calculado (ej. el I.N.R. = RAZON^ISI, a partir de una Razón de Protrombina que ya es, ella misma, un Valor Calculado de Tiempo de Protrombina ÷ Control). El código de cada parámetro aparece siempre junto a su nombre, en gris, en la tabla de Valores de Referencia — y, dentro de la ventana de Valor Calculado, los códigos disponibles de ese mismo examen aparecen como botones para insertarlos con un clic en la fórmula, sin errores de digitación (la causa más común de que un cálculo marque “Falta el valor de…” es escribir un código parecido pero no exacto, ej. CONTROL en vez de CONTROL_TP). Durante la captura de resultados, ese campo se llena solo, en tiempo real, y queda de solo lectura con una nota que muestra la fórmula usada; LDL y Globulinas ya vienen preconfigurados como ejemplo.",
        "Para un parámetro que casi no cambia de un paciente a otro porque depende del reactivo/lote (ej. el ISI o el Control de un Tiempo de Protrombina), usa el botón “⭐ Valor Estándar” y escribe el valor habitual — quedará precargado solo cada vez que se capture un resultado nuevo de ese parámetro, sin tener que escribirlo cada vez; se puede corregir en ese momento sin problema si cambia de lote. No se ofrece en un parámetro que ya sea Valor Calculado (ese se llena solo con su fórmula).",
        "Si un parámetro es puramente auxiliar y solo sirve para calcular OTRO (ej. ese mismo Control o ISI, que el paciente no necesita ver en su informe), marca “No incluir esta fila en el informe” — su valor se sigue capturando y usando con normalidad en cualquier Valor Calculado que lo necesite, solo deja de imprimirse. Es distinto de “No mostrar en el informe”, que solo oculta el rango de referencia de esa fila puntual pero la fila sigue saliendo.",
        "Si en Configuración activaste “Permitir anexar el PDF que genera el equipo” (ver sección 2), aquí, al editar cada examen, aparece el casillero “Requiere anexar el PDF del equipo” — actívalo solo para los exámenes que de verdad lo necesiten (ej. los que procesa un analizador que imprime su propio reporte); el resto de exámenes sigue sin mostrar ese campo.",
        "Si tu laboratorio también atiende Veterinaria, usa “🐾 Duplicar para Veterinaria” junto a cualquier examen (ej. Cuadro Hemático) para crear una copia propia, en la sección “Veterinaria”, con los mismos parámetros — ajústale ahí los valores de referencia según la especie (ej. uno para perro, otro para gato). Esa copia solo se ofrece en Nueva Orden cuando el paciente está marcado como Animal (ver sección 6).",
        "Con “Agregar Campo Personalizado” puedes sumarle a cualquier examen un campo propio que el catálogo de fábrica no trae (número, lista desplegable, texto libre, o un panel de Antibiograma/Alergia) — y, si ese examen tiene muchos campos, organízalos en subsecciones con el campo opcional “Grupo / Subsección” (ej. “1. Examen Macroscópico”, “2. Examen Microscópico”): aparecen como encabezados bien visibles tanto al capturar el resultado como en el informe PDF. Para Coprológico ya existe un atajo listo: el botón “✨ Usar Plantilla Profesional de Coprológico” agrupa sus campos de fábrica y agrega, con un clic, dos campos de lista desplegable con los parásitos más comunes (Protozoarios y Helmintos) — mucho más rápidos de diligenciar que el panel de cruces tradicional."
      ]
    },
    {
      titulo: "6. Pacientes",
      imagenes: [img("assets/manual/pacientes.jpg")],
      intro: "Aquí se registran los datos de cada paciente, una sola vez, para reutilizarlos en todas sus órdenes futuras.",
      pasos: [
        "Ve a “Pacientes” en el menú lateral y haz clic en “Nuevo Paciente”.",
        "Completa los datos personales, documento de identidad y datos de contacto — el campo EPS/Asegurador solo aparece si tu laboratorio es de Colombia, donde sí aplica.",
        "Guarda el paciente. Ya queda disponible para crearle órdenes cuando lo necesites.",
        "Puedes buscar un paciente existente por nombre o número de documento en cualquier momento.",
        "Si alguien del equipo se equivocó al registrar un paciente (persona equivocada, duplicado), solo el Administrador ve un botón para eliminarlo — y solo funciona si ese paciente todavía no tiene ninguna orden creada, para no dejar resultados huérfanos.",
        "Para una mascota, cambia “Tipo de Paciente” a “🐾 Animal (Veterinaria)” — el formulario pasa a pedir Especie, Raza y los datos del Dueño/Responsable; el Documento de Identidad de arriba pasa a ser el del dueño (así puedes repetirlo en varias mascotas suyas sin que el sistema los confunda con un duplicado), y el nombre que escribas es el de la mascota. En Nueva Orden, un paciente Animal solo ve los exámenes de la sección “Veterinaria”, y su informe de resultados sale con el sello “INFORME VETERINARIO” y los datos de especie/raza/dueño en vez de los campos clínicos humanos."
      ]
    },
    {
      titulo: "7. Órdenes de Laboratorio",
      imagenes: [img("assets/manual/ordenes.jpg")],
      intro: "Una orden agrupa los exámenes que un paciente va a realizarse en una visita.",
      pasos: [
        "Ve a “Órdenes de Laboratorio” y haz clic en “Nueva Orden”.",
        "Busca al paciente por nombre o documento. Si ya está registrado, aparece un paso rápido de confirmación: revisa o corrige ahí mismo su teléfono y correo (si no hay nada que cambiar, “Continuar” es un solo clic) y elige quién toma la muestra esta vez — viene preseleccionado con quien está registrando la orden, pero se puede cambiar; si necesitas corregir algo más (dirección, EPS, etc.), usa “Editar otros datos del paciente” desde ahí mismo. Si es la primera vez que viene, créalo con “Registrar paciente nuevo”.",
        "Elige los exámenes por sección desde el catálogo (Hematología, Química, Inmunología, etc., incluyendo las categorías y exámenes propios que hayas agregado); puedes buscar por nombre.",
        "Registra el médico remitente y la procedencia si aplica. Si tu laboratorio es Multisede (ver sección 3), elige también la sede donde se tomó la muestra — un usuario con sede fija la ve ya elegida y bloqueada.",
        "Si tu laboratorio indica el valor a cobrar en la orden (activable en “Configuración del Laboratorio”, sección Operación), el campo “Valor a Cobrar” se calcula solo según los exámenes elegidos — puedes ajustarlo a mano si hace falta; si tienes una moneda adicional configurada, también verás el equivalente (ej. en bolívares).",
        "Guarda la orden — automáticamente queda disponible en la bandeja de cada bacteriólogo, según la sección de cada examen.",
        "Desde aquí también puedes imprimir el sticker de identificación para los tubos de muestra.",
        "Si tu laboratorio indica el valor a cobrar en la orden, la lista de Órdenes muestra el estado del pago de cada una (“Pago pendiente” o “Pagado”) sin necesidad de abrirlas: con “Registrar Pago” confirmas que el cliente ya pagó (y el método) y se genera un Recibo de Pago profesional en tamaño carta, listo para imprimir o enviar por WhatsApp/correo; las que ya están pagadas tienen un botón “Recibo” para reimprimirlo o reenviarlo cuando lo necesites.",
        "Si una orden se creó de más por error (ej. dos veces seguidas para el mismo paciente), puedes eliminarla directamente desde la lista con el botón de eliminar (ícono de basurero) de su fila.",
        "Para laboratorios de Colombia: desde el detalle de la orden, el botón “Consentimiento Informado” genera el documento conforme a la Resolución 3100 de 2019 (una sola hoja, con los exámenes/procedimiento cubiertos). Puedes firmarlo ahí mismo entregando el celular o la tablet del laboratorio al paciente para que firme con el dedo, o enviarle un enlace único por WhatsApp/correo para que lo firme por su cuenta desde su propio celular, sin necesidad de instalar nada ni iniciar sesión.",
        "Desde el detalle de la orden, el botón “Más acciones” → “Orden de Laboratorio” genera un PDF profesional con los datos de la orden y los exámenes solicitados (no los resultados): “Imprimir Orden” la manda directo a la impresora, “Descargar Orden (PDF)” la guarda, y “Enviar Orden por WhatsApp” la descarga y abre WhatsApp con el chat del paciente listo para adjuntarla — útil como soporte de lo que se va a procesar o para que el paciente la lleve impresa. En “Configuración del Laboratorio” → “Orden de Laboratorio (PDF)” puedes elegir si se imprime a página completa (carta) o a media carta (ahorra papel), y si se muestran las columnas “Muestra / Tubo” y “Precio” de cada examen."
      ]
    },
    {
      titulo: "8. Resultados (Bandeja de Trabajo)",
      imagenes: [img("assets/manual/resultados.jpg")],
      intro: "Cada bacteriólogo ve solo los exámenes de sus secciones asignadas (o de su sede, si tu laboratorio es Multisede), listos para capturar resultados.",
      pasos: [
        "Ve a “Resultados” — verás la lista de exámenes pendientes de tu sección.",
        "Abre un examen y digita los valores; el sistema muestra automáticamente el valor de referencia de cada parámetro.",
        "Si el parámetro tiene varios rangos que podrían aplicar (ej. las fases del ciclo menstrual — ver sección 5), aparecerá un selector para elegir cuál corresponde a ese resultado; la elección queda guardada.",
        "Guarda como “Borrador” si aún no está listo, “Preliminar” si quieres adelantarlo al paciente, o “Validado” cuando esté definitivo.",
        "Al validar, el resultado queda firmado electrónicamente con tu nombre, fecha y hora — no se puede editar sin la clave de administrador.",
        "Si un resultado validado necesita corrección, un Administrador debe ingresar la clave de administrador; la corrección queda registrada en la Trazabilidad."
      ]
    },
    {
      titulo: "9. Paneles de Selección — Antibiograma y Alergias",
      imagenes: [
        img("assets/manual/panel-antibiograma.jpg", "Antibiograma — elige los antibióticos del germen aislado y marca Sensible/Intermedio/Resistente"),
        img("assets/manual/panel-alergia.jpg", "Panel de Alergia — la Clase y la Interpretación se calculan solas según la concentración de IgE")
      ],
      intro: "Para exámenes con lista variable de opciones (antibiograma, paneles de alergia): en vez de escribir todo a mano, seleccionas de un catálogo maestro solo lo que aplica a ese caso.",
      pasos: [
        "En un Urocultivo y Antibiograma, ve al bloque “Antibiograma” dentro del examen y haz clic en los antibióticos más frecuentes (accesos rápidos) o búscalos en el selector.",
        "Para cada antibiótico agregado, marca el resultado: Sensible, Intermedio o Resistente.",
        "Si el antibiótico que necesitas no está en la lista, escribe su nombre en “¿No está en la lista?” y haz clic en “Agregar nuevo” — queda guardado en el catálogo de tu laboratorio para la próxima vez.",
        "En un Panel de Alergia, agrega los alérgenos probados de la misma forma, y digita la concentración de IgE de cada uno.",
        "La Clase (0 a 6) y la Interpretación (Positivo/Negativo) se calculan automáticamente — no hay que hacer ninguna cuenta a mano.",
        "Puedes quitar un ítem agregado por error con el botón de la “X” en su fila, en cualquier momento antes de validar."
      ]
    },
    {
      titulo: "10. Hoja de Remisión a Laboratorio de Referencia",
      imagenes: [
        img("assets/manual/remision-boton.jpg", "Botón “Hoja de Remisión” en el detalle de la orden (también disponible en la Bandeja de Resultados del bacteriólogo con el permiso activado)"),
        img("assets/manual/remision-modal.jpg", "Selecciona los exámenes, el laboratorio de referencia y, si lo necesitas, el valor de cada examen a modo de recibo")
      ],
      intro: "Para exámenes que tu laboratorio solo toma la muestra y remite a un laboratorio externo más especializado. Genera un documento profesional de trazabilidad, con cadena de custodia y código QR de verificación, conforme a la Resolución 3100.",
      pasos: [
        "Solo puede hacerlo un Administrador, o un Bacteriólogo(a) al que se le haya activado el permiso “Puede gestionar remisiones” desde “Usuarios del Laboratorio” (ver sección 2) — así el manejo de remisiones queda restringido a quien tú autorices.",
        "Abre la orden del paciente (desde “Órdenes de Laboratorio” si eres Administrador, o desde “Resultados” si eres el bacteriólogo delegado) y haz clic en “Hoja de Remisión”.",
        "Selecciona los exámenes que se van a remitir y completa los datos del laboratorio de referencia (nombre, dirección, teléfono/WhatsApp).",
        "Si necesitas llevar el control de costos de la remisión, activa “Incluir el valor de cada examen” — el documento funciona entonces también como recibo, con el total a cancelar.",
        "Haz clic en “1. Generar PDF”: se descarga la Hoja de Remisión con cadena de custodia (firma de quien entrega y quien recibe), código QR de trazabilidad y el número único de remisión.",
        "Elige “2. Elige dónde enviarlo” para mandarla por correo (Gmail/Outlook) o WhatsApp al laboratorio de referencia, adjuntando el PDF que acabas de descargar.",
        "Cada Hoja de Remisión generada queda guardada en el historial de la orden, con fecha, laboratorio y quién la generó, para poder descargarla de nuevo cuando la necesites.",
        "Cuando llegue el resultado del laboratorio externo, regístralo como siempre en “Resultados”: marca el examen como remitido y adjunta el PDF del informe externo — quedará incorporado dentro del informe final del paciente, tal como lo exige la normativa."
      ]
    },
    {
      titulo: "11. Hojas de Trabajo",
      imagenes: [img("assets/manual/hojas-trabajo.jpg")],
      intro: "Listas diarias de los exámenes pendientes por sección, ideales para el trabajo en el laboratorio o para imprimir.",
      pasos: [
        "Ve a “Hojas de Trabajo” y elige la fecha y la sección que quieres revisar.",
        "Verás todos los exámenes pendientes de esa sección para el día seleccionado.",
        "Puedes trabajar directamente en pantalla o imprimir la hoja para diligenciarla a mano y luego digitar los resultados."
      ]
    },
    {
      titulo: "12. Reportes — Envío de Resultados y Reportes Administrativos",
      imagenes: [img("assets/manual/reportes.jpg")],
      intro: "Esta pantalla tiene dos pestañas: “📤 Envío de Resultados” (el informe de cada paciente, listo para descargar o enviar) y “📊 Reportes Administrativos” (los reportes de gestión del laboratorio completo).",
      pasos: [
        "En “Envío de Resultados”, busca la orden del paciente.",
        "Elige si el envío es del informe “Final” (resultados validados) o “Preliminar” (anticipado).",
        "Descarga el PDF — queda listo con el logo, colores, firma digital del bacteriólogo y un código QR que verifica el nombre del paciente y la fecha del informe.",
        "El correo y el WhatsApp del paciente ya vienen precargados si están en su ficha; si falta alguno, verás un aviso con un botón para agregarlo sin salir de esta pantalla.",
        "Elige por dónde enviarlo: se abre WhatsApp o tu correo (Gmail/Outlook) ya redactado, o se actualiza en tu Página Web (ver sección 18) si la tienes activa; solo adjunta el PDF que acabas de descargar en los dos primeros casos.",
        "En “📊 Reportes Administrativos” encuentras, cada uno con su propio rango de fechas y filtros, descargables en PDF (varios también en Excel):",
        "Gasto de Reactivos: consumo y costo de insumos en un periodo, por examen realizado.",
        "Inventario Valorizado: stock actual de todos tus insumos, valorizado a costo, con alertas de stock bajo y vencimiento.",
        "Kardex por Insumo: historial completo de movimientos de un insumo específico, para auditorías.",
        "Vencimientos de Inventario: insumos ya vencidos o por vencer entre un rango de fechas, con lote, stock y valor en riesgo, del más próximo a vencer al más lejano.",
        "Cartera de Clientes: valor, abonado y saldo pendiente de las órdenes del periodo — general, de un convenio en particular, o agrupado por Aliado (Convenio) o por Paciente.",
        "Relación de Órdenes y Exámenes: detallado por paciente y por examen entre fechas, con total por orden y total general.",
        "Facturación Detallada y Recibos Generados: un renglón por orden facturada (o por recibo generado), con los datos del paciente, los exámenes, lo facturado, abonado, saldo y método de pago — para contabilidad.",
        "Cierre de Caja: cuánto dinero entró realmente en el periodo, separado por moneda de pago y método de pago (ver sección 17).",
        "Comisiones a Médicos Remitentes: cuánto se le debe pagar a cada médico remitente, según su tarifa configurada (fija por orden, fija por examen, o % del valor).",
        "Informe de Toma de Muestra: quién tomó cada muestra entre fechas — agrupado por persona, con el total de muestras de cada una y el detalle día por día, para confirmar fácilmente quién tomó una muestra en particular (ver “Tomado por” en la sección 7). Filtrable por persona y, si tu laboratorio es Multisede, por sede.",
        "Estadísticas por Examen: elige un examen y un periodo para ver cuántas veces se realizó, su tendencia, lo que generó en ingresos y de dónde vienen esas órdenes."
      ]
    },
    {
      titulo: "13. Control de Calidad",
      imagenes: [img("assets/manual/control-calidad.jpg")],
      intro: "Permite llevar el control diario de los controles de calidad de cada analito, con alertas automáticas si algo se sale de rango (reglas de Westgard).",
      pasos: [
        "Ve a “Control de Calidad” y configura los controles (niveles, valores esperados) por analito, una sola vez.",
        "Cada día, registra la lectura del control antes de procesar las muestras de pacientes.",
        "El sistema evalúa automáticamente la lectura contra las reglas de Westgard y te avisa si hay una alerta; la confirmación con el resultado del día queda visible aunque cierres y vuelvas a entrar, con un botón “Corregir” si necesitas volver a capturarla.",
        "Consulta la gráfica de Levey-Jennings para ver la tendencia de cada analito en el tiempo.",
        "Haz clic en “Descargar Informe” para obtener un PDF profesional de Control de Calidad, con resumen ejecutivo, estadísticas (media real, DS real, CV%), la gráfica de cada control y el historial de violaciones de reglas de Westgard."
      ]
    },
    {
      titulo: "14. Cotizaciones",
      imagenes: [
        img("assets/manual/cotizador.jpg", "Nueva Cotización — selección rápida de exámenes con total automático"),
        img("assets/manual/cotizador-moneda.jpg", "Activa una moneda adicional (ej. USD) para tus clientes, junto a tu moneda principal"),
        img("assets/manual/paquetes-exclusivos.jpg", "Paquetes — arma combos con un solo precio total"),
        img("assets/manual/convenios-tarifas.jpg", "Convenios — tarifa general (descuento/recargo) para cada empresa o aliado"),
        img("assets/manual/convenios-precios-especiales.jpg", "Precios Especiales — tarifa puntual por examen o paquete dentro de un convenio")
      ],
      intro: "Genera cotizaciones profesionales en PDF para pacientes particulares o empresas, antes de crear la orden.",
      pasos: [
        "Ve a “Cotizaciones” y haz clic en “Nueva Cotización”.",
        "Selecciona los exámenes desde el buscador rápido; el sistema calcula el total automáticamente según tu lista de precios.",
        "En “Paquetes” arma perfiles como “Perfil Lipídico” o “Perfil 20”: elige qué exámenes incluye y ponle un solo precio total (distinto de sumar cada examen por separado). El paquete aparece como una opción más en el selector, siempre primero en la lista, con su propio precio — así cotizas de un clic los combos que más vendes.",
        "En “Lista de Precios” puedes activar una moneda adicional (ej. dólares o bolívares) con su tasa de cambio — actualízala cada vez que cambie (por ejemplo, a diario) y verás el equivalente junto a cada precio de la lista, en el total de cotizaciones, recibos, órdenes e historial, sin reemplazar tu moneda principal. Si tu laboratorio es Multisede (ver sección 3), cada sede puede tener su propia lista de precios para algunos exámenes, heredando el resto del precio general.",
        "En “🤝 Convenios” registra cada empresa, EPS o laboratorio aliado con el que trabajas, con su propia tarifa: un descuento o recargo general (aplica a todos los exámenes) y/o Precios Especiales puntuales por examen o paquete (siempre tienen prioridad sobre el descuento general).",
        "Al crear una orden o cotización, elige el convenio correspondiente y el sistema calcula solo el precio especial de ese paciente — también sirve para llevar la Cartera de ese convenio (ver Reportes Administrativos, sección 12) y, si le creas un acceso de solo consulta (rol “Aliado” en Usuarios del Laboratorio, sección 2), para que esa empresa vea solo los resultados ligados a su convenio.",
        "Si el convenio en realidad es OTRO laboratorio que procesa las muestras bajo su propia responsabilidad, completa “🧪 Bioanalista que Procesa” dentro de ese convenio (nombre, documento, registro profesional, universidad y firma escaneada) — el informe de TODAS las órdenes de ese convenio saldrá firmado por esa persona en vez de por quien validó en BIOsoft. Combínalo con “No incluir el membrete” del mismo convenio para que el informe salga limpio, listo para que esa otra institución lo imprima sobre su propio membrete. Déjalo vacío para un convenio normal (empresa, EPS o aseguradora).",
        "Genera el PDF y envíalo por WhatsApp o correo directamente desde la pantalla.",
        "Consulta el historial de cotizaciones enviadas en cualquier momento."
      ]
    },
    {
      titulo: "15. Marketing Digital",
      imagenes: [img("assets/manual/marketing-remarketing.jpg"), img("assets/manual/marketing-creador-imagenes.jpg", "Creador de Imágenes — piezas gráficas listas para redes, con tu logo")],
      intro: "Módulo con Inteligencia Artificial para ayudarte a conseguir y recuperar pacientes.",
      pasos: [
        "Ve a “Marketing Digital” y entra a “Remarketing con IA” para ver sugerencias automáticas de pacientes a contactar (por ejemplo, quienes no vuelven hace tiempo).",
        "Configura tus propias reglas de recall (a los cuántos días recontactar a un paciente según el tipo de examen).",
        "Usa el “Creador de Imágenes” para generar piezas gráficas listas para redes sociales, con el logo de tu laboratorio.",
        "Si quieres quitarle a un Auxiliar/Asistente o a Recepción el acceso a este módulo en particular, hazlo desde “Usuarios del Laboratorio” → esa persona → “Quitarle estos permisos” (ver sección 2)."
      ]
    },
    {
      titulo: "16. Inventario y Reactivos",
      imagenes: [img("assets/manual/inventario.jpg")],
      intro: "Kardex profesional para controlar tus insumos, su costo y el gasto real por cada examen realizado.",
      pasos: [
        "Ve a “Inventario y Reactivos” y entra a “Insumos” para registrar cada reactivo/insumo con su stock y costo — la unidad de medida sugiere las más comunes (mL, L, mg, unidades, tiras, viales, cajas…) pero puedes escribir otra si lo necesitas.",
        "En “Recetas por Examen”, indica cuánto se gasta de cada insumo al realizar cada tipo de examen (disponible para los exámenes del catálogo general).",
        "A partir de ahí, el sistema descuenta el inventario automáticamente cada vez que se valida un resultado — no necesitas hacerlo manual.",
        "Si tu laboratorio es Multisede y activaste “Manejar el inventario por sede” (ver sección 3), cada sede lleva su propio stock por separado, aunque compartan el mismo catálogo de insumos y recetas.",
        "Consulta el “Kardex” para ver cada movimiento de entrada/salida, y descarga los reportes de gasto de reactivos e inventario valorizado en PDF (o desde Reportes Administrativos, sección 12).",
        "Si un insumo ya no lo usas, elimínalo con el botón de eliminar (ícono de basurero) de su fila — el sistema te avisa si tiene stock o si está en uso en alguna receta de examen antes de confirmarlo."
      ]
    },
    {
      titulo: "17. Apertura y Cierre de Caja (Turnos)",
      imagenes: [],
      intro: "Control de turno de caja: cada cajero(a) abre su turno con una base inicial, el sistema lleva el esperado según los pagos registrados, y al final se cuadra con un arqueo.",
      pasos: [
        "Ve a “Caja” y haz clic en “Abrir Caja” al iniciar tu turno — declara la Base Inicial (el efectivo con el que arrancas).",
        "Si tu laboratorio (Venezuela) tiene configuradas varias monedas en el Súper Caja, “Abrir Caja” muestra un campo por cada una — declara cuánto tienes de base en cada una (ej. efectivo en bolívares Y en dólares), no solo en tu moneda principal.",
        "Durante el turno, cada pago registrado en Órdenes o Recibos queda contabilizado automáticamente en Caja, separado por moneda y método de pago.",
        "Al terminar el turno, haz clic en “Cerrar Caja” — el sistema te muestra el Esperado (base inicial + lo cobrado) por cada moneda; cuenta el efectivo real y regístralo en el Arqueo para ver la diferencia (sobrante o faltante).",
        "Descarga el PDF de Cierre de Caja al terminar — queda el respaldo con el detalle por moneda y método de pago, para cuadrar con tu contabilidad.",
        "Consulta el Cierre de Caja de cualquier periodo pasado desde Reportes → Reportes Administrativos (ver sección 12)."
      ]
    },
    {
      titulo: "18. Página Web — Portal de Resultados para tus Pacientes",
      imagenes: [],
      intro: "Función premium: una página web profesional y propia para tu laboratorio, donde el paciente consulta y descarga su resultado por su cuenta, con su documento y un código de consulta — sin llamar ni escribir al laboratorio.",
      pasos: [
        "Actívala desde “Configuración del Laboratorio” → “Página Web” (requiere autorización del plan — si no la ves disponible, escríbenos por WhatsApp desde el mismo botón para activarla).",
        "Personalízala con tu logo, colores, servicios, testimonios, dirección y mapa — igual de sencillo que el resto de Configuración, sin tocar código.",
        "Cada orden con código de consulta generado se publica sola en tu Página Web apenas se valida/remite un examen — el paciente ve de inmediato lo que ya está listo y lo que sigue pendiente (ej. un cultivo de varios días), sin que el laboratorio tenga que acordarse de enviarlo.",
        "También puedes publicarla o actualizarla a mano desde “Reportes” → “Envío de Resultados” → “Enviar Resultados” (o “Actualizar en la Página Web” si ya se había enviado), por si necesitas forzar una actualización.",
        "El código de consulta y el documento del paciente están en el detalle de cada orden, en el recuadro “🔐 Código de Consulta de Resultados” — dáselos al paciente (por WhatsApp, impreso, o verbalmente) para que entre a tu página y los use.",
        "El paciente SOLO puede consultar con el documento Y el código correctos juntos — nunca puede ver una lista ni adivinar el resultado de otra persona con solo la cédula, por seguridad.",
        "Si tu paciente es de Venezuela y escribe su cédula con el prefijo “V-” (como viene impresa en su cédula física), el sistema lo reconoce igual aunque en su ficha haya quedado guardada sin ese prefijo.",
        "Puedes usar un dominio propio (ej. tulaboratorio.com) apuntándolo a tu Página Web — contáctanos por WhatsApp para configurarlo."
      ]
    },
    {
      titulo: "19. Herramientas de Banco de Trabajo",
      imagenes: [],
      intro: "Dos herramientas premium en el Panel Principal, pensadas para bacteriólogos(as), bioanalistas, auxiliares y asistentes mientras trabajan en el banco — no quedan guardadas en ninguna orden, son de apoyo mientras se trabaja, igual que tener estos aparatos físicos sobre el mesón.",
      pasos: [
        "Contador de Células: haz clic en la tarjeta morada “Contador de Células” del Panel Principal para abrir el conteo diferencial hematológico a pantalla completa (Neutrófilos Segmentados, Bandas, Linfocitos, Monocitos, Eosinófilos, Basófilos y Otras/Atípicas).",
        "Cuenta sin soltar la vista del microscopio: usa el teclado numérico (una tecla, 1 al 7, por cada tipo de célula — se ve marcada como un keycap de color sobre cada ficha) o, si tu teclado no tiene numérico, las flechas de dirección (arriba/abajo) para elegir y Enter para sumar.",
        "Cada célula contada suena con un clic; al llegar a las 100 células (el conteo diferencial completo) suena un acorde más fuerte y ya no se puede sumar ninguna más — una tecla de más suena como una alerta distinta, para dejarte claro que ese clic no se contó.",
        "Si te equivocaste, “Deshacer” quita la última célula contada (también con la tecla Retroceso); “Reiniciar Conteo” borra todo para empezar de nuevo.",
        "El botón “¿Dudas con una célula? Identifícala con IA” permite tomar o cargar una foto de la célula vista en el microscopio — hace parte del paquete IA Premium de BIOsoft (con costo adicional); al usarlo te muestra cómo activarlo para tu laboratorio.",
        "Cronómetro de Laboratorio: haz clic en la tarjeta turquesa del Panel Principal para abrir el cronómetro flotante — puedes seguir trabajando en cualquier pantalla de BIOsoft mientras cuenta.",
        "Elige un tiempo rápido (30 segundos a 10 minutos) o escribe minutos/segundos a la medida y presiona “Fijar”; agrégale una nota (ej. “Lectura de VDRL”) para saber de qué se trata cuando suene.",
        "Con “Iniciar”/“Pausar” controlas la cuenta regresiva; el botón de minimizar lo reduce a una pastilla turquesa chica en la parte superior de la pantalla, lejos del menú y de las tablas, para que estorbe lo menos posible mientras trabajas — un clic sobre la pastilla lo vuelve a abrir completo.",
        "Cuando el tiempo se cumple, la alarma suena SIN PARAR (y se abre sola aunque estuviera minimizada o cerrada) hasta que presiones “Detener Alarma” — así nunca pasa desapercibida, incluso si estás atendiendo a un paciente en ese momento."
      ]
    }
  ];

  function encabezado(doc, tenant, titulo) {
    var pageW = doc.internal.pageSize.getWidth();
    var margin = 50;
    var y = margin;
    var rgb = hexToRgb(tenant.colorPrimario);

    if (tenant.logoDataUrl) {
      try { doc.addImage(tenant.logoDataUrl, "PNG", margin, y - 8, 44, 44); } catch (e) {}
    }
    doc.setFont("helvetica", "bold"); doc.setFontSize(14); doc.setTextColor(rgb[0], rgb[1], rgb[2]);
    doc.text(tenant.nombre || "BIOsoft", margin + (tenant.logoDataUrl ? 54 : 0), y + 8);
    doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.setTextColor(110, 110, 110);
    doc.text("Manual de Usuario del Sistema", margin + (tenant.logoDataUrl ? 54 : 0), y + 20);

    y += 46;
    doc.setDrawColor(rgb[0], rgb[1], rgb[2]); doc.setLineWidth(1.6);
    doc.line(margin, y, pageW - margin, y);
    y += 22;

    doc.setFont("helvetica", "bold"); doc.setFontSize(12.5); doc.setTextColor(rgb[0], rgb[1], rgb[2]);
    doc.text(titulo, margin, y);
    y += 6;
    return { margin: margin, pageW: pageW, y: y, rgb: rgb };
  }

  function piePagina(doc, margin) {
    var pageW = doc.internal.pageSize.getWidth();
    doc.setFont("helvetica", "normal"); doc.setFontSize(7); doc.setTextColor(150, 150, 150);
    doc.text("Manual de Usuario — generado por BIOsoft el " + new Date().toLocaleDateString("es-CO", { year: "numeric", month: "long", day: "numeric" }) + ".", margin, 772);
  }

  /* Precarga cada captura de pantalla como <img> para poder conocer sus
     dimensiones reales (y así escalarla manteniendo proporción) antes de
     insertarla en el PDF. Si una imagen falla, se omite sin romper el PDF. */
  function cargarImagen(url) {
    return new Promise(function (resolve) {
      if (!url) { resolve(null); return; }
      var image = new Image();
      image.onload = function () { resolve(image); };
      image.onerror = function () { resolve(null); };
      image.src = url;
    });
  }

  function buildManualPDF(tenant) {
    // Cada sección puede traer varias capturas de pantalla — se precargan
    // todas de una vez, en paralelo, respetando a qué sección/posición
    // pertenece cada una para poder recuperarlas después.
    var tareas = [];
    SECCIONES.forEach(function (s, si) {
      s.imagenes.forEach(function (im, ii) { tareas.push({ si: si, ii: ii, promesa: cargarImagen(im.src) }); });
    });
    return Promise.all(tareas.map(function (t) { return t.promesa; })).then(function (resultados) {
      var imagenesPorSeccion = SECCIONES.map(function () { return []; });
      tareas.forEach(function (t, idx) { imagenesPorSeccion[t.si][t.ii] = resultados[idx]; });

      var jsPDFCtor = window.jspdf ? window.jspdf.jsPDF : window.jsPDF;
      var doc = new jsPDFCtor({ unit: "pt", format: "letter" });
      var margin = 50, pageW = doc.internal.pageSize.getWidth(), maxW = pageW - margin * 2;
      var rgb = hexToRgb(tenant.colorPrimario);

      // ---------- Portada ----------
      var y = 130;
      if (tenant.logoDataUrl) {
        try { doc.addImage(tenant.logoDataUrl, "PNG", pageW / 2 - 35, y, 70, 70); } catch (e) {}
        y += 90;
      }
      doc.setFont("helvetica", "bold"); doc.setFontSize(24); doc.setTextColor(20, 20, 20);
      doc.text("Manual de Usuario", pageW / 2, y, { align: "center" }); y += 30;
      doc.setFont("helvetica", "normal"); doc.setFontSize(13); doc.setTextColor(rgb[0], rgb[1], rgb[2]);
      doc.text(tenant.nombre || "Tu Laboratorio", pageW / 2, y, { align: "center" }); y += 40;
      doc.setFont("helvetica", "normal"); doc.setFontSize(10); doc.setTextColor(90, 90, 90);
      var intro = doc.splitTextToSize(
        "Esta guía explica paso a paso cómo usar cada módulo del sistema BIOsoft, con capturas reales de pantalla, para que cualquier persona de tu equipo — sin experiencia previa en el software — pueda aprender a usarlo en minutos. Si es la primera vez que configuras tu laboratorio, empieza por la sección 2.",
        maxW - 60
      );
      doc.text(intro, pageW / 2, y, { align: "center" }); y += intro.length * 14 + 26;

      doc.setFont("helvetica", "bold"); doc.setFontSize(11); doc.setTextColor(20, 20, 20);
      doc.text("Contenido", pageW / 2, y, { align: "center" }); y += 20;
      doc.setFont("helvetica", "normal"); doc.setFontSize(9.5); doc.setTextColor(60, 60, 60);
      SECCIONES.forEach(function (s) {
        doc.text(s.titulo, pageW / 2, y, { align: "center" }); y += 15;
      });
      piePagina(doc, margin);

      // ---------- Secciones ----------
      SECCIONES.forEach(function (seccion, idx) {
        doc.addPage();
        var ctx = encabezado(doc, tenant, seccion.titulo, "");
        var y2 = ctx.y + 10;

        function checkPage(minSpace) {
          if (y2 > 740 - (minSpace || 40)) {
            piePagina(doc, margin);
            doc.addPage();
            var ctx2 = encabezado(doc, tenant, seccion.titulo + " (cont.)", "");
            y2 = ctx2.y + 10;
          }
        }

        doc.setFont("helvetica", "italic"); doc.setFontSize(9.5); doc.setTextColor(80, 80, 80);
        var introLines = doc.splitTextToSize(seccion.intro, maxW);
        checkPage(introLines.length * 13 + 20);
        doc.text(introLines, margin, y2);
        y2 += introLines.length * 13 + 16;

        doc.setFont("helvetica", "bold"); doc.setFontSize(9.5); doc.setTextColor(20, 20, 20);
        seccion.pasos.forEach(function (paso, i) {
          var lines = doc.splitTextToSize(paso, maxW - 24);
          checkPage(lines.length * 13 + 10);
          doc.setFont("helvetica", "bold"); doc.setTextColor(rgb[0], rgb[1], rgb[2]);
          doc.text(String(i + 1) + ".", margin, y2);
          doc.setFont("helvetica", "normal"); doc.setTextColor(30, 30, 30);
          doc.text(lines, margin + 18, y2);
          y2 += lines.length * 13 + 8;
        });

        var imagenesSeccion = imagenesPorSeccion[idx] || [];
        imagenesSeccion.forEach(function (imagen, ii) {
          if (!imagen || !imagen.naturalWidth) return;
          var imgW = maxW, imgH = imgW * (imagen.naturalHeight / imagen.naturalWidth);
          var maxImgH = 230;
          if (imgH > maxImgH) { imgH = maxImgH; imgW = imgH * (imagen.naturalWidth / imagen.naturalHeight); }
          checkPage(imgH + 40);
          var caption = (seccion.imagenes[ii] && seccion.imagenes[ii].caption) || "Así se ve en el sistema:";
          doc.setFont("helvetica", "italic"); doc.setFontSize(8.5); doc.setTextColor(130, 130, 130);
          doc.text(caption, margin, y2);
          y2 += 10;
          var xImg = margin + (maxW - imgW) / 2;
          doc.setDrawColor(225, 225, 225); doc.setLineWidth(0.7);
          doc.rect(xImg - 2, y2 - 2, imgW + 4, imgH + 4);
          try { doc.addImage(imagen, "JPEG", xImg, y2, imgW, imgH); } catch (e) {}
          y2 += imgH + 18;
        });
        piePagina(doc, margin);
      });

      return doc.output("arraybuffer");
    });
  }

  global.BIO_PDF_MANUAL = { buildManualPDF: buildManualPDF };
})(window);
