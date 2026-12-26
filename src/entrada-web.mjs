export function configurarCompra({ potenciaMinima, plazoMaxDias, garantiaMinMeses, tasaEUR }) {
  if (!Number.isFinite(potenciaMinima) || potenciaMinima <= 0 || potenciaMinima > 1e9) {
    throw new Error("Indica una potencia mínima positiva en kW COP.");
  }
  for (const valor of [plazoMaxDias, garantiaMinMeses]) {
    if (valor !== null && (!Number.isSafeInteger(valor) || valor < 0 || valor > 1e5)) {
      throw new Error("Usa enteros no negativos para el plazo y la garantía.");
    }
  }
  if (tasaEUR !== "" && (typeof tasaEUR !== "string" || !/^\d{1,6}(?:\.\d{1,6})?$/.test(tasaEUR) || Number(tasaEUR) <= 0)) {
    throw new Error("Indica una tasa EUR a USD positiva con hasta seis decimales.");
  }
  const condiciones = [
    `Generador de al menos ${potenciaMinima} kW COP`,
    plazoMaxDias === null ? null : `entrega máxima de ${plazoMaxDias} días`,
    garantiaMinMeses === null ? null : `garantía mínima de ${garantiaMinMeses} meses`,
  ].filter(Boolean);
  const fuente = (linea, texto) => ({ archivo: "solicitud-comprador.txt", linea, texto });
  const solicitud = {
    potencia: { valor: potenciaMinima, unidad: "kW", regimen: "COP" },
    plazoMaxDias, garantiaMinMeses, fuente: fuente(1, condiciones.join(". ") + "."),
  };
  const cambiosAUSD = tasaEUR === "" ? {} : {
    EUR: { tasa: tasaEUR, fuente: fuente(2, `1 EUR = ${tasaEUR} USD. Tasa ingresada por el comprador.`) },
  };
  return { solicitud, cambiosAUSD };
}
