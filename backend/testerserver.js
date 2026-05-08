const express = require("express");
const app = express();

app.get("/", (req, res) => {
  res.send("TESTE OK 🔥");
});

app.listen(3000, () => {
  console.log("TESTE RODANDO NA 3000");

  // 👇 ISSO AQUI É O SEGREDO
  setInterval(() => {}, 1000);
});