import { cpSync, mkdirSync, rmSync, existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const dist = join(root, "dist");
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

const files = [
  "index.html",
  "manifest.webmanifest",
  "sw.js",
  ".nojekyll",
  "cornwell-catalog.csv",
  "cornwell-catalog.xlsx",
  "order.html",
  "data",
  "server",
  "test-barcodes.html",
  "prototypes.html",
  "payments.html",
  "accounts.html",
  "inventory.html",
  "invoice-mvp.html",
  "style.css",
  "css",
  "js",
  "icons",
  "vendor",
];

for (const file of files) {
  const src = join(root, file);
  if (!existsSync(src)) throw new Error("Missing " + file);
  cpSync(src, join(dist, file), { recursive: true });
}

writeFileSync(join(dist, ".nojekyll"), "");
console.log("Built static GitHub Pages output in dist/");
