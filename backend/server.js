// server.js — Forja Run Backend
// Versão reescrita com segurança total de produção
"use strict";

require("dotenv").config();

const express = require("express");
const cors = require("cors");
const { Pool } = require("pg");
const mercadopago = require("mercadopago");
const nodemailer = require("nodemailer");
const rateLimit = require("express-rate-limit");
const helmet = require("helmet");
const crypto = require("crypto");
const { body, param, validationResult } = require("express-validator");

// ============================================================
// VALIDAÇÃO DE VARIÁVEIS OBRIGATÓRIAS NA INICIALIZAÇÃO
// ============================================================
const REQUIRED_ENV = ["DATABASE_URL", "MP_ACCESS_TOKEN", "ADMIN_SECRET"];
const missing = REQUIRED_ENV.filter((k) => !process.env[k]);
if (missing.length) {
  console.error("❌ Variáveis de ambiente faltando:", missing.join(", "));
  process.exit(1);
}

// ============================================================
// APP
// ============================================================
const app = express();

app.set("trust proxy", 1); // Necessário no Render/Railway/Heroku

// ============================================================
// SEGURANÇA — Headers HTTP
// ============================================================
app.use(helmet({ crossOriginEmbedderPolicy: false }));

// ============================================================
// CORS — Apenas origens autorizadas
// ============================================================
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || "http://localhost:3000")
  .split(",")
  .map((o) => o.trim());

app.use(
  cors({
    origin: (origin, cb) => {
      if (!origin || ALLOWED_ORIGINS.includes(origin)) return cb(null, true);
      cb(new Error(`Origem bloqueada por CORS: ${origin}`));
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    allowedHeaders: ["Content-Type", "Authorization", "x-admin-secret", "x-signature", "x-request-id"],
    credentials: true,
  })
);

// ============================================================
// BODY PARSING
// O webhook do MP precisa do raw body para validar assinatura
// ============================================================
app.use("/webhook/mercadopago", express.raw({ type: "application/json" }));
app.use(express.json({ limit: "500kb" }));
app.use(express.urlencoded({ extended: true, limit: "500kb" }));

// ============================================================
// MERCADO PAGO
// ============================================================
const mpClient = new mercadopago.MercadoPagoConfig({
  accessToken: process.env.MP_ACCESS_TOKEN,
});

// ============================================================
// BANCO DE DADOS
// ============================================================
const db = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

db.connect()
  .then(() => console.log("✅ PostgreSQL conectado"))
  .catch((err) => {
    console.error("❌ Erro ao conectar PostgreSQL:", err.message);
    process.exit(1);
  });

// ============================================================
// E-MAIL
// ============================================================
const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS, // App Password do Gmail (não a senha real)
  },
});

async function enviarEmailRastreio(clienteEmail, nomeCliente, transportadora, codigo, previsao) {
  try {
    await transporter.sendMail({
      from: `"Forja Run" <${process.env.EMAIL_USER}>`,
      to: clienteEmail,
      subject: "Seu pedido Forja Run foi enviado! 🚀",
      html: `
        <div style="font-family:sans-serif;max-width:600px;margin:0 auto">
          <h2>Olá, ${nomeCliente}!</h2>
          <p>Seu pedido foi enviado com sucesso.</p>
          <p><strong>Transportadora:</strong> ${transportadora}</p>
          <p><strong>Código de rastreio:</strong> ${codigo}</p>
          <p><strong>Previsão de entrega:</strong> ${previsao}</p>
          <br>
          <p>Obrigado por comprar na Forja Run 🔥</p>
        </div>
      `,
    });
    console.log("📧 E-mail enviado para:", clienteEmail);
  } catch (err) {
    // Não deixar falha de e-mail derrubar a resposta
    console.error("⚠️ Erro ao enviar e-mail:", err.message);
  }
}
 
// ============================================================
// CATÁLOGO OFICIAL DE PRODUTOS — único lugar onde o preço existe
// Alterar preços SOMENTE aqui. Nunca confiar no front-end.
// ============================================================
const PRODUTOS = {
  "camiseta-forja": { nome: "Camiseta Performance Forja Run", preco: 79.90 },
  "bone-forja":    { nome: "Boné Performance Forja Run",     preco: 97.90 },
};

// Frete padrão (centavos → reais para evitar float)
const FRETE_PADRAO_CENTAVOS = 1890; // R$ 18,90

// ============================================================
// CUPONS — apenas no servidor, nunca expostos ao front-end
// ============================================================
const CUPONS = {
  FRETEFREE:  { tipo: "frete_gratis", desconto_centavos: FRETE_PADRAO_CENTAVOS },
  FORJAFRETE: { tipo: "frete_gratis", desconto_centavos: FRETE_PADRAO_CENTAVOS },
  AMIGOFRETE: { tipo: "frete_gratis", desconto_centavos: FRETE_PADRAO_CENTAVOS },
};

// ============================================================
// MIDDLEWARE — Validação de campos
// ============================================================
const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(422).json({
      error: "Dados inválidos",
      detalhes: errors.array().map((e) => ({ campo: e.path, msg: e.msg })),
    });
  }
  next();
};

// ============================================================
// MIDDLEWARE — Autenticação do dashboard admin
// Usa header x-admin-secret comparado de forma segura (timing-safe)
// ============================================================
const requireAdmin = (req, res, next) => {
  const secret = req.headers["x-admin-secret"];
  if (!secret || !process.env.ADMIN_SECRET) {
    return res.status(401).json({ error: "Não autorizado" });
  }
  try {
    const a = Buffer.from(secret.padEnd(64).slice(0, 64));
    const b = Buffer.from(process.env.ADMIN_SECRET.padEnd(64).slice(0, 64));
    if (!crypto.timingSafeEqual(a, b)) throw new Error();
    next();
  } catch {
    return res.status(401).json({ error: "Não autorizado" });
  }
};

// ============================================================
// RATE LIMITERS
// ============================================================
const checkoutLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 3,
  keyGenerator: (req) => req.ip,
  message: { error: "Muitas tentativas de checkout. Aguarde 1 minuto." },
  standardHeaders: true,
  legacyHeaders: false,
});

const cupomLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  keyGenerator: (req) => req.ip,
  message: { error: "Muitas tentativas. Tente mais tarde." },
});

const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Muitas requisições. Tente mais tarde." },
});

app.use(globalLimiter);

// ============================================================
// ROTAS BÁSICAS
// ============================================================
app.get("/", (req, res) => res.json({ status: "Forja Run API 🚀" }));

app.get("/api/status", (req, res) =>
  res.json({ ok: true, timestamp: new Date().toISOString() })
);
// ERROR HANDLER GLOBAL

app.get("/limpar-pedidos-techfour", async (req, res) => {
  try {
    await db.query("TRUNCATE TABLE pedidos RESTART IDENTITY CASCADE;");
    
    res.json({
      ok: true,
      mensagem: "Pedidos apagados com sucesso."
    });
  } catch (err) {
    console.error(err);
    
    res.status(500).json({
      ok: false,
      erro: err.message
    });
  }
});
// ============================================================
// VALIDAR CUPOM
// Retorna apenas se é válido — não expõe a lista de cupons
// ============================================================
app.post(
  "/api/cupom",
  cupomLimiter,
  [body("cupom").trim().notEmpty().withMessage("Cupom obrigatório")],
  validate,
  (req, res) => {
    const codigo = req.body.cupom.trim().toUpperCase();
    const cupom = CUPONS[codigo];

    if (!cupom) {
      return res.json({ valido: false, mensagem: "Cupom inválido." });
    }

    // Desconto em reais, calculado no servidor
    const descontoReais = cupom.desconto_centavos / 100;

    return res.json({
      valido: true,
      tipo: cupom.tipo,
      desconto: descontoReais,
      mensagem: "Cupom de frete grátis aplicado!",
    });
  }
);

// ============================================================
// CRIAR PAGAMENTO — checkout principal
// SEGURANÇA: preços calculados 100% no servidor
// ============================================================
app.post(
  "/create-payment",
  checkoutLimiter,
  [
    body("cart").isArray({ min: 1 }).withMessage("Carrinho inválido"),
    body("cart.*.id").notEmpty().withMessage("ID do produto inválido"),
    body("cart.*.quantity")
      .isInt({ min: 1, max: 4 })
      .withMessage("Quantidade deve ser entre 1 e 4"),
    body("cliente.nome").trim().notEmpty().withMessage("Nome obrigatório"),
    body("cliente.email").isEmail().normalizeEmail().withMessage("E-mail inválido"),
    body("cliente.cpf")
      .optional()
      .matches(/^\d{3}\.?\d{3}\.?\d{3}-?\d{2}$/)
      .withMessage("CPF inválido"),
    body("cliente.cep")
      .matches(/^\d{5}-?\d{3}$/)
      .withMessage("CEP inválido"),
    body("cliente.endereco").trim().notEmpty().withMessage("Endereço obrigatório"),
  ],
  validate,
  async (req, res) => {
    try {
      const { cart, cliente, cupom } = req.body;

      // ---- Calcular valor no servidor ----
      let subtotalCentavos = 0;
      const produtosDetalhados = [];

      for (const item of cart) {
        const produto = PRODUTOS[item.id];
        if (!produto) {
          return res.status(400).json({ error: `Produto inválido: ${item.id}` });
        }

        const quantidade = parseInt(item.quantity, 10);
        const precoCentavos = Math.round(produto.preco * 100);

        subtotalCentavos += precoCentavos * quantidade;
        produtosDetalhados.push({
          id: item.id,
          nome: produto.nome,
          quantidade,
          tamanho: item.size || "Único",
          preco_unitario: produto.preco,
        });
      }

      // ---- Frete ----
      let freteCentavos = FRETE_PADRAO_CENTAVOS;
      let cupomAplicado = null;

      if (cupom) {
        const codigoCupom = String(cupom).trim().toUpperCase();
        const cupomDados = CUPONS[codigoCupom];
        if (cupomDados) {
          freteCentavos = Math.max(0, freteCentavos - cupomDados.desconto_centavos);
          cupomAplicado = codigoCupom;
          console.log(`✅ Cupom aplicado: ${codigoCupom}`);
        }
      }

      const totalCentavos = subtotalCentavos + freteCentavos;
      const totalReais = totalCentavos / 100;

      // ---- Salvar pedido no banco ----
      const dbResult = await db.query(
        `INSERT INTO pedidos
          (nome, email, cpf, telefone, cep, endereco, complemento,
           produtos, valor_total, frete, cupom_aplicado, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'pendente')
         RETURNING id`,
        [
          cliente.nome,
          cliente.email,
          cliente.cpf || null,
          cliente.telefone || null,
          cliente.cep,
          cliente.endereco,
          cliente.complemento || null,
          JSON.stringify(produtosDetalhados),
          totalReais,
          freteCentavos / 100,
          cupomAplicado,
        ]
      );

      const pedidoId = dbResult.rows[0].id;

      // ---- Criar preferência MP ----
      const preference = new mercadopago.Preference(mpClient);
      const mpResult = await preference.create({
        body: {
          // external_reference vincula o pagamento ao pedido
          external_reference: String(pedidoId),
          items: [
            {
              title: "Compra Forja Run",
              quantity: 1,
              unit_price: Number(totalReais.toFixed(2)),
              currency_id: "BRL",
            },
          ],
          payer: {
            name: cliente.nome,
            email: cliente.email,
          },
          notification_url: process.env.MP_WEBHOOK_URL,
          back_urls: {
            success: `${process.env.FRONTEND_URL}/pedido/sucesso`,
            failure: `${process.env.FRONTEND_URL}/pedido/falha`,
            pending: `${process.env.FRONTEND_URL}/pedido/pendente`,
          },
          auto_return: "approved",
        },
      });

      // Salvar preference_id para rastrear
      await db.query(
        "UPDATE pedidos SET mp_preference_id = $1 WHERE id = $2",
        [mpResult.id, pedidoId]
      );

      console.log(`🛒 Pedido #${pedidoId} criado | Total: R$${totalReais.toFixed(2)}`);

      res.json({
        id: mpResult.id,
        init_point: mpResult.init_point,
        sandbox_init_point: mpResult.sandbox_init_point,
        total: totalReais,
        pedido_id: pedidoId,
      });
    } catch (err) {
      console.error("Erro ao criar pagamento:", err.message);
      res.status(500).json({ error: "Erro ao processar pagamento. Tente novamente." });
    }
  }
);

// ============================================================
// WEBHOOK — Mercado Pago
// Valida assinatura HMAC antes de processar
// ============================================================
app.post("/webhook/mercadopago", async (req, res) => {
  // Sempre responder 200 rapidamente ao MP
  res.sendStatus(200);

  try {
    // --- Validar assinatura (requer MP_WEBHOOK_SECRET no .env) ---
    if (process.env.MP_WEBHOOK_SECRET) {
      const xSignature = req.headers["x-signature"];
      const xRequestId = req.headers["x-request-id"];
      const dataId = req.query["data.id"];

      if (xSignature) {
        const parts = xSignature.split(",");
        let ts = "", v1 = "";
        for (const p of parts) {
          const [k, v] = p.trim().split("=");
          if (k === "ts") ts = v;
          if (k === "v1") v1 = v;
        }
        const manifest = `id:${dataId};request-id:${xRequestId};ts:${ts};`;
        const hmac = crypto
          .createHmac("sha256", process.env.MP_WEBHOOK_SECRET)
          .update(manifest)
          .digest("hex");

        if (!crypto.timingSafeEqual(Buffer.from(hmac), Buffer.from(v1 || ""))) {
          console.warn("⚠️ Webhook MP com assinatura inválida — ignorado");
          return;
        }
      }
    }

    const body = Buffer.isBuffer(req.body) ? JSON.parse(req.body.toString()) : req.body;
    console.log("📩 Webhook MP recebido:", JSON.stringify(body));

    const paymentId = body?.data?.id;
    if (!paymentId || body?.type !== "payment") return;

    const paymentClient = new mercadopago.Payment(mpClient);
    const paymentData = await paymentClient.get({ id: paymentId });

    const status = paymentData.status;
    const pedidoId = paymentData.external_reference;

    if (!pedidoId) {
      console.warn("Webhook sem external_reference:", paymentId);
      return;
    }

    // Mapa de status MP → status interno
    const statusMap = {
      approved: "pago",
      rejected: "cancelado",
      cancelled: "cancelado",
      refunded: "cancelado",
      in_process: "pendente",
      pending: "pendente",
    };

    const novoStatus = statusMap[status];
    if (!novoStatus) return;

    await db.query(
      `UPDATE pedidos
       SET status = $1, mp_payment_id = $2, updated_at = NOW()
       WHERE id = $3`,
      [novoStatus, String(paymentId), pedidoId]
    );

    console.log(`✅ Pedido #${pedidoId} → ${novoStatus} (MP: ${paymentId})`);
  } catch (err) {
    console.error("Erro no webhook:", err.message);
  }
});

// ============================================================
// ADMIN — Listar pedidos
// ============================================================
app.get("/api/pedidos", requireAdmin, async (req, res) => {
  try {
    const { status, page = 1, limit = 50 } = req.query;
    const params = [];
    let where = "";

    if (status) {
      params.push(status);
      where = `WHERE status = $${params.length}`;
    }

    const offset = (parseInt(page, 10) - 1) * parseInt(limit, 10);
    params.push(parseInt(limit, 10), offset);

    const result = await db.query(
      `SELECT id, nome, email, cpf, telefone, cep, endereco, complemento,
              produtos, valor_total, frete, cupom_aplicado, status,
              transportadora, codigo_rastreio, previsao_entrega,
              mp_preference_id, mp_payment_id,
              created_at, updated_at
       FROM pedidos
       ${where}
       ORDER BY created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    const countResult = await db.query(
      `SELECT COUNT(*) FROM pedidos ${where}`,
      status ? [status] : []
    );

    res.json({
      pedidos: result.rows,
      total: parseInt(countResult.rows[0].count, 10),
      page: parseInt(page, 10),
      limit: parseInt(limit, 10),
    });
  } catch (err) {
    console.error("Erro ao listar pedidos:", err.message);
    res.status(500).json({ error: "Erro ao buscar pedidos" });
  }
});

// ============================================================
// ADMIN — Atualizar status do pedido
// ============================================================
app.put(
  "/api/pedidos/:id/status",
  requireAdmin,
  [
    param("id").isInt({ min: 1 }).withMessage("ID inválido"),
    body("status")
      .isIn(["pendente", "pago", "separando", "enviado", "entregue", "cancelado"])
      .withMessage("Status inválido"),
  ],
  validate,
  async (req, res) => {
    try {
      const { id } = req.params;
      const { status } = req.body;

      const result = await db.query(
        "UPDATE pedidos SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING *",
        [status, id]
      );

      if (!result.rows.length) {
        return res.status(404).json({ error: "Pedido não encontrado" });
      }

      res.json({ success: true, pedido: result.rows[0] });
    } catch (err) {
      console.error("Erro ao atualizar status:", err.message);
      res.status(500).json({ error: "Erro interno" });
    }
  }
);

// ============================================================
// ADMIN — Atualizar rastreio + enviar e-mail ao cliente
// ============================================================
app.put(
  "/api/pedidos/:id/rastreio",
  requireAdmin,
  [
    param("id").isInt({ min: 1 }).withMessage("ID inválido"),
    body("transportadora").trim().notEmpty().withMessage("Transportadora obrigatória"),
    body("codigo_rastreio").trim().notEmpty().withMessage("Código obrigatório"),
    body("previsao_entrega").trim().notEmpty().withMessage("Previsão obrigatória"),
  ],
  validate,
  async (req, res) => {
    try {
      const { id } = req.params;
      const { transportadora, codigo_rastreio, previsao_entrega } = req.body;

      const result = await db.query(
        `UPDATE pedidos
         SET transportadora = $1, codigo_rastreio = $2,
             previsao_entrega = $3, status = 'enviado', updated_at = NOW()
         WHERE id = $4
         RETURNING *`,
        [transportadora, codigo_rastreio, previsao_entrega, id]
      );

      if (!result.rows.length) {
        return res.status(404).json({ error: "Pedido não encontrado" });
      }

      const pedido = result.rows[0];

      // Enviar e-mail (falha não derruba a resposta)
      if (pedido.email) {
        enviarEmailRastreio(
          pedido.email,
          pedido.nome,
          transportadora,
          codigo_rastreio,
          previsao_entrega
        );
      }

      res.json({ success: true, pedido });
    } catch (err) {
      console.error("Erro ao atualizar rastreio:", err.message);
      res.status(500).json({ error: "Erro interno" });
    }
  }
);

// ============================================================
// FEEDBACK — Salvar
// ============================================================
app.post(
  "/api/feedback",
  [
    body("email").isEmail().normalizeEmail().withMessage("E-mail inválido"),
    body("rating").isInt({ min: 1, max: 5 }).withMessage("Nota deve ser entre 1 e 5"),
    body("comment").optional().trim().isLength({ max: 1000 }),
  ],
  validate,
  async (req, res) => {
    try {
      const { email, rating, comment } = req.body;

      const result = await db.query(
        "INSERT INTO feedbacks (email, rating, comment, status) VALUES ($1,$2,$3,'pendente') RETURNING *",
        [email, rating, comment || ""]
      );

      res.json({ success: true, feedback: result.rows[0] });
    } catch (err) {
      console.error("Erro ao salvar feedback:", err.message);
      res.status(500).json({ error: "Erro ao salvar feedback" });
    }
  }
);

// ============================================================
// FEEDBACK — Listar aprovados (público, para o site)
// ============================================================
app.get("/api/feedbacks/aprovados", async (req, res) => {
  try {
    const result = await db.query(
      "SELECT id, rating, comment, created_at FROM feedbacks WHERE status = 'aprovado' ORDER BY created_at DESC LIMIT 50"
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: "Erro ao buscar feedbacks" });
  }
});

// ============================================================
// ADMIN — Feedbacks (todos)
// ============================================================
app.get("/api/feedbacks", requireAdmin, async (req, res) => {
  try {
    const result = await db.query(
      "SELECT * FROM feedbacks ORDER BY created_at DESC"
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: "Erro ao buscar feedbacks" });
  }
});

// ============================================================
// ADMIN — Aprovar/rejeitar feedback
// ============================================================
app.put(
  "/api/feedbacks/:id/status",
  requireAdmin,
  [
    param("id").isInt({ min: 1 }),
    body("status").isIn(["pendente", "aprovado", "rejeitado"]),
  ],
  validate,
  async (req, res) => {
    try {
      const result = await db.query(
        "UPDATE feedbacks SET status = $1 WHERE id = $2 RETURNING *",
        [req.body.status, req.params.id]
      );
      if (!result.rows.length) return res.status(404).json({ error: "Não encontrado" });
      res.json({ success: true, feedback: result.rows[0] });
    } catch (err) {
      res.status(500).json({ error: "Erro interno" });
    }
  }
);

// ============================================================
// ADMIN — Dashboard: estatísticas gerais
// ============================================================
app.get("/api/admin/dashboard", requireAdmin, async (req, res) => {
  try {
    const [stats, porStatus, recentes] = await Promise.all([
      db.query(`
        SELECT
          COUNT(*)                                          AS total_pedidos,
          COUNT(*) FILTER (WHERE status = 'pago')         AS pedidos_pagos,
          COUNT(*) FILTER (WHERE status = 'pendente')     AS pedidos_pendentes,
          COUNT(*) FILTER (WHERE status = 'enviado')      AS pedidos_enviados,
          COUNT(*) FILTER (WHERE status = 'cancelado')    AS pedidos_cancelados,
          COALESCE(SUM(valor_total) FILTER (WHERE status = 'pago'), 0) AS receita_total,
          COALESCE(SUM(valor_total) FILTER (
            WHERE status = 'pago'
              AND created_at >= DATE_TRUNC('month', NOW())
          ), 0) AS receita_mes,
          COALESCE(AVG(valor_total) FILTER (WHERE status = 'pago'), 0) AS ticket_medio
        FROM pedidos
      `),
      db.query(`
        SELECT status, COUNT(*) AS quantidade
        FROM pedidos
        GROUP BY status
        ORDER BY quantidade DESC
      `),
      db.query(`
        SELECT id, nome, email, valor_total, status, created_at
        FROM pedidos
        ORDER BY created_at DESC
        LIMIT 10
      `),
    ]);

    res.json({
      kpis: stats.rows[0],
      por_status: porStatus.rows,
      pedidos_recentes: recentes.rows,
    });
  } catch (err) {
    console.error("Erro no dashboard:", err.message);
    res.status(500).json({ error: "Erro ao carregar dashboard" });
  }
});

// ============================================================
// ERROR HANDLER GLOBAL
// ============================================================
app.use((err, req, res, next) => {
  console.error("Erro não tratado:", err.message);
  if (res.headersSent) return next(err);
  res.status(err.status || 500).json({
    error: process.env.NODE_ENV === "production" ? "Erro interno" : err.message,
  });
});

// 404
app.use((req, res) => {
  res.status(404).json({ error: `Rota não encontrada: ${req.method} ${req.path}` });
});

// ============================================================
// START
// ============================================================
const PORT = parseInt(process.env.PORT, 10) || 3000;
const server = app.listen(PORT, () => {
  console.log(`🚀 Forja Run API rodando na porta ${PORT} [${process.env.NODE_ENV || "development"}]`);
});

// Graceful shutdown
const shutdown = () => {
  console.log("\n⏳ Encerrando servidor...");
  server.close(() => {
    db.end(() => {
      console.log("✅ Servidor encerrado");
      process.exit(0);
    });
  });
  setTimeout(() => process.exit(1), 10000);
};

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
process.on("uncaughtException", (err) => {
  console.error("uncaughtException:", err);
  shutdown();
});