import { BlobPreconditionFailedError, get, put } from "@vercel/blob";

const archivo = "orinoco/cuota.json";
const limite = 10;

const blob = {
  async leer() {
    const objeto = await get(archivo, { access: "private", useCache: false, abortSignal: AbortSignal.timeout(2500) });
    if (!objeto) return null;
    if (objeto.statusCode !== 200 || !objeto.blob.etag) throw new Error("El cupo no está disponible.");
    const { usos } = await new Response(objeto.stream).json();
    if (!Number.isSafeInteger(usos) || usos < 0 || usos > limite) throw new Error("El cupo es inválido.");
    return { usos, etag: objeto.blob.etag };
  },
  async guardar(usos, anterior) {
    try {
      await put(archivo, JSON.stringify({ usos }), {
        access: "private", contentType: "application/json",
        ...(anterior ? { ifMatch: anterior.etag } : { allowOverwrite: false }),
        abortSignal: AbortSignal.timeout(2500),
      });
      return true;
    } catch (error) {
      if (error instanceof BlobPreconditionFailedError || (!anterior && await blob.leer())) return false;
      throw error;
    }
  },
};

export async function reservarConsulta(almacen = blob) {
  const hasta = Date.now() + 8000;
  for (let intento = 0; intento < 12 && Date.now() < hasta; intento++) {
    const anterior = await almacen.leer();
    const usos = anterior?.usos ?? 0;
    if (usos >= limite) return false;
    if (await almacen.guardar(usos + 1, anterior)) return true;
  }
  throw new Error("El cupo está ocupado.");
}
