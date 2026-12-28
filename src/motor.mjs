export const MAX_BYTES = 128 * 1024;
const unidades = new Set(["kW", "kVA"]);
const regimenes = new Set(["COP", "PRP", "LTP", "ESP"]);
const preguntasPorMotivo = {
  potencia: ({ regimen, unidad }) => `¿Podrían compartir la ficha del fabricante con la potencia nominal ${regimen} en ${unidad} del equipo ofertado?`,
  precio: () => "¿Podrían confirmar el importe total y la moneda de la cotización?",
  entrega: () => "¿Podrían confirmar el plazo de entrega en días calendario?",
  garantia: () => "¿Podrían confirmar la duración de la garantía y qué cubre?",
};
const etiquetaPrecioProvisional = /\b(?:precio|importe|monto|tarifa)(?:\s+(?:total|unitari[oa]|ofertad[oa]))?(?:\s*:\s*|\s+)(?:(?:es|queda|est[aá])\s+)?(?:sujet[oa]\s+a\s+(?:aprobaci[oó]n|confirmaci[oó]n|validaci[oó]n)|pendiente\s+de\s+(?:aprobaci[oó]n|confirmaci[oó]n|validaci[oó]n)|por\s+(?:aprobar|confirmar|validar)|estimad[oa]|referencial|provisional)\b/i;

export function detectarPrecioProvisional(texto) {
  return texto.match(etiquetaPrecioProvisional)?.[0] ?? null;
}

function exigir(condicion, campo, mensaje) {
  if (!condicion) throw new Error(`${campo}. ${mensaje}`);
}

function objeto(valor, campo) {
  exigir(valor && typeof valor === "object" && !Array.isArray(valor), campo, "Se espera un objeto.");
}

function fuente(valor, campo) {
  objeto(valor, campo);
  exigir(typeof valor.archivo === "string" && valor.archivo.trim().length > 0 && valor.archivo.length <= 120,
    campo, "Indica un archivo de referencia.");
  exigir(Number.isSafeInteger(valor.linea) && valor.linea > 0, campo, "Indica un número de línea positivo.");
  exigir(typeof valor.texto === "string" && valor.texto.trim().length > 0 && valor.texto.length <= 1000,
    campo, "Incluye la cita del documento.");
  return { archivo: valor.archivo, linea: valor.linea, texto: valor.texto };
}

function potencia(valor, campo) {
  if (valor == null) return null;
  objeto(valor, campo);
  exigir(valor.valor == null || (Number.isFinite(valor.valor) && valor.valor > 0), campo, "La potencia debe ser positiva.");
  exigir(valor.unidad == null || unidades.has(valor.unidad), campo, "La unidad debe ser kW o kVA.");
  exigir(valor.regimen == null || regimenes.has(valor.regimen), campo, "Indica un régimen válido.");
  return { valor: valor.valor ?? null, unidad: valor.unidad ?? null, regimen: valor.regimen ?? null };
}

export function decimal(valor, campo, escala) {
  const formato = /^(\d{1,12})(?:\.(\d{1,6}))?$/;
  const partes = typeof valor === "string" ? formato.exec(valor) : null;
  exigir(partes && (partes[2]?.length ?? 0) <= escala, campo, `Usa una cadena decimal con hasta ${escala} decimales.`);
  const entero = BigInt(partes[1] + (partes[2] ?? "").padEnd(escala, "0"));
  exigir(entero > 0n, campo, "El valor debe ser positivo.");
  return entero;
}

function enteroOpcional(valor, campo) {
  if (valor == null) return null;
  exigir(Number.isSafeInteger(valor) && valor >= 0, campo, "Usa un entero no negativo o null.");
  return valor;
}

function leerOferta(entrada, indice) {
  const campo = `ofertas[${indice}]`;
  objeto(entrada, campo);
  exigir(typeof entrada.id === "string" && /^[A-Za-z0-9_-]{1,32}$/.test(entrada.id), campo, "Identificador inválido.");
  const cita = fuente(entrada.fuente, `${campo}.fuente`);
  if (entrada.copiaDe != null) {
    exigir(typeof entrada.copiaDe === "string" && /^[A-Za-z0-9_-]{1,32}$/.test(entrada.copiaDe) &&
      Object.keys(entrada).every((clave) => ["id", "copiaDe", "fuente"].includes(clave)),
      campo, "Una copia solo declara id, copiaDe y su fuente.");
    return { id: entrada.id, copiaDe: entrada.copiaDe, fuente: cita };
  }
  let precio = null;
  if (entrada.precio != null) {
    objeto(entrada.precio, `${campo}.precio`);
    const { moneda, importe } = entrada.precio;
    exigir(moneda == null || (typeof moneda === "string" && /^[A-Z]{3}$/.test(moneda)), campo, "La moneda debe tener tres letras mayúsculas.");
    if (importe != null) decimal(importe, `${campo}.precio.importe`, 2);
    precio = { moneda: moneda ?? null, importe: importe ?? null };
  }
  const fuentesCampos = {};
  for (const nombre of ["potencia", "precio", "entrega", "garantia"]) {
    if (entrada.fuentesCampos?.[nombre]) fuentesCampos[nombre] = fuente(entrada.fuentesCampos[nombre], `${campo}.fuentesCampos.${nombre}`);
  }
  return {
    id: entrada.id,
    fuente: cita,
    potencia: potencia(entrada.potencia, `${campo}.potencia`),
    precio,
    entregaDias: enteroOpcional(entrada.entregaDias, `${campo}.entregaDias`),
    garantiaMeses: enteroOpcional(entrada.garantiaMeses, `${campo}.garantiaMeses`),
    ...(Object.keys(fuentesCampos).length && { fuentesCampos }),
  };
}

export function textoPotencia(dato) {
  return [dato?.valor, dato?.unidad, dato?.regimen].filter((valor) => valor != null).join(" ") || "Sin indicar";
}

export function referencia(cita) {
  return `${cita.archivo}:${cita.linea}`;
}

export function leerCaso(texto) {
  exigir(new TextEncoder().encode(texto).length <= MAX_BYTES, "Entrada", "El archivo supera 128 KiB.");
  try {
    return JSON.parse(texto);
  } catch {
    throw new Error("Entrada. El archivo debe contener JSON válido.");
  }
}

function formatoUSD(centavos) {
  return `${centavos / 100n}.${String(centavos % 100n).padStart(2, "0")}`;
}

function evaluarPotencia(dato, requisito) {
  if (dato?.valor == null || dato.unidad == null || dato.regimen == null) {
    return ["pendiente", "Faltan el valor, la unidad o el régimen de potencia."];
  }
  if (dato.unidad !== requisito.unidad || dato.regimen !== requisito.regimen) {
    return ["pendiente", `La oferta declara ${textoPotencia(dato)} y la solicitud exige ${textoPotencia(requisito)}.`];
  }
  if (dato.valor < requisito.valor) return ["no cumple", "La potencia declarada es inferior al mínimo."];
  return ["cumple", "La potencia declarada alcanza el mínimo en la unidad y el régimen requeridos."];
}

export function evaluar(caso, { exigirComparacionCompleta = false, ofertasEnRevision = new Set(), coberturaPendiente = false } = {}) {
  objeto(caso, "Caso");
  objeto(caso.solicitud, "solicitud");
  const requisito = potencia(caso.solicitud.potencia, "solicitud.potencia");
  exigir(requisito?.valor != null && requisito.unidad && requisito.regimen, "solicitud.potencia", "El mínimo, la unidad y el régimen son obligatorios.");
  const citaSolicitud = fuente(caso.solicitud.fuente, "solicitud.fuente");
  const plazoMaxDias = enteroOpcional(caso.solicitud.plazoMaxDias, "solicitud.plazoMaxDias");
  const garantiaMinMeses = enteroOpcional(caso.solicitud.garantiaMinMeses, "solicitud.garantiaMinMeses");
  const cambios = new Map();
  objeto(caso.cambiosAUSD ?? {}, "cambiosAUSD");
  for (const [moneda, cambio] of Object.entries(caso.cambiosAUSD ?? {})) {
    exigir(/^[A-Z]{3}$/.test(moneda) && moneda !== "USD", "cambiosAUSD", "Indica una moneda distinta de USD.");
    objeto(cambio, `cambiosAUSD.${moneda}`);
    decimal(cambio.tasa, `cambiosAUSD.${moneda}.tasa`, 6);
    cambios.set(moneda, { tasa: cambio.tasa, fuente: fuente(cambio.fuente, `cambiosAUSD.${moneda}.fuente`) });
  }
  exigir(Array.isArray(caso.ofertas) && caso.ofertas.length >= 1 && caso.ofertas.length <= 100, "ofertas", "Incluye entre 1 y 100 ofertas.");
  const declaradas = caso.ofertas.map(leerOferta);
  const porId = new Map(declaradas.map((oferta) => [oferta.id, oferta]));
  exigir(porId.size === declaradas.length, "ofertas", "Cada oferta necesita un identificador único.");

  const decisiones = [];
  const consultas = [];
  const comparar = [];
  const tasasPendientes = new Set();
  const originales = new Map();
  const ofertas = declaradas.map((oferta) => {
    const registrar = (regla, estado, motivo, citas = [oferta.fuente]) => {
      decisiones.push({ oferta: oferta.id, regla, estado, motivo, fuentes: citas });
    };
    const huella = JSON.stringify([oferta.fuente, oferta.potencia, oferta.precio, oferta.entregaDias, oferta.garantiaMeses, oferta.fuentesCampos]);
    const original = oferta.copiaDe ? porId.get(oferta.copiaDe) : originales.get(huella);
    if (oferta.copiaDe) exigir(original && !original.copiaDe, oferta.id, "La copia debe apuntar a una oferta original del caso.");
    if (original) {
      const motivo = oferta.copiaDe ? `La fuente identifica una copia de ${original.id}.`
        : `Se repiten los datos y la misma cita de ${original.id}.`;
      registrar("duplicado", "excluida", motivo, [oferta.fuente, original.fuente]);
      return { ...oferta, copiaDe: original.id, estadoPotencia: "duplicada", fuenteOriginal: original.fuente, precioUSD: null };
    }
    originales.set(huella, oferta);

    const motivos = [];
    const cita = (campo) => oferta.fuentesCampos?.[campo] ?? oferta.fuente;
    const [estadoPotencia, motivoPotencia] = evaluarPotencia(oferta.potencia, requisito);
    registrar("potencia", estadoPotencia, motivoPotencia, [cita("potencia"), citaSolicitud]);
    if (estadoPotencia === "pendiente") {
      motivos.push("potencia");
    }

    let centavos = null;
    let faltaTasa = false;
    const { moneda, importe } = oferta.precio ?? {};
    const condicionPrecio = [cita("precio"), oferta.fuente].find(({ texto }) => detectarPrecioProvisional(texto));
    if (condicionPrecio || moneda == null || importe == null) {
      if (condicionPrecio) registrar("precio", "pendiente", "El precio declarado es provisional.", [condicionPrecio]);
      else registrar("precio", "pendiente", "Falta el importe o la moneda.");
      motivos.push("precio");
    } else {
      const original = decimal(importe, `${oferta.id}.precio.importe`, 2);
      const cambio = cambios.get(moneda);
      if (moneda === "USD") {
        centavos = original;
        registrar("precio", "en USD", "Se conserva el importe en su moneda original.", [cita("precio")]);
      } else if (cambio) {
        const factor = decimal(cambio.tasa, `cambiosAUSD.${moneda}.tasa`, 6);
        centavos = (original * factor + 500_000n) / 1_000_000n;
        registrar("precio", "convertido", `${importe} ${moneda} × ${cambio.tasa} = ${formatoUSD(centavos)} USD.`,
          [cita("precio"), cambio.fuente]);
      } else {
        registrar("precio", "pendiente", `Falta un tipo de cambio de ${moneda} a USD.`);
        faltaTasa = true;
      }
    }

    if (oferta.entregaDias === null) {
      registrar("entrega", "pendiente", "Falta el plazo de entrega.");
      motivos.push("entrega");
    } else if (plazoMaxDias === null) {
      registrar("entrega", "informada", `Entrega declarada en ${oferta.entregaDias} días.`, [cita("entrega")]);
    }
    if (oferta.garantiaMeses === null) {
      registrar("garantía", "pendiente", "La garantía no está indicada.");
      motivos.push("garantia");
    } else if (garantiaMinMeses === null) {
      registrar("garantía", "informada", `Garantía declarada de ${oferta.garantiaMeses} meses.`, [cita("garantia")]);
    }
    const estados = [estadoPotencia];
    for (const politica of [
      { regla: "plazo máximo", limite: plazoMaxDias, valor: oferta.entregaDias, cumple: oferta.entregaDias <= plazoMaxDias, fuente: cita("entrega"), unidad: "días" },
      { regla: "garantía mínima", limite: garantiaMinMeses, valor: oferta.garantiaMeses, cumple: oferta.garantiaMeses >= garantiaMinMeses, fuente: cita("garantia"), unidad: "meses" },
    ]) {
      if (politica.limite === null) continue;
      const estado = politica.valor === null ? "pendiente" : politica.cumple ? "cumple" : "no cumple";
      estados.push(estado);
      const valor = politica.valor === null ? "sin declarar" : `${politica.valor} ${politica.unidad}`;
      registrar(politica.regla, estado, `La solicitud fija ${politica.limite} ${politica.unidad}. Valor ofertado ${valor}.`,
        [politica.fuente, citaSolicitud]);
    }
    const estadoOferta = estados.includes("no cumple") ? "no cumple" : estados.includes("pendiente") ? "pendiente" : "cumple";
    if (estadoOferta !== "no cumple" && faltaTasa) tasasPendientes.add(moneda);
    if (estadoOferta !== "no cumple" && motivos.length) {
      const preguntas = motivos.map((motivo) => preguntasPorMotivo[motivo](requisito));
      consultas.push({ oferta: oferta.id, motivos, preguntas, fuente: oferta.fuente });
    }
    if (estadoOferta === "cumple" && centavos !== null && oferta.entregaDias !== null && !ofertasEnRevision.has(oferta.id)) {
      comparar.push({ id: oferta.id, precio: centavos, entrega: oferta.entregaDias, fuente: oferta.fuente });
    }
    return { ...oferta, estadoPotencia, estadoOferta, motivoPotencia, precioUSD: centavos === null ? null : formatoUSD(centavos) };
  });

  const comparables = comparar.map(({ id }) => id);
  const incompletas = exigirComparacionCompleta ? ofertas.filter((oferta) =>
    !oferta.copiaDe && oferta.estadoOferta !== "no cumple" && !comparables.includes(oferta.id)) : [];
  const mejorVerificada = comparar.find((candidata) => comparar.every((otra) => candidata === otra ||
    (candidata.precio <= otra.precio && candidata.entrega <= otra.entrega &&
      (candidata.precio < otra.precio || candidata.entrega < otra.entrega))));
  const mejor = coberturaPendiente || incompletas.length ? null : mejorVerificada;
  let motivo = comparar.length === 0 ? "Aún no hay ofertas con potencia, precio en USD y plazo comparables."
    : mejor ? (comparar.length === 1 ? "Es la única oferta comparable con los datos disponibles."
      : "Iguala o mejora precio y plazo de cada oferta comparable, con ventaja en al menos uno de ambos.")
    : "Hay un empate o un intercambio entre precio y plazo. Hace falta un criterio de compra adicional.";
  if (incompletas.length) motivo = `Comparación pendiente. Faltan datos verificables en ${incompletas.map(({ id }) => id).join(", ")}.`;
  if (coberturaPendiente) motivo = "Comparación pendiente. Falta verificar la cobertura de los documentos u ofertas del lote.";
  const diferencias = mejor ? comparar.filter((otra) => otra !== mejor).map((otra) => ({
    frenteA: otra.id, ahorroUSD: formatoUSD(otra.precio - mejor.precio), diasMenos: otra.entrega - mejor.entrega,
  })) : [];
  const recomendacion = { oferta: mejor?.id ?? null, motivo, comparables, diferencias,
    ...(exigirComparacionCompleta && { mejorVerificada: mejorVerificada?.id ?? null }),
  };
  decisiones.push({
    oferta: mejor?.id ?? null, regla: "comparación comercial", estado: mejor ? "provisional" : "sin recomendación",
    motivo, fuentes: [citaSolicitud, ...comparar.map(({ fuente: cita }) => cita)],
  });
  const pendientesComprador = [...tasasPendientes].map((moneda) => `Ingresa el tipo de cambio de ${moneda} a USD para comparar las ofertas en esa moneda.`);
  return { solicitud: { potencia: requisito, fuente: citaSolicitud, plazoMaxDias, garantiaMinMeses }, ofertas, decisiones, consultas, pendientesComprador, recomendacion };
}

function celda(valor) {
  const escapes = { "&": "&amp;", "<": "&lt;", ">": "&gt;", "|": "&#124;", "[": "&#91;", "]": "&#93;", "`": "&#96;" };
  return String(valor).replace(/[&<>|\[\]`]/g, (caracter) => escapes[caracter]).replace(/[\r\n]/g, " ");
}

export function textoConsulta(consulta) {
  return [
    `Asunto sugerido: Aclaración de la oferta ${consulta.oferta}`,
    "",
    consulta.redaccion?.saludo ?? "Hola,",
    "",
    consulta.redaccion?.introduccion ?? "Gracias por la cotización. Para completar su revisión, agradeceríamos confirmar lo siguiente.",
    "",
    ...consulta.preguntas.map((pregunta, indice) => `${indice + 1}. ${pregunta}`),
    "",
    consulta.redaccion?.cierre ?? "Saludos",
  ].join("\n");
}

export function resumenOfertaVerificada({ ofertas, recomendacion }) {
  if (recomendacion.oferta || !recomendacion.mejorVerificada) return null;
  const oferta = ofertas.find(({ id }) => id === recomendacion.mejorVerificada);
  const etiqueta = recomendacion.comparables.length === 1
    ? "Única oferta comparable con precio verificado" : "Mejor oferta verificada";
  return `${etiqueta}: ${oferta.id} (USD ${oferta.precioUSD}).`;
}

export function generarArchivos(resultado) {
  const { solicitud, ofertas, decisiones, consultas, pendientesComprador = [], recomendacion } = resultado;
  const resumen = resumenOfertaVerificada(resultado);
  const filas = ofertas.map((oferta) => [
    oferta.id,
    oferta.copiaDe ? `Copia de ${oferta.copiaDe}` : textoPotencia(oferta.potencia),
    oferta.precio ? `${oferta.precio.importe ?? "—"} ${oferta.precio.moneda ?? "—"}` : "—",
    oferta.precioUSD ?? (resultado.verificacion && !oferta.copiaDe ? "Pendiente" : "—"),
    oferta.entregaDias ?? "—", oferta.garantiaMeses ?? "—",
    oferta.estadoOferta ?? oferta.estadoPotencia, referencia(oferta.fuente),
  ].map(celda).join(" | "));
  const informe = [
    "# Comparación de cotizaciones",
    "",
    `Mínimo solicitado de ${textoPotencia(solicitud.potencia)}. Fuente ${celda(referencia(solicitud.fuente))}.`,
    ...[solicitud.plazoMaxDias === null ? null : `Plazo máximo de ${solicitud.plazoMaxDias} días.`,
      solicitud.garantiaMinMeses === null ? null : `Garantía mínima de ${solicitud.garantiaMinMeses} meses.`].filter(Boolean),
    "",
    "| Oferta | Potencia | Precio original | Precio USD | Entrega en días | Garantía en meses | Estado técnico | Fuente |",
    "| --- | --- | --- | --- | --- | --- | --- | --- |",
    ...filas.map((fila) => `| ${fila} |`),
    "",
    "## Resultado",
    "",
    recomendacion.oferta ? `Recomendación provisional. Oferta ${recomendacion.oferta}.` : "Sin recomendación automática.",
    recomendacion.motivo,
    `Ofertas comparables. ${recomendacion.comparables.join(", ") || "Ninguna"}.`,
    ...(resumen ? [resumen, "Compras puede revisar las ofertas verificadas mientras aclara los datos pendientes."] : []),
    ...recomendacion.diferencias.map((diferencia) =>
      `Frente a ${diferencia.frenteA}, la diferencia es USD ${diferencia.ahorroUSD} de ahorro y ${diferencia.diasMenos} días menos de entrega.`),
    ...(pendientesComprador.length ? ["", "## Pendientes de compras", "", ...pendientesComprador.map((tarea) => `- ${tarea}`)] : []),
    "",
    "## Decisiones y evidencia",
    "",
    ...decisiones.map((decision) => `- ${decision.oferta ?? "Caso"} · ${decision.regla} · ${decision.estado}. ${decision.motivo} ` +
      decision.fuentes.map((cita) => `[${celda(referencia(cita))} «${celda(cita.texto)}»]`).join(" ")),
    "",
  ].join("\n");
  const borradores = consultas.length ? consultas.map(textoConsulta).join("\n\n──────────\n\n") : "No hay preguntas para proveedores.";
  return {
    "reporte.md": informe,
    "decisiones.json": JSON.stringify(resultado, null, 2) + "\n",
    "consulta-proveedores.txt": "Borradores para revisión humana.\n\n" + borradores + "\n",
  };
}
