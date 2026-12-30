import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { SAMPLE_KLAMATH_ZONE, zonesContain } from "../js/geo.js";
import { mergeImportedCatalog } from "../js/merge-catalog.js";
import { parseCsvText } from "../js/catalog.js";
import { parseRobots, robotsAllows, stripHtml } from "../scripts/import-ecwid-catalog.mjs";

describe("dealer zone geometry", () => {
  const zones = [{ id: "z1", name: "Klamath Basin", geojson: SAMPLE_KLAMATH_ZONE }];

  it("lets a Klamath Falls point into the sample zone", () => {
    assert.equal(zonesContain(zones, -121.7846, 42.2225), true);
  });

  it("blocks a Portland point", () => {
    assert.equal(zonesContain(zones, -122.6784, 45.5152), false);
  });
});

describe("catalog merge", () => {
  it("keeps barcodes, wholesale, and locations when SKUs match", () => {
    const existing = parseCsvText(`cornwell_sku,scan_barcode,name,wholesale_price,suggested_retail_price,truck_qty,storage_qty,hold_qty,destination,location
JR72,099575101014,Old ratchet name,68.50,114.99,4,6,0,Truck,Truck Shelf A1
`);
    const merged = mergeImportedCatalog(existing, [{
      cornwell_sku: "JR72",
      name: "JR72 - 3/8 Drive Ratchet",
      category: "Drive Tools",
      subcategory: "3-8 Ratchets",
      description: "Imported description",
      suggested_retail_price: 129.95,
      image_url: "https://example.com/jr72.jpg",
      product_url: "https://store53972175.company.site/JR72-p1",
    }]);
    const jr = merged.find((p) => p.cornwell_sku === "JR72");
    assert.equal(jr.scan_barcode, "099575101014");
    assert.equal(jr.wholesale_price, 68.5);
    assert.equal(jr.location, "Truck Shelf A1");
    assert.equal(jr.truck_qty, 4);
    assert.equal(jr.name, "JR72 - 3/8 Drive Ratchet");
    assert.equal(jr.suggested_retail_price, 129.95);
    assert.equal(jr.image_url, "https://example.com/jr72.jpg");
  });
});

describe("importer helpers", () => {
  it("honors robots.txt disallow rules for star agents", () => {
    const groups = parseRobots("User-agent: *\nDisallow: /cart/\nDisallow: /search\n");
    assert.equal(robotsAllows(groups, "/sitemap.xml"), true);
    assert.equal(robotsAllows(groups, "/cart/"), false);
    assert.equal(robotsAllows(groups, "/search"), false);
  });

  it("strips HTML from product descriptions", () => {
    assert.equal(stripHtml("<p>Chrome <b>finish</b></p>"), "Chrome finish");
  });
});
