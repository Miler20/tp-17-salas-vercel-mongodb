const mongoose = require("mongoose");
const { leerConfiguracion, leerSecretoSesion } = require("./config/entorno");
const { crearAlmacenSesiones, crearSesiones } = require("./config/sesiones");
const {
  conectarBaseDatos,
  desconectarBaseDatos,
} = require("./config/base-datos");
const { crearServicioReservasMongo } = require("./servicios/reservas-mongo");
const { crearServicioUsuarios } = require("./servicios/usuarios");
const { crearRepositorioUsuariosMongo } = require("./servicios/usuarios-mongo");
const { crearServicioClima } = require("./servicios/clima");
const { crearApp } = require("./app");

// Inicio común: lo usan src/index.js en la PC y app.js en Vercel.
async function prepararAplicacion() {
  const { puerto, formatoRegistro, modoClima, enProduccion } =
    leerConfiguracion();
  const secreto = leerSecretoSesion();
  try {
    await conectarBaseDatos();
    const repositorioUsuarios = crearRepositorioUsuariosMongo();
    await repositorioUsuarios.preparar(); // El índice existe antes de atender.
    const app = crearApp({
      servicioReservas: crearServicioReservasMongo(),
      servicioUsuarios: crearServicioUsuarios(repositorioUsuarios),
      servicioClima: crearServicioClima({ modo: modoClima }),
      sesiones: crearSesiones({
        almacen: crearAlmacenSesiones(mongoose.connection),
        secreto,
        segura: enProduccion,
      }),
      formatoRegistro,
      enProduccion,
    });
    return { app, puerto };
  } catch (error) {
    await desconectarBaseDatos().catch(() => {});
    throw error;
  }
}

module.exports = { prepararAplicacion };
