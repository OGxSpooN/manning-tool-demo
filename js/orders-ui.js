import { fetchOrders, patchOrder } from "./backend.js";
import { esc, money } from "./util.js";

export async function renderOrdersView(viewEl, { toast, onBack, onConvert }) {
  viewEl.innerHTML = `
    <button type="button" class="btn sm" id="backMore">Back</button>
    <div class="card">
      <div class="lbl">Online order requests</div>
      <div class="muted">Requests from the gated dealer ordering page. Review, convert to an invoice, or decline.</div>
      <button type="button" class="btn sm" id="refreshOrders">Refresh</button>
    </div>
    <div id="orderList"></div>
  `;
  viewEl.querySelector("#backMore").onclick = onBack;

  async function load() {
    const mount = viewEl.querySelector("#orderList");
    try {
      const data = await fetchOrders("manning");
      const orders = data.orders || [];
      if (!orders.length) {
        mount.innerHTML = '<div class="card"><div class="muted">No order requests yet.</div></div>';
        return;
      }
      mount.innerHTML = orders.map((o) => `
        <div class="card ${o.status === "pending" ? "accent" : ""}">
          <div style="display:flex;justify-content:space-between;gap:6px;">
            <span class="badge sku">${esc(o.id)}</span>
            <span class="badge dest">${esc(o.status)}</span>
          </div>
          <strong>${esc(o.shopName)}</strong>
          <div class="muted">${esc(o.matchedAddress || o.address)}</div>
          <div class="muted">${esc(o.contactName || "")} ${esc(o.phone || "")}</div>
          ${(o.items || []).map((l) => `<div>${l.qty} × ${esc(l.name)} (${esc(l.sku)}) · ${money((l.price || 0) * (l.qty || 0))}</div>`).join("")}
          ${o.notes ? `<div class="muted">${esc(o.notes)}</div>` : ""}
          ${o.status === "pending" ? `<div class="btn-row">
            <button type="button" class="btn sm good" data-convert="${esc(o.id)}">Convert to invoice</button>
            <button type="button" class="btn sm danger" data-decline="${esc(o.id)}">Decline</button>
          </div>` : ""}
        </div>
      `).join("");
      mount.querySelectorAll("[data-convert]").forEach((btn) => {
        btn.onclick = async () => {
          const order = orders.find((o) => o.id === btn.dataset.convert);
          if (!order) return;
          await onConvert(order);
        };
      });
      mount.querySelectorAll("[data-decline]").forEach((btn) => {
        btn.onclick = async () => {
          await patchOrder(btn.dataset.decline, { status: "declined" });
          toast("Order declined");
          load();
        };
      });
    } catch (err) {
      mount.innerHTML = `<div class="card warn"><div class="muted">Could not load orders. Run npm start. ${esc(err.message)}</div></div>`;
    }
  }

  viewEl.querySelector("#refreshOrders").onclick = load;
  await load();
}
