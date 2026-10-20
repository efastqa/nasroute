import {
  ArrowRight,
  Barcode,
  Boxes,
  Check,
  ChevronRight,
  CircleAlert,
  Clock3,
  History,
  Minus,
  PackageCheck,
  Plus,
  Search,
  ScanLine,
  Settings2,
  ShoppingBasket,
  Trash2,
  Truck,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

type View = "home" | "scan" | "stock" | "history";

type Product = {
  id: string;
  name: string;
  sku: string;
  category: string;
  barcodes: string[];
  quantity: number;
  price: number;
};

type BasketLine = {
  productId: string;
  quantity: number;
  price: number;
};

type Delivery = {
  id: string;
  createdAt: string;
  customer: string;
  note: string;
  items: Array<{ productId: string; name: string; quantity: number; price: number; lineTotal: number }>;
  total: number;
};

const seedProducts: Product[] = [
  {
    id: "sparkling-water",
    name: "Sparkling Water 330ml",
    sku: "BEV-001",
    category: "Drinks",
    barcodes: ["6291003001012", "6291003001013"],
    quantity: 48,
    price: 1.5,
  },
  {
    id: "orange-juice",
    name: "Orange Juice 1L",
    sku: "BEV-014",
    category: "Drinks",
    barcodes: ["6291003001449"],
    quantity: 22,
    price: 8.75,
  },
  {
    id: "classic-chips",
    name: "Classic Salted Chips",
    sku: "SNK-003",
    category: "Snacks",
    barcodes: ["6291003002316", "6291003002317"],
    quantity: 16,
    price: 4.25,
  },
  {
    id: "tissue-box",
    name: "Soft Touch Tissue Box",
    sku: "HOM-008",
    category: "Home",
    barcodes: ["6291003008127"],
    quantity: 9,
    price: 6.5,
  },
];

const seedDeliveries: Delivery[] = [
  {
    id: "NS-1048",
    createdAt: new Date(Date.now() - 1000 * 60 * 42).toISOString(),
    customer: "Al Noor Market",
    note: "Paid on delivery",
    items: [
      { productId: "sparkling-water", name: "Sparkling Water 330ml", quantity: 6, price: 1.5, lineTotal: 9 },
      { productId: "classic-chips", name: "Classic Salted Chips", quantity: 4, price: 4.25, lineTotal: 17 },
    ],
    total: 26,
  },
  {
    id: "NS-1047",
    createdAt: new Date(Date.now() - 1000 * 60 * 145).toISOString(),
    customer: "Green Basket",
    note: "Cash",
    items: [{ productId: "orange-juice", name: "Orange Juice 1L", quantity: 3, price: 8.75, lineTotal: 26.25 }],
    total: 26.25,
  },
];

const money = (value: number) => `QAR ${value.toFixed(2)}`;
const dateLabel = (date: string) =>
  new Intl.DateTimeFormat("en", { hour: "numeric", minute: "2-digit", month: "short", day: "numeric" }).format(new Date(date));
const readLocal = <T,>(key: string, fallback: T): T => {
  try {
    const value = window.localStorage.getItem(key);
    return value ? (JSON.parse(value) as T) : fallback;
  } catch {
    return fallback;
  }
};

export default function Home() {
  const [view, setView] = useState<View>("home");
  const [products, setProducts] = useState<Product[]>(() => readLocal("nasroute-products", seedProducts));
  const [deliveries, setDeliveries] = useState<Delivery[]>(() => readLocal("nasroute-deliveries", seedDeliveries));
  const [basket, setBasket] = useState<BasketLine[]>([]);
  const [barcode, setBarcode] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [scanMessage, setScanMessage] = useState("Point the camera at a product barcode, or enter it below.");
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [editQuantity, setEditQuantity] = useState(1);
  const [editPrice, setEditPrice] = useState(0);
  const [showBasket, setShowBasket] = useState(false);
  const [showLoad, setShowLoad] = useState(false);
  const [showCamera, setShowCamera] = useState(false);
  const [customer, setCustomer] = useState("");
  const [note, setNote] = useState("");
  const [toast, setToast] = useState("");
  const [newProduct, setNewProduct] = useState({ name: "", barcodes: "", quantity: "", price: "", category: "General" });
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    window.localStorage.setItem("nasroute-products", JSON.stringify(products));
  }, [products]);

  useEffect(() => {
    window.localStorage.setItem("nasroute-deliveries", JSON.stringify(deliveries));
  }, [deliveries]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 2800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!showCamera) {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      return;
    }

    let cancelled = false;
    const start = async () => {
      const Detector = (window as Window & { BarcodeDetector?: new (options?: { formats: string[] }) => { detect: (video: HTMLVideoElement) => Promise<Array<{ rawValue: string }>> } }).BarcodeDetector;
      if (!Detector) {
        setScanMessage("Camera scanning is not supported here yet. Enter the barcode manually instead.");
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        const detector = new Detector({ formats: ["ean_13", "ean_8", "upc_a", "upc_e", "code_128"] });
        const tick = async () => {
          if (cancelled || !videoRef.current) return;
          try {
            const codes = await detector.detect(videoRef.current);
            if (codes[0]?.rawValue) {
              setBarcode(codes[0].rawValue);
              handleBarcode(codes[0].rawValue);
              return;
            }
          } catch {
            // Keep the camera active and let the manual fallback remain available.
          }
          window.requestAnimationFrame(tick);
        };
        window.requestAnimationFrame(tick);
      } catch {
        setScanMessage("Camera permission was not available. You can still type or search for the product.");
      }
    };
    void start();
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
  }, [showCamera]);

  const todayDeliveries = deliveries.filter((delivery) => new Date(delivery.createdAt).toDateString() === new Date().toDateString());
  const totalUnits = products.reduce((sum, product) => sum + product.quantity, 0);
  const stockValue = products.reduce((sum, product) => sum + product.quantity * product.price, 0);
  const basketTotal = basket.reduce((sum, line) => sum + line.quantity * line.price, 0);
  const basketUnits = basket.reduce((sum, line) => sum + line.quantity, 0);
  const lowStock = products.filter((product) => product.quantity <= 10);
  const filteredProducts = useMemo(
    () => products.filter((product) => `${product.name} ${product.sku} ${product.barcodes.join(" ")}`.toLowerCase().includes(searchTerm.toLowerCase())),
    [products, searchTerm],
  );

  function openScan() {
    setView("scan");
    setScanMessage("Point the camera at a product barcode, or enter it below.");
  }

  function handleBarcode(rawBarcode: string) {
    const clean = rawBarcode.trim();
    if (!clean) return;
    const match = products.find((product) => product.barcodes.includes(clean));
    if (!match) {
      setSelectedProduct(null);
      setScanMessage(`No item found for ${clean}. Check the barcode or load it into stock first.`);
      return;
    }
    if (match.quantity <= 0) {
      setSelectedProduct(null);
      setScanMessage(`${match.name} is out of stock.`);
      return;
    }
    const existing = basket.find((line) => line.productId === match.id);
    setSelectedProduct(match);
    setEditQuantity(existing?.quantity ?? 1);
    setEditPrice(existing?.price ?? match.price);
    setScanMessage(`Matched ${match.name}. Add the quantity for this customer.`);
    setShowCamera(false);
  }

  function selectProduct(product: Product) {
    const existing = basket.find((line) => line.productId === product.id);
    setSelectedProduct(product);
    setEditQuantity(existing?.quantity ?? 1);
    setEditPrice(existing?.price ?? product.price);
  }

  function saveBasketLine() {
    if (!selectedProduct) return;
    const quantity = Math.floor(Number(editQuantity));
    const price = Number(editPrice);
    if (!Number.isFinite(quantity) || quantity < 1) {
      setToast("Enter at least 1 unit.");
      return;
    }
    if (quantity > selectedProduct.quantity) {
      setToast(`Only ${selectedProduct.quantity} available in the vehicle.`);
      return;
    }
    if (!Number.isFinite(price) || price < 0) {
      setToast("Enter a valid selling price.");
      return;
    }
    setBasket((current) => [...current.filter((line) => line.productId !== selectedProduct.id), { productId: selectedProduct.id, quantity, price }]);
    setSelectedProduct(null);
    setToast(`${selectedProduct.name} added to this delivery.`);
  }

  function removeLine(productId: string) {
    setBasket((current) => current.filter((line) => line.productId !== productId));
  }

  function completeDelivery() {
    if (!basket.length) return;
    const items = basket.map((line) => {
      const product = products.find((entry) => entry.id === line.productId)!;
      return { productId: product.id, name: product.name, quantity: line.quantity, price: line.price, lineTotal: line.quantity * line.price };
    });
    const delivery: Delivery = {
      id: `NS-${1049 + deliveries.length}`,
      createdAt: new Date().toISOString(),
      customer: customer.trim() || "Walk-in customer",
      note: note.trim() || "Delivery completed",
      items,
      total: basketTotal,
    };
    setProducts((current) => current.map((product) => {
      const line = basket.find((entry) => entry.productId === product.id);
      return line ? { ...product, quantity: product.quantity - line.quantity } : product;
    }));
    setDeliveries((current) => [delivery, ...current]);
    setBasket([]);
    setCustomer("");
    setNote("");
    setShowBasket(false);
    setView("home");
    setToast(`Delivery ${delivery.id} completed.`);
  }

  function loadStock() {
    const name = newProduct.name.trim();
    const quantity = Math.floor(Number(newProduct.quantity));
    const price = Number(newProduct.price);
    const barcodes = newProduct.barcodes.split(",").map((code) => code.trim()).filter(Boolean);
    if (!name || !barcodes.length || !Number.isFinite(quantity) || quantity < 1 || !Number.isFinite(price) || price < 0) {
      setToast("Add a name, barcode, quantity, and valid price.");
      return;
    }
    const product: Product = {
      id: `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Date.now()}`,
      name,
      sku: `NEW-${products.length + 1}`,
      category: newProduct.category.trim() || "General",
      barcodes,
      quantity,
      price,
    };
    setProducts((current) => [product, ...current]);
    setNewProduct({ name: "", barcodes: "", quantity: "", price: "", category: "General" });
    setShowLoad(false);
    setToast(`${name} loaded into the vehicle.`);
  }

  return (
    <div className="nasroute-shell">
      <header className="topbar">
        <div className="brand-lockup">
          <div className="brand-mark" aria-hidden="true"><span /><span /></div>
          <div>
            <div className="brand-name">Nasroute</div>
            <div className="brand-caption">VANSALE / DRIVER 01</div>
          </div>
        </div>
        <button className="icon-button ghost" aria-label="Settings"><Settings2 size={19} /></button>
      </header>

      <main className="app-main">
        {view === "home" && (
          <section className="view-stack">
            <div className="page-intro">
              <div>
                <div className="eyebrow"><span className="live-dot" /> ON ROUTE</div>
                <h1>Good morning,<br /><span>driver.</span></h1>
              </div>
              <div className="date-stamp">{new Intl.DateTimeFormat("en", { weekday: "short", month: "short", day: "numeric" }).format(new Date())}</div>
            </div>

            <button className="scan-hero" onClick={openScan}>
              <div className="scan-hero-copy">
                <div className="scan-hero-label">NEXT STOP ACTION</div>
                <strong>Scan to deliver</strong>
                <span>Match an item, set quantity, hand over.</span>
              </div>
              <div className="scan-hero-icon"><ScanLine size={31} strokeWidth={1.8} /></div>
              <ArrowRight className="scan-hero-arrow" size={21} />
            </button>

            <div className="metric-row">
              <div className="metric-card"><span>VEHICLE UNITS</span><strong>{totalUnits}</strong><small>remaining today</small></div>
              <div className="metric-card"><span>TODAY'S DROPS</span><strong>{todayDeliveries.length}</strong><small>{todayDeliveries.length === 1 ? "delivery completed" : "deliveries completed"}</small></div>
              <div className="metric-card"><span>STOCK VALUE</span><strong>{money(stockValue)}</strong><small>at loaded price</small></div>
            </div>

            <div className="section-heading"><div><span className="eyebrow">VEHICLE CHECK</span><h2>Stock watch</h2></div><button className="text-action" onClick={() => setView("stock")}>View all <ChevronRight size={15} /></button></div>
            <div className="stock-watch-list">
              {(lowStock.length ? lowStock : products.slice(0, 3)).map((product) => (
                <button className="stock-watch-item" key={product.id} onClick={() => { setView("stock"); }}>
                  <div className="product-avatar"><Barcode size={18} /></div>
                  <div className="watch-copy"><strong>{product.name}</strong><span>{product.sku} · {product.category}</span></div>
                  <div className={`stock-number ${product.quantity <= 10 ? "warning" : ""}`}><strong>{product.quantity}</strong><span>left</span></div>
                </button>
              ))}
              {!lowStock.length && <div className="quiet-state"><Check size={17} /> All loaded items have comfortable stock.</div>}
            </div>

            <div className="section-heading"><div><span className="eyebrow">RECENT HANDOVERS</span><h2>Delivery history</h2></div><button className="text-action" onClick={() => setView("history")}>See history <ChevronRight size={15} /></button></div>
            <div className="history-preview">
              {deliveries.slice(0, 2).map((delivery) => <DeliveryRow key={delivery.id} delivery={delivery} />)}
            </div>
          </section>
        )}

        {view === "scan" && (
          <section className="view-stack scan-view">
            <div className="page-heading-row"><div><span className="eyebrow">DELIVERY MODE</span><h1>Scan an item</h1></div><div className="basket-indicator"><ShoppingBasket size={17} /><strong>{basketUnits}</strong></div></div>
            <div className="scan-panel">
              {showCamera ? <div className="camera-frame"><video ref={videoRef} muted playsInline /><div className="scan-corners" /><button className="camera-close" onClick={() => setShowCamera(false)}><X size={17} /></button><div className="camera-label">LIVE CAMERA</div></div> : <div className="scan-placeholder"><div className="barcode-motif">{Array.from({ length: 13 }).map((_, index) => <i key={index} style={{ width: `${index % 3 === 0 ? 4 : 2}px` }} />)}</div><ScanLine size={36} /><strong>Ready when you are</strong><span>Use the camera or type a barcode below.</span></div>}
              <div className="scan-panel-actions"><button className="button primary" onClick={() => setShowCamera((current) => !current)}><ScanLine size={17} /> {showCamera ? "Stop camera" : "Use camera"}</button><span className="scan-status">{scanMessage}</span></div>
            </div>
            <div className="barcode-entry"><div className="input-with-icon"><Barcode size={18} /><input value={barcode} onChange={(event) => setBarcode(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") handleBarcode(barcode); }} placeholder="Enter barcode number" inputMode="numeric" /><button onClick={() => handleBarcode(barcode)} aria-label="Find barcode"><ArrowRight size={18} /></button></div><div className="or-divider"><span>or find by name</span></div><div className="input-with-icon"><Search size={18} /><input value={searchTerm} onChange={(event) => setSearchTerm(event.target.value)} placeholder="Search loaded products" /></div></div>
            {(searchTerm || filteredProducts.length < products.length) && <div className="search-results">{filteredProducts.map((product) => <button className="search-result" key={product.id} onClick={() => selectProduct(product)}><div className="product-avatar small"><Barcode size={15} /></div><div><strong>{product.name}</strong><span>{product.barcodes[0]} · {product.quantity} available</span></div><ChevronRight size={17} /></button>)}{!filteredProducts.length && <div className="empty-state">No loaded product matches that search.</div>}</div>}
            <div className="section-heading compact"><div><span className="eyebrow">THIS DELIVERY</span><h2>{basket.length ? `${basket.length} item${basket.length === 1 ? "" : "s"} ready` : "Basket is empty"}</h2></div>{basket.length > 0 && <button className="text-action" onClick={() => setShowBasket(true)}>Review <ChevronRight size={15} /></button>}</div>
            {basket.length > 0 ? <div className="basket-list">{basket.map((line) => { const product = products.find((entry) => entry.id === line.productId)!; return <div className="basket-line" key={line.productId}><div><strong>{product.name}</strong><span>{line.quantity} × {money(line.price)}</span></div><strong>{money(line.quantity * line.price)}</strong><button className="mini-icon-button" onClick={() => removeLine(line.productId)} aria-label={`Remove ${product.name}`}><Trash2 size={15} /></button></div>; })}</div> : <div className="empty-basket"><ShoppingBasket size={23} /><div><strong>Add the first item</strong><span>Scan or search to build the customer order.</span></div></div>}
            {basket.length > 0 && <button className="button dark full-width" onClick={() => setShowBasket(true)}>Review delivery <span>{money(basketTotal)}</span><ArrowRight size={18} /></button>}
          </section>
        )}

        {view === "stock" && (
          <section className="view-stack">
            <div className="page-heading-row"><div><span className="eyebrow">VEHICLE INVENTORY</span><h1>Loaded stock</h1></div><button className="button primary compact-button" onClick={() => setShowLoad(true)}><Plus size={17} /> Load item</button></div>
            <div className="inventory-summary"><div><span>ITEM TYPES</span><strong>{products.length}</strong></div><div><span>UNITS ON BOARD</span><strong>{totalUnits}</strong></div><div><span>STOCK VALUE</span><strong>{money(stockValue)}</strong></div></div>
            <div className="stock-list">{products.map((product) => <div className="stock-card" key={product.id}><div className="stock-card-top"><div className="product-avatar"><Barcode size={19} /></div><div className="watch-copy"><strong>{product.name}</strong><span>{product.sku} · {product.category}</span></div><span className={`stock-badge ${product.quantity <= 10 ? "warning" : "good"}`}>{product.quantity <= 10 ? "LOW" : "READY"}</span></div><div className="stock-card-bottom"><div><span>AVAILABLE</span><strong>{product.quantity}</strong><small>units</small></div><div><span>SELLING PRICE</span><strong>{money(product.price)}</strong><small>per unit</small></div><div><span>BARCODES</span><strong>{product.barcodes.length}</strong><small>registered</small></div></div></div>)}</div>
          </section>
        )}

        {view === "history" && (
          <section className="view-stack">
            <div className="page-heading-row"><div><span className="eyebrow">TRANSACTION LOG</span><h1>Delivery history</h1></div><div className="history-total"><strong>{money(deliveries.reduce((sum, delivery) => sum + delivery.total, 0))}</strong><span>all recorded drops</span></div></div>
            <div className="history-list">{deliveries.map((delivery) => <div className="history-card" key={delivery.id}><DeliveryRow delivery={delivery} /><div className="history-card-detail"><span>{delivery.items.map((item) => `${item.quantity} × ${item.name}`).join("  ·  ")}</span><strong>{delivery.note}</strong></div></div>)}{!deliveries.length && <div className="empty-state large"><History size={25} /> No deliveries recorded yet.</div>}</div>
          </section>
        )}
      </main>

      <nav className="bottom-nav" aria-label="Primary navigation">
        <NavButton active={view === "home"} icon={<Truck size={20} />} label="Today" onClick={() => setView("home")} />
        <NavButton active={view === "scan"} icon={<ScanLine size={20} />} label="Scan" onClick={openScan} accent />
        <NavButton active={view === "stock"} icon={<Boxes size={20} />} label="Stock" onClick={() => setView("stock")} />
        <NavButton active={view === "history"} icon={<Clock3 size={20} />} label="History" onClick={() => setView("history")} />
      </nav>

      {selectedProduct && <div className="modal-backdrop" onMouseDown={() => setSelectedProduct(null)}><div className="modal-sheet item-sheet" onMouseDown={(event) => event.stopPropagation()}><div className="sheet-handle" /><div className="modal-heading"><div><span className="eyebrow">SCANNED ITEM</span><h2>{selectedProduct.name}</h2><p>{selectedProduct.sku} · {selectedProduct.quantity} available in vehicle</p></div><button className="icon-button" onClick={() => setSelectedProduct(null)}><X size={19} /></button></div><div className="edit-fields"><label>Quantity to deliver<div className="stepper"><button onClick={() => setEditQuantity((current) => Math.max(1, current - 1))}><Minus size={18} /></button><strong>{editQuantity}</strong><button onClick={() => setEditQuantity((current) => Math.min(selectedProduct.quantity, current + 1))}><Plus size={18} /></button></div></label><label>Selling price per unit<div className="money-input"><span>$</span><input type="number" min="0" step="0.01" value={editPrice} onChange={(event) => setEditPrice(Number(event.target.value))} /></div></label></div><div className="line-total"><span>Customer line total</span><strong>{money(editQuantity * editPrice)}</strong></div><button className="button dark full-width" onClick={saveBasketLine}>{basket.some((line) => line.productId === selectedProduct.id) ? "Update item" : "Add to delivery"}<ArrowRight size={18} /></button></div></div>}

      {showBasket && <div className="modal-backdrop" onMouseDown={() => setShowBasket(false)}><div className="modal-sheet basket-sheet" onMouseDown={(event) => event.stopPropagation()}><div className="sheet-handle" /><div className="modal-heading"><div><span className="eyebrow">CUSTOMER SUMMARY</span><h2>Ready to hand over</h2><p>Review before stock is deducted.</p></div><button className="icon-button" onClick={() => setShowBasket(false)}><X size={19} /></button></div><div className="basket-detail-list">{basket.map((line) => { const product = products.find((entry) => entry.id === line.productId)!; return <div className="basket-detail-line" key={line.productId}><div><strong>{product.name}</strong><span>{line.quantity} × {money(line.price)}</span></div><strong>{money(line.quantity * line.price)}</strong></div>; })}</div><div className="summary-total"><span>Total to collect</span><strong>{money(basketTotal)}</strong></div><div className="customer-fields"><input value={customer} onChange={(event) => setCustomer(event.target.value)} placeholder="Customer / shop name (optional)" /><input value={note} onChange={(event) => setNote(event.target.value)} placeholder="Payment note (optional)" /></div><button className="button primary full-width" onClick={completeDelivery}><PackageCheck size={18} /> Complete delivery</button><button className="button subtle full-width" onClick={() => setShowBasket(false)}>Keep editing</button></div></div>}

      {showLoad && <div className="modal-backdrop" onMouseDown={() => setShowLoad(false)}><div className="modal-sheet" onMouseDown={(event) => event.stopPropagation()}><div className="sheet-handle" /><div className="modal-heading"><div><span className="eyebrow">STOCK LOADING</span><h2>Load vehicle item</h2><p>Register all barcodes that can identify this item.</p></div><button className="icon-button" onClick={() => setShowLoad(false)}><X size={19} /></button></div><div className="load-form"><label>Item name<input value={newProduct.name} onChange={(event) => setNewProduct({ ...newProduct, name: event.target.value })} placeholder="e.g. Mineral water 500ml" /></label><label>Barcode numbers<input value={newProduct.barcodes} onChange={(event) => setNewProduct({ ...newProduct, barcodes: event.target.value })} placeholder="Separate multiple barcodes with commas" /></label><div className="form-grid"><label>Starting quantity<input type="number" min="1" value={newProduct.quantity} onChange={(event) => setNewProduct({ ...newProduct, quantity: event.target.value })} placeholder="0" /></label><label>Default price<input type="number" min="0" step="0.01" value={newProduct.price} onChange={(event) => setNewProduct({ ...newProduct, price: event.target.value })} placeholder="0.00" /></label></div><label>Category<input value={newProduct.category} onChange={(event) => setNewProduct({ ...newProduct, category: event.target.value })} placeholder="General" /></label></div><button className="button dark full-width" onClick={loadStock}><Boxes size={18} /> Add to vehicle stock</button></div></div>}

      {toast && <div className="toast"><Check size={17} /> {toast}</div>}
    </div>
  );
}

function NavButton({ active, icon, label, onClick, accent = false }: { active: boolean; icon: React.ReactNode; label: string; onClick: () => void; accent?: boolean }) {
  return <button className={`nav-button ${active ? "active" : ""} ${accent ? "accent" : ""}`} onClick={onClick}><span>{icon}</span><small>{label}</small></button>;
}

function DeliveryRow({ delivery }: { delivery: Delivery }) {
  return <div className="delivery-row"><div className="delivery-icon"><Check size={17} /></div><div className="delivery-copy"><strong>{delivery.customer}</strong><span>{delivery.id} · {dateLabel(delivery.createdAt)} · {delivery.items.length} item{delivery.items.length === 1 ? "" : "s"}</span></div><strong className="delivery-total">{money(delivery.total)}</strong></div>;
}
