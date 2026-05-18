const menuToggle = document.querySelector(".menu-toggle");
const nav = document.querySelector(".nav");

if (menuToggle && nav) {
  menuToggle.addEventListener("click", () => {
    nav.classList.toggle("active");
  });
}

function acceptCookies() {
  const cookiesBox = document.querySelector(".cookies");
  localStorage.setItem("forjaCookiesAccepted", "true");

  if (cookiesBox) {
    cookiesBox.style.display = "none";
  }
}

function formatPrice(value) {
  return value.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL"
  });
}

function getCart() {
  return JSON.parse(localStorage.getItem("forjaCart")) || [];
}

function saveCart(cart) {
  localStorage.setItem("forjaCart", JSON.stringify(cart));
  updateCartCount();
  renderCartSidebar();
}

function updateCartCount() {
  const cart = getCart();
  const count = cart.reduce((total, item) => total + item.quantity, 0);
  const cartCount = document.getElementById("cartCount");

  if (cartCount) {
    cartCount.textContent = count;
  }
}

function toggleCart() {
  const sidebar = document.getElementById("cartSidebar");
  const overlay = document.getElementById("cartOverlay");

  if (sidebar && overlay) {
    sidebar.classList.toggle("active");
    overlay.classList.toggle("active");
  }
}

function closeCart() {
  const sidebar = document.getElementById("cartSidebar");
  const overlay = document.getElementById("cartOverlay");

  if (sidebar && overlay) {
    sidebar.classList.remove("active");
    overlay.classList.remove("active");
  }
}

function openCart() {
  const sidebar = document.getElementById("cartSidebar");
  const overlay = document.getElementById("cartOverlay");

  if (sidebar && overlay) {
    sidebar.classList.add("active");
    overlay.classList.add("active");
  }
}

function renderCartSidebar() {
  const cart = getCart();
  const cartBody = document.getElementById("cartBody");
  const cartSubtotal = document.getElementById("cartSubtotal");
  const cartProgressText = document.getElementById("cartProgressText");
  const cartFooter = document.getElementById("cartFooter");

  if (!cartBody || !cartSubtotal || !cartProgressText || !cartFooter) return;

  if (cart.length === 0) {
    cartBody.innerHTML = `
      <div class="cart-empty">
        <h4>Seu carrinho está vazio.</h4>
        <p>Adicione alguns produtos para continuar.</p>
        <div class="cart-empty-buttons">
          <a href="catalogo.html">Ver produtos</a>
        </div>
      </div>
    `;

    cartSubtotal.textContent = "R$ 0,00";
    cartProgressText.textContent = "Adicione produtos ao carrinho.";
    cartFooter.style.display = "block";
    return;
  }

  let subtotal = 0;

  cartBody.innerHTML = cart.map((item, index) => {
    const itemTotal = item.price * item.quantity;
    subtotal += itemTotal;

    return `
      <div class="cart-item">
        <img src="${item.image}" alt="${item.name}">
        <div class="cart-item-info">
          <h4>${item.name}</h4>
          <div class="cart-item-meta">Tamanho: ${item.size || "Único"}</div>
          <div class="cart-item-price">${formatPrice(item.price)}</div>

          <div class="cart-item-actions">
            <div class="cart-qty">
              <button onclick="changeCartItemQuantity(${index}, -1)">−</button>
              <span>${item.quantity}</span>
              <button onclick="changeCartItemQuantity(${index}, 1)">+</button>
            </div>

            <button class="remove-btn" onclick="removeCartItem(${index})">Remover</button>
          </div>
        </div>
      </div>
    `;
  }).join("");

  cartSubtotal.textContent = formatPrice(subtotal);
  cartProgressText.textContent = `Subtotal atual: ${formatPrice(subtotal)}`;
  cartFooter.style.display = "block";
}

function addToCart(name, price, image, size = "Único", quantity = 1) {
  const cart = getCart();
  const existingProduct = cart.find((item) => item.name === name && item.size === size);

  if (existingProduct) {
    existingProduct.quantity += quantity;

    if (existingProduct.quantity > 4) {
      existingProduct.quantity = 4;
      alert("O limite máximo por produto é 4 unidades.");
    }
  } else {
    cart.push({
      name,
      price,
      image,
      size,
      quantity: Math.min(quantity, 4)
    });
  }

  saveCart(cart);
  openCart();
}

function removeCartItem(index) {
  const cart = getCart();
  cart.splice(index, 1);
  saveCart(cart);
}

function changeCartItemQuantity(index, amount) {
  const cart = getCart();

  if (!cart[index]) return;

  cart[index].quantity += amount;

  if (cart[index].quantity <= 0) {
    cart.splice(index, 1);
  } else if (cart[index].quantity > 4) {
    cart[index].quantity = 4;
  }

  saveCart(cart);
}

/* FILTROS DO CATÁLOGO */
const filterButtons = document.querySelectorAll(".filter-btn");
const catalogCards = document.querySelectorAll(".catalog-card");

if (filterButtons.length && catalogCards.length) {
  filterButtons.forEach((button) => {
    button.addEventListener("click", () => {
      filterButtons.forEach((btn) => btn.classList.remove("active"));
      button.classList.add("active");

      const filter = button.getAttribute("data-filter");

      catalogCards.forEach((card) => {
        const category = card.getAttribute("data-category");

        if (filter === "todos" || filter === category) {
          card.style.display = "block";
        } else {
          card.style.display = "none";
        }
      });
    });
  });
}

/* PRODUTOS REAIS */
let currentQuantity = 1;

const productDatabase = {
  "camiseta-forja": {
    name: "Camiseta Performance Forja Run",
    price: 79.90,
    image: "camiseta.jpg",
    description: "Camiseta esportiva Forja Run em tecido leve e respirável, ideal para treinos e corrida. Conforto, performance e estilo para superar seus limites.",
    sizes: ["P", "M", "G", "GG"]
  },

  "bone-forja": {
    name: "Boné Performance Forja Run",
    price: 97.90,
    image: "bone.jpg",
    description: "Boné performance Forja Run leve e respirável, com design esportivo e ajuste confortável para acompanhar sua rotina.",
    sizes: ["Único"]
  }
};

function changeQuantity(amount) {
  currentQuantity += amount;

  if (currentQuantity < 1) currentQuantity = 1;
  if (currentQuantity > 4) currentQuantity = 4;

  const quantityValue = document.getElementById("quantityValue");

  if (quantityValue) {
    quantityValue.textContent = currentQuantity;
  }
}

function loadProductPage() {
  const params = new URLSearchParams(window.location.search);
  const productKey = params.get("produto");
  const product = productDatabase[productKey];

  if (!product) return;

  const nameEl = document.getElementById("productName");
  const priceEl = document.getElementById("productPrice");
  const imageEl = document.getElementById("productImage");
  const descriptionEl = document.getElementById("productDescription");
  const sizeSelect = document.getElementById("productSize");
  const sizeBox = document.getElementById("sizeBox");

  if (nameEl) nameEl.textContent = product.name;
  if (priceEl) priceEl.textContent = formatPrice(product.price);

  if (imageEl) {
    imageEl.src = product.image;
    imageEl.alt = product.name;
  }

  if (descriptionEl) {
    descriptionEl.textContent = product.description;
  }

  if (sizeSelect) {
    sizeSelect.innerHTML = "";

    product.sizes.forEach((size) => {
      const option = document.createElement("option");
      option.value = size;
      option.textContent = size;
      sizeSelect.appendChild(option);
    });
  }

  if (sizeBox && product.sizes.length === 1 && product.sizes[0] === "Único") {
    sizeBox.style.display = "none";
  }
}

function addCurrentProductToCart() {
  const params = new URLSearchParams(window.location.search);
  const productKey = params.get("produto");
  const product = productDatabase[productKey];

  if (!product) {
    alert("Produto não encontrado.");
    return;
  }

  const sizeSelect = document.getElementById("productSize");
  const selectedSize = sizeSelect ? sizeSelect.value : "Único";

  addToCart(product.name, product.price, product.image, selectedSize, currentQuantity);
}

function buyNow() {
  addCurrentProductToCart();
  window.location.href = "checkout.html";
}

/* CHECKOUT */
let checkoutShippingValue = 18.90;
let checkoutDiscountValue = 0;
let cupomAplicado = "";

function getCheckoutSubtotal() {
  const cart = getCart();
  return cart.reduce((total, item) => total + item.price * item.quantity, 0);
}

function updateCheckoutTotals() {
  const subtotal = getCheckoutSubtotal();
  const total = Math.max(subtotal + checkoutShippingValue - checkoutDiscountValue, 0);

  const subtotalEl = document.getElementById("checkoutSubtotal");
  const shippingEl = document.getElementById("checkoutShipping");
  const discountEl = document.getElementById("checkoutDiscount");
  const totalEl = document.getElementById("checkoutTotal");

  if (subtotalEl) subtotalEl.textContent = formatPrice(subtotal);
  if (shippingEl) shippingEl.textContent = formatPrice(checkoutShippingValue);
  if (discountEl) discountEl.textContent = formatPrice(checkoutDiscountValue);
  if (totalEl) totalEl.textContent = formatPrice(total);
}

function renderCheckoutItems() {
  const container = document.getElementById("checkoutItems");
  if (!container) return;

  const cart = getCart();

  if (cart.length === 0) {
    container.innerHTML = `
      <div class="cart-empty">
        <h4>Seu carrinho está vazio.</h4>
        <p>Adicione produtos antes de finalizar a compra.</p>
        <div class="cart-empty-buttons">
          <a href="catalogo.html">Ir para o catálogo</a>
        </div>
      </div>
    `;

    updateCheckoutTotals();
    return;
  }

  container.innerHTML = cart.map((item) => `
    <div class="checkout-item">
      <img src="${item.image}" alt="${item.name}">
      <div>
        <h4>${item.name}</h4>
        <small>Tamanho: ${item.size || "Único"}</small>
        <p>Qtd: ${item.quantity}</p>
        <strong>${formatPrice(item.price * item.quantity)}</strong>
      </div>
    </div>
  `).join("");

  updateCheckoutTotals();
}

function simulateShipping() {
  const cep = document.getElementById("cep");
  const shippingBox = document.getElementById("shippingBox");

  if (!cep || !shippingBox) return;

  if (!cep.value.trim()) {
    shippingBox.innerHTML = `<p>Digite um CEP válido para simular o frete.</p>`;
    checkoutShippingValue = 0;
    updateCheckoutTotals();
    return;
  }

  // Se já tem cupom de frete grátis aplicado, frete continua 0
  if (cupomAplicado) {
    checkoutShippingValue = 0;
    checkoutDiscountValue = 18.90;
  } else {
    checkoutShippingValue = 18.90;
  }

  shippingBox.innerHTML = `
    <div class="shipping-option active">
      <div>
        <strong>Entrega padrão</strong>
        <p>Prazo estimado de 5 a 8 dias úteis</p>
      </div>
      <strong>${cupomAplicado ? '<s style="color:#999;font-size:0.9rem">R$ 18,90</s> <span style="color:#111">GRÁTIS</span>' : formatPrice(18.90)}</strong>
    </div>
  `;

  updateCheckoutTotals();
}

async function applyCoupon() {
  const couponInput = document.getElementById("couponInput");
  const couponMessage = document.getElementById("couponMessage");

  if (!couponInput || !couponMessage) return;

  const code = couponInput.value.trim();

  if (!code) {
    cupomAplicado = "";
    checkoutDiscountValue = 0;
    checkoutShippingValue = 18.90;
    couponMessage.style.color = "#666";
    couponMessage.textContent = "Digite um cupom para aplicar.";
    updateCheckoutTotals();
    return;
  }

  couponMessage.textContent = "Validando cupom...";
  couponMessage.style.color = "#666";

  try {
    const response = await fetch("https://forja-backend-khd3.onrender.com/api/cupom", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cupom: code })
    });

    const data = await response.json();

    if (data.valido) {
      cupomAplicado = code.toUpperCase();
      checkoutDiscountValue = 18.90;
      checkoutShippingValue = 18.90;
      couponMessage.style.color = "#1a7a1a";
      couponMessage.textContent = "✅ " + data.mensagem;

      // Atualiza o shippingBox se o frete já foi calculado
      const shippingBox = document.getElementById("shippingBox");
      if (shippingBox && shippingBox.querySelector(".shipping-option")) {
        shippingBox.innerHTML = `
          <div class="shipping-option active">
            <div>
              <strong>Entrega padrão</strong>
              <p>Prazo estimado de 5 a 8 dias úteis</p>
            </div>
            <strong><s style="color:#999;font-size:0.9rem">R$ 18,90</s> <span style="color:#111">GRÁTIS</span></strong>
          </div>
        `;
      }
    } else {
      cupomAplicado = "";
      checkoutDiscountValue = 0;
      couponMessage.style.color = "#b00";
      couponMessage.textContent = "❌ " + data.mensagem;
    }

    updateCheckoutTotals();

  } catch (err) {
    couponMessage.style.color = "#b00";
    couponMessage.textContent = "Erro ao validar cupom. Tente novamente.";
    console.error(err);
  }
}

function validarCPF(cpf) {
  cpf = cpf.replace(/[^\d]+/g, "");

  if (cpf.length !== 11) return false;
  if (/^(\d)\1+$/.test(cpf)) return false;

  let soma = 0;
  let resto;

  for (let i = 1; i <= 9; i++) {
    soma += parseInt(cpf.substring(i - 1, i)) * (11 - i);
  }

  resto = (soma * 10) % 11;

  if (resto === 10 || resto === 11) resto = 0;
  if (resto !== parseInt(cpf.substring(9, 10))) return false;

  soma = 0;

  for (let i = 1; i <= 10; i++) {
    soma += parseInt(cpf.substring(i - 1, i)) * (12 - i);
  }

  resto = (soma * 10) % 11;

  if (resto === 10 || resto === 11) resto = 0;
  if (resto !== parseInt(cpf.substring(10, 11))) return false;

  return true;
}

function validarEmail(email) {
  return /\S+@\S+\.\S+/.test(email);
}

async function comprar() {
  const cart = getCart();

  if (cart.length === 0) {
    alert("Seu carrinho está vazio.");
    return;
  }

  const cliente = {
    nome: document.getElementById("nome").value,
    email: document.getElementById("email").value,
    cpf: document.getElementById("cpf").value,
    telefone: document.getElementById("telefone").value,
    cep: document.getElementById("cep").value,
    complemento: document.getElementById("complemento") ? document.getElementById("complemento").value : "",
    endereco: `${document.getElementById("endereco").value}, Nº ${document.getElementById("numero").value}, ${document.getElementById("bairro").value}, ${document.getElementById("cidade").value} - ${document.getElementById("estado").value}`
  };

  const requiredFields = [
    { id: "nome", label: "Nome completo" },
    { id: "email", label: "E-mail" },
    { id: "cpf", label: "CPF" },
    { id: "telefone", label: "Telefone" },
    { id: "cep", label: "CEP" },
    { id: "endereco", label: "Endereço" },
    { id: "numero", label: "Número" },
    { id: "bairro", label: "Bairro" },
    { id: "cidade", label: "Cidade" },
    { id: "estado", label: "Estado" }
  ];

  for (const field of requiredFields) {
    const input = document.getElementById(field.id);

    if (!input || !input.value.trim()) {
      alert(`Preencha o campo obrigatório: ${field.label}.`);
      if (input) input.focus();
      return;
    }
  }

  const cpf = document.getElementById("cpf").value;
  const email = document.getElementById("email").value;

  if (!validarCPF(cpf)) {
    alert("CPF inválido.");
    document.getElementById("cpf").focus();
    return;
  }

  if (!validarEmail(email)) {
    alert("E-mail inválido.");
    document.getElementById("email").focus();
    return;
  }

  try {
    const cartParaBackend = cart.map((item) => {
      let id = "";

      if (item.name.includes("Camiseta")) id = "camiseta-forja";
      if (item.name.includes("Boné"))    id = "bone-forja";

      return {
        id,
        quantity: item.quantity,
        size: item.size || "Único"
      };
    });

    const response = await fetch("https://forja-backend-khd3.onrender.com/create-payment", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cart: cartParaBackend, cliente, cupom: cupomAplicado })
    });

    const data = await response.json();

    if (data.init_point) {
      window.location.href = data.init_point;
    } else {
      console.error(data);
      alert("Erro ao gerar pagamento.");
    }

  } catch (error) {
    console.error("Erro ao finalizar compra:", error);
    alert("Erro ao finalizar compra.");
  }
}

/* FEEDBACKS */
function toggleFeedbackForm() {
  const formBox = document.getElementById("feedbackFormBox");
  if (!formBox) return;
  formBox.classList.toggle("active");
}

async function enviarAvaliacaoReal(event) {
  event.preventDefault();

  const emailInput   = document.getElementById("feedbackEmail");
  const ratingInput  = document.getElementById("feedbackRating");
  const commentInput = document.getElementById("feedbackComment");
  const mensagem     = document.getElementById("feedbackMessage");

  if (!emailInput || !ratingInput || !commentInput || !mensagem) return;

  const email   = emailInput.value.trim();
  const rating  = ratingInput.value;
  const comment = commentInput.value.trim();

  if (!email || !rating || !comment) {
    mensagem.textContent = "Preencha todos os campos.";
    return;
  }

  try {
    const response = await fetch("https://forja-backend-khd3.onrender.com/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, rating: Number(rating), comment })
    });

    const data = await response.json();

    if (data.success) {
      mensagem.textContent = "Avaliação enviada para análise.";
      emailInput.value  = "";
      ratingInput.value = "";
      commentInput.value = "";
    } else {
      mensagem.textContent = "Erro ao enviar avaliação.";
    }
  } catch (error) {
    mensagem.textContent = "Erro ao conectar com o servidor.";
    console.error("Erro ao enviar avaliação:", error);
  }
}

/* INICIALIZAÇÃO */
window.addEventListener("DOMContentLoaded", () => {
  const cookiesAccepted = localStorage.getItem("forjaCookiesAccepted");
  const cookiesBox = document.querySelector(".cookies");

  if (cookiesAccepted === "true" && cookiesBox) {
    cookiesBox.style.display = "none";
  }

  updateCartCount();
  renderCartSidebar();
  loadProductPage();
  renderCheckoutItems();
});