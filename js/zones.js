import { fetchDealer, orderSiteUrl, saveDealer } from "./backend.js";
import { SAMPLE_KLAMATH_ZONE } from "./geo.js";
import { esc, uid } from "./util.js";

let map = null;
let layerById = new Map();

function destroyMap() {
  if (map) {
    map.remove();
    map = null;
  }
  layerById = new Map();
}

function zoneFromLayer(zone, layer) {
  const geojson = layer.toGeoJSON();
  geojson.properties = { ...(geojson.properties || {}), name: zone.name };
  return { ...zone, geojson };
}

export async function renderZonesView(viewEl, { toast, onBack }) {
  destroyMap();
  viewEl.innerHTML = `
    <button type="button" class="btn sm" id="backMore">Back</button>
    <div class="card">
      <div class="lbl">Dealer territory</div>
      <div class="muted">Draw a polygon or freehand area for this dealer. Shops must geocode inside a zone before the ordering page opens.</div>
      <div class="field"><label>Dealer name</label><input id="dealerName"></div>
      <label class="chk"><input type="checkbox" id="showContact"> Show dealer contact when an address is outside the zone</label>
      <div class="grid2">
        <div class="field"><label>Contact phone</label><input id="contactPhone"></div>
        <div class="field"><label>Contact email</label><input id="contactEmail"></div>
      </div>
      <div id="zoneMap" class="zone-map"></div>
      <div class="muted">Map data © OpenStreetMap contributors. Use the polygon or freehand tools, then name each area.</div>
      <div class="btn-row">
        <button type="button" class="btn sm primary" id="saveZones">Save zones</button>
        <a class="btn sm" id="openOrder" href="order.html?dealer=manning">Open ordering page</a>
      </div>
    </div>
    <div class="card">
      <div class="lbl">Named zones</div>
      <div id="zoneList"></div>
    </div>
  `;
  viewEl.querySelector("#backMore").onclick = () => {
    destroyMap();
    onBack();
  };

  let dealer;
  try {
    dealer = (await fetchDealer("manning")).dealer;
  } catch (err) {
    viewEl.querySelector("#zoneList").innerHTML = `<div class="muted">Zone server unavailable. Run npm start. ${esc(err.message)}</div>`;
    return;
  }

  viewEl.querySelector("#dealerName").value = dealer.name || "";
  viewEl.querySelector("#showContact").checked = dealer.showContact !== false;
  viewEl.querySelector("#contactPhone").value = dealer.contactPhone || "";
  viewEl.querySelector("#contactEmail").value = dealer.contactEmail || "";
  viewEl.querySelector("#openOrder").href = orderSiteUrl(dealer.id);

  const zones = (dealer.zones && dealer.zones.length) ? dealer.zones.slice() : [{
    id: "zone-klamath-basin",
    name: "Klamath Basin",
    geojson: SAMPLE_KLAMATH_ZONE,
  }];

  const L = window.L;
  if (!L) {
    toast("Map library failed to load");
    return;
  }
  map = L.map("zoneMap").setView([42.2249, -121.7817], 10);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: "&copy; OpenStreetMap contributors",
  }).addTo(map);
  map.pm.addControls({
    position: "topleft",
    drawCircleMarker: false,
    drawPolyline: false,
    drawCircle: false,
    drawMarker: false,
    drawRectangle: true,
    drawPolygon: true,
    drawText: false,
    editMode: true,
    dragMode: true,
    cutPolygon: false,
    removalMode: true,
    rotateMode: false,
  });
  map.pm.setGlobalOptions({ snappable: true, allowSelfIntersection: false });
  if (map.pm.Draw && map.pm.Draw.Polygon) {
    map.pm.enableDraw("Polygon", { snappable: true, finishOn: "dblclick" });
    map.pm.disableDraw();
  }

  function addZoneLayer(zone) {
    const layer = L.geoJSON(zone.geojson).getLayers()[0];
    if (!layer) return;
    layer.addTo(map);
    layer.pm.enable({ allowSelfIntersection: false });
    layer.zoneId = zone.id;
    layerById.set(zone.id, layer);
    layer.on("pm:edit", () => {
      const idx = zones.findIndex((z) => z.id === zone.id);
      if (idx >= 0) zones[idx] = zoneFromLayer(zones[idx], layer);
      renderZoneList();
    });
  }

  function renderZoneList() {
    const list = viewEl.querySelector("#zoneList");
    list.innerHTML = zones.map((z) => `
      <div class="list-row">
        <div class="field"><label>Zone name</label><input data-zone-name="${esc(z.id)}" value="${esc(z.name)}"></div>
        <button type="button" class="btn sm danger" data-zone-del="${esc(z.id)}">Delete zone</button>
      </div>
    `).join("") || '<div class="muted">No zones yet. Draw one on the map.</div>';
    list.querySelectorAll("[data-zone-name]").forEach((input) => {
      input.onchange = () => {
        const zone = zones.find((z) => z.id === input.dataset.zoneName);
        if (zone) zone.name = input.value.trim() || zone.name;
      };
    });
    list.querySelectorAll("[data-zone-del]").forEach((btn) => {
      btn.onclick = () => {
        const id = btn.dataset.zoneDel;
        const layer = layerById.get(id);
        if (layer) map.removeLayer(layer);
        layerById.delete(id);
        const idx = zones.findIndex((z) => z.id === id);
        if (idx >= 0) zones.splice(idx, 1);
        renderZoneList();
      };
    });
  }

  zones.forEach(addZoneLayer);
  if (layerById.size) {
    const group = L.featureGroup([...layerById.values()]);
    map.fitBounds(group.getBounds().pad(0.15));
  }
  renderZoneList();

  map.on("pm:create", (e) => {
    const id = uid("zone");
    const name = "Zone " + (zones.length + 1);
    const zone = zoneFromLayer({ id, name, geojson: e.layer.toGeoJSON() }, e.layer);
    zones.push(zone);
    map.removeLayer(e.layer);
    addZoneLayer(zone);
    renderZoneList();
    toast("Zone added. Name it, then save.");
  });
  map.on("pm:remove", (e) => {
    const id = e.layer.zoneId;
    if (!id) return;
    layerById.delete(id);
    const idx = zones.findIndex((z) => z.id === id);
    if (idx >= 0) zones.splice(idx, 1);
    renderZoneList();
  });

  viewEl.querySelector("#saveZones").onclick = async () => {
    try {
      const payload = {
        id: dealer.id,
        name: viewEl.querySelector("#dealerName").value.trim() || dealer.name,
        showContact: viewEl.querySelector("#showContact").checked,
        contactName: dealer.contactName || "Route desk",
        contactPhone: viewEl.querySelector("#contactPhone").value.trim(),
        contactEmail: viewEl.querySelector("#contactEmail").value.trim(),
        zones: zones.map((z) => {
          const layer = layerById.get(z.id);
          return layer ? zoneFromLayer(z, layer) : z;
        }),
      };
      await saveDealer(payload);
      toast("Zones saved");
    } catch (err) {
      toast("Save failed: " + err.message);
    }
  };

  setTimeout(() => map && map.invalidateSize(), 200);
}
