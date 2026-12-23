const express = require("express");

function crearRouterAuth(controlador, limitarIngresos) {
  const router = express.Router();
  router.get("/registro", controlador.mostrarRegistro);
  router.post("/registro", controlador.registrarWeb);
  router.get("/login", controlador.mostrarLogin);
  router.post("/login", limitarIngresos, controlador.ingresarWeb);
  router.post("/salir", controlador.salirWeb);
  return router;
}

function crearRouterAuthApi(controlador, limitarIngresos) {
  const router = express.Router();
  router.post("/registro", controlador.registrarApi);
  router.post("/login", limitarIngresos, controlador.ingresarApi);
  router.get("/csrf", controlador.entregarTokenApi);
  router.get("/sesion", controlador.mostrarSesionApi);
  router.post("/salir", controlador.salirApi);
  return router;
}

module.exports = { crearRouterAuth, crearRouterAuthApi };
