# Comparación de cotizaciones · Ejercicio Orinoco

La herramienta compara ofertas para un generador de al menos **1.200 kW COP**. Acepta datos estructurados de la V1 o una extracción de Gemma con citas verificadas. Aplica reglas de compra y produce un reporte, un registro de decisiones y borradores de consulta.

[Decisiones del ejercicio](DECISIONES.md) · [Demo publicada](https://orinoco-cotizaciones.vercel.app/)

## Probar la demo

En la [demo publicada](https://orinoco-cotizaciones.vercel.app/), elige un ejemplo o un caso propio en **Solicitud**. Los ejemplos cargan los requisitos y las ofertas en campos editables. Pega cotizaciones o carga un archivo de texto. Identifica cada oferta con una cabecera como `Oferta Norte:`. Usa datos ficticios.

**Procesar cotizaciones** reutiliza la captura de Gemma cuando coinciden el texto y los requisitos originales. Para texto nuevo, consulta a Gemma en RunPod si el servidor tiene las credenciales configuradas. El formato **JSON con reglas** permite probar otras ofertas sin credenciales. También funciona al abrir [demo.html](demo.html) localmente.

La solicitud, la comparación y la evidencia están en una sola página. Debajo de la recomendación, pulsa **Probar aclaración de B** para abrir el formulario en la misma comparación. Carga la respuesta de ejemplo de **1.200 kW COP y 12 meses de garantía** y vuelve a evaluar. La demo muestra el cambio de A a B y las fuentes de la respuesta ficticia. Prueba también una potencia de **1.199 kW COP** para ver cómo queda fuera.

Debajo de las ofertas y los borradores puedes leer los hallazgos del caso activo. Selecciona una oferta o pulsa su referencia en la tabla para ver sus decisiones y citas. En **Cómo intervino Gemma** puedes consultar la extracción, sus citas descartadas y el texto que recibió el modelo. Si el caso cambió tras una aclaración, el detalle identifica las cotizaciones originales. Las instrucciones de consola permiten generar los archivos del caso.

En el caso de Orinoco, **A** queda recomendada provisionalmente. **C** alcanza la potencia pedida y se normaliza a **USD 187.000**, con la garantía pendiente. **B** queda pendiente porque declara **1.500 kVA PRP**. La fuente identifica **A2** como copia de A. Los borradores piden la potencia en **kW COP** y la garantía de B, y la garantía de C.

## Ejecutar desde la consola

Con Node.js 20 o superior, desde la raíz del repositorio:

```sh
node cli.mjs ejemplos/orinoco.json salida
npm ci
node --test
node scripts/demo.mjs --check
```

El CLI y el navegador usan el mismo motor de reglas. La carpeta de salida contiene `reporte.md`, `decisiones.json` y `consulta-proveedores.txt`. Para regenerar la demo después de un cambio en el motor, ejecuta `node scripts/demo.mjs`.

## Flujo con Gemma

1. **Entrada.** El comprador aporta el requisito y el cambio de moneda en un JSON separado del texto de los proveedores. JavaScript divide el texto en bloques identificados. Gemma propone una cita literal y un número de línea por campo.
2. **Validación y decisión.** JavaScript verifica el esquema, la pertenencia de cada cita y la cláusula completa. Una cita inválida o ambigua deja el campo pendiente. Ante una corrección incompatible, el informe indica qué dato confirmar y conserva tanto la cita propuesta como la línea que la contradice. El motor compara las ofertas con datos verificados. Las condiciones comerciales adicionales, como transporte excluido, se muestran con su fuente para revisión humana.
3. **Redacción.** Las reglas eligen las preguntas según el motivo de la aclaración. Gemma selecciona el saludo, la introducción y el cierre de un conjunto permitido. La aplicación conserva el texto de cada pregunta y usa una plantilla si falla la llamada. Las ofertas descartadas conservan sus hallazgos en la bitácora y quedan fuera de los borradores. Las tasas faltantes quedan como pendientes de Compras.

### Cambiar preguntas a partir del feedback

Agrega el motivo y su plantilla en `preguntasPorMotivo` dentro de [src/motor.mjs](src/motor.mjs). Activa el motivo donde se registra el faltante y deja un caso esperado en [evals/feedback-consultas.json](evals/feedback-consultas.json). Guarda en Git la corrección revisada con la entrada ficticia y ejecuta `npm test`. Un ejemplo convierte el plazo ambiguo en una pregunta explícita sobre días calendario. Otro asigna el tipo de cambio a Compras. [Google sobre validación de salidas estructuradas](https://ai.google.dev/gemini-api/docs/structured-output#best-practices) · [Evaluaciones y feedback humano](https://developers.openai.com/api/docs/guides/evaluation-best-practices)

```sh
node scripts/gemma.mjs --reproducir
```

Ese comando vuelve a validar la captura guardada sin llamar a Runpod. Para una ejecución propia, configura `RUNPOD_ENDPOINT_ID` y `RUNPOD_API_KEY` en el entorno local y ejecuta `node scripts/gemma.mjs cotizaciones.txt caso.json salida/gemma`. El orquestador recibe el proveedor como función, por lo que puede probarse con respuestas controladas y usar otra implementación del mismo contrato.

Para publicar el análisis en vivo, despliega el proyecto en Vercel con `RUNPOD_ENDPOINT_ID` y `RUNPOD_API_KEY` como variables de servidor y conecta un Blob privado. La función web usa Node.js 24. El Blob guarda el contador de 10 consultas de inferencia. No almacena las cotizaciones. `npm run build` genera la página estática.

## Evaluaciones del flujo de IA

El informe de evaluación con sus trazas se genera desde el repositorio.

```sh
node scripts/evals.mjs --lista
node scripts/evals.mjs --caso 07
node scripts/evals.mjs --caso 55 --json
node scripts/evals.mjs
node scripts/evals.mjs --json > evaluaciones.json
```

`--lista` muestra los 55 casos con su número, grupo y origen. `--caso` ejecuta uno y muestra sus comprobaciones. Con `--json` se incluyen los valores observados y esperados, las etapas y las métricas de las capturas cuando están disponibles. Un fallo devuelve un código de salida distinto de cero.

El caso 01 compara la captura de Orinoco con un [resultado esperado anotado](evals/esperado-orinoco.json). Gemma propuso 11 de 12 citas correctas. El filtro conservó las 11 citas esperadas, las 4 decisiones y las 3 preguntas.

La suite tiene 51 escenarios controlados y 4 capturas reales de Gemma. Los casos 41–54 cubren declaraciones contradictorias, formatos numéricos y límites de entrada. En el caso 55, Gemma citó la potencia anterior a una corrección y un precio sujeto a confirmación. El validador dejó ambos campos pendientes, conservó las referencias y comparó las dos ofertas verificadas.

La suite completa corre sin credenciales ni llamadas nuevas. El argumento `--captura archivo.json` sustituye la captura guardada del caso 01. Los escenarios controlados verifican los límites de confianza de la aplicación. Las capturas miden casos concretos de Gemma. [OWASP LLM01](https://genai.owasp.org/llm2026/llm012026-prompt-injection/) · [NIST AI 600-1](https://nvlpubs.nist.gov/nistpubs/ai/NIST.AI.600-1.pdf#page=35)

Hay [cinco muestras adicionales de Gemma en RunPod](evals/capturas) sobre decimales locales, potencias contradictorias, días hábiles con garantía negada, inglés y portugués con espacios Unicode. El modelo propuso citas en ambos idiomas. El validador dejó pendientes los campos que excedían los formatos admitidos. Se pueden reproducir sin credenciales con `node --test --test-name-pattern="muestra real de Gemma" test/ia.test.mjs`.

## Referencias de diseño

- El formato de la respuesta y su respaldo documental se verifican por separado. [JSONSchemaBench](https://arxiv.org/abs/2501.10868) · [LangExtract](https://github.com/google/langextract)
- El texto del proveedor aporta evidencia. Las decisiones y las preguntas permitidas pertenecen a la aplicación. [Design Patterns for Securing LLM Agents](https://arxiv.org/abs/2506.08837)
- El precio normalizado se conserva junto con el precio original y su fuente. [rfqdiff](https://github.com/yigitcan-ozturk/rfqdiff)
- Los casos tienen resultados esperados, comprobaciones por etapa y una traza de las llamadas de inferencia. [Guía de evaluaciones de Anthropic](https://www.anthropic.com/research/demystifying-evals-for-ai-agents) · [AgentBoard](https://arxiv.org/abs/2401.13178) · [Inspect AI](https://github.com/UKGovernmentBEIS/inspect_ai)

## Entrada y reglas

- [Caso del enunciado](ejemplos/orinoco.json) y [texto de origen](ejemplos/enunciado.txt).
- [Segundo caso](ejemplos/variantes.json) y [texto de origen](ejemplos/variantes.txt).

El JSON contiene la potencia mínima, los tipos de cambio a USD y las ofertas. Cada registro lleva una fuente con archivo, número de línea y cita. En estos ejemplos, una sola línea contiene todos los campos de una oferta. El lector extrae los valores de los campos del JSON y propaga su fuente al reporte y a la bitácora. La transcripción al JSON es un paso previo y el revisor puede cotejarla con la cita.

Registra el importe y la tasa como cadenas decimales con punto, por ejemplo `"185000.00"` y `"1.10"`. Los valores ausentes de potencia, precio, entrega o garantía se pueden indicar con `null`. Una copia explícita se representa con `id`, `copiaDe` y su propia fuente. Una repetición de los mismos campos y la misma cita también cuenta como copia. Ofertas con condiciones iguales y fuentes distintas conservan su identidad.

La potencia se compara si coinciden la unidad y el régimen. El importe original se conserva y se convierte solo con el cambio proporcionado en el expediente. La garantía queda como dato comercial pendiente cuando falta. El programa recomienda una oferta si es la única comparable o si iguala o mejora el precio y el plazo de cada alternativa comparable, con ventaja en al menos uno de los dos criterios. Un empate o un intercambio entre precio y plazo se muestra para revisión.

## Seguridad, errores y costos

- **Seguridad.** El modo texto envía cotizaciones ficticias al servidor y a RunPod. El JSON de la web se procesa en el navegador. Las cotizaciones se tratan como datos y las consultas quedan como borradores para revisión humana.
- **Errores.** Una entrada inválida detiene la ejecución con un mensaje. Los campos sin evidencia quedan pendientes y sin una tasa el importe no se convierte. El texto admite hasta 12.000 caracteres y 10 ofertas identificadas. El JSON admite hasta 128 KiB y 100 ofertas.
- **Costos.** Reproducir el caso original y evaluar JSON no consume inferencia. Un caso nuevo de texto puede consumir una llamada de extracción y otra de redacción. El cupo web es compartido y cada llamada se reserva antes de invocar RunPod. Al agotarse durante la redacción, se conserva el borrador por plantilla.

## Recorrido breve

1. Abre `demo.html` y procesa el caso original. A queda recomendada, B requiere aclaración y A2 aparece como copia.
2. Abre la consulta de B, registra la respuesta de ejemplo y vuelve a evaluar.
3. Abre **Ver informe y evidencia** y revisa las citas del caso que acabas de procesar. Vuelve a procesar el original para ver su extracción de Gemma.
