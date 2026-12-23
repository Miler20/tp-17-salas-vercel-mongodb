const { Usuario } = require("../modelos/usuario");

// Operaciones MongoDB que necesita el servicio de usuarios.
function crearRepositorioUsuariosMongo() {
  return {
    // Espera a que exista el índice único de email.
    async preparar() {
      await Usuario.init();
    },

    async crear({ email, claveHash }) {
      const documento = await Usuario.create({ email, claveHash });
      return { id: documento._id.toString(), email: documento.email };
    },

    async buscarConHash(email) {
      const documento = await Usuario.findOne({ email })
        .select("+claveHash")
        .lean();
      if (!documento) return null;
      return {
        id: documento._id.toString(),
        email: documento.email,
        claveHash: documento.claveHash,
      };
    },
  };
}

module.exports = { crearRepositorioUsuariosMongo };
