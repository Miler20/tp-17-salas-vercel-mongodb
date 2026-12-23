// Repite el recorrido de la consigna sobre la dirección indicada.
// Uso: node scripts/verificar-publicacion.js https://mi-proyecto.vercel.app
// Crea dos cuentas ficticias con claves al azar, que no se muestran ni se
// guardan, y deja una reserva confirmada para poder consultarla.
const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");

const base = new URL(process.argv[2] ?? "http://localhost:3000").origin;
const marca = randomBytes(3).toString("hex");
const crearCuenta = (nombre) => ({
  email: `${nombre}.${marca}@example.com`,
  clave: randomBytes(18).toString("base64url"),
});
const reserva = {
  estudiante: `Ana Alba ${marca}`,
  email: "ana.alba@example.com",
  sala: "Sala Norte",
  fecha: "2026-12-28",
  turno: "Mañana",
  personas: "2",
};

function anotar(comprobacion, resultado) {
  console.log(`| ${comprobacion} | ${resultado} |`);
}

// Cada cliente conserva su cookie, como el navegador y Postman.
function crearCliente() {
  let cookie = null;
  async function pedir(
    metodo,
    ruta,
    esperado,
    { json, form, token, fallo } = {},
  ) {
    const headers = {};
    let body;
    if (cookie) headers.Cookie = cookie;
    if (token) headers["X-CSRF-Token"] = token;
    if (form) body = new URLSearchParams(form);
    if (json) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(json);
    }
    const respuesta = await fetch(base + ruta, {
      method: metodo,
      redirect: "manual",
      headers,
      body,
    });
    for (const recibida of respuesta.headers.getSetCookie()) {
      if (base.startsWith("https:")) assert.match(recibida, /; Secure/i);
      cookie = recibida.split(";")[0];
    }
    const texto = await respuesta.text();
    assert.equal(respuesta.status, esperado, fallo ?? `${metodo} ${ruta}`);
    const esJson = respuesta.headers.get("content-type")?.includes("json");
    return esJson ? JSON.parse(texto) : texto;
  }
  return {
    pedir,
    async escribir(metodo, ruta, esperado, json) {
      const { csrfToken } = await pedir("GET", "/api/auth/csrf", 200);
      return pedir(metodo, ruta, esperado, { json, token: csrfToken });
    },
    async enviar(pagina, ruta, esperado, campos) {
      const html = await pedir("GET", pagina, 200);
      const [, _csrf] = html.match(/name="_csrf" value="([0-9a-f]+)"/);
      return pedir("POST", ruta, esperado, { form: { ...campos, _csrf } });
    },
  };
}

async function main() {
  const web = crearCliente();
  const postman = crearCliente();
  const otra = crearCliente();
  const visitante = crearCliente();
  const duenia = crearCuenta("duenia");
  const ajena = crearCuenta("ajena");
  console.log(`Dirección: ${base}\n\n| Comprobación | Resultado |\n|---|---|`);

  await web.enviar("/auth/registro", "/auth/registro", 201, duenia);
  await web.enviar("/auth/login", "/auth/login", 303, duenia);
  await web.enviar("/reservas/nueva", "/reservas", 302, reserva);
  const q = new URLSearchParams({ q: reserva.estudiante });
  const consulta = await visitante.pedir(
    "GET",
    `/api/reservas/consulta?${q}`,
    200,
  );
  assert.equal(consulta.total, 1);
  const [{ id, estado }] = consulta.datos;
  assert.equal(estado, "pendiente");
  anotar("Alta desde la web", `ID ${id}, estado ${estado}`);

  const listado = await visitante.pedir("GET", `/reservas?${q}`, 200);
  assert.ok(listado.includes(reserva.estudiante));
  anotar(
    "GET /reservas y GET /api/reservas/consulta",
    `200 en las dos, con «${reserva.estudiante}»`,
  );

  await otra.escribir("POST", "/api/auth/registro", 201, ajena);
  await otra.escribir("POST", "/api/auth/login", 200, ajena);
  const ruta = `/api/reservas/${id}`;
  const cambio = { estado: "confirmada" };
  await otra.escribir("PATCH", ruta, 403, cambio);
  assert.equal(
    (await visitante.pedir("GET", ruta, 200)).estado,
    "pendiente",
    "El cambio ajeno no debe aplicarse",
  );
  anotar("PATCH con otra cuenta", "403; la reserva sigue pendiente");

  await postman.escribir("POST", "/api/auth/login", 200, duenia);
  const cambiada = await postman.escribir("PATCH", ruta, 200, cambio);
  assert.equal(cambiada.estado, "confirmada");
  anotar("PATCH con la cuenta dueña", "200, estado confirmada");
  const detalle = await web.pedir("GET", `/reservas/${id}`, 200);
  assert.match(detalle, /confirmada/i);
  anotar("Detalle al recargar la web", "Muestra confirmada");

  const clima = await visitante.pedir("GET", "/api/clima", 200);
  const vista = await visitante.pedir("GET", "/clima", 200);
  const temperatura = `${clima.temperatura} ${clima.unidadTemperatura}`;
  assert.ok(vista.includes(temperatura) && vista.includes(clima.fuente));
  anotar(
    "GET /clima y GET /api/clima",
    `200 en las dos: ${temperatura}, fuente ${clima.fuente}`,
  );
  const estilos = await visitante.pedir("GET", "/css/estilos.css", 200);
  assert.ok(estilos.includes(".encabezado"));
  anotar("GET /css/estilos.css", "200");
  console.log("\nTodo correcto.");
}

main().catch((error) => {
  console.error("\nFALLÓ:", error.message);
  process.exitCode = 1;
});
