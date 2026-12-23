const { leerCriterios } = require("../servicios/criterios-reservas");

// Cada enlace repite los criterios y cambia solamente la página.
function crearEnlaces({ q, sala, orden, limite, pagina }, paginas) {
  const enlace = (destino) =>
    `/reservas?${new URLSearchParams({ q, sala, orden, limite, pagina: destino })}`;
  return {
    primera: enlace(1),
    anterior: pagina > 1 && pagina <= paginas ? enlace(pagina - 1) : null,
    siguiente: pagina < Math.min(paginas, 1000) ? enlace(pagina + 1) : null,
  };
}

function crearControladorReservas(servicioReservas) {
  function mostrarInicio(req, res) {
    res.render("inicio", { titulo: "Reservas de salas de estudio" });
  }

  async function mostrarEstado(req, res) {
    res.json({
      servicio: "activo",
      reservas: await servicioReservas.contarReservas(),
      solicitudId: res.locals.solicitudId,
    });
  }

  async function listar(req, res) {
    const criterios = leerCriterios(req.query);
    const { datos, total, pagina, paginas } =
      await servicioReservas.buscar(criterios);
    res.render("reservas/lista", {
      titulo: "Reservas",
      reservas: datos,
      criterios,
      total,
      pagina,
      paginas,
      enlaces: crearEnlaces(criterios, paginas),
    });
  }

  function mostrarFormulario(req, res) {
    res.render("reservas/nueva", {
      titulo: "Nueva reserva",
      error: null,
      valores: {},
    });
  }

  async function mostrarDetalle(req, res) {
    const reserva = await servicioReservas.buscarReservaPorId(req.params.id);
    if (!reserva) {
      return res.status(404).render("no-encontrado", {
        titulo: "Reserva no encontrada",
        mensaje: "No existe una reserva con ese identificador.",
      });
    }
    res.render("reservas/detalle", { titulo: "Detalle de reserva", reserva });
  }

  async function mostrarFormularioEdicion(req, res) {
    const reserva = await servicioReservas.buscarReservaPropia(
      req.params.id,
      req.session.usuario.id,
    );
    if (!reserva) {
      return res.status(404).render("no-encontrado", {
        titulo: "Reserva no encontrada",
        mensaje: "No existe una reserva con ese identificador.",
      });
    }

    res.render("reservas/editar", {
      titulo: "Editar reserva",
      error: null,
      id: reserva.id,
      valores: {
        estudiante: reserva.estudiante,
        email: reserva.email,
        sala: reserva.sala,
        fecha: reserva.fecha,
        turno: reserva.turno,
        personas: String(reserva.personas),
        estado: reserva.estado,
      },
    });
  }

  async function reemplazarDesdeWeb(req, res) {
    const campos = [
      "estudiante",
      "email",
      "sala",
      "fecha",
      "turno",
      "personas",
      "estado",
    ];
    const recibidos = req.body ?? {};
    const valores = {};

    for (const campo of campos) {
      const valor = recibidos[campo];
      valores[campo] = typeof valor === "string" ? valor.trim() : "";
    }

    // Conservamos el contexto para reconstruir el formulario si hay un error.
    res.locals.edicionReserva = { id: req.params.id, valores };

    const claves = Object.keys(recibidos);
    const personasTexto = valores.personas;
    const personas = personasTexto !== "" ? Number(personasTexto) : NaN;
    const salas = ["Sala Norte", "Sala Sur", "Sala Multimedia"];
    const turnos = ["Mañana", "Tarde", "Noche"];
    const estados = ["pendiente", "confirmada"];

    const invalido =
      claves.length !== campos.length ||
      claves.some((campo) => !campos.includes(campo)) ||
      campos.some((campo) => !Object.hasOwn(recibidos, campo)) ||
      campos.some((campo) => typeof recibidos[campo] !== "string") ||
      !valores.estudiante ||
      !valores.email.includes("@") ||
      !salas.includes(valores.sala) ||
      !valores.fecha ||
      !turnos.includes(valores.turno) ||
      personasTexto === "" ||
      !Number.isFinite(personas) ||
      !Number.isInteger(personas) ||
      personas < 1 ||
      personas > 6 ||
      !estados.includes(valores.estado);

    if (invalido) {
      return res.status(400).render("reservas/editar", {
        titulo: "Editar reserva",
        error: "Revisá los siete campos. Todos deben tener valores válidos.",
        id: req.params.id,
        valores,
      });
    }

    const datos = {
      estudiante: valores.estudiante,
      email: valores.email,
      sala: valores.sala,
      fecha: valores.fecha,
      turno: valores.turno,
      personas,
      estado: valores.estado,
    };

    const reserva = await servicioReservas.reemplazarReserva(
      req.params.id,
      datos,
      req.session.usuario.id,
    );

    if (!reserva) {
      return res.status(404).render("no-encontrado", {
        titulo: "Reserva no encontrada",
        mensaje: "No existe una reserva con ese identificador.",
      });
    }

    res.redirect(303, `/reservas/${reserva.id}`);
  }

  function responderReservaAusente(res) {
    return res.status(404).render("no-encontrado", {
      titulo: "Reserva no encontrada",
      mensaje: "No existe una reserva con ese identificador.",
    });
  }

  async function mostrarFormularioEstado(req, res) {
    const reserva = await servicioReservas.buscarReservaPropia(
      req.params.id,
      req.session.usuario.id,
    );
    if (!reserva) return responderReservaAusente(res);

    res.render("reservas/estado", {
      titulo: "Cambiar estado",
      error: null,
      id: reserva.id,
      valores: { estado: reserva.estado },
    });
  }

  async function cambiarEstadoDesdeWeb(req, res) {
    const recibidos = req.body ?? {};
    const claves = Object.keys(recibidos);
    // Un campo repetido llega como array, por eso se exige que sea texto.
    const estado = typeof recibidos.estado === "string" ? recibidos.estado : "";
    const valores = { estado };

    // El manejador de errores usa este contexto para volver a esta pantalla.
    res.locals.cambioEstado = { id: req.params.id, valores };

    const valido =
      claves.length === 1 &&
      claves[0] === "estado" &&
      ["pendiente", "confirmada"].includes(estado);

    if (!valido) {
      return res.status(400).render("reservas/estado", {
        titulo: "Cambiar estado",
        error:
          "Enviá un único campo estado con el valor pendiente o confirmada.",
        id: req.params.id,
        valores,
      });
    }

    // Solo viaja estado: el servicio conserva los otros seis campos.
    const cambios = { estado };
    const reserva = await servicioReservas.modificarReserva(
      req.params.id,
      cambios,
      req.session.usuario.id,
    );
    if (!reserva) return responderReservaAusente(res);

    res.redirect(303, `/reservas/${reserva.id}`);
  }

  async function mostrarConfirmacionEliminar(req, res) {
    const reserva = await servicioReservas.buscarReservaPropia(
      req.params.id,
      req.session.usuario.id,
    );
    if (!reserva) return responderReservaAusente(res);

    res.render("reservas/eliminar", {
      titulo: "Eliminar reserva",
      error: null,
      reserva,
    });
  }

  async function eliminarDesdeWeb(req, res) {
    const recibidos = req.body ?? {};
    const claves = Object.keys(recibidos);
    const confirmado =
      claves.length === 1 &&
      claves[0] === "confirmar" &&
      recibidos.confirmar === "si";

    if (!confirmado) {
      // Se vuelve a leer la reserva para mostrar otra vez qué se eliminaría.
      const reserva = await servicioReservas.buscarReservaPropia(
        req.params.id,
        req.session.usuario.id,
      );
      if (!reserva) return responderReservaAusente(res);
      return res.status(400).render("reservas/eliminar", {
        titulo: "Eliminar reserva",
        error: "Falta una confirmación válida. La reserva no se eliminó.",
        reserva,
      });
    }

    const eliminada = await servicioReservas.eliminarReserva(
      req.params.id,
      req.session.usuario.id,
    );
    if (!eliminada) return responderReservaAusente(res);

    // El detalle ya no existe, por eso se vuelve al listado.
    res.redirect(303, "/reservas");
  }

  async function mostrarCreador(req, res) {
    const consulta = await servicioReservas.consultarCreador(
      req.params.id,
      req.session.usuario.id,
    );
    if (!consulta) return responderReservaAusente(res);
    res.render("reservas/creador", {
      titulo: "Cuenta creadora",
      id: consulta.reserva,
      creador: consulta.creador,
    });
  }

  async function obtenerCreadorApi(req, res) {
    const consulta = await servicioReservas.consultarCreador(
      req.params.id,
      req.session.usuario.id,
    );
    if (!consulta)
      return res.status(404).json({ error: "Reserva no encontrada." });
    res.json(consulta);
  }

  async function crear(req, res) {
    // El propietario sale de la sesión, nunca del formulario.
    await servicioReservas.crearReserva(
      req.reservaValidada,
      req.session.usuario.id,
    );
    res.redirect("/reservas");
  }

  async function listarApi(req, res) {
    const parametrosPermitidos = ["sala", "orden", "pagina", "limite"];

    const parametrosRecibidos = Object.keys(req.query);

    if (
      parametrosRecibidos.some(
        (parametro) => !parametrosPermitidos.includes(parametro),
      )
    ) {
      return res.status(400).json({ error: "Parámetro desconocido." });
    }

    const sala = req.query.sala;
    const orden = req.query.orden ?? "estudiante";
    const paginaTexto = req.query.pagina ?? "1";
    const limiteTexto = req.query.limite ?? "2";

    if (sala !== undefined && typeof sala !== "string") {
      return res.status(400).json({ error: "Sala repetida." });
    }

    if (sala !== undefined && !sala.trim()) {
      return res.status(400).json({ error: "Sala vacía." });
    }

    if (typeof orden !== "string") {
      return res.status(400).json({ error: "Orden repetido." });
    }

    if (!["estudiante", "personas-asc", "personas-desc"].includes(orden)) {
      return res.status(400).json({ error: "Orden no válido." });
    }

    if (typeof paginaTexto !== "string" || !paginaTexto.trim()) {
      return res.status(400).json({ error: "Página no válida." });
    }

    if (typeof limiteTexto !== "string" || !limiteTexto.trim()) {
      return res.status(400).json({ error: "Límite no válido." });
    }

    const pagina = Number(paginaTexto);
    const limite = Number(limiteTexto);

    if (!Number.isInteger(pagina) || pagina < 1 || pagina > 1000) {
      return res.status(400).json({ error: "Página fuera de rango." });
    }

    if (!Number.isInteger(limite) || limite < 1 || limite > 20) {
      return res.status(400).json({ error: "Límite fuera de rango." });
    }

    const resultado = await servicioReservas.consultar(
      sala,
      orden,
      pagina,
      limite,
    );

    res.json(resultado);
  }

  async function consultarApi(req, res) {
    res.json(await servicioReservas.buscar(leerCriterios(req.query)));
  }

  async function obtenerApi(req, res) {
    const reserva = await servicioReservas.buscarReservaPorId(req.params.id);
    if (!reserva)
      return res.status(404).json({ error: "Reserva no encontrada." });
    res.json(reserva);
  }

  async function crearApi(req, res) {
    const reserva = await servicioReservas.crearReserva(
      req.reservaValidada,
      req.session.usuario.id,
    );
    res.location(`/api/reservas/${reserva.id}`).status(201).json(reserva);
  }

  async function reemplazarApi(req, res) {
    const reserva = await servicioReservas.reemplazarReserva(
      req.params.id,
      req.datosActualizacion,
      req.session.usuario.id,
    );
    if (!reserva)
      return res.status(404).json({ error: "Reserva no encontrada." });
    res.json(reserva);
  }

  async function modificarApi(req, res) {
    const reserva = await servicioReservas.modificarReserva(
      req.params.id,
      req.datosActualizacion,
      req.session.usuario.id,
    );
    if (!reserva)
      return res.status(404).json({ error: "Reserva no encontrada." });
    res.json(reserva);
  }

  async function eliminarApi(req, res) {
    const reserva = await servicioReservas.eliminarReserva(
      req.params.id,
      req.session.usuario.id,
    );
    if (!reserva)
      return res.status(404).json({ error: "Reserva no encontrada." });
    res.status(204).end();
  }

  return {
    mostrarInicio,
    mostrarEstado,
    listar,
    mostrarFormulario,
    mostrarDetalle,
    mostrarFormularioEdicion,
    reemplazarDesdeWeb,
    mostrarFormularioEstado,
    cambiarEstadoDesdeWeb,
    mostrarConfirmacionEliminar,
    eliminarDesdeWeb,
    mostrarCreador,
    crear,
    listarApi,
    consultarApi,
    obtenerApi,
    obtenerCreadorApi,
    crearApi,
    reemplazarApi,
    modificarApi,
    eliminarApi,
  };
}

module.exports = { crearControladorReservas };
