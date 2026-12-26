import { configurarCompra } from "../src/entrada-web.mjs";
import { reservarConsulta } from "../src/cuota.mjs";
import { analizarConIA } from "../src/ia/flujo.mjs";
import { crearProveedorRunpod } from "../src/ia/runpod.mjs";
import { separarOfertas } from "../src/ia/validacion.mjs";

const fuente = "cotizaciones-ingresadas.txt";

class ErrorDeCupo extends Error {
  constructor(agotado) {
    super(agotado ? "Se agotó el cupo de Gemma para esta demo." : "El cupo de Gemma no está disponible. Intenta más tarde.");
    this.estado = agotado ? 429 : 503;
  }
}

export function crearProcesador({ obtenerProveedor, reservar }) {
  return async (peticion, respuesta) => {
    respuesta.setHeader("Cache-Control", "no-store");
    if (peticion.method !== "POST") {
      respuesta.setHeader("Allow", "POST");
      return respuesta.status(405).json({ error: "Envía las cotizaciones como JSON." });
    }
    if (peticion.headers.origin && peticion.headers.origin !== `https://${peticion.headers.host}` &&
      peticion.headers.origin !== `http://${peticion.headers.host}`) {
      return respuesta.status(403).json({ error: "Abre la demo para enviar las cotizaciones." });
    }
    if (!/^application\/json(?:\s*;|$)/i.test(peticion.headers["content-type"] ?? "")) {
      return respuesta.status(415).json({ error: "Envía las cotizaciones como JSON." });
    }
    let texto;
    let configuracion;
    try {
      const datos = peticion.body;
      texto = datos?.texto;
      separarOfertas(texto, fuente);
      configuracion = configurarCompra(datos?.requisitos ?? {});
    } catch (error) {
      return respuesta.status(400).json({ error: error.message });
    }
    const ejecutar = obtenerProveedor();
    if (!ejecutar) {
      return respuesta.status(503).json({ error: "Gemma en vivo aún no está configurado para esta demo. Puedes usar los datos estructurados." });
    }
    const mantenerConexion = peticion.headers["x-espera-gemma"] === "1";
    let pulso;
    if (mantenerConexion) {
      respuesta.setHeader("Content-Type", "application/json; charset=utf-8");
      respuesta.setHeader("Cache-Control", "no-store, no-transform");
      // El JSON permite espacios antes del objeto final.
      const enviarPulso = () => {
        if (!respuesta.destroyed) respuesta.write(" ".repeat(2048) + "\n");
      };
      enviarPulso();
      pulso = setInterval(enviarPulso, 10_000);
    }
    const enviar = (estado, datos) => {
      if (!mantenerConexion) return respuesta.status(estado).json(datos);
      if (!respuesta.destroyed) return respuesta.end(JSON.stringify(datos));
    };
    try {
      const inferir = async (solicitud) => {
        const disponible = await reservar().catch(() => { throw new ErrorDeCupo(false); });
        if (!disponible) throw new ErrorDeCupo(true);
        return ejecutar(solicitud);
      };
      const { entrada, resultado, captura } = await analizarConIA(texto, configuracion, inferir, fuente);
      return enviar(200, {
        entrada, resultado, texto,
        extraccion: captura.extraccion.datos,
        redaccion: captura.redaccion?.datos ?? null,
      });
    } catch (error) {
      if (error instanceof ErrorDeCupo) return enviar(error.estado, { error: error.message });
      return enviar(502, { error: "Gemma no entregó una extracción verificable. Revisa el formato o prueba datos estructurados." });
    } finally {
      clearInterval(pulso);
    }
  };
}

export default crearProcesador({
  obtenerProveedor() {
    const { RUNPOD_ENDPOINT_ID: endpoint, RUNPOD_API_KEY: clave, BLOB_STORE_ID, BLOB_READ_WRITE_TOKEN } = process.env;
    if (!/^[a-z0-9]{8,32}$/.test(endpoint ?? "") || !clave || !(BLOB_STORE_ID || BLOB_READ_WRITE_TOKEN)) return null;
    const extraer = crearProveedorRunpod({ endpoint, clave, esperaMs: 210_000 });
    const redactar = crearProveedorRunpod({ endpoint, clave, esperaMs: 40_000 });
    return (solicitud) => solicitud.nombre === "extraccion_cotizaciones" ? extraer(solicitud) : redactar(solicitud);
  },
  reservar: reservarConsulta,
});
