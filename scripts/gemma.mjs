import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { generarArchivos, leerCaso } from "../src/motor.mjs";
import { analizarConIA, reproducirCaptura } from "../src/ia/flujo.mjs";
import { crearProveedorRunpod } from "../src/ia/runpod.mjs";

async function ejecutar(argumentos) {
  const reproducir = argumentos[0] === "--reproducir";
  const [origen = "ejemplos/enunciado.txt", configuracion = "ejemplos/orinoco.json", destino = "salida/gemma", ...extras] =
    reproducir ? argumentos.slice(1) : argumentos;
  if (extras.length) throw new Error("Uso: node scripts/gemma.mjs [--reproducir] [cotizaciones.txt] [caso.json] [salida]");
  const entrada = await stat(origen);
  if (!entrada.isFile() || entrada.size > 48_000) throw new Error("Usa un archivo de texto de hasta 48 KB.");
  const texto = await readFile(origen, "utf8");
  const caso = leerCaso(await readFile(configuracion, "utf8"));
  let resultado;
  let captura;
  if (reproducir) {
    captura = JSON.parse(await readFile(new URL("../ejemplos/captura-gemma.json", import.meta.url), "utf8"));
    if (texto !== captura.texto || JSON.stringify(caso.solicitud) !== JSON.stringify(captura.solicitud) ||
      JSON.stringify(caso.cambiosAUSD) !== JSON.stringify(captura.cambiosAUSD)) {
      throw new Error("La captura pertenece al texto y a la solicitud originales del ejemplo.");
    }
    resultado = reproducirCaptura(texto, caso, captura, basename(origen));
  } else {
    const inferir = crearProveedorRunpod({ endpoint: process.env.RUNPOD_ENDPOINT_ID, clave: process.env.RUNPOD_API_KEY });
    ({ resultado, captura } = await analizarConIA(texto, caso, inferir, basename(origen)));
    captura = { texto, solicitud: caso.solicitud, cambiosAUSD: caso.cambiosAUSD, ...captura };
  }
  await mkdir(destino, { recursive: true });
  for (const [nombre, contenido] of Object.entries(generarArchivos(resultado))) {
    await writeFile(join(destino, nombre), contenido, "utf8");
  }
  await writeFile(join(destino, "captura-gemma.json"), JSON.stringify(captura, null, 2) + "\n", "utf8");
  console.log(`Recomendación provisional: ${resultado.recomendacion.oferta ?? "sin recomendación automática"}.`);
  console.log(`Archivos generados en ${destino}.`);
}

ejecutar(process.argv.slice(2)).catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
