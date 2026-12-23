const helmet = require("helmet");

// Las dos opciones que obligan a usar HTTPS quedan para producción:
// en desarrollo la aplicación se sirve por HTTP en localhost.
function crearCabeceras({ enProduccion }) {
  return helmet({
    contentSecurityPolicy: {
      directives: { upgradeInsecureRequests: enProduccion ? [] : null },
    },
    strictTransportSecurity: enProduccion,
  });
}

module.exports = { crearCabeceras };
