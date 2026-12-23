const {
  construirFiltro,
  construirOrden,
} = require("../src/servicios/criterios-reservas");

// Doble del servicio MongoDB: permite probar las rutas sin tocar la base real.
function crearServicioEnMemoria({ buscarCuenta = () => null } = {}) {
  const reservas = new Map();
  const llamadas = [];
  let siguiente = 1;

  function validarId(id) {
    if (!/^[0-9a-f]{24}$/i.test(id)) {
      const error = new Error("ID inválido");
      error.codigo = "ID_INVALIDO";
      throw error;
    }
  }

  async function buscarReservaPorId(id) {
    validarId(id);
    const reserva = reservas.get(id);
    return reserva ? { ...reserva } : null;
  }

  async function buscarReservaPropia(id, usuarioId) {
    const reserva = await buscarReservaPorId(id);
    if (reserva && (!usuarioId || reserva.propietario !== usuarioId)) {
      const error = new Error("Sin permiso");
      error.codigo = "SIN_PERMISO";
      throw error;
    }
    return reserva;
  }

  async function guardar(nombre, id, datos, usuarioId) {
    llamadas.push({ nombre, datos });
    const actual = await buscarReservaPropia(id, usuarioId);
    if (!actual) return null;
    reservas.set(id, { ...actual, ...datos });
    return buscarReservaPorId(id);
  }

  return {
    llamadas,
    buscarReservaPorId,
    buscarReservaPropia,
    consultarCreador: async (id, usuarioId) => {
      const reserva = await buscarReservaPropia(id, usuarioId);
      return reserva && { reserva: id, creador: buscarCuenta(usuarioId) };
    },
    listarReservas: async () => [...reservas.values()],
    contarReservas: async () => reservas.size,
    consultar: async (sala, orden, pagina, limite) => {
      const datos = [...reservas.values()].filter(
        (reserva) => !sala || reserva.sala === sala.trim(),
      );
      const salto = (pagina - 1) * limite;
      return {
        datos: datos.slice(salto, salto + limite),
        pagina,
        limite,
        total: datos.length,
        paginas: Math.ceil(datos.length / limite),
      };
    },
    // Interpreta el mismo filtro y orden que recibe MongoDB.
    buscar: async (criterios) => {
      const { pagina, limite, orden } = criterios;
      const { estudiante, sala } = construirFiltro(criterios);
      const patron =
        estudiante && new RegExp(estudiante.$regex, estudiante.$options);
      const [[campo, sentido]] = Object.entries(construirOrden(orden));
      const datos = [...reservas.values()]
        .filter((reserva) => !patron || patron.test(reserva.estudiante))
        .filter((reserva) => !sala || reserva.sala === sala)
        .sort((a, b) => {
          if (a[campo] === b[campo]) return a.id < b.id ? -1 : 1;
          return a[campo] < b[campo] ? -sentido : sentido;
        });
      const salto = (pagina - 1) * limite;
      return {
        datos: datos.slice(salto, salto + limite),
        pagina,
        limite,
        total: datos.length,
        paginas: Math.ceil(datos.length / limite),
      };
    },
    crearReserva: async (datos, propietario = null) => {
      const id = String(siguiente++).padStart(24, "0");
      reservas.set(id, { id, propietario, ...datos, estado: "pendiente" });
      return buscarReservaPorId(id);
    },
    reemplazarReserva: (id, datos, usuarioId) =>
      guardar("reemplazar", id, datos, usuarioId),
    modificarReserva: (id, datos, usuarioId) =>
      guardar("modificar", id, datos, usuarioId),
    eliminarReserva: async (id, usuarioId) => {
      const reserva = await buscarReservaPropia(id, usuarioId);
      reservas.delete(id);
      return reserva;
    },
  };
}

module.exports = { crearServicioEnMemoria };
