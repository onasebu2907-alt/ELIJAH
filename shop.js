"use strict";

const money = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});
const cartStorageKey = "good-things-cart";
let products = [];
let cart = loadCart();
let user = null;
let category = "All";
let query = "";
let registerMode = false;
let checkoutAfterAuth = false;
let toastTimer;

const $ = (selector) => document.querySelector(selector);
const productGrid = $("#product-grid");
const bagDrawer = $("#bag-drawer");
const scrim = $("#scrim");
const authModal = $("#auth-modal");
const checkoutModal = $("#checkout-modal");
const ordersModal = $("#orders-modal");

function escapeHtml(value) {
  return String(value).replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[character],
  );
}

function loadCart() {
  try {
    const stored = JSON.parse(localStorage.getItem(cartStorageKey) || "{}");
    if (!stored || typeof stored !== "object" || Array.isArray(stored))
      return {};
    return Object.fromEntries(
      Object.entries(stored).filter(
        ([, quantity]) =>
          Number.isInteger(quantity) && quantity > 0 && quantity <= 10,
      ),
    );
  } catch {
    return {};
  }
}

function saveCart() {
  try {
    localStorage.setItem(cartStorageKey, JSON.stringify(cart));
  } catch {
    showToast("Your cart could not be saved in this browser.");
  }
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: {
      "X-Requested-With": "XMLHttpRequest",
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers,
    },
  });
  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new Error("The server returned an unexpected response.");
  }
  if (!response.ok)
    throw new Error(payload.error || "Something went wrong. Please try again.");
  return payload;
}

function renderProducts() {
  const visible = products.filter((product) => {
    const matchesCategory = category === "All" || product.category === category;
    const matchesQuery =
      `${product.name} ${product.category} ${product.description}`
        .toLowerCase()
        .includes(query);
    return matchesCategory && matchesQuery;
  });
  $("#product-count").textContent =
    `${visible.length} good ${visible.length === 1 ? "thing" : "things"}`;
  if (!visible.length) {
    productGrid.innerHTML =
      '<p class="empty-results">Nothing here just yet. Try another search.</p>';
    return;
  }
  productGrid.innerHTML = visible
    .map(
      (product) => `
    <article class="product-card">
      <div class="product-art tone-${escapeHtml(product.color)}">
        <img class="product-image" src="${escapeHtml(product.image)}" alt="${escapeHtml(product.name)}" loading="lazy" decoding="async" />
        <span class="product-emoji" aria-hidden="true">${escapeHtml(product.emoji)}</span>
        <span class="product-market-badge">Everyday pick</span>
        <button class="add-button" type="button" data-add="${product.id}" aria-label="Add ${escapeHtml(product.name)} to cart">Add to cart</button>
      </div>
      <div class="product-info">
        <div class="product-details"><p class="product-category">${escapeHtml(product.category)}</p><h3 class="product-name">${escapeHtml(product.name)}</h3><p class="product-description">${escapeHtml(product.description)}</p><p class="product-delivery">FREE delivery on eligible orders</p></div>
        <span class="product-price">${money.format(product.price)}</span>
      </div>
    </article>
  `,
    )
    .join("");
}

function cartSummary() {
  return Object.entries(cart).reduce(
    (summary, [id, quantity]) => {
      const product = products.find((item) => item.id === Number(id));
      if (product && quantity > 0) {
        summary.count += quantity;
        summary.total += product.price * quantity;
      }
      return summary;
    },
    { count: 0, total: 0 },
  );
}

function renderCart() {
  const summary = cartSummary();
  $("#bag-count").textContent = summary.count;
  $("#drawer-count").textContent = summary.count ? `(${summary.count})` : "";
  $("#subtotal").textContent = money.format(summary.total);
  $("#checkout-count").textContent = summary.count;
  $("#checkout-subtotal").textContent = money.format(summary.total);
  const entries = Object.entries(cart).filter(
    ([id, quantity]) =>
      quantity > 0 && products.some((product) => product.id === Number(id)),
  );
  $("#bag-empty").hidden = entries.length > 0;
  $("#bag-footer").hidden = entries.length === 0;
  $("#bag-items").innerHTML = entries
    .map(([id, quantity]) => {
      const product = products.find((item) => item.id === Number(id));
      return `
      <article class="bag-line">
        <div class="bag-thumb tone-${escapeHtml(product.color)}">
          <img src="${escapeHtml(product.image)}" alt="" loading="lazy" decoding="async" />
          <span aria-hidden="true">${escapeHtml(product.emoji)}</span>
        </div>
        <div>
          <h3>${escapeHtml(product.name)}</h3><p class="cart-unit-price">${money.format(product.price)} each</p>
          <div class="quantity-control" aria-label="Quantity for ${escapeHtml(product.name)}">
            <button type="button" data-quantity="${product.id}" data-change="-1" aria-label="Remove one ${escapeHtml(product.name)}">−</button>
            <span aria-live="polite">${quantity}</span>
            <button type="button" data-quantity="${product.id}" data-change="1" aria-label="Add one ${escapeHtml(product.name)}" ${quantity >= 10 ? "disabled" : ""}>+</button>
          </div>
          <button type="button" class="remove-item" data-remove="${product.id}">Remove</button>
        </div>
        <span class="bag-line-total">${money.format(product.price * quantity)}</span>
      </article>
    `;
    })
    .join("");
  $("#clear-cart-button").hidden = entries.length === 0;
}

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("is-visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("is-visible"), 3200);
}

function setOverlay(open) {
  scrim.hidden = !open;
  document.body.classList.toggle("has-overlay", open);
}

function openBag() {
  closeModals();
  renderCart();
  setOverlay(true);
  bagDrawer.classList.add("is-open");
  bagDrawer.setAttribute("aria-hidden", "false");
}

function closeBag() {
  bagDrawer.classList.remove("is-open");
  bagDrawer.setAttribute("aria-hidden", "true");
  if (document.querySelector(".modal:not([hidden])")) return;
  setOverlay(false);
}

function openModal(modal) {
  closeBag();
  closeModals();
  modal.hidden = false;
  setOverlay(true);
  const firstInput = modal.querySelector("input, textarea, button");
  if (firstInput) firstInput.focus();
}

function closeModals() {
  [authModal, checkoutModal, ordersModal].forEach((modal) => {
    modal.hidden = true;
  });
  if (!bagDrawer.classList.contains("is-open")) setOverlay(false);
}

function setAuthMode(createAccount) {
  registerMode = createAccount;
  $("#login-tab").classList.toggle("is-active", !createAccount);
  $("#register-tab").classList.toggle("is-active", createAccount);
  $("#login-tab").setAttribute("aria-selected", String(!createAccount));
  $("#register-tab").setAttribute("aria-selected", String(createAccount));
  $("#name-field").hidden = !createAccount;
  $("#name-field input").required = createAccount;
  $("#auth-form").elements.password.autocomplete = createAccount
    ? "new-password"
    : "current-password";
  $("#auth-submit").innerHTML =
    `${createAccount ? "Create account" : "Sign in"} <span>↗</span>`;
  $("#auth-message").textContent = "";
}

function openAuth(continueToCheckout = false) {
  checkoutAfterAuth = continueToCheckout;
  setAuthMode(false);
  $("#auth-form").hidden = Boolean(user);
  $("#auth-title").textContent = user
    ? `Hello, ${user.name.split(" ")[0]}.`
    : "Come on in.";
  $("#orders-button").hidden = !user;
  openModal(authModal);
}

function openOrders() {
  api("/api/orders")
    .then(({ orders }) => {
      const list = $("#orders-list");
      if (!orders.length) {
        list.innerHTML =
          '<p class="loading-message">No orders just yet. Your next good thing is waiting.</p>';
      } else {
        list.innerHTML = orders
          .map((order) => {
            const date = new Date(order.created_at * 1000).toLocaleDateString();
            const items = order.items
              .map(
                (item) => `${item.quantity} × ${escapeHtml(item.product_name)}`,
              )
              .join(", ");
            return `<article class="order-card">
          <div class="order-card-head"><strong>Order #${order.id}</strong><span>${money.format(order.total_cents / 100)}</span></div>
          <p>${escapeHtml(date)} · ${items}</p>
          <p class="order-status">${escapeHtml(order.payment_status.replaceAll("_", " "))}</p>
        </article>`;
          })
          .join("");
      }
      openModal(ordersModal);
    })
    .catch((error) => showToast(error.message));
}

function addToCart(productId) {
  const product = products.find((item) => item.id === productId);
  if (!product) return;
  const id = String(productId);
  if ((cart[id] || 0) >= 10) {
    showToast("You can add up to 10 of each product.");
    return;
  }
  cart[id] = (cart[id] || 0) + 1;
  saveCart();
  renderCart();
  showToast(`${product.name} added to your cart.`);
}

async function loadStore() {
  try {
    const [{ products: loadedProducts }, { user: activeUser }] =
      await Promise.all([api("/api/products"), api("/api/me")]);
    products = loadedProducts;
    user = activeUser;
    cart = Object.fromEntries(
      Object.entries(cart).filter(([id]) =>
        products.some((product) => product.id === Number(id)),
      ),
    );
    saveCart();
    $("#account-name").textContent = user ? "Your account" : "Sign in / Account";
    renderProducts();
    renderCart();
  } catch (error) {
    productGrid.innerHTML =
      '<p class="empty-results">We could not load the shop. Please refresh to try again.</p>';
    showToast(error.message);
  }
}

$("#filter-row").addEventListener("click", (event) => {
  const button = event.target.closest("[data-category]");
  if (!button) return;
  category = button.dataset.category;
  document
    .querySelectorAll(".filter-chip")
    .forEach((chip) => chip.classList.toggle("is-active", chip === button));
  renderProducts();
});

document.querySelectorAll("[data-nav-category]").forEach((link) => {
  link.addEventListener("click", () => {
    category = link.dataset.navCategory;
    document
      .querySelectorAll(".filter-chip")
      .forEach((chip) =>
        chip.classList.toggle("is-active", chip.dataset.category === category),
      );
    renderProducts();
  });
});

$("#product-search").addEventListener("input", (event) => {
  query = event.target.value.trim().toLowerCase();
  $("#product-search-secondary").value = event.target.value;
  renderProducts();
});

$("#product-search-secondary").addEventListener("input", (event) => {
  query = event.target.value.trim().toLowerCase();
  $("#product-search").value = event.target.value;
  renderProducts();
});

productGrid.addEventListener("click", (event) => {
  const button = event.target.closest("[data-add]");
  if (button) addToCart(Number(button.dataset.add));
});

productGrid.addEventListener("error", (event) => {
  if (!event.target.matches(".product-image")) return;
  event.target.hidden = true;
  event.target.parentElement.classList.add("image-fallback");
}, true);

$("#bag-items").addEventListener("click", (event) => {
  const removeButton = event.target.closest("[data-remove]");
  if (removeButton) {
    delete cart[removeButton.dataset.remove];
    saveCart();
    renderCart();
    showToast("Product removed from your cart.");
    return;
  }
  const button = event.target.closest("[data-quantity]");
  if (!button) return;
  const id = button.dataset.quantity;
  const next = (cart[id] || 0) + Number(button.dataset.change);
  if (next <= 0) delete cart[id];
  else if (next <= 10) cart[id] = next;
  else return;
  saveCart();
  renderCart();
});

$("#bag-items").addEventListener("error", (event) => {
  if (!event.target.matches(".bag-thumb img")) return;
  event.target.hidden = true;
  event.target.parentElement.classList.add("image-fallback");
}, true);

$("#clear-cart-button").addEventListener("click", () => {
  cart = {};
  saveCart();
  renderCart();
  showToast("Your cart is now empty.");
});

window.addEventListener("storage", (event) => {
  if (event.key !== cartStorageKey) return;
  cart = loadCart();
  renderCart();
});

$("#bag-button").addEventListener("click", openBag);
document
  .querySelectorAll("[data-close-drawer]")
  .forEach((button) => button.addEventListener("click", closeBag));
document
  .querySelectorAll("[data-close-modal]")
  .forEach((button) => button.addEventListener("click", closeModals));
scrim.addEventListener("click", () => {
  closeBag();
  closeModals();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    closeBag();
    closeModals();
  }
});

$("#account-button").addEventListener("click", () => {
  if (user) openOrders();
  else openAuth();
});
$("#orders-button-top").addEventListener("click", () => {
  if (user) openOrders();
  else openAuth();
});
$("#login-tab").addEventListener("click", () => setAuthMode(false));
$("#register-tab").addEventListener("click", () => setAuthMode(true));
$("#orders-button").addEventListener("click", openOrders);

$("#auth-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const data = Object.fromEntries(new FormData(form).entries());
  $("#auth-submit").disabled = true;
  $("#auth-message").textContent = "";
  try {
    const result = await api(registerMode ? "/api/register" : "/api/login", {
      method: "POST",
      body: JSON.stringify(data),
    });
    user = result.user;
    $("#account-name").textContent = "Your account";
    $("#auth-form").reset();
    closeModals();
    if (checkoutAfterAuth) {
      checkoutAfterAuth = false;
      openModal(checkoutModal);
    } else {
      showToast(
        `Welcome${registerMode ? " to Good Things" : " back"}, ${user.name.split(" ")[0]}!`,
      );
    }
  } catch (error) {
    $("#auth-message").textContent = error.message;
  } finally {
    $("#auth-submit").disabled = false;
  }
});

$("#checkout-button").addEventListener("click", () => {
  if (!user) {
    openAuth(true);
    $("#auth-message").textContent =
      "Sign in or create an account to continue.";
    return;
  }
  openModal(checkoutModal);
});

$("#checkout-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('[type="submit"]');
  const items = Object.entries(cart).map(([productId, quantity]) => ({
    product_id: Number(productId),
    quantity,
  }));
  const formData = new FormData(form);
  button.disabled = true;
  $("#checkout-message").textContent = "";
  try {
    const { order } = await api("/api/orders", {
      method: "POST",
      body: JSON.stringify({
        items,
        address: formData.get("address"),
        payment_method: formData.get("payment_method"),
      }),
    });
    cart = {};
    saveCart();
    renderCart();
    form.reset();
    closeModals();
    showToast(`Order #${order.id} saved. Payment is still pending.`);
  } catch (error) {
    $("#checkout-message").textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

$("#logout-button").addEventListener("click", async () => {
  try {
    await api("/api/logout", { method: "POST", body: "{}" });
    user = null;
    $("#account-name").textContent = "Sign in / Account";
    closeModals();
    showToast("You have signed out.");
  } catch (error) {
    showToast(error.message);
  }
});

loadStore();
