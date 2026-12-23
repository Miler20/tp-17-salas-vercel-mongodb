const { randomBytes, timingSafeEqual } = require("node:crypto");
const { esApi } = require("./solicitudes");

const METODOS_DE_LECTURA = ["GET", "HEAD", "OPTIONS"];

// Un token por sesión. Se crea recién cuando un formulario o la API lo pide,
// así las consultas públicas no generan sesiones.
function obtenerToken(req) {
  req.session.csrf ??= randomBytes(32).toString("hex");
  return req.session.csrf;
}

// Las vistas llaman a tokenCsrf() dentro de cada formulario POST.
function compartirToken(req, res, next) {
  res.locals.tokenCsrf = () => obtenerToken(req);
  next();
}

function coinciden(recibido, esperado) {
  if (typeof recibido !== "string" || typeof esperado !== "string") {
    return false;
  }
  const a = Buffer.from(recibido);
  const b = Buffer.from(esperado);
  return a.length === b.length && timingSafeEqual(a, b);
}

// Se aplica a todas las escrituras, antes de la sesión y de los validadores.
function exigirCsrf(req, res, next) {
  if (METODOS_DE_LECTURA.includes(req.method)) return next();

  let recibido;
  if (esApi(req)) {
    recibido = req.get("X-CSRF-Token");
  } else if (req.body) {
    recibido = req.body._csrf;
    // Los validadores del recurso solo deben ver los campos de la reserva.
    delete req.body._csrf;
  }

  if (coinciden(recibido, req.session.csrf)) return next();
  const error = new Error(
    esApi(req)
      ? "Falta el token CSRF o no corresponde a la sesión actual."
      : "El formulario venció o no es válido. Volvé a abrirlo e intentá de nuevo.",
  );
  error.codigo = "CSRF_INVALIDO";
  next(error);
}

module.exports = { compartirToken, exigirCsrf, obtenerToken };
