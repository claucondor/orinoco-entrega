import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { evaluar } from "../src/motor.mjs";
import { crearCasoSimulado, crearSolicitudSimulada } from "../src/simulacion.mjs";

const original = JSON.parse(readFileSync(new URL("../ejemplos/orinoco.json", import.meta.url), "utf8"));
const casos = [
  ["respuesta original", { valor: 1500, unidad: "kVA", regimen: "PRP" }, null, null, "pendiente", "A", 2],
  ["solo garantía", { valor: 1500, unidad: "kVA", regimen: "PRP" }, 12, null, "pendiente", "A", 1],
  ["potencia inferior", { valor: 1199, unidad: "kW", regimen: "COP" }, 12, null, "no cumple", "A", 0],
  ["potencia confirmada", { valor: 1200, unidad: "kW", regimen: "COP" }, 12, null, "cumple", "B", 0],
  ["plazo de 20 días", { valor: 1500, unidad: "kVA", regimen: "PRP" }, null, 20, "pendiente", null, 2],
];

for (const [nombre, potencia, garantiaMeses, plazoMaxDias, esperado, recomendacion, numeroPreguntas] of casos) {
  test(`simulación de B · ${nombre}`, () => {
    const intacto = structuredClone(original);
    const datos = crearCasoSimulado(original, { potencia, garantiaMeses, plazoMaxDias });
    const resultado = evaluar(datos);
    const b = resultado.ofertas.find(({ id }) => id === "B");
    assert.equal(b.estadoOferta, esperado);
    assert.equal(resultado.recomendacion.oferta, recomendacion);
    assert.equal(resultado.consultas.find(({ oferta }) => oferta === "B")?.preguntas.length ?? 0, numeroPreguntas);
    assert.deepEqual(original, intacto);
    if (recomendacion === "B") {
      assert.equal(b.fuentesCampos.potencia.archivo, "respuesta-simulada-de-B.txt");
      assert.equal(b.fuentesCampos.garantia.linea, 2);
    }
    if (plazoMaxDias !== null) {
      assert.ok(resultado.decisiones.some(({ regla, fuentes }) =>
        regla === "plazo máximo" && fuentes.some(({ archivo }) => archivo === "solicitud-simulada.txt")));
    }
  });
}

test("las aclaraciones de dos proveedores conservan el requisito ajustado y sus propias fuentes", () => {
  const compra = crearSolicitudSimulada(original, { potenciaMinima: 1200, plazoMaxDias: 20 });
  const respuestaC = crearCasoSimulado(compra, { ofertaId: "C", garantiaMeses: 18 });
  const respuestaB = crearCasoSimulado(respuestaC, {
    ofertaId: "B", potencia: { valor: 1200, unidad: "kW", regimen: "COP" }, garantiaMeses: 12,
  });
  const resultado = evaluar(respuestaB);
  assert.equal(resultado.solicitud.plazoMaxDias, 20);
  assert.equal(resultado.solicitud.fuente.archivo, "solicitud-simulada.txt");
  assert.equal(resultado.recomendacion.oferta, "B");
  assert.equal(resultado.consultas.length, 0);
  assert.deepEqual(resultado.decisiones.filter(({ regla }) => regla === "garantía").map(({ oferta, fuentes }) =>
    [oferta, fuentes[0].archivo]), [
    ["A", "enunciado.txt"],
    ["B", "respuesta-simulada-de-B.txt"],
    ["C", "respuesta-simulada-de-C.txt"],
  ]);
  assert.equal(original.solicitud.plazoMaxDias, undefined);
  assert.equal(original.ofertas.find(({ id }) => id === "C").garantiaMeses, null);
});
