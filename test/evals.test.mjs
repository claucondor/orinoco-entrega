import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { ejecutarEvaluaciones, listarEvaluaciones } from "../evals/suite.mjs";

test("las evaluaciones reproducibles aprueban la captura guardada y los controles", async () => {
  const informe = await ejecutarEvaluaciones();
  assert.equal(informe.aprobados, informe.total);
  assert.equal(informe.total, 40);
  assert.equal(informe.capturasReales, 3);
  assert.equal(informe.escenariosControlados, 37);
  assert.deepEqual(informe.metricas.citas, { propuestas: 12, correctas: 11, esperadas: 11, verificadas: 11, descartadas: 1 });
});

test("una captura diferente se identifica como externa y una omisión reduce la nota", async () => {
  const captura = JSON.parse(readFileSync(new URL("../ejemplos/captura-gemma.json", import.meta.url), "utf8"));
  captura.extraccion.datos.ofertas[0].potencia = null;
  const informe = await ejecutarEvaluaciones(captura);
  assert.equal(informe.capturasReales, 2);
  assert.equal(informe.capturasExternas, 1);
  assert.equal(informe.metricas.citas.verificadas, 10);
  assert.equal(informe.casos[0].pasa, false);
  assert.equal(informe.aprobados, informe.total - 1);
});

test("el catálogo tiene identificadores únicos y permite ejecutar un caso aislado", async () => {
  const catalogo = listarEvaluaciones();
  assert.deepEqual(catalogo.map(({ id }) => id), Array.from({ length: 40 }, (_, i) => String(i + 1).padStart(2, "0")));
  const informe = await ejecutarEvaluaciones(undefined, { id: "31" });
  assert.deepEqual(informe.casos.map(({ id, pasa }) => [id, pasa]), [["31", true]]);
  assert.equal(informe.capturasReales, 0);
  assert.equal(informe.ejecucionesDeInferenciaDuranteLaEvaluacion, 0);
  await assert.rejects(ejecutarEvaluaciones(undefined, { id: "41" }), /Caso desconocido/);
});
