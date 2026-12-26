function iniciarPagina(motor, ejemplos, captura) {
  const { crearCasoSimulado, configurarCompra, evaluar, leerCaso, referencia, textoConsulta, textoPotencia, MAX_BYTES } = motor;
  const porId = (id) => document.getElementById(id);
  const editor = porId("entrada-json");
  const selector = porId("seleccionar-caso");
  const filtroEvidencia = porId("filtrar-evidencia");
  const formatos = new Intl.NumberFormat("es", { useGrouping: "always" });
  const original = ejemplos.orinoco;
  let entradaActiva = null;
  let evidenciaActiva = null;
  let datosPersonalizados = "";
  let datosSolicitud = "";
  let corridaEnVivo = null;
  let datosSimulados = "";
  let ultimaAclaracion = "";
  let aclaracionEnCurso = null;
  porId("descarga-fuente").hidden = location.protocol !== "https:";

  function nodo(etiqueta, texto, clase) {
    const elemento = document.createElement(etiqueta);
    if (texto) elemento.textContent = texto;
    if (clase) elemento.className = clase;
    return elemento;
  }

  function importe(valor, moneda) {
    if (valor == null) return "—";
    const [entero, decimal = ""] = valor.split(".");
    const centavos = decimal.padEnd(2, "0");
    return `${moneda} ${formatos.format(BigInt(entero))}${centavos === "00" ? "" : "," + centavos}`;
  }

  function abrirBorrador(id) {
    const detalle = porId(`carta-${id}`);
    detalle.open = true;
    detalle.querySelector("summary").focus({ preventScroll: true });
    detalle.scrollIntoView({ block: "nearest" });
  }

  function mostrarDetalleEvidencia() {
    if (!evidenciaActiva) return;
    const { decisiones, consultas } = evidenciaActiva;
    const oferta = filtroEvidencia.value;
    const visibles = oferta ? decisiones.filter((decision) => decision.oferta === oferta) : decisiones;
    const borradores = oferta ? consultas.filter((consulta) => consulta.oferta === oferta) : consultas;
    porId("evidencia-conteo").textContent = visibles.length === 1 ? "1 decisión" : `${visibles.length} decisiones`;
    porId("ir-borradores").hidden = borradores.length === 0;
    const fuentes = new Map();
    for (const cita of visibles.flatMap((decision) => decision.fuentes)) {
      const ubicacion = referencia(cita);
      if (!fuentes.has(ubicacion)) fuentes.set(ubicacion, new Set());
      fuentes.get(ubicacion).add(cita.texto);
    }
    const destinos = new Map([...fuentes].map(([ubicacion, citas]) => {
      const item = nodo("li");
      const textos = [...citas].filter((texto) => ![...citas].some((otro) => otro !== texto && otro.includes(texto)));
      item.tabIndex = -1;
      item.append(nodo("strong", ubicacion), ...textos.map((cita) => nodo("blockquote", cita)));
      return [ubicacion, item];
    }));
    porId("informe-fuentes").replaceChildren(...destinos.values());
    porId("bitacora").replaceChildren(...visibles.map((decision) => {
      const item = nodo("li");
      const enlaces = nodo("div", null, "referencias-decision");
      for (const ubicacion of new Set(decision.fuentes.map(referencia))) {
        const boton = nodo("button", ubicacion, "ver-consulta");
        boton.type = "button";
        boton.setAttribute("aria-label", `Ver cita ${ubicacion}`);
        boton.addEventListener("click", () => {
          const destino = destinos.get(ubicacion);
          destino.focus({ preventScroll: true });
          destino.scrollIntoView({ block: "nearest" });
        });
        enlaces.append(boton);
      }
      item.append(nodo("strong", `${decision.oferta ?? "Caso"} · ${decision.regla} · ${decision.estado}`),
        nodo("p", decision.motivo), enlaces);
      return item;
    }));
    porId("informe-borradores").replaceChildren(...(borradores.length ? borradores.map((consulta) => {
      const borrador = nodo("article", null, "informe-carta");
      borrador.append(nodo("h3", `Oferta ${consulta.oferta}`), nodo("pre", textoConsulta(consulta)));
      return borrador;
    }) : [nodo("p", "No hay borradores para esta selección.", "mensaje-panel")]));
  }

  function mostrarInforme(resultado, condiciones, diferencias) {
    evidenciaActiva = resultado;
    porId("informe-decision").textContent = porId("resumen").textContent;
    porId("informe-motivo").textContent = resultado.recomendacion.motivo;
    porId("informe-requisito").textContent = [textoPotencia(resultado.solicitud.potencia), ...condiciones].join(" · ");
    porId("informe-comparables").textContent = resultado.recomendacion.comparables.join(", ") || "Ninguna";
    porId("informe-diferencias").replaceChildren(...diferencias.map((texto) => nodo("li", texto)));
    porId("informe-compras").replaceChildren(...resultado.pendientesComprador.map((tarea) => nodo("li", tarea)));
    filtroEvidencia.length = 1;
    for (const { id } of resultado.ofertas) filtroEvidencia.add(new Option(`Oferta ${id}`, id));
    filtroEvidencia.value = "";
    mostrarDetalleEvidencia();
    porId("informe-caso").hidden = false;
  }
  filtroEvidencia.addEventListener("change", mostrarDetalleEvidencia);
  for (const enlace of document.querySelectorAll("[data-informe-completo]")) {
    enlace.addEventListener("click", () => {
      filtroEvidencia.value = "";
      mostrarDetalleEvidencia();
    });
  }
  porId("ir-borradores").addEventListener("click", () => {
    const titulo = porId("informe-borradores-titulo");
    titulo.focus({ preventScroll: true });
    titulo.scrollIntoView({ block: "start" });
  });

  function mostrar(resultado) {
    porId("aviso-condiciones").hidden = !resultado.decisiones.some(({ regla }) => regla === "condición comercial");
    porId("pendientes-comprador").hidden = resultado.pendientesComprador.length === 0;
    porId("tareas-comprador").replaceChildren(...resultado.pendientesComprador.map((tarea) => nodo("li", tarea)));
    const admiteAclaraciones = ["orinoco", "gemma", "en-vivo", "solicitud", "simulacion", "variantes"].includes(selector.value);
    const descripcion = {
      gemma: "Cotizaciones del ejercicio. Las reglas evalúan los datos verificados de la corrida guardada de Gemma.",
      "en-vivo": "Gemma analizó el texto recién ingresado. Las reglas verificaron las citas y compararon las ofertas.",
      solicitud: "Datos estructurados evaluados con los requisitos que ingresaste.",
      simulacion: "Comparación actualizada con las respuestas ficticias registradas.",
    };
    porId("contexto-comparacion").textContent = descripcion[selector.value] ??
      "Revisa la decisión y las consultas que quedaron pendientes.";
    const aviso = porId("aviso-aclaracion");
    aviso.hidden = selector.value !== "simulacion";
    const pendiente = resultado.consultas.some(({ oferta }) => oferta === ultimaAclaracion);
    aviso.textContent = aviso.hidden ? "" : pendiente
      ? `Se registró la respuesta de ${ultimaAclaracion}. Quedan preguntas pendientes para esa oferta.`
      : `Se registró la respuesta de ${ultimaAclaracion}. Su consulta quedó resuelta.`;
    porId("minimo").textContent = textoPotencia(resultado.solicitud.potencia);
    const condiciones = [];
    if (resultado.solicitud.plazoMaxDias !== null) condiciones.push(`Entrega ≤ ${resultado.solicitud.plazoMaxDias} días`);
    if (resultado.solicitud.garantiaMinMeses !== null) condiciones.push(`Garantía ≥ ${resultado.solicitud.garantiaMinMeses} meses`);
    porId("condiciones").textContent = condiciones.join(" · ");
    porId("resumen").textContent = resultado.recomendacion.oferta
      ? `Oferta ${resultado.recomendacion.oferta} recomendada`
      : "Sin recomendación automática";
    porId("motivo").textContent = resultado.recomendacion.motivo;
    porId("motivo").hidden = resultado.recomendacion.diferencias.length !== 0;
    const preferida = resultado.ofertas.find(({ id }) => id === resultado.recomendacion.oferta);
    const resumenPrecio = porId("resumen-precio");
    resumenPrecio.hidden = !preferida;
    resumenPrecio.querySelector("strong").textContent = preferida ? importe(preferida.precioUSD, "USD") : "";
    const total = resultado.ofertas.length;
    const comparables = resultado.recomendacion.comparables.length;
    porId("tabla-resumen").textContent =
      `${total} ${total === 1 ? "oferta" : "ofertas"} · ${comparables} ${comparables === 1 ? "comparable" : "comparables"}`;
    const borradores = resultado.consultas.length;
    porId("borradores-resumen").textContent =
      `${borradores} ${borradores === 1 ? "borrador" : "borradores"} para revisión.`;
    const conConsulta = new Set(resultado.consultas.map(({ oferta }) => oferta));
    const prioritaria = resultado.ofertas.find((oferta) => oferta.estadoPotencia === "pendiente" && conConsulta.has(oferta.id));
    const consultaDestacada = porId("consulta-destacada");
    consultaDestacada.hidden = !prioritaria;
    consultaDestacada.textContent = prioritaria ? `Revisar borrador de ${prioritaria.id} →` : "";
    consultaDestacada.onclick = prioritaria ? () => abrirBorrador(prioritaria.id) : null;
    const diferencias = resultado.recomendacion.diferencias.map((diferencia) => {
      const precio = diferencia.ahorroUSD === "0.00" ? "mismo precio" : `${importe(diferencia.ahorroUSD, "USD")} menos`;
      const plazo = diferencia.diasMenos === 0 ? "mismo plazo" : `${diferencia.diasMenos} días antes`;
      return `Frente a ${diferencia.frenteA}, ${precio} y ${plazo}.`;
    });
    porId("diferencias").replaceChildren(...diferencias.map((texto) => nodo("p", texto)));
    porId("tabla").replaceChildren(...resultado.ofertas.map((oferta) => {
      const fila = nodo("tr");
      if (oferta.id === preferida?.id) fila.dataset.recomendada = "true";
      const id = nodo("th", oferta.id);
      id.scope = "row";
      const fuente = nodo("small");
      const enlace = nodo("a", referencia(oferta.fuente), "enlace-fuente");
      enlace.href = "#evidencia";
      enlace.setAttribute("aria-label", `Ver evidencia de la oferta ${oferta.id}`);
      enlace.addEventListener("click", () => {
        filtroEvidencia.value = oferta.id;
        mostrarDetalleEvidencia();
      });
      fuente.append(enlace);
      id.append(fuente);
      const precio = nodo("td", importe(oferta.precioUSD, "USD"));
      if (oferta.precio?.moneda && oferta.precio.moneda !== "USD") {
        precio.append(nodo("small", importe(oferta.precio.importe, oferta.precio.moneda)));
      }
      const estadoActual = oferta.estadoOferta ?? oferta.estadoPotencia;
      const estado = nodo("span", estadoActual[0].toUpperCase() + estadoActual.slice(1), "estado");
      estado.dataset.estado = estadoActual;
      const veredicto = nodo("td");
      veredicto.append(estado);
      if (oferta.estadoPotencia === "pendiente") {
        const { unidad, regimen } = resultado.solicitud.potencia;
        veredicto.append(nodo("small", `Confirmar ${unidad} ${regimen}`));
      }
      if (!oferta.copiaDe && oferta.precioUSD === null) precio.append(nodo("small", "Precio en USD pendiente"));
      if (conConsulta.has(oferta.id)) {
        const abrir = nodo("button", "Ver borrador", "ver-consulta");
        abrir.type = "button";
        abrir.setAttribute("aria-label", `Ver borrador de ${oferta.id}`);
        abrir.addEventListener("click", () => abrirBorrador(oferta.id));
        veredicto.append(abrir);
      }
      const datos = [
        ["Potencia", nodo("td", oferta.copiaDe ? `Copia de ${oferta.copiaDe}` : textoPotencia(oferta.potencia))],
        ["Precio", precio],
        ["Entrega", nodo("td", oferta.entregaDias == null ? "—" : `${oferta.entregaDias} días`)],
        ["Garantía", nodo("td", oferta.copiaDe ? "—" : oferta.garantiaMeses == null ? "Pendiente" : `${oferta.garantiaMeses} meses`)],
        ["Estado", veredicto],
      ];
      fila.append(id);
      for (const [campo, valor] of datos) {
        const etiqueta = nodo("span", campo, "etiqueta-movil");
        etiqueta.setAttribute("aria-hidden", "true");
        valor.prepend(etiqueta);
        fila.append(valor);
      }
      return fila;
    }));
    porId("preguntas").replaceChildren(...resultado.consultas.map((consulta) => {
      const tarjeta = nodo("article", null, "pregunta");
      const lista = nodo("ol");
      lista.append(...consulta.preguntas.map((pregunta) => nodo("li", pregunta)));
      tarjeta.append(nodo("h3", `Oferta ${consulta.oferta}`));
      const oferta = resultado.ofertas.find(({ id }) => id === consulta.oferta);
      if (oferta.estadoPotencia === "pendiente") tarjeta.append(nodo("p", oferta.motivoPotencia));
      tarjeta.append(lista);
      const detalle = nodo("details", null, "carta");
      detalle.id = `carta-${consulta.oferta}`;
      detalle.append(nodo("summary", "Abrir borrador"), nodo("pre", textoConsulta(consulta)));
      tarjeta.append(detalle);
      if (admiteAclaraciones && (oferta.estadoPotencia === "pendiente" || oferta.garantiaMeses === null)) {
        const boton = nodo("button", "Registrar aclaración", "registrar-aclaracion");
        boton.type = "button";
        boton.setAttribute("aria-label", `Registrar aclaración de ${consulta.oferta}`);
        boton.addEventListener("click", () => abrirAclaracion(oferta, consulta));
        tarjeta.append(boton);
      }
      return tarjeta;
    }));
    porId("sin-preguntas").hidden = resultado.consultas.length !== 0;
    mostrarInforme(resultado, condiciones, diferencias);
    porId("resultado").hidden = false;
    porId("error").hidden = true;
  }

  function informarError(error) {
    entradaActiva = null;
    evidenciaActiva = null;
    porId("evidencia-ia").hidden = true;
    porId("informe-caso").hidden = true;
    porId("evidencia-contexto").textContent = "Corrige la entrada para generar el informe del caso.";
    porId("resultado").hidden = true;
    porId("error").hidden = false;
    porId("error").textContent = error.message;
  }

  function mostrarCaso(datos, resultado, texto) {
    entradaActiva = datos;
    porId("evidencia-ia").hidden = true;
    editor.value = texto;
    mostrar(resultado);
    porId("evidencia-contexto").textContent = selector.value === "simulacion"
      ? `Caso actualizado con la aclaración ficticia de ${ultimaAclaracion}. Las citas indican qué datos se simularon.`
      : `${selector.selectedOptions[0].textContent}. Las reglas se aplicaron a los datos estructurados de este caso.`;
  }

  function cargar(texto) {
    try {
      const datos = leerCaso(texto);
      mostrarCaso(datos, evaluar(datos), texto);
      return true;
    } catch (error) {
      editor.value = texto;
      informarError(error);
      return false;
    }
  }

  function personalizar(texto) {
    datosPersonalizados = texto;
    selector.querySelector('option[value="personalizado"]').hidden = false;
    selector.value = "personalizado";
    return cargar(texto);
  }
  function mostrarEditor(abierto) {
    porId("editor-entrada").hidden = !abierto;
    porId("editar-entrada").setAttribute("aria-expanded", String(abierto));
    if (abierto) editor.focus();
  }
  porId("editar-entrada").addEventListener("click", () => mostrarEditor(porId("editor-entrada").hidden));
  selector.addEventListener("change", () => {
    mostrarEditor(false);
    if (selector.value === "gemma") mostrarCaptura();
    else if (selector.value === "en-vivo") mostrarCaptura(corridaEnVivo);
    else if (selector.value === "personalizado") cargar(datosPersonalizados);
    else if (selector.value === "solicitud") cargar(datosSolicitud);
    else if (selector.value === "simulacion") cargar(datosSimulados);
    else cargar(JSON.stringify(ejemplos[selector.value], null, 2));
  });
  porId("archivo").addEventListener("change", async (evento) => {
    const archivo = evento.target.files[0];
    if (!archivo) return;
    try {
      if (archivo.size > MAX_BYTES) throw new Error("El archivo supera 128 KiB.");
      if (personalizar(await archivo.text())) mostrarEditor(false);
    } catch (error) {
      informarError(error);
    } finally {
      evento.target.value = "";
    }
  });
  porId("analizar").addEventListener("click", () => {
    if (personalizar(editor.value)) {
      mostrarEditor(false);
      porId("editar-entrada").focus();
    }
  });
  function mostrarCaptura(corrida = captura) {
    entradaActiva = corrida.entrada;
    editor.value = JSON.stringify(entradaActiva, null, 2);
    const resultado = evaluar(entradaActiva);
    resultado.extraccion = corrida.resultado.extraccion;
    resultado.decisiones.push(...corrida.resultado.decisiones.filter(({ regla }) =>
      regla.startsWith("evidencia de ") || regla === "condición comercial"));
    if (corrida.resultado.modoRedaccion) {
      for (const consulta of resultado.consultas) {
        consulta.redaccion = corrida.resultado.consultas.find(({ oferta }) => oferta === consulta.oferta)?.redaccion;
      }
      resultado.modoRedaccion = corrida.resultado.modoRedaccion;
    }
    mostrar(resultado);
    porId("evidencia-ia").open = false;
    porId("evidencia-ia").hidden = false;
    porId("evidencia-contexto").textContent = corrida === captura
      ? "Corrida guardada de Gemma 4 E2B en RunPod con el caso original de Orinoco."
      : "Análisis en vivo de Gemma en RunPod con las cotizaciones ingresadas.";
    porId("texto-captura").textContent = corrida.texto;
    porId("json-extraccion").textContent = JSON.stringify(corrida.extraccion, null, 2);
    porId("json-redaccion").textContent = JSON.stringify(corrida.redaccion, null, 2);
    porId("detalle-redaccion").hidden = !corrida.redaccion;
    porId("evidencia-observacion").textContent = corrida.resultado.extraccion.map(({ oferta, campo, motivo, fuente }) => {
      const estado = fuente ? "Dato pendiente" : "Cita descartada";
      return `${estado} en la oferta ${oferta} para «${campo}». ${motivo}`;
    }).join(" ");
  }

  if (captura) {
    selector.querySelector('option[value="gemma"]').hidden = false;
    selector.value = "gemma";
    mostrarCaptura();
  } else {
    selector.value = "orinoco";
    cargar(JSON.stringify(ejemplos.orinoco, null, 2));
  }

  const camposCompra = {
    potenciaMinima: porId("compra-potencia"),
    plazoMaxDias: porId("compra-plazo"),
    garantiaMinMeses: porId("compra-garantia"),
    tasaEUR: porId("compra-cambio"),
  };
  const formularioCompra = porId("formulario-solicitud");
  const formatoCompra = porId("compra-formato");
  const ejemploCompra = porId("compra-ejemplo");
  const textoCompra = porId("compra-texto");
  const jsonCompra = porId("compra-json");
  const archivoCompra = porId("compra-archivo");
  const errorCompra = porId("compra-error");
  const estadoCompra = porId("compra-estado");
  const textoOfertas = ({ ofertas }) => ofertas.map(({ fuente }) => fuente.texto).join("\n");
  const textoOriginal = textoOfertas(original);

  function cargarEjemplo() {
    const ejemplo = ejemplos[ejemploCompra.value];
    camposCompra.potenciaMinima.value = ejemplo?.solicitud.potencia.valor ?? "";
    camposCompra.plazoMaxDias.value = ejemplo?.solicitud.plazoMaxDias ?? "";
    camposCompra.garantiaMinMeses.value = ejemplo?.solicitud.garantiaMinMeses ?? "";
    camposCompra.tasaEUR.value = ejemplo?.cambiosAUSD.EUR?.tasa ?? "";
    textoCompra.value = ejemplo ? textoOfertas(ejemplo) : "";
    jsonCompra.value = ejemplo ? JSON.stringify(ejemplo.ofertas, null, 2) : "";
    errorCompra.hidden = true;
  }

  function actualizarFormato() {
    const json = formatoCompra.value === "json";
    porId("compra-json-panel").hidden = !json;
    porId("compra-texto-panel").hidden = json;
    archivoCompra.accept = json ? ".json,application/json" : ".txt,text/plain";
    porId("compra-modo").textContent = json
      ? "Los campos se comparan con reglas en el navegador."
      : "El caso original reutiliza su captura. Un caso editado consulta a Gemma en RunPod.";
    errorCompra.hidden = true;
  }
  ejemploCompra.addEventListener("change", cargarEjemplo);
  formatoCompra.addEventListener("change", actualizarFormato);
  for (const input of [textoCompra, jsonCompra, ...Object.values(camposCompra)]) {
    input.addEventListener("input", () => { ejemploCompra.value = "propio"; });
  }
  archivoCompra.addEventListener("change", async () => {
    const archivo = archivoCompra.files[0];
    if (!archivo) return;
    const json = formatoCompra.value === "json";
    try {
      if (archivo.size > (json ? MAX_BYTES : 48_000)) throw new Error("El archivo supera el límite del formato.");
      const contenido = await archivo.text();
      if (!json && contenido.length > 12000) throw new Error("Ingresa hasta 12.000 caracteres de cotizaciones.");
      const destino = json ? jsonCompra : textoCompra;
      destino.value = contenido;
      ejemploCompra.value = "propio";
      errorCompra.hidden = true;
      destino.focus();
    } catch (error) {
      errorCompra.textContent = error.message;
      errorCompra.hidden = false;
    } finally {
      archivoCompra.value = "";
    }
  });
  cargarEjemplo();
  actualizarFormato();

  function requisitosOriginales({ potenciaMinima, plazoMaxDias, garantiaMinMeses, tasaEUR }) {
    return potenciaMinima === original.solicitud.potencia.valor &&
      plazoMaxDias === (original.solicitud.plazoMaxDias ?? null) &&
      garantiaMinMeses === (original.solicitud.garantiaMinMeses ?? null) &&
      Number(tasaEUR) === Number(original.cambiosAUSD.EUR?.tasa);
  }

  formularioCompra.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    const requisitos = {
      potenciaMinima: camposCompra.potenciaMinima.valueAsNumber,
      plazoMaxDias: camposCompra.plazoMaxDias.value === "" ? null : camposCompra.plazoMaxDias.valueAsNumber,
      garantiaMinMeses: camposCompra.garantiaMinMeses.value === "" ? null : camposCompra.garantiaMinMeses.valueAsNumber,
      tasaEUR: camposCompra.tasaEUR.value,
    };
    const controles = [...formularioCompra.querySelectorAll("input, select, textarea, button")];
    errorCompra.hidden = true;
    try {
      const configuracion = configurarCompra(requisitos);
      if (formatoCompra.value === "json") {
        const ofertas = leerCaso(jsonCompra.value);
        const entrada = { ...configuracion, ofertas };
        const resultado = evaluar(entrada);
        datosSolicitud = JSON.stringify(entrada, null, 2);
        selector.querySelector('option[value="solicitud"]').hidden = false;
        selector.value = "solicitud";
        mostrarCaso(entrada, resultado, datosSolicitud);
      } else if (captura && requisitosOriginales(requisitos) &&
        (textoCompra.value === textoOriginal || textoCompra.value === captura.texto)) {
        selector.value = "gemma";
        mostrarCaptura();
      } else {
        if (!textoCompra.value.trim()) throw new Error("Ingresa el texto de al menos una cotización.");
        if (location.protocol === "file:") throw new Error("Abre la demo publicada para usar Gemma en vivo o selecciona JSON con reglas.");
        controles.forEach((control) => { control.disabled = true; });
        estadoCompra.textContent = "Gemma está leyendo las cotizaciones. Si RunPod arranca un trabajador, puede tomar unos minutos.";
        const respuesta = await fetch("/api/procesar", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ texto: textoCompra.value, requisitos }),
        });
        const datos = await respuesta.json().catch(() => ({}));
        if (!respuesta.ok) throw new Error(datos.error ?? "El análisis en vivo no respondió. Puedes reintentar o usar JSON con reglas.");
        corridaEnVivo = datos;
        selector.querySelector('option[value="en-vivo"]').hidden = false;
        selector.value = "en-vivo";
        mostrarCaptura(corridaEnVivo);
      }
      porId("entrada-avanzada").open = false;
      mostrarEditor(false);
      aclaracionEnCurso = null;
      location.hash = "comparacion";
    } catch (error) {
      errorCompra.textContent = error.message;
      errorCompra.hidden = false;
    } finally {
      controles.forEach((control) => { control.disabled = false; });
      estadoCompra.textContent = "";
    }
  });

  const potenciaSimulada = porId("sim-potencia");
  const unidadSimulada = porId("sim-unidad");
  const regimenSimulado = porId("sim-regimen");
  const garantiaSimulada = porId("sim-garantia");
  const camposPotencia = porId("aclaracion-potencia");

  function abrirAclaracion(oferta, consulta) {
    const requierePotencia = oferta.estadoPotencia === "pendiente";
    aclaracionEnCurso = { caso: entradaActiva, oferta, requierePotencia };
    porId("titulo-aclaracion").textContent = `Registrar aclaración de ${oferta.id}`;
    porId("aclaracion-preguntas").replaceChildren(...consulta.preguntas.map((pregunta) => nodo("li", pregunta)));
    porId("aclaracion-ejemplo").textContent = requierePotencia
      ? "La respuesta de ejemplo confirma 1.200 kW COP y 12 meses de garantía."
      : "La respuesta de ejemplo confirma 12 meses de garantía.";
    camposPotencia.hidden = !requierePotencia;
    potenciaSimulada.value = "";
    unidadSimulada.value = "kW";
    regimenSimulado.value = "COP";
    garantiaSimulada.value = oferta.garantiaMeses ?? "";
    porId("sim-error").hidden = true;
    location.hash = "simular";
  }

  porId("usar-ejemplo").addEventListener("click", () => {
    if (aclaracionEnCurso.requierePotencia) {
      potenciaSimulada.value = 1200;
      unidadSimulada.value = "kW";
      regimenSimulado.value = "COP";
    }
    garantiaSimulada.value = 12;
    porId("sim-error").hidden = true;
  });

  porId("formulario-aclaracion").addEventListener("submit", (evento) => {
    evento.preventDefault();
    const { caso, oferta, requierePotencia } = aclaracionEnCurso;
    const error = porId("sim-error");
    const potencia = requierePotencia && potenciaSimulada.value
      ? { valor: potenciaSimulada.valueAsNumber, unidad: unidadSimulada.value, regimen: regimenSimulado.value }
      : oferta.potencia;
    const garantiaMeses = garantiaSimulada.value === "" ? null : garantiaSimulada.valueAsNumber;
    const nueva = crearCasoSimulado(caso, { ofertaId: oferta.id, potencia, garantiaMeses });
    const actualizada = nueva.ofertas.find(({ id }) => id === oferta.id);
    const anterior = caso.ofertas.find(({ id }) => id === oferta.id);
    if (JSON.stringify(actualizada) === JSON.stringify(anterior)) {
      error.textContent = "Ingresa al menos un dato nuevo de la respuesta.";
      error.hidden = false;
      return;
    }
    let resultado;
    try {
      resultado = evaluar(nueva);
    } catch (fallo) {
      error.textContent = fallo.message;
      error.hidden = false;
      return;
    }
    ultimaAclaracion = oferta.id;
    datosSimulados = JSON.stringify(nueva, null, 2);
    selector.querySelector('option[value="simulacion"]').hidden = false;
    selector.value = "simulacion";
    porId("entrada-avanzada").open = false;
    mostrarEditor(false);
    mostrarCaso(nueva, resultado, datosSimulados);
    location.hash = "comparacion";
  });

  function navegar(evento) {
    const solicitado = location.hash.slice(1);
    const verGemma = solicitado === "gemma" && captura;
    if (verGemma) {
      selector.value = "gemma";
      mostrarEditor(false);
      mostrarCaptura();
    }
    const disponible = solicitado === "comparacion" || solicitado === "evidencia" ||
      (solicitado === "simular" && aclaracionEnCurso);
    const vista = verGemma ? "evidencia" : disponible ? solicitado : "solicitud";
    for (const panel of document.querySelectorAll("[data-vista]")) panel.hidden = panel.id !== vista;
    for (const enlace of document.querySelectorAll("[data-nav]")) {
      if (enlace.dataset.nav === vista) enlace.setAttribute("aria-current", "page");
      else enlace.removeAttribute("aria-current");
    }
    if (evento) {
      window.scrollTo(0, 0);
      porId(vista).querySelector("h1").focus({ preventScroll: true });
    }
  }
  navegar();
  window.addEventListener("hashchange", navegar);
}
