# Manning Tool Company

Production truck-route web app for Brandon Manning's Cornwell Tools route. It runs as an installable PWA, stores route data on the phone, and can share dealer zones plus online order requests through a small local server.

Live site: [https://ogxspoon.github.io/manning-tool-demo/](https://ogxspoon.github.io/manning-tool-demo/)

## What Brandon can do

- Scan with the phone camera, a Bluetooth/USB handheld scanner, or quick search in one flow
- Keep sticky scan settings: Sell / Load / Lookup, destination, location, tax, and wholesale visibility
- Cross-lookup a scannable barcode SKU and a Cornwell custom SKU
- Import Excel or CSV catalogs, then add, edit, and delete every item
- Merge the public Cornwell web catalog by SKU without wiping barcodes, wholesale price, inventory, or locations
- Track wholesale, suggested retail, qty on hand, current location, and destination
- Detect the current shop by GPS, with a manual stop override
- Build a customer invoice from a spoken price such as "I'll sell it for you for $85", then print, email, or share it
- Manage customer accounts and a missed/declined payment queue with one-tap SMS or email drafts
- Draw dealer territory polygons on a map and review gated online order requests
- Store a Datacap Reporting API key or merchant ID only. Portal passwords are never requested
- Work offline, then JSON backup/restore and CSV/Excel export

## Catalog import

The base catalog comes from the public Ecwid store at [https://store53972175.company.site/](https://store53972175.company.site/).

```bash
npm run import-catalog
```

The importer respects robots.txt, caches responses under `.cache/ecwid/`, and waits about 1 second between requests. It writes `data/ecwid-catalog.json` and `data/ecwid-catalog.csv`. Re-running uses the cache unless those files are deleted.

Public storefront data includes name, SKU, category, description, suggested retail, image URL, and product URL. Wholesale cost and scannable barcodes are not published there.

## Run locally

```bash
npm test
npm start
```

Open `http://localhost:4173`.

- Dealer app: `http://localhost:4173/`
- Territory map: More → Dealer territory map
- Ordering page: `http://localhost:4173/order.html?dealer=manning`

The ordering page asks for a shop address, geocodes it with the US Census geocoder (Nominatim fallback), and only continues if the point is inside a saved zone. Order submit repeats that check on the server.

Sample zone: Klamath Basin. In-zone test address: `126 S 3rd St, Klamath Falls, OR 97601`. Out-of-zone test address: `1220 SW 5th Ave, Portland, OR 97204`.

## Shared backend

The live site uses the dedicated Manning Tool Supabase project. Browser config is in `js/config.js` (URL + publishable key only). Address checks run in Edge Functions so the gate cannot be bypassed by editing the page.

- Migration: `supabase/migrations/0001_manning_init.sql`
- Functions: `gate-address`, `submit-order`, `public-dealer`, `dealer-admin`
- Dealer writes need the `DEALER_ADMIN_TOKEN` function secret, entered in Settings on the phone

`npm start` remains a local fallback and stores the same records in `server/data/*.json`.

## Production build

```bash
npm run build
npm run check
```

Build output is `dist/`. GitHub Pages can serve the repository root or the `dist/` folder. Paths are relative so project Pages hosting at `/manning-tool-demo/` keeps working.

## Sample data

The first screen can load the imported web catalog plus a generated route of about 250 shops and 300–400 techs. Import a real catalog at any time, or clear demo data from Settings.

Earlier clickable prototypes remain at `prototypes.html`.
