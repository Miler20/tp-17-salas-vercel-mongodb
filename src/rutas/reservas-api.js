const express = require("express");
const { validarReserva } = require("../middleware/reservas");
const { exigirSesion } = require("../middleware/sesion");
const {
  validarPutReserva,
  validarPatchReserva,
} = require("../middleware/actualizacion-reservas");

function crearRouterReservasApi(controlador) {
  const router = express.Router();
  router.get("/", controlador.listarApi);
  router.get("/consulta", controlador.consultarApi); // Antes de /:id.
  router.get("/:id/creador", exigirSesion, controlador.obtenerCreadorApi);
  router.get("/:id", controlador.obtenerApi);
  router.post("/", exigirSesion, validarReserva, controlador.crearApi);
  router.put(
    "/:id",
    exigirSesion,
    validarPutReserva,
    controlador.reemplazarApi,
  );
  router.patch(
    "/:id",
    exigirSesion,
    validarPatchReserva,
    controlador.modificarApi,
  );
  router.delete("/:id", exigirSesion, controlador.eliminarApi);
  return router;
}

module.exports = { crearRouterReservasApi };
