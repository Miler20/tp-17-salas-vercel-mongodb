const mongoose = require("mongoose");

const usuarioSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, unique: true },
    // select: false evita que el hash aparezca en las consultas normales.
    claveHash: { type: String, required: true, select: false },
  },
  { collection: "usuarios" },
);

const Usuario = mongoose.model("Usuario", usuarioSchema);
module.exports = { Usuario };
