import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import test from "node:test";
import { generarArchivos, evaluar } from "../src/motor.mjs";
import { analizarConIA, aplicarRedaccion, evaluarExtraccion, reproducirCaptura } from "../src/ia/flujo.mjs";
import { opcionesRedaccion } from "../src/ia/redaccion.mjs";
import { separarOfertas, validarExtraccion } from "../src/ia/validacion.mjs";
import { leerSalidaRunpod } from "../src/ia/runpod.mjs";

const contenido = (archivo) => readFileSync(new URL(`../ejemplos/${archivo}`, import.meta.url), "utf8");
const texto = contenido("enunciado.txt");
const caso = JSON.parse(contenido("orinoco.json"));
const cita = (linea, literal) => ({ linea, cita: literal });
const ficha = (id, campos = {}) => ({
  id, potencia: null, precio: null, entrega: null, garantia: null, copia: null, ...campos,
});
const propuesta = {
  ofertas: [
    ficha("A", {
      potencia: cita(2, "1.200 kW COP"), precio: cita(2, "USD 185.000"),
      entrega: cita(2, "entrega 21 días"), garantia: cita(2, "garantía 12 meses"),
    }),
    ficha("B", {
      potencia: cita(3, "1.500 kVA PRP"), precio: cita(3, "USD 160.000"), entrega: cita(3, "entrega 14 días"),
    }),
    ficha("C", {
      potencia: cita(4, "1.250 kW COP"), precio: cita(4, "EUR 170.000"), entrega: cita(4, "entrega 35 días"),
    }),
    ficha("A2", { copia: cita(5, "copia exacta de A") }),
  ],
};

test("la extracción auditada conserva las mismas decisiones que los datos estructurados", () => {
  const resultado = evaluarExtraccion(texto, caso, propuesta, "enunciado.txt");
  const v1 = evaluar(caso);
  assert.deepEqual(resultado.recomendacion, v1.recomendacion);
  assert.deepEqual(resultado.consultas.map((c) => c.preguntas), v1.consultas.map((c) => c.preguntas));
  assert.equal(resultado.extraccion.length, 0);
  assert.equal(resultado.ofertas[0].fuentesCampos.potencia.texto, "1.200 kW COP");
});

test("rechaza números recortados, citas cruzadas y campos negados", () => {
  const alterada = structuredClone(propuesta);
  alterada.ofertas[0].potencia = cita(2, "200 kW COP");
  alterada.ofertas[1].potencia = cita(2, "1.200 kW COP");
  alterada.ofertas[0].garantia = cita(2, "garantía 12 meses");
  const entrada = texto.replace("garantía 12 meses", "no incluye garantía 12 meses");
  const resultado = evaluarExtraccion(entrada, caso, alterada);
  assert.equal(resultado.ofertas[0].potencia, null);
  assert.equal(resultado.ofertas[0].garantiaMeses, null);
  assert.equal(resultado.ofertas[1].potencia, null);
  assert.equal(resultado.extraccion.length, 3);
});

test("dos potencias distintas y un plazo en días hábiles quedan pendientes", () => {
  const entrada = "A: 1.200 kW COP, 1.000 kW COP, entrega 12 días hábiles.";
  const salida = { ofertas: [ficha("A", { potencia: cita(1, "1.200 kW COP"), entrega: cita(1, "entrega 12 días") })] };
  const { ofertas, hallazgos } = validarExtraccion(separarOfertas(entrada), salida);
  assert.equal(ofertas[0].potencia, null);
  assert.equal(ofertas[0].entregaDias, null);
  assert.equal(hallazgos.length, 2);
});

test("el plazo y la garantía opcionales afectan la elegibilidad sin cambiar la potencia", () => {
  const configuracion = structuredClone(caso);
  configuracion.solicitud.plazoMaxDias = 20;
  configuracion.solicitud.garantiaMinMeses = 12;
  const resultado = evaluarExtraccion(texto, configuracion, propuesta);
  assert.equal(resultado.ofertas[0].estadoPotencia, "cumple");
  assert.equal(resultado.ofertas[0].estadoOferta, "no cumple");
  assert.equal(resultado.recomendacion.oferta, null);
  assert.ok(resultado.decisiones.some((d) => d.oferta === "C" && d.regla === "garantía mínima" && d.estado === "pendiente"));
});

test("Gemma aporta frases permitidas y las preguntas quedan intactas", () => {
  const inicial = evaluarExtraccion(texto, caso, propuesta);
  const datos = { borradores: inicial.consultas.map(({ oferta }) => ({
    oferta, saludo: opcionesRedaccion.saludo[0], introduccion: opcionesRedaccion.introduccion[0], cierre: opcionesRedaccion.cierre[0],
  })) };
  const redactado = aplicarRedaccion(inicial, datos);
  assert.deepEqual(redactado.consultas.map((c) => c.preguntas), inicial.consultas.map((c) => c.preguntas));
  const archivo = generarArchivos(redactado)["consulta-proveedores.txt"];
  assert.ok(archivo.includes(opcionesRedaccion.saludo[0]));
  for (const consulta of inicial.consultas) for (const pregunta of consulta.preguntas) assert.ok(archivo.includes(pregunta));
  datos.borradores[0].introduccion = "Confirmamos que compramos el equipo.";
  assert.throws(() => aplicarRedaccion(inicial, datos), /fuera del contrato/);
});

test("una avería de redacción conserva la comparación y el borrador por plantilla", async () => {
  const { resultado, captura } = await analizarConIA(texto, caso, ({ nombre }) => {
    if (nombre === "extraccion_cotizaciones") return { datos: propuesta };
    throw new Error("Se agotó la espera.");
  });
  assert.equal(resultado.recomendacion.oferta, "A");
  assert.equal(resultado.modoRedaccion, "Plantilla local por fallo de redacción");
  assert.equal(captura.redaccion, undefined);
});

test("un fallo de extracción impide la comparación y el adaptador rechaza JSON inválido", async () => {
  await assert.rejects(analizarConIA(texto, caso, () => ({ datos: { ofertas: [] } })), /ficha por cada oferta/);
  assert.throws(() => leerSalidaRunpod({ status: "COMPLETED", output: [{ choices: [{ text: "respuesta parcial" }] }] }), /JSON válido/);
});

if (existsSync(new URL("../ejemplos/captura-gemma.json", import.meta.url))) {
  test("la captura real de Gemma reproduce la recomendación y las dos consultas", () => {
    const captura = JSON.parse(contenido("captura-gemma.json"));
    const resultado = reproducirCaptura(captura.texto, caso, captura, "enunciado.txt");
    assert.equal(captura.texto, texto);
    assert.deepEqual(resultado.documentoOriginal, { archivo: "enunciado.txt", sha256: createHash("sha256").update(texto).digest("hex") });
    assert.equal(resultado.recomendacion.oferta, "A");
    assert.deepEqual(resultado.consultas.map((c) => [c.oferta, c.preguntas.length]), [["B", 2], ["C", 1]]);
    assert.equal(resultado.modoRedaccion, "Gemma con preguntas verificadas");
  });
}

const muestrasGemma = [
  {
    archivo: "formato-local", proveedor: "Centro", recomendada: "Centro",
    campos: { potencia: { valor: 1250.5, unidad: "kW", regimen: "COP" }, precioUSD: "186999.89", entregaDias: 21, garantiaMeses: 12 },
    descartados: [], preguntas: 0,
  },
  {
    archivo: "potencia-contradictoria", proveedor: "B", recomendada: "A",
    campos: { potencia: null, precioUSD: "149000.00", entregaDias: 10, garantiaMeses: 12 },
    descartados: ["potencia"], preguntas: 1,
  },
  {
    archivo: "entrega-y-garantia", proveedor: "C", recomendada: "A",
    campos: { precioUSD: "150000.00", entregaDias: null, garantiaMeses: null },
    descartados: ["entrega"], preguntas: 2,
  },
  {
    archivo: "ingles", proveedor: "B", recomendada: "A",
    campos: { potencia: null, precioUSD: null, entregaDias: null, garantiaMeses: null },
    descartados: ["potencia", "precio", "entrega", "garantia"], preguntas: 4,
  },
  {
    archivo: "portugues-unicode", proveedor: "Sul", recomendada: "A",
    campos: { potencia: null, precioUSD: null, entregaDias: null, garantiaMeses: 12 },
    descartados: ["potencia", "precio", "entrega"], preguntas: 3,
  },
];

for (const { archivo, proveedor, recomendada, campos, descartados, preguntas } of muestrasGemma) {
  test(`muestra real de Gemma · ${archivo}`, () => {
    const ruta = new URL(`../evals/capturas/${archivo}.json`, import.meta.url);
    const captura = JSON.parse(readFileSync(ruta, "utf8"));
    const resultado = evaluarExtraccion(captura.texto, caso, captura.extraccion.datos, `${archivo}.txt`);
    const oferta = resultado.ofertas.find(({ id }) => id === proveedor);
    assert.deepEqual(Object.fromEntries(Object.keys(campos).map((campo) => [campo, oferta[campo]])), campos);
    assert.deepEqual(resultado.extraccion.filter((hallazgo) => hallazgo.oferta === proveedor).map(({ campo }) => campo), descartados);
    assert.equal(resultado.recomendacion.oferta, recomendada);
    assert.equal(resultado.consultas.find(({ oferta }) => oferta === proveedor)?.preguntas.length ?? 0, preguntas);
  });
}

test("feedback de compras: la aclaración de plazo pide días calendario", () => {
  const { plazo_en_dias_habiles: feedback } = JSON.parse(readFileSync(new URL("../evals/feedback-consultas.json", import.meta.url), "utf8"));
  const captura = JSON.parse(readFileSync(new URL(`../evals/capturas/${feedback.captura}.json`, import.meta.url), "utf8"));
  const resultado = evaluarExtraccion(captura.texto, caso, captura.extraccion.datos);
  const consulta = resultado.consultas.find(({ oferta }) => oferta === feedback.oferta);
  const indice = consulta.motivos.indexOf(feedback.esperado.motivo);
  assert.equal(consulta.preguntas[indice], feedback.esperado.pregunta);
});

test("acepta un plazo declarado en días calendario y conserva la cita completa", () => {
  const entrada = texto.replace("entrega 21 días", "entrega 21 días calendario");
  const datos = structuredClone(propuesta);
  datos.ofertas[0].entrega = cita(2, "entrega 21 días calendario");
  const resultado = evaluarExtraccion(entrada, caso, datos);
  assert.equal(resultado.ofertas[0].entregaDias, 21);
  assert.equal(resultado.ofertas[0].fuentesCampos.entrega.texto, "entrega 21 días calendario");
  assert.equal(resultado.consultas.some(({ oferta }) => oferta === "A"), false);
});
