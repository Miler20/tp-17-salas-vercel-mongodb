const { rateLimit } = require("express-rate-limit");
const { esApi } = require("./solicitudes");

const MENSAJE = "Demasiados intentos fallidos. Probá de nuevo en unos minutos.";

// La misma instancia se usa en el login web y en el de la API: comparten cuenta.
// El contador vive en la memoria del proceso, no en la colección de sesiones.
function crearLimiteIngresos() {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    // Solo cuentan las credenciales incorrectas.
    skipSuccessfulRequests: true,
    requestWasSuccessful: (req, res) => res.statusCode !== 401,
    handler(req, res) {
      if (esApi(req)) return res.status(429).json({ error: MENSAJE });
      const email = typeof req.body?.email === "string" ? req.body.email : "";
      res
        .status(429)
        .render("auth/login", { titulo: "Ingresar", error: MENSAJE, email });
    },
  });
}

module.exports = { crearLimiteIngresos };
