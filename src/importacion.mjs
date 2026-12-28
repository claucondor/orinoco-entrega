import { createHash } from "node:crypto";
import { decimal, evaluar, MAX_BYTES } from "./motor.mjs";
import { fichaDelOriginal, leerCitaDelCampo, separarOfertas, validarExtraccion } from "./ia/validacion.mjs";

const campos = {
  potencia: "potencia", precio: "precio", entrega: "entregaDias", garantia: "garantiaMeses", copia: "copiaDe",
};
const identificadorDocumento = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,119}$/;
const identificadorOferta = /^[A-Za-z0-9_-]{1,32}$/;

function indexar(lista, formato, limite, etiqueta) {
  if (!Array.isArray(lista) || lista.length > limite) throw new Error(`Revisa la lista de ${etiqueta}.`);
  const indice = new Map();
  for (const entrada of lista) {
    if (typeof entrada?.id !== "string" || !formato.test(entrada.id) || indice.has(entrada.id)) {
      throw new Error(`Identificador inválido o repetido en ${etiqueta}.`);
    }
    indice.set(entrada.id, entrada);
  }
  return indice;
}

function comprobarDocumento({ id, sha256 }, bytes) {
  if (!bytes) return { id, estado: "pendiente", motivo: "Falta el documento original." };
  if (bytes.length > MAX_BYTES) throw new Error(`El documento ${id} supera 128 KiB.`);
  const calculado = createHash("sha256").update(bytes).digest("hex");
  if (typeof sha256 !== "string" || !/^[a-f0-9]{64}$/.test(sha256) || sha256 !== calculado) {
    return { id, estado: "pendiente", motivo: "Falta un SHA-256 válido o no coincide con el original.", sha256Calculado: calculado };
  }
  return { id, estado: "verificado", sha256: calculado };
}

function coincide(campo, declarado, original) {
  if (declarado == null || original == null) return declarado == null && original == null;
  if (campo === "precio") {
    try {
      return declarado.moneda === original.moneda &&
        decimal(declarado.importe, "precio.importe", 2) === decimal(original.importe, "precio.original", 2);
    } catch {
      return false;
    }
  }
  if (campo === "potencia") {
    return declarado.valor === original.valor && declarado.unidad === original.unidad && declarado.regimen === original.regimen;
  }
  return declarado === original;
}

function describir(valor) {
  if (valor == null) return "sin indicar";
  if (typeof valor.importe === "string" && typeof valor.moneda === "string") return `${valor.importe} ${valor.moneda}`;
  if (typeof valor.valor === "number" && typeof valor.unidad === "string" && typeof valor.regimen === "string") {
    return `${valor.valor} ${valor.unidad} ${valor.regimen}`;
  }
  return JSON.stringify(valor).slice(0, 160);
}

export function evaluarImportacion(compras, extraccion, originales) {
  if (!extraccion || Object.keys(extraccion).some((clave) => !["documentos", "ofertas"].includes(clave))) {
    throw new Error("La extracción solo puede incluir documentos y ofertas. Carga la solicitud y las tasas por separado.");
  }
  const documentos = indexar(extraccion.documentos, identificadorDocumento, 10, "documentos");
  if (!documentos.size) throw new Error("Incluye al menos un documento en la extracción.");
  const declaradas = indexar(extraccion.ofertas, identificadorOferta, 100, "ofertas");
  const incidencias = [];
  const documentosVerificados = [];
  const bloquesPorId = new Map();
  const documentosPendientes = new Set();
  for (const id of originales.keys()) {
    if (!documentos.has(id)) throw new Error(`El original ${id} no está declarado en la extracción.`);
  }
  for (const documento of documentos.values()) {
    const bytes = originales.get(documento.id);
    const verificado = comprobarDocumento(documento, bytes);
    documentosVerificados.push(verificado);
    if (verificado.estado === "pendiente") {
      documentosPendientes.add(documento.id);
      incidencias.push({ documento: documento.id, motivo: verificado.motivo });
      continue;
    }
    const bloques = separarOfertas(new TextDecoder("utf-8", { fatal: true }).decode(bytes), documento.id);
    for (const bloque of bloques) {
      if (bloquesPorId.has(bloque.id)) throw new Error(`La oferta ${bloque.id} aparece en más de un bloque original.`);
      bloquesPorId.set(bloque.id, bloque);
    }
  }

  const bloques = [...bloquesPorId.values()];
  const lectura = bloques.length
    ? validarExtraccion(bloques, { ofertas: bloques.map(fichaDelOriginal) })
    : { ofertas: [], hallazgos: [] };
  const validadas = new Map(lectura.ofertas.map((oferta) => [oferta.id, oferta]));
  const ids = new Set([...declaradas.keys(), ...validadas.keys()]);
  const ofertasEnRevision = new Set();
  const documentosSinOfertaVerificable = new Set(documentosPendientes);
  const suprimirPreguntas = new Map();
  const impedirPreguntas = (id, campo) => {
    if (!suprimirPreguntas.has(id)) suprimirPreguntas.set(id, new Set());
    suprimirPreguntas.get(id).add(campo);
  };

  const ofertas = [...ids].map((id) => {
    const declarada = declaradas.get(id);
    const comprobada = validadas.get(id);
    const bloque = bloquesPorId.get(id);
    const oferta = { id, fuente: comprobada?.fuente ?? { archivo: "sin-original", linea: 1, texto: "Original sin verificar." } };
    if (!declarada || !comprobada) {
      const documento = declarada?.fuente?.documento;
      if (documentosPendientes.has(documento)) documentosSinOfertaVerificable.delete(documento);
      else incidencias.push({ oferta: id, motivo: declarada
        ? "La oferta declarada no aparece en ningún original verificado."
        : "La extracción omitió una oferta del original.", fuente: comprobada?.fuente });
      impedirPreguntas(id, "*");
      return oferta;
    }

    oferta.fuentesCampos = {};
    for (const [campo, clave] of Object.entries(campos)) {
      const declarado = declarada[clave] ?? null;
      const verificado = comprobada[clave] ?? null;
      if (declarado === null && verificado === null) continue;
      const referencia = declarada.fuentesCampos?.[campo] ?? declarada.fuente;
      const citada = declarado === null ? null : leerCitaDelCampo(bloque, campo, referencia);
      if (declarado !== null && coincide(campo, declarado, citada?.valor) && coincide(campo, declarado, verificado)) {
        oferta[clave] = verificado;
        oferta.fuentesCampos[campo] = citada.fuente;
        continue;
      }
      if (verificado === null && campo !== "copia" && citada && coincide(campo, declarado, citada.valor)) continue;

      impedirPreguntas(id, campo);
      if (campo === "copia") ofertasEnRevision.add(id);
      const fuente = comprobada.fuentesCampos?.[campo] ?? (campo === "copia" && comprobada.copiaDe ? comprobada.fuente : citada?.fuente);
      incidencias.push({
        oferta: id, campo, declarado, valorEnOriginal: verificado ?? citada?.valor ?? null, fuente,
        motivo: declarado === null ? "La extracción omitió un campo respaldado."
          : !citada ? "La referencia no respalda este campo dentro de la oferta."
          : verificado === null && campo === "copia" ? "Falta verificar la oferta original de la copia."
          : "El valor extraído no coincide con la cita del original.",
      });
    }
    if (oferta.copiaDe) return { id, copiaDe: oferta.copiaDe, fuente: oferta.fuentesCampos.copia };
    return oferta;
  });

  // Una copia solo se excluye si su oferta base está presente y no es otra copia.
  const porId = new Map(ofertas.map((oferta) => [oferta.id, oferta]));
  for (const oferta of ofertas) {
    if (!oferta.copiaDe) continue;
    const original = porId.get(oferta.copiaDe);
    if (!original || original.copiaDe || !validadas.has(original.id) || !declaradas.has(original.id)) {
      incidencias.push({ oferta: oferta.id, campo: "copia", fuente: oferta.fuente, motivo: "La oferta base de la copia no está disponible para comparar." });
      delete oferta.copiaDe;
      impedirPreguntas(oferta.id, "*");
      ofertasEnRevision.add(oferta.id);
    }
  }

  const resultado = evaluar({ solicitud: compras?.solicitud, cambiosAUSD: compras?.cambiosAUSD, ofertas }, {
    exigirComparacionCompleta: true, ofertasEnRevision, coberturaPendiente: documentosSinOfertaVerificable.size > 0,
  });
  resultado.consultas = resultado.consultas.flatMap((consulta) => {
    const bloqueadas = suprimirPreguntas.get(consulta.oferta);
    if (!bloqueadas) return [consulta];
    const motivos = consulta.motivos.filter((motivo) => !bloqueadas.has("*") && !bloqueadas.has(motivo));
    const preguntas = consulta.preguntas.filter((_, indice) => motivos.includes(consulta.motivos[indice]));
    return motivos.length ? [{ ...consulta, motivos, preguntas }] : [];
  });
  resultado.verificacion = { documentos: documentosVerificados, incidencias };
  const reglas = { potencia: ["potencia"], precio: ["precio"], entrega: ["entrega", "plazo máximo"],
    garantia: ["garantía", "garantía mínima"], copia: ["duplicado"] };
  resultado.decisiones = resultado.decisiones.filter(({ oferta, regla, estado }) => {
    const suprimidas = suprimirPreguntas.get(oferta);
    if (!suprimidas || estado !== "pendiente") return true;
    return !suprimidas.has("*") && ![...suprimidas].some((campo) => reglas[campo]?.includes(regla));
  });
  for (const incidencia of incidencias) {
    let motivo = incidencia.motivo;
    if (incidencia.campo && Object.hasOwn(incidencia, "declarado")) {
      motivo += ` JSON: ${describir(incidencia.declarado)}. Original: ${incidencia.fuente?.texto ?? "sin cita verificable"}.`;
    }
    resultado.pendientesComprador.push(`${incidencia.oferta ?? incidencia.documento}. ${motivo}`);
    resultado.decisiones.push({ oferta: incidencia.oferta ?? null, regla: incidencia.campo ?? "cobertura documental",
      estado: "revisión interna", motivo, fuentes: incidencia.fuente ? [incidencia.fuente] : [] });
  }
  for (const { oferta, campo, fuente, citaOriginal, motivo } of lectura.hallazgos) {
    const suprimidas = suprimirPreguntas.get(oferta);
    if (!fuente || suprimidas?.has("*") || suprimidas?.has(campo)) continue;
    resultado.decisiones.push({ oferta, regla: `confirmar ${campo}`, estado: "pendiente", motivo,
      fuentes: [fuente, ...(citaOriginal ? [citaOriginal] : [])] });
  }
  return resultado;
}
