import { detectarPrecioProvisional } from "../motor.mjs";

const campos = ["potencia", "precio", "entrega", "garantia", "copia"];
const numero = "(?:\\d{1,3}(?:\\.\\d{3})+|\\d{1,9})(?:,\\d{1,3})?";
const potencia = new RegExp(`^(?:potencia(?: nominal)?\\s*:\\s*)?(${numero})\\s+(kW|kVA)\\s+(COP|PRP|LTP|ESP)$`, "i");
const precio = new RegExp(`^(?:precio(?: total)?\\s*:\\s*)?(USD|EUR)\\s+(${numero})$`, "i");

function decimalLocal(valor) {
  return valor.replaceAll(".", "").replace(",", ".");
}

const lectores = {
  potencia(cita) {
    const m = potencia.exec(cita);
    return m && { valor: Number(decimalLocal(m[1])), unidad: m[2].toLowerCase() === "kw" ? "kW" : "kVA", regimen: m[3].toUpperCase() };
  },
  precio(cita) {
    const m = precio.exec(cita);
    return m && { moneda: m[1].toUpperCase(), importe: decimalLocal(m[2]) };
  },
  entrega(cita) {
    const m = /^(?:(?:plazo de )?entrega\s*:?\s*(?:en\s+)?)?(\d{1,5})\s+d[ií]as?(?:\s+(?:calendario|naturales))?$/i.exec(cita);
    return m ? Number(m[1]) : null;
  },
  garantia(cita) {
    const m = /^(?:garant[ií]a\s*:?\s*(?:de\s+)?)?(\d{1,4})\s+mes(?:es)?$/i.exec(cita);
    return m ? Number(m[1]) : null;
  },
  copia(cita) {
    const m = /^copia(?: exacta)? de ([A-Za-z0-9_-]{1,32})$/i.exec(cita);
    return m?.[1] ?? null;
  },
};
const cabecera = /^\s*(?:Oferta\s+([A-Za-z0-9_-]{1,32})|([A-Z][0-9]{0,6}))\s*:/i;
const separador = /[,;]\s+/;

function interpretarClausula(campo, texto) {
  const limpia = texto.replace(cabecera, "").trim().replace(/[.!?]$/, "");
  if (campo === "entrega" && !/entrega/i.test(limpia)) return null;
  if (campo === "garantia" && !/garant[ií]a/i.test(limpia)) return null;
  return lectores[campo](limpia);
}

export function separarOfertas(texto, archivo = "cotizaciones.txt") {
  if (typeof texto !== "string" || texto.length > 12_000) {
    throw new Error("Ingresa hasta 12.000 caracteres de cotizaciones en texto.");
  }
  const bloques = [];
  const ids = new Set();
  let actual;
  for (const [indice, linea] of texto.split(/\r?\n/).entries()) {
    if (!linea.trim() || /^(?:solicitud|cambio)\b/i.test(linea.trim())) continue;
    const m = cabecera.exec(linea);
    if (m) {
      const id = m[1] ?? m[2];
      if (ids.has(id)) throw new Error(`Identificador repetido en la línea ${indice + 1}.`);
      ids.add(id);
      actual = { id, archivo, lineas: [] };
      bloques.push(actual);
    }
    if (!actual) throw new Error(`Identifica cada cotización con una cabecera como «A:» en la línea ${indice + 1}.`);
    actual.lineas.push({ numero: indice + 1, texto: linea });
  }
  if (!bloques.length || bloques.length > 10) throw new Error("Incluye entre 1 y 10 cotizaciones identificadas.");
  return bloques;
}

function ubicarCita(bloque, propuesta) {
  if (!propuesta || Object.keys(propuesta).length !== 2 || typeof propuesta.cita !== "string" ||
    propuesta.cita.length > 120 || !Number.isSafeInteger(propuesta.linea)) return null;
  const linea = bloque.lineas.find(({ numero: n }) => n === propuesta.linea);
  const literal = propuesta.cita.trim();
  if (!linea || !literal) return null;
  const inicio = linea.texto.indexOf(literal);
  if (inicio === -1 || linea.texto.indexOf(literal, inicio + literal.length) !== -1) return null;
  const antes = linea.texto[inicio - 1] ?? "";
  const despues = linea.texto.slice(inicio + literal.length);
  if (/[\p{L}\d.,]/u.test(antes) && /^[\p{L}\d]/u.test(literal)) return null;
  if (/\d$/.test(literal) && /^(?:\d|[.,]\d)/.test(despues)) return null;
  if (/^\p{L}/u.test(despues)) return null;
  return { linea, literal, inicio, despues };
}

function citaCompleta(bloque, propuesta, campo) {
  const ubicacion = ubicarCita(bloque, propuesta);
  if (!ubicacion) return null;
  const { linea, literal, inicio, despues } = ubicacion;
  const prefijo = linea.texto.slice(0, inicio).split(separador).at(-1);
  const sufijo = despues.split(separador)[0];
  const declarado = interpretarClausula(campo, prefijo + literal + sufijo);
  const valor = lectores[campo](literal.replace(/[.!?]$/, ""));
  if (valor == null || JSON.stringify(declarado) !== JSON.stringify(valor)) return null;

  const declaraciones = bloque.lineas.flatMap(({ texto }) => texto.split(separador))
    .map((parte) => interpretarClausula(campo, parte))
    .filter((parte) => parte != null);
  if (new Set(declaraciones.map((parte) => JSON.stringify(parte))).size > 1) return null;
  return { fuente: { archivo: bloque.archivo, linea: linea.numero, texto: literal }, valor };
}

export function validarExtraccion(bloques, respuesta) {
  if (!Array.isArray(respuesta?.ofertas) || Object.keys(respuesta).length !== 1 || respuesta.ofertas.length !== bloques.length) {
    throw new Error("La extracción debe devolver una ficha por cada oferta.");
  }
  const fichas = new Map(respuesta.ofertas.map((oferta) => [oferta?.id, oferta]));
  if (fichas.size !== bloques.length) throw new Error("La extracción contiene identificadores repetidos.");
  const hallazgos = [];
  const revisiones = [];
  const ofertas = bloques.map((bloque) => {
    const ficha = fichas.get(bloque.id);
    if (!ficha || !campos.every((campo) => Object.hasOwn(ficha, campo)) ||
      !Object.keys(ficha).every((campo) => campo === "id" || campo === "condiciones" || campos.includes(campo))) {
      throw new Error(`La extracción de la oferta ${bloque.id} está incompleta.`);
    }
    const condiciones = Object.hasOwn(ficha, "condiciones") ? ficha.condiciones : [];
    if (!Array.isArray(condiciones) || condiciones.length > 3) {
      throw new Error(`Las condiciones de la oferta ${bloque.id} deben ser una lista de hasta tres citas.`);
    }
    const lineasRevisadas = new Set();
    for (const propuesta of condiciones) {
      const linea = ubicarCita(bloque, propuesta)?.linea;
      if (!linea || linea.texto.length > 1000) {
        hallazgos.push({ oferta: bloque.id, campo: "condiciones", estado: "pendiente", motivo: "La condición propuesta no tiene cita verificable en esta oferta." });
        continue;
      }
      if (lineasRevisadas.has(linea.numero)) continue;
      lineasRevisadas.add(linea.numero);
      revisiones.push({ oferta: bloque.id, fuente: { archivo: bloque.archivo, linea: linea.numero, texto: linea.texto } });
    }
    const valores = {};
    const fuentesCampos = {};
    const condicionPrecio = bloque.lineas.find(({ texto }) => detectarPrecioProvisional(texto.replace(cabecera, "")));
    for (const campo of campos) {
      if (campo === "precio" && condicionPrecio) {
        hallazgos.push({
          oferta: bloque.id, campo, estado: "pendiente",
          motivo: "La cotización describe el precio como provisional. Confirma el importe total antes de compararlo.",
          fuente: {
            archivo: bloque.archivo, linea: condicionPrecio.numero,
            texto: condicionPrecio.texto.length <= 1000 ? condicionPrecio.texto : detectarPrecioProvisional(condicionPrecio.texto),
          },
        });
        continue;
      }
      if (ficha[campo] === null) continue;
      if (Number.isSafeInteger(ficha[campo]?.linea) && !bloque.lineas.some(({ numero: n }) => n === ficha[campo].linea)) {
        hallazgos.push({ oferta: bloque.id, campo, estado: "pendiente", motivo: "La línea citada está fuera del bloque de esta oferta." });
        continue;
      }
      const comprobado = citaCompleta(bloque, ficha[campo], campo);
      const valor = comprobado?.valor;
      if (valor == null || (campo === "potencia" && valor.valor <= 0) ||
        (campo === "precio" && (!/^\d+(?:\.\d{1,2})?$/.test(valor.importe) || Number(valor.importe) <= 0))) {
        hallazgos.push({ oferta: bloque.id, campo, estado: "pendiente", motivo: "La cita no respalda un valor con el formato esperado." });
        continue;
      }
      valores[campo] = valor;
      fuentesCampos[campo] = comprobado.fuente;
    }
    const encabezado = bloque.lineas[0];
    const fuente = { archivo: bloque.archivo, linea: encabezado.numero, texto: encabezado.texto };
    if (valores.copia && bloques.some(({ id }) => id === valores.copia && id !== bloque.id)) {
      return { id: bloque.id, copiaDe: valores.copia, fuente: fuentesCampos.copia };
    }
    if (valores.copia) hallazgos.push({ oferta: bloque.id, campo: "copia", estado: "pendiente", motivo: "La oferta original de esta copia no está identificada." });
    return {
      id: bloque.id, fuente, fuentesCampos,
      potencia: valores.potencia ?? null, precio: valores.precio ?? null,
      entregaDias: valores.entrega ?? null, garantiaMeses: valores.garantia ?? null,
    };
  });
  return { ofertas, hallazgos, revisiones };
}
