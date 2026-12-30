const params = new URLSearchParams(location.search);
const dealerId = params.get("dealer") || "manning";
const apiBase = (params.get("api") || "").replace(/\/$/, "");

const state = {
  dealer: null,
  catalog: [],
  cart: [],
  address: "",
  allowed: false,
};

const $ = (id) => document.getElementById(id);

function api(path) {
  return apiBase + path;
}

function money(n) {
  return "$" + (Number(n) || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

async function loadDealer() {
  const res = await fetch(api("/api/dealers/" + encodeURIComponent(dealerId)));
  if (!res.ok) throw new Error("Dealer ordering is unavailable.");
  const data = await res.json();
  state.dealer = data.dealer;
  $("dealerName").textContent = state.dealer.name + " ordering";
}

async function loadCatalog() {
  const res = await fetch("data/ecwid-catalog.json", { cache: "no-store" });
  if (res.ok) {
    const data = await res.json();
    state.catalog = data.items || [];
    return;
  }
  const csv = await fetch("cornwell-catalog.csv").then((r) => r.text());
  state.catalog = csv.split(/\n/).slice(1).filter(Boolean).map((line) => {
    const cols = line.split(",");
    return { cornwell_sku: cols[0], name: cols[3], suggested_retail_price: Number(cols[7] || 0), image_url: "" };
  });
}

function renderCatalog() {
  const q = $("searchInput").value.trim().toLowerCase();
  const hits = state.catalog.filter((p) => {
    const blob = [p.cornwell_sku, p.name, p.category, p.subcategory, p.description].join(" ").toLowerCase();
    return !q || blob.includes(q);
  }).slice(0, 40);
  $("catalogList").innerHTML = hits.map((p) => `
    <div class="item">
      ${p.image_url ? `<img src="${esc(p.image_url)}" alt="">` : `<div></div>`}
      <div>
        <div class="badge">${esc(p.cornwell_sku)}</div>
        <div>${esc(p.name)}</div>
        <div class="muted">${esc(p.category || "")}${p.subcategory ? " · " + esc(p.subcategory) : ""}</div>
        <div class="price">${money(p.suggested_retail_price)}</div>
      </div>
      <button type="button" class="btn sm" data-add="${esc(p.cornwell_sku)}">Add</button>
    </div>
  `).join("") || '<div class="muted">No matching tools.</div>';
  $("catalogList").querySelectorAll("[data-add]").forEach((btn) => {
    btn.onclick = () => addToCart(btn.dataset.add);
  });
}

function addToCart(sku) {
  const product = state.catalog.find((p) => p.cornwell_sku === sku);
  if (!product) return;
  const existing = state.cart.find((l) => l.sku === sku);
  if (existing) existing.qty += 1;
  else state.cart.push({ sku, name: product.name, price: Number(product.suggested_retail_price) || 0, qty: 1 });
  renderCart();
}

function renderCart() {
  if (!state.cart.length) {
    $("cartList").textContent = "No items yet.";
    return;
  }
  $("cartList").innerHTML = state.cart.map((l) => `<div>${l.qty} × ${esc(l.name)} (${esc(l.sku)}) · ${money(l.price * l.qty)}</div>`).join("");
}

async function checkAddress() {
  const address = $("addressInput").value.trim();
  $("gateMsg").textContent = "Checking address…";
  $("denyCard").classList.add("hide");
  const res = await fetch(api("/api/gate"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ dealerId, address }),
  });
  const data = await res.json();
  if (!res.ok) {
    $("gateMsg").textContent = data.error || "Could not check that address.";
    return;
  }
  if (!data.allowed) {
    state.allowed = false;
    $("shopApp").classList.add("hide");
    $("denyCard").classList.remove("hide");
    $("denyMsg").textContent = data.message || "We'll connect you with your local dealer.";
    if (data.contact) {
      $("denyContact").textContent = [data.contact.name, data.contact.phone, data.contact.email].filter(Boolean).join(" · ");
    } else {
      $("denyContact").textContent = "We'll connect you with your local dealer.";
    }
    $("gateMsg").textContent = data.matchedAddress ? ("Matched: " + data.matchedAddress) : "";
    return;
  }
  state.allowed = true;
  state.address = address;
  $("gateCard").classList.add("hide");
  $("shopApp").classList.remove("hide");
  $("okAddr").textContent = "In territory · " + (data.matchedAddress || address);
  $("gateHint").textContent = "Browse the catalog and send an order request.";
  renderCatalog();
}

async function submitOrder() {
  $("submitMsg").textContent = "Submitting…";
  const res = await fetch(api("/api/orders"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      dealerId,
      address: state.address,
      shopName: $("shopName").value,
      contactName: $("contactName").value,
      phone: $("phone").value,
      notes: $("notes").value,
      items: state.cart,
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    $("submitMsg").textContent = data.error || "Order was not accepted.";
    if (res.status === 403) {
      state.allowed = false;
      $("shopApp").classList.add("hide");
      $("gateCard").classList.remove("hide");
    }
    return;
  }
  state.cart = [];
  renderCart();
  $("submitMsg").textContent = "Request " + data.order.id + " sent to the dealer. No payment was taken.";
}

async function boot() {
  try {
    await loadDealer();
    await loadCatalog();
  } catch (err) {
    $("gateHint").textContent = err.message + " Start the local server with npm start.";
  }
  $("gateBtn").onclick = () => checkAddress().catch((err) => { $("gateMsg").textContent = err.message; });
  $("searchInput").oninput = renderCatalog;
  $("submitBtn").onclick = () => submitOrder().catch((err) => { $("submitMsg").textContent = err.message; });
}

boot();
