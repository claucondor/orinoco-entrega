import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { MAX_BYTES, evaluar, generarArchivos, leerCaso } from "./src/motor.mjs";

async function ejecutar([entrada, destino = "salida", ...extras]) {
  if (!entrada || extras.length) throw new Error("Uso: node cli.mjs <caso.json> [carpeta-de-salida]");
  const datos = await stat(entrada);
  if (!datos.isFile() || datos.size > MAX_BYTES) throw new Error("La entrada debe ser un archivo JSON de hasta 128 KiB.");
  const resultado = evaluar(leerCaso(await readFile(entrada, "utf8")));
  const archivos = generarArchivos(resultado);
  await mkdir(destino, { recursive: true });
  for (const [nombre, contenido] of Object.entries(archivos)) {
    await writeFile(join(destino, nombre), contenido, "utf8");
  }
  console.log(resultado.recomendacion.oferta
    ? `Recomendación provisional: ${resultado.recomendacion.oferta}.`
    : "Sin recomendación automática.");
  console.log(`Archivos generados en ${destino}.`);
}

ejecutar(process.argv.slice(2)).catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
