import { detectarPrecioProvisional } from "../motor.mjs";

const campos = ["potencia", "precio", "entrega", "garantia", "copia"];
const entero = "(?:\\d{1,3}(?:\\.\\d{3}){1,3}|\\d{1,12})";
const numero = `${entero}(?:,\\d{1,3})?`;
const potencia = new RegExp(`^(?:potencia(?: nominal)?\\s*:\\s*)?(${numero})\\s+(kW|kVA)\\s+(COP|PRP|LTP|ESP)$`, "i");
const precio = new RegExp(`^(?:precio(?: total)?\\s*:\\s*)?(USD|EUR)\\s+(${entero}(?:,\\d{1,2})?)$`, "i");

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
    if (!m) return null;
    const [parteEntera, fraccion = ""] = decimalLocal(m[2]).split(".");
    const centavos = fraccion.replace(/0+$/, "");
    const base = BigInt(parteEntera).toString();
    return { moneda: m[1].toUpperCase(), importe: centavos ? `${base}.${centavos}` : base };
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
const cambioEjercicio = /^cambio ficticio:\s*1\s+[a-z]{3}\s*=\s*\d+(?:[.,]\d+)?\s+USD\.?$/i;
const separador = /;\s*|,\s+/;
const declaracionesAlternativas = {
  potencia: /^potencia\b[^:]{0,40}:\s*\S/i,
  precio: /^(?:(?:precio|importe|monto|tarifa)\b[^:]{0,40}:\s*\S|(?:USD|EUR)\s+\d)/i,
  entrega: /^(?:plazo de entrega|entrega)\b\s*(?::|(?:en\s+)?\d)/i,
  garantia: /^(?:garant[ií]a\b\s*(?::|(?:de\s+)?\d|no\b)|sin\s+garant[ií]a\b|no\s+(?:incluye|aplica)\s+garant[ií]a\b)/i,
};

function limpiarClausula(texto) {
  return texto.replace(cabecera, "").trim().replace(/[.!?]$/, "");
}

function interpretarClausula(campo, limpia) {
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
    const limpia = linea.trim();
    if (!limpia || (!actual && /^(?:solicitud|cambio)\b/i.test(limpia)) || cambioEjercicio.test(limpia)) continue;
    const m = cabecera.exec(linea);
    if (m) {
      if (linea.length > 1000) throw new Error(`La cabecera de la línea ${indice + 1} supera 1.000 caracteres. Divide la cotización en varias líneas.`);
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
  let ubicacion = null;
  for (let inicio = linea.texto.indexOf(literal); inicio !== -1; inicio = linea.texto.indexOf(literal, inicio + literal.length)) {
    const antes = linea.texto[inicio - 1] ?? "";
    const despues = linea.texto.slice(inicio + literal.length);
    if (/[\p{L}\d.,]/u.test(antes) && /^[\p{L}\d]/u.test(literal)) continue;
    if (/\d$/.test(literal) && /^(?:\d|[.,]\d)/.test(despues)) continue;
    if (/^\p{L}/u.test(despues)) continue;
    if (ubicacion) return null;
    ubicacion = { linea, literal, inicio, despues };
  }
  return ubicacion;
}

function citaCompleta(bloque, propuesta, campo) {
  const ubicacion = ubicarCita(bloque, propuesta);
  if (!ubicacion) return null;
  const { linea, literal, inicio, despues } = ubicacion;
  const prefijo = linea.texto.slice(0, inicio).split(separador).at(-1);
  const sufijo = despues.split(separador)[0];
  const declarado = interpretarClausula(campo, limpiarClausula(prefijo + literal + sufijo));
  const valor = lectores[campo](literal.replace(/[.!?]$/, ""));
  if (valor == null || JSON.stringify(declarado) !== JSON.stringify(valor)) return null;

  return { fuente: { archivo: bloque.archivo, linea: linea.numero, texto: literal }, valor };
}

function citasDeLinea(texto, campo) {
  return texto.split(separador).map(limpiarClausula)
    .filter((clausula) => interpretarClausula(campo, clausula) !== null);
}

export function fichaDelOriginal(bloque) {
  const ficha = { id: bloque.id };
  for (const campo of campos) {
    ficha[campo] = null;
    for (const { texto, numero } of bloque.lineas) {
      const [cita] = citasDeLinea(texto, campo);
      if (cita) {
        ficha[campo] = { linea: numero, cita };
        break;
      }
    }
  }
  return ficha;
}

export function leerCitaDelCampo(bloque, campo, referencia) {
  if (referencia?.documento !== bloque.archivo || typeof referencia.texto !== "string") return null;
  const linea = bloque.lineas.find(({ numero }) => numero === referencia.linea);
  if (!linea) return null;
  let cita = referencia.texto;
  if (cita === linea.texto) {
    const candidatas = citasDeLinea(linea.texto, campo);
    if (candidatas.length !== 1) return null;
    [cita] = candidatas;
  }
  return citaCompleta(bloque, { linea: linea.numero, cita }, campo);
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
      if (lineasRevisadas.has(linea.numero) || campos.some((campo) => citaCompleta(bloque, propuesta, campo))) continue;
      lineasRevisadas.add(linea.numero);
      revisiones.push({ oferta: bloque.id, fuente: { archivo: bloque.archivo, linea: linea.numero, texto: linea.texto } });
    }
    const valores = {};
    const fuentesCampos = {};
    const clausulas = bloque.lineas.flatMap(({ texto, numero }) => texto.split(separador)
      .map((parte) => ({ texto: parte.trim(), limpia: limpiarClausula(parte), numero })));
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
        (campo === "precio" && Number(valor.importe) <= 0)) {
        hallazgos.push({ oferta: bloque.id, campo, estado: "pendiente", motivo: "La cita no respalda un valor con el formato esperado." });
        continue;
      }
      const declarado = JSON.stringify(valor);
      const conflicto = clausulas.find(({ limpia }) => {
        const otro = interpretarClausula(campo, limpia);
        return otro == null ? declaracionesAlternativas[campo]?.test(limpia) : JSON.stringify(otro) !== declarado;
      });
      if (conflicto) {
        hallazgos.push({
          oferta: bloque.id, campo, estado: "pendiente",
          motivo: "Otra declaración de la oferta contradice el dato o requiere confirmación.",
          fuente: { archivo: bloque.archivo, linea: conflicto.numero, texto: conflicto.texto.slice(0, 1000) },
          citaOriginal: comprobado.fuente,
        });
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
