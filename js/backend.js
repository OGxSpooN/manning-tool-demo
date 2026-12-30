const DEFAULT_DEALER_ID = "manning";

export function dealerId() {
  return DEFAULT_DEALER_ID;
}

export function apiBase() {
  if (typeof location === "undefined") return "";
  if (location.protocol === "file:") return "http://localhost:4173";
  return "";
}

async function parse(res) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || ("HTTP " + res.status));
  return data;
}

export async function fetchDealer(id) {
  const res = await fetch(apiBase() + "/api/dealers/" + encodeURIComponent(id || DEFAULT_DEALER_ID));
  return parse(res);
}

export async function saveDealer(dealer) {
  const res = await fetch(apiBase() + "/api/dealers/" + encodeURIComponent(dealer.id), {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dealer),
  });
  return parse(res);
}

export async function fetchOrders(id) {
  const res = await fetch(apiBase() + "/api/orders?dealerId=" + encodeURIComponent(id || DEFAULT_DEALER_ID));
  return parse(res);
}

export async function patchOrder(id, body) {
  const res = await fetch(apiBase() + "/api/orders/" + encodeURIComponent(id), {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return parse(res);
}

export function orderSiteUrl(id) {
  const dealer = encodeURIComponent(id || DEFAULT_DEALER_ID);
  return "order.html?dealer=" + dealer;
}
