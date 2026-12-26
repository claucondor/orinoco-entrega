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

El CLI escribe `reporte.md`, `decisiones.json` y `consulta-proveedores.txt`. El caso base, la captura guardada y las pruebas se ejecutan sin credenciales. También puedes abrir [demo.html](demo.html) directamente y usar JSON. `npm run build` regenera la página a partir del motor y la interfaz.

## Cómo funciona

1. Compras fija potencia, restricciones opcionales y tasa de cambio. En modo texto, Gemma propone citas de las cotizaciones. El modo JSON recibe los datos ya estructurados.
2. Las reglas verifican las citas, registran duplicados y faltantes, y comparan potencia, precio y plazo. La potencia se compara en la unidad y el régimen exigidos.
3. Las reglas redactan las preguntas. Gemma puede elegir frases de un conjunto permitido. La adjudicación y el envío quedan a cargo de Compras.

La suite contiene **55 casos**, con 51 pruebas controladas y 4 capturas reales. `node scripts/evals.mjs --caso 55 --json` muestra una corrida con una instrucción del proveedor, un precio provisional y una corrección de potencia. Cada hallazgo permite revisar su fuente.

La revisión final partió de una base funcional con datos estructurados y Gemma. La rama principal conserva las versiones de esa revisión. [Historial de la revisión](https://github.com/claucondor/orinoco-entrega/commits/main/)
