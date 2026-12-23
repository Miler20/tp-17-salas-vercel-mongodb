// Abre en la PC la misma entrada que usa Vercel.
// Uso: npm run start:entrada
const app = require("../app");

const puerto = Number(process.env.PORT ?? 3000);
app.listen(puerto, () => {
  console.log(`Entrada de Vercel en http://localhost:${puerto}`);
});
