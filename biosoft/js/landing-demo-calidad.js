/* BIOsoft — Landing: mockup animado "Control de Calidad con IA" (sección
   #control-calidad en index.html). Reemplaza la captura de pantalla fija
   por una gráfica de Levey-Jennings que se dibuja sola, punto por punto, y
   termina con la IA "analizando" en vivo el punto fuera de control y
   explicando qué hacer — maqueta de ventas, nunca lee datos reales de
   ningún laboratorio. Mismo patrón que landing-demo-whatsapp.js: arranca
   solo al entrar en pantalla, deja el estado final fijo si el visitante
   pidió "reducir movimiento". */
(function () {
  "use strict";

  var svg = document.getElementById("lp-calidad-svg");
  var tbody = document.getElementById("lp-calidad-tbody");
  var alerta = document.getElementById("lp-calidad-alerta");
  var badge = document.getElementById("lp-calidad-ia-badge");
  if (!svg || !tbody || !alerta || !badge) return;

  // Media 13.5, DE 0.4 (ver el subtítulo de la tarjeta) — los mismos 6
  // puntos de ejemplo, siempre en el mismo orden, para que la animación
  // sea idéntica en cada vuelta del bucle.
  var PUNTOS = [
    { fecha: "18 jul", valor: "13.6", z: 0.25 },
    { fecha: "19 jul", valor: "13.3", z: -0.5 },
    { fecha: "20 jul", valor: "13.8", z: 0.75 },
    { fecha: "21 jul", valor: "13.4", z: -0.25 },
    { fecha: "22 jul", valor: "13.5", z: 0.0 },
    { fecha: "23 jul", valor: "14.5", z: 2.5 }
  ];
  var BADGE_TEXTO_DEFECTO = "🤖 IA analizando en tiempo real";

  var W = 600, H = 220, padL = 32, padR = 12, padT = 14, padB = 22;
  var innerW = W - padL - padR, innerH = H - padT - padB;
  var ZMAX = 3.5;
  function zToY(z) { return padT + innerH / 2 - (z / ZMAX) * (innerH / 2); }
  function xForIndex(i) { return padL + (innerW * i) / (PUNTOS.length - 1); }

  function fondoSvg() {
    var partes = [];
    // Bandas de referencia ±2DE/±3DE y línea de la media, igual que un
    // Levey-Jennings de verdad — dibujadas una sola vez, de fondo.
    [-3, -2, -1, 0, 1, 2, 3].forEach(function (z) {
      var y = zToY(z);
      var esMedia = z === 0;
      var esLimite2 = Math.abs(z) === 2;
      var esLimite3 = Math.abs(z) === 3;
      var color = esMedia ? "#94a3b8" : esLimite3 ? "#ef4444" : esLimite2 ? "#f59e0b" : "#e2e8f0";
      var ancho = esMedia ? 1.3 : 1;
      var guiones = esMedia ? "" : ' stroke-dasharray="4 4"';
      partes.push('<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + y + '" y2="' + y + '" stroke="' + color + '" stroke-width="' + ancho + '"' + guiones + "/>");
      partes.push('<text class="lp-calidad-axis-label" x="' + (padL - 6) + '" y="' + (y + 3) + '" text-anchor="end">' + (z > 0 ? "+" + z : z) + "</text>");
    });
    return partes.join("");
  }

  function esperar(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function filaTabla(p) {
    var tr = document.createElement("tr");
    var aviso = p.z >= 2 || p.z <= -2;
    tr.innerHTML = "<td>" + p.fecha + " de 2026</td><td>" + p.valor + " g/dL</td><td>" + p.z.toFixed(2) + "</td>" +
      "<td><span class='" + (aviso ? "lp-calidad-badge-aviso" : "lp-calidad-badge-ok") + "'>" + (aviso ? "AVISO" : "EN CONTROL") + "</span></td>";
    return tr;
  }

  // Estado final fijo (sin animar) para "reducir movimiento" — se arma
  // directo, con los 6 puntos ya dibujados y la alerta ya visible.
  function mostrarFijo() {
    var puntosPath = PUNTOS.map(function (p, i) { return (i === 0 ? "M" : "L") + xForIndex(i) + "," + zToY(p.z); }).join(" ");
    var circulosHtml = PUNTOS.map(function (p, i) {
      var aviso = p.z >= 2 || p.z <= -2;
      return '<circle class="lp-calidad-point' + (aviso ? " lp-calidad-point-aviso" : "") + '" cx="' + xForIndex(i) + '" cy="' + zToY(p.z) + '" r="5" style="opacity:1"/>';
    }).join("");
    svg.innerHTML = fondoSvg() + '<path class="lp-calidad-line-path" d="' + puntosPath + '"/>' + circulosHtml;
    tbody.innerHTML = "";
    PUNTOS.forEach(function (p) { var tr = filaTabla(p); tr.style.opacity = 1; tbody.appendChild(tr); });
    mostrarAlerta();
  }

  function mostrarAlerta() {
    alerta.innerHTML = "⚠️ <b>Punto fuera de control detectado (+2.50 DE sobre la media).</b> La IA recomienda: repite el control antes de liberar resultados y revisa la calibración del equipo — si se repite, es muy probable un error sistemático.";
    alerta.classList.add("activa");
    badge.textContent = "✅ IA detectó 1 punto en alerta";
    badge.classList.add("lp-calidad-ia-lista");
  }

  function ocultarAlerta() {
    alerta.classList.remove("activa");
    badge.textContent = BADGE_TEXTO_DEFECTO;
    badge.classList.remove("lp-calidad-ia-lista");
  }

  var SVG_NS = "http://www.w3.org/2000/svg";

  // El fondo (bandas, media, ejes), la línea y los puntos viven en nodos
  // fijos creados una sola vez por vuelta del bucle — la línea solo
  // actualiza su "d" (sin volver a crearse) y cada punto se agrega una
  // única vez a su grupo, para que su animación de aparición nunca se
  // repita por error en los puntos que ya estaban dibujados.
  function dibujarFondo() {
    svg.innerHTML = fondoSvg() +
      '<path class="lp-calidad-line-path" id="lp-calidad-line" d=""/>' +
      '<g id="lp-calidad-points"></g>';
  }

  var detenido = false;
  async function ciclo() {
    if (detenido) return;
    dibujarFondo();
    tbody.innerHTML = "";
    ocultarAlerta();
    await esperar(500);

    var linea = svg.querySelector("#lp-calidad-line");
    var grupoPuntos = svg.querySelector("#lp-calidad-points");
    var puntosDibujados = [];
    for (var i = 0; i < PUNTOS.length; i++) {
      var p = PUNTOS[i];
      var aviso = p.z >= 2 || p.z <= -2;
      puntosDibujados.push(p);

      if (puntosDibujados.length > 1) {
        var d = puntosDibujados.map(function (pp, ii) { return (ii === 0 ? "M" : "L") + xForIndex(ii) + "," + zToY(pp.z); }).join(" ");
        linea.setAttribute("d", d);
      }

      var circulo = document.createElementNS(SVG_NS, "circle");
      circulo.setAttribute("class", "lp-calidad-point" + (aviso ? " lp-calidad-point-aviso" : ""));
      circulo.setAttribute("cx", xForIndex(i));
      circulo.setAttribute("cy", zToY(p.z));
      circulo.setAttribute("r", 5);
      grupoPuntos.appendChild(circulo);

      tbody.appendChild(filaTabla(p));

      if (aviso) {
        badge.textContent = "🤖 Analizando este punto…";
        await esperar(900);
        mostrarAlerta();
        await esperar(4800);
      } else {
        await esperar(650);
      }
    }

    await esperar(2200);
    ciclo();
  }

  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    mostrarFijo();
    return;
  }

  var seccion = document.getElementById("control-calidad");
  if (!seccion || typeof IntersectionObserver === "undefined") { ciclo(); return; }
  var yaArranco = false;
  var obs = new IntersectionObserver(function (entradas) {
    entradas.forEach(function (e) {
      if (e.isIntersecting && !yaArranco) { yaArranco = true; ciclo(); }
    });
  }, { threshold: 0.3 });
  obs.observe(seccion);
})();
