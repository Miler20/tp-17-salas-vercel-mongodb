function crearIdentificadorSolicitud() {
  let numeroDeSolicitud = 0;

  return function identificarSolicitud(req, res, next) {
    numeroDeSolicitud += 1;
    res.locals.solicitudId = `BIB-${String(numeroDeSolicitud).padStart(4, "0")}`;
    next();
  };
}

function medirDuracion(req, res, next) {
  const inicio = process.hrtime.bigint();

  res.on("finish", () => {
    const milisegundos = Number(process.hrtime.bigint() - inicio) / 1_000_000;
    console.log(
      `[${res.locals.solicitudId}] ${req.method} ${req.originalUrl} ` +
        `${res.statusCode} ${milisegundos.toFixed(2)} ms`,
    );
  });

  next();
}

// Express no distingue mayúsculas en las rutas, por eso se normaliza.
function esApi(req) {
  return req.originalUrl.toLowerCase().startsWith("/api/");
}

module.exports = { crearIdentificadorSolicitud, medirDuracion, esApi };
