const test = require("node:test");
const assert = require("node:assert/strict");
const { iniciarAplicacion } = require("./aplicacion");
const { crearServicioClima } = require("../src/servicios/clima");
const { leerConfiguracion } = require("../src/config/entorno");

// Respuesta con la estructura de Open-Meteo. Ninguna prueba usa internet.
const respuestaProveedor = {
  current_units: { temperature_2m: "°C", wind_speed_10m: "km/h" },
  current: {
    time: "2026-12-10T09:30",
    temperature_2m: 18.4,
    wind_speed_10m: 7.2,
  },
};

function crearExterno(solicitar, espera) {
  return { modo: "externo", solicitar, espera };
}

// No contesta nunca: solo termina cuando la señal corta la espera.
function solicitarSinRespuesta(direccion, { signal }) {
  return new Promise((resolve, reject) => {
    const limite = setTimeout(
      () => reject(new Error("La señal no cortó")),
      2000,
    );
    signal.addEventListener("abort", () => {
      clearTimeout(limite);
      reject(signal.reason);
    });
  });
}

test("éxito: el modo externo elige hora, temperatura y viento", async () => {
  const pedidos = [];
  const solicitar = async (direccion, opciones) => {
    pedidos.push({ direccion, opciones });
    return Response.json(respuestaProveedor);
  };
  const clima = await crearServicioClima(crearExterno(solicitar)).consultar();
  assert.deepEqual(clima, {
    localidad: "Ciudad de Buenos Aires",
    hora: "2026-12-10 09:30",
    temperatura: 18.4,
    unidadTemperatura: "°C",
    viento: 7.2,
    unidadViento: "km/h",
    fuente: "Open-Meteo",
  });
  assert.equal(pedidos.length, 1);
  const [{ direccion, opciones }] = pedidos;
  assert.equal(direccion.origin, "https://api.open-meteo.com");
  assert.equal(
    direccion.searchParams.get("current"),
    "temperature_2m,wind_speed_10m",
  );
  assert.ok(opciones.signal instanceof AbortSignal);
});

test("el modo local no llama a solicitar", async () => {
  const solicitar = () => assert.fail("No debe usar la red");
  const servicio = crearServicioClima({ modo: "local", solicitar });
  assert.equal((await servicio.consultar()).fuente, "Ejemplo local");
});

for (const [caso, solicitar, estado] of [
  ["error HTTP 500", async () => new Response("", { status: 500 }), 502],
  ["falta la temperatura", async () => Response.json({ current: {} }), 502],
  ["el cuerpo no es JSON", async () => new Response("<html>"), 502],
  ["red caída", async () => Promise.reject(new TypeError("fetch failed")), 502],
  ["espera agotada", solicitarSinRespuesta, 504],
]) {
  test(`fallo: ${caso} responde ${estado} en la web y la API`, async (t) => {
    const clima = crearExterno(solicitar, 50);
    const { crearCliente } = await iniciarAplicacion(t, { clima });
    const visitante = crearCliente();
    const api = await visitante.pedir("/api/clima");
    assert.equal(api.status, estado);
    const { error } = await api.json();
    assert.match(error, /servicio de clima/);
    const web = await visitante.pedir("/clima");
    assert.equal(web.status, estado);
    assert.ok((await web.text()).includes(error));
    // El fallo del clima no afecta a las reservas.
    assert.equal((await visitante.pedir("/reservas")).status, 200);
  });
}

for (const [modo, clima, rotulo] of [
  ["local", undefined, /Valores ficticios/],
  [
    "externo",
    crearExterno(async () => Response.json(respuestaProveedor)),
    /href="https:\/\/open-meteo\.com\/"/,
  ],
]) {
  test(`modo ${modo}: la vista y el JSON muestran lo mismo`, async (t) => {
    const { crearCliente } = await iniciarAplicacion(t, { clima });
    const visitante = crearCliente();
    const api = await visitante.pedir("/api/clima");
    assert.equal(api.status, 200);
    const datos = await api.json();
    assert.equal(datos.esEjemplo, modo === "local");
    const web = await visitante.pedir("/clima");
    assert.equal(web.status, 200);
    const html = await web.text();
    for (const valor of [
      datos.localidad,
      datos.hora,
      `${datos.temperatura} ${datos.unidadTemperatura}`,
      `${datos.viento} ${datos.unidadViento}`,
      datos.fuente,
      datos.aviso,
    ]) {
      assert.ok(html.includes(valor), valor);
    }
    assert.match(html, rotulo);
    assert.equal(visitante.cookie, null); // Lectura pública, sin sesión.
  });
}

test("CLIMA_MODO es local si falta y rechaza otros valores", () => {
  assert.equal(leerConfiguracion({}).modoClima, "local");
  assert.equal(
    leerConfiguracion({ CLIMA_MODO: "externo" }).modoClima,
    "externo",
  );
  assert.throws(() => leerConfiguracion({ CLIMA_MODO: "otro" }), /CLIMA_MODO/);
});
