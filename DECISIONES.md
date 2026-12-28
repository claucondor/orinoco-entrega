# Decisiones del ejercicio

## Arquitectura y elección del stack

Elegí JavaScript para compartir el motor de reglas entre el navegador, la consola y la función de Vercel. El revisor puede abrir `demo.html` para explorar los casos incluidos y usar el CLI para verificar una extracción externa con sus originales.

En texto libre, Gemma propone citas y el código verifica la evidencia antes de comparar. La aplicación registra el SHA-256 del texto original. Si el JSON ya lleva valores propuestos por un extractor externo, el motor exige los originales por separado y coteja los valores con las citas. La solicitud y el tipo de cambio vienen de Compras.

## Qué determina la comparación

- **Potencia.** Solo se compara en la unidad y el régimen de la solicitud. Los **1.500 kVA PRP** de B requieren confirmar cuántos **kW COP** garantiza el equipo.
- **Moneda y duplicados.** Se conserva la cotización original y se usa la tasa del comprador. Con la tasa ficticia de 1,10, los EUR 170.000 de C equivalen a USD 187.000. A2 registra su propia fuente y la oferta A de la que es copia.
- **Recomendación.** Una opción se recomienda provisionalmente si es la única comparable o mejora al resto en precio o plazo sin empeorar el otro criterio. Una garantía faltante genera una consulta. Si Compras fijó un mínimo de garantía, el faltante afecta la elegibilidad.
- **Comparación incompleta.** El enunciado pide comparar y documentar decisiones. Para la entrada externa se eligió aplazar la recomendación si quedan datos comparativos pendientes en una oferta que podría ser elegible. El informe señala la mejor oferta verificada si una domina a las demás en precio y plazo. Una garantía opcional pendiente conserva la posibilidad de comparar.

## Seguridad y errores

- Las cotizaciones se tratan como datos. El motor fija las preguntas y deja cada borrador para revisión humana. El modelo puede aportar frases de cortesía de un conjunto permitido. Las credenciales permanecen en el servidor o en el entorno local de ejecución.
- Una cita inválida o contradictoria deja el campo pendiente. El registro identifica el campo y conserva la línea conflictiva y la cita original cuando ambas están disponibles. Si falta una tasa, el importe no entra en la comparación en USD y Compras recibe el aviso.
- **SHA-256 por documento.** Vincula la extracción a la versión exacta del original. Con dos archivos, si falta uno, el otro se puede verificar por separado. El hash comprueba integridad del archivo frente al declarado. El cotejo confirma los importes y demás datos. La identidad del proveedor requiere un canal de confianza.
- **Destinatario de la revisión.** Las discrepancias del extractor y los problemas de documento se registran para Compras. Las preguntas para el proveedor se reservan para condiciones ambiguas o faltantes de la cotización original. La redacción en el CLI externo usa una plantilla y queda para revisión humana.
- Una extracción incompleta detiene el análisis de ese lote. Si falla la redacción, se conserva un borrador por plantilla. El texto admite 10 ofertas y 12.000 caracteres. El modo estructurado admite JSON de hasta 128 KiB.
- El ejercicio verifica las citas contra las cotizaciones ficticias. En una compra real, Compras verificaría por separado la identidad del proveedor y confirmaría las especificaciones con la documentación del fabricante.

## Costos y reproducción

- El caso original y el modo JSON funcionan sin inferencia nueva. Un caso de texto nuevo puede consumir una llamada de extracción y otra de redacción. La demo usa un cupo compartido de 10 llamadas. El contador se guarda en un Blob privado.
- El CLI, la captura guardada y los 55 casos de evaluación se reproducen sin credenciales. Para ejecutar texto nuevo por consola, configura `RUNPOD_ENDPOINT_ID` y `RUNPOD_API_KEY` y ejecuta `node scripts/gemma.mjs cotizaciones.txt ejemplos/orinoco.json salida/gemma`.
