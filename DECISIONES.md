# Decisiones del ejercicio

## Arquitectura y elección del stack

Elegí JavaScript para compartir el motor de reglas entre el navegador, la consola y la función de Vercel que procesa cotizaciones con Gemma. Así, el revisor puede abrir `demo.html`, probar sus datos en JSON sin levantar un servidor y ejecutar las mismas reglas por consola. Vercel aloja la demo y recibe las solicitudes de texto nuevo, con las credenciales de RunPod del lado del servidor.

Para mantener el ejercicio sencillo, concentré la revisión en un expediente con entradas de texto o JSON. Las reglas comparan las ofertas y producen el reporte y los borradores. Gemma se usa en la extracción de texto libre y puede ayudar con la redacción.

## Qué determina la comparación

- **Potencia.** Solo se compara en la unidad y el régimen de la solicitud. Los **1.500 kVA PRP** de B requieren confirmar cuántos **kW COP** garantiza el equipo.
- **Moneda y duplicados.** Se conserva la cotización original y se usa la tasa del comprador. Con la tasa ficticia de 1,10, los EUR 170.000 de C equivalen a USD 187.000. A2 registra su propia fuente y la oferta A de la que es copia.
- **Recomendación.** Una opción se recomienda provisionalmente si es la única comparable o mejora al resto en precio o plazo sin empeorar el otro criterio. Una garantía faltante genera una consulta. Si Compras fijó un mínimo de garantía, el faltante afecta la elegibilidad.

## Seguridad y errores

- Las cotizaciones se tratan como datos. Gemma propone citas y frases de cortesía. El motor valida los valores, elige las preguntas y conserva cada borrador para revisión humana. Las credenciales permanecen en el servidor o en el entorno local de ejecución.
- Una cita inválida o contradictoria deja el campo pendiente. El registro identifica el campo y conserva la línea conflictiva y la cita original cuando ambas están disponibles. Si falta una tasa, el importe no entra en la comparación en USD y Compras recibe el aviso.
- Una extracción incompleta detiene el análisis de ese lote. Si falla la redacción, se conserva un borrador por plantilla. El texto admite 10 ofertas y 12.000 caracteres. El modo estructurado admite JSON de hasta 128 KiB.
- El ejercicio verifica las citas contra las cotizaciones ficticias. En una compra real, Compras verificaría por separado la identidad del proveedor y confirmaría las especificaciones con la documentación del fabricante.

## Costos y reproducción

- El caso original y el modo JSON funcionan sin inferencia nueva. Un caso de texto nuevo puede consumir una llamada de extracción y otra de redacción. La demo usa un cupo compartido de 10 llamadas. El contador se guarda en un Blob privado.
- El CLI, la captura guardada y los 55 casos de evaluación se reproducen sin credenciales. Para ejecutar texto nuevo por consola, configura `RUNPOD_ENDPOINT_ID` y `RUNPOD_API_KEY` y ejecuta `node scripts/gemma.mjs cotizaciones.txt ejemplos/orinoco.json salida/gemma`.
