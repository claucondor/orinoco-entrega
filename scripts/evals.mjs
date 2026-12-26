import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { ejecutarEvaluaciones, listarEvaluaciones } from "../evals/suite.mjs";

const uso = "Uso: node scripts/evals.mjs [--lista | --caso N] [--json] [--captura archivo.json]";

async function principal() {
  const { values: opciones } = parseArgs({
    options: {
      lista: { type: "boolean" },
      caso: { type: "string" },
      json: { type: "boolean" },
      captura: { type: "string" },
      help: { type: "boolean" },
    },
  });
  if (opciones.help) {
    console.log(uso);
    return;
  }
  if (opciones.lista) {
    if (opciones.caso || opciones.captura) throw new Error("--lista se combina únicamente con --json.");
    const casos = listarEvaluaciones();
    if (opciones.json) console.log(JSON.stringify(casos, null, 2));
    else for (const caso of casos) console.log(`${caso.id} · ${caso.titulo} · ${caso.grupo} · ${caso.origen}`);
    return;
  }

  if (opciones.caso !== undefined && !/^\d{1,2}$/.test(opciones.caso)) throw new Error("Indica un número de caso de --lista.");
  const id = opciones.caso?.padStart(2, "0");
  if (opciones.captura && id && id !== "01") throw new Error("--captura solo sustituye la captura del caso 01.");
  const captura = opciones.captura ? JSON.parse(await readFile(opciones.captura, "utf8")) : undefined;
  const informe = await ejecutarEvaluaciones(captura, { id });
  if (opciones.json) {
    console.log(JSON.stringify(informe, null, 2));
  } else {
    for (const caso of informe.casos) {
      console.log(`${caso.pasa ? "OK" : "FALLO"} · ${caso.id} · ${caso.titulo} · ${caso.origen}`);
      const criterios = id ? caso.criterios : caso.criterios.filter(({ pasa }) => !pasa);
      for (const control of criterios) console.log(`  ${control.pasa ? "OK" : "FALLO"} · ${control.nombre}`);
    }
    console.log(`${informe.aprobados}/${informe.total} escenarios aprobados.`);
    if (informe.metricas) {
      const { citas, decisiones, preguntas } = informe.metricas;
      console.log(`Caso 01 · ${citas.correctas}/${citas.propuestas} citas propuestas correctas · ${citas.verificadas}/${citas.esperadas} citas verificadas.`);
      console.log(`${decisiones.correctas}/${decisiones.esperadas} decisiones correctas · ${preguntas.conservadas}/${preguntas.esperadas} preguntas conservadas.`);
    }
  }
  if (informe.aprobados !== informe.total) process.exitCode = 1;
}

principal().catch((error) => {
  console.error(error.message);
  console.error(uso);
  process.exitCode = 1;
});
