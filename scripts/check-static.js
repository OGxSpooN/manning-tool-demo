import { existsSync, readFileSync } from "node:fs";

const required = [
  "index.html",
  "manifest.webmanifest",
  "sw.js",
  "css/app.css",
  "js/app.js",
  "js/catalog.js",
  "vendor/html5-qrcode.min.js",
  "vendor/xlsx.full.min.js",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "cornwell-catalog.csv",
  ".nojekyll",
];

for (const file of required) {
  if (!existsSync(file) && !existsSync("dist/" + file)) {
    throw new Error("Missing required file: " + file);
  }
}

const html = readFileSync(existsSync("dist/index.html") ? "dist/index.html" : "index.html", "utf8");
if (html.includes('src="/') || html.includes('href="/')) {
  throw new Error("Absolute root paths will break GitHub Pages project hosting.");
}
if (!html.includes("manifest.webmanifest")) throw new Error("PWA manifest is not linked.");
console.log("Static GitHub Pages check passed.");
