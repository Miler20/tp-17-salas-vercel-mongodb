const test = require("node:test");
const assert = require("node:assert/strict");
const { credenciales, iniciarAplicacion } = require("./aplicacion");

const otraCuenta = { email: "otra@example.com", clave: "otra-clave-ficticia" };
const datos = {
  estudiante: "Ana Ejemplo",
  email: "contacto@example.com",
  sala: "Sala Norte",
  fecha: "2026-12-02",
  turno: "Mañana",
  personas: 2,
};
const completa = { ...datos, personas: 5, estado: "confirmada" };

async function preparar(t) {
  const app = await iniciarAplicacion(t);
  const duenia = await app.ingresar();
  const ajena = await app.ingresar(otraCuenta);
  const reserva = await app.servicio.crearReserva(datos, duenia.usuario.id);
  return { ...app, duenia, ajena, reserva };
}

test("el alta toma el propietario de la sesión", async (t) => {
  const { duenia, ajena, servicio } = await preparar(t);
  const api = await duenia.pedir("/api/reservas", {
    json: { ...datos, propietario: ajena.usuario.id },
  });
  assert.equal(api.status, 201);
  assert.equal((await api.json()).propietario, duenia.usuario.id);

  await ajena.pedir("/reservas", {
    form: { ...datos, propietario: duenia.usuario.id },
  });
  const ultima = (await servicio.listarReservas()).at(-1);
  assert.equal(ultima.propietario, ajena.usuario.id);
});

test("PUT y PATCH no aceptan cambiar el propietario", async (t) => {
  const { duenia, ajena, reserva, servicio } = await preparar(t);
  const ruta = `/api/reservas/${reserva.id}`;
  const propietario = ajena.usuario.id;
  for (const [method, json, estado] of [
    ["PUT", { ...completa, propietario }, 400],
    ["PATCH", { propietario }, 400],
    ["PUT", completa, 200],
  ]) {
    assert.equal((await duenia.pedir(ruta, { method, json })).status, estado);
  }
  const actual = await servicio.buscarReservaPorId(reserva.id);
  assert.equal(actual.propietario, duenia.usuario.id);
});

test("otra cuenta recibe 403 en la API y en la web, sin cambios", async (t) => {
  const { ajena, reserva, servicio } = await preparar(t);
  const api = `/api/reservas/${reserva.id}`;
  const web = `/reservas/${reserva.id}`;
  for (const [ruta, opciones] of [
    [api, { method: "PUT", json: completa }],
    [api, { method: "PATCH", json: { estado: "confirmada" } }],
    [api, { method: "DELETE" }],
    [`${api}/creador`],
    [`${web}/creador`],
    [`${web}/editar`],
    [`${web}/estado`],
    [`${web}/eliminar`],
    [`${web}/editar`, { form: completa }],
    [`${web}/estado`, { form: { estado: "confirmada" } }],
    [`${web}/eliminar`, { form: { confirmar: "si" } }],
    [`${web}/eliminar`, { form: {} }],
  ]) {
    const respuesta = await ajena.pedir(ruta, opciones);
    assert.equal(respuesta.status, 403, ruta);
    const texto = await respuesta.text();
    if (ruta.startsWith("/api/")) assert.ok(JSON.parse(texto).error);
    else assert.match(texto, /Acceso denegado/);
  }
  assert.deepEqual(await servicio.buscarReservaPorId(reserva.id), reserva);
});

test("una reserva sin propietario se consulta pero no se modifica", async (t) => {
  const { duenia, servicio } = await preparar(t);
  const { id } = await servicio.crearReserva(datos);
  const ruta = `/api/reservas/${id}`;
  assert.equal((await duenia.pedir(ruta)).status, 200);
  const html = await (await duenia.pedir(`/reservas/${id}`)).text();
  assert.doesNotMatch(html, /\/editar/);
  assert.equal((await duenia.pedir(ruta, { method: "DELETE" })).status, 403);
  assert.equal((await servicio.buscarReservaPorId(id)).propietario, null);
});

test("las acciones se muestran solo en reservas propias", async (t) => {
  const { duenia, ajena, reserva } = await preparar(t);
  for (const ruta of ["/reservas", `/reservas/${reserva.id}`]) {
    assert.match(await (await duenia.pedir(ruta)).text(), /\/editar"/);
    const vista = await (await ajena.pedir(ruta)).text();
    assert.doesNotMatch(vista, /\/editar"|\/estado"|\/eliminar"|\/creador"/);
  }
});

test("la cuenta creadora es privada y no incluye el hash", async (t) => {
  const { duenia, reserva, repositorio, crearCliente } = await preparar(t);
  const api = `/api/reservas/${reserva.id}/creador`;
  const web = `/reservas/${reserva.id}/creador`;
  assert.deepEqual(await (await duenia.pedir(api)).json(), {
    reserva: reserva.id,
    creador: { id: duenia.usuario.id, email: credenciales.email },
  });
  assert.ok(
    (await (await duenia.pedir(web)).text()).includes(credenciales.email),
  );

  const visitante = crearCliente();
  assert.equal((await visitante.pedir(api)).status, 401);
  assert.equal((await visitante.pedir(web)).status, 303);
  for (const ruta of ["/reservas", "/api/reservas", "/api/reservas/consulta"]) {
    const texto = await (await visitante.pedir(ruta)).text();
    assert.ok(!texto.includes(credenciales.email), ruta);
    assert.ok(!texto.includes("claveHash"), ruta);
  }

  repositorio.usuarios.delete(credenciales.email);
  assert.equal((await (await duenia.pedir(api)).json()).creador, null);
  const ausente = await duenia.pedir(web);
  assert.equal(ausente.status, 200);
  assert.match(await ausente.text(), /ya no está disponible/);
});

test("toda escritura exige el token CSRF de la sesión", async (t) => {
  const { duenia, ajena, reserva, servicio } = await preparar(t);
  const id = reserva.id;
  const tokenAjeno = await ajena.obtenerToken();
  for (const csrf of [null, "incorrecto", "ñ".repeat(32), tokenAjeno]) {
    for (const [ruta, opciones] of [
      ["/api/auth/registro", { json: otraCuenta }],
      ["/api/auth/login", { json: credenciales }],
      ["/api/auth/salir", { method: "POST" }],
      ["/api/reservas", { json: datos }],
      [`/api/reservas/${id}`, { method: "PUT", json: completa }],
      [`/api/reservas/${id}`, { method: "PATCH", json: { personas: 6 } }],
      [`/api/reservas/${id}`, { method: "DELETE" }],
      ["/auth/registro", { form: otraCuenta }],
      ["/auth/login", { form: credenciales }],
      ["/auth/salir", { method: "POST" }],
      ["/reservas", { form: datos }],
      [`/reservas/${id}/editar`, { form: completa }],
      [`/reservas/${id}/estado`, { form: { estado: "confirmada" } }],
      [`/reservas/${id}/eliminar`, { form: { confirmar: "si" } }],
    ]) {
      // Un encabezado HTTP no admite la ñ: ese caso se prueba en formularios.
      if (csrf?.startsWith("ñ") && ruta.startsWith("/api/")) continue;
      const respuesta = await duenia.pedir(ruta, { ...opciones, csrf });
      assert.equal(respuesta.status, 403, ruta);
    }
  }
  assert.equal((await duenia.pedir("/api/auth/sesion")).status, 200);
  assert.equal(await servicio.contarReservas(), 1);
  assert.deepEqual(await servicio.buscarReservaPorId(id), reserva);
});

test("la API no acepta el token en el cuerpo ni la web en el encabezado", async (t) => {
  const { duenia, base, reserva } = await preparar(t);
  const _csrf = await duenia.obtenerToken();
  const json = { ...datos, _csrf };
  const api = await duenia.pedir("/api/reservas", { json, csrf: null });
  assert.equal(api.status, 403);
  const web = await fetch(`${base}/reservas/${reserva.id}/eliminar`, {
    method: "POST",
    headers: { Cookie: duenia.cookie, "X-CSRF-Token": _csrf },
    body: new URLSearchParams({ confirmar: "si" }),
  });
  assert.equal(web.status, 403);
});

test("el token cambia al ingresar y al salir", async (t) => {
  const { crearCliente } = await iniciarAplicacion(t);
  const cliente = crearCliente();
  await cliente.pedir("/api/auth/registro", { json: credenciales });
  const anonimo = await cliente.obtenerToken();
  assert.equal(await cliente.obtenerToken(), anonimo);
  await cliente.pedir("/api/auth/login", { json: credenciales });
  const conSesion = await cliente.obtenerToken();
  assert.notEqual(conSesion, anonimo);
  const opciones = { json: datos, csrf: anonimo };
  assert.equal((await cliente.pedir("/api/reservas", opciones)).status, 403);
  await cliente.pedir("/api/auth/salir", { method: "POST" });
  assert.notEqual(await cliente.obtenerToken(), conSesion);
});

test("cada formulario POST incluye el token de la sesión", async (t) => {
  const { duenia, reserva, crearCliente } = await preparar(t);
  const id = reserva.id;
  const visitante = crearCliente();
  for (const [cliente, ruta] of [
    [visitante, "/auth/login"],
    [visitante, "/auth/registro"],
    [duenia, "/reservas/nueva"],
    [duenia, `/reservas/${id}/editar`],
    [duenia, `/reservas/${id}/estado`],
    [duenia, `/reservas/${id}/eliminar`],
  ]) {
    const html = await (await cliente.pedir(ruta)).text();
    const token = await cliente.obtenerToken();
    const formularios = html.split(/<form\b/).slice(1);
    const post = formularios.filter((f) => /^[^>]*method="post"/.test(f));
    assert.ok(post.length > 0, ruta);
    for (const formulario of post) {
      assert.ok(formulario.includes(`name="_csrf" value="${token}"`), ruta);
    }
  }
});

test("las consultas públicas no crean sesiones", async (t) => {
  const { crearCliente } = await iniciarAplicacion(t);
  const visitante = crearCliente();
  for (const ruta of ["/", "/reservas", "/api/reservas", "/no-existe"]) {
    await visitante.pedir(ruta);
    assert.equal(visitante.cookie, null, ruta);
  }
});

test("cinco fallos bloquean los dos logins con 429", async (t) => {
  const { crearCliente } = await iniciarAplicacion(t);
  const cliente = crearCliente();
  await cliente.pedir("/api/auth/registro", { json: credenciales });
  const mala = { ...credenciales, clave: "clave-equivocada" };

  // Ni un ingreso correcto, ni un formato inválido, ni un token faltante cuentan.
  await cliente.pedir("/api/auth/login", { json: credenciales });
  await cliente.pedir("/api/auth/login", { json: {} });
  await cliente.pedir("/api/auth/login", { json: mala, csrf: null });

  for (const [ruta, opciones] of [
    ["/api/auth/login", { json: mala }],
    ["/auth/login", { form: mala }],
    ["/api/auth/login", { json: mala }],
    ["/auth/login", { form: mala }],
    ["/api/auth/login", { json: mala }],
  ]) {
    assert.equal((await cliente.pedir(ruta, opciones)).status, 401);
  }
  for (const cuenta of [mala, credenciales]) {
    const api = await cliente.pedir("/api/auth/login", { json: cuenta });
    assert.equal(api.status, 429);
    assert.ok((await api.json()).error);
    assert.ok(api.headers.has("retry-after"));
    const web = await cliente.pedir("/auth/login", { form: cuenta });
    assert.equal(web.status, 429);
    assert.match(await web.text(), /Demasiados intentos/);
  }
  assert.equal((await cliente.pedir("/reservas")).status, 200);
});

test("Helmet agrega cabeceras sin bloquear los estilos", async (t) => {
  const { crearCliente } = await iniciarAplicacion(t);
  const cliente = crearCliente();
  const pagina = await cliente.pedir("/reservas");
  const politica = pagina.headers.get("content-security-policy");
  assert.match(politica, /default-src 'self'/);
  assert.doesNotMatch(politica, /upgrade-insecure-requests/);
  assert.equal(pagina.headers.get("x-content-type-options"), "nosniff");
  assert.equal(pagina.headers.get("x-powered-by"), null);
  assert.equal(pagina.headers.get("strict-transport-security"), null);
  const [, css] = (await pagina.text()).match(/href="(\/css\/[^"]+)"/);
  const estilos = await cliente.pedir(css);
  assert.equal(estilos.status, 200);
  assert.match(estilos.headers.get("content-type"), /text\/css/);
});
