const test = require("node:test");
const assert = require("node:assert/strict");
const session = require("express-session");
const bcrypt = require("bcryptjs");
const { leerCredenciales } = require("../src/servicios/usuarios");
const {
  credenciales,
  crearRepositorioEnMemoria,
  iniciarAplicacion,
} = require("./aplicacion");

const reserva = {
  estudiante: "Ana Ejemplo",
  email: "ana@example.com",
  sala: "Sala Norte",
  fecha: "2026-11-25",
  turno: "Mañana",
  personas: 2,
};

test("leerCredenciales normaliza solo el email y aplica los límites", () => {
  const clave = "  Clave Con Espacios ";
  assert.deepEqual(leerCredenciales({ email: " Ana@Example.COM ", clave }), {
    email: "ana@example.com",
    clave,
  });
  const email = "ana@example.com";
  assert.ok(leerCredenciales({ email, clave: "a".repeat(12) }));
  assert.ok(leerCredenciales({ email, clave: "a".repeat(72) }));
  for (const datos of [
    undefined,
    {},
    { email },
    { email, clave: "a".repeat(11) },
    { email, clave: "a".repeat(73) },
    { email, clave: "ñ".repeat(37) },
    { email, clave: 123456789012 },
    { email: "sin-arroba", clave: "a".repeat(12) },
    { email: { $ne: "" }, clave: "a".repeat(12) },
    { email: [email, email], clave: "a".repeat(12) },
    { email, clave: "a".repeat(12), rol: "admin" },
  ]) {
    assert.throws(() => leerCredenciales(datos), {
      codigo: "USUARIO_INVALIDO",
    });
  }
});

test("registro API: 201, 400 y 409 sin exponer la clave", async (t) => {
  const { crearCliente, repositorio } = await iniciarAplicacion(t);
  const cliente = crearCliente();
  const ruta = "/api/auth/registro";
  const creada = await cliente.pedir(ruta, { json: credenciales });
  assert.equal(creada.status, 201);
  assert.deepEqual(Object.keys(await creada.json()), ["id", "email"]);
  assert.equal((await cliente.pedir("/api/auth/sesion")).status, 401);

  const { claveHash } = repositorio.usuarios.get(credenciales.email);
  assert.notEqual(claveHash, credenciales.clave);
  assert.ok(await bcrypt.compare(credenciales.clave, claveHash));

  const repetida = { ...credenciales, email: "PRUEBAS@example.com" };
  assert.equal((await cliente.pedir(ruta, { json: repetida })).status, 409);
  const corta = { ...credenciales, clave: "corta" };
  assert.equal((await cliente.pedir(ruta, { json: corta })).status, 400);
});

test("registro web confirma o vuelve al formulario sin la clave", async (t) => {
  const { crearCliente } = await iniciarAplicacion(t);
  const cliente = crearCliente();
  const ruta = "/auth/registro";
  assert.equal((await cliente.pedir(ruta)).status, 200);
  for (const [form, estado] of [
    [credenciales, 201],
    [credenciales, 409],
    [{ ...credenciales, clave: "corta-123" }, 400],
  ]) {
    const respuesta = await cliente.pedir(ruta, { form });
    assert.equal(respuesta.status, estado);
    const html = await respuesta.text();
    assert.ok(html.includes(credenciales.email));
    assert.ok(!html.includes(form.clave));
  }
  assert.equal((await cliente.pedir("/api/auth/sesion")).status, 401);
});

test("login rechaza credenciales incorrectas con el mismo mensaje", async (t) => {
  const { crearCliente } = await iniciarAplicacion(t);
  const cliente = crearCliente();
  await cliente.pedir("/api/auth/registro", { json: credenciales });
  const ruta = "/api/auth/login";
  const mensajes = [];
  for (const json of [
    { ...credenciales, clave: "otra-clave-ficticia" },
    { ...credenciales, email: "nadie@example.com" },
  ]) {
    const respuesta = await cliente.pedir(ruta, { json });
    assert.equal(respuesta.status, 401);
    mensajes.push((await respuesta.json()).error);
  }
  assert.equal(mensajes[0], mensajes[1]);
  assert.equal((await cliente.pedir(ruta, { json: {} })).status, 400);
  assert.equal((await cliente.pedir("/api/auth/sesion")).status, 401);

  const web = await cliente.pedir("/auth/login", {
    form: { ...credenciales, clave: "otra-clave-ficticia" },
  });
  assert.equal(web.status, 401);
  assert.match(await web.text(), /action="\/auth\/login"/);
});

test("login crea una cookie protegida y regenera la sesión", async (t) => {
  const { crearCliente } = await iniciarAplicacion(t);
  const cliente = crearCliente();
  await cliente.pedir("/api/auth/registro", { json: credenciales });
  const respuesta = await cliente.pedir("/api/auth/login", {
    json: credenciales,
  });
  assert.equal(respuesta.status, 200);
  assert.deepEqual(Object.keys(await respuesta.json()), ["id", "email"]);
  const [cookie] = respuesta.headers.getSetCookie();
  assert.match(cookie, /^reservas\.sid=.*HttpOnly.*SameSite=Lax/);
  assert.doesNotMatch(cookie, /Secure/);
  const vence = new Date(cookie.match(/Expires=([^;]+)/)[1]) - Date.now();
  assert.ok(vence > 3_590_000 && vence <= 3_600_000);

  const sesion = await cliente.pedir("/api/auth/sesion");
  assert.equal(sesion.status, 200);
  assert.equal((await sesion.json()).email, credenciales.email);

  const anterior = cliente.cookie;
  await cliente.pedir("/auth/login", { form: credenciales });
  assert.notEqual(cliente.cookie, anterior);
  cliente.cookie = anterior;
  assert.equal((await cliente.pedir("/api/auth/sesion")).status, 401);
});

test("la sesión sobrevive a otro proceso con el mismo almacén", async (t) => {
  const almacen = new session.MemoryStore();
  const repositorio = crearRepositorioEnMemoria();
  const primera = await iniciarAplicacion(t, { almacen, repositorio });
  const { cookie } = await primera.ingresar();
  const segunda = await iniciarAplicacion(t, { almacen, repositorio });
  const cliente = segunda.crearCliente();
  cliente.cookie = cookie;
  assert.equal((await cliente.pedir("/api/auth/sesion")).status, 200);
});

test("salir invalida la sesión en el servidor y conserva la cuenta", async (t) => {
  const { ingresar } = await iniciarAplicacion(t);
  for (const [ruta, estado] of [
    ["/api/auth/salir", 204],
    ["/auth/salir", 303],
  ]) {
    const cliente = await ingresar();
    const anterior = cliente.cookie;
    assert.ok(anterior);
    const respuesta = await cliente.pedir(ruta, { method: "POST" });
    assert.equal(respuesta.status, estado);
    assert.equal(cliente.cookie, null);
    cliente.cookie = anterior;
    assert.equal((await cliente.pedir("/api/auth/sesion")).status, 401);
  }
});

test("sin sesión no se ejecuta ninguna escritura", async (t) => {
  const { servicio, crearCliente } = await iniciarAplicacion(t);
  const original = await servicio.crearReserva(reserva);
  const cliente = crearCliente();
  const api = `/api/reservas/${original.id}`;
  const web = `/reservas/${original.id}`;
  const completa = { ...reserva, personas: 5, estado: "confirmada" };

  for (const [method, ruta, json] of [
    ["POST", "/api/reservas", reserva],
    ["POST", "/api/reservas", {}],
    ["PUT", api, completa],
    ["PATCH", api, { estado: "confirmada" }],
    ["DELETE", api, undefined],
  ]) {
    const respuesta = await cliente.pedir(ruta, { method, json });
    assert.equal(respuesta.status, 401, `${method} ${ruta}`);
    assert.ok((await respuesta.json()).error);
  }

  for (const [ruta, form] of [
    ["/reservas/nueva"],
    [`${web}/editar`],
    [`${web}/estado`],
    [`${web}/eliminar`],
    ["/reservas", reserva],
    [`${web}/editar`, completa],
    [`${web}/estado`, { estado: "confirmada" }],
    [`${web}/eliminar`, { confirmar: "si" }],
  ]) {
    const respuesta = await cliente.pedir(ruta, { form });
    assert.equal(respuesta.status, 303, ruta);
    assert.equal(respuesta.headers.get("location"), "/auth/login");
  }

  assert.equal(await servicio.contarReservas(), 1);
  assert.deepEqual(await servicio.buscarReservaPorId(original.id), original);
});

test("las consultas son públicas y las acciones dependen de la sesión", async (t) => {
  const { servicio, crearCliente, ingresar } = await iniciarAplicacion(t);
  const visitante = crearCliente();
  const usuario = await ingresar();
  const { id } = await servicio.crearReserva(reserva, usuario.usuario.id);
  for (const ruta of [
    "/",
    "/reservas?q=ana",
    `/reservas/${id}`,
    "/api/reservas",
    "/api/reservas/consulta?q=ana",
    `/api/reservas/${id}`,
  ]) {
    assert.equal((await visitante.pedir(ruta)).status, 200, ruta);
  }
  for (const ruta of ["/reservas", `/reservas/${id}`]) {
    const publica = await (await visitante.pedir(ruta)).text();
    assert.doesNotMatch(publica, /\/editar|\/eliminar|\/estado"|\/nueva/);
    assert.match(publica, /\/auth\/login/);
    const privada = await (await usuario.pedir(ruta)).text();
    assert.match(privada, /\/editar/);
    assert.match(privada, /action="\/auth\/salir"/);
    assert.ok(privada.includes(credenciales.email));
  }
});

test("con sesión se mantienen el CRUD y las validaciones", async (t) => {
  const { ingresar } = await iniciarAplicacion(t);
  const cliente = await ingresar();
  const creada = await cliente.pedir("/api/reservas", { json: reserva });
  assert.equal(creada.status, 201);
  const { id } = await creada.json();
  const ruta = `/api/reservas/${id}`;
  const ausente = `/api/reservas/${"f".repeat(24)}`;
  for (const [method, destino, json, estado] of [
    ["PUT", ruta, { ...reserva, personas: 4, estado: "pendiente" }, 200],
    ["PATCH", ruta, { estado: "confirmada" }, 200],
    ["PATCH", ruta, { estado: "inventado" }, 400],
    ["POST", "/api/reservas", { ...reserva, personas: 9 }, 400],
    ["PATCH", ausente, { estado: "confirmada" }, 404],
    ["DELETE", ruta, undefined, 204],
    ["DELETE", ruta, undefined, 404],
  ]) {
    const respuesta = await cliente.pedir(destino, { method, json });
    assert.equal(respuesta.status, estado, `${method} ${destino}`);
  }
});
