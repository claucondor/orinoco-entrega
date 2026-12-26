import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { evaluar, generarArchivos, leerCaso } from "../src/motor.mjs";

function ejemplo(nombre = "orinoco") {
  return leerCaso(readFileSync(new URL(`../ejemplos/${nombre}.json`, import.meta.url), "utf8"));
}

test("evalúa las cuatro ofertas y genera las consultas a B y C", () => {
  const resultado = evaluar(ejemplo());
  const [a, b, c, a2] = resultado.ofertas;
  assert.deepEqual([a.estadoPotencia, b.estadoPotencia, c.estadoPotencia, a2.estadoPotencia],
    ["cumple", "pendiente", "cumple", "duplicada"]);
  assert.equal(a.precioUSD, "185000.00");
  assert.equal(c.precioUSD, "187000.00");
  assert.equal(a2.copiaDe, "A");
  assert.equal(resultado.recomendacion.oferta, "A");
  assert.deepEqual(resultado.recomendacion.comparables, ["A", "C"]);
  assert.deepEqual(resultado.recomendacion.diferencias, [{ frenteA: "C", ahorroUSD: "2000.00", diasMenos: 14 }]);
  assert.deepEqual(resultado.consultas.map((consulta) => [consulta.oferta, consulta.preguntas.length]), [["B", 2], ["C", 1]]);
  assert.match(resultado.consultas[0].preguntas[0], /COP en kW/);
  assert.match(resultado.consultas[0].preguntas[1], /garantía/);
  assert.equal(generarArchivos(resultado)["reporte.md"].includes("1500 kVA PRP"), true);
});

test("las citas identifican la línea original, incluida la tasa y el antecedente de A2", () => {
  const { decisiones } = evaluar(ejemplo());
  const lineas = readFileSync(new URL("../ejemplos/enunciado.txt", import.meta.url), "utf8").split("\n");
  for (const decision of decisiones) {
    for (const cita of decision.fuentes) assert.equal(cita.texto, lineas[cita.linea - 1]);
  }
  assert.deepEqual(decisiones.find((d) => d.oferta === "A2").fuentes.map((cita) => cita.linea), [5, 2]);
  assert.deepEqual(decisiones.find((d) => d.oferta === "C" && d.regla === "precio").fuentes.map((cita) => cita.linea), [4, 6]);
});

test("respeta el mínimo inclusive y evalúa ofertas con identificadores nuevos", () => {
  const resultado = evaluar(ejemplo("variantes"));
  assert.deepEqual(resultado.ofertas.map((oferta) => [oferta.id, oferta.estadoPotencia]),
    [["D", "no cumple"], ["E", "cumple"], ["F", "pendiente"]]);
  assert.equal(resultado.recomendacion.oferta, "E");
});

test("distingue una copia exacta de dos ofertas con las mismas condiciones y distinta fuente", () => {
  const caso = ejemplo();
  caso.ofertas.push({ ...caso.ofertas[0], id: "A3" });
  caso.ofertas.push({ ...caso.ofertas[0], id: "G", fuente: { archivo: "otra.txt", linea: 1, texto: "Otra cotización." } });
  const resultado = evaluar(caso);
  assert.equal(resultado.ofertas.find((o) => o.id === "A3").copiaDe, "A");
  assert.equal(resultado.ofertas.find((o) => o.id === "G").estadoPotencia, "cumple");
  assert.equal(resultado.recomendacion.oferta, null);
});

test("deja el precio pendiente si falta la tasa", () => {
  const { tasa_a_cargo_de_compras: feedback } = JSON.parse(readFileSync(new URL("../evals/feedback-consultas.json", import.meta.url), "utf8"));
  const caso = ejemplo(feedback.caso);
  caso.cambiosAUSD = {};
  const resultado = evaluar(caso);
  assert.equal(resultado.ofertas[2].precioUSD, null);
  assert.equal(resultado.ofertas[2].estadoPotencia, "cumple");
  assert.deepEqual(resultado.recomendacion.comparables, ["A"]);
  assert.deepEqual(resultado.pendientesComprador, [feedback.esperado.tarea]);
  assert.deepEqual(resultado.consultas.find(({ oferta }) => oferta === feedback.oferta).motivos, feedback.esperado.motivosProveedor);
  assert.match(generarArchivos(resultado)["reporte.md"], /## Pendientes de compras/);
});

test("registra faltantes sin generar borradores para ofertas que incumplen requisitos", () => {
  const caso = ejemplo();
  caso.solicitud.plazoMaxDias = 20;
  const resultado = evaluar(caso);
  assert.ok(resultado.decisiones.some(({ oferta, regla, estado }) => oferta === "C" && regla === "garantía" && estado === "pendiente"));
  assert.ok(resultado.decisiones.some(({ oferta, regla, estado }) => oferta === "C" && regla === "plazo máximo" && estado === "no cumple"));
  assert.equal(resultado.consultas.some(({ oferta }) => oferta === "C"), false);
});

test("un precio expresamente provisional en la fuente no se usa para recomendar una oferta JSON", () => {
  const caso = ejemplo();
  const fuente = { archivo: "oferta-d.txt", linea: 2, texto: "Precio total sujeto a aprobación, USD 150.000." };
  caso.ofertas.push({
    ...caso.ofertas[0], id: "D", entregaDias: 10, precio: { moneda: "USD", importe: "150000.00" }, fuente,
  });
  const resultado = evaluar(caso);
  assert.equal(resultado.ofertas.find(({ id }) => id === "D").precioUSD, null);
  assert.equal(resultado.recomendacion.oferta, "A");
  const decision = resultado.decisiones.find(({ oferta, regla }) => oferta === "D" && regla === "precio");
  assert.equal(decision.estado, "pendiente");
  assert.deepEqual(decision.fuentes, [fuente]);
});

test("conserva el intercambio entre un mejor plazo y un mejor precio para revisión humana", () => {
  const caso = ejemplo();
  caso.ofertas[2].entregaDias = 18;
  const resultado = evaluar(caso);
  assert.deepEqual(resultado.recomendacion.comparables, ["A", "C"]);
  assert.equal(resultado.recomendacion.oferta, null);
});

test("rechaza formatos, identidades y referencias inválidas con un mensaje", () => {
  assert.throws(() => leerCaso("esto no es JSON"), /JSON válido/);
  const caso = ejemplo();
  caso.ofertas[0].precio.importe = "185.000,00";
  assert.throws(() => evaluar(caso), /ofertas\[0\]\.precio\.importe/);
  const repetido = ejemplo();
  repetido.ofertas[1].id = "A";
  assert.throws(() => evaluar(repetido), /identificador único/);
  const copia = ejemplo();
  copia.ofertas[3].copiaDe = "Copia-ausente";
  assert.throws(() => evaluar(copia), /oferta original/);
});
