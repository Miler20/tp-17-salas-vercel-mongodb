const express = require("express");
const {
  prepararAreaReservas,
  validarReserva,
} = require("../middleware/reservas");
const { exigirSesion } = require("../middleware/sesion");

function crearRouterReservas(controlador) {
  const router = express.Router();

  router.use(prepararAreaReservas);
  router.get("/", controlador.listar);
  router.get("/nueva", exigirSesion, controlador.mostrarFormulario);
  router.get("/:id/editar", exigirSesion, controlador.mostrarFormularioEdicion);
  router.post("/:id/editar", exigirSesion, controlador.reemplazarDesdeWeb);
  router.get("/:id/estado", exigirSesion, controlador.mostrarFormularioEstado);
  router.post("/:id/estado", exigirSesion, controlador.cambiarEstadoDesdeWeb);
  router.get(
    "/:id/eliminar",
    exigirSesion,
    controlador.mostrarConfirmacionEliminar,
  );
  router.post("/:id/eliminar", exigirSesion, controlador.eliminarDesdeWeb);
  router.get("/:id/creador", exigirSesion, controlador.mostrarCreador);
  router.get("/:id", controlador.mostrarDetalle);
  router.post("/", exigirSesion, validarReserva, controlador.crear);

  return router;
}

module.exports = { crearRouterReservas };
