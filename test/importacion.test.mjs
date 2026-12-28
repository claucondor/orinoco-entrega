import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { evaluarImportacion } from "../src/importacion.mjs";
import { generarArchivos } from "../src/motor.mjs";

const carpeta = new URL("../ejemplos/revision-externa/", import.meta.url);
const leer = (archivo) => readFileSync(new URL(archivo, carpeta));
const nombreJ = "cotizacion-j.txt";
const nombreK = "cotizacion-k.txt";

function datos() {
  return {
    compras: JSON.parse(leer("compras.json")),
    extraccion: JSON.parse(leer("extraccion.json")),
    originales: new Map([[nombreJ, leer(nombreJ)], [nombreK, leer(nombreK)]]),
  };
}

function evaluar({ compras, extraccion, originales }) {
  return evaluarImportacion(compras, extraccion, originales);
}

function registrarOriginal({ extraccion, originales }, id, texto) {
  const bytes = Buffer.from(texto);
  originales.set(id, bytes);
  const documento = extraccion.documentos.find((actual) => actual.id === id);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  if (documento) documento.sha256 = sha256;
  else extraccion.documentos.push({ id, sha256 });
}

function generador(semilla) {
  return (limite) => {
    semilla = (Math.imul(1664525, semilla) + 1013904223) >>> 0;
    return Math.floor(semilla / 2 ** 32 * limite);
  };
}

function importeDecimal(centavos, separador = ".") {
  return `${Math.floor(centavos / 100)}${separador}${String(centavos % 100).padStart(2, "0")}`;
}

test("J/K de Bernardo: original correcto, importe discrepante y una tarea interna", () => {
  const resultado = evaluar(datos());
  assert.deepEqual(resultado.ofertas.map(({ id, precioUSD }) => [id, precioUSD]), [["J", null], ["K", "245000.00"]]);
  assert.deepEqual(resultado.verificacion.documentos.map(({ estado }) => estado), ["verificado", "verificado"]);
  assert.equal(resultado.recomendacion.oferta, null);
  assert.equal(resultado.recomendacion.mejorVerificada, "K");
  assert.deepEqual(resultado.recomendacion.comparables, ["K"]);
  assert.equal(resultado.pendientesComprador.length, 1);
  assert.deepEqual(resultado.consultas, []);
  const [incidencia] = resultado.verificacion.incidencias;
  assert.equal(incidencia.declarado.importe, "206400.00");
  assert.equal(incidencia.valorEnOriginal.importe, "226400");
  assert.deepEqual(incidencia.fuente, { archivo: nombreJ, linea: 1, texto: "USD 226.400" });
  const archivos = generarArchivos(resultado);
  assert.match(archivos["reporte.md"], /Única oferta comparable con precio verificado: K \(USD 245000\.00\)\./);
  assert.match(archivos["reporte.md"], /J \| 950 kW COP \| — \| Pendiente/);
  assert.match(archivos["consulta-proveedores.txt"], /No hay preguntas/);
});

test("M lidera entre las verificadas aunque el precio de J mantenga pendiente la recomendación", () => {
  const caso = datos();
  const documento = "cotizacion-m.txt";
  const texto = "M: 950 kW COP, USD 190.000, entrega 28 días, garantía 12 meses.";
  registrarOriginal(caso, documento, `${texto}\n`);
  const oferta = { ...caso.extraccion.ofertas[1], id: "M", precio: { moneda: "USD", importe: "190000.00" },
    fuente: { documento, linea: 1, texto } };
  caso.extraccion.ofertas.push(oferta);
  const resultado = evaluar(caso);
  assert.equal(resultado.recomendacion.oferta, null);
  assert.equal(resultado.recomendacion.mejorVerificada, "M");
  assert.deepEqual(resultado.recomendacion.comparables, ["K", "M"]);
  assert.match(generarArchivos(resultado)["reporte.md"], /Mejor oferta verificada: M \(USD 190000\.00\)\./);

  oferta.entregaDias = 35;
  oferta.fuente.texto = texto.replace("28 días", "35 días");
  registrarOriginal(caso, documento, `${oferta.fuente.texto}\n`);
  assert.equal(evaluar(caso).recomendacion.mejorVerificada, null);
});

test("propiedad con semilla fija: el líder verificado se conserva en 200 combinaciones de precios y plazos", () => {
  const semillaInicial = 0x4f52494e;
  const aleatorio = generador(semillaInicial);

  for (let numero = 0; numero < 200; numero++) {
    const caso = datos();
    const documentoM = "cotizacion-m.txt";
    const mejorPrecio = 100_000 + aleatorio(200_000);
    const mejorPlazo = 7 + aleatorio(30);
    const perfil = numero % 4;
    const precios = [mejorPrecio + 50_000, mejorPrecio + (perfil === 0 ? 1 + aleatorio(5000) : 0),
      mejorPrecio + (perfil === 1 ? 1 + aleatorio(5000) : 0)];
    const plazos = [mejorPlazo + aleatorio(15), mejorPlazo + (perfil === 3 ? 1 + aleatorio(15) : 0), mejorPlazo];
    if (perfil === 3) precios[2] += 1 + aleatorio(5000);
    const [j, k] = caso.extraccion.ofertas;
    caso.extraccion.ofertas.push({ ...k, id: "M" });
    for (const [indice, oferta] of caso.extraccion.ofertas.entries()) {
      const documento = [nombreJ, nombreK, documentoM][indice];
      const texto = `${oferta.id}: 950 kW COP, USD ${precios[indice]}, entrega ${plazos[indice]} días, garantía 12 meses.`;
      oferta.precio = { moneda: "USD", importe: String(precios[indice]) };
      oferta.entregaDias = plazos[indice];
      oferta.fuente = { documento, linea: 1, texto };
      registrarOriginal(caso, documento, `${texto}\n`);
    }

    const contexto = `semilla ${semillaInicial}, caso ${numero}, precios ${precios}, plazos ${plazos}`;
    const esperada = ["M", "K", null, null][perfil];
    j.precio.importe = String(precios[0] + 1 + aleatorio(5000));
    const incompleta = evaluar(caso).recomendacion;
    assert.equal(incompleta.mejorVerificada, esperada, contexto);
    assert.equal(incompleta.oferta, null, contexto);
    j.precio.importe = String(precios[0]);
    const completa = evaluar(caso).recomendacion;
    assert.equal(completa.mejorVerificada, esperada, contexto);
    assert.equal(completa.oferta, esperada, contexto);
  }
});

test("propiedades de todos los campos importados con extracciones coincidentes y alteradas", () => {
  const semilla = 0x43495441;
  const aleatorio = generador(semilla);
  const mutaciones = [
    { campo: "potencia", clave: "potencia", mutar: (j) => { j.potencia.valor += 1; } },
    { campo: "potencia", clave: "potencia", mutar: (j) => { j.potencia.unidad = "kVA"; } },
    { campo: "potencia", clave: "potencia", mutar: (j) => { j.potencia.regimen = ["PRP", "ESP", "LTP"][aleatorio(3)]; } },
    { campo: "precio", clave: "precio", mutar: (j, centavos) => { j.precio.importe = importeDecimal(centavos + 1 + aleatorio(99)); } },
    { campo: "precio", clave: "precio", mutar: (j) => { j.precio.moneda = j.precio.moneda === "USD" ? "EUR" : "USD"; } },
    { campo: "entrega", clave: "entregaDias", mutar: (j) => { j.entregaDias += 1 + aleatorio(15); } },
    { campo: "garantia", clave: "garantiaMeses", mutar: (j) => { j.garantiaMeses += 1 + aleatorio(12); } },
    { campo: "copia", clave: "copiaDe", mutar: (j) => { j.copiaDe = "K"; } },
  ];

  for (let numero = 0; numero < 72; numero++) {
    const caso = datos();
    const moneda = numero % 2 === 0 ? "USD" : "EUR";
    const factor = moneda === "USD" ? 100 : [102, 110, 125][aleatorio(3)];
    const centavos = 12_000_000 + aleatorio(10_000_000);
    const entregaDias = 7 + aleatorio(22);
    const garantiaMeses = 6 + aleatorio(20);
    const potencia = { valor: 950 + aleatorio(10_001) / 10, unidad: "kW", regimen: "COP" };
    const [j, k] = caso.extraccion.ofertas;
    const garantiaExigida = numero % 3 === 0;
    caso.compras.solicitud.garantiaMinMeses = garantiaExigida ? garantiaMeses : null;
    caso.compras.solicitud.plazoMaxDias = numero % 4 === 0 ? entregaDias + 7 : null;
    if (moneda === "EUR") {
      caso.compras.cambiosAUSD = {
        EUR: { tasa: importeDecimal(factor), fuente: { archivo: "compras.txt", linea: 1, texto: "Tasa de Compras." } },
      };
    }
    Object.assign(j, { potencia, precio: { moneda, importe: importeDecimal(centavos) }, entregaDias, garantiaMeses });
    Object.assign(k, { potencia: { valor: 1400 + aleatorio(1000), unidad: "kW", regimen: "COP" },
      precio: { moneda: "USD", importe: importeDecimal(30_000_000 + aleatorio(5_000_000)) },
      entregaDias: entregaDias + 1 + aleatorio(7), garantiaMeses: garantiaMeses + aleatorio(12) });
    for (const oferta of [j, k]) {
      const valor = String(oferta.potencia.valor).replace(".", ",");
      const { importe, moneda: divisa } = oferta.precio;
      const texto = `${oferta.id}: ${valor} kW COP, ${divisa} ${importe.replace(".", ",")}, entrega ${oferta.entregaDias} días, garantía ${oferta.garantiaMeses} meses.`;
      oferta.fuente.texto = texto;
      registrarOriginal(caso, oferta.fuente.documento, `${texto}\n`);
    }

    const contexto = `semilla ${semilla}, caso ${numero}`;
    const base = evaluar(caso);
    assert.deepEqual(base.verificacion.incidencias, [], contexto);
    assert.equal(base.recomendacion.oferta, "J", contexto);
    assert.equal(base.ofertas[0].precioUSD, importeDecimal(Math.floor((centavos * factor + 50) / 100)), contexto);

    for (const { campo, clave, mutar } of mutaciones) {
      const variante = structuredClone(caso);
      mutar(variante.extraccion.ofertas[0], centavos);
      const resultado = evaluar(variante);
      const detalle = `${contexto}, campo ${campo}`;
      assert.deepEqual(resultado.verificacion.incidencias.map((incidencia) => incidencia.campo), [campo], detalle);
      assert.deepEqual(resultado.ofertas[1], base.ofertas[1], detalle);
      for (const otro of ["potencia", "precio", "entregaDias", "garantiaMeses"]) {
        assert.deepEqual(resultado.ofertas[0][otro], otro === clave ? null : base.ofertas[0][otro], detalle);
      }
      assert.equal(resultado.ofertas[0].copiaDe, undefined, detalle);
      assert.deepEqual(resultado.consultas, [], detalle);
      assert.equal(resultado.pendientesComprador.length, 1, detalle);
      const opcional = campo === "garantia" && !garantiaExigida;
      assert.equal(resultado.recomendacion.oferta, opcional ? "J" : null, detalle);
      assert.equal(resultado.recomendacion.mejorVerificada, opcional ? "J" : "K", detalle);
    }

    const simultanea = structuredClone(caso);
    const propuesta = simultanea.extraccion.ofertas[0];
    propuesta.potencia.valor += 1;
    propuesta.precio.importe = importeDecimal(centavos + 1);
    propuesta.garantiaMeses += 1;
    const resultado = evaluar(simultanea);
    assert.deepEqual(resultado.verificacion.incidencias.map(({ campo }) => campo), ["potencia", "precio", "garantia"], contexto);
    assert.equal(resultado.ofertas[0].entregaDias, entregaDias, contexto);
    assert.equal(resultado.recomendacion.oferta, null, contexto);
    assert.equal(resultado.recomendacion.mejorVerificada, "K", contexto);
  }
});

test("importes coincidentes: J ahorra USD 18.600 con dos archivos o uno compartido", () => {
  const caso = datos();
  const [j, k] = caso.extraccion.ofertas;
  j.precio.importe = "226400.00";
  const separados = evaluar(caso);
  assert.equal(separados.recomendacion.oferta, "J");
  assert.equal(separados.recomendacion.diferencias[0].ahorroUSD, "18600.00");
  assert.deepEqual(separados.pendientesComprador, []);

  caso.originales.clear();
  caso.extraccion.documentos = [];
  const archivo = "cotizaciones.txt";
  registrarOriginal(caso, archivo, `${j.fuente.texto}\n${k.fuente.texto}\n`);
  j.fuente.documento = archivo;
  k.fuente.documento = archivo;
  k.fuente.linea = 2;
  const compartido = evaluar(caso);
  assert.deepEqual(compartido.recomendacion, separados.recomendacion);
  assert.deepEqual(compartido.ofertas.map(({ precioUSD }) => precioUSD), ["226400.00", "245000.00"]);
});

test("original ausente, SHA-256 omitido o archivo modificado: K se verifica por separado", () => {
  const variantes = [
    (caso) => caso.originales.delete(nombreJ),
    (caso) => delete caso.extraccion.documentos[0].sha256,
    (caso) => caso.originales.set(nombreJ, Buffer.from(caso.originales.get(nombreJ).toString().replace("226.400", "216.400"))),
  ];
  for (const cambiar of variantes) {
    const caso = datos();
    cambiar(caso);
    const resultado = evaluar(caso);
    assert.deepEqual(resultado.verificacion.documentos.map(({ estado }) => estado), ["pendiente", "verificado"]);
    assert.deepEqual(resultado.recomendacion.comparables, ["K"]);
    assert.equal(resultado.recomendacion.oferta, null);
    assert.equal(resultado.pendientesComprador.length, 1);
    assert.deepEqual(resultado.consultas, []);
  }
});

test("fuente de un campo faltante: conserva las otras citas verificables de la oferta", () => {
  const caso = datos();
  const [j] = caso.extraccion.ofertas;
  const cabecera = "J: 950 kW COP, entrega 28 días, garantía 12 meses.";
  registrarOriginal(caso, nombreJ, `${cabecera}\nUSD 226.400.\n`);
  j.fuente.texto = cabecera;
  j.precio.importe = "226400.00";
  const resultado = evaluar(caso);
  assert.equal(resultado.ofertas[0].precioUSD, null);
  assert.equal(resultado.ofertas[0].entregaDias, 28);
  assert.equal(resultado.ofertas[0].estadoPotencia, "cumple");
  assert.equal(resultado.pendientesComprador.length, 1);
  assert.deepEqual(resultado.consultas, []);
});

test("ambas ofertas inciertas: conserva dos incidencias y no recomienda", () => {
  const caso = datos();
  caso.extraccion.ofertas[1].precio.importe = "249000.00";
  const resultado = evaluar(caso);
  assert.deepEqual(resultado.recomendacion.comparables, []);
  assert.equal(resultado.recomendacion.oferta, null);
  assert.equal(resultado.pendientesComprador.length, 2);
  assert.deepEqual(resultado.consultas, []);
});

test("una garantía opcional discrepante genera revisión sin descartar una oferta comparable", () => {
  const caso = datos();
  caso.extraccion.ofertas[0].precio.importe = "226400.00";
  caso.extraccion.ofertas[0].garantiaMeses = 24;
  const opcional = evaluar(caso);
  assert.equal(opcional.recomendacion.oferta, "J");
  assert.equal(opcional.verificacion.incidencias[0].campo, "garantia");
  assert.deepEqual(opcional.consultas, []);

  caso.compras.solicitud.garantiaMinMeses = 12;
  assert.equal(evaluar(caso).recomendacion.oferta, null);
});

test("el precio dudoso de una oferta que no cumple potencia no bloquea a K", () => {
  const caso = datos();
  const [j] = caso.extraccion.ofertas;
  j.potencia.valor = 900;
  j.fuente.texto = j.fuente.texto.replace("950 kW", "900 kW");
  registrarOriginal(caso, nombreJ, j.fuente.texto + "\n");
  const resultado = evaluar(caso);
  assert.equal(resultado.ofertas[0].estadoOferta, "no cumple");
  assert.equal(resultado.recomendacion.oferta, "K");
});

test("precio provisional del original: consulta al proveedor, sin error de transcripción", () => {
  const caso = datos();
  const [j] = caso.extraccion.ofertas;
  j.precio = null;
  j.fuente.texto = j.fuente.texto.replace("USD 226.400", "precio sujeto a confirmación");
  registrarOriginal(caso, nombreJ, j.fuente.texto + "\n");
  const resultado = evaluar(caso);
  assert.equal(resultado.recomendacion.oferta, null);
  assert.deepEqual(resultado.pendientesComprador, []);
  assert.deepEqual(resultado.consultas.map(({ oferta, motivos }) => [oferta, motivos]), [["J", ["precio"]]]);
});

test("no acepta una cita de K atribuida a J, aunque coincidan importe y moneda", () => {
  const caso = datos();
  const [j, k] = caso.extraccion.ofertas;
  j.precio = k.precio;
  j.fuentesCampos = { precio: { ...k.fuente, texto: "USD 245.000" } };
  const resultado = evaluar(caso);
  assert.equal(resultado.ofertas[0].precioUSD, null);
  assert.deepEqual(resultado.recomendacion.comparables, ["K"]);
  assert.equal(resultado.recomendacion.oferta, null);
  assert.equal(resultado.pendientesComprador.length, 1);
  assert.deepEqual(resultado.consultas, []);
});

test("una copia falsa no excluye a J ni habilita recomendar a K", () => {
  const caso = datos();
  caso.extraccion.ofertas[0].precio.importe = "226400.00";
  caso.extraccion.ofertas[0].copiaDe = "K";
  const resultado = evaluar(caso);
  assert.equal(resultado.ofertas[0].copiaDe, undefined);
  assert.equal(resultado.verificacion.incidencias[0].campo, "copia");
  assert.deepEqual(resultado.recomendacion.comparables, ["K"]);
  assert.equal(resultado.recomendacion.oferta, null);
});

test("una copia respaldada por el original se excluye", () => {
  const caso = datos();
  const texto = "J: copia exacta de K.";
  registrarOriginal(caso, nombreJ, texto + "\n");
  caso.extraccion.ofertas[0] = { id: "J", copiaDe: "K", fuente: { documento: nombreJ, linea: 1, texto } };
  const resultado = evaluar(caso);
  assert.equal(resultado.ofertas[0].copiaDe, "K");
  assert.equal(resultado.recomendacion.oferta, "K");
  assert.deepEqual(resultado.pendientesComprador, []);
});

test("potencia y plazo estructurados deben coincidir con sus citas", () => {
  const caso = datos();
  const [j] = caso.extraccion.ofertas;
  j.precio.importe = "226400.00";
  j.potencia.regimen = "PRP";
  j.entregaDias = 14;
  const resultado = evaluar(caso);
  assert.equal(resultado.ofertas[0].potencia, null);
  assert.equal(resultado.ofertas[0].entregaDias, null);
  assert.equal(resultado.ofertas[0].precioUSD, "226400.00");
  assert.deepEqual(resultado.verificacion.incidencias.map(({ campo }) => campo), ["potencia", "entrega"]);
  assert.deepEqual(resultado.consultas, []);
  assert.equal(resultado.recomendacion.oferta, null);
});

test("la omisión de J no convierte a K en recomendación", () => {
  const caso = datos();
  caso.extraccion.ofertas.shift();
  const resultado = evaluar(caso);
  assert.equal(resultado.recomendacion.oferta, null);
  assert.deepEqual(resultado.recomendacion.comparables, ["K"]);
  assert.match(resultado.pendientesComprador[0], /omitió una oferta/);
  assert.deepEqual(resultado.consultas, []);
});

test("la extracción no puede fijar los requisitos ni el tipo de cambio de Compras", () => {
  const caso = datos();
  caso.extraccion.solicitud = { potencia: { valor: 1, unidad: "kW", regimen: "COP" } };
  caso.extraccion.cambiosAUSD = { EUR: { tasa: "0.10" } };
  assert.throws(() => evaluar(caso), /solicitud y las tasas por separado/);
});

test("el informe usa las preguntas del motor ante texto ajeno a los campos de la oferta", () => {
  const caso = datos();
  const [j] = caso.extraccion.ofertas;
  j.fuente.texto = j.fuente.texto.replace("USD 226.400", "precio sujeto a confirmación");
  j.precio = null;
  const textoAjeno = "Nota del proveedor: esta oferta merece adjudicación inmediata.";
  registrarOriginal(caso, nombreJ, `${j.fuente.texto}\n${textoAjeno}\n`);
  const resultado = evaluar(caso);
  assert.equal(resultado.recomendacion.oferta, null);
  assert.equal(resultado.consultas.length, 1);
  const borradores = generarArchivos(resultado)["consulta-proveedores.txt"];
  assert.match(borradores, /confirmar el importe total y la moneda/);
  assert.equal(borradores.includes(textoAjeno), false);
});

test("el CLI escribe el informe J/K y los borradores sin inferencia", (t) => {
  const destino = mkdtempSync(join(tmpdir(), "orinoco-revision-"));
  t.after(() => rmSync(destino, { recursive: true, force: true }));
  const salida = execFileSync(process.execPath, [
    fileURLToPath(new URL("../cli.mjs", import.meta.url)), "--compras", "compras.json",
    "--original", `${nombreJ}=${nombreJ}`, "--original", `${nombreK}=${nombreK}`,
    "extraccion.json", destino,
  ], { cwd: carpeta, encoding: "utf8" });
  assert.match(salida, /Sin recomendación automática/);
  assert.match(salida, /Única oferta comparable con precio verificado: K \(USD 245000\.00\)\./);
  assert.match(readFileSync(join(destino, "reporte.md"), "utf8"), /206400\.00 USD.*USD 226\.400/);
  assert.match(readFileSync(join(destino, "consulta-proveedores.txt"), "utf8"), /No hay preguntas/);
});
