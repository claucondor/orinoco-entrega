# Decisiones del ejercicio

**Arquitectura.** Compras fija el requisito y el tipo de cambio. Gemma propone citas. JavaScript valida valores, compara ofertas y genera preguntas por motivo. Gemma elige el tono del borrador. Las condiciones nuevas quedan para revisión humana y las tasas faltantes se muestran como pendientes de Compras.

**Seguridad y errores.** El texto del proveedor se procesa como datos. Una cita insuficiente o un precio explícitamente provisional queda pendiente. Si falta una oferta, se detiene la comparación. Los borradores quedan para revisión y conservan la plantilla si falla la redacción. Las credenciales quedan en el servidor o en el entorno de consola.

**Costos.** El caso original exacto y el JSON se procesan sin inferencia nueva. El texto cambiado usa Gemma con un cupo web de 10 consultas al modelo. Cada análisis puede usar una llamada de extracción y otra de redacción.

**Evaluaciones.** `node scripts/evals.mjs` ejecuta 40 casos sin inferencia. `--lista` muestra el catálogo y `--caso 07` ejecuta una prueba individual. Las correcciones de preguntas se guardan en Git como casos esperados y se verifican con `npm test`.
