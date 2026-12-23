const { esApi } = require("./solicitudes");

// Deja el usuario disponible para el encabezado y las demás vistas.
function compartirUsuario(req, res, next) {
  res.locals.usuario = req.session.usuario ?? null;
  next();
}

function exigirSesion(req, res, next) {
  if (req.session.usuario) return next();
  if (esApi(req)) {
    return res.status(401).json({ error: "Necesitás iniciar sesión." });
  }
  res.redirect(303, "/auth/login");
}

module.exports = { compartirUsuario, exigirSesion };
