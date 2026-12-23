const mongoose = require("mongoose");
const { Reserva } = require("../modelos/reserva");
const { construirFiltro, construirOrden } = require("./criterios-reservas");

function representar(documento) {
  return {
    id: documento._id.toString(),
    // Las reservas anteriores a este TP no tienen propietario.
    propietario: documento.propietario?.toString() ?? null,
    estudiante: documento.estudiante,
    email: documento.email,
    sala: documento.sala,
    fecha: documento.fecha,
    turno: documento.turno,
    personas: documento.personas,
    estado: documento.estado,
  };
}

function crearServicioReservasMongo() {
  function validarId(id) {
    if (!mongoose.isObjectIdOrHexString(id)) {
      const error = new Error("ID inválido");
      error.codigo = "ID_INVALIDO";
      throw error;
    }
  }

  function rechazarPermiso() {
    const error = new Error("Solo la cuenta creadora puede hacer esto.");
    error.codigo = "SIN_PERMISO";
    throw error;
  }

  // Toda escritura busca por ID y propietario a la vez.
  function filtroPropio(id, usuarioId) {
    validarId(id);
    if (!usuarioId) rechazarPermiso();
    return { _id: id, propietario: usuarioId };
  }

  // Sin resultado hay dos casos: la reserva no existe (null) o es ajena.
  async function resolverEscritura(id, documento) {
    if (documento) return representar(documento);
    if (await Reserva.exists({ _id: id })) rechazarPermiso();
    return null;
  }

  async function listarReservas() {
    const documentos = await Reserva.find().lean();
    return documentos.map(representar);
  }

  async function consultar(sala, orden = "estudiante", pagina = 1, limite = 2) {
    const filtro = {};

    if (sala) {
      filtro.sala = sala.trim();
    }

    let criterioOrden;

    if (orden === "estudiante") {
      criterioOrden = { estudiante: 1, _id: 1 };
    } else if (orden === "personas-asc") {
      criterioOrden = { personas: 1, _id: 1 };
    } else if (orden === "personas-desc") {
      criterioOrden = { personas: -1, _id: 1 };
    }

    const salto = (pagina - 1) * limite;

    const total = await Reserva.countDocuments(filtro);

    const documentos = await Reserva.find(filtro)
      .sort(criterioOrden)
      .skip(salto)
      .limit(limite)
      .select("propietario estudiante email sala fecha turno personas estado")
      .lean();

    return {
      datos: documentos.map(representar),
      pagina,
      limite,
      total,
      paginas: Math.ceil(total / limite),
    };
  }

  async function buscar(criterios) {
    const { orden, pagina, limite } = criterios;
    const filtro = construirFiltro(criterios);
    // El total usa el mismo filtro que la página de datos.
    const total = await Reserva.countDocuments(filtro);
    const documentos = await Reserva.find(filtro)
      .sort(construirOrden(orden))
      .skip((pagina - 1) * limite)
      .limit(limite)
      .lean();

    return {
      datos: documentos.map(representar),
      pagina,
      limite,
      total,
      paginas: Math.ceil(total / limite),
    };
  }

  async function contarReservas() {
    return Reserva.countDocuments();
  }

  async function buscarReservaPorId(id) {
    validarId(id);
    const documento = await Reserva.findById(id).lean();
    return documento ? representar(documento) : null;
  }

  async function buscarReservaPropia(id, usuarioId) {
    const documento = await Reserva.findOne(filtroPropio(id, usuarioId)).lean();
    return resolverEscritura(id, documento);
  }

  // Lectura privada: populate trae la cuenta y select deja pasar solo el email.
  async function consultarCreador(id, usuarioId) {
    const reserva = await buscarReservaPropia(id, usuarioId);
    if (!reserva) return null;
    const documento = await Reserva.findOne(filtroPropio(id, usuarioId))
      .select("propietario")
      .populate({ path: "propietario", select: "email" })
      .lean();
    const cuenta = documento?.propietario;
    return {
      reserva: reserva.id,
      creador: cuenta
        ? { id: cuenta._id.toString(), email: cuenta.email }
        : null,
    };
  }

  async function crearReserva(datos, usuarioId) {
    const documento = await Reserva.create({
      propietario: usuarioId,
      estudiante: datos.estudiante,
      email: datos.email,
      sala: datos.sala,
      fecha: datos.fecha,
      turno: datos.turno,
      personas: datos.personas,
    });
    return representar(documento);
  }

  async function reemplazarReserva(id, datos, usuarioId) {
    const documento = await Reserva.findOneAndUpdate(
      filtroPropio(id, usuarioId),
      {
        $set: {
          estudiante: datos.estudiante,
          email: datos.email,
          sala: datos.sala,
          fecha: datos.fecha,
          turno: datos.turno,
          personas: datos.personas,
          estado: datos.estado,
        },
      },
      {
        new: true,
        runValidators: true,
        upsert: false,
      },
    ).lean();
    return resolverEscritura(id, documento);
  }

  async function modificarReserva(id, datos, usuarioId) {
    const documento = await Reserva.findOneAndUpdate(
      filtroPropio(id, usuarioId),
      { $set: datos },
      {
        new: true,
        runValidators: true,
        upsert: false,
      },
    ).lean();
    return resolverEscritura(id, documento);
  }

  async function eliminarReserva(id, usuarioId) {
    const documento = await Reserva.findOneAndDelete(
      filtroPropio(id, usuarioId),
    ).lean();
    return resolverEscritura(id, documento);
  }

  return {
    listarReservas,
    consultar,
    buscar,
    contarReservas,
    buscarReservaPorId,
    buscarReservaPropia,
    consultarCreador,
    crearReserva,
    reemplazarReserva,
    modificarReserva,
    eliminarReserva,
  };
}

module.exports = { crearServicioReservasMongo };
