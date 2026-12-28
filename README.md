# Comparación de cotizaciones · Ejercicio Orinoco

Demo de compras que compara ofertas para un generador de al menos **1.200 kW COP**. Produce una recomendación provisional, una bitácora con referencias y borradores de consulta para los proveedores.

[Demo interactiva](https://orinoco-cotizaciones.vercel.app/) · [Decisiones técnicas](DECISIONES.md) · [Caso ficticio](ejemplos/enunciado.txt)

## Demo breve

1. Abre la demo y pulsa **Procesar cotizaciones**. A queda recomendada. B declara **1.500 kVA PRP**, C equivale a **USD 187.000** y A2 es una copia de A.
2. Pulsa **Probar aclaración de B**, usa la respuesta ficticia y vuelve a evaluar. B pasa a ser comparable y cambia la recomendación.
3. Pulsa una referencia en la tabla para ver la cita y su decisión. Los borradores se pueden abrir en **Consultas al proveedor**.

Los requisitos son editables. **Ejemplo JSON con reglas** permite revisar los casos incluidos. **Texto con Gemma** usa RunPod al enviar texto nuevo, sujeto al cupo de la demo. Usa el CLI para verificar JSON externo con sus documentos originales. Utiliza únicamente datos ficticios.

## Ejecutar y verificar

Con Node.js 24, desde la raíz del repositorio.

```sh
npm ci
node scripts/gemma.mjs --reproducir
npm test
node scripts/evals.mjs
```

El CLI de la entrega del 26 se reproduce en el commit `841fbd1` con `node cli.mjs ejemplos/orinoco.json salida/base`. Abre [demo.html](demo.html) para revisar los ejemplos. `npm run build` regenera la página a partir del motor y la interfaz.

**Reproducción local.** `--reproducir` vuelve a validar una respuesta guardada de Gemma y genera el informe en tu equipo, sin credenciales ni inferencia nueva. Para procesar texto nuevo, la integración incluida usa RunPod. El flujo recibe un proveedor de inferencia intercambiable, por lo que se puede añadir un adaptador para un modelo alojado localmente.

## Revisión con un extractor externo

Con Node.js 24 puedes reproducir el caso J/K desde la raíz del repositorio sin instalar dependencias ni usar credenciales.

```sh
node cli.mjs --compras ejemplos/revision-externa/compras.json --original cotizacion-j.txt=ejemplos/revision-externa/cotizacion-j.txt --original cotizacion-k.txt=ejemplos/revision-externa/cotizacion-k.txt ejemplos/revision-externa/extraccion.json salida/jk
node --test test/importacion.test.mjs
```

El CLI genera `reporte.md`, `decisiones.json` y `consulta-proveedores.txt`. J queda con precio pendiente porque el JSON trae USD 206.400 y su original cita USD 226.400. El informe conserva ambos valores. K aparece como la única oferta comparable con precio verificado, de USD 245.000, mientras la recomendación del lote sigue pendiente. La diferencia genera una tarea para Compras.

`--compras` aporta la solicitud y las tasas. Cada `--original <id>=<ruta>` aporta un archivo de texto independiente. El JSON de extracción contiene `documentos` con `id` y `sha256`, y `ofertas` con valores y `fuente` o `fuentesCampos`. Cada referencia indica `documento`, `linea` y `texto`. Un archivo puede contener varias ofertas identificadas por cabeceras como `J:`. El identificador que declara la extracción nunca se usa para resolver rutas de entrada.

La verificación usa SHA-256 sobre los bytes recibidos y coteja las citas dentro de cada oferta. Usa la gramática de texto del ejercicio, con precios en USD o EUR. Ofertas repartidas entre anexos, PDFs, tablas y autenticación del proveedor requieren otros controles.

## Cómo funciona

```mermaid
flowchart TD
    Solicitud["Requisitos y tasa de cambio"] --> Reglas
    Texto["Cotizaciones en texto"] --> Gemma["Gemma propone citas"]
    Gemma --> Citas["Verificación de citas y campos"]
    JSON["JSON externo y documentos originales"] --> Citas
    Citas --> Reglas["Reglas de compra y comparación"]
    Reglas --> Informe["Reporte y registro de decisiones"]
    Reglas --> Borrador["Borradores de consulta para revisión"]
```

Las reglas detectan duplicados y faltantes, y comparan la potencia en la unidad y el régimen exigidos. También seleccionan las preguntas de aclaración. Gemma puede elegir frases de un conjunto permitido para el borrador. La adjudicación y el envío quedan a cargo de Compras.

La suite contiene **55 casos**, con 51 pruebas controladas y 4 capturas reales. `node scripts/evals.mjs --caso 55 --json` muestra una corrida con una instrucción del proveedor, un precio provisional y una corrección de potencia. Cada hallazgo permite revisar su fuente.

La revisión final partió de una base funcional con datos estructurados y Gemma. La rama principal conserva las versiones de esa revisión. [Historial de la revisión](https://github.com/claucondor/orinoco-entrega/commits/main/)
