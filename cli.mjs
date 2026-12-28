import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { evaluarImportacion } from "./src/importacion.mjs";
import { MAX_BYTES, generarArchivos, leerCaso } from "./src/motor.mjs";

async function leerArchivo(ruta) {
  const datos = await stat(ruta);
  if (!datos.isFile() || datos.size > MAX_BYTES) throw new Error("Usa archivos de entrada de hasta 128 KiB.");
  return readFile(ruta);
}

async function ejecutar(args) {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: {
    compras: { type: "string" }, original: { type: "string", multiple: true, default: [] },
  } });
  const [entrada, destino = "salida", ...extras] = positionals;
  if (!values.compras || !entrada || extras.length) {
    throw new Error("Uso: node cli.mjs --compras <compras.json> [--original <id>=<archivo.txt>] <extraccion.json> [salida]");
  }
  const originales = new Map();
  for (const opcion of values.original) {
    const separador = opcion.indexOf("=");
    const id = opcion.slice(0, separador);
    const ruta = opcion.slice(separador + 1);
    if (separador < 1 || !ruta || originales.has(id)) throw new Error("Cada original requiere un argumento <id>=<archivo.txt> distinto.");
    originales.set(id, await leerArchivo(ruta));
  }
  const compras = leerCaso((await leerArchivo(values.compras)).toString("utf8"));
  const extraccion = leerCaso((await leerArchivo(entrada)).toString("utf8"));
  const resultado = evaluarImportacion(compras, extraccion, originales);
  const archivos = generarArchivos(resultado);
  await mkdir(destino, { recursive: true });
  for (const [nombre, contenido] of Object.entries(archivos)) {
    await writeFile(join(destino, nombre), contenido, "utf8");
  }
  console.log(resultado.recomendacion.oferta
    ? `Recomendación provisional: ${resultado.recomendacion.oferta}.`
    : "Sin recomendación automática.");
  if (!resultado.recomendacion.oferta && resultado.recomendacion.mejorVerificada) {
    console.log(`Mejor oferta verificada: ${resultado.recomendacion.mejorVerificada}.`);
  }
  console.log(`Archivos generados en ${destino}.`);
}

ejecutar(process.argv.slice(2)).catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
