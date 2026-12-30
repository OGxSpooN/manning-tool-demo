export const DEFAULT_SETTINGS = {
  action: "sell",
  qty: 1,
  from: "Receiving/Box",
  destination: "Truck",
  location: "Truck Bay/Shelf",
  taxEnabled: false,
  taxRate: 0,
  hideWholesale: false,
  priceMode: "retail",
  cameraPreferred: true,
  handheldEnabled: true,
  gpsEnabled: true,
  gpsMatchMeters: 150,
  receiptFormat: "standard",
  demoDataLoaded: false,
  catalogSource: "",
  catalogImportedAt: "",
  stickyCategory: "Ratchets",
  lastShopId: "walkin",
  dealerAdminToken: "",
  datacapApiKey: "",
  datacapMerchantId: "",
  datacapEnv: "production",
  ibnCsvNote: "",
  reminderTemplates: null,
};

export function mergeSettings(saved) {
  return { ...DEFAULT_SETTINGS, ...(saved || {}) };
}

export function publicSettings(settings) {
  const s = mergeSettings(settings);
  return {
    ...s,
    datacapApiKey: s.datacapApiKey ? "••••" + String(s.datacapApiKey).slice(-4) : "",
    dealerAdminToken: s.dealerAdminToken ? "••••" : "",
  };
}

export function stickyScanSettings(settings) {
  const s = mergeSettings(settings);
  return {
    action: s.action,
    qty: s.qty,
    from: s.from,
    destination: s.destination,
    location: s.location,
    taxEnabled: s.taxEnabled,
    taxRate: s.taxRate,
    hideWholesale: s.hideWholesale,
    priceMode: s.priceMode,
  };
}
