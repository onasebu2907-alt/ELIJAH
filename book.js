const cartKey = "victory-pages-cart";
const catalogGrid = document.querySelector("[data-store-books]");
const featuredGrid = document.querySelector("[data-featured-books]");
const filterList = document.querySelector("[data-book-filters]");
const searchField = document.querySelector("[data-book-search]");
const resultCount = document.querySelector("[data-result-count]");
const emptyState = document.querySelector("[data-empty-state]");
const toast = document.querySelector(".toast");

let activeCategory = "all";
let cart = readCart();
let savedBookIds = readSavedBooks();
let showSavedOnly = false;
let toastTimer;

function readCart() {
  try {
    const saved = JSON.parse(localStorage.getItem(cartKey) || "[]");
    if (!Array.isArray(saved)) return [];
    return saved.filter((item) =>
      item && Number.isInteger(item.book_id) && Number.isInteger(item.quantity)
      && item.quantity >= 1 && item.quantity <= 10
    );
  } catch {
    return [];
  }
}

function readSavedBooks() {
  try {
    const saved = JSON.parse(localStorage.getItem("victory-pages-shelf") || "[]");
    if (!Array.isArray(saved)) return [];
    return [...new Set(saved.filter((id) => Number.isInteger(id) && id > 0))];
  } catch {
    return [];
  }
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;",
  })[character]);
}

function toggleSavedBook(id) {
  if (savedBookIds.includes(id)) {
    savedBookIds = savedBookIds.filter((savedId) => savedId !== id);
    showToast("Removed from your shelf.");
  } else {
    savedBookIds.push(id);
    showToast("Saved to your shelf.");
  }
  updateShelfCounts();
  loadBooks();
}

function money(cents) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
}

function showToast(message) {
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("visible"), 2600);
}

function updateCartCount() {
  const count = cart.reduce((total, item) => total + item.quantity, 0);
  document.querySelectorAll("[data-cart-count]").forEach((element) => {
    element.textContent = count;
  });
  localStorage.setItem(cartKey, JSON.stringify(cart));
}

function updateShelfCounts() {
  document.querySelectorAll("[data-shelf-total], [data-shelf-count]").forEach((element) => {
    element.textContent = savedBookIds.length;
  });
  document.querySelectorAll("[data-shelf-toggle]").forEach((button) => {
    button.setAttribute("aria-pressed", String(showSavedOnly));
    button.classList.toggle("is-active", showSavedOnly);
  });
  localStorage.setItem("victory-pages-shelf", JSON.stringify(savedBookIds));
}

function bookCard(book) {
  const isSaved = savedBookIds.includes(book.id);
  return `<article class="book-card">
    <button class="cover-button" type="button" data-open-book="${book.id}" aria-label="Read a preview of ${escapeHtml(book.title)}">
      <span class="book-cover" style="--cover:${escapeHtml(book.color)};--cover-accent:${escapeHtml(book.accent)}">
        <span class="cover-tag">${escapeHtml(book.tag)}</span><span class="cover-title">${escapeHtml(book.title)}</span>
        <span class="cover-flower" aria-hidden="true">✦</span><span class="cover-author">${escapeHtml(book.author)}</span>
      </span><span class="cover-action">Read a preview <span>↗</span></span>
    </button>
    <div class="book-info"><div class="book-meta"><span>${escapeHtml(book.category)}</span><span class="book-rating">★ ${escapeHtml(book.rating)}</span></div>
      <div class="book-title-row"><button class="book-title" type="button" data-open-book="${book.id}">${escapeHtml(book.title)}</button><button class="shelf-button${isSaved ? " is-saved" : ""}" type="button" data-save-book="${book.id}" aria-label="${isSaved ? "Remove from" : "Save to"} my shelf" aria-pressed="${isSaved}">${isSaved ? "♥" : "♡"}</button></div>
      <p class="book-author">by ${escapeHtml(book.author)}</p>
      <div class="book-buy-row"><span class="book-price">${money(book.price_cents)}</span><button class="add-button" type="button" data-add-book="${book.id}" aria-label="Add ${escapeHtml(book.title)} to basket">Add to basket <span>+</span></button></div>
    </div>
  </article>`;
}

async function loadBooks() {
  const params = new URLSearchParams();
  const query = searchField ? searchField.value.trim() : "";
  if (query) params.set("q", query);
  if (activeCategory !== "all") params.set("category", activeCategory);
  try {
    const response = await fetch(`/api/books?${params}`);
    const allBooks = await response.json();
    if (!response.ok) throw new Error(allBooks.error || "The book library is unavailable.");
    if (activeCategory === "all" && !query) {
      document.querySelectorAll("[data-book-total]").forEach((element) => {
        element.textContent = allBooks.length;
      });
    }
    const books = showSavedOnly
      ? allBooks.filter((book) => savedBookIds.includes(book.id))
      : allBooks;
    if (catalogGrid) {
      catalogGrid.innerHTML = books.map(bookCard).join("");
      if (resultCount) {
        resultCount.textContent = showSavedOnly
          ? `${books.length} saved ${books.length === 1 ? "e-book" : "e-books"} on your shelf`
          : `${books.length} ${books.length === 1 ? "e-book" : "e-books"} to explore`;
      }
      if (emptyState) emptyState.hidden = books.length > 0;
    }
    if (featuredGrid) {
      const favorites = books.slice(0, 4);
      featuredGrid.innerHTML = favorites.map(bookCard).join("");
      if (favorites.length === 0) featuredGrid.innerHTML = `<p class="loading-note">The library is being refreshed. Please visit us again soon.</p>`;
    }
  } catch (error) {
    const message = `<p class="load-error">${escapeHtml(error.message || "The library could not be loaded. Please try again.")}</p>`;
    if (catalogGrid) catalogGrid.innerHTML = message;
    if (featuredGrid) featuredGrid.innerHTML = message;
    if (emptyState) emptyState.hidden = true;
  }
}

async function loadCategories() {
  if (!filterList) return;
  try {
    const response = await fetch("/api/categories");
    const categories = await response.json();
    if (!response.ok) throw new Error(categories.error || "Categories are unavailable.");
    document.querySelectorAll("[data-category-total]").forEach((element) => {
      element.textContent = categories.length;
    });
    filterList.innerHTML = `<button class="filter-chip${activeCategory === "all" ? " active" : ""}" type="button" data-category="all">Everything</button>`
      + categories.map((category) => `<button class="filter-chip${activeCategory === category ? " active" : ""}" type="button" data-category="${escapeHtml(category)}">${escapeHtml(category)}</button>`).join("");
  } catch (error) {
    filterList.innerHTML = `<span class="load-error">${escapeHtml(error.message || "Categories are unavailable.")}</span>`;
  }
}

function addToCart(id) {
  const item = cart.find((entry) => entry.book_id === id);
  if (item) {
    if (item.quantity >= 10) {
      showToast("You can add up to 10 copies of one e-book.");
      return;
    }
    item.quantity += 1;
  } else {
    cart.push({ book_id: id, quantity: 1 });
  }
  updateCartCount();
  updateShelfCounts();
  showToast("Added to your basket.");
}

function ensureDialogs() {
  let bookDialog = document.querySelector("#book-dialog");
  if (!bookDialog) {
    bookDialog = document.createElement("dialog");
    bookDialog.id = "book-dialog";
    bookDialog.className = "site-dialog book-dialog";
    document.body.append(bookDialog);
  }
  let cartDialog = document.querySelector("#cart-dialog");
  if (!cartDialog) {
    cartDialog = document.createElement("dialog");
    cartDialog.id = "cart-dialog";
    cartDialog.className = "site-dialog cart-dialog";
    document.body.append(cartDialog);
  }
  [bookDialog, cartDialog].forEach((dialog) => {
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) dialog.close();
    });
  });
  return { bookDialog, cartDialog };
}

const dialogs = ensureDialogs();

async function openBook(id) {
  try {
    const response = await fetch(`/api/books/${id}`);
    const book = await response.json();
    if (!response.ok) throw new Error(book.error || "This e-book is unavailable.");
    dialogs.bookDialog.innerHTML = `<button class="dialog-close" type="button" data-close-dialog aria-label="Close preview">×</button>
      <div class="book-dialog-content"><div class="dialog-cover-art"><div class="book-cover dialog-cover" style="--cover:${escapeHtml(book.color)};--cover-accent:${escapeHtml(book.accent)}"><span class="cover-tag">${escapeHtml(book.tag)}</span><span class="cover-title">${escapeHtml(book.title)}</span><span class="cover-flower">✦</span><span class="cover-author">${escapeHtml(book.author)}</span></div></div>
      <div class="dialog-book-details"><p class="eyebrow"><span></span> ${escapeHtml(book.category.toUpperCase())} · ${book.pages} PAGES</p><h2>${escapeHtml(book.title)}</h2><p class="dialog-author">by ${escapeHtml(book.author)} <span class="book-rating">★ ${escapeHtml(book.rating)}</span></p><p class="dialog-description">${escapeHtml(book.description)}</p><div class="preview-label"><span>A SHORT PREVIEW</span><i></i></div><p class="preview-copy">${escapeHtml(book.preview)}</p><div class="dialog-buy"><strong>${money(book.price_cents)}</strong><button class="button button-dark" type="button" data-add-book="${book.id}">Add to basket <span>+</span></button></div></div></div>`;
    dialogs.bookDialog.showModal();
  } catch (error) {
    showToast(error.message || "This e-book is unavailable right now.");
  }
}

async function openCart() {
  const dialog = dialogs.cartDialog;
  dialog.innerHTML = `<button class="dialog-close" type="button" data-close-dialog aria-label="Close basket">×</button><div class="cart-dialog-content"><p class="eyebrow"><span></span> YOUR READING LIST</p><h2>Your basket.</h2><p class="loading-note">Just a moment…</p></div>`;
  dialog.showModal();
  try {
    const items = await Promise.all(cart.map(async (entry) => {
      const response = await fetch(`/api/books/${entry.book_id}`);
      const book = await response.json();
      if (!response.ok) throw new Error(book.error || "A book in your basket is unavailable.");
      return { ...entry, book };
    }));
    if (!dialog.open) return;
    const total = items.reduce((sum, item) => sum + item.book.price_cents * item.quantity, 0);
    const itemMarkup = items.length ? items.map((item) => `<div class="cart-item"><div class="cart-mini-cover" style="--cover:${escapeHtml(item.book.color)}">${escapeHtml(item.book.title.slice(0, 1))}</div><div class="cart-item-details"><strong>${escapeHtml(item.book.title)}</strong><small>${money(item.book.price_cents)} each</small><label>Qty <select data-cart-quantity="${item.book_id}" aria-label="Quantity of ${escapeHtml(item.book.title)}">${[1,2,3,4,5,6,7,8,9,10].map((quantity) => `<option value="${quantity}"${quantity === item.quantity ? " selected" : ""}>${quantity}</option>`).join("")}</select></label></div><strong class="cart-line-total">${money(item.book.price_cents * item.quantity)}</strong><button class="remove-item" type="button" data-remove-book="${item.book_id}" aria-label="Remove ${escapeHtml(item.book.title)}">×</button></div>`).join("") : `<div class="cart-empty"><span>✦</span><h3>Your next read is waiting.</h3><p>Your basket is empty for now.</p><a class="button button-outline" href="/store.html">Browse the store <span>↗</span></a></div>`;
    dialog.innerHTML = `<button class="dialog-close" type="button" data-close-dialog aria-label="Close basket">×</button><div class="cart-dialog-content"><p class="eyebrow"><span></span> YOUR READING LIST</p><h2>Your basket.</h2><div class="cart-items">${itemMarkup}</div>${items.length ? `<div class="cart-total"><span>Basket total</span><strong>${money(total)}</strong></div><form class="checkout-form" data-checkout-form><label for="checkout-email">Email for your order request</label><div class="checkout-row"><input id="checkout-email" name="email" type="email" placeholder="you@example.com" autocomplete="email" maxlength="254" required><button class="button button-dark" type="submit">Continue <span>↗</span></button></div><p class="form-message">This demo saves your order request but does not process payment or deliver e-books.</p></form>` : ""}</div>`;
  } catch (error) {
    if (!dialog.open) return;
    dialog.querySelector(".cart-dialog-content").innerHTML += `<p class="form-message error">${escapeHtml(error.message || "Could not load your basket.")}</p>`;
  }
}

document.addEventListener("click", (event) => {
  const addButton = event.target.closest("[data-add-book]");
  const saveButton = event.target.closest("[data-save-book]");
  const openButton = event.target.closest("[data-open-book]");
  const closeButton = event.target.closest("[data-close-dialog]");
  const removeButton = event.target.closest("[data-remove-book]");
  const categoryButton = event.target.closest("[data-category]");
  const cartButton = event.target.closest(".cart-toggle");
  const clearButton = event.target.closest("[data-clear-search]");
  const shelfToggle = event.target.closest("[data-shelf-toggle]");

  if (saveButton) {
    toggleSavedBook(Number(saveButton.dataset.saveBook));
    return;
  }
  if (addButton) addToCart(Number(addButton.dataset.addBook));
  if (openButton) openBook(Number(openButton.dataset.openBook));
  if (closeButton) closeButton.closest("dialog").close();
  if (removeButton) {
    cart = cart.filter((item) => item.book_id !== Number(removeButton.dataset.removeBook));
    updateCartCount();
    openCart();
  }
  if (categoryButton) {
    activeCategory = categoryButton.dataset.category;
    loadCategories();
    loadBooks();
  }
  if (cartButton) openCart();
  if (shelfToggle) {
    showSavedOnly = !showSavedOnly;
    activeCategory = "all";
    if (searchField) searchField.value = "";
    updateShelfCounts();
    loadCategories();
    loadBooks();
  }
  if (clearButton) {
    if (searchField) searchField.value = "";
    activeCategory = "all";
    showSavedOnly = false;
    updateShelfCounts();
    loadCategories();
    loadBooks();
  }
});

document.addEventListener("change", (event) => {
  const quantitySelect = event.target.closest("[data-cart-quantity]");
  if (!quantitySelect) return;
  const item = cart.find((entry) => entry.book_id === Number(quantitySelect.dataset.cartQuantity));
  if (item) {
    item.quantity = Number(quantitySelect.value);
    updateCartCount();
    openCart();
  }
});

document.addEventListener("submit", async (event) => {
  const checkoutForm = event.target.closest("[data-checkout-form]");
  if (checkoutForm) {
    event.preventDefault();
    const button = checkoutForm.querySelector("button[type=submit]");
    button.disabled = true;
    try {
      const response = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: checkoutForm.elements.email.value,
          items: cart.map((item) => ({ book_id: item.book_id, quantity: item.quantity })),
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Your order request could not be saved.");
      cart = [];
      updateCartCount();
      checkoutForm.closest(".cart-dialog-content").innerHTML = `<div class="order-confirmation"><span>✓</span><p class="eyebrow"><span></span> REQUEST RECEIVED</p><h2>Thank you.</h2><p>Your order request <strong>${escapeHtml(result.order_id)}</strong> has been saved. The total is ${money(result.total_cents)}.</p><p class="form-message">${escapeHtml(result.message)}</p><button class="button button-dark" type="button" data-close-dialog>Back to browsing</button></div>`;
    } catch (error) {
      checkoutForm.querySelector(".form-message").textContent = error.message || "Your order request could not be saved.";
      checkoutForm.querySelector(".form-message").classList.add("error");
      button.disabled = false;
    }
  }

  const memberForm = event.target.closest("[data-membership-form]");
  const contactForm = event.target.closest("[data-contact-form]");
  const form = memberForm || contactForm;
  if (!form) return;
  event.preventDefault();
  const message = form.querySelector("[data-form-message]");
  const button = form.querySelector('button[type="submit"]');
  const data = Object.fromEntries(new FormData(form).entries());
  if (memberForm) data.consent = form.elements.consent.checked;
  button.disabled = true;
  message.textContent = "Sending…";
  message.classList.remove("success", "error");
  try {
    const response = await fetch(memberForm ? "/api/membership" : "/api/contact", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Your message could not be sent.");
    message.textContent = result.message;
    message.classList.add("success");
    form.reset();
  } catch (error) {
    message.textContent = error.message || "Could not connect. Please try again.";
    message.classList.add("error");
  } finally {
    button.disabled = false;
  }
});

if (filterList) loadCategories();
if (catalogGrid || featuredGrid) loadBooks();
if (searchField) searchField.addEventListener("input", loadBooks);
const hubSearchForm = document.querySelector("[data-hub-search]");
if (hubSearchForm) {
  hubSearchForm.addEventListener("submit", (event) => {
    event.preventDefault();
    document.querySelector("#library").scrollIntoView({ behavior: "smooth" });
  });
}

const menuToggle = document.querySelector(".menu-toggle");
if (menuToggle) {
  menuToggle.addEventListener("click", () => {
    const expanded = menuToggle.getAttribute("aria-expanded") === "true";
    menuToggle.setAttribute("aria-expanded", String(!expanded));
    menuToggle.setAttribute("aria-label", expanded ? "Open menu" : "Close menu");
    menuToggle.textContent = expanded ? "☰" : "×";
    document.querySelector(".site-nav").classList.toggle("nav-open", !expanded);
  });
}

document.querySelectorAll("[data-year]").forEach((element) => {
  element.textContent = new Date().getFullYear();
});
updateCartCount();