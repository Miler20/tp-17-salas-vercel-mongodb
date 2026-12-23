const { readFile } = require("node:fs/promises");
const path = require("node:path");

const RUTA_EJEMPLO = path.join(__dirname, "..", "datos", "clima-ejemplo.json");
const ESPERA_MAXIMA = 5000;
const ciudad = {
  nombre: "Ciudad de Buenos Aires",
  latitud: -34.61,
  longitud: -58.38,
  zonaHoraria: "America/Argentina/Buenos_Aires",
};

// El estado es el que responden la web y la API: 502 si el proveedor falla o
// envía datos que no sirven, 504 si no contesta a tiempo.
function crearErrorClima(mensaje, estado, causa) {
  return Object.assign(new Error(mensaje, { cause: causa }), {
    codigo: "CLIMA_NO_DISPONIBLE",
    estado,
  });
}

function crearDireccion() {
  const direccion = new URL("https://api.open-meteo.com/v1/forecast");
  direccion.search = new URLSearchParams({
    latitude: ciudad.latitud,
    longitude: ciudad.longitud,
    current: "temperature_2m,wind_speed_10m",
    timezone: ciudad.zonaHoraria,
  });
  return direccion;
}

// De toda la respuesta se eligen hora, temperatura y viento.
function elegirDatos(datos, fuente) {
  const actual = datos?.current;
  const unidades = datos?.current_units;
  const valido =
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(actual?.time) &&
    Number.isFinite(actual.temperature_2m) &&
    Number.isFinite(actual.wind_speed_10m) &&
    typeof unidades?.temperature_2m === "string" &&
    typeof unidades.wind_speed_10m === "string";
  if (!valido) {
    throw crearErrorClima("El servicio de clima envió datos inválidos.", 502);
  }
  return {
    localidad: ciudad.nombre,
    hora: actual.time.replace("T", " "),
    temperatura: actual.temperature_2m,
    unidadTemperatura: unidades.temperature_2m,
    viento: actual.wind_speed_10m,
    unidadViento: unidades.wind_speed_10m,
    fuente,
  };
}

// solicitar es fetch en la aplicación y una función de prueba en los tests.
function crearServicioClima({
  modo = "local",
  solicitar = fetch,
  espera = ESPERA_MAXIMA,
} = {}) {
  async function leerEjemplo() {
    return JSON.parse(await readFile(RUTA_EJEMPLO, "utf8"));
  }

  async function consultarProveedor() {
    try {
      // La señal corta tanto la conexión como la lectura del cuerpo.
      const respuesta = await solicitar(crearDireccion(), {
        signal: AbortSignal.timeout(espera),
      });
      if (!respuesta.ok) {
        throw crearErrorClima("El servicio de clima respondió con error.", 502);
      }
      return await respuesta.json();
    } catch (error) {
      if (error.codigo) throw error;
      if (error.name === "TimeoutError") {
        throw crearErrorClima("El servicio de clima tardó demasiado.", 504);
      }
      if (error instanceof SyntaxError) {
        throw crearErrorClima(
          "El servicio de clima envió datos inválidos.",
          502,
        );
      }
      throw crearErrorClima(
        "No se pudo consultar el servicio de clima.",
        502,
        error,
      );
    }
  }

  async function consultar() {
    if (modo === "externo") {
      return elegirDatos(await consultarProveedor(), "Open-Meteo");
    }
    return elegirDatos(await leerEjemplo(), "Ejemplo local");
  }

  return { consultar };
}

module.exports = { crearServicioClima };
