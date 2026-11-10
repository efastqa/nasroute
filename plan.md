# Nasroute implementation plan

## Product direction
Nasroute is a mobile-first, offline-friendly delivery companion for one Vansale vehicle and one driver. The primary loop is: load vehicle stock, scan/search an item at a customer stop, set quantity and selling price, review the basket, complete the delivery, and see stock/history afterwards.

## Implementation approach
- React + TypeScript single-page app inside the initialized web-db-user project.
- Browser-local persistence (`localStorage`) for the first usable version so stock and delivery history survive refreshes and remain available in poor connectivity; the initialized server/database foundation is retained for a future authenticated sync layer.
- A shared managed database snapshot now synchronizes the one vehicle's products and delivery history between PC stock updates and the driver's phone; both clients poll every five seconds and retain local data as an offline fallback.
- The app is installable as a PWA from the phone browser, with a standalone manifest, service worker, and in-app Install app action.
- Product records support an item code, one or more barcodes, starting quantity, unit cost, selling price, and a live remaining quantity.
- Product records also retain unit cost, and vehicle stock can be loaded in bulk from a CSV with `item code`, `barcode`, `item description`, `load van qty`, `cost`, and `selling price` columns.
- Barcode flow uses the ZXing browser decoder for wider phone/browser support, with explicit HTTPS and permission guidance plus manual barcode entry and item search fallbacks.
- Camera capture requests the rear lens at a higher resolution, prefers continuous autofocus, and uses a larger unmirrored scan guide for steadier driver handling.
- A successful decoded barcode triggers a short vibration and confirmation beep where the phone/browser permits it, with duplicate-read suppression.
- The scan result shows the full imported item detail set: barcode(s), description, available vehicle quantity, cost, and selling price.
- A delivery basket allows multiple scanned items, editable quantity and price, running total, stock guardrails, and a final customer summary before stock is deducted.
- The scanned-item dialog visibly labels the delivery selling price as changeable, while retaining the standard price for reference.
- Delivery history includes a print-friendly report view with a `Print / Save PDF` action for office printing.
- Each delivery report renders an item table with item code, description, quantity, unit selling price, and line total.
- Each history card also has a single-invoice print action that temporarily hides other deliveries before opening the browser print dialog.
- Admin-only history adds a sales/cost/gross-profit summary, with unit cost stored on completed delivery lines so later stock clearing does not erase new profit calculations.
- The scanned-item modal keeps plus/minus controls and uses a large numeric draft input that selects its current value on focus, permits uninterrupted phone typing, and clamps to available stock on blur.
- The scanned-item modal offers Cancel and Scan another actions so a mistaken scan can be dismissed or replaced before adding it to the delivery basket.
- Admin can upload a separate shared Master CSV with item code, barcode, description, and selling price; the reference catalog is searchable and explicitly does not add, remove, or change vehicle stock.
- The existing Bulk CSV remains the only vehicle-loading import and continues to require load van quantity, cost, and selling price.
- Camera permission and unsupported-browser failures return to the Use camera control with a clear retry instruction, while barcode text entry remains available as a fallback.
- Shared-state polling applies each newer database snapshot to active sessions, so an Admin stock clear is reflected on the Driver phone and invalid open basket lines are removed.
- The shared snapshot starts empty of demo inventory and demo deliveries so the first live stock load comes from the user's CSV.
- Password account setup creates separate Admin and Driver users, hashes passwords server-side, stores opaque database sessions, and protects shared stock/delivery APIs behind the session.
- Admin receives stock-management navigation; Driver receives the scan, delivery, and history workflow with a visible role badge and logout control.
- The stock screen supports direct edit, delete, and confirmed clear-stock operations so office staff can correct live vehicle inventory without rebuilding the file.
- Stock and delivery views are accessible from a compact bottom navigation designed for one-handed use.

## Project structure
- `client/src/pages/Home.tsx`: app shell, view switching, stock loading, scan/delivery, and history screens.
- `client/src/index.css`: Nasroute visual system, responsive layout, touch targets, cards, and scanner treatment.
- `client/src/App.tsx`: route entry and starter providers.
- `public/manus-routes.json`: declared page routes for the managed preview.
- `drizzle/schema.ts`, `server/db.ts`, `server/routers.ts`: initialized backend/database foundation kept ready for future multi-device sync.

## Design direction
### Style options
- **Field notebook utility** — tactile off-white canvas, ink typography, dark navy blocks, and amber delivery markers. Probability 0.06.
- **Industrial dispatch console** — high-contrast charcoal, signal orange, hard-edged panels, and monospace detail labels. Probability 0.91.
- **Soft logistics dashboard** — airy white space, muted teal, rounded cards, and gentle status colors. Probability 0.03.

### Chosen style: Industrial dispatch console
- **Design Movement:** contemporary industrial wayfinding mixed with a rugged fleet tablet interface.
- **Core Principles:** thumb-first hierarchy; scan before type; high-confidence status; every action has an obvious next step.
- **Color Philosophy:** deep ink/navy grounds the app like a vehicle dashboard; warm orange is the ownable "route signal" for actions and attention; pale sand surfaces reduce glare in a cab; mint/green confirms stock and completed deliveries.
- **Layout Paradigm:** a dashboard spine with a large route-signal header, stacked work cards, and a fixed bottom tool rail instead of a centered grid.
- **Signature Elements:** route-signal orange pill, oversized numeric stock quantities, and barcode-style vertical stripe motif on scan cards.
- **Interaction Philosophy:** keep high-frequency actions within one tap; use sheets and focused inline controls rather than deep pages; prevent impossible deliveries before submission.
- **Animation:** quick 160–220ms slide/fade for view changes, a gentle pulse on the live scanner state, and a short success lift on delivery completion; no decorative motion while driving.
- **Typography System:** use a system sans for readable labels and headings, with `ui-monospace` only for barcodes, order IDs, and quantities that benefit from tabular rhythm. Strong numeric hierarchy over dense text.
- **Brand Essence:** the fastest, clearest way for a Vansale driver to move stock from vehicle to customer. Practical, focused, reassuring.
- **Brand Voice:** direct, calm, and action-oriented. Example lines: “Scan the next item.” and “Ready to hand over.”
- **Wordmark & Logo:** a compact wordmark paired with a route-arrow mark formed from two offset chevrons, suggesting a van moving from stock to customer.
- **Signature Brand Color:** route-signal orange `#FF6B35`.
