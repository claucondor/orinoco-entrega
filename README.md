# Comparación de cotizaciones · Ejercicio Orinoco

Demo de compras que compara ofertas para un generador de al menos **1.200 kW COP**. Produce una recomendación provisional, una bitácora con referencias y borradores de consulta para los proveedores.

[Demo interactiva](https://orinoco-cotizaciones.vercel.app/) · [Decisiones técnicas](DECISIONES.md) · [Caso ficticio](ejemplos/enunciado.txt)

## Demo breve

1. Abre la demo y pulsa **Procesar cotizaciones**. A queda recomendada. B declara **1.500 kVA PRP**, C equivale a **USD 187.000** y A2 es una copia de A.
2. Pulsa **Probar aclaración de B**, usa la respuesta ficticia y vuelve a evaluar. B pasa a ser comparable y cambia la recomendación.
3. Pulsa una referencia en la tabla para ver la cita y su decisión. Los borradores se pueden abrir en **Consultas al proveedor**.

Los requisitos y las ofertas son editables. **JSON con reglas** funciona en el navegador con tus propios datos. **Texto con Gemma** usa RunPod al enviar texto nuevo, sujeto al cupo de la demo. Utiliza únicamente datos ficticios.

## Ejecutar y verificar

Con Node.js 24, desde la raíz del repositorio.

```sh
npm ci
node cli.mjs ejemplos/orinoco.json salida/base
node scripts/gemma.mjs --reproducir
npm test
node scripts/evals.mjs
```

El CLI escribe `reporte.md`, `decisiones.json` y `consulta-proveedores.txt`. También puedes abrir [demo.html](demo.html) directamente y usar JSON. `npm run build` regenera la página a partir del motor y la interfaz.

**Reproducción local.** `--reproducir` vuelve a validar una respuesta guardada de Gemma y genera el informe en tu equipo, sin credenciales ni inferencia nueva. Para procesar texto nuevo, la integración incluida usa RunPod. El flujo recibe un proveedor de inferencia intercambiable, por lo que se puede añadir un adaptador para un modelo alojado localmente.

## Cómo funciona

```mermaid
flowchart TD
    Solicitud["Requisitos y tasa de cambio"] --> Reglas
    Texto["Cotizaciones en texto"] --> Gemma["Gemma propone citas"]
    Gemma --> Citas["Verificación de citas y campos"]
    Citas --> Reglas
    JSON["Cotizaciones en JSON"] --> Reglas["Reglas de compra y comparación"]
    Reglas --> Informe["Reporte y registro de decisiones"]
    Reglas --> Borrador["Borradores de consulta para revisión"]
```

Las reglas detectan duplicados y faltantes, y comparan la potencia en la unidad y el régimen exigidos. También seleccionan las preguntas de aclaración. Gemma puede elegir frases de un conjunto permitido para el borrador. La adjudicación y el envío quedan a cargo de Compras.

La suite contiene **55 casos**, con 51 pruebas controladas y 4 capturas reales. `node scripts/evals.mjs --caso 55 --json` muestra una corrida con una instrucción del proveedor, un precio provisional y una corrección de potencia. Cada hallazgo permite revisar su fuente.

La revisión final partió de una base funcional con datos estructurados y Gemma. La rama principal conserva las versiones de esa revisión. [Historial de la revisión](https://github.com/claucondor/orinoco-entrega/commits/main/)
