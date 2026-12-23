const bcrypt = require("bcryptjs");

// Servicio compartido por la web y la API. No usa req, res ni sesiones.
function fallar(codigo, mensaje) {
  const error = new Error(mensaje);
  error.codigo = codigo;
  throw error;
}

function leerCredenciales(datos) {
  const { email, clave, ...extras } = datos ?? {};
  if (
    typeof email !== "string" ||
    typeof clave !== "string" ||
    Object.keys(extras).length > 0
  ) {
    fallar("USUARIO_INVALIDO", "Enviá solamente email y clave, como texto.");
  }

  // Solo se normaliza el email: la clave se usa tal como se escribió.
  const emailNormalizado = email.trim().toLowerCase();
  if (
    emailNormalizado.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailNormalizado)
  ) {
    fallar("USUARIO_INVALIDO", "Ingresá un email válido.");
  }
  if ([...clave].length < 12) {
    fallar("USUARIO_INVALIDO", "La clave debe tener al menos 12 caracteres.");
  }
  // bcrypt ignora lo que pasa de 72 bytes; una tilde o un emoji ocupan varios.
  if (Buffer.byteLength(clave, "utf8") > 72) {
    fallar(
      "USUARIO_INVALIDO",
      "La clave es demasiado larga (máximo 72 bytes).",
    );
  }
  return { email: emailNormalizado, clave };
}

function crearServicioUsuarios(repositorio, { costo = 12 } = {}) {
  async function registrar(datos) {
    const { email, clave } = leerCredenciales(datos);
    const claveHash = await bcrypt.hash(clave, costo);
    try {
      const usuario = await repositorio.crear({ email, claveHash });
      return { id: usuario.id, email: usuario.email };
    } catch (error) {
      // 11000: el índice único de MongoDB rechazó el email.
      if (error.code !== 11000) throw error;
      return fallar("EMAIL_DUPLICADO", "Ya existe una cuenta con ese email.");
    }
  }

  async function autenticar(datos) {
    const { email, clave } = leerCredenciales(datos);
    const usuario = await repositorio.buscarConHash(email);
    const coincide =
      usuario !== null && (await bcrypt.compare(clave, usuario.claveHash));
    if (!coincide) {
      fallar("CREDENCIALES_INCORRECTAS", "Email o clave incorrectos.");
    }
    return { id: usuario.id, email: usuario.email };
  }

  return { registrar, autenticar };
}

module.exports = { crearServicioUsuarios, leerCredenciales };
