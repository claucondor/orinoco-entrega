export function crearSolicitudSimulada(caso, { potenciaMinima, plazoMaxDias }) {
  const entrada = structuredClone(caso);
  const { solicitud } = entrada;
  if (potenciaMinima !== solicitud.potencia.valor || plazoMaxDias !== (solicitud.plazoMaxDias ?? null)) {
    solicitud.potencia.valor = potenciaMinima;
    solicitud.plazoMaxDias = plazoMaxDias;
    const plazo = plazoMaxDias === null ? "" : ` y plazo máximo de ${plazoMaxDias} días`;
    const { unidad, regimen } = solicitud.potencia;
    solicitud.fuente = {
      archivo: "solicitud-simulada.txt",
      linea: 1,
      texto: `Solicitud ficticia con potencia mínima de ${potenciaMinima} ${unidad} ${regimen}${plazo}.`,
    };
  }
  return entrada;
}

export function crearCasoSimulado(caso, { ofertaId = "B", potencia, garantiaMeses, plazoMaxDias = caso.solicitud.plazoMaxDias ?? null }) {
  const entrada = crearSolicitudSimulada(caso, { potenciaMinima: caso.solicitud.potencia.valor, plazoMaxDias });
  const oferta = entrada.ofertas.find(({ id }) => id === ofertaId);
  const archivo = `respuesta-simulada-de-${ofertaId}.txt`;
  const puntos = {};
  const anterior = oferta.potencia;
  if (potencia && (potencia.valor !== anterior?.valor || potencia.unidad !== anterior?.unidad || potencia.regimen !== anterior?.regimen)) {
    oferta.potencia = { ...potencia };
    puntos.potencia = {
      archivo,
      linea: 1,
      texto: `Potencia declarada en la respuesta ficticia. ${potencia.valor} ${potencia.unidad} ${potencia.regimen}.`,
    };
  }
  if (garantiaMeses !== oferta.garantiaMeses) {
    oferta.garantiaMeses = garantiaMeses;
    if (garantiaMeses === null) {
      delete oferta.fuentesCampos?.garantia;
    } else {
      puntos.garantia = {
        archivo,
        linea: 2,
        texto: `Garantía declarada en la respuesta ficticia. ${garantiaMeses} meses.`,
      };
    }
  }
  if (Object.keys(puntos).length) oferta.fuentesCampos = { ...oferta.fuentesCampos, ...puntos };

  return entrada;
}
