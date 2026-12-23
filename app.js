const express = require("express");
const { prepararAplicacion } = require("./src/inicio");
const { mostrarErrorConexion } = require("./src/config/base-datos");
const { esErrorConfiguracion } = require("./src/config/entorno");

// Entrada de Vercel: exporta Express y no abre un puerto.
const app = express();
app.disable("x-powered-by");

let preparacion = null;

// La primera solicitud conecta con Atlas; las siguientes reutilizan la conexión.
function obtenerAplicacion() {
  preparacion ??= prepararAplicacion().catch((error) => {
    preparacion = null; // La próxima solicitud vuelve a intentar.
    throw error;
  });
  return preparacion;
}

app.use(async (req, res, next) => {
  let reservas;
  try {
    ({ app: reservas } = await obtenerAplicacion());
  } catch (error) {
    if (esErrorConfiguracion(error)) console.error(error.message);
    else mostrarErrorConexion(error);
    return res
      .status(503)
      .json({ error: "El servicio de reservas no está disponible." });
  }
  reservas(req, res, next);
});

module.exports = app;
