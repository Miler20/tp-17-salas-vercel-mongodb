const test = require("node:test");
const assert = require("node:assert/strict");
const session = require("express-session");
const { crearApp } = require("../src/app");
const { crearSesiones } = require("../src/config/sesiones");
const { leerConfiguracion } = require("../src/config/entorno");

async function escuchar(t, app) {
  const servidor = app.listen(0);
  await new Promise((resolve) => servidor.once("listening", resolve));
  t.after(() => {
    servidor.close();
    servidor.closeAllConnections();
  });
  return `http://localhost:${servidor.address().port}`;
}

test("app.js exporta Express y responde 503 si falta configuración", async (t) => {
  const { MONGODB_URI, SESSION_SECRET } = process.env;
  delete process.env.MONGODB_URI;
  delete process.env.SESSION_SECRET;
  t.after(() => {
    if (MONGODB_URI !== undefined) process.env.MONGODB_URI = MONGODB_URI;
    if (SESSION_SECRET !== undefined)
      process.env.SESSION_SECRET = SESSION_SECRET;
  });
  const app = require("../app");
  assert.equal(typeof app.use, "function");
  const respuesta = await fetch(`${await escuchar(t, app)}/reservas`);
  assert.equal(respuesta.status, 503);
  assert.doesNotMatch(await respuesta.text(), /MONGODB_URI|SESSION_SECRET/);
});

test("en Vercel se usa la configuración de producción", () => {
  assert.equal(leerConfiguracion({ VERCEL: "1" }).enProduccion, true);
  assert.equal(leerConfiguracion({}).enProduccion, false);
});

test("en producción la cookie segura se envía detrás del proxy HTTPS", async (t) => {
  const app = crearApp({
    servicioReservas: {},
    servicioUsuarios: {},
    servicioClima: {},
    sesiones: crearSesiones({
      almacen: new session.MemoryStore(),
      secreto: "secreto-ficticio-solo-para-pruebas",
      segura: true,
    }),
    formatoRegistro: () => undefined,
    enProduccion: true,
  });
  const respuesta = await fetch(`${await escuchar(t, app)}/api/auth/csrf`, {
    headers: { "X-Forwarded-Proto": "https", "X-Forwarded-For": "203.0.113.5" },
  });
  assert.equal(respuesta.status, 200);
  const [cookie] = respuesta.headers.getSetCookie();
  assert.match(cookie, /^reservas\.sid=.*; Secure/);
});
