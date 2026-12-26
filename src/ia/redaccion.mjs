export const opcionesRedaccion = {
  saludo: [
    "Estimado proveedor:",
    "Estimados:",
    "Cordial saludo:",
  ],
  introduccion: [
    "En relación con la cotización recibida, solicitamos precisar los siguientes puntos:",
    "Con el fin de completar la revisión técnica y comercial de su propuesta, agradecemos aclarar lo siguiente:",
    "Agradecemos su propuesta; para continuar con la evaluación requerimos confirmación sobre estos aspectos:",
  ],
  cierre: [
    "Agradecemos su pronta respuesta para continuar con el análisis.",
    "Quedamos atentos a sus comentarios. Saludos cordiales.",
    "Muchas gracias por su tiempo y colaboración.",
  ],
};

const esquemaRedaccion = {
  type: "object",
  properties: {
    borradores: {
      type: "array",
      items: {
        type: "object",
        properties: {
          oferta: { type: "string" },
          saludo: {
            type: "string",
            enum: [...opcionesRedaccion.saludo],
          },
          introduccion: {
            type: "string",
            enum: [...opcionesRedaccion.introduccion],
          },
          cierre: {
            type: "string",
            enum: [...opcionesRedaccion.cierre],
          },
        },
        required: ["oferta", "saludo", "introduccion", "cierre"],
        additionalProperties: false,
      },
    },
  },
  required: ["borradores"],
  additionalProperties: false,
};

const instruccionesSistema = [
  "Selecciona saludo, introduccion y cierre de las opciones permitidas para cada oferta según el tono adecuado a sus preguntas.",
  "Devuelve exactamente un borrador por cada oferta recibida.",
  "No modifiques las preguntas, no redactes nuevos requerimientos ni agregues datos, números, promesas ni afirmaciones de adjudicación.",
  "La aplicación compondrá sus preguntas exactas por separado.",
].join(" ");

export function crearRedaccion(consultas) {
  const consultasEntrada = Array.isArray(consultas) ? consultas : [];

  return {
    mensajes: [
      { role: "system", content: instruccionesSistema },
      { role: "user", content: JSON.stringify(consultasEntrada) },
    ],
    esquema: esquemaRedaccion,
    nombre: "borradores_proveedores",
    maxTokens: 500,
  };
}
