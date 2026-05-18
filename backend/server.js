const express = require("express");
const cors = require("cors");
const { Pool } = require("pg");
const mercadopago = require("mercadopago");
const nodemailer = require("nodemailer");

const app = express();

app.use(cors());
app.use(express.json());

console.log("SERVIDOR NOVO RODANDO");

// MERCADO PAGO
const client = new mercadopago.MercadoPagoConfig({
  accessToken: "APP_USR-6882725003276418-040921-32a991923b743f6c56b673d93e03e6ae-3325866157"
});

// BANCO
const db = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: {
    rejectUnauthorized: false
  }
});

// E-MAIL
const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: "pedropaulofariasdasilva4@gmail.com",
    pass: "avxbtaosjylzysxw"
  }
});

async function enviarEmailRastreio(clienteEmail, nomeCliente, transportadora, codigo, previsao) {
  try {
    await transporter.sendMail({
      from: '"Forja Run" <pedropaulofariasdasilva4@gmail.com>',
      to: clienteEmail,
      subject: "Seu pedido Forja Run foi enviado!",
      html: `
        <h2>Olá, ${nomeCliente}!</h2>
        <p>Seu pedido foi enviado com sucesso.</p>
        <p><strong>Transportadora:</strong> ${transportadora}</p>
        <p><strong>Código de rastreio:</strong> ${codigo}</p>
        <p><strong>Previsão de entrega:</strong> ${previsao}</p>
        <br>
        <p>Obrigado por comprar na Forja Run 🔥</p>
      `
    });

    console.log("Email enviado com sucesso para:", clienteEmail);
  } catch (error) {
    console.error("Erro ao enviar email:", error.message);
  }
}

db.connect()
  .then(() => {
    console.log("Conectado ao PostgreSQL 🔥");
  })
  .catch((err) => {
    console.error("Erro ao conectar no PostgreSQL:", err.message);
  });

// ROTAS BÁSICAS
app.get("/", (req, res) => {
  res.send("Backend da Forja rodando 🚀");
});

app.get("/api/status", (req, res) => {
  res.json({
    mensagem: "API da Forja funcionando 🚀"
  });
});

// FEEDBACK — só salva no banco, sem e-mail aqui
app.post("/api/feedback", async (req, res) => {
  const { email, rating, comment } = req.body;

  try {
    const result = await db.query(
      "INSERT INTO feedbacks (email, rating, comment) VALUES ($1, $2, $3) RETURNING *",
      [email, rating, comment]
    );

    res.json({
      success: true,
      feedback: result.rows[0]
    });
  } catch (error) {
    console.error("Erro ao salvar feedback:", error.message);
    res.status(500).json({
      error: "Erro ao salvar feedback"
    });
  }
});

// CRIAR PAGAMENTO
app.post("/create-payment", async (req, res) => {
  try {
    const { cart, cliente } = req.body;

    if (!cart || !Array.isArray(cart) || cart.length === 0) {
      return res.status(400).json({ error: "Carrinho inválido" });
    }

    console.log("CARRINHO", cart);
    console.log("CLIENTE", cliente);

    const produtosFixos = {
      "camiseta-forja": {
        nome: "Camiseta Performance Forja Run",
        preco: 89.90
      },
      "bone-forja": {
        nome: "Boné Performance Forja Run",
        preco: 119.90
      }
    };

    let valor = 0;
    const produtosDetalhados = [];

    for (const item of cart) {
      const produto = produtosFixos[item.id];

      if (!produto) {
        return res.status(400).json({ error: "Produto inválido" });
      }

      const quantidade = Number(item.quantity);

      if (!quantidade || quantidade <= 0 || quantidade > 4) {
        return res.status(400).json({ error: "Quantidade inválida" });
      }

      valor += produto.preco * quantidade;

      produtosDetalhados.push({
        id: item.id,
        nome: produto.nome,
        quantidade,
        tamanho: item.size || "Único",
        preco_unitario: produto.preco
      });
    }

    const frete = 18.90;
    valor += frete;

    if (cliente) {
      await db.query(
        `INSERT INTO pedidos
          (nome, email, cpf, telefone, cep, endereco, complemento, produtos, valor_total, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          cliente.nome,
          cliente.email,
          cliente.cpf,
          cliente.telefone,
          cliente.cep,
          cliente.endereco,
          cliente.complemento,
          JSON.stringify(produtosDetalhados),
          valor,
          "pendente"
        ]
      );
    }

    const preference = new mercadopago.Preference(client);

    const result = await preference.create({
      body: {
        items: [
          {
            title: "Compra Forja Run",
            quantity: 1,
            unit_price: Number(valor.toFixed(2))
          }
        ]
      }
    });

    res.json({
      id: result.id,
      init_point: result.init_point,
      total: valor
    });

  } catch (error) {
    console.error("Erro ao criar pagamento:", error.message);
    res.status(500).json({ error: "Erro ao criar pagamento" });
  }
});

// ATUALIZAR STATUS DO PEDIDO
app.put("/api/pedidos/:id/status", async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    const statusPermitidos = ["pendente", "pago", "separando", "enviado", "entregue", "cancelado"];

    if (!statusPermitidos.includes(status)) {
      return res.status(400).json({ error: "Status inválido" });
    }

    const result = await db.query(
      "UPDATE pedidos SET status = $1 WHERE id = $2 RETURNING *",
      [status, id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Pedido não encontrado" });
    }

    res.json({
      success: true,
      pedido: result.rows[0]
    });

  } catch (error) {
    console.error("Erro ao atualizar status:", error.message);
    res.status(500).json({ error: "Erro ao atualizar status" });
  }
});

// LISTAR PEDIDOS
app.get("/api/pedidos", async (req, res) => {
  try {
    const result = await db.query(
      "SELECT * FROM pedidos ORDER BY created_at DESC"
    );

    res.json(result.rows);
  } catch (error) {
    console.error("Erro ao buscar pedidos:", error);
    res.status(500).json({ error: "Erro ao buscar pedidos" });
  }
});

// ATUALIZAR RASTREIO — salva e envia e-mail ao cliente
app.put("/api/pedidos/:id/rastreio", async (req, res) => {
  try {
    const { id } = req.params;
    const { transportadora, codigo_rastreio, previsao_entrega } = req.body;

    const result = await db.query(
      `UPDATE pedidos
       SET transportadora = $1,
           codigo_rastreio = $2,
           previsao_entrega = $3
       WHERE id = $4
       RETURNING *`,
      [transportadora, codigo_rastreio, previsao_entrega, id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Pedido não encontrado" });
    }

    const pedido = result.rows[0];

    // Envia e-mail usando pedido.nome (coluna correta do banco)
    await enviarEmailRastreio(
      pedido.email,
      pedido.nome,
      pedido.transportadora,
      pedido.codigo_rastreio,
      pedido.previsao_entrega
    );

    res.json({
      success: true,
      pedido
    });
  } catch (error) {
    console.error("Erro ao atualizar rastreio:", error.message);
    res.status(500).json({ error: "Erro ao atualizar rastreio" });
  }
});

// WEBHOOK MERCADO PAGO
app.post("/webhook/mercadopago", async (req, res) => {
  try {
    console.log("Webhook recebido:", req.body);

    const paymentId = req.body?.data?.id;

    if (!paymentId) {
      return res.sendStatus(200);
    }

    const payment = new mercadopago.Payment(client);
    const paymentData = await payment.get({ id: paymentId });

    if (paymentData.status === "approved") {
      const externalReference = paymentData.external_reference;

      await db.query(
        `UPDATE pedidos SET status = 'pago' WHERE external_reference = $1`,
        [externalReference]
      );

      console.log("Pedido atualizado para PAGO:", externalReference);
    }

    res.sendStatus(200);

  } catch (error) {
    console.error("Erro no webhook:", error.message);
    res.sendStatus(500);
  }
});

// LISTAR TODOS OS FEEDBACKS PARA O DASHBOARD
app.get("/api/feedbacks", async (req, res) => {
  try {
    const result = await db.query(
      "SELECT * FROM feedbacks ORDER BY created_at DESC"
    );

    res.json(result.rows);
  } catch (error) {
    console.error("Erro ao buscar feedbacks:", error.message);
    res.status(500).json({ error: "Erro ao buscar feedbacks" });
  }
});

// LISTAR SOMENTE FEEDBACKS APROVADOS PARA O SITE
app.get("/api/feedbacks/aprovados", async (req, res) => {
  try {
    const result = await db.query(
      "SELECT * FROM feedbacks WHERE status = 'aprovado' ORDER BY created_at DESC"
    );

    res.json(result.rows);
  } catch (error) {
    console.error("Erro ao buscar feedbacks aprovados:", error.message);
    res.status(500).json({ error: "Erro ao buscar feedbacks aprovados" });
  }
});
app.get('/setup-db', async (req, res) => {
  try {
    await db.query(`
      CREATE TABLE IF NOT EXISTS feedbacks (
        id SERIAL PRIMARY KEY,
        email TEXT NOT NULL,
        rating INTEGER NOT NULL,
        comment TEXT,
        aprovado BOOLEAN DEFAULT false,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        nome VARCHAR(150),
        status VARCHAR(30) DEFAULT 'pendente'
      );
    `);
    res.json({ ok: true, mensagem: 'Tabela feedbacks criada (ou já existia).' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, erro: err.message });
  }
});

app.get('/setup-pedidos', async (req, res) => {
  try {
    await db.query(`
      CREATE TABLE IF NOT EXISTS pedidos (
        id SERIAL PRIMARY KEY,
        nome TEXT,
        email TEXT,
        cpf TEXT,
        telefone TEXT,
        cep TEXT,
        endereco TEXT,
        complemento TEXT,
        produtos JSONB,
        valor_total NUMERIC,
        status VARCHAR(30) DEFAULT 'pendente',
        transportadora TEXT,
        codigo_rastreio TEXT,
        previsao_entrega TEXT,
        external_reference TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);
    res.json({ ok: true, mensagem: 'Tabela pedidos criada (ou já existia).' });
  } catch (err) {
    res.status(500).json({ ok: false, erro: err.message });
  }
});

app.get('/setup-pedidos', async (req, res) => {
  try {
    await db.query(`
      CREATE TABLE IF NOT EXISTS pedidos (
        id SERIAL PRIMARY KEY,
        nome TEXT,
        email TEXT,
        cpf TEXT,
        telefone TEXT,
        cep TEXT,
        endereco TEXT,
        complemento TEXT,
        produtos JSONB,
        valor_total NUMERIC,
        status VARCHAR(30) DEFAULT 'pendente',
        transportadora TEXT,
        codigo_rastreio TEXT,
        previsao_entrega TEXT,
        external_reference TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);
    res.json({ ok: true, mensagem: 'Tabela pedidos criada (ou já existia).' });
  } catch (err) {
    res.status(500).json({ ok: false, erro: err.message });
  }
});

app.get('/setup-pedidos', async (req, res) => {
  try {
    await db.query(`
      CREATE TABLE IF NOT EXISTS pedidos (
        id SERIAL PRIMARY KEY,
        nome TEXT,
        email TEXT,
        cpf TEXT,
        telefone TEXT,
        cep TEXT,
        endereco TEXT,
        complemento TEXT,
        produtos JSONB,
        valor_total NUMERIC,
        status VARCHAR(30) DEFAULT 'pendente',
        transportadora TEXT,
        codigo_rastreio TEXT,
        previsao_entrega TEXT,
        external_reference TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);
    res.json({ ok: true, mensagem: 'Tabela pedidos criada (ou já existia).' });
  } catch (err) {
    res.status(500).json({ ok: false, erro: err.message });
  }
});

// APROVAR OU REJEITAR FEEDBACK
app.put("/api/feedbacks/:id/status", async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    const statusPermitidos = ["pendente", "aprovado", "rejeitado"];

    if (!statusPermitidos.includes(status)) {
      return res.status(400).json({ error: "Status inválido" });
    }

    const result = await db.query(
      "UPDATE feedbacks SET status = $1 WHERE id = $2 RETURNING *",
      [status, id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Feedback não encontrado" });
    }

    res.json({
      success: true,
      feedback: result.rows[0]
    });
  } catch (error) {
    console.error("Erro ao atualizar feedback:", error.message);
    res.status(500).json({ error: "Erro ao atualizar feedback" });
  }
});

app.listen(3000, () => {
  console.log("Servidor rodando em http://127.0.0.1:3000");
});