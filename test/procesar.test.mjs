import assert from "node:assert/strict";
import test from "node:test";
import { crearProcesador } from "../api/procesar.js";
import { reservarConsulta } from "../src/cuota.mjs";

const requisitos = { potenciaMinima: 1200, plazoMaxDias: null, garantiaMinMeses: null, tasaEUR: "" };
const texto = "Oferta Nueva: 1250 kW COP, USD 172000, entrega 16 días, garantía 12 meses.";
const cita = (literal) => ({ linea: 1, cita: literal });
const salida = { datos: { ofertas: [{
  id: "Nueva", potencia: cita("1250 kW COP"), precio: cita("USD 172000"),
  entrega: cita("entrega 16 días"), garantia: cita("garantía 12 meses"), copia: null, condiciones: [],
}] } };

function ejecutar(procesar, body) {
  const salida = {};
  return procesar({
    method: "POST", headers: { "content-type": "application/json" }, body,
  }, {
    setHeader() {},
    status(estado) { salida.estado = estado; return this; },
    json(datos) { salida.datos = datos; return salida; },
  });
}

test("procesa una cotización nueva con Gemma y conserva las citas", async () => {
  let reservas = 0;
  const procesar = crearProcesador({
    obtenerProveedor: () => async (solicitud) => {
      assert.equal(solicitud.nombre, "extraccion_cotizaciones");
      assert.match(solicitud.mensajes[1].content, /1250 kW COP/);
      return salida;
    },
    reservar: async () => { reservas++; return true; },
  });
  const respuesta = await ejecutar(procesar, { texto, requisitos });
  assert.equal(respuesta.estado, 200);
  assert.equal(respuesta.datos.resultado.recomendacion.oferta, "Nueva");
  assert.equal(respuesta.datos.entrada.ofertas[0].fuentesCampos.potencia.texto, "1250 kW COP");
  assert.equal(reservas, 1);
});

test("una entrada inválida y un cupo agotado se detienen antes de llamar a RunPod", async () => {
  let llamadas = 0;
  let reservas = 0;
  const procesar = crearProcesador({
    obtenerProveedor: () => async () => { llamadas++; return salida; },
    reservar: async () => { reservas++; return false; },
  });
  assert.equal((await ejecutar(procesar, { texto: "Texto sin oferta", requisitos })).estado, 400);
  assert.equal(reservas, 0);
  assert.equal((await ejecutar(procesar, { texto, requisitos })).estado, 429);
  assert.equal(llamadas, 0);
});

test("el navegador recibe un pulso mientras espera la extracción", async () => {
  const partes = [];
  const { promise, resolve } = Promise.withResolvers();
  const procesar = crearProcesador({
    obtenerProveedor: () => () => promise,
    reservar: async () => true,
  });
  const pendiente = procesar({
    method: "POST",
    headers: { "content-type": "application/json", "x-espera-gemma": "1" },
    body: { texto, requisitos },
  }, {
    setHeader() {},
    write(parte) { partes.push(parte); },
    end(parte) { partes.push(parte); },
  });
  const pulso = partes.join("");
  resolve(salida);
  await pendiente;
  assert.match(pulso, /^\s+$/);
  assert.equal(JSON.parse(partes.join("")).resultado.recomendacion.oferta, "Nueva");
});

test("diez reservas concurrentes son el máximo permitido", async () => {
  let actual = null;
  const almacen = {
    async leer() { return actual; },
    async guardar(usos, anterior) {
      if (actual !== anterior) return false;
      actual = { usos };
      return true;
    },
  };
  const resultados = await Promise.all(Array.from({ length: 15 }, () => reservarConsulta(almacen)));
  assert.equal(resultados.filter(Boolean).length, 10);
  assert.equal(actual.usos, 10);
});
