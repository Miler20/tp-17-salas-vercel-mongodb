const test = require("node:test");
const assert = require("node:assert/strict");
const { iniciarAplicacion } = require("./aplicacion");

const ausente = "f".repeat(24);
const ana = {
  estudiante: "Ana Ejemplo",
  email: "ana@example.com",
  sala: "Sala Norte",
  fecha: "2026-11-11",
  turno: "Mañana",
  personas: 2,
};

async function preparar(t) {
  const { servicio, ingresar } = await iniciarAplicacion(t);
  const { pedir, usuario } = await ingresar();
  const reserva = await servicio.crearReserva(ana, usuario.id);
  const enviar = (ruta, form) => pedir(ruta, { form });
  return { servicio, reserva, enviar, pedir };
}

test("GET estado precarga el valor actual y no escribe", async (t) => {
  const { servicio, reserva, pedir } = await preparar(t);
  const respuesta = await pedir(`/reservas/${reserva.id}/estado`);
  assert.equal(respuesta.status, 200);
  assert.match(await respuesta.text(), /value="pendiente" selected/);
  assert.equal(servicio.llamadas.length, 0);
});

test("POST estado cambia solo estado y responde 303 al detalle", async (t) => {
  const { servicio, reserva, enviar } = await preparar(t);
  const respuesta = await enviar(
    `/reservas/${reserva.id}/estado`,
    "estado=confirmada",
  );
  assert.equal(respuesta.status, 303);
  assert.equal(respuesta.headers.get("location"), `/reservas/${reserva.id}`);
  assert.deepEqual(servicio.llamadas, [
    { nombre: "modificar", datos: { estado: "confirmada" } },
  ]);
  assert.deepEqual(await servicio.buscarReservaPorId(reserva.id), {
    ...reserva,
    estado: "confirmada",
  });
});

test("POST estado rechaza entradas inválidas sin escribir", async (t) => {
  const { servicio, reserva, enviar } = await preparar(t);
  for (const cuerpo of [
    "",
    "estado=",
    "estado=inventado",
    "estado=confirmada&personas=5",
    "estado=confirmada&estado=pendiente",
    "personas=5",
  ]) {
    const respuesta = await enviar(`/reservas/${reserva.id}/estado`, cuerpo);
    assert.equal(respuesta.status, 400, cuerpo);
    const html = await respuesta.text();
    assert.ok(html.includes(`action="/reservas/${reserva.id}/estado"`));
    assert.match(html, /role="alert"/);
  }
  assert.equal(servicio.llamadas.length, 0);
  assert.deepEqual(await servicio.buscarReservaPorId(reserva.id), reserva);
});

test("un ValidationError del esquema vuelve a la pantalla de estado", async (t) => {
  const { servicio, reserva, enviar } = await preparar(t);
  servicio.modificarReserva = async () => {
    const error = new Error("Rechazado por el esquema");
    error.name = "ValidationError";
    error.errors = { estado: {} };
    throw error;
  };
  const respuesta = await enviar(
    `/reservas/${reserva.id}/estado`,
    "estado=confirmada",
  );
  assert.equal(respuesta.status, 400);
  const html = await respuesta.text();
  assert.ok(html.includes(`action="/reservas/${reserva.id}/estado"`));
  assert.match(html, /value="confirmada" selected/);
});

test("GET eliminar muestra los datos y no borra", async (t) => {
  const { servicio, reserva, pedir } = await preparar(t);
  const respuesta = await pedir(`/reservas/${reserva.id}/eliminar`);
  assert.equal(respuesta.status, 200);
  const html = await respuesta.text();
  for (const dato of [ana.estudiante, ana.sala, ana.fecha, ana.turno]) {
    assert.ok(html.includes(dato), dato);
  }
  assert.ok(html.includes(reserva.id));
  assert.match(html, /permanente/);
  assert.deepEqual(await servicio.buscarReservaPorId(reserva.id), reserva);
});

test("POST eliminar exige únicamente confirmar=si", async (t) => {
  const { servicio, reserva, enviar } = await preparar(t);
  for (const cuerpo of [
    "",
    "confirmar=no",
    "confirmar=si&otro=1",
    "confirmar=si&confirmar=si",
  ]) {
    const respuesta = await enviar(`/reservas/${reserva.id}/eliminar`, cuerpo);
    assert.equal(respuesta.status, 400, cuerpo);
  }
  assert.deepEqual(await servicio.buscarReservaPorId(reserva.id), reserva);
});

test("POST eliminar responde 303 al listado y 404 al repetir", async (t) => {
  const { servicio, reserva, enviar } = await preparar(t);
  const ruta = `/reservas/${reserva.id}/eliminar`;
  const primera = await enviar(ruta, "confirmar=si");
  assert.equal(primera.status, 303);
  assert.equal(primera.headers.get("location"), "/reservas");
  assert.equal((await enviar(ruta, "confirmar=si")).status, 404);
  assert.equal(await servicio.contarReservas(), 0);
});

test("ID inválido da 400 e ID ausente da 404 sin recrear", async (t) => {
  const { servicio, enviar, pedir } = await preparar(t);
  for (const [id, estado] of [
    ["abc", 400],
    [ausente, 404],
  ]) {
    for (const [accion, cuerpo] of [
      ["estado", "estado=confirmada"],
      ["eliminar", "confirmar=si"],
    ]) {
      const ruta = `/reservas/${id}/${accion}`;
      assert.equal((await pedir(ruta)).status, estado, `GET ${ruta}`);
      assert.equal((await enviar(ruta, cuerpo)).status, estado, `POST ${ruta}`);
    }
  }
  assert.equal(await servicio.contarReservas(), 1);
});
