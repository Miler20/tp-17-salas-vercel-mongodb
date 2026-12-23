const { promisify } = require("node:util");
const { obtenerToken } = require("../middleware/csrf");

async function abrirSesion(req, usuario) {
  // Un ID nuevo al ingresar evita reutilizar uno conocido de antes.
  // El token CSRF anterior también deja de valer.
  await promisify(req.session.regenerate).call(req.session);
  req.session.usuario = usuario;
  // Se responde recién cuando la sesión quedó guardada en MongoDB.
  await promisify(req.session.save).call(req.session);
}

async function cerrarSesion(req, res) {
  const { path, httpOnly, sameSite, secure } = req.session.cookie;
  await promisify(req.session.destroy).call(req.session);
  res.clearCookie("reservas.sid", { path, httpOnly, sameSite, secure });
}

function crearControladorAuth(servicioUsuarios) {
  // El manejador de errores usa este contexto para volver al formulario.
  // Nunca incluye la clave.
  function recordarFormulario(req, res, vista, titulo) {
    const email = typeof req.body?.email === "string" ? req.body.email : "";
    res.locals.formularioAuth = { vista, titulo, email };
  }

  function mostrarRegistro(req, res) {
    res.render("auth/registro", {
      titulo: "Crear cuenta",
      error: null,
      email: "",
    });
  }

  async function registrarWeb(req, res) {
    recordarFormulario(req, res, "auth/registro", "Crear cuenta");
    const { email } = await servicioUsuarios.registrar(req.body);
    res
      .status(201)
      .render("auth/registro-correcto", { titulo: "Cuenta creada", email });
  }

  async function registrarApi(req, res) {
    res.status(201).json(await servicioUsuarios.registrar(req.body));
  }

  function mostrarLogin(req, res) {
    res.render("auth/login", { titulo: "Ingresar", error: null, email: "" });
  }

  async function ingresarWeb(req, res) {
    recordarFormulario(req, res, "auth/login", "Ingresar");
    await abrirSesion(req, await servicioUsuarios.autenticar(req.body));
    res.redirect(303, "/reservas");
  }

  async function ingresarApi(req, res) {
    const usuario = await servicioUsuarios.autenticar(req.body);
    await abrirSesion(req, usuario);
    res.json(usuario);
  }

  function entregarTokenApi(req, res) {
    res.set("Cache-Control", "no-store");
    res.json({ csrfToken: obtenerToken(req) });
  }

  function mostrarSesionApi(req, res) {
    const { usuario } = req.session;
    if (!usuario) {
      return res.status(401).json({ error: "No hay una sesión iniciada." });
    }
    res.json({ id: usuario.id, email: usuario.email });
  }

  async function salirWeb(req, res) {
    await cerrarSesion(req, res);
    res.redirect(303, "/reservas");
  }

  async function salirApi(req, res) {
    await cerrarSesion(req, res);
    res.status(204).end();
  }

  return {
    mostrarRegistro,
    registrarWeb,
    registrarApi,
    mostrarLogin,
    ingresarWeb,
    ingresarApi,
    entregarTokenApi,
    mostrarSesionApi,
    salirWeb,
    salirApi,
  };
}

module.exports = { crearControladorAuth };
