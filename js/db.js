const DB_NAME = "manning-tool-company";
const DB_VERSION = 1;
const STORES = ["kv", "catalog", "shops", "customers", "invoices", "payments", "scanLog"];

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of STORES) {
        if (!db.objectStoreNames.contains(name)) {
          db.createObjectStore(name, { keyPath: name === "kv" ? "key" : "id" });
        }
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export async function kvGet(key, fallback) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("kv", "readonly");
    const req = tx.objectStore("kv").get(key);
    req.onsuccess = () => resolve(req.result ? req.result.value : fallback);
    req.onerror = () => reject(req.error);
  });
}

export async function kvSet(key, value) {
  const db = await openDb();
  const tx = db.transaction("kv", "readwrite");
  tx.objectStore("kv").put({ key, value });
  await txDone(tx);
}

export async function getAll(store) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, "readonly");
    const req = tx.objectStore(store).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

export async function putAll(store, rows) {
  const db = await openDb();
  const tx = db.transaction(store, "readwrite");
  const os = tx.objectStore(store);
  os.clear();
  for (const row of rows || []) os.put(row);
  await txDone(tx);
}

export async function putOne(store, row) {
  const db = await openDb();
  const tx = db.transaction(store, "readwrite");
  tx.objectStore(store).put(row);
  await txDone(tx);
}

export async function deleteOne(store, id) {
  const db = await openDb();
  const tx = db.transaction(store, "readwrite");
  tx.objectStore(store).delete(id);
  await txDone(tx);
}

export async function clearStore(store) {
  const db = await openDb();
  const tx = db.transaction(store, "readwrite");
  tx.objectStore(store).clear();
  await txDone(tx);
}

export async function loadState() {
  const [settings, catalog, shops, customers, invoices, payments, scanLog, meta] = await Promise.all([
    kvGet("settings", null),
    getAll("catalog"),
    getAll("shops"),
    getAll("customers"),
    getAll("invoices"),
    getAll("payments"),
    getAll("scanLog"),
    kvGet("meta", {}),
  ]);
  return { settings, catalog, shops, customers, invoices, payments, scanLog, meta };
}

export async function saveCatalog(catalog) {
  const rows = (catalog || []).map((p, i) => ({ ...p, id: p.id || p.cornwell_sku || ("item-" + i) }));
  await putAll("catalog", rows);
  return rows;
}

export { DB_NAME, STORES };
