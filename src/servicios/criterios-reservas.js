// Criterios de consulta compartidos por GET /reservas y GET /api/reservas/consulta.
const permitidos = ["q", "sala", "orden", "pagina", "limite"];

// Cada opción pública se traduce a campos conocidos; _id desempata.
const ordenes = {
  estudiante: { estudiante: 1, _id: 1 },
  "personas-asc": { personas: 1, _id: 1 },
  "personas-desc": { personas: -1, _id: 1 },
};

function rechazar(mensaje) {
  const error = new Error(mensaje);
  error.codigo = "CRITERIO_INVALIDO";
  throw error;
}

function leerTexto(valor, nombre, maximo) {
  const texto = valor.trim();
  if (texto.length > maximo) {
    rechazar(`${nombre} admite hasta ${maximo} caracteres.`);
  }
  return texto;
}

function leerEntero(valor, nombre, maximo) {
  const numero = /^\d+$/.test(valor) ? Number(valor) : NaN;
  if (!(numero >= 1 && numero <= maximo)) {
    rechazar(`${nombre} debe ser un entero entre 1 y ${maximo}.`);
  }
  return numero;
}

function leerCriterios(query) {
  for (const [clave, valor] of Object.entries(query)) {
    if (!permitidos.includes(clave)) rechazar("Hay un parámetro desconocido.");
    // Un parámetro repetido llega como array.
    if (typeof valor !== "string") rechazar(`${clave} debe enviarse una vez.`);
  }

  const {
    q = "",
    sala = "",
    orden = "estudiante",
    pagina = "1",
    limite = "2",
  } = query;

  if (!Object.hasOwn(ordenes, orden)) rechazar("El orden no es válido.");

  return {
    q: leerTexto(q, "q", 60),
    sala: leerTexto(sala, "sala", 80),
    orden,
    pagina: leerEntero(pagina, "pagina", 1000),
    limite: leerEntero(limite, "limite", 20),
  };
}

// Anula el significado especial de los signos: "A+B" busca exactamente eso.
function escaparTexto(texto) {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function construirFiltro({ q, sala }) {
  const filtro = {};
  if (q) filtro.estudiante = { $regex: escaparTexto(q), $options: "i" };
  if (sala) filtro.sala = sala;
  return filtro;
}

function construirOrden(orden) {
  return ordenes[orden];
}

module.exports = { leerCriterios, construirFiltro, construirOrden };
