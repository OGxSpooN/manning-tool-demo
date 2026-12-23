import { APP_NAME, APP_VERSION, BACKUP_VERSION, deepClone } from "./util.js";

export function buildBackup(state) {
  return {
    app: APP_NAME,
    version: APP_VERSION,
    backupVersion: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    settings: deepClone(state.settings || {}),
    catalog: deepClone(state.catalog || []),
    shops: deepClone(state.shops || []),
    customers: deepClone(state.customers || []),
    invoices: deepClone(state.invoices || []),
    payments: deepClone(state.payments || []),
    scanLog: deepClone(state.scanLog || []),
    meta: deepClone(state.meta || {}),
  };
}

export function parseBackup(raw) {
  const data = typeof raw === "string" ? JSON.parse(raw) : raw;
  if (!data || typeof data !== "object") throw new Error("Backup file is not valid JSON.");
  if (!Array.isArray(data.catalog)) throw new Error("Backup is missing a catalog.");
  return {
    settings: data.settings || {},
    catalog: data.catalog || [],
    shops: data.shops || [],
    customers: data.customers || [],
    invoices: data.invoices || [],
    payments: data.payments || [],
    scanLog: data.scanLog || [],
    meta: data.meta || {},
  };
}

export function backupFilename() {
  const d = new Date();
  const stamp = d.toISOString().slice(0, 19).replace(/[:T]/g, "-");
  return "manning-tool-backup-" + stamp + ".json";
}
