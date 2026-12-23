const session = require("express-session");
const MongoStore = require("connect-mongo");

const UNA_HORA = 60 * 60 * 1000;

// Reutiliza el cliente que Mongoose ya conectó: no se abre otra conexión.
function crearAlmacenSesiones(conexion) {
  return MongoStore.create({
    client: conexion.getClient(),
    dbName: conexion.name,
    collectionName: "sesiones",
    ttl: UNA_HORA / 1000,
  });
}

function crearSesiones({ almacen, secreto, segura }) {
  return session({
    name: "reservas.sid",
    secret: secreto,
    store: almacen,
    resave: false,
    saveUninitialized: false, // Los visitantes no generan sesiones vacías.
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: segura, // En producción la cookie solo viaja por HTTPS.
      maxAge: UNA_HORA,
    },
  });
}

module.exports = { crearAlmacenSesiones, crearSesiones };
