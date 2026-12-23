/* BIOsoft — Landing: mockup animado "Agente de WhatsApp 24/7" (sección
   #agente-whatsapp en index.html). Reproduce en bucle, solo con CSS/JS,
   una conversación simulada paciente→agente — maqueta de ventas, nunca
   envía ni recibe mensajes reales. Mismo patrón que
   landing-demo-resultados.js: arranca solo al entrar en pantalla, y deja
   fijo el último intercambio si el visitante pidió "reducir movimiento". */
(function () {
  "use strict";

  var chat = document.getElementById("lp-wa-chat");
  var estado = document.getElementById("lp-wa-status");
  if (!chat) return;

  var CONVERSACIONES = [
    { pregunta: "Hola, ¿cuánto cuesta un perfil lipídico?", respuesta: "¡Hola! 😊 El Perfil Lipídico cuesta $65.000. ¿Quieres agendar tu cita hoy mismo?" },
    { pregunta: "¿Atienden los sábados?", respuesta: "¡Sí! 😊 Atendemos sábados de 7:00am a 1:00pm. ¿Te gustaría agendar tu cita?" },
    { pregunta: "¿Hacen toma de muestra a domicilio?", respuesta: "Claro que sí 🏠 Tenemos servicio a domicilio en toda la ciudad, sin costo adicional." }
  ];

  function esperar(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function burbuja(texto, clase) {
    var div = document.createElement("div");
    div.className = "lp-wa-bubble " + clase;
    div.textContent = texto;
    return div;
  }

  // Estado final fijo (sin animar) para "reducir movimiento" — se arma
  // directo, sin los pasos intermedios de escritura/typing.
  function mostrarFijo(conv) {
    chat.innerHTML = "";
    chat.appendChild(burbuja(conv.pregunta, "lp-wa-bubble-in"));
    chat.appendChild(burbuja(conv.respuesta, "lp-wa-bubble-out"));
    var tiempo = document.createElement("span");
    tiempo.className = "lp-wa-time";
    tiempo.textContent = "⚡ Respondido en 2 segundos";
    chat.appendChild(tiempo);
  }

  var detenido = false;
  var idx = 0;
  async function ciclo() {
    if (detenido) return;
    var conv = CONVERSACIONES[idx % CONVERSACIONES.length];
    idx++;

    chat.innerHTML = "";
    if (estado) estado.textContent = "en línea";
    await esperar(700);

    // 1) Llega la pregunta del paciente (bandeja de entrada real: el
    // paciente ya la escribió en SU chat, aquí solo se ve que llegó).
    chat.appendChild(burbuja(conv.pregunta, "lp-wa-bubble-in"));
    await esperar(900);

    // 2) El agente "escribe…" — igual a como WhatsApp Business muestra
    // los tres puntos cuando el otro lado está redactando.
    if (estado) estado.textContent = "escribiendo…";
    var typing = document.createElement("div");
    typing.className = "lp-wa-typing";
    typing.innerHTML = "<i></i><i></i><i></i>";
    chat.appendChild(typing);
    await esperar(1300);

    // 3) Se reemplaza el "escribiendo…" por la respuesta real.
    typing.remove();
    if (estado) estado.textContent = "en línea";
    chat.appendChild(burbuja(conv.respuesta, "lp-wa-bubble-out"));
    await esperar(350);
    var tiempo = document.createElement("span");
    tiempo.className = "lp-wa-time";
    tiempo.textContent = "⚡ Respondido en 2 segundos";
    chat.appendChild(tiempo);

    await esperar(3400);
    ciclo();
  }

  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    mostrarFijo(CONVERSACIONES[0]);
    return;
  }

  var seccion = document.getElementById("agente-whatsapp");
  if (!seccion || typeof IntersectionObserver === "undefined") { ciclo(); return; }
  var yaArranco = false;
  var obs = new IntersectionObserver(function (entradas) {
    entradas.forEach(function (e) {
      if (e.isIntersecting && !yaArranco) { yaArranco = true; ciclo(); }
    });
  }, { threshold: 0.3 });
  obs.observe(seccion);
})();
