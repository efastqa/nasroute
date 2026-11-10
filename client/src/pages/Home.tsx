import {
  ArrowRight,
  Barcode,
  Boxes,
  Check,
  ChevronRight,
  CircleAlert,
  Clock3,
  Download,
  History,
  LogOut,
  Minus,
  PackageCheck,
  Pencil,
  Plus,
  Printer,
  Search,
  ScanLine,
  ShoppingBasket,
  Trash2,
  Truck,
  Upload,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { trpc } from "@/lib/trpc";
import { BrowserMultiFormatReader } from "@zxing/browser";

type View = "home" | "scan" | "stock" | "history";

type Product = {
  id: string;
  name: string;
  sku: string;
  category: string;
  barcodes: string[];
  quantity: number;
  cost: number;
  price: number;
};

type MasterItem = {
  id: string;
  sku: string;
  name: string;
  barcode: string;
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
  items: Array<{ productId: string; sku?: string; name: string; quantity: number; cost?: number; price: number; lineTotal: number }>;
  total: number;
};

const seedProducts: Product[] = [];
const seedDeliveries: Delivery[] = [];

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

const csvCell = (value: string) => value.trim().replace(/^"|"$/g, "").replace(/""/g, '"');
const parseCsv = (text: string) => {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const next = text[index + 1];
    if (char === '"' && quoted && next === '"') { cell += '"'; index += 1; continue; }
    if (char === '"') { quoted = !quoted; continue; }
    if (char === "," && !quoted) { row.push(cell); cell = ""; continue; }
    if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && next === "\n") index += 1;
      row.push(cell); cell = "";
      if (row.some((value) => value.trim())) rows.push(row);
      row = [];
      continue;
    }
    cell += char;
  }
  if (cell || row.length) { row.push(cell); if (row.some((value) => value.trim())) rows.push(row); }
  return rows;
};
const normalizeHeader = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");
const csvTemplate = "item code,barcode,item description,load van qty,cost,selling price\nITEM-001,6291003009999,Sample item,24,3.50,5.00\n";
const masterCsvTemplate = "item code,barcode,item description,selling price\nITEM-001,6291003009999,Sample item,5.00\n";
type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

export default function Home() {
  const [view, setView] = useState<View>("scan");
  const [invoiceToPrintId, setInvoiceToPrintId] = useState<string | null>(null);
  const [products, setProducts] = useState<Product[]>(() => readLocal<Product[]>("nasroute-products", seedProducts).map((product) => ({ ...product, cost: Number(product.cost ?? product.price ?? 0) })));
  const [masterItems, setMasterItems] = useState<MasterItem[]>(() => readLocal<MasterItem[]>("nasroute-master-items", []));
  const [deliveries, setDeliveries] = useState<Delivery[]>(() => readLocal("nasroute-deliveries", seedDeliveries));
  const [basket, setBasket] = useState<BasketLine[]>([]);
  const [barcode, setBarcode] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [masterSearch, setMasterSearch] = useState("");
  const [scanMessage, setScanMessage] = useState("Point the camera at a product barcode, or enter it below.");
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [editQuantity, setEditQuantity] = useState("1");
  const [editPrice, setEditPrice] = useState(0);
  const [showBasket, setShowBasket] = useState(false);
  const [showLoad, setShowLoad] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [showBulkLoad, setShowBulkLoad] = useState(false);
  const [showMasterLoad, setShowMasterLoad] = useState(false);
  const [bulkPreview, setBulkPreview] = useState<Product[]>([]);
  const [masterPreview, setMasterPreview] = useState<MasterItem[]>([]);
  const [bulkError, setBulkError] = useState("");
  const [masterError, setMasterError] = useState("");
  const [showCamera, setShowCamera] = useState(false);
  const [customer, setCustomer] = useState("");
  const [note, setNote] = useState("");
  const [toast, setToast] = useState("");
  const [cloudHydrated, setCloudHydrated] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [newProduct, setNewProduct] = useState({ name: "", barcodes: "", quantity: "", cost: "", price: "", category: "General" });
  const csvInputRef = useRef<HTMLInputElement | null>(null);
  const masterCsvInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const scannerControlsRef = useRef<{ stop: () => void } | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const lastScannedRef = useRef({ value: "", at: 0 });
  const lastCloudUpdatedAtRef = useRef<string | null>(null);
  const currentUser = trpc.auth.me.useQuery();
  const logout = trpc.auth.logout.useMutation({ onSuccess: () => window.location.reload() });
  const isAdmin = currentUser.data?.role === "admin";
  const cloudState = trpc.nasroute.getState.useQuery(undefined, { refetchInterval: 5000, refetchIntervalInBackground: true });
  const saveCloudState = trpc.nasroute.saveState.useMutation();

  useEffect(() => {
    const handleInstall = (event: Event) => { event.preventDefault(); setInstallPrompt(event as InstallPromptEvent); };
    window.addEventListener("beforeinstallprompt", handleInstall);
    return () => window.removeEventListener("beforeinstallprompt", handleInstall);
  }, []);

  useEffect(() => {
    if (!cloudState.data && !cloudState.isError) return;
    if (cloudState.data?.exists) {
      const isNewRemoteSnapshot = cloudState.data.updatedAt !== lastCloudUpdatedAtRef.current;
      if (!cloudHydrated || isNewRemoteSnapshot) {
        const nextProducts = cloudState.data.products as Product[];
        setProducts(nextProducts);
        setDeliveries(cloudState.data.deliveries as Delivery[]);
        setMasterItems((cloudState.data.masterItems ?? []) as MasterItem[]);
        setBasket((current) => current.filter((line) => nextProducts.some((product) => product.id === line.productId && product.quantity > 0)));
        if (nextProducts.length === 0) {
          setSelectedProduct(null);
          setShowCamera(false);
          setScanMessage("Vehicle stock is empty. Ask Admin to load stock before scanning.");
        }
        lastCloudUpdatedAtRef.current = cloudState.data.updatedAt;
      }
    } else if (cloudState.data && !cloudState.data.exists) {
      saveCloudState.mutate({ products, deliveries, masterItems });
    }
    if (!cloudHydrated) setCloudHydrated(true);
  }, [cloudHydrated, cloudState.data, cloudState.isError]);

  useEffect(() => {
    if (!cloudHydrated) return;
    const timer = window.setTimeout(() => saveCloudState.mutate({ products, deliveries, masterItems }), 700);
    return () => window.clearTimeout(timer);
  }, [products, deliveries, masterItems, cloudHydrated]);

  useEffect(() => {
    window.localStorage.setItem("nasroute-products", JSON.stringify(products));
  }, [products]);

  useEffect(() => {
    window.localStorage.setItem("nasroute-deliveries", JSON.stringify(deliveries));
  }, [deliveries]);

  useEffect(() => {
    window.localStorage.setItem("nasroute-master-items", JSON.stringify(masterItems));
  }, [masterItems]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 2800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    const clearInvoicePrint = () => setInvoiceToPrintId(null);
    window.addEventListener("afterprint", clearInvoicePrint);
    return () => window.removeEventListener("afterprint", clearInvoicePrint);
  }, []);

  useEffect(() => {
    if (!showCamera) {
      scannerControlsRef.current?.stop();
      scannerControlsRef.current = null;
      return;
    }

    let cancelled = false;
    const start = async () => {
      if (!window.isSecureContext && window.location.hostname !== "localhost") {
        setScanMessage("Camera access needs a secure HTTPS connection. Type the barcode below if needed.");
        setShowCamera(false);
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia || !videoRef.current) {
        setScanMessage("This browser cannot access the camera. Type or search for the barcode below.");
        setShowCamera(false);
        return;
      }
      try {
        setScanMessage("Starting camera… allow permission, then hold the barcode steady inside the orange frame.");
        const reader = new BrowserMultiFormatReader();
        const constraints: MediaStreamConstraints = {
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280, min: 640 },
            height: { ideal: 720, min: 480 },
            frameRate: { ideal: 30, max: 60 },
            ...( { focusMode: "continuous" } as MediaTrackConstraints ),
          },
          audio: false,
        };
        const controls = await reader.decodeFromConstraints(constraints, videoRef.current, (result) => {
          if (cancelled || !result) return;
          const value = result.getText();
          if (!value) return;
          const now = Date.now();
          if (lastScannedRef.current.value === value && now - lastScannedRef.current.at < 1500) return;
          lastScannedRef.current = { value, at: now };
          signalScanSuccess();
          setBarcode(value);
          handleBarcode(value);
        });
        const track = (videoRef.current.srcObject as MediaStream | null)?.getVideoTracks()[0];
        if (track) {
          await track.applyConstraints({ advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet] }).catch(() => undefined);
        }
        if (cancelled) controls.stop();
        else scannerControlsRef.current = controls;
      } catch {
        setScanMessage("Camera permission is blocked or unavailable. Allow camera access in browser/site settings, then tap Use camera to retry.");
        setShowCamera(false);
      }
    };
    void start();
    return () => {
      cancelled = true;
      scannerControlsRef.current?.stop();
      scannerControlsRef.current = null;
    };
  }, [showCamera]);

  const todayDeliveries = deliveries.filter((delivery) => new Date(delivery.createdAt).toDateString() === new Date().toDateString());
  const totalUnits = products.reduce((sum, product) => sum + product.quantity, 0);
  const costValue = products.reduce((sum, product) => sum + product.quantity * product.cost, 0);
  const stockValue = products.reduce((sum, product) => sum + product.quantity * product.price, 0);
  const basketTotal = basket.reduce((sum, line) => sum + line.quantity * line.price, 0);
  const basketUnits = basket.reduce((sum, line) => sum + line.quantity, 0);
  const deliverySalesTotal = deliveries.reduce((sum, delivery) => sum + delivery.total, 0);
  const deliveryCostTotal = deliveries.reduce((sum, delivery) => sum + delivery.items.reduce((itemSum, item) => itemSum + item.quantity * (item.cost ?? products.find((product) => product.id === item.productId)?.cost ?? 0), 0), 0);
  const deliveryProfitTotal = deliverySalesTotal - deliveryCostTotal;
  const lowStock = products.filter((product) => product.quantity <= 10);
  const filteredProducts = useMemo(
    () => products.filter((product) => `${product.name} ${product.sku} ${product.barcodes.join(" ")}`.toLowerCase().includes(searchTerm.toLowerCase())),
    [products, searchTerm],
  );
  const filteredMasterItems = useMemo(
    () => masterItems.filter((item) => `${item.sku} ${item.name} ${item.barcode}`.toLowerCase().includes(masterSearch.toLowerCase())),
    [masterItems, masterSearch],
  );

  function openScan() {
    setView("scan");
    setScanMessage("Point the camera at a product barcode, or enter it below.");
  }

  function signalScanSuccess() {
    if ("vibrate" in navigator) navigator.vibrate([70, 40, 70]);
    try {
      const AudioContextClass = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextClass) return;
      const context = audioContextRef.current ?? new AudioContextClass();
      audioContextRef.current = context;
      void context.resume();
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(880, context.currentTime);
      gain.gain.setValueAtTime(0.0001, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.16, context.currentTime + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.14);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start();
      oscillator.stop(context.currentTime + 0.15);
    } catch {
      // Scanning still works when a browser blocks vibration or sound.
    }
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
    setEditQuantity(String(existing?.quantity ?? 1));
    setEditPrice(existing?.price ?? match.price);
    setScanMessage(`Matched ${match.name}. Add the quantity for this customer.`);
    setShowCamera(false);
  }

  function selectProduct(product: Product) {
    const existing = basket.find((line) => line.productId === product.id);
    setSelectedProduct(product);
    setEditQuantity(String(existing?.quantity ?? 1));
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
      return { productId: product.id, sku: product.sku, name: product.name, quantity: line.quantity, cost: product.cost, price: line.price, lineTotal: line.quantity * line.price };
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

  function previewCsv(file: File) {
    setBulkError("");
    setBulkPreview([]);
    void file.text().then((text) => {
      const rows = parseCsv(text);
      if (rows.length < 2) { setBulkError("The CSV needs a header row and at least one item row."); return; }
      const headers = rows[0].map(normalizeHeader);
      const indexOf = (...names: string[]) => headers.findIndex((header) => names.includes(header));
      const codeIndex = indexOf("itemcode", "productcode", "sku", "code");
      const barcodeIndex = indexOf("barcode", "barcodes", "itembarcode");
      const descriptionIndex = indexOf("itemdescription", "description", "itemname", "name");
      const quantityIndex = indexOf("loadvanqty", "vanqty", "quantity", "qty");
      const costIndex = indexOf("cost", "costprice", "unitcost");
      const priceIndex = indexOf("sellingprice", "price", "saleprice");
      if ([codeIndex, barcodeIndex, descriptionIndex, quantityIndex, costIndex, priceIndex].some((index) => index < 0)) {
        setBulkError("Required columns: item code, barcode, item description, load van qty, cost, selling price.");
        return;
      }
      const parsed: Product[] = [];
      let parseError = "";
      rows.slice(1).forEach((row, rowNumber) => {
        if (parseError) return;
        const barcodes = csvCell(row[barcodeIndex] ?? "").split(/[|;]/).map((code) => code.trim()).filter(Boolean);
        const itemCode = csvCell(row[codeIndex] ?? "");
        const name = csvCell(row[descriptionIndex] ?? "");
        const quantity = Math.floor(Number(csvCell(row[quantityIndex] ?? "")));
        const cost = Number(csvCell(row[costIndex] ?? ""));
        const price = Number(csvCell(row[priceIndex] ?? ""));
        if (!name && !barcodes.length && !row.some((value) => value.trim())) return;
        if (!itemCode || !name || !barcodes.length || !Number.isFinite(quantity) || quantity < 0 || !Number.isFinite(cost) || cost < 0 || !Number.isFinite(price) || price < 0) {
          parseError = `Row ${rowNumber + 1} is missing a valid item code, description, barcode, quantity, cost, or selling price.`;
          return;
        }
        parsed.push({ id: `csv-${Date.now()}-${rowNumber}`, name, sku: itemCode, category: "Imported", barcodes, quantity, cost, price });
      });
      if (parseError) { setBulkError(parseError); return; }
      if (!parsed.length) { setBulkError("No valid item rows were found in this CSV."); return; }
      setBulkPreview(parsed);
    }).catch(() => setBulkError("This CSV could not be read. Please choose a valid .csv file."));
  }

  function importCsvItems() {
    if (!bulkPreview.length) return;
    setProducts((current) => [...bulkPreview, ...current]);
    setShowBulkLoad(false);
    setBulkPreview([]);
    setBulkError("");
    setToast(`${bulkPreview.length} item${bulkPreview.length === 1 ? "" : "s"} loaded into the vehicle.`);
  }

  function downloadCsvTemplate() {
    const url = URL.createObjectURL(new Blob([csvTemplate], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "nasroute-vehicle-stock-template.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  function previewMasterCsv(file: File) {
    setMasterError("");
    setMasterPreview([]);
    void file.text().then((text) => {
      const rows = parseCsv(text);
      if (rows.length < 2) { setMasterError("The master CSV needs a header row and at least one item row."); return; }
      const headers = rows[0].map(normalizeHeader);
      const indexOf = (...names: string[]) => headers.findIndex((header) => names.includes(header));
      const codeIndex = indexOf("itemcode", "productcode", "sku", "code");
      const barcodeIndex = indexOf("barcode", "barcodes", "itembarcode");
      const descriptionIndex = indexOf("itemdescription", "description", "itemname", "name");
      const priceIndex = indexOf("sellingprice", "price", "saleprice");
      if ([codeIndex, barcodeIndex, descriptionIndex, priceIndex].some((index) => index < 0)) { setMasterError("Required columns: item code, barcode, item description, selling price."); return; }
      const parsed: MasterItem[] = [];
      let parseError = "";
      rows.slice(1).forEach((row, rowNumber) => {
        if (parseError) return;
        const sku = csvCell(row[codeIndex] ?? "");
        const barcode = csvCell(row[barcodeIndex] ?? "");
        const name = csvCell(row[descriptionIndex] ?? "");
        const price = Number(csvCell(row[priceIndex] ?? ""));
        if (!sku && !barcode && !name && !row.some((value) => value.trim())) return;
        if (!sku || !barcode || !name || !Number.isFinite(price) || price < 0) { parseError = `Row ${rowNumber + 1} needs a valid item code, barcode, description, and selling price.`; return; }
        parsed.push({ id: `master-${Date.now()}-${rowNumber}`, sku, barcode, name, price });
      });
      if (parseError) { setMasterError(parseError); return; }
      if (!parsed.length) { setMasterError("No valid master rows were found in this CSV."); return; }
      setMasterPreview(parsed);
    }).catch(() => setMasterError("This master CSV could not be read. Please choose a valid .csv file."));
  }

  function importMasterItems() {
    if (!masterPreview.length) return;
    setMasterItems(masterPreview);
    setShowMasterLoad(false);
    setMasterPreview([]);
    setMasterError("");
    setToast(`${masterPreview.length} master item${masterPreview.length === 1 ? "" : "s"} updated. Vehicle stock was not changed.`);
  }

  function downloadMasterCsvTemplate() {
    const url = URL.createObjectURL(new Blob([masterCsvTemplate], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "nasroute-master-price-description-template.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  async function installApp() {
    if (!installPrompt) {
      setToast("On iPhone use Share → Add to Home Screen. On Android use the browser menu → Install app.");
      return;
    }
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  }

  function printHistory() {
    window.print();
  }

  function printInvoice(deliveryId: string) {
    setInvoiceToPrintId(deliveryId);
    window.setTimeout(() => window.print(), 80);
  }

  function loadStock() {
    const name = newProduct.name.trim();
    const quantity = Math.floor(Number(newProduct.quantity));
    const cost = Number(newProduct.cost);
    const price = Number(newProduct.price);
    const barcodes = newProduct.barcodes.split(",").map((code) => code.trim()).filter(Boolean);
    if (!name || !barcodes.length || !Number.isFinite(quantity) || quantity < 1 || !Number.isFinite(cost) || cost < 0 || !Number.isFinite(price) || price < 0) {
      setToast("Add a name, barcode, quantity, cost, and selling price.");
      return;
    }
    const product: Product = {
      id: `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Date.now()}`,
      name,
      sku: `NEW-${products.length + 1}`,
      category: newProduct.category.trim() || "General",
      barcodes,
      quantity,
      cost,
      price,
    };
    setProducts((current) => [product, ...current]);
    setNewProduct({ name: "", barcodes: "", quantity: "", cost: "", price: "", category: "General" });
    setShowLoad(false);
    setToast(`${name} loaded into the vehicle.`);
  }

  function startEdit(product: Product) {
    setEditingProduct(product);
  }

  function saveEditedProduct(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const productToSave = editingProduct;
    if (!productToSave) return;
    if (!productToSave.name.trim() || !productToSave.sku.trim() || !productToSave.barcodes.length || productToSave.quantity < 0 || productToSave.cost < 0 || productToSave.price < 0) {
      setToast("Complete the item code, description, barcode, quantity, cost, and selling price.");
      return;
    }
    const normalizedProduct = { ...productToSave, name: productToSave.name.trim(), sku: productToSave.sku.trim(), barcodes: productToSave.barcodes.map((code) => code.trim()).filter(Boolean) };
    setProducts((current) => current.map((product) => product.id === normalizedProduct.id ? normalizedProduct : product));
    setEditingProduct(null);
    setToast(`${normalizedProduct.name} stock details updated.`);
  }

  function deleteProduct(product: Product) {
    if (!window.confirm(`Delete ${product.name} from vehicle stock?`)) return;
    setProducts((current) => current.filter((entry) => entry.id !== product.id));
    setBasket((current) => current.filter((line) => line.productId !== product.id));
    setToast(`${product.name} deleted from vehicle stock.`);
  }

  function clearStock() {
    if (!products.length) return;
    if (!window.confirm("Clear all items from vehicle stock? Delivery history will stay saved.")) return;
    setProducts([]);
    setBasket([]);
    setToast("Vehicle stock cleared. You can now import the updated CSV.");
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
        <div className="topbar-actions"><div className="auth-user-pill"><strong>{currentUser.data?.username}</strong><span>{isAdmin ? "ADMIN" : "DRIVER"}</span></div><div className={`sync-pill ${cloudState.isError ? "offline" : ""}`}><span /> {cloudState.isError ? "OFFLINE" : saveCloudState.isPending || cloudState.isFetching ? "SYNCING" : "LIVE SYNC"}</div><button className="install-button" onClick={installApp}><Download size={15} /> Install app</button><button className="signout-button" aria-label="Sign out" onClick={() => logout.mutate()}><LogOut size={15} /><span>Sign out</span></button></div>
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

            <div className="section-heading"><div><span className="eyebrow">VEHICLE CHECK</span><h2>Stock watch</h2></div>{isAdmin && <button className="text-action" onClick={() => setView("stock")}>View all <ChevronRight size={15} /></button>}</div>
            <div className="stock-watch-list">
              {(lowStock.length ? lowStock : products.slice(0, 3)).map((product) => (
                <button className="stock-watch-item" key={product.id} disabled={!isAdmin} onClick={() => { if (isAdmin) setView("stock"); }}>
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
              {showCamera ? <div className="camera-frame"><video ref={videoRef} muted autoPlay playsInline /><div className="scan-corners" /><div className="camera-guide">Move closer · keep barcode flat</div><button className="camera-close" onClick={() => setShowCamera(false)}><X size={17} /></button><div className="camera-label">REAR CAMERA · AUTOFOCUS</div></div> : <div className="scan-placeholder"><div className="barcode-motif">{Array.from({ length: 13 }).map((_, index) => <i key={index} style={{ width: `${index % 3 === 0 ? 4 : 2}px` }} />)}</div><ScanLine size={36} /><strong>Ready when you are</strong><span>Use the camera or type a barcode below.</span></div>}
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
            <div className="page-heading-row"><div><span className="eyebrow">VEHICLE INVENTORY</span><h1>Loaded stock</h1></div><div className="stock-actions"><button className="button subtle compact-button" onClick={clearStock} disabled={!products.length}>Clear stock</button><button className="button subtle compact-button" onClick={() => setShowMasterLoad(true)}><Search size={16} /> Master CSV</button><button className="button subtle compact-button" onClick={() => setShowBulkLoad(true)}><Upload size={16} /> Bulk CSV</button><button className="button primary compact-button" onClick={() => setShowLoad(true)}><Plus size={17} /> Load item</button></div></div>
            <div className="inventory-summary"><div><span>ITEM TYPES</span><strong>{products.length}</strong></div><div><span>UNITS ON BOARD</span><strong>{totalUnits}</strong></div><div><span>COST VALUE</span><strong>{money(costValue)}</strong></div><div><span>STOCK VALUE</span><strong>{money(stockValue)}</strong></div></div><div className="master-catalog"><div className="master-catalog-heading"><div><span className="eyebrow">REFERENCE ONLY</span><h2>Master prices &amp; descriptions</h2><p>This catalog does not load or remove vehicle stock.</p></div><strong>{masterItems.length} items</strong></div><input className="master-search" value={masterSearch} onChange={(event) => setMasterSearch(event.target.value)} placeholder="Search item code, barcode, or description" />{masterItems.length ? <div className="master-catalog-list">{filteredMasterItems.slice(0, 12).map((item) => <div className="master-catalog-row" key={item.id}><div><strong>{item.sku}</strong><span>{item.name}</span><small>{item.barcode}</small></div><strong>{money(item.price)}</strong></div>)}{filteredMasterItems.length > 12 && <span className="csv-more">+ {filteredMasterItems.length - 12} more items</span>}</div> : <div className="quiet-state"><Search size={17} /> Upload a Master CSV to check descriptions and prices here.</div>}</div>
            <div className="stock-list">{products.map((product) => <div className="stock-card" key={product.id}><div className="stock-card-top"><div className="product-avatar"><Barcode size={19} /></div><div className="watch-copy"><strong>{product.name}</strong><span>{product.sku} · {product.category}</span></div><span className={`stock-badge ${product.quantity <= 10 ? "warning" : "good"}`}>{product.quantity <= 10 ? "LOW" : "READY"}</span></div><div className="stock-card-bottom"><div><span>AVAILABLE</span><strong>{product.quantity}</strong><small>units</small></div><div><span>COST</span><strong>{money(product.cost)}</strong><small>per unit</small></div><div><span>SELLING PRICE</span><strong>{money(product.price)}</strong><small>per unit</small></div><div><span>BARCODES</span><strong>{product.barcodes.length}</strong><small>registered</small></div></div><div className="stock-card-actions"><button className="button subtle compact-button" onClick={() => startEdit(product)}><Pencil size={14} /> Edit item</button><button className="button danger compact-button" onClick={() => deleteProduct(product)}>Delete</button></div></div>)}</div>
          </section>
        )}

        {view === "history" && (
          <section className="view-stack history-page">
            <div className="page-heading-row"><div><span className="eyebrow">TRANSACTION LOG</span><h1>{invoiceToPrintId ? "Delivery invoice" : "Delivery history"}</h1></div><div className="history-heading-actions"><div className="history-total"><strong>{money(deliverySalesTotal)}</strong><span>all recorded drops</span></div><button className="button subtle compact-button" onClick={printHistory}><Printer size={16} /> Print / Save PDF</button></div></div>
            {isAdmin && !invoiceToPrintId && <div className="admin-report"><div className="admin-report-heading"><div><span className="eyebrow">ADMIN REPORT</span><h2>Sales &amp; profit summary</h2></div><span>{deliveries.length} {deliveries.length === 1 ? "delivery" : "deliveries"}</span></div><div className="admin-report-grid"><div><span>TOTAL SALES</span><strong>{money(deliverySalesTotal)}</strong></div><div><span>TOTAL COST</span><strong>{money(deliveryCostTotal)}</strong></div><div className="profit"><span>GROSS PROFIT</span><strong>{money(deliveryProfitTotal)}</strong></div></div></div>}
            <div className="history-list">{deliveries.map((delivery) => <div className={`history-card ${invoiceToPrintId && invoiceToPrintId !== delivery.id ? "print-hidden" : ""}`} key={delivery.id}><DeliveryRow delivery={delivery} /><DeliveryItemsTable delivery={delivery} /><div className="history-card-detail"><div><span>{delivery.customer}</span><strong>{delivery.note}</strong></div><button className="history-invoice-button" onClick={() => printInvoice(delivery.id)}><Printer size={14} /> Print invoice</button></div></div>)}{!deliveries.length && <div className="empty-state large"><History size={25} /> No deliveries recorded yet.</div>}</div>
          </section>
        )}
      </main>

      <nav className="bottom-nav" aria-label="Primary navigation">
        <NavButton active={view === "home"} icon={<Truck size={20} />} label="Today" onClick={() => setView("home")} />
        <NavButton active={view === "scan"} icon={<ScanLine size={20} />} label="Scan" onClick={openScan} accent />
        {isAdmin && <NavButton active={view === "stock"} icon={<Boxes size={20} />} label="Stock" onClick={() => setView("stock")} />}
        <NavButton active={view === "history"} icon={<Clock3 size={20} />} label="History" onClick={() => setView("history")} />
      </nav>

      {selectedProduct && <div className="modal-backdrop" onMouseDown={() => setSelectedProduct(null)}><div className="modal-sheet item-sheet" onMouseDown={(event) => event.stopPropagation()}><div className="sheet-handle" /><div className="modal-heading"><div><span className="eyebrow">SCANNED ITEM</span><h2>{selectedProduct.name}</h2><p>{selectedProduct.sku} · {selectedProduct.quantity} available in vehicle</p></div><button className="icon-button" onClick={() => setSelectedProduct(null)}><X size={19} /></button></div><div className="scanned-details"><div><span>ITEM DESCRIPTION</span><strong>{selectedProduct.name}</strong></div><div><span>BARCODE{selectedProduct.barcodes.length === 1 ? "" : "S"}</span><strong>{selectedProduct.barcodes.join(" · ")}</strong></div><div><span>COST</span><strong>{money(selectedProduct.cost)}</strong></div><div><span>STANDARD SELLING PRICE</span><strong>{money(selectedProduct.price)}</strong></div></div><div className="edit-fields"><label>Quantity to deliver<div className="stepper"><button type="button" aria-label="Decrease quantity" onClick={() => setEditQuantity((current) => String(Math.max(1, Number(current || 1) - 1)))}><Minus size={18} /></button><input className="quantity-editor" aria-label="Quantity to deliver" type="text" inputMode="numeric" pattern="[0-9]*" value={editQuantity} onFocus={(event) => event.currentTarget.select()} onChange={(event) => setEditQuantity(event.target.value.replace(/\D/g, ""))} onBlur={() => { const next = Math.floor(Number(editQuantity)); setEditQuantity(String(Number.isFinite(next) && next >= 1 ? Math.min(selectedProduct.quantity, next) : 1)); }} /><button type="button" aria-label="Increase quantity" onClick={() => setEditQuantity((current) => String(Math.min(selectedProduct.quantity, Number(current || 0) + 1)))}><Plus size={18} /></button></div></label><label>SELLING PRICE — CHANGE IF NEEDED<div className="money-input price-editor"><span>QAR</span><input aria-label="Change selling price per unit" type="number" min="0" step="0.01" value={editPrice} onChange={(event) => setEditPrice(Number(event.target.value))} /></div></label></div><div className="line-total"><span>Customer line total</span><strong>{money(Number(editQuantity || 0) * editPrice)}</strong></div><div className="item-modal-actions"><button className="button subtle" type="button" onClick={() => setSelectedProduct(null)}>Cancel</button><button className="button subtle" type="button" onClick={() => { setSelectedProduct(null); setBarcode(""); setScanMessage("Ready to scan another item."); setShowCamera(true); }}><ScanLine size={16} /> Scan another</button></div><button className="button dark full-width" onClick={saveBasketLine}>{basket.some((line) => line.productId === selectedProduct.id) ? "Update item" : "Add to delivery"}<ArrowRight size={18} /></button></div></div>}

      {showBasket && <div className="modal-backdrop" onMouseDown={() => setShowBasket(false)}><div className="modal-sheet basket-sheet" onMouseDown={(event) => event.stopPropagation()}><div className="sheet-handle" /><div className="modal-heading"><div><span className="eyebrow">CUSTOMER SUMMARY</span><h2>Ready to hand over</h2><p>Review before stock is deducted.</p></div><button className="icon-button" onClick={() => setShowBasket(false)}><X size={19} /></button></div><div className="basket-detail-list">{basket.map((line) => { const product = products.find((entry) => entry.id === line.productId)!; return <div className="basket-detail-line" key={line.productId}><div><strong>{product.name}</strong><span>{line.quantity} × {money(line.price)}</span></div><strong>{money(line.quantity * line.price)}</strong></div>; })}</div><div className="summary-total"><span>Total to collect</span><strong>{money(basketTotal)}</strong></div><div className="customer-fields"><input value={customer} onChange={(event) => setCustomer(event.target.value)} placeholder="Customer / shop name (optional)" /><input value={note} onChange={(event) => setNote(event.target.value)} placeholder="Payment note (optional)" /></div><button className="button primary full-width" onClick={completeDelivery}><PackageCheck size={18} /> Complete delivery</button><button className="button subtle full-width" onClick={() => setShowBasket(false)}>Keep editing</button></div></div>}

      {showLoad && <div className="modal-backdrop" onMouseDown={() => setShowLoad(false)}><div className="modal-sheet" onMouseDown={(event) => event.stopPropagation()}><div className="sheet-handle" /><div className="modal-heading"><div><span className="eyebrow">STOCK LOADING</span><h2>Load vehicle item</h2><p>Register all barcodes that can identify this item.</p></div><button className="icon-button" onClick={() => setShowLoad(false)}><X size={19} /></button></div><div className="load-form"><label>Item name<input value={newProduct.name} onChange={(event) => setNewProduct({ ...newProduct, name: event.target.value })} placeholder="e.g. Mineral water 500ml" /></label><label>Barcode numbers<input value={newProduct.barcodes} onChange={(event) => setNewProduct({ ...newProduct, barcodes: event.target.value })} placeholder="Separate multiple barcodes with commas" /></label><div className="form-grid"><label>Starting quantity<input type="number" min="1" value={newProduct.quantity} onChange={(event) => setNewProduct({ ...newProduct, quantity: event.target.value })} placeholder="0" /></label><label>Cost per unit<input type="number" min="0" step="0.01" value={newProduct.cost} onChange={(event) => setNewProduct({ ...newProduct, cost: event.target.value })} placeholder="0.00" /></label><label>Selling price<input type="number" min="0" step="0.01" value={newProduct.price} onChange={(event) => setNewProduct({ ...newProduct, price: event.target.value })} placeholder="0.00" /></label></div><label>Category<input value={newProduct.category} onChange={(event) => setNewProduct({ ...newProduct, category: event.target.value })} placeholder="General" /></label></div><button className="button dark full-width" onClick={loadStock}><Boxes size={18} /> Add to vehicle stock</button></div></div>}
      {editingProduct && <div className="modal-backdrop" onMouseDown={() => setEditingProduct(null)}><form className="modal-sheet" onMouseDown={(event) => event.stopPropagation()} onSubmit={saveEditedProduct}><div className="sheet-handle" /><div className="modal-heading"><div><span className="eyebrow">STOCK MANAGEMENT</span><h2>Edit item</h2><p>Update the live vehicle quantity, prices, code, and barcodes.</p></div><button type="button" className="icon-button" onClick={() => setEditingProduct(null)}><X size={19} /></button></div><div className="load-form"><label>Item code<input value={editingProduct.sku} onChange={(event) => setEditingProduct({ ...editingProduct, sku: event.target.value })} placeholder="e.g. ITEM-001" /></label><label>Item description<input value={editingProduct.name} onChange={(event) => setEditingProduct({ ...editingProduct, name: event.target.value })} placeholder="e.g. Mineral water 500ml" /></label><label>Barcode numbers<input value={editingProduct.barcodes.join(", ")} onChange={(event) => setEditingProduct({ ...editingProduct, barcodes: event.target.value.split(",").map((code) => code.trim()) })} placeholder="Separate multiple barcodes with commas" /></label><div className="form-grid"><label>Vehicle quantity<input type="number" min="0" value={editingProduct.quantity} onChange={(event) => setEditingProduct({ ...editingProduct, quantity: Math.floor(Number(event.target.value)) })} /></label><label>Cost per unit<input type="number" min="0" step="0.01" value={editingProduct.cost} onChange={(event) => setEditingProduct({ ...editingProduct, cost: Number(event.target.value) })} /></label><label>Selling price<input type="number" min="0" step="0.01" value={editingProduct.price} onChange={(event) => setEditingProduct({ ...editingProduct, price: Number(event.target.value) })} /></label></div><label>Category<input value={editingProduct.category} onChange={(event) => setEditingProduct({ ...editingProduct, category: event.target.value })} placeholder="General" /></label></div><button className="button dark full-width" type="submit"><Check size={18} /> Save stock changes</button></form></div>}

      {showMasterLoad && <div className="modal-backdrop" onMouseDown={() => setShowMasterLoad(false)}><div className="modal-sheet bulk-sheet" onMouseDown={(event) => event.stopPropagation()}><div className="sheet-handle" /><div className="modal-heading"><div><span className="eyebrow">REFERENCE CATALOG</span><h2>Master prices &amp; descriptions</h2><p>This file is for checking details only. It does not change vehicle stock.</p></div><button className="icon-button" onClick={() => setShowMasterLoad(false)}><X size={19} /></button></div><div className="csv-instructions"><div className="csv-file-icon"><Search size={22} /></div><div><strong>Master CSV format</strong><span>item code, barcode, item description, selling price</span></div></div><div className="bulk-actions"><button className="button subtle" onClick={downloadMasterCsvTemplate}><Download size={16} /> Download template</button><button className="button primary" onClick={() => masterCsvInputRef.current?.click()}><Upload size={16} /> Choose master CSV</button><input ref={masterCsvInputRef} className="visually-hidden" type="file" accept=".csv,text/csv" onChange={(event) => { const file = event.target.files?.[0]; if (file) previewMasterCsv(file); event.target.value = ""; }} /></div>{masterError && <div className="csv-error"><CircleAlert size={17} /> {masterError}</div>}{masterPreview.length > 0 && <div className="csv-preview"><div className="csv-preview-heading"><strong>{masterPreview.length} master items ready</strong><span>Existing master catalog will be replaced</span></div>{masterPreview.slice(0, 5).map((item) => <div className="csv-preview-row" key={item.id}><div><strong>{item.sku} · {item.name}</strong><span>{item.barcode}</span></div><span>{money(item.price)}</span></div>)}{masterPreview.length > 5 && <div className="csv-more">+ {masterPreview.length - 5} more items</div>}</div>}<button className="button dark full-width" disabled={!masterPreview.length} onClick={importMasterItems}><Search size={18} /> Replace master catalog</button></div></div>}
      {showBulkLoad && <div className="modal-backdrop" onMouseDown={() => setShowBulkLoad(false)}><div className="modal-sheet bulk-sheet" onMouseDown={(event) => event.stopPropagation()}><div className="sheet-handle" /><div className="modal-heading"><div><span className="eyebrow">BULK STOCK LOADING</span><h2>Import from CSV</h2><p>Load many vehicle items in one go. Prices are in QAR.</p></div><button className="icon-button" onClick={() => setShowBulkLoad(false)}><X size={19} /></button></div><div className="csv-instructions"><div className="csv-file-icon"><Barcode size={22} /></div><div><strong>Use the Nasroute format</strong><span>item code, barcode, item description, load van qty, cost, selling price</span></div></div><div className="bulk-actions"><button className="button subtle" onClick={downloadCsvTemplate}><Download size={16} /> Download template</button><button className="button primary" onClick={() => csvInputRef.current?.click()}><Upload size={16} /> Choose CSV file</button><input ref={csvInputRef} className="visually-hidden" type="file" accept=".csv,text/csv" onChange={(event) => { const file = event.target.files?.[0]; if (file) previewCsv(file); event.target.value = ""; }} /></div>{bulkError && <div className="csv-error"><CircleAlert size={17} /> {bulkError}</div>}{bulkPreview.length > 0 && <div className="csv-preview"><div className="csv-preview-heading"><strong>{bulkPreview.length} items ready to import</strong><span>Review loaded details</span></div>{bulkPreview.slice(0, 5).map((product) => <div className="csv-preview-row" key={product.id}><div><strong>{product.sku} · {product.name}</strong><span>{product.barcodes.join(" · ")}</span></div><span>{product.quantity} units</span><span>{money(product.cost)} / {money(product.price)}</span></div>)}{bulkPreview.length > 5 && <div className="csv-more">+ {bulkPreview.length - 5} more items</div>}</div>}<button className="button dark full-width" disabled={!bulkPreview.length} onClick={importCsvItems}><Boxes size={18} /> Import {bulkPreview.length || "items"} to vehicle</button></div></div>}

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

function DeliveryItemsTable({ delivery }: { delivery: Delivery }) {
  return <div className="history-items"><div className="history-items-row history-items-head"><span>ITEM CODE</span><span>DESCRIPTION</span><span>QTY</span><span>PRICE</span><span>TOTAL</span></div>{delivery.items.map((item) => <div className="history-items-row" key={`${delivery.id}-${item.productId}`}><span>{item.sku || item.productId}</span><span>{item.name}</span><span>{item.quantity}</span><span>{money(item.price)}</span><strong>{money(item.lineTotal)}</strong></div>)}</div>;
}
