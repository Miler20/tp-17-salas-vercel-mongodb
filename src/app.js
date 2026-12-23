const express = require("express");
const ejs = require("ejs");
const expressLayouts = require("express-ejs-layouts");
const morgan = require("morgan");
const path = require("node:path");
const {
  crearIdentificadorSolicitud,
  medirDuracion,
} = require("./middleware/solicitudes");
const { crearRouterReservas } = require("./rutas/reservas");
const { crearRouterReservasApi } = require("./rutas/reservas-api");
const { crearControladorReservas } = require("./controladores/reservas");
const { crearControladorClima } = require("./controladores/clima");
const { crearControladorAuth } = require("./controladores/auth");
const { crearRouterAuth, crearRouterAuthApi } = require("./rutas/auth");
const { crearCabeceras } = require("./config/cabeceras");
const { compartirUsuario } = require("./middleware/sesion");
const { compartirToken, exigirCsrf } = require("./middleware/csrf");
const { crearLimiteIngresos } = require("./middleware/limite-ingresos");
const { crearManejadorErrores } = require("./middleware/errores");

function crearApp({
  servicioReservas,
  servicioUsuarios,
  servicioClima,
  sesiones,
  formatoRegistro,
  enProduccion = false,
}) {
  const app = express();
  const controlador = crearControladorReservas(servicioReservas);
  const controladorAuth = crearControladorAuth(servicioUsuarios);
  const controladorClima = crearControladorClima(servicioClima);
  const limitarIngresos = crearLimiteIngresos();
  // En Vercel hay un proxy delante: informa HTTPS y la IP del visitante.
  if (enProduccion) app.set("trust proxy", 1);
  app.use(crearCabeceras({ enProduccion })); // Antes de cualquier respuesta.
  app.use(morgan(formatoRegistro));
  app.use(crearIdentificadorSolicitud());
  app.use(medirDuracion);
  app.engine("ejs", ejs.renderFile); // Explícito para que Vercel lo incluya.
  app.set("view engine", "ejs");
  app.set("views", path.join(__dirname, "..", "views"));
  app.set("layout", "layouts/main");
  app.use(expressLayouts);
  app.use(express.static(path.join(__dirname, "..", "public")));
  app.use(sesiones);
  app.use(compartirUsuario); // Después de cargar la sesión.
  app.use(compartirToken);
  app.use(express.urlencoded({ extended: false }));
  app.use(express.json());
  app.use(exigirCsrf); // Necesita la sesión y el cuerpo ya leídos.
  app.get("/", controlador.mostrarInicio);
  app.get("/estado", controlador.mostrarEstado);
  app.get("/clima", controladorClima.mostrar);
  app.get("/api/clima", controladorClima.obtenerApi);
  app.use("/api/auth", crearRouterAuthApi(controladorAuth, limitarIngresos));
  app.use("/auth", crearRouterAuth(controladorAuth, limitarIngresos));
  app.use("/api/reservas", crearRouterReservasApi(controlador));
  app.use("/reservas", crearRouterReservas(controlador));
  app.use((req, res) => {
    if (req.path.startsWith("/api/"))
      return res.status(404).json({ error: "Ruta no encontrada." });
    res.status(404).render("no-encontrado", {
      titulo: "Página no encontrada",
      mensaje: "La dirección solicitada no existe.",
    });
  });
  app.use(crearManejadorErrores());
  return app;
}
module.exports = { crearApp };
