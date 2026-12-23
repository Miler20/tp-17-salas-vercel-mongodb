// La vista y el JSON salen de este mismo objeto, por eso muestran lo mismo.
function presentarClima(datos) {
  const esEjemplo = datos.fuente !== "Open-Meteo";
  return {
    ...datos,
    esEjemplo,
    aviso: esEjemplo
      ? "Valores ficticios de práctica. No son el clima real."
      : "Datos meteorológicos de Open-Meteo.com.",
  };
}

function crearControladorClima(servicioClima) {
  async function mostrar(req, res) {
    res.render("clima/actual", {
      titulo: "Clima en la ciudad",
      clima: presentarClima(await servicioClima.consultar()),
    });
  }

  async function obtenerApi(req, res) {
    res.json(presentarClima(await servicioClima.consultar()));
  }

  return { mostrar, obtenerApi };
}

module.exports = { crearControladorClima };
