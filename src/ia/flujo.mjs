import { createHash } from "node:crypto";
import { evaluar } from "../motor.mjs";
import { crearExtraccion } from "./extraccion.mjs";
import { crearRedaccion, opcionesRedaccion } from "./redaccion.mjs";
import { separarOfertas, validarExtraccion } from "./validacion.mjs";

function procesarExtraccion(texto, configuracion, datos, archivo) {
  const bloques = separarOfertas(texto, archivo);
  const { ofertas, hallazgos, revisiones } = validarExtraccion(bloques, datos);
  const entrada = { solicitud: configuracion.solicitud, cambiosAUSD: configuracion.cambiosAUSD, ofertas };
  const resultado = evaluar(entrada);
  resultado.documentoOriginal = { archivo: bloques[0].archivo, sha256: createHash("sha256").update(texto, "utf8").digest("hex") };
  resultado.extraccion = hallazgos;
  for (const hallazgo of hallazgos) {
    const { oferta, campo, motivo, fuente, citaOriginal } = hallazgo;
    const etiqueta = campo === "garantia" ? "garantía" : campo;
    resultado.decisiones.push({
      oferta, motivo,
      regla: fuente ? `confirmar ${etiqueta}` : `evidencia de ${etiqueta}`,
      estado: fuente ? "revisión humana" : hallazgo.estado,
      ...(fuente && { campoPorConfirmar: campo }),
      fuentes: fuente
        ? [fuente, ...(citaOriginal ? [citaOriginal] : [])]
        : [resultado.ofertas.find(({ id }) => id === oferta).fuente],
    });
  }
  for (const revision of revisiones) {
    resultado.decisiones.push({
      oferta: revision.oferta, regla: "condición comercial", estado: "revisión humana",
      motivo: "Verifica esta condición con el proveedor antes de decidir la compra.", fuentes: [revision.fuente],
    });
  }
  return { entrada, resultado };
}

export function evaluarExtraccion(texto, configuracion, datos, archivo) {
  return procesarExtraccion(texto, configuracion, datos, archivo).resultado;
}

export function aplicarRedaccion(resultado, datos) {
  if (!Array.isArray(datos?.borradores) || Object.keys(datos).length !== 1 || datos.borradores.length !== resultado.consultas.length) {
    throw new Error("La redacción debe cubrir las consultas validadas.");
  }
  const porOferta = new Map(datos.borradores.map((borrador) => [borrador?.oferta, borrador]));
  const consultas = resultado.consultas.map((consulta) => {
    const borrador = porOferta.get(consulta.oferta);
    const campos = ["saludo", "introduccion", "cierre"];
    if (!borrador || Object.keys(borrador).length !== 4 ||
      !campos.every((campo) => opcionesRedaccion[campo].includes(borrador[campo]))) {
      throw new Error("La redacción incluye una oferta o un texto fuera del contrato.");
    }
    const redaccion = Object.fromEntries(campos.map((campo) => [campo, borrador[campo]]));
    return { ...consulta, redaccion };
  });
  return { ...resultado, consultas, modoRedaccion: "Gemma con preguntas verificadas" };
}

export async function analizarConIA(texto, configuracion, inferir, archivo) {
  const extraccion = await inferir(crearExtraccion(separarOfertas(texto, archivo)));
  const { entrada, resultado: inicial } = procesarExtraccion(texto, configuracion, extraccion.datos, archivo);
  if (!inicial.consultas.length) return { entrada, resultado: inicial, captura: { extraccion } };
  try {
    const redaccion = await inferir(crearRedaccion(inicial.consultas.map(({ oferta, preguntas }) => ({ oferta, preguntas }))));
    return { entrada, resultado: aplicarRedaccion(inicial, redaccion.datos), captura: { extraccion, redaccion } };
  } catch {
    return {
      entrada, resultado: { ...inicial, modoRedaccion: "Plantilla local por fallo de redacción" },
      captura: { extraccion },
    };
  }
}

export function reproducirCaptura(texto, configuracion, captura, archivo) {
  const resultado = evaluarExtraccion(texto, configuracion, captura.extraccion.datos, archivo);
  return captura.redaccion ? aplicarRedaccion(resultado, captura.redaccion.datos) : resultado;
}
