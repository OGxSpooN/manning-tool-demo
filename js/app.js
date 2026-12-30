import {
  applyPlacementMove, catalogToRows, decrementSale, findProduct, linkBarcode, normalizeProduct,
  normalizeRows, parseCsvText, qtyOnHand, restoreQty, searchCatalog, upsertProduct, validateProduct,
  CATALOG_HEADERS, DEFAULT_DESTINATIONS, DEFAULT_LOCATIONS, emptyProduct,
} from "./catalog.js";
import { parsePrice, speechSupported } from "./voice.js";
import { nearestShop, formatDistance } from "./gps.js";
import { addInvoiceLine, customerInvoiceHtml, customerInvoiceText, invoiceTotals, nextInvoiceNumber } from "./invoice.js";
import {
  DEFAULT_TEMPLATES, fillTemplate, mailHref, matchCustomer, parsePaymentCsv, paymentQueue, smsHref,
} from "./payments.js";
import { mergeSettings } from "./settings.js";
import { generateRouteSeed, WALKIN_SHOP } from "./seed.js";
import { kvSet, loadState, putAll, putOne, saveCatalog } from "./db.js";
import { backupFilename, buildBackup, parseBackup } from "./backup.js";
import { cameraSupported, createWedgeListener } from "./scan.js";
import { downloadBlob, downloadText, esc, money, nowISO, todayISO, toCsv, uid } from "./util.js";
import { catalogImportLabel, mergeImportedCatalog } from "./merge-catalog.js";
import { renderZonesView } from "./zones.js";
import { renderOrdersView } from "./orders-ui.js";
import { patchOrder, setDealerAdminToken } from "./backend.js";

const $ = (id) => document.getElementById(id);
const viewEl = $("view");
const modalEl = $("modal");

const state = {
  view: "scan",
  moreView: "home",
  settings: mergeSettings(),
  catalog: [],
  shops: [WALKIN_SHOP],
  customers: [],
  invoices: [],
  payments: [],
  scanLog: [],
  meta: {},
  shop: WALKIN_SHOP,
  product: null,
  matchedVia: "",
  unknownCode: "",
  paused: false,
  lastLoad: null,
  lines: [],
  invoiceNo: "MTC-1001",
  invoiceDate: new Date().toLocaleString(),
  query: "",
  catalogQuery: "",
  customerQuery: "",
  shopQuery: "",
  paymentLimit: 20,
  gpsStatus: "GPS idle. Pick a shop if signal is weak.",
  watchId: null,
  listening: false,
  hideWholesaleSession: false,
};

let scanner = null;
let scanning = false;
let rec = null;
let toastTimer = null;
let wedge = null;

function toast(msg) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.remove("hide");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add("hide"), 2400);
}

function persistSettings() {
  return kvSet("settings", state.settings);
}

async function persistAll() {
  await Promise.all([
    persistSettings(),
    saveCatalog(state.catalog),
    putAll("shops", state.shops),
    putAll("customers", state.customers),
    putAll("invoices", state.invoices),
    putAll("payments", state.payments),
    putAll("scanLog", state.scanLog),
    kvSet("meta", state.meta),
  ]);
}

function currentShop() {
  return state.shops.find((s) => s.id === state.settings.lastShopId) || state.shop || WALKIN_SHOP;
}

function setShop(shop) {
  state.shop = shop || WALKIN_SHOP;
  state.settings.lastShopId = state.shop.id;
  persistSettings();
  renderChrome();
}

function renderChrome() {
  const shop = currentShop();
  $("stopPillText").textContent = shop.name;
  $("offlineBadge").textContent = navigator.onLine ? "Online · saved on this phone" : "Offline · saved on this phone";
  document.querySelectorAll("#nav button").forEach((b) => b.classList.toggle("on", b.dataset.view === state.view));
}

function setView(name) {
  state.view = name;
  if (name !== "scan") stopScanner();
  if (name !== "invoice") stopListening();
  render();
  window.scrollTo(0, 0);
}

function render() {
  renderChrome();
  if (state.view === "scan") renderScan();
  else if (state.view === "catalog") renderCatalog();
  else if (state.view === "invoice") renderInvoice();
  else if (state.view === "customers") renderCustomers();
  else renderMore();
}

function firstRunNeeded() {
  return !state.catalog.length && !state.customers.length && !state.meta.onboarded;
}

function renderScan() {
  if (firstRunNeeded()) {
    viewEl.innerHTML = firstRunHtml();
    bindFirstRun();
    return;
  }
  const s = state.settings;
  const isLoad = s.action === "load";
  viewEl.innerHTML = `
    <div class="card sticky" id="stickyCard">
      <div class="lbl">Sticky scan settings</div>
      <div class="seg three">
        <button type="button" data-action="sell" class="${s.action === "sell" ? "on" : ""}">Sell</button>
        <button type="button" data-action="load" class="${s.action === "load" ? "on" : ""}">Load</button>
        <button type="button" data-action="lookup" class="${s.action === "lookup" ? "on" : ""}">Lookup</button>
      </div>
      <div class="grid2">
        <div class="field"><label>Destination</label>
          <select id="destSelect">${optionList(unique([s.destination, ...DEFAULT_DESTINATIONS, ...state.shops.filter((x) => x.id !== "walkin").slice(0, 12).map((x) => x.name)]), s.destination)}</select>
        </div>
        <div class="field"><label>Location</label>
          <select id="locSelect">${optionList(unique([s.location, ...DEFAULT_LOCATIONS]), s.location)}</select>
        </div>
      </div>
      ${isLoad ? `<div class="grid2">
        <div class="field"><label>From</label>
          <select id="fromSelect">${optionList(["Receiving/Box", "Shop Storage", "Truck Bay/Shelf", "Customer Hold"], s.from)}</select>
        </div>
        <div class="field"><label>Qty per scan</label>
          <input id="qtyInput" type="number" min="1" value="${Number(s.qty) || 1}" inputmode="numeric">
        </div>
      </div>` : ""}
      <div class="toggle-row">
        <label class="chk"><input type="checkbox" id="taxToggle" ${s.taxEnabled ? "checked" : ""}> Tax ${Number(s.taxRate) || 0}%</label>
        <label class="chk"><input type="checkbox" id="hideWhl" ${s.hideWholesale ? "checked" : ""}> Hide wholesale</label>
      </div>
    </div>
    <div class="btn-row">
      <button type="button" class="btn primary" id="camBtn">${scanning ? "Stop Camera" : "Start Live Camera"}</button>
    </div>
    <div class="scanner-shell ${scanning ? "" : "hide"}" id="scannerShell">
      <div id="reader"></div>
      <div class="reticle-overlay"><div class="reticle-box"><div class="scan-laser"></div></div></div>
      <div class="scanner-hud"><span class="badge ${state.paused ? "paused" : "live"}" id="scanHud">${state.paused ? "PAUSED" : (isLoad ? "LOAD · " + s.destination : "LIVE · camera or handheld")}</span></div>
      <div class="lock-flash" id="lockFlash"></div>
    </div>
    <div class="muted" id="scanMsg">${cameraSupported() ? "Use the camera, a Bluetooth/USB scanner, or type a barcode / Cornwell SKU." : "Camera unavailable here. Use a handheld scanner or search."}</div>
    <div style="display:flex;gap:6px;">
      <input id="scanInput" placeholder="Scan barcode, Cornwell SKU, or name" autocomplete="off" value="${esc(state.query)}">
      <button type="button" class="btn sm primary" id="goBtn" style="min-width:72px;">Go</button>
    </div>
    <div class="search-drop hide" id="searchDrop"></div>
    <div id="resultMount"></div>
    <div id="unmatchedMount"></div>
    ${isLoad ? `<details class="card"><summary>Recent load scans (${state.scanLog.length})</summary><div id="loadLog"></div></details>` : ""}
  `;
  bindScan();
  renderResult();
  renderUnmatched();
  renderLoadLog();
}

function optionList(values, selected) {
  return values.filter(Boolean).map((v) => `<option value="${esc(v)}" ${v === selected ? "selected" : ""}>${esc(v)}</option>`).join("");
}
function unique(arr) {
  return [...new Set(arr.filter(Boolean))];
}

function bindScan() {
  viewEl.querySelectorAll("[data-action]").forEach((b) => {
    b.onclick = () => {
      state.settings.action = b.dataset.action;
      persistSettings();
      renderScan();
    };
  });
  const dest = $("destSelect");
  const loc = $("locSelect");
  if (dest) dest.onchange = () => { state.settings.destination = dest.value; persistSettings(); };
  if (loc) loc.onchange = () => { state.settings.location = loc.value; persistSettings(); };
  const from = $("fromSelect");
  const qty = $("qtyInput");
  if (from) from.onchange = () => { state.settings.from = from.value; persistSettings(); };
  if (qty) qty.onchange = () => { state.settings.qty = Math.max(1, parseInt(qty.value, 10) || 1); persistSettings(); };
  $("taxToggle").onchange = (e) => { state.settings.taxEnabled = e.target.checked; persistSettings(); };
  $("hideWhl").onchange = (e) => { state.settings.hideWholesale = e.target.checked; persistSettings(); renderResult(); };
  $("camBtn").onclick = () => (scanning ? stopScanner() : startScanner());
  $("goBtn").onclick = () => handleScan($("scanInput").value, "manual");
  $("scanInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleScan($("scanInput").value, "manual");
    }
  });
  $("scanInput").addEventListener("input", (e) => {
    state.query = e.target.value;
    const q = state.query.trim();
    const box = $("searchDrop");
    if (q.length < 2) { box.classList.add("hide"); box.innerHTML = ""; return; }
    const hits = searchCatalog(state.catalog, q, 8);
    if (!hits.length) { box.classList.add("hide"); return; }
    box.innerHTML = hits.map((p) => `<button type="button" class="search-item" data-sku="${esc(p.cornwell_sku)}"><strong>${esc(p.cornwell_sku)}</strong> · ${esc(p.name)}<div class="muted">${esc(p.scan_barcode || "no barcode")} · ${money(p.suggested_retail_price)}</div></button>`).join("");
    box.classList.remove("hide");
    box.querySelectorAll("[data-sku]").forEach((b) => {
      b.onclick = () => handleScan(b.dataset.sku, "search");
    });
  });
}

function renderResult() {
  const mount = $("resultMount");
  if (!mount) return;
  const p = state.product;
  if (!p) { mount.innerHTML = ""; return; }
  const hide = state.settings.hideWholesale;
  const margin = (Number(p.suggested_retail_price) || 0) - (Number(p.wholesale_price) || 0);
  const load = state.settings.action === "load" && state.lastLoad && state.lastLoad.sku === p.cornwell_sku;
  mount.innerHTML = `<div class="card good">
    ${load ? `<span class="badge live">Loaded +${state.lastLoad.qty} → ${esc(state.lastLoad.dest)}</span>` : ""}
    <div style="display:flex;justify-content:space-between;gap:6px;flex-wrap:wrap;">
      <span class="badge sku">${esc(p.cornwell_sku)}</span>
      <span class="badge dest">${esc(p.destination || "")} · ${esc(p.location || "")}</span>
    </div>
    <div style="font-size:17px;font-weight:800;">${esc(p.name)}</div>
    <div class="muted mono">Barcode ${esc(p.scan_barcode || "none")} · matched by ${esc(state.matchedVia)}</div>
    <div class="kv"><span>Wholesale</span><span>${hide ? "Hidden" : money(p.wholesale_price)}</span></div>
    <div class="kv"><span>Suggested retail</span><span>${money(p.suggested_retail_price)}</span></div>
    <div class="kv"><span>Margin at retail</span><span>${hide ? "Hidden" : money(margin)}</span></div>
    <div class="kv"><span>Qty on hand</span><span>${qtyOnHand(p)} · Truck ${p.truck_qty || 0} · Storage ${p.storage_qty || 0}</span></div>
    <div class="btn-row">
      ${load ? `<button type="button" class="btn amber" id="undoLoad">Undo load</button>` : `<button type="button" class="btn primary" id="addInv">Add to invoice</button>`}
      <button type="button" class="btn sm" id="editHit">Edit</button>
    </div>
    ${!load ? `<button type="button" class="btn" id="voiceHit">Voice / custom price</button>` : ""}
  </div>`;
  const add = $("addInv");
  if (add) add.onclick = () => {
    const price = state.settings.priceMode === "wholesale" ? p.wholesale_price : p.suggested_retail_price;
    state.lines = addInvoiceLine(state.lines, p, price, 1);
    toast("Added " + p.cornwell_sku);
  };
  const voice = $("voiceHit");
  if (voice) voice.onclick = () => setView("invoice");
  $("editHit").onclick = () => openProductModal(p);
  const undo = $("undoLoad");
  if (undo) undo.onclick = () => undoLastLoad();
}

function renderUnmatched() {
  const mount = $("unmatchedMount");
  if (!mount) return;
  if (!state.unknownCode) { mount.innerHTML = ""; return; }
  mount.innerHTML = `<div class="card warn">
    <span class="badge paused">Unmatched · scanner paused</span>
    <div class="mono">${esc(state.unknownCode)}</div>
    <div class="seg">
      <button type="button" class="on" id="umNew">Add new item</button>
      <button type="button" id="umLink">Link to SKU</button>
    </div>
    <div id="umNewPane">
      <div class="grid2">
        <div class="field"><label>Cornwell SKU</label><input id="umSku"></div>
        <div class="field"><label>Name</label><input id="umName"></div>
      </div>
      <div class="grid2">
        <div class="field"><label>Wholesale</label><input id="umWhl" inputmode="decimal"></div>
        <div class="field"><label>Retail</label><input id="umSrp" inputmode="decimal"></div>
      </div>
      <button type="button" class="btn good" id="umSave">Save item & resume</button>
    </div>
    <div id="umLinkPane" class="hide">
      <input id="umFilter" placeholder="Filter SKU or name">
      <select id="umSelect"></select>
      <button type="button" class="btn amber" id="umLinkSave">Link barcode & resume</button>
    </div>
    <button type="button" class="btn sm" id="umSkip">Skip / resume</button>
  </div>`;
  const fillSelect = (q) => {
    const sel = $("umSelect");
    sel.innerHTML = searchCatalog(state.catalog, q, 40).map((p) => `<option value="${esc(p.cornwell_sku)}">${esc(p.cornwell_sku)} · ${esc(p.name)}</option>`).join("");
  };
  fillSelect("");
  $("umNew").onclick = () => { $("umNewPane").classList.remove("hide"); $("umLinkPane").classList.add("hide"); };
  $("umLink").onclick = () => { $("umNewPane").classList.add("hide"); $("umLinkPane").classList.remove("hide"); };
  $("umFilter").oninput = (e) => fillSelect(e.target.value);
  $("umSkip").onclick = () => { state.unknownCode = ""; state.paused = false; renderUnmatched(); };
  $("umSave").onclick = async () => {
    const product = normalizeProduct({
      cornwell_sku: $("umSku").value,
      scan_barcode: state.unknownCode,
      name: $("umName").value,
      wholesale_price: $("umWhl").value,
      suggested_retail_price: $("umSrp").value,
      qty_on_hand: state.settings.action === "load" ? state.settings.qty : 1,
      destination: state.settings.destination,
      location: state.settings.location,
    });
    const errors = validateProduct(product);
    if (errors.length) { toast(errors[0]); return; }
    const res = upsertProduct(state.catalog, product);
    state.catalog = res.catalog;
    await saveCatalog(state.catalog);
    state.unknownCode = "";
    state.paused = false;
    handleScan(product.cornwell_sku, "manual");
    toast("Saved " + product.cornwell_sku);
  };
  $("umLinkSave").onclick = async () => {
    const sku = $("umSelect").value;
    const hit = findProduct(state.catalog, sku);
    if (!hit) return;
    linkBarcode(hit.product, state.unknownCode);
    await saveCatalog(state.catalog);
    state.unknownCode = "";
    state.paused = false;
    handleScan(sku, "manual");
    toast("Linked barcode to " + sku);
  };
}

function renderLoadLog() {
  const el = $("loadLog");
  if (!el) return;
  el.innerHTML = state.scanLog.slice(0, 20).map((e) => `<div class="muted">${esc(e.time)} · ${esc(e.sku)} +${e.qty} → ${esc(e.dest)}</div>`).join("") || '<div class="muted">No load scans yet.</div>';
}

async function handleScan(raw, source) {
  const code = String(raw || "").trim();
  if (!code) return;
  const hit = findProduct(state.catalog, code) || (searchCatalog(state.catalog, code, 1)[0] ? { product: searchCatalog(state.catalog, code, 1)[0], via: "search", code } : null);
  if (!hit) {
    beep(false);
    state.paused = true;
    state.unknownCode = code;
    state.product = null;
    if (state.view !== "scan") setView("scan");
    else { renderResult(); renderUnmatched(); }
    return;
  }
  beep(true);
  state.product = hit.product;
  state.matchedVia = hit.via + " " + (hit.code || code);
  state.unknownCode = "";
  state.paused = false;
  state.query = "";
  flashLock();
  if (state.settings.action === "load") {
    const qty = Math.max(1, Number(state.settings.qty) || 1);
    const prev = applyPlacementMove(hit.product, state.settings.from, state.settings.destination, state.settings.location, qty);
    const entry = {
      id: uid("scan"),
      time: new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }),
      sku: hit.product.cornwell_sku,
      qty,
      dest: state.settings.destination,
      prev,
    };
    state.lastLoad = entry;
    state.scanLog.unshift(entry);
    await saveCatalog(state.catalog);
    await putOne("scanLog", entry);
    toast("Loaded +" + qty + " " + hit.product.cornwell_sku);
  } else {
    state.lastLoad = null;
  }
  if (state.view !== "scan") setView("scan");
  else {
    const input = $("scanInput");
    if (input) input.value = "";
    const drop = $("searchDrop");
    if (drop) drop.classList.add("hide");
    renderResult();
    renderUnmatched();
    renderLoadLog();
  }
}

async function undoLastLoad() {
  const entry = state.lastLoad;
  if (!entry) return;
  const hit = findProduct(state.catalog, entry.sku);
  if (hit) restoreQty(hit.product, entry.prev);
  state.lastLoad = null;
  await saveCatalog(state.catalog);
  renderResult();
  toast("Load undone");
}

function flashLock() {
  const fl = $("lockFlash");
  if (!fl) return;
  fl.classList.add("on");
  setTimeout(() => fl.classList.remove("on"), 220);
}

function beep(ok) {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = ok ? 1320 : 440;
    gain.gain.value = 0.08;
    osc.connect(gain); gain.connect(ctx.destination);
    osc.start(); osc.stop(ctx.currentTime + 0.12);
  } catch (e) {}
  try { if (navigator.vibrate) navigator.vibrate(ok ? 40 : [40, 30, 40]); } catch (e) {}
}

function startScanner() {
  const msg = $("scanMsg");
  if (typeof Html5Qrcode === "undefined") {
    if (msg) msg.textContent = "Camera library missing. Use handheld scanner or search.";
    return;
  }
  scanning = true;
  renderScan();
  if (typeof Html5Qrcode === "undefined" || !$("reader")) return;
  const formats = [
    Html5QrcodeSupportedFormats.UPC_A, Html5QrcodeSupportedFormats.UPC_E, Html5QrcodeSupportedFormats.EAN_13,
    Html5QrcodeSupportedFormats.EAN_8, Html5QrcodeSupportedFormats.CODE_128, Html5QrcodeSupportedFormats.CODE_39,
    Html5QrcodeSupportedFormats.ITF, Html5QrcodeSupportedFormats.QR_CODE,
  ];
  scanner = scanner || new Html5Qrcode("reader", { formatsToSupport: formats, verbose: false });
  let last = "";
  let lastAt = 0;
  scanner.start({ facingMode: "environment" }, { fps: 12, qrbox: (w, h) => ({ width: Math.floor(w * 0.85), height: Math.floor(Math.min(h * 0.55, 150)) }) }, (txt) => {
    if (state.paused) return;
    const now = Date.now();
    if (txt === last && now - lastAt < 1500) return;
    last = txt; lastAt = now;
    handleScan(txt, "camera");
  }, () => {}).catch((e) => {
    scanning = false;
    const m = $("scanMsg");
    if (m) m.textContent = "Camera blocked: " + (e && e.message ? e.message : e);
    renderScan();
  });
}

function stopScanner() {
  if (scanner && scanning) {
    scanning = false;
    scanner.stop().then(() => { try { scanner.clear(); } catch (e) {} }).catch(() => {});
  } else scanning = false;
}

function renderCatalog() {
  const q = state.catalogQuery;
  const matched = searchCatalog(state.catalog, q);
  const rows = matched.slice(0, 80);
  viewEl.innerHTML = `
    <div class="card">
      <div class="lbl">Catalog · ${state.catalog.length} items</div>
      <div class="muted">Source: ${esc(state.settings.catalogSource || "none yet")}</div>
      <div class="muted">${esc(state.settings.catalogImportedAt ? ("Imported " + state.settings.catalogImportedAt) : "")}</div>
      <div style="display:flex;gap:6px;">
        <input id="catSearch" placeholder="Search SKU, barcode, name, location" value="${esc(q)}">
        <button type="button" class="btn sm good" id="addItem" style="white-space:nowrap;">+ Add</button>
      </div>
      <div class="btn-row">
        <button type="button" class="btn sm primary" id="importBtn">Import Excel / CSV</button>
        <button type="button" class="btn sm" id="importWebcat">Merge web catalog</button>
        <button type="button" class="btn sm" id="exportXlsx">Export Excel</button>
        <button type="button" class="btn sm" id="exportCsv">Export CSV</button>
      </div>
      <input type="file" id="fileImport" accept=".xlsx,.xls,.csv" class="hide">
    </div>
    <div class="muted">${matched.length > rows.length ? ("Showing " + rows.length + " of " + matched.length + " matches. Search to narrow.") : ""}</div>
    <div id="catList">${rows.length ? rows.map(catalogRow).join("") : '<div class="muted">No matching items.</div>'}</div>
  `;
  $("catSearch").oninput = (e) => { state.catalogQuery = e.target.value; renderCatalog(); $("catSearch").focus(); $("catSearch").setSelectionRange(state.catalogQuery.length, state.catalogQuery.length); };
  $("addItem").onclick = () => openProductModal(null);
  $("importBtn").onclick = () => $("fileImport").click();
  $("importWebcat").onclick = () => loadImportedCatalog(true);
  $("fileImport").onchange = onImportFile;
  $("exportXlsx").onclick = exportXlsx;
  $("exportCsv").onclick = exportCsv;
  viewEl.querySelectorAll("[data-edit]").forEach((b) => b.onclick = () => openProductModal(state.catalog.find((p) => p.cornwell_sku === b.dataset.edit)));
  viewEl.querySelectorAll("[data-open]").forEach((b) => b.onclick = () => handleScan(b.dataset.open, "catalog"));
  viewEl.querySelectorAll("[data-del]").forEach((b) => b.onclick = () => deleteProduct(b.dataset.del));
}

function catalogRow(p) {
  return `<div class="list-row">
    ${p.image_url ? `<img class="cat-thumb" src="${esc(p.image_url)}" alt="">` : ""}
    <div style="display:flex;justify-content:space-between;gap:6px;"><span class="badge sku">${esc(p.cornwell_sku)}</span><span class="badge dest">${esc(p.destination || "")}</span></div>
    <strong>${esc(p.name)}</strong>
    <div class="muted">${esc(p.category || "")} · Barcode ${esc(p.scan_barcode || "none")} · ${esc(p.location || "")} · qty ${qtyOnHand(p)}</div>
    <div class="muted">Wholesale ${money(p.wholesale_price)} · Retail ${money(p.suggested_retail_price)}</div>
    ${p.product_url ? `<div class="muted"><a href="${esc(p.product_url)}" target="_blank" rel="noopener">Product page</a></div>` : ""}
    <div class="row-actions">
      <button type="button" class="btn sm" data-open="${esc(p.cornwell_sku)}">Open</button>
      <button type="button" class="btn sm" data-edit="${esc(p.cornwell_sku)}">Edit</button>
      <button type="button" class="btn sm danger" data-del="${esc(p.cornwell_sku)}">Delete</button>
    </div>
  </div>`;
}

function openProductModal(product) {
  const p = product || { ...emptyProduct(), destination: state.settings.destination, location: state.settings.location, qty_on_hand: 1, truck_qty: 1 };
  const isNew = !product;
  modalEl.classList.remove("hide");
  modalEl.onclick = (e) => { if (e.target === modalEl) closeModal(); };
  modalEl.innerHTML = `<div class="modal-sheet">
    <strong>${isNew ? "Add item" : "Edit " + esc(p.cornwell_sku)}</strong>
    <div class="grid2"><div class="field"><label>Cornwell SKU</label><input id="edSku" value="${esc(p.cornwell_sku)}"></div>
    <div class="field"><label>Scan barcode</label><input id="edBc" value="${esc(p.scan_barcode)}"></div></div>
    <div class="field"><label>Alt barcodes</label><input id="edAlt" value="${esc(p.alt_barcodes)}"></div>
    <div class="field"><label>Name / description</label><input id="edName" value="${esc(p.name)}"></div>
    <div class="grid2"><div class="field"><label>Wholesale</label><input id="edWhl" value="${p.wholesale_price || ""}"></div>
    <div class="field"><label>Suggested retail</label><input id="edSrp" value="${p.suggested_retail_price || ""}"></div></div>
    <div class="grid3">
      <div class="field"><label>Qty on hand</label><input id="edQty" type="number" value="${qtyOnHand(p)}"></div>
      <div class="field"><label>Truck qty</label><input id="edTruck" type="number" value="${p.truck_qty || 0}"></div>
      <div class="field"><label>Storage qty</label><input id="edStor" type="number" value="${p.storage_qty || 0}"></div>
    </div>
    <div class="grid2"><div class="field"><label>Location</label><input id="edLoc" value="${esc(p.location)}"></div>
    <div class="field"><label>Destination</label><input id="edDest" value="${esc(p.destination)}"></div></div>
    <div class="field"><label>Notes</label><textarea id="edNotes">${esc(p.notes)}</textarea></div>
    <div class="btn-row">
      <button type="button" class="btn good" id="edSave">Save</button>
      <button type="button" class="btn" id="edClose">Cancel</button>
      ${isNew ? "" : '<button type="button" class="btn danger" id="edDel">Delete</button>'}
    </div>
  </div>`;
  $("edClose").onclick = closeModal;
  $("edSave").onclick = async () => {
    const next = normalizeProduct({
      id: p.id,
      cornwell_sku: $("edSku").value,
      scan_barcode: $("edBc").value,
      alt_barcodes: $("edAlt").value,
      name: $("edName").value,
      wholesale_price: $("edWhl").value,
      suggested_retail_price: $("edSrp").value,
      qty_on_hand: $("edQty").value,
      truck_qty: $("edTruck").value,
      storage_qty: $("edStor").value,
      hold_qty: p.hold_qty || 0,
      location: $("edLoc").value,
      destination: $("edDest").value,
      notes: $("edNotes").value,
      category: p.category,
      brand: p.brand,
    });
    const errors = validateProduct(next);
    if (errors.length) { toast(errors[0]); return; }
    const res = upsertProduct(state.catalog, next);
    state.catalog = res.catalog;
    await saveCatalog(state.catalog);
    closeModal();
    toast("Saved " + next.cornwell_sku);
    render();
  };
  const del = $("edDel");
  if (del) del.onclick = () => deleteProduct(p.cornwell_sku);
}

function closeModal() {
  modalEl.classList.add("hide");
  modalEl.innerHTML = "";
}

async function deleteProduct(sku) {
  const p = state.catalog.find((x) => x.cornwell_sku === sku);
  if (!p) return;
  if (!confirm('Delete "' + p.cornwell_sku + " · " + p.name + '"?')) return;
  state.catalog = state.catalog.filter((x) => x.cornwell_sku !== sku);
  if (state.product && state.product.cornwell_sku === sku) state.product = null;
  await saveCatalog(state.catalog);
  closeModal();
  toast("Deleted " + sku);
  render();
}

async function onImportFile(ev) {
  const f = ev.target.files && ev.target.files[0];
  if (!f) return;
  try {
    let rows = [];
    if (/\.csv$/i.test(f.name)) rows = parseCsvText(await f.text());
    else {
      if (typeof XLSX === "undefined") throw new Error("Excel parser unavailable");
      const buf = await f.arrayBuffer();
      const wb = XLSX.read(new Uint8Array(buf), { type: "array" });
      const sn = wb.SheetNames.includes("Catalog") ? "Catalog" : wb.SheetNames[0];
      rows = normalizeRows(XLSX.utils.sheet_to_json(wb.Sheets[sn], { defval: "" }));
    }
    if (!rows.length) throw new Error("No valid rows found");
    state.catalog = rows;
    state.settings.catalogSource = "Imported: " + f.name;
    state.settings.demoDataLoaded = false;
    await persistAll();
    toast("Imported " + rows.length + " items");
    render();
  } catch (err) {
    toast("Import failed: " + err.message);
  }
  ev.target.value = "";
}

function exportCsv() {
  downloadText("manning-catalog.csv", toCsv(CATALOG_HEADERS, catalogToRows(state.catalog)), "text/csv;charset=utf-8");
  toast("Exported CSV");
}

function exportXlsx() {
  if (typeof XLSX === "undefined") { exportCsv(); return; }
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(catalogToRows(state.catalog)), "Catalog");
  XLSX.writeFile(wb, "manning-catalog.xlsx");
  toast("Exported Excel");
}

function renderInvoice() {
  const shop = currentShop();
  const totals = invoiceTotals(state.lines, state.settings);
  const hide = state.settings.hideWholesale;
  viewEl.innerHTML = `
    <div class="card">
      <div class="lbl">Quick sale · ${esc(shop.name)}</div>
      <div class="muted" id="voiceTarget">${state.product ? ("Active: " + esc(state.product.cornwell_sku) + " · " + esc(state.product.name)) : "Scan a tool first, or add from the last lookup."}</div>
      <button type="button" class="btn primary ${state.listening ? "rec" : ""}" id="micBtn">${state.listening ? "Listening… tap to stop" : 'Listen: "I\'ll sell it for you for $X"'}</button>
      <div class="muted" id="micStatus">${speechSupported() ? "Mic idle. Manual price always works." : "Speech recognition unavailable. Type the price."}</div>
      <div class="grid2">
        <input id="priceInput" placeholder="Agreed price" inputmode="decimal">
        <button type="button" class="btn good" id="applyPrice">Add to invoice</button>
      </div>
      <div class="muted" id="marginLine">${state.product && !hide ? ("Wholesale " + money(state.product.wholesale_price) + " · retail " + money(state.product.suggested_retail_price)) : ""}</div>
    </div>
    <div class="card">
      <div class="lbl">Customer invoice</div>
      <div class="seg">
        <button type="button" id="fmtStd" class="${state.settings.receiptFormat !== "thermal" ? "on" : ""}">Standard</button>
        <button type="button" id="fmtTh" class="${state.settings.receiptFormat === "thermal" ? "on" : ""}">Thermal 80mm</button>
      </div>
      <div id="lineList">${state.lines.map((l, i) => `<div class="kv"><span>${l.qty} × ${esc(l.sku)} · ${esc(l.name)}</span><span>${money(l.price * l.qty)} <button type="button" class="btn sm danger" data-rm="${i}">x</button></span></div>`).join("") || '<div class="muted">No items yet.</div>'}</div>
      <div id="printArea">${customerInvoiceHtml({ number: state.invoiceNo, date: state.invoiceDate, lines: state.lines, settings: state.settings, totals }, shop, state.settings.receiptFormat === "thermal")}</div>
      ${hide ? "" : `<div class="callout">Private margin: ${money(totals.margin)} (${totals.marginPct.toFixed(1)}%). Customer copy never shows wholesale.</div>`}
      <div class="btn-row">
        <button type="button" class="btn primary" id="printBtn">Print</button>
        <button type="button" class="btn" id="shareBtn">Share / Text</button>
        <button type="button" class="btn" id="emailBtn">Email</button>
      </div>
      <div class="btn-row">
        <button type="button" class="btn sm" id="saveInv">Save invoice</button>
        <button type="button" class="btn sm danger" id="clearInv">Clear</button>
      </div>
    </div>
  `;
  $("micBtn").onclick = toggleListen;
  $("applyPrice").onclick = applyManualPrice;
  $("priceInput").oninput = updateMargin;
  $("fmtStd").onclick = () => { state.settings.receiptFormat = "standard"; persistSettings(); renderInvoice(); };
  $("fmtTh").onclick = () => { state.settings.receiptFormat = "thermal"; persistSettings(); renderInvoice(); };
  $("printBtn").onclick = () => window.print();
  $("shareBtn").onclick = shareInvoice;
  $("emailBtn").onclick = emailInvoice;
  $("saveInv").onclick = saveInvoice;
  $("clearInv").onclick = () => { state.lines = []; renderInvoice(); };
  viewEl.querySelectorAll("[data-rm]").forEach((b) => b.onclick = () => { state.lines.splice(Number(b.dataset.rm), 1); renderInvoice(); });
}

function updateMargin() {
  const p = state.product;
  const v = parseFloat($("priceInput").value);
  const el = $("marginLine");
  if (!el || !p || Number.isNaN(v) || state.settings.hideWholesale) return;
  el.textContent = "Profit " + money(v - p.wholesale_price) + (v < p.wholesale_price ? " · below wholesale" : "");
}

function applyManualPrice() {
  if (!state.product) { toast("Scan or open a tool first."); return; }
  let v = parseFloat($("priceInput").value);
  if (Number.isNaN(v)) v = Number(state.product.suggested_retail_price) || 0;
  state.lines = addInvoiceLine(state.lines, state.product, v, 1);
  $("priceInput").value = "";
  toast("Added at " + money(v));
  renderInvoice();
}

function toggleListen() {
  if (state.listening) { stopListening(); return; }
  const C = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!C) { $("micStatus").textContent = "Speech recognition unavailable; type the price."; return; }
  rec = new C();
  rec.lang = "en-US";
  rec.interimResults = true;
  rec.onstart = () => { state.listening = true; renderInvoice(); };
  rec.onresult = (ev) => {
    let txt = "";
    let fin = false;
    for (let i = 0; i < ev.results.length; i++) {
      txt += ev.results[i][0].transcript;
      if (ev.results[i].isFinal) fin = true;
    }
    const st = $("micStatus");
    if (st) st.textContent = '"' + txt + '"';
    if (fin) {
      const r = parsePrice(txt);
      if (r.price != null) {
        const input = $("priceInput");
        if (input) input.value = r.price.toFixed(2);
        if (r.triggered && state.product) {
          state.lines = addInvoiceLine(state.lines, state.product, r.price, 1);
          toast("Voice price " + money(r.price));
          stopListening();
          renderInvoice();
        }
      }
    }
  };
  rec.onerror = () => stopListening();
  rec.onend = () => { state.listening = false; };
  rec.start();
}

function stopListening() {
  try { if (rec) rec.stop(); } catch (e) {}
  state.listening = false;
}

function invoicePayload() {
  const shop = currentShop();
  return {
    number: state.invoiceNo,
    date: state.invoiceDate,
    lines: state.lines,
    settings: state.settings,
    totals: invoiceTotals(state.lines, state.settings),
    customerName: shop.name,
  };
}

async function shareInvoice() {
  const text = customerInvoiceText(invoicePayload(), currentShop());
  if (navigator.share) {
    try { await navigator.share({ title: "Invoice " + state.invoiceNo, text }); return; } catch (e) {}
  }
  const shop = currentShop();
  window.location.href = smsHref(shop.phone, text);
}

function emailInvoice() {
  const shop = currentShop();
  const text = customerInvoiceText(invoicePayload(), shop);
  window.location.href = mailHref(shop.email, "Manning Tool Company Invoice " + state.invoiceNo, text);
}

async function saveInvoice() {
  if (!state.lines.length) { toast("Add items first."); return; }
  const shop = currentShop();
  const totals = invoiceTotals(state.lines, state.settings);
  const inv = {
    id: uid("inv"),
    number: state.invoiceNo,
    date: todayISO(),
    createdAt: nowISO(),
    shopId: shop.id,
    customerName: shop.name,
    lines: state.lines,
    totals,
  };
  for (const line of state.lines) {
    const hit = findProduct(state.catalog, line.sku);
    if (hit) decrementSale(hit.product, line.qty);
  }
  state.invoices.unshift(inv);
  const cust = state.customers.find((c) => c.shopId === shop.id);
  if (cust) {
    cust.balance = (Number(cust.balance) || 0) + totals.total;
    cust.lastPurchase = todayISO();
    await putOne("customers", cust);
  }
  await persistAll();
  state.invoiceNo = nextInvoiceNumber(state.invoices);
  state.lines = [];
  toast("Saved " + inv.number);
  renderInvoice();
}

function renderCustomers() {
  const q = state.customerQuery.trim().toLowerCase();
  const rows = state.customers.filter((c) => !q || (c.name + " " + c.shopName + " " + c.phone).toLowerCase().includes(q));
  const shops = state.shops.filter((s) => s.id !== "walkin").length;
  viewEl.innerHTML = `
    <div class="metrics">
      <div class="metric"><div class="v">${shops}</div><div class="l">Shops</div></div>
      <div class="metric"><div class="v">${state.customers.length}</div><div class="l">Customers</div></div>
    </div>
    <div class="card">
      <input id="custSearch" placeholder="Search tech, shop, or phone" value="${esc(state.customerQuery)}">
      <button type="button" class="btn sm good" id="addCust">+ Add customer</button>
    </div>
    <div id="custList">${rows.slice(0, 80).map(customerRow).join("") || '<div class="muted">No customers yet. Load demo data or add a shop.</div>'}</div>
    ${rows.length > 80 ? '<div class="muted">Showing first 80 matches. Search to narrow the list.</div>' : ""}
  `;
  $("custSearch").oninput = (e) => { state.customerQuery = e.target.value; renderCustomers(); const el = $("custSearch"); el.focus(); el.setSelectionRange(state.customerQuery.length, state.customerQuery.length); };
  $("addCust").onclick = () => openCustomerModal(null);
  viewEl.querySelectorAll("[data-cust]").forEach((b) => b.onclick = () => openCustomerModal(state.customers.find((c) => c.id === b.dataset.cust)));
}

function customerRow(c) {
  return `<div class="list-row">
    <strong>${esc(c.name)}</strong>
    <div class="muted">${esc(c.shopName)} · ${esc(c.phone || "no phone")}</div>
    <div class="kv"><span>Balance</span><span>${money(c.balance)}</span></div>
    <button type="button" class="btn sm" data-cust="${esc(c.id)}">Open account</button>
  </div>`;
}

function openCustomerModal(cust) {
  const c = cust || { id: uid("cust"), name: "", shopName: "", phone: "", email: "", balance: 0, weeklyPayment: 0, payMethod: "", notes: "" };
  const history = state.invoices.filter((inv) => inv.customerName === c.shopName || inv.shopId === c.shopId).slice(0, 8);
  modalEl.classList.remove("hide");
  modalEl.onclick = (e) => { if (e.target === modalEl) closeModal(); };
  modalEl.innerHTML = `<div class="modal-sheet">
    <strong>${cust ? esc(c.name) : "Add customer"}</strong>
    <div class="field"><label>Tech name</label><input id="cName" value="${esc(c.name)}"></div>
    <div class="field"><label>Shop</label><input id="cShop" value="${esc(c.shopName)}"></div>
    <div class="grid2"><div class="field"><label>Phone</label><input id="cPhone" value="${esc(c.phone)}"></div>
    <div class="field"><label>Email</label><input id="cEmail" value="${esc(c.email)}"></div></div>
    <div class="grid2"><div class="field"><label>Balance</label><input id="cBal" value="${c.balance || 0}"></div>
    <div class="field"><label>Weekly payment</label><input id="cWeek" value="${c.weeklyPayment || 0}"></div></div>
    <div class="lbl">Purchase history</div>
    ${history.map((inv) => `<div class="muted">${esc(inv.number)} · ${esc(inv.date)} · ${money(inv.totals && inv.totals.total)}</div>`).join("") || '<div class="muted">No saved invoices yet.</div>'}
    <div class="btn-row">
      <button type="button" class="btn good" id="cSave">Save</button>
      <button type="button" class="btn" id="cClose">Close</button>
    </div>
  </div>`;
  $("cClose").onclick = closeModal;
  $("cSave").onclick = async () => {
    c.name = $("cName").value.trim();
    c.shopName = $("cShop").value.trim();
    c.phone = $("cPhone").value.trim();
    c.email = $("cEmail").value.trim();
    c.balance = parseFloat($("cBal").value) || 0;
    c.weeklyPayment = parseFloat($("cWeek").value) || 0;
    if (!c.name || !c.shopName) { toast("Name and shop are required."); return; }
    let shop = state.shops.find((s) => s.name === c.shopName);
    if (!shop) {
      shop = { id: uid("shop"), name: c.shopName, contact: c.name, email: c.email, phone: c.phone, lat: 0, lng: 0, routeDay: "", sample: false };
      state.shops.push(shop);
    }
    c.shopId = shop.id;
    const idx = state.customers.findIndex((x) => x.id === c.id);
    if (idx >= 0) state.customers[idx] = c; else state.customers.unshift(c);
    await persistAll();
    closeModal();
    renderCustomers();
    toast("Saved " + c.name);
  };
}

function renderMore() {
  if (state.moreView === "payments") return renderPayments();
  if (state.moreView === "route") return renderRoute();
  if (state.moreView === "settings") return renderSettings();
  if (state.moreView === "zones") {
    return renderZonesView(viewEl, {
      toast,
      onBack: () => { state.moreView = "home"; renderMore(); },
    });
  }
  if (state.moreView === "orders") {
    return renderOrdersView(viewEl, {
      toast,
      onBack: () => { state.moreView = "home"; renderMore(); },
      onConvert: convertOrderToInvoice,
    });
  }
  const openPays = paymentQueue(state.payments, state.customers).length;
  viewEl.innerHTML = `
    <div class="card">
      <div class="lbl">Route desk</div>
      <button type="button" class="btn" data-more="route">GPS stops & shop override</button>
      <button type="button" class="btn" data-more="payments">Missed / declined payments (${openPays})</button>
      <button type="button" class="btn" data-more="orders">Online order requests</button>
      <button type="button" class="btn" data-more="zones">Dealer territory map</button>
      <button type="button" class="btn" data-more="settings">Settings, backup, Datacap / IBN</button>
    </div>
    <div class="card">
      <div class="muted">Install this app on the home screen for truck use with no monthly software cost. Data stays on the phone until you export a backup.</div>
      <a class="btn sm" href="test-barcodes.html">Print test barcodes</a>
      <a class="btn sm" href="prototypes.html">Earlier prototype demos</a>
    </div>
  `;
  viewEl.querySelectorAll("[data-more]").forEach((b) => b.onclick = () => { state.moreView = b.dataset.more; renderMore(); });
}

function renderRoute() {
  const shop = currentShop();
  viewEl.innerHTML = `
    <button type="button" class="btn sm" id="backMore">Back</button>
    <div class="card">
      <div class="lbl">Current stop</div>
      <div class="muted" id="gpsStatus">${esc(state.gpsStatus)}</div>
      <div class="btn-row">
        <button type="button" class="btn primary" id="gpsBtn">Use my GPS</button>
        <button type="button" class="btn" id="watchBtn">${state.watchId != null ? "Stop live tracking" : "Live tracking"}</button>
      </div>
      <div class="field"><label>Find a shop</label><input id="shopSearch" placeholder="Type a shop name" value="${esc(state.shopQuery)}"></div>
      <div class="field"><label>Manual stop override</label>
        <select id="shopSelect">${filteredShops().map((s) => `<option value="${esc(s.id)}" ${s.id === shop.id ? "selected" : ""}>${esc(s.name)}</option>`).join("")}</select>
      </div>
      <div class="grid2">
        <input id="spotName" placeholder="Save current GPS as shop">
        <button type="button" class="btn amber" id="saveSpot">Save GPS spot</button>
      </div>
    </div>
  `;
  $("backMore").onclick = () => { state.moreView = "home"; renderMore(); };
  $("shopSearch").oninput = (e) => { state.shopQuery = e.target.value; renderRoute(); const el = $("shopSearch"); el.focus(); el.setSelectionRange(state.shopQuery.length, state.shopQuery.length); };
  $("shopSelect").onchange = (e) => setShop(state.shops.find((s) => s.id === e.target.value));
  $("gpsBtn").onclick = pingGps;
  $("watchBtn").onclick = toggleWatch;
  $("saveSpot").onclick = saveGpsSpot;
}

function pingGps() {
  if (!navigator.geolocation) { state.gpsStatus = "GPS not supported. Use manual override."; renderRoute(); return; }
  state.gpsStatus = "Getting GPS fix…";
  renderRoute();
  navigator.geolocation.getCurrentPosition(onGps, (e) => { state.gpsStatus = "GPS error: " + e.message + ". Use manual override."; renderRoute(); }, { enableHighAccuracy: true, timeout: 15000 });
}

function onGps(pos) {
  const c = pos.coords;
  const hit = nearestShop(state.shops, c.latitude, c.longitude, state.settings.gpsMatchMeters);
  if (hit.matched) {
    setShop(hit.shop);
    state.gpsStatus = "Arrived at " + hit.shop.name + ".";
  } else if (hit.shop) {
    state.gpsStatus = "Nearest: " + hit.shop.name + " (" + formatDistance(hit.distance) + "). Confirm or override.";
  } else state.gpsStatus = "No shop coordinates saved yet.";
  if (state.moreView === "route") renderRoute();
  else renderChrome();
}

function toggleWatch() {
  if (!navigator.geolocation) return;
  if (state.watchId != null) {
    navigator.geolocation.clearWatch(state.watchId);
    state.watchId = null;
    renderRoute();
    return;
  }
  state.watchId = navigator.geolocation.watchPosition(onGps, (e) => { state.gpsStatus = "GPS error: " + e.message; }, { enableHighAccuracy: true });
  renderRoute();
}

function saveGpsSpot() {
  if (!navigator.geolocation) return;
  navigator.geolocation.getCurrentPosition(async (pos) => {
    const name = ($("spotName").value || "").trim() || ("Shop spot " + state.shops.length);
    const shop = { id: uid("shop"), name, contact: "", email: "", phone: "", lat: pos.coords.latitude, lng: pos.coords.longitude, routeDay: "", sample: false };
    state.shops.unshift(shop);
    setShop(shop);
    await putAll("shops", state.shops);
    toast("Saved " + name);
    renderRoute();
  }, (e) => { state.gpsStatus = "GPS error: " + e.message; renderRoute(); }, { enableHighAccuracy: true, timeout: 15000 });
}

function renderPayments() {
  const queue = paymentQueue(state.payments, state.customers);
  const templates = state.settings.reminderTemplates || DEFAULT_TEMPLATES;
  viewEl.innerHTML = `
    <button type="button" class="btn sm" id="backMore">Back</button>
    <div class="card">
      <div class="lbl">Missed / declined queue</div>
      <div class="muted">Reminders never send until you tap Text or Email. Nothing auto-sends.</div>
      <div class="btn-row">
        <button type="button" class="btn sm" id="importPay">Import IBN / Datacap CSV</button>
        <button type="button" class="btn sm" id="fetchDatacap">Fetch with API key</button>
      </div>
      <input type="file" id="payFile" accept=".csv,.txt" class="hide">
    </div>
    ${queue.slice(0, state.paymentLimit).map((row) => paymentCard(row, templates)).join("") || '<div class="card"><div class="muted">No open missed or declined payments.</div></div>'}
    ${queue.length > state.paymentLimit ? `<button type="button" class="btn" id="morePays">Show more (${queue.length - state.paymentLimit} left)</button>` : ""}
  `;
  $("backMore").onclick = () => { state.moreView = "home"; renderMore(); };
  $("importPay").onclick = () => $("payFile").click();
  $("payFile").onchange = importPayments;
  $("fetchDatacap").onclick = fetchDatacap;
  viewEl.querySelectorAll("[data-paid]").forEach((b) => b.onclick = () => resolvePayment(b.dataset.paid));
  const more = $("morePays");
  if (more) more.onclick = () => { state.paymentLimit += 20; renderPayments(); };
}

function filteredShops() {
  const q = String(state.shopQuery || "").trim().toLowerCase();
  const shops = !q ? state.shops : state.shops.filter((s) => s.name.toLowerCase().includes(q) || s.id === currentShop().id);
  return shops.length ? shops : state.shops;
}

function paymentCard(row, templates) {
  const c = row.customer || {};
  const tpl = row.stage === 1 ? templates.t1 : row.stage === 2 ? templates.t2 : templates.t3;
  const body = fillTemplate(tpl, { ...c, shop: c.shopName, weekly: c.weeklyPayment });
  return `<div class="card warn">
    <strong>${esc(c.name || "Unknown customer")}</strong>
    <div class="muted">${esc(c.shopName || "")} · ${esc(row.payment.status)} · ${row.daysOpen} days · ${money(row.payment.amount)}</div>
    <div class="callout">${esc(body)}</div>
    <div class="btn-row">
      <a class="btn sm primary" href="${smsHref(c.phone, body)}">Text reminder</a>
      <a class="btn sm" href="${mailHref(c.email, "Payment follow-up", body)}">Email reminder</a>
      <button type="button" class="btn sm good" data-paid="${esc(row.payment.id)}">Mark paid</button>
    </div>
  </div>`;
}

async function resolvePayment(id) {
  const p = state.payments.find((x) => x.id === id);
  if (!p) return;
  p.resolved = true;
  p.status = "paid";
  const c = state.customers.find((x) => x.id === p.customerId);
  if (c) c.balance = Math.max(0, (Number(c.balance) || 0) - (Number(p.amount) || 0));
  await persistAll();
  renderPayments();
}

async function importPayments(ev) {
  const f = ev.target.files && ev.target.files[0];
  if (!f) return;
  const rows = parsePaymentCsv(await f.text());
  let added = 0;
  for (const row of rows) {
    if (row.status === "paid") continue;
    const cust = matchCustomer(state.customers, row);
    state.payments.unshift({
      id: uid("pay"),
      customerId: cust ? cust.id : "",
      amount: row.amount,
      status: row.status,
      date: row.date,
      reason: row.reason,
      source: "csv",
      resolved: false,
    });
    added++;
  }
  await persistAll();
  toast("Imported " + added + " payment issues");
  renderPayments();
}

async function fetchDatacap() {
  const key = state.settings.datacapApiKey;
  const mid = state.settings.datacapMerchantId;
  if (!key && !mid) { toast("Add a Datacap API key or merchant ID in Settings."); return; }
  const base = state.settings.datacapEnv === "cert" ? "https://reporting-cert.dcap.com" : "https://reporting.dcap.com";
  try {
    const res = await fetch(base + "/v1/transactions?StartDate=" + todayISO() + "&EndDate=" + todayISO(), {
      headers: { Authorization: key || mid, Accept: "application/json" },
    });
    if (!res.ok) throw new Error("HTTP " + res.status);
    toast("Datacap responded. Import CSV if the payload needs mapping.");
  } catch (err) {
    toast("Datacap fetch blocked or failed. Use CSV import. " + err.message);
  }
}

function renderSettings() {
  const s = state.settings;
  viewEl.innerHTML = `
    <button type="button" class="btn sm" id="backMore">Back</button>
    <div class="card">
      <div class="lbl">Pricing defaults</div>
      <div class="grid2">
        <div class="field"><label>Tax rate %</label><input id="taxRate" value="${Number(s.taxRate) || 0}" inputmode="decimal"></div>
        <div class="field"><label>GPS match meters</label><input id="gpsM" value="${Number(s.gpsMatchMeters) || 150}"></div>
      </div>
      <button type="button" class="btn sm" id="savePrice">Save defaults</button>
    </div>
    <div class="card">
      <div class="lbl">Dealer admin token</div>
      <div class="callout">Needed on the live site to save zones and review order requests. The token stays on this phone and is never committed to the repo.</div>
      <div class="field"><label>Dealer admin token</label><input id="dealerToken" type="password" value="${esc(s.dealerAdminToken)}" autocomplete="off"></div>
      <button type="button" class="btn sm primary" id="saveDealerToken">Save dealer token</button>
    </div>
    <div class="card">
      <div class="lbl">Datacap / IBN · API key only</div>
      <div class="callout">This panel stores a reporting API key or merchant ID on this phone. It never asks for a Datacap or IBN portal password.</div>
      <div class="field"><label>Datacap Reporting API key</label><input id="dcKey" type="password" value="${esc(s.datacapApiKey)}" autocomplete="off"></div>
      <div class="field"><label>Merchant ID (optional)</label><input id="dcMid" value="${esc(s.datacapMerchantId)}"></div>
      <div class="field"><label>Environment</label>
        <select id="dcEnv"><option value="production" ${s.datacapEnv !== "cert" ? "selected" : ""}>Production</option><option value="cert" ${s.datacapEnv === "cert" ? "selected" : ""}>Certification</option></select>
      </div>
      <button type="button" class="btn sm primary" id="saveDc">Save API settings</button>
    </div>
    <div class="card">
      <div class="lbl">Backup / restore</div>
      <div class="btn-row">
        <button type="button" class="btn sm" id="backupBtn">JSON backup</button>
        <button type="button" class="btn sm" id="restoreBtn">JSON restore</button>
      </div>
      <input type="file" id="restoreFile" accept="application/json" class="hide">
    </div>
    <div class="card">
      <div class="lbl">Demo data</div>
      <button type="button" class="btn sm" id="loadDemo">Load Cornwell sample catalog + route</button>
      <button type="button" class="btn sm danger" id="clearDemo">Clear demo data</button>
    </div>
  `;
  $("backMore").onclick = () => { state.moreView = "home"; renderMore(); };
  $("savePrice").onclick = async () => {
    state.settings.taxRate = parseFloat($("taxRate").value) || 0;
    state.settings.gpsMatchMeters = parseInt($("gpsM").value, 10) || 150;
    await persistSettings();
    toast("Defaults saved");
  };
  $("saveDealerToken").onclick = async () => {
    state.settings.dealerAdminToken = $("dealerToken").value.trim();
    setDealerAdminToken(state.settings.dealerAdminToken);
    await persistSettings();
    toast("Dealer token saved on this phone");
  };
  $("saveDc").onclick = async () => {
    state.settings.datacapApiKey = $("dcKey").value.trim();
    state.settings.datacapMerchantId = $("dcMid").value.trim();
    state.settings.datacapEnv = $("dcEnv").value;
    await persistSettings();
    toast("API settings saved on this phone");
  };
  $("backupBtn").onclick = () => {
    const blob = new Blob([JSON.stringify(buildBackup(state), null, 2)], { type: "application/json" });
    downloadBlob(backupFilename(), blob);
  };
  $("restoreBtn").onclick = () => $("restoreFile").click();
  $("restoreFile").onchange = restoreBackup;
  $("loadDemo").onclick = loadDemoData;
  $("clearDemo").onclick = clearDemoData;
}

async function restoreBackup(ev) {
  const f = ev.target.files && ev.target.files[0];
  if (!f) return;
  try {
    const parsed = parseBackup(await f.text());
    state.settings = mergeSettings(parsed.settings);
    state.catalog = parsed.catalog;
    state.shops = parsed.shops.length ? parsed.shops : [WALKIN_SHOP];
    state.customers = parsed.customers;
    state.invoices = parsed.invoices;
    state.payments = parsed.payments;
    state.scanLog = parsed.scanLog;
    state.meta = { ...parsed.meta, onboarded: true };
    await persistAll();
    toast("Backup restored");
    setView("scan");
  } catch (err) {
    toast("Restore failed: " + err.message);
  }
}

function firstRunHtml() {
  return `<div class="card accent">
    <div class="lbl">Set up this truck</div>
    <p>Load the imported Cornwell web catalog plus a sample route, or import Brandon's real Excel/CSV catalog. Demo data can be cleared later.</p>
    <button type="button" class="btn primary" id="frDemo">Load catalog & sample route</button>
    <button type="button" class="btn" id="frImport">Import real catalog</button>
    <button type="button" class="btn sm" id="frEmpty">Start empty</button>
    <input type="file" id="fileImport" accept=".xlsx,.xls,.csv" class="hide">
  </div>`;
}

function bindFirstRun() {
  $("frDemo").onclick = loadDemoData;
  $("frImport").onclick = () => $("fileImport").click();
  $("fileImport").onchange = async (ev) => { await onImportFile(ev); state.meta.onboarded = true; await kvSet("meta", state.meta); };
  $("frEmpty").onclick = async () => { state.meta.onboarded = true; await kvSet("meta", state.meta); renderScan(); };
}

async function fetchImportedCatalog() {
  const res = await fetch("data/ecwid-catalog.json", { cache: "no-store" });
  if (!res.ok) throw new Error("Imported catalog file is missing");
  return res.json();
}

async function loadImportedCatalog(mergeExisting) {
  const payload = await fetchImportedCatalog();
  const items = payload.items || [];
  state.catalog = mergeExisting ? mergeImportedCatalog(state.catalog, items) : mergeImportedCatalog([], items);
  state.settings.catalogSource = catalogImportLabel(payload) || payload.source || "Ecwid web catalog";
  state.settings.catalogImportedAt = payload.importedAt || "";
  state.settings.demoDataLoaded = false;
  await persistAll();
  toast("Catalog now has " + state.catalog.length + " items");
  render();
}

async function convertOrderToInvoice(order) {
  for (const line of order.items || []) {
    const hit = findProduct(state.catalog, line.sku);
    const product = hit ? hit.product : {
      cornwell_sku: line.sku,
      name: line.name,
      scan_barcode: "",
      wholesale_price: 0,
      suggested_retail_price: line.price,
    };
    state.lines = addInvoiceLine(state.lines, product, line.price || product.suggested_retail_price, line.qty);
  }
  await patchOrder(order.id, { status: "converted", invoiceNumber: state.invoiceNo });
  toast("Order added to invoice");
  setView("invoice");
}

async function loadDemoData() {
  let usedImport = false;
  try {
    const payload = await fetchImportedCatalog();
    state.catalog = mergeImportedCatalog(parseCsvText(await fetch("cornwell-catalog.csv", { cache: "no-store" }).then((r) => r.text())), payload.items || []);
    state.settings.catalogSource = catalogImportLabel(payload);
    state.settings.catalogImportedAt = payload.importedAt || "";
    usedImport = true;
  } catch {
    const csv = await fetch("cornwell-catalog.csv", { cache: "no-store" }).then((r) => r.text());
    state.catalog = parseCsvText(csv);
    state.settings.catalogSource = "Sample cornwell-catalog.csv";
  }
  const seed = generateRouteSeed({ shopCount: 250 });
  state.shops = seed.shops;
  state.customers = seed.customers;
  state.payments = seed.payments;
  state.settings.demoDataLoaded = true;
  state.meta.onboarded = true;
  state.shop = WALKIN_SHOP;
  await persistAll();
  toast((usedImport ? "Loaded imported catalog" : "Loaded sample catalog") + " and " + seed.customers.length + " customers");
  setView("scan");
}

async function clearDemoData() {
  if (!confirm("Clear sample catalog, customers, and demo payments from this phone?")) return;
  if (state.settings.demoDataLoaded) state.catalog = [];
  state.shops = [WALKIN_SHOP];
  state.customers = state.customers.filter((c) => !c.sample);
  state.payments = state.payments.filter((p) => p.source !== "demo");
  state.settings.demoDataLoaded = false;
  state.settings.catalogSource = state.catalog.length ? state.settings.catalogSource : "";
  await persistAll();
  toast("Demo data cleared");
  render();
}

async function boot() {
  try {
    const saved = await loadState();
    state.settings = mergeSettings(saved.settings);
    setDealerAdminToken(state.settings.dealerAdminToken || "");
    state.catalog = saved.catalog || [];
    state.shops = saved.shops && saved.shops.length ? saved.shops : [WALKIN_SHOP];
    state.customers = saved.customers || [];
    state.invoices = saved.invoices || [];
    state.payments = saved.payments || [];
    state.scanLog = saved.scanLog || [];
    state.meta = saved.meta || {};
    state.shop = currentShop();
    state.invoiceNo = nextInvoiceNumber(state.invoices);
  } catch (err) {
    toast("Storage error: " + err.message);
  }
  document.querySelectorAll("#nav button").forEach((b) => b.onclick = () => { state.moreView = "home"; setView(b.dataset.view); });
  $("stopPill").onclick = () => { state.view = "more"; state.moreView = "route"; render(); };
  window.addEventListener("online", renderChrome);
  window.addEventListener("offline", renderChrome);
  wedge = createWedgeListener((code) => handleScan(code, "handheld"), {
    enabled: () => state.settings.handheldEnabled !== false && !state.paused,
  });
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
  render();
}

boot();
window.__mtcApp = { state, handleScan, parsePrice };
