# Manning Tool Company

Production truck-route web app for Brandon Manning's Cornwell Tools route. It runs as an installable PWA, stores data on the phone, and has no monthly software cost.

Live site: [https://ogxspoon.github.io/manning-tool-demo/](https://ogxspoon.github.io/manning-tool-demo/)

## What Brandon can do

- Scan with the phone camera, a Bluetooth/USB handheld scanner, or quick search in one flow
- Keep sticky scan settings: Sell / Load / Lookup, destination, location, tax, and wholesale visibility
- Cross-lookup a scannable barcode SKU and a Cornwell custom SKU
- Import Excel or CSV catalogs, then add, edit, and delete every item
- Track wholesale, suggested retail, qty on hand, current location, and destination
- Detect the current shop by GPS, with a manual stop override
- Build a customer invoice from a spoken price such as "I'll sell it for you for $85", then print, email, or share it
- Manage customer accounts and a missed/declined payment queue with one-tap SMS or email drafts
- Store a Datacap Reporting API key or merchant ID only. Portal passwords are never requested
- Work offline, then JSON backup/restore and CSV/Excel export

## Run locally

```bash
npm test
npm start
```

Open `http://localhost:4173`.

## Production build

```bash
npm run build
npm run check
```

GitHub Pages can serve the repository root or the `dist/` folder. Paths are relative so project Pages hosting at `/manning-tool-demo/` keeps working.

## Sample data

The first screen can load the Cornwell-style sample catalog plus a generated route of about 250 shops and 300–400 techs. Import a real catalog at any time, or clear demo data from Settings.

Earlier clickable prototypes remain at `prototypes.html`.
