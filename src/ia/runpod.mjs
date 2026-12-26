import { setTimeout } from "node:timers/promises";

export function peticionGemma({ mensajes, esquema, nombre, maxTokens }) {
  return {
    messages: [{ role: "user", content: mensajes.map(({ content }) => content).join("\n\n") }],
    sampling_params: {
      temperature: 0,
      max_tokens: maxTokens,
      chat_template_kwargs: { enable_thinking: false },
      response_format: { type: "json_schema", json_schema: { name: nombre, strict: true, schema: esquema } },
    },
  };
}

export function leerSalidaRunpod(trabajo) {
  const opcion = trabajo.output?.[0]?.choices?.[0];
  const texto = opcion?.message?.content ?? opcion?.text;
  if (trabajo.status !== "COMPLETED" || typeof texto !== "string" || texto.length > 16_000) {
    throw new Error("Runpod no completó la generación estructurada.");
  }
  let datos;
  try {
    datos = JSON.parse(texto);
  } catch {
    throw new Error("Gemma no devolvió un objeto JSON válido.");
  }
  return {
    datos,
    metricas: {
      colaMs: Number.isFinite(trabajo.delayTime) ? trabajo.delayTime : null,
      ejecucionMs: Number.isFinite(trabajo.executionTime) ? trabajo.executionTime : null,
    },
  };
}

export function crearProveedorRunpod({ endpoint, clave, esperaMs = 180_000 }) {
  if (!/^[a-z0-9]{8,32}$/.test(endpoint ?? "") || !clave) {
    throw new Error("Configura RUNPOD_ENDPOINT_ID y RUNPOD_API_KEY en el entorno local.");
  }
  const base = `https://api.runpod.ai/v2/${endpoint}`;
  async function consultar(ruta, cuerpo, limite) {
    const restante = limite - Date.now();
    if (restante <= 0) throw new Error("Se agotó la espera de RunPod.");
    const respuesta = await fetch(base + ruta, {
      method: cuerpo ? "POST" : "GET",
      headers: { Authorization: `Bearer ${clave}`, "Content-Type": "application/json" },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
      redirect: "error",
      signal: AbortSignal.timeout(Math.min(12_000, restante)),
    });
    if (!respuesta.ok) throw new Error(`Runpod respondió HTTP ${respuesta.status}.`);
    return respuesta.json();
  }

  return async (peticion) => {
    const limite = Date.now() + esperaMs;
    const inicio = await consultar("/run", {
      input: peticionGemma(peticion),
      policy: { executionTimeout: 90_000, ttl: 600_000 },
    }, limite);
    if (!/^[A-Za-z0-9-]{1,100}$/.test(inicio.id ?? "")) throw new Error("Runpod no devolvió un ID de trabajo válido.");
    while (Date.now() < limite) {
      await setTimeout(Math.min(3000, Math.max(1, limite - Date.now())));
      if (Date.now() >= limite) break;
      const estado = await consultar("/status/" + inicio.id, undefined, limite);
      if (!["IN_QUEUE", "IN_PROGRESS"].includes(estado.status)) return leerSalidaRunpod(estado);
    }
    throw new Error("La espera local terminó. El trabajo en Runpod puede seguir en cola.");
  };
}
