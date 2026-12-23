import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  applyPlacementMove, findProduct, parseCsvText, qtyOnHand, searchCatalog, upsertProduct, linkBarcode, emptyProduct, normalizeProduct,
} from "../js/catalog.js";

const CSV = `cornwell_sku,scan_barcode,alt_barcodes,name,wholesale_price,suggested_retail_price,truck_qty,storage_qty,hold_qty,destination,location
JR72,099575101014,CW-BOX-JR72,3/8 in. Drive 72-Tooth Chrome Ratchet,68.50,114.99,4,6,0,Truck,Truck Shelf A1
CTG20IW12K,099575404016,"CW-20V-IW12,0799575404014",Impact Wrench Kit,345,549.99,3,3,0,Truck,Truck Power Wall 1
`;

describe("catalog", () => {
  it("parses CSV and computes qty on hand", () => {
    const rows = parseCsvText(CSV);
    assert.equal(rows.length, 2);
    assert.equal(rows[0].cornwell_sku, "JR72");
    assert.equal(qtyOnHand(rows[0]), 10);
    assert.equal(rows[0].wholesale_price, 68.5);
  });

  it("cross-looks up barcode, alt barcode, and Cornwell SKU", () => {
    const rows = parseCsvText(CSV);
    assert.equal(findProduct(rows, "099575101014").product.cornwell_sku, "JR72");
    assert.equal(findProduct(rows, "CW-BOX-JR72").via, "alt_barcode");
    assert.equal(findProduct(rows, "jr72").via, "sku");
    assert.equal(findProduct(rows, "0799575404014").product.cornwell_sku, "CTG20IW12K");
    assert.equal(findProduct(rows, "nope"), null);
  });

  it("searches by name", () => {
    const rows = parseCsvText(CSV);
    const hits = searchCatalog(rows, "ratchet");
    assert.equal(hits.length, 1);
    assert.equal(hits[0].cornwell_sku, "JR72");
  });

  it("moves stock with sticky destination and location", () => {
    const item = parseCsvText(CSV)[0];
    applyPlacementMove(item, "Shop Storage", "Truck", "Truck Bay/Shelf", 2);
    assert.equal(item.storage_qty, 4);
    assert.equal(item.truck_qty, 6);
    assert.equal(item.destination, "Truck");
    assert.equal(item.location, "Truck Bay/Shelf");
    assert.equal(qtyOnHand(item), 10);
  });

  it("honors qty on hand when truck and storage splits disagree", () => {
    const p = normalizeProduct({
      cornwell_sku: "TESTADD1",
      name: "Test Add Tool",
      qty_on_hand: 3,
      truck_qty: 1,
      storage_qty: 0,
      destination: "Truck",
    });
    assert.equal(p.qty_on_hand, 3);
    assert.equal(p.truck_qty, 3);
  });

  it("provides a blank product for the Add form", () => {
    const blank = emptyProduct();
    assert.equal(blank.cornwell_sku, "");
    assert.equal(blank.name, "");
    assert.equal(blank.destination, "Truck");
  });

  it("upserts and links a new barcode to an existing SKU", () => {
    let catalog = parseCsvText(CSV);
    const res = upsertProduct(catalog, { cornwell_sku: "NEW1", name: "New tool", scan_barcode: "111", wholesale_price: 1, suggested_retail_price: 2 });
    catalog = res.catalog;
    assert.equal(findProduct(catalog, "NEW1").product.name, "New tool");
    const jr = findProduct(catalog, "JR72").product;
    linkBarcode(jr, "999000111222");
    assert.equal(findProduct(catalog, "999000111222").product.cornwell_sku, "JR72");
  });
});
