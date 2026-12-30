import { DEFAULT_DEALER_ID, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "./config.js";

const TOKEN_KEY = "mtc-dealer-admin-token";

export function dealerId() {
  return DEFAULT_DEALER_ID;
}

export function setDealerAdminToken(token) {
  if (typeof localStorage === "undefined") return;
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export function getDealerAdminToken() {
  if (typeof localStorage === "undefined") return "";
  return localStorage.getItem(TOKEN_KEY) || "";
}

function isLocalHost() {
  if (typeof location === "undefined") return false;
  return location.hostname === "localhost" || location.hostname === "127.0.0.1";
}

function localApiBase() {
  if (typeof location === "undefined") return "";
  if (location.protocol === "file:") return "http://localhost:4173";
  return "";
}

async function parse(res) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || data.message || ("HTTP " + res.status));
  return data;
}

async function localAvailable() {
  if (!isLocalHost() && location.protocol !== "file:") return false;
  try {
    const res = await fetch(localApiBase() + "/api/health", { cache: "no-store" });
    return res.ok;
  } catch {
    return false;
  }
}

async function supabaseFunction(name, { method = "POST", body, admin = false, query = "" } = {}) {
  const headers = {
    apikey: SUPABASE_PUBLISHABLE_KEY,
    Authorization: "Bearer " + (admin ? getDealerAdminToken() : SUPABASE_PUBLISHABLE_KEY),
  };
  if (admin) headers["x-dealer-admin-token"] = getDealerAdminToken();
  if (body) headers["Content-Type"] = "application/json";
  const res = await fetch(SUPABASE_URL + "/functions/v1/" + name + query, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  return parse(res);
}

export async function fetchDealer(id) {
  if (await localAvailable()) {
    const res = await fetch(localApiBase() + "/api/dealers/" + encodeURIComponent(id || DEFAULT_DEALER_ID));
    return parse(res);
  }
  if (getDealerAdminToken()) {
    return supabaseFunction("dealer-admin", { body: { action: "getDealer", dealerId: id || DEFAULT_DEALER_ID }, admin: true });
  }
  return supabaseFunction("public-dealer", {
    method: "GET",
    query: "?dealerId=" + encodeURIComponent(id || DEFAULT_DEALER_ID),
  });
}

export async function saveDealer(dealer) {
  if (await localAvailable()) {
    const res = await fetch(localApiBase() + "/api/dealers/" + encodeURIComponent(dealer.id), {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(dealer),
    });
    return parse(res);
  }
  return supabaseFunction("dealer-admin", {
    body: { action: "saveDealer", dealerId: dealer.id, dealer },
    admin: true,
  });
}

export async function fetchOrders(id) {
  if (await localAvailable()) {
    const res = await fetch(localApiBase() + "/api/orders?dealerId=" + encodeURIComponent(id || DEFAULT_DEALER_ID));
    return parse(res);
  }
  return supabaseFunction("dealer-admin", {
    body: { action: "listOrders", dealerId: id || DEFAULT_DEALER_ID },
    admin: true,
  });
}

export async function patchOrder(id, body) {
  if (await localAvailable()) {
    const res = await fetch(localApiBase() + "/api/orders/" + encodeURIComponent(id), {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return parse(res);
  }
  return supabaseFunction("dealer-admin", {
    body: { action: "patchOrder", orderId: id, ...body },
    admin: true,
  });
}

export async function gateAddress(dealerIdValue, address) {
  if (await localAvailable()) {
    const res = await fetch(localApiBase() + "/api/gate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dealerId: dealerIdValue, address }),
    });
    return parse(res);
  }
  return supabaseFunction("gate-address", { body: { dealerId: dealerIdValue, address } });
}

export async function submitOrder(payload) {
  if (await localAvailable()) {
    const res = await fetch(localApiBase() + "/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    return parse(res);
  }
  return supabaseFunction("submit-order", { body: payload });
}

export function orderSiteUrl(id) {
  const dealer = encodeURIComponent(id || DEFAULT_DEALER_ID);
  return "order.html?dealer=" + dealer;
}
