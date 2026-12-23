# TP 17 - Reservas de salas publicada en Vercel

Continuación del TP 16. La aplicación se publica en Vercel y usa la misma base de Atlas. Cuentas, permisos, token CSRF y clima funcionan igual que en la PC.

**Aplicación:** https://tp-17-salas-vercel-mongodb-chi.vercel.app

## Instalación

Requiere Node.js 22 o superior y una base en MongoDB Atlas Free (base `reservas_salas_u16`).

1. Copiar `.env.example` como `.env`.
2. Generar un secreto y pegarlo en `SESSION_SECRET`:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

3. Completar `MONGODB_URI` con los datos propios.
4. Ejecutar:

```bash
npm ci
npm run check
node --env-file=.env scripts/comprobar-conexion.js
npm start
```

5. Abrir `http://localhost:3000`.

`npm run check` revisa formato, lint y pruebas automáticas. Para correr solo las pruebas: `npm test`. Usan memoria y respuestas simuladas: no tocan la base ni necesitan internet.

| Variable | Uso |
|---|---|
| `PORT` | Puerto local. Predeterminado: 3000. |
| `NODE_ENV` | `development` en local (HTTP). En Vercel no hace falta cargarla. |
| `MONGODB_URI` | Conexión privada a Atlas. |
| `SESSION_SECRET` | Firma las cookies de sesión. Mínimo 32 caracteres. |
| `CLIMA_MODO` | `local` (predeterminado) o `externo`. |

`.env` está excluido de Git.

## Publicación en Vercel

- `app.js` exporta Express y no abre un puerto. La primera solicitud conecta con Atlas y las siguientes reutilizan esa conexión. Si la conexión falla, responde 503 y la próxima solicitud vuelve a intentar.
- `src/inicio.js` tiene el inicio común. Lo usan `app.js` en Vercel y `src/index.js` en la PC.
- `vercel.json` ejecuta `npm test` al construir: si una prueba falla, no se publica. También incluye las vistas y el JSON de clima. Vercel sirve `public/` por su cuenta.
- En Vercel la aplicación confía en el proxy (`trust proxy`). Sin eso, la cookie segura no se enviaría y no se podría ingresar.

Para probar la misma entrada en la PC:

```bash
npm run start:entrada
```

Variables en Vercel, entorno Production: `MONGODB_URI`, `SESSION_SECRET` y `CLIMA_MODO=local`. Atlas tiene que aceptar conexiones desde Vercel, que en el plan Hobby no usa una IP fija.

El contador de ingresos fallidos está en la memoria de cada instancia, así que en Vercel puede reiniciarse o no compartirse entre instancias.

## Verificaciones sobre la versión publicada

| Comprobación | Resultado |
|---|---|
| Versión publicada | https://tp-17-salas-vercel-mongodb-chi.vercel.app, 23/12/2026, commit `91a6ae2`. Los commits posteriores solo cambian este README |
| Consulta | `GET /reservas` y `GET /api/reservas/consulta`: 200 en las dos, con la reserva «Ana Alba 5c728b» |
| Reserva conocida del TP 16 | `GET /api/reservas/6b2c2ed6af70633cac014df4`: 200, Ana Uno, Sala Norte, confirmada |
| Alta desde el formulario web | ID `6b2c3b99042bdbf5f086ac33`, estado inicial pendiente |
| PATCH con la cuenta dueña | 200, estado confirmada. Al recargar la página de la reserva se ve confirmada |
| PATCH con otra cuenta | 403. Al consultarla después, la reserva seguía pendiente |
| Colección de Postman | Reserva `6b2c3ba8374ece333f4068bb`: de pendiente a confirmada, PATCH 200. 9 comprobaciones aprobadas |
| Clima en modo local | `GET /clima` y `GET /api/clima`: 200 en las dos, 24.5 °C, fuente «Ejemplo local» |
| Pruebas al construir | 59 aprobadas en Vercel |

El alta, los permisos y el clima se comprobaron con `scripts/verificar-publicacion.js`, que envía los mismos formularios y solicitudes por HTTP. La colección de Postman se ejecutó con Newman, su ejecutor por consola.

El recorrido se puede repetir con:

```bash
node scripts/verificar-publicacion.js https://tp-17-salas-vercel-mongodb-chi.vercel.app
```

Crea dos cuentas ficticias con claves al azar y deja una reserva confirmada. No muestra claves, cookies ni tokens.

## Clima de la ciudad

| Ruta | Respuesta |
|---|---|
| `GET /clima` | Vista EJS |
| `GET /api/clima` | JSON |

Las dos son lecturas públicas: no piden sesión ni token.

### Elegir el modo

Se cambia `CLIMA_MODO` en `.env` y se reinicia el servidor. Con otro valor, la aplicación no inicia y avisa.

- `local`: lee `src/datos/clima-ejemplo.json`, que tiene la estructura de Open-Meteo con valores ficticios. No usa internet. La vista y el JSON los rotulan como ficticios.
- `externo`: consulta [Open-Meteo](https://open-meteo.com/) con `fetch` y espera cinco segundos como máximo. No necesita clave. La vista y el JSON citan la fuente.

La localidad es la Ciudad de Buenos Aires. Se cambia en `ciudad`, dentro de `src/servicios/clima.js`.

Respuesta de `GET /api/clima` en modo local:

```json
{
  "localidad": "Ciudad de Buenos Aires",
  "hora": "2026-12-14 15:00",
  "temperatura": 24.5,
  "unidadTemperatura": "°C",
  "viento": 12.3,
  "unidadViento": "km/h",
  "fuente": "Ejemplo local",
  "esEjemplo": true,
  "aviso": "Valores ficticios de práctica. No son el clima real."
}
```

### Fallos

| Fallo del proveedor | Estado |
|---|---|
| Error HTTP, red caída o datos inválidos | 502 |
| Espera agotada | 504 |

La API responde `{ "error": "..." }` y la web muestra una página con el mismo mensaje. Las reservas siguen funcionando.

## Regla de propiedad

- `propietario` es una referencia obligatoria a `Usuario`. Se toma de la sesión al crear; si el cliente envía ese campo en un alta, se ignora.
- Solo la cuenta creadora puede reemplazar, modificar o eliminar su reserva.
- La decisión está en `src/servicios/reservas-mongo.js`, que usan las dos interfaces. Las escrituras filtran por ID y propietario en la misma operación. Si no hay resultado, el servicio distingue entre reserva inexistente (404) y ajena (403).
- PUT conserva el propietario. PUT y PATCH responden 400 si el cuerpo lo incluye.
- Los botones se muestran solo en reservas propias, pero eso es una ayuda visual: la URL directa también responde 403.

| Situación | API | Web |
|---|---|---|
| Sin sesión | 401 | 303 a `/auth/login` |
| Reserva de otra cuenta | 403 | Página 403 |
| Token CSRF ausente o viejo | 403 | Página 403 |
| Datos o ID inválidos | 400 | 400 |
| Reserva inexistente | 404 | 404 |

**Reservas anteriores sin propietario:** si se copian datos de otra unidad, se pueden consultar, pero nadie puede modificarlas. No se asignan a la cuenta activa. En esta práctica se usó una base nueva y no se borró ninguna anterior.

### populate

La reserva guarda solo el ID de la cuenta. `populate` hace una segunda consulta y reemplaza ese ID por el documento de `Usuario`. Se pide con `select: "email"`, así que el hash nunca sale de la base.

Se usa únicamente en `GET /reservas/:id/creador` y `GET /api/reservas/:id/creador`, visibles solo para el propietario. Si la cuenta ya no existe, `populate` devuelve `null` y se muestra un aviso en lugar de un error.

Las consultas públicas incluyen el ID del propietario, pero no el email de su cuenta. El campo `email` que aparece en una reserva es el dato de contacto que ya tenía el modelo, cargado en el formulario.

## Cookies y token CSRF

El navegador envía la cookie de sesión solo. El token prueba que la solicitud salió de una página de esta aplicación.

1. Al abrir un formulario o pedir `GET /api/auth/csrf`, el servidor crea un token y lo guarda en la sesión.
2. La web lo envía en el campo oculto `_csrf`. La API lo envía en `X-CSRF-Token`.
3. `exigirCsrf` lo compara antes de la sesión y de los validadores, y quita `_csrf` del cuerpo.
4. Al ingresar se genera otra sesión y al salir se destruye. En los dos casos el token anterior deja de valer y hay que pedir uno nuevo.

La cookie `reservas.sid` sigue siendo HttpOnly y SameSite Lax, y las sesiones se guardan en MongoDB. Las consultas públicas no crean sesiones.

## Límite de ingresos

Los dos logins comparten un contador por IP: cinco credenciales incorrectas en quince minutos y 429 a partir del sexto intento, aunque la clave sea correcta.

- El contador está en la memoria del proceso: se borra al reiniciar Node y no se comparte entre varios servidores. No tiene relación con las sesiones, que están en MongoDB.
- Varias personas detrás de una misma red pueden compartir IP y bloquearse entre sí.
- Usar siempre `localhost`: `127.0.0.1` y `::1` cuentan como IP distintas.

## Cabeceras y dependencias

Helmet agrega Content-Security-Policy, `X-Content-Type-Options` y otras cabeceras, y quita `X-Powered-By`. Las opciones que obligan a usar HTTPS se activan solo en producción, tema de la unidad 17.

Resultado de `npm audit` el 23/12/2026:

- `npm audit fix` actualizó `cross-spawn` (herramienta de desarrollo) y `mongoose` sin cambios incompatibles.
- Quedan 3 avisos críticos, todos por el driver `mongodb` 6 que usan `mongoose` y `connect-mongo`. La corrección propuesta exige `connect-mongo` 6, un cambio incompatible, y no se aplicó. Conviene evaluarla antes de un despliegue.

## Pruebas con Postman

Importar `postman/TP17-Publicacion.postman_collection.json`. Completar las variables `baseUrl`, `email`, `clave` e `idReserva` con una cuenta propia y una reserva pendiente de esa cuenta. No exportar ni compartir la colección con la clave cargada.

1. `GET /api/auth/csrf`: guarda el token. Postman conserva la cookie.
2. `POST /api/auth/login` con `X-CSRF-Token`.
3. `GET /api/auth/csrf` otra vez: el token anterior ya no sirve.
4. `PATCH /api/reservas/{{idReserva}}` con `{"estado":"confirmada"}`: 200.
5. Recargar la reserva en el navegador.

## Archivos principales

- `app.js` y `vercel.json`: entrada y configuración de Vercel.
- `src/inicio.js`: conexión y armado de la aplicación.
- `scripts/verificar-publicacion.js`: recorrido sobre la versión publicada.
- `tests/entrada.test.js`: entrada nueva y cookie segura detrás del proxy.
- `src/servicios/clima.js`: modo local y externo, límite de espera y elección de datos.
- `src/datos/clima-ejemplo.json`: JSON de práctica.
- `src/controladores/clima.js`: presentación común de la web y la API.
- `views/clima/actual.ejs`: pantalla de clima.
- `tests/clima.test.js`: éxito y fallos con `solicitar` reemplazado.

- `src/modelos/reserva.js`: referencia `propietario`.
- `src/servicios/reservas-mongo.js`: regla de propiedad y lectura con populate.
- `src/middleware/csrf.js`: creación y comprobación del token.
- `src/middleware/limite-ingresos.js`: contador compartido.
- `src/config/cabeceras.js`: Helmet.
- `views/reservas/creador.ejs`: cuenta creadora.
- `tests/permisos.test.js`: pruebas de propiedad, token, límite y cabeceras.
