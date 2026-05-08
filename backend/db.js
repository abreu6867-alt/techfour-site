const { Pool } = require("pg");

const pool = new Pool({
  user: "postgres",
  host: "localhost",
  database: "forja_db",
  password: "forja0283",
  port: 5432,
});

pool.connect((err, client, release) => {
  if (err) {
    return console.error("Erro ao conectar no PostgreSQL:", err.message);
  }

  console.log("Conectado ao PostgreSQL 🔥");
  release();
});

module.exports = pool;