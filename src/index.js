const { esErrorConfiguracion } = require("./config/entorno");
const {
  desconectarBaseDatos,
  mostrarErrorConexion,
} = require("./config/base-datos");
const { prepararAplicacion } = require("./inicio");

async function main() {
  // Primero conectamos, después abrimos la página.
  const { app, puerto } = await prepararAplicacion();
  const servidor = app.listen(puerto, () => {
    console.log(`Aplicación disponible en http://localhost:${puerto}`);
  });

  let cerrando = false;
  function cerrar() {
    if (cerrando) return;
    cerrando = true;
    servidor.close(async () => {
      try {
        await desconectarBaseDatos();
      } catch (error) {
        console.error("Error al cerrar:", error.name);
        process.exitCode = 1;
      }
    });
  }
  process.once("SIGINT", cerrar);
  process.once("SIGTERM", cerrar);
  servidor.on("error", (error) => {
    console.error("Error de servidor:", error.code);
    process.exitCode = 1;
    desconectarBaseDatos().catch(() => {
      process.exitCode = 1;
    });
  });
}

main().catch((error) => {
  if (esErrorConfiguracion(error)) console.error(error.message);
  else mostrarErrorConexion(error);
  process.exitCode = 1;
});
