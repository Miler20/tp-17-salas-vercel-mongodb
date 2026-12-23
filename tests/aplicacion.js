const session = require("express-session");
const { crearApp } = require("../src/app");
const { crearSesiones } = require("../src/config/sesiones");
const { crearServicioUsuarios } = require("../src/servicios/usuarios");
const { crearServicioClima } = require("../src/servicios/clima");
const { crearServicioEnMemoria } = require("./servicio-en-memoria");

const credenciales = {
  email: "pruebas@example.com",
  clave: "clave-ficticia-de-prueba",
};

// Doble del repositorio MongoDB, con el mismo rechazo de emails repetidos.
function crearRepositorioEnMemoria() {
  const usuarios = new Map();
  return {
    usuarios,
    async crear({ email, claveHash }) {
      if (usuarios.has(email)) {
        throw Object.assign(new Error("Duplicado"), { code: 11000 });
      }
      const usuario = { id: String(usuarios.size + 1), email, claveHash };
      usuarios.set(email, usuario);
      return usuario;
    },
    buscarConHash: async (email) => usuarios.get(email) ?? null,
  };
}

// Cliente HTTP que recuerda la cookie, como un navegador.
function crearCliente(base) {
  const cliente = {
    cookie: null,
    usuario: null,
    async obtenerToken() {
      const respuesta = await cliente.pedir("/api/auth/csrf");
      return (await respuesta.json()).csrfToken;
    },
    // Agrega el token vigente a cada escritura. Con csrf se envía otro valor,
    // y con csrf: null no se envía ninguno.
    async pedir(ruta, { form, json, csrf, ...opciones } = {}) {
      const headers = {};
      let body;
      const metodo =
        opciones.method ?? (form !== undefined || json ? "POST" : "GET");
      const token =
        metodo !== "GET" && csrf === undefined
          ? await cliente.obtenerToken()
          : csrf;
      if (cliente.cookie) headers.Cookie = cliente.cookie;
      if (ruta.startsWith("/api/")) {
        if (token) headers["X-CSRF-Token"] = token;
      } else if (metodo !== "GET") {
        body = new URLSearchParams(form);
        if (token) body.append("_csrf", token);
      }
      if (json !== undefined) {
        headers["Content-Type"] = "application/json";
        body = JSON.stringify(json);
      }
      const respuesta = await fetch(base + ruta, {
        ...opciones,
        method: metodo,
        redirect: "manual",
        headers,
        body,
      });
      for (const cookie of respuesta.headers.getSetCookie()) {
        const [par] = cookie.split(";");
        cliente.cookie = par.endsWith("=") ? null : par;
      }
      return respuesta;
    },
  };
  return cliente;
}

// Las pruebas usan memoria para no tocar la base; la aplicación usa MongoDB.
async function iniciarAplicacion(t, { almacen, repositorio, clima } = {}) {
  const usuarios = repositorio ?? crearRepositorioEnMemoria();
  const servicio = crearServicioEnMemoria({
    buscarCuenta(id) {
      const cuenta = [...usuarios.usuarios.values()].find((u) => u.id === id);
      return cuenta ? { id, email: cuenta.email } : null;
    },
  });
  const app = crearApp({
    servicioReservas: servicio,
    servicioUsuarios: crearServicioUsuarios(usuarios, { costo: 4 }),
    servicioClima: crearServicioClima(clima), // Sin opciones: modo local.
    sesiones: crearSesiones({
      almacen: almacen ?? new session.MemoryStore(),
      secreto: "secreto-ficticio-solo-para-pruebas",
      segura: false,
    }),
    formatoRegistro: () => undefined,
  });
  const servidor = app.listen(0);
  await new Promise((resolve) => servidor.once("listening", resolve));
  t.after(() => {
    servidor.close();
    servidor.closeAllConnections();
  });
  const base = `http://localhost:${servidor.address().port}`;

  async function ingresar(cuenta = credenciales) {
    const cliente = crearCliente(base);
    await cliente.pedir("/api/auth/registro", { json: cuenta });
    const respuesta = await cliente.pedir("/api/auth/login", { json: cuenta });
    cliente.usuario = await respuesta.json();
    return cliente;
  }

  return {
    base,
    servicio,
    repositorio: usuarios,
    ingresar,
    crearCliente: () => crearCliente(base),
  };
}

module.exports = {
  credenciales,
  crearRepositorioEnMemoria,
  iniciarAplicacion,
};
