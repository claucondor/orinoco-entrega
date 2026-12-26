import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { reproducirCaptura } from "../src/ia/flujo.mjs";
import { separarOfertas, validarExtraccion } from "../src/ia/validacion.mjs";

const leer = (ruta) => readFile(new URL(`../${ruta}`, import.meta.url), "utf8");
const [plantilla, estilos, motor, simulacion, entradaWeb, interfaz, orinoco, variantes] = await Promise.all([
  leer("web/plantilla.html"), leer("web/estilos.css"), leer("src/motor.mjs"), leer("src/simulacion.mjs"), leer("src/entrada-web.mjs"), leer("web/interfaz.mjs"),
  leer("ejemplos/orinoco.json"), leer("ejemplos/variantes.json"),
]);
const caso = JSON.parse(orinoco);
const incluir = (dato) => JSON.stringify(dato).replaceAll("<", "\\u003c");
const ejemplos = incluir({ orinoco: caso, variantes: JSON.parse(variantes) });
let corrida = null;
try {
  const guardada = JSON.parse(await leer("ejemplos/captura-gemma.json"));
  const archivo = "enunciado.txt";
  const { ofertas } = validarExtraccion(separarOfertas(guardada.texto, archivo), guardada.extraccion.datos);
  corrida = {
    texto: guardada.texto, extraccion: guardada.extraccion.datos, redaccion: guardada.redaccion?.datos ?? null,
    entrada: { solicitud: caso.solicitud, cambiosAUSD: caso.cambiosAUSD, ofertas },
    resultado: reproducirCaptura(guardada.texto, caso, guardada, archivo),
  };
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
const script = `\n${motor}\n${simulacion}\n${entradaWeb}\n${interfaz}\niniciarPagina({ crearCasoSimulado, configurarCompra, evaluar, leerCaso, referencia, textoConsulta, textoPotencia, MAX_BYTES }, ${ejemplos}, ${incluir(corrida)});\n`;
const hash = createHash("sha256").update(script).digest("base64");
const html = plantilla.replace("__HASH__", hash).replace("__CSS__", () => estilos).replace("__SCRIPT__", () => script);
const destino = new URL("../demo.html", import.meta.url);
if (process.argv.includes("--check")) {
  if (html !== await readFile(destino, "utf8")) throw new Error("Regenera demo.html con node scripts/demo.mjs.");
} else {
  await writeFile(destino, html, "utf8");
}
