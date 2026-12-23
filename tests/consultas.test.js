const test = require("node:test");
const assert = require("node:assert/strict");
const {
  leerCriterios,
  construirFiltro,
} = require("../src/servicios/criterios-reservas");
const { iniciarAplicacion } = require("./aplicacion");

const datos = [
  ["Ana Alba", "ana.alba@example.com", "Sala Norte", 1],
  ["Ana Berta", "ana.berta@example.com", "Sala Norte", 2],
  ["Ana Clara", "ana.clara@example.com", "Sala Norte", 3],
  ["Ana Diana", "ana.diana@example.com", "Sala Sur", 4],
  ["Bruno Ejemplo", "bruno@example.com", "Sala Norte", 2],
  ["Carla (A+B)", "carla@example.com", "Sala Sur", 1],
];

async function preparar(t) {
  const { base, servicio } = await iniciarAplicacion(t);
  for (const [estudiante, email, sala, personas] of datos) {
    await servicio.crearReserva({
      estudiante,
      email,
      sala,
      fecha: "2026-11-18",
      turno: "Mañana",
      personas,
    });
  }
  const pedir = async (ruta, query) => {
    const respuesta = await fetch(`${base}${ruta}?${query}`);
    const texto = await respuesta.text();
    return { estado: respuesta.status, tipo: respuesta.headers, texto };
  };
  return {
    api: async (query = "") => {
      const { estado, texto } = await pedir("/api/reservas/consulta", query);
      return { estado, ...JSON.parse(texto) };
    },
    web: async (query = "") => {
      const { estado, texto } = await pedir("/reservas", query);
      const html = texto.replaceAll("&amp;", "&");
      const ids = [...html.matchAll(/\/reservas\/(\w+)">Ver detalle/g)];
      return { estado, html, ids: ids.map((coincidencia) => coincidencia[1]) };
    },
    base,
  };
}

test("leerCriterios aplica valores predeterminados y trim", () => {
  assert.deepEqual(leerCriterios({}), {
    q: "",
    sala: "",
    orden: "estudiante",
    pagina: 1,
    limite: 2,
  });
  const criterios = leerCriterios({ q: " ana ", sala: " Sala Norte " });
  assert.equal(criterios.q, "ana");
  assert.equal(criterios.sala, "Sala Norte");
  assert.equal(leerCriterios({ q: "a".repeat(60) }).q.length, 60);
});

test("leerCriterios rechaza entradas fuera del contrato", () => {
  for (const query of [
    { q: ["ana", "bruno"] },
    { q: { $ne: "" } },
    { "q[$ne]": "x" },
    { otro: "1" },
    { q: "a".repeat(61) },
    { sala: "a".repeat(81) },
    { orden: "" },
    { orden: "toString" },
    { pagina: "" },
    { pagina: "0" },
    { pagina: "1.5" },
    { pagina: "1001" },
    { limite: "0" },
    { limite: "21" },
    { limite: "dos" },
  ]) {
    assert.throws(
      () => leerCriterios(query),
      { codigo: "CRITERIO_INVALIDO" },
      JSON.stringify(query),
    );
  }
});

test("el filtro trata los signos de q como texto literal", () => {
  assert.deepEqual(construirFiltro({ q: "", sala: "" }), {});
  const signos = ".*+?^${}()|[]\\";
  const { $regex, $options } = construirFiltro({ q: signos }).estudiante;
  assert.ok(new RegExp($regex, $options).test(`x${signos}x`));
  assert.ok(!new RegExp($regex, $options).test("Ana Alba"));
});

test("API: conteos, filtros combinados y páginas", async (t) => {
  const { api } = await preparar(t);
  const inicial = await api();
  assert.equal(inicial.estado, 200);
  assert.equal(inicial.datos.length, 2);
  assert.deepEqual(
    [inicial.total, inicial.pagina, inicial.limite, inicial.paginas],
    [6, 1, 2, 3],
  );
  for (const [query, total] of [
    ["q=ana", 4],
    ["q=ANA&sala=Sala+Norte", 3],
    ["q=A%2BB", 1],
    ["q=%5B", 0],
    ["q=.*", 0],
    ["q=&sala=", 6],
    ["sala=Inexistente", 0],
    ["sala=Sala", 0],
  ]) {
    const respuesta = await api(query);
    assert.equal(respuesta.estado, 200, query);
    assert.equal(respuesta.total, total, query);
    assert.equal(respuesta.paginas, Math.ceil(total / 2), query);
  }
  const base = "q=ana&sala=Sala+Norte&orden=personas-asc&limite=2&pagina=";
  const personas = async (pagina) =>
    (await api(base + pagina)).datos.map((reserva) => reserva.personas);
  assert.deepEqual(await personas(1), [1, 2]);
  assert.deepEqual(await personas(2), [3]);
  assert.deepEqual(await personas(3), []);
  const descendente = await api("orden=personas-desc&limite=20");
  assert.deepEqual(
    descendente.datos.map((reserva) => reserva.personas),
    [4, 3, 2, 2, 1, 1],
  );
});

test("la web muestra las mismas reservas que la API", async (t) => {
  const { api, web } = await preparar(t);
  for (const query of [
    "",
    "q=ana&sala=Sala+Norte&orden=personas-asc&pagina=2",
    "q=A%2BB",
    "orden=personas-desc&limite=5",
  ]) {
    const esperado = (await api(query)).datos.map((reserva) => reserva.id);
    assert.deepEqual((await web(query)).ids, esperado, query);
  }
});

test("los enlaces conservan criterios y aparecen cuando corresponde", async (t) => {
  const { web } = await preparar(t);
  const criterios = "q=ana&sala=Sala+Norte&orden=personas-asc&limite=1";
  const enlace = (pagina) => `href="/reservas?${criterios}&pagina=${pagina}"`;

  const primera = (await web(criterios)).html;
  assert.ok(primera.includes(enlace(2)));
  assert.ok(!primera.includes(">Anterior<"));

  const segunda = (await web(`${criterios}&pagina=2`)).html;
  assert.ok(segunda.includes(enlace(1)) && segunda.includes(enlace(3)));
  assert.ok(segunda.includes('value="ana"'));
  assert.ok(!segunda.includes('name="pagina"'));

  const ultima = (await web(`${criterios}&pagina=3`)).html;
  assert.ok(ultima.includes(enlace(2)) && !ultima.includes(">Siguiente<"));

  assert.ok((await web("q=a%2B&limite=1")).html.includes('value="a+"'));
});

test("la web distingue sin coincidencias y página fuera de resultados", async (t) => {
  const { web } = await preparar(t);
  const vacia = await web("q=ZZZsincoincidencias");
  assert.equal(vacia.estado, 200);
  assert.match(vacia.html, /No hay coincidencias/);
  assert.match(vacia.html, /value="ZZZsincoincidencias"/);

  const fuera = await web("q=ana&sala=Sala+Norte&pagina=3&limite=2");
  assert.equal(fuera.estado, 200);
  assert.match(fuera.html, /fuera de los resultados/);
  assert.ok(
    fuera.html.includes(
      'href="/reservas?q=ana&sala=Sala+Norte&orden=estudiante&limite=2&pagina=1"',
    ),
  );
  assert.doesNotMatch(fuera.html, /Página 3 de|>Anterior<|>Siguiente</);
});

test("los criterios inválidos dan 400 JSON en la API y HTML en la web", async (t) => {
  const { api, web } = await preparar(t);
  for (const query of [
    "pagina=0",
    "pagina=1.5",
    "limite=21",
    "orden=inventado",
    "orden=",
    "q=ana&q=bruno",
    "otro=1",
    "q[$ne]=x",
  ]) {
    const json = await api(query);
    assert.equal(json.estado, 400, query);
    assert.ok(json.error, query);
    const pagina = await web(query);
    assert.equal(pagina.estado, 400, query);
    assert.match(pagina.html, /href="\/reservas"/);
  }
  assert.equal((await api("q=ana")).estado, 200);
});

test("las rutas heredadas de la API conservan su contrato", async (t) => {
  const { base, api } = await preparar(t);
  const heredada = await fetch(`${base}/api/reservas`).then((r) => r.json());
  assert.deepEqual(Object.keys(heredada), [
    "datos",
    "pagina",
    "limite",
    "total",
    "paginas",
  ]);
  assert.equal((await fetch(`${base}/api/reservas?q=ana`)).status, 400);
  const [reserva] = (await api()).datos;
  const detalle = await fetch(`${base}/api/reservas/${reserva.id}`);
  assert.deepEqual(await detalle.json(), reserva);
});
