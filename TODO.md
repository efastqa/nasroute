# Nasroute TODO

## Vehicle stock loading
- [x] The driver can load multiple items for the one Vansale vehicle.
- [x] Each item supports one or more barcodes, a starting quantity, and a price.
- [x] The driver can bulk-load vehicle items from a CSV containing barcode, item description, load van qty, cost, and selling price.
- [x] The CSV format includes an item code column that is retained and shown with the imported item.
- [x] The CSV importer validates required columns and previews imported item details before adding them to vehicle stock.
- [x] Loaded stock is visible in a clear stock overview with remaining quantities and stock values.
- [x] Stock management includes editing item code, description, barcodes, quantity, cost, selling price, and category.
- [x] Stock management includes deleting one item or clearing all vehicle stock with confirmation, while keeping delivery history.

## Scan-first delivery entry
- [x] During delivery, the driver can scan an item barcode from the phone camera.
- [x] Camera scanning uses a cross-browser decoder rather than depending only on the optional native BarcodeDetector API.
- [x] Camera scanning requests the rear camera at a higher resolution with continuous-focus hints, a larger scan frame, and an unmirrored preview.
- [x] A successful camera barcode scan gives the driver a short vibration and confirmation beep, with duplicate-read suppression.
- [x] The scanner explains HTTPS and camera-permission problems and keeps manual barcode/search fallback available.
- [x] After a scan, the app immediately shows the matching item, available vehicle stock, and current price.
- [x] After a scan, the item details show the barcode, description, available quantity, cost, and selling price.
- [x] Manual barcode entry and item search remain available when camera scanning is unavailable.
- [x] The driver can choose the delivered quantity and selling price for each scanned item.
- [x] The scanned-item delivery dialog makes the selling price editable and visibly marked as changeable when needed.
- [x] A delivery can contain multiple scanned items in one basket with running quantities and total value.
- [x] The app prevents quantities from exceeding available stock.

## Delivery completion and history
- [x] Before completion, the driver sees a clear customer-facing order summary.
- [x] Completing a delivery automatically deducts delivered quantities from vehicle stock.
- [x] Delivery records include date, delivered items, quantities, prices, totals, and transaction details.
- [x] The driver can review delivery history after completing a delivery.
- [x] Delivery history has a print-friendly `Print / Save PDF` action so the driver or office can save a PDF and print it.
- [x] Printable delivery history lists item code, description, quantity, unit selling price, line total, customer, delivery number, date, and delivery total.
- [x] Each delivery-history card has its own `Print invoice` action that prints only that invoice.
- [x] Admin-only Delivery history includes total sales, total cost, and gross profit calculated from delivered quantities, stored unit costs, and selling prices.
- [x] Scanned-item delivery quantity uses an unclamped phone-friendly draft while typing, normalizes on blur to available stock, selects the current value on focus, and keeps plus/minus controls available.
- [x] Scanned-item modal includes a visible Cancel action and a Scan another action that closes the item without adding it and reopens scanning.
- [x] Admin can upload one separate Master CSV containing item code, barcode, item description, and selling price for reference-only lookup; it does not change vehicle stock.
- [x] Existing Bulk CSV remains the vehicle stock loader with quantity and cost fields.
- [x] Camera permission or unsupported-browser failures return to the Use camera button with a clear retry instruction instead of leaving a blank camera frame.

## Live inventory readiness
- [x] Starter/demo items and demo delivery history are cleared from the shared vehicle snapshot so live stock can be uploaded from CSV.

## Secure account access
- [x] First-time setup creates separate Admin and Driver accounts with individual passwords.
- [x] Passwords are hashed server-side and sessions use secure HTTP-only cookies.
- [x] Nasroute state sync requires a signed-in account; the UI labels the active role and provides logout.
- [x] Admin sees stock management controls; Driver opens the delivery workflow without the stock-management tab.

## Shared phone and PC operations
- [x] Vehicle stock and delivery history are stored in a shared managed database snapshot so PC updates and phone deliveries use the same data.
- [x] The phone and PC refresh shared stock automatically every five seconds, apply changed snapshots to the active session, and show live sync status in the header; clearing stock in Admin therefore clears it in Driver too.
- [x] Nasroute can be installed to the driver's phone home screen as a standalone PWA with an Install app action and browser fallback instructions.
