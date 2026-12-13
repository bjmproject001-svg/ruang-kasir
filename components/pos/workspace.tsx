"use client";

import {
  FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  CalendarDays,
  BarChart3,
  Boxes,
  Check,
  ChevronDown,
  CreditCard,
  ClipboardList,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  MapPin,
  Minus,
  Package,
  Printer,
  Plus,
  Search,
  Settings,
  ShoppingCart,
  Store,
  Sun,
  Moon,
  Trash2,
  Users,
  UserRound,
  Wallet,
  X,
} from "lucide-react";
import type { createClient } from "@/lib/supabase/client";
import {
  formatDateTime,
  formatRupiah,
  paymentMethodLabel,
  PRODUCT_IMAGE_BUCKET,
  type PosBranch,
  type PosCategory,
  type PosDashboard,
  type PosProduct,
  type PosSale,
  type PosSaleItem,
} from "@/lib/supabase/pos-types";
import OperationsPage, { type OperationsPageKey } from "@/components/pos/operations";
import WorkspaceEffects from "@/components/animations/workspace-effects";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

type SupabaseClient = ReturnType<typeof createClient>;
type PageKey =
  | "dashboard"
  | "products"
  | "categories"
  | "stock"
  | "pos"
  | "transactions"
  | "attendance"
  | "employees"
  | "shifts"
  | "expenses"
  | "purchases"
  | "returns"
  | "reports"
  | "settings"
  | "audit";
type Notice = { kind: "success" | "error"; message: string };
type PaymentFilter = "" | PosSale["payment_method"];
type ProductDraft = {
  id?: string;
  name: string;
  sku: string;
  barcode: string;
  category_id: string;
  cost_price: string;
  selling_price: string;
  minimum_stock: string;
  description: string;
  initial_stock: string;
};
type CartLine = { product: PosProduct; quantity: number };
type StockMovement = {
  id: string;
  product_id: string;
  movement_type: "in" | "out" | "adjustment" | "sale";
  quantity_delta: number;
  reason: string;
  created_at: string;
  changed_by: string;
};
const navigation: { key: PageKey; label: string; icon: typeof Store; permission?: string }[] = [
  { key: "dashboard", label: "Ringkasan", icon: LayoutDashboard, permission: "view_reports" },
  { key: "products", label: "Produk", icon: Package, permission: "manage_products" },
  { key: "categories", label: "Kategori", icon: Boxes, permission: "manage_products" },
  { key: "stock", label: "Persediaan", icon: Activity, permission: "manage_inventory" },
  { key: "pos", label: "Kasir / POS", icon: ShoppingCart, permission: "checkout" },
  { key: "transactions", label: "Transaksi", icon: FileText, permission: "view_transactions" },
  { key: "employees", label: "Pegawai", icon: Users, permission: "manage_employees" },
  { key: "attendance", label: "Absensi", icon: UserRound, permission: "attendance_self" },
  { key: "shifts", label: "Shift kasir", icon: Wallet, permission: "manage_shifts" },
  { key: "expenses", label: "Pengeluaran", icon: Wallet, permission: "manage_expenses" },
  { key: "purchases", label: "Supplier & pembelian", icon: ClipboardList, permission: "manage_purchases" },
  { key: "returns", label: "Retur", icon: ArrowLeftRight, permission: "process_returns" },
  { key: "reports", label: "Laporan keuangan", icon: BarChart3, permission: "view_reports" },
  { key: "settings", label: "Pengaturan toko", icon: Settings, permission: "manage_settings" },
  { key: "audit", label: "Audit log", icon: Activity, permission: "view_audit_logs" },
];

const emptyDraft: ProductDraft = {
  name: "",
  sku: "",
  barcode: "",
  category_id: "",
  cost_price: "",
  selling_price: "",
  minimum_stock: "0",
  description: "",
  initial_stock: "0",
};

function money(value: number | string | null | undefined) {
  const parsed = Number(value ?? 0);
  return formatRupiah(Number.isFinite(parsed) ? parsed : 0);
}

function readError(error: unknown) {
  return error instanceof Error ? error.message : "Terjadi kesalahan. Coba lagi.";
}

function parsePaymentFilter(value: string): PaymentFilter {
  return value === "cash" || value === "transfer" || value === "qris" || value === "other"
    ? value
    : "";
}

export default function Workspace({
  supabase,
  businessId,
  businessName,
  role,
  userEmail,
  onSignOut,
}: {
  supabase: SupabaseClient;
  businessId: string;
  businessName: string;
  role: string;
  userEmail: string;
  onSignOut: () => void;
}) {
  const [page, setPage] = useState<PageKey>("dashboard");
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    if (typeof document === "undefined") return "light";
    const saved = document.documentElement.dataset.rkTheme;
    return saved === "dark" ? "dark" : "light";
  });
  const sunIconRef = useRef<SVGSVGElement>(null);
  const moonIconRef = useRef<SVGSVGElement>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [branches, setBranches] = useState<PosBranch[]>([]);
  const [branchId, setBranchId] = useState("");
  const [products, setProducts] = useState<PosProduct[]>([]);
  const [categories, setCategories] = useState<PosCategory[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [transactions, setTransactions] = useState<PosSale[]>([]);
  const [dashboard, setDashboard] = useState<PosDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [permissions, setPermissions] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [productDialog, setProductDialog] = useState<ProductDraft | null>(null);
  const [productImage, setProductImage] = useState<File | null>(null);
  const [categoryName, setCategoryName] = useState("");
  const [editingCategory, setEditingCategory] = useState<PosCategory | null>(null);
  const [stockProduct, setStockProduct] = useState<PosProduct | null>(null);
  const [stockType, setStockType] = useState<"in" | "out" | "adjustment">("in");
  const [stockQuantity, setStockQuantity] = useState("");
  const [stockReason, setStockReason] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [discount, setDiscount] = useState("0");
  const [amountPaid, setAmountPaid] = useState("0");
  const [paymentMethod, setPaymentMethod] =
    useState<"cash" | "transfer" | "qris" | "other">("cash");
  const [taxRate, setTaxRate] = useState("0");
  const [discountEnabled, setDiscountEnabled] = useState(true);
  const [selectedSale, setSelectedSale] = useState<PosSale | null>(null);
  const [saleItems, setSaleItems] = useState<PosSaleItem[]>([]);
  const [receiptSettings, setReceiptSettings] = useState({
    storeName: businessName,
    address: "",
    phone: "",
    footer: "Terima kasih telah berbelanja",
    width: 58,
  });
  const checkoutLock = useRef(false);
  const requestId = useRef("");
  const lastLoadedPage = useRef("");

  useEffect(() => {
    if (!mobileMenuOpen) return;

    // Lock the document behind the drawer while preserving vertical scrolling
    // inside the sidebar's own navigation list.
    const bodyOverflow = document.body.style.overflow;
    const htmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setMobileMenuOpen(false);
    }
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = bodyOverflow;
      document.documentElement.style.overflow = htmlOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [mobileMenuOpen]);

  useEffect(() => {
    document.documentElement.dataset.rkTheme = theme;
    try { window.localStorage.setItem("ruang-kasir-theme", theme); } catch { /* storage may be unavailable */ }
  }, [theme]);

  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    const showingDark = next === "dark";
    if (sunIconRef.current && moonIconRef.current) {
      gsap.to(sunIconRef.current, { rotate: showingDark ? 90 : -90, scale: showingDark ? 0.55 : 1, autoAlpha: showingDark ? 0 : 1, duration: 0.38, ease: "power2.inOut", overwrite: true });
      gsap.to(moonIconRef.current, { rotate: showingDark ? 0 : 90, scale: showingDark ? 1 : 0.55, autoAlpha: showingDark ? 1 : 0, duration: 0.38, ease: "power2.inOut", overwrite: true });
    }
  }

  const can = (permission: string) => permissions[permission] === true;
  const visibleNavigation = navigation.filter((item) =>
    item.key === "returns"
      ? can("process_returns") || can("manage_purchases")
      : !item.permission || can(item.permission)
  );
  const canManageProducts = can("manage_products");
  const canManageInventory = can("manage_inventory");
  const canManageSettings = can("manage_settings");
  const reload = useCallback(() => setReloadKey((key) => key + 1), []);

  useEffect(() => {
    if (!businessId) return;
    const channel = supabase
      .channel(`ruang-kasir-live-${businessId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "sales", filter: `business_id=eq.${businessId}` }, () => setReloadKey((key) => key + 1))
      .on("postgres_changes", { event: "*", schema: "public", table: "products", filter: `business_id=eq.${businessId}` }, () => setReloadKey((key) => key + 1))
      .on("postgres_changes", { event: "*", schema: "public", table: "product_inventory", filter: `business_id=eq.${businessId}` }, () => setReloadKey((key) => key + 1))
      .on("postgres_changes", { event: "*", schema: "public", table: "stock_movements", filter: `business_id=eq.${businessId}` }, () => setReloadKey((key) => key + 1))
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [businessId, supabase]);

  const cartSubtotal = useMemo(
    () => cart.reduce((total, line) => total + line.product.selling_price * line.quantity, 0),
    [cart]
  );
  const discountAmount = discountEnabled
    ? Math.min(Math.max(Number(discount) || 0, 0), cartSubtotal)
    : 0;
  const cartTax = (cartSubtotal - discountAmount) * (Number(taxRate) || 0) / 100;
  const cartTotal = Math.max(0, cartSubtotal - discountAmount + cartTax);
  useEffect(() => {
    setAmountPaid((current) =>
      current === "0" || current === "" ? String(cartTotal) : current
    );
  }, [cartTotal]);
  const visibleProducts = products.filter((product) => {
    const matchesCategory =
      !categoryFilter || product.category_id === categoryFilter;
    const normalizedQuery = query.trim().toLowerCase();
    const matchesQuery =
      !normalizedQuery ||
      [product.name, product.sku, product.barcode ?? ""].some((value) =>
        value.toLowerCase().includes(normalizedQuery)
      );
    return matchesCategory && matchesQuery && product.is_active;
  });

  useEffect(() => {
    let active = true;

    async function loadBranches() {
      const { data, error } = await supabase
        .from("branches")
        .select("id,name,code")
        .eq("business_id", businessId)
        .eq("is_active", true)
        .order("name");

      if (!active) return;
      if (error) {
        setNotice({ kind: "error", message: error.message });
        setBranches([]);
      } else {
        const rows = (data ?? []) as PosBranch[];
        setBranches(rows);
        setBranchId((current) =>
          rows.some((branch) => branch.id === current)
            ? current
            : rows[0]?.id ?? ""
        );
      }
    }

    void loadBranches();
    return () => {
      active = false;
    };
  }, [businessId, supabase]);

  useEffect(() => {
    let active = true;
    async function loadPermissions() {
      const { data, error } = await supabase.rpc("pos_my_permissions", {
        p_business_id: businessId,
      });
      if (!active) return;
      if (error) {
        setNotice({ kind: "error", message: error.message });
        setPermissions({});
        return;
      }
      if (data && typeof data === "object" && !Array.isArray(data)) {
        setPermissions(
          Object.fromEntries(
            Object.entries(data).map(([key, value]) => [key, value === true])
          )
        );
      }
    }
    void loadPermissions();
    return () => { active = false; };
  }, [businessId, supabase]);

  useEffect(() => {
    let active = true;

    async function loadPage() {
      if (!branchId) {
        setLoading(false);
        return;
      }

      const loadKey = `${businessId}:${branchId}:${page}`;
      const showLoading = lastLoadedPage.current !== loadKey;
      if (showLoading) setLoading(true);
      setNotice(null);

      try {
        if (page === "dashboard") {
          const { data, error } = await supabase.rpc("pos_dashboard", {
            p_business_id: businessId,
            p_branch_id: branchId,
          });
          if (error) throw error;
          if (active) setDashboard(data);
        }

        if (
          page === "products" ||
          page === "stock" ||
          page === "pos" ||
          page === "categories"
        ) {
          const [{ data: categoryRows, error: categoryError }, { data: productRows, error: productError }, { data: inventoryRows, error: inventoryError }] =
            await Promise.all([
              supabase
                .from("product_categories")
                .select("id,name")
                .eq("business_id", businessId)
                .order("name"),
              supabase
                .from("products")
                .select(
                  "id,business_id,category_id,name,sku,barcode,cost_price,selling_price,minimum_stock,image_path,description,is_active"
                )
                .eq("business_id", businessId)
                .order("name"),
              supabase
                .from("product_inventory")
                .select("product_id,quantity")
                .eq("business_id", businessId)
                .eq("branch_id", branchId),
            ]);

          if (categoryError) throw categoryError;
          if (productError) throw productError;
          if (inventoryError) throw inventoryError;

          const categoryById = new Map(
            (categoryRows ?? []).map((category) => [category.id, category.name])
          );
          const stockByProduct = new Map(
            (inventoryRows ?? []).map((stock) => [stock.product_id, Number(stock.quantity)])
          );
          const productData = await Promise.all(
            (productRows ?? []).map(async (product) => {
              const row = product as Omit<PosProduct, "stock" | "category_name" | "image_url">;
              let imageUrl: string | null = null;
              if (row.image_path) {
                const { data: signedUrl, error: signedUrlError } = await supabase.storage
                  .from(PRODUCT_IMAGE_BUCKET)
                  .createSignedUrl(row.image_path, 3600);
                if (signedUrlError) throw signedUrlError;
                imageUrl = signedUrl?.signedUrl ?? null;
              }
              return {
                ...row,
                cost_price: Number(row.cost_price),
                selling_price: Number(row.selling_price),
                minimum_stock: Number(row.minimum_stock),
                stock: stockByProduct.get(row.id) ?? 0,
                category_name: row.category_id
                  ? categoryById.get(row.category_id) ?? null
                  : null,
                image_url: imageUrl,
              } satisfies PosProduct;
            })
          );

          if (!active) return;
          setCategories(
            (categoryRows ?? []).map((category) => ({
              id: category.id,
              name: category.name,
              product_count: (productRows ?? []).filter(
                (product) => product.category_id === category.id
              ).length,
            }))
          );
          setProducts(productData);

          if (page === "stock") {
            const { data: movementRows, error: movementError } = await supabase
              .from("stock_movements")
              .select(
                "id,product_id,movement_type,quantity_delta,reason,created_at,changed_by"
              )
              .eq("business_id", businessId)
              .eq("branch_id", branchId)
              .order("created_at", { ascending: false })
              .limit(30);
            if (movementError) throw movementError;
            if (active) setMovements((movementRows ?? []) as StockMovement[]);
          }

          if (page === "pos") {
            const { data: setting, error: settingError } = await supabase
              .from("pos_settings")
              .select("tax_rate,discount_enabled")
              .eq("business_id", businessId)
              .maybeSingle();
            if (settingError) throw settingError;
            if (active) {
              setTaxRate(String(setting?.tax_rate ?? 0));
              setDiscountEnabled(setting?.discount_enabled ?? true);
            }
          }
        }

        if (page === "transactions") {
          let request = supabase
            .from("sales")
            .select(
              "id,sale_number,total,profit,payment_method,created_at,cashier_id,cashier_email"
            )
            .eq("business_id", businessId)
            .eq("branch_id", branchId)
            .order("created_at", { ascending: false })
            .limit(100);

          if (query.trim()) request = request.ilike("sale_number", `%${query.trim()}%`);
          if (paymentFilter) request = request.eq("payment_method", paymentFilter);
          if (startDate) request = request.gte("created_at", `${startDate}T00:00:00`);
          if (endDate) {
            const exclusiveEnd = new Date(`${endDate}T00:00:00`);
            exclusiveEnd.setDate(exclusiveEnd.getDate() + 1);
            request = request.lt("created_at", exclusiveEnd.toISOString());
          }

          const { data, error } = await request;
          if (error) throw error;
          if (active) setTransactions((data ?? []) as PosSale[]);
        }
      } catch (error) {
        if (active) {
          setNotice({ kind: "error", message: readError(error) });
          if (page === "dashboard") setDashboard(null);
        }
      } finally {
        if (active) {
          lastLoadedPage.current = `${businessId}:${branchId}:${page}`;
          setLoading(false);
        }
      }
    }

    void loadPage();
    return () => {
      active = false;
    };
  }, [
    businessId,
    branchId,
    endDate,
    page,
    paymentFilter,
    query,
    reloadKey,
    startDate,
    supabase,
  ]);

  function changePage(nextPage: PageKey) {
    const item = navigation.find((entry) => entry.key === nextPage);
    if (item?.permission && !can(item.permission)
      && !(nextPage === "returns" && can("manage_purchases"))) {
      setNotice({ kind: "error", message: "Akun Anda tidak memiliki akses ke menu ini." });
      return;
    }
    setPage(nextPage);
    setMobileMenuOpen(false);
    setQuery("");
    setCategoryFilter("");
    setPaymentFilter("");
    setStartDate("");
    setEndDate("");
  }

  function addToCart(product: PosProduct) {
    if (product.stock <= 0) {
      setNotice({ kind: "error", message: "Stok produk ini habis." });
      return;
    }
    requestId.current = crypto.randomUUID();
    setCart((current) => {
      const existing = current.find((line) => line.product.id === product.id);
      if (existing) {
        if (existing.quantity >= product.stock) return current;
        return current.map((line) =>
          line.product.id === product.id
            ? { ...line, quantity: line.quantity + 1 }
            : line
        );
      }
      return [...current, { product, quantity: 1 }];
    });
    setNotice(null);
  }

  function updateCartQuantity(productId: string, quantity: number) {
    requestId.current = crypto.randomUUID();
    setCart((current) =>
      current
        .map((line) =>
          line.product.id === productId
            ? {
                ...line,
                quantity: Math.min(
                  Math.max(quantity, 0),
                  line.product.stock
                ),
              }
            : line
        )
        .filter((line) => line.quantity > 0)
    );
  }

  async function checkout() {
    if (!branchId || !cart.length || checkoutLock.current) return;

    checkoutLock.current = true;
    if (!requestId.current) requestId.current = crypto.randomUUID();
    setBusy(true);
    setNotice(null);
    try {
      const { data, error } = await supabase.rpc("pos_create_sale", {
        p_business_id: businessId,
        p_branch_id: branchId,
        p_request_id: requestId.current,
        p_items: cart.map((line) => ({
          product_id: line.product.id,
          quantity: line.quantity,
        })),
        p_discount_amount: discountAmount,
        p_amount_paid:
          paymentMethod === "cash" ? Number(amountPaid) || 0 : cartTotal,
        p_payment_method: paymentMethod,
      });
      if (error) throw error;
      if (!data) throw new Error("Transaksi tidak mengembalikan nomor kuitansi.");

      setNotice({
        kind: "success",
        message: `Transaksi ${data.sale_number} berhasil disimpan. Kembalian ${money(data.change_amount)}.`,
      });
      setCart([]);
      setDiscount("0");
      setAmountPaid("0");
      requestId.current = crypto.randomUUID();
      reload();
    } catch (error) {
      setNotice({ kind: "error", message: readError(error) });
    } finally {
      checkoutLock.current = false;
      setBusy(false);
    }
  }

  async function openSale(sale: PosSale) {
    setSelectedSale(sale);
    setSaleItems([]);
    const { data, error } = await supabase
      .from("sale_items")
      .select(
        "id,product_name,sku,quantity,unit_price,unit_cost,line_total,line_cost,line_profit"
      )
      .eq("business_id", businessId)
      .eq("sale_id", sale.id)
      .order("created_at");
    const [{ data: saleData, error: saleError }, { data: setting, error: settingError }] =
      await Promise.all([
        supabase.from("sales")
          .select("subtotal,discount_amount,tax_rate,tax_amount,amount_paid,change_amount,currency")
          .eq("business_id", businessId).eq("id", sale.id).single(),
        supabase.from("pos_settings")
          .select("store_name,address,phone,receipt_footer,receipt_width")
          .eq("business_id", businessId).maybeSingle(),
      ]);
    if (error || saleError || settingError) {
      setSelectedSale(null);
      setNotice({ kind: "error", message: error?.message ?? saleError?.message ?? settingError?.message ?? "Detail transaksi tidak dapat dimuat." });
      return;
    }
    const saleDetails = saleData as Partial<PosSale> | null;
    setSelectedSale({ ...sale, ...(saleDetails ?? {}) });
    setReceiptSettings({
      storeName: setting?.store_name || businessName,
      address: setting?.address ?? "",
      phone: setting?.phone ?? "",
      footer: setting?.receipt_footer || "Terima kasih telah berbelanja",
      width: setting?.receipt_width === 80 ? 80 : 58,
    });
    setSaleItems((data ?? []) as PosSaleItem[]);
  }

  async function saveProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManageProducts || !productDialog) return;
    setBusy(true);
    setNotice(null);

    const id = productDialog.id ?? crypto.randomUUID();
    let imagePath: string | null = null;
    try {
      if (productImage) {
        if (!productImage.type.startsWith("image/") || productImage.size > 5_000_000) {
          throw new Error("Pilih file gambar berukuran maksimal 5 MB.");
        }
        imagePath = `${businessId}/${id}/${crypto.randomUUID()}-${productImage.name.replace(/[^a-zA-Z0-9._-]/g, "-")}`;
        const { error: uploadError } = await supabase.storage
          .from(PRODUCT_IMAGE_BUCKET)
          .upload(imagePath, productImage, {
            contentType: productImage.type,
            upsert: false,
          });
        if (uploadError) throw uploadError;
      }

      const values = {
        business_id: businessId,
        category_id: productDialog.category_id || null,
        name: productDialog.name.trim(),
        sku: productDialog.sku.trim(),
        barcode: productDialog.barcode.trim() || null,
        cost_price: Number(productDialog.cost_price) || 0,
        selling_price: Number(productDialog.selling_price) || 0,
        minimum_stock: Number(productDialog.minimum_stock) || 0,
        description: productDialog.description.trim(),
        ...(imagePath ? { image_path: imagePath } : {}),
      };

      const result = productDialog.id
        ? await supabase
            .from("products")
            .update(values)
            .eq("business_id", businessId)
            .eq("id", productDialog.id)
        : await supabase
            .from("products")
            .insert({ ...values, id })
            .select("id")
            .single();

      if (result.error) {
        if (imagePath) {
          await supabase.storage.from(PRODUCT_IMAGE_BUCKET).remove([imagePath]);
        }
        throw result.error;
      }

      const initialStock = Number(productDialog.initial_stock) || 0;
      if (!productDialog.id && initialStock > 0) {
        const { error: stockError } = await supabase.rpc("pos_adjust_stock", {
          p_business_id: businessId,
          p_branch_id: branchId,
          p_product_id: id,
          p_movement_type: "in",
          p_quantity: initialStock,
          p_reason: "Stok awal produk",
        });
        if (stockError) {
          setProductDialog({ ...productDialog, id });
          reload();
          throw new Error(
            `Produk tersimpan, tetapi stok awal gagal dicatat: ${stockError.message}`
          );
        }
      }

      setProductDialog(null);
      setProductImage(null);
      setNotice({ kind: "success", message: "Produk berhasil disimpan." });
      reload();
    } catch (error) {
      setNotice({ kind: "error", message: readError(error) });
    } finally {
      setBusy(false);
    }
  }

  async function deleteProduct(product: PosProduct) {
    if (!canManageProducts || !window.confirm(`Hapus produk "${product.name}"?`)) return;
    const { error } = await supabase
      .from("products")
      .delete()
      .eq("business_id", businessId)
      .eq("id", product.id);
    if (error) {
      if (
        window.confirm(
          `Produk tidak dapat dihapus karena masih memiliki riwayat. Nonaktifkan produk "${product.name}" agar tidak muncul pada kasir?`
        )
      ) {
        const { error: archiveError } = await supabase
          .from("products")
          .update({ is_active: false })
          .eq("business_id", businessId)
          .eq("id", product.id);
        if (archiveError) {
          setNotice({ kind: "error", message: archiveError.message });
          return;
        }
        setNotice({
          kind: "success",
          message: "Produk dinonaktifkan; riwayat stok dan penjualan dipertahankan.",
        });
        reload();
        return;
      }
      setNotice({ kind: "error", message: error.message });
      return;
    }
    setNotice({ kind: "success", message: "Produk berhasil dihapus." });
    reload();
  }

  async function saveCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManageProducts || !categoryName.trim()) return;
    setBusy(true);
    setNotice(null);
    const result = editingCategory
      ? await supabase
          .from("product_categories")
          .update({ name: categoryName.trim() })
          .eq("business_id", businessId)
          .eq("id", editingCategory.id)
      : await supabase
          .from("product_categories")
          .insert({ business_id: businessId, name: categoryName.trim() });
    setBusy(false);
    if (result.error) {
      setNotice({ kind: "error", message: result.error.message });
      return;
    }
    setCategoryName("");
    setEditingCategory(null);
    setNotice({ kind: "success", message: "Kategori berhasil disimpan." });
    reload();
  }

  async function deleteCategory(category: PosCategory) {
    if (!canManageProducts) return;
    if (category.product_count > 0) {
      setNotice({
        kind: "error",
        message: "Kategori masih digunakan produk dan tidak dapat dihapus.",
      });
      return;
    }
    if (!window.confirm(`Hapus kategori "${category.name}"?`)) return;
    const { error } = await supabase
      .from("product_categories")
      .delete()
      .eq("business_id", businessId)
      .eq("id", category.id);
    if (error) {
      setNotice({ kind: "error", message: error.message });
      return;
    }
    setNotice({ kind: "success", message: "Kategori berhasil dihapus." });
    reload();
  }

  async function saveStock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManageInventory || !stockProduct || !branchId) return;
    const quantity = Number(stockQuantity);
    if (!Number.isFinite(quantity) || quantity <= 0 || !stockReason.trim()) {
      setNotice({ kind: "error", message: "Isi jumlah dan alasan perubahan stok." });
      return;
    }
    setBusy(true);
    const { error } = await supabase.rpc("pos_adjust_stock", {
      p_business_id: businessId,
      p_branch_id: branchId,
      p_product_id: stockProduct.id,
      p_movement_type: stockType,
      p_quantity: quantity,
      p_reason: stockReason.trim(),
    });
    setBusy(false);
    if (error) {
      setNotice({ kind: "error", message: error.message });
      return;
    }
    setStockProduct(null);
    setStockQuantity("");
    setStockReason("");
    setNotice({ kind: "success", message: "Perubahan stok berhasil dicatat." });
    reload();
  }

  async function saveTaxRate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManageSettings) return;
    const value = Number(taxRate);
    if (!Number.isFinite(value) || value < 0 || value > 100) {
      setNotice({ kind: "error", message: "Pajak harus antara 0 dan 100 persen." });
      return;
    }
    const { error } = await supabase.from("pos_settings").upsert(
      { business_id: businessId, tax_rate: value, updated_at: new Date().toISOString() },
      { onConflict: "business_id" }
    );
    if (error) {
      setNotice({ kind: "error", message: error.message });
      return;
    }
    setNotice({ kind: "success", message: "Pengaturan pajak tersimpan." });
  }

  const selectedBranch = branches.find((branch) => branch.id === branchId);

  return (
    <div className="pos-app" data-theme={theme}>
      <WorkspaceEffects />
      {mobileMenuOpen && (
        <button
          className="pos-sidebar-scrim"
          aria-label="Tutup menu"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}
      <aside className={`pos-sidebar${mobileMenuOpen ? " is-open" : ""}`}>
        <div className="pos-brand">
          <span className="pos-brand-mark"><Store size={20} /></span>
          <span>ruang<span>kasir</span></span>
          <button
            className="pos-icon-button pos-close-menu"
            aria-label="Tutup menu"
            onClick={() => setMobileMenuOpen(false)}
          >
            <X size={19} />
          </button>
        </div>
        <div className="pos-business-switcher">
          <small>USAHA AKTIF</small>
          <strong title={businessName}>{businessName}</strong>
          <span>{role}</span>
        </div>
        <nav className="pos-nav" aria-label="Navigasi utama" tabIndex={0}>
          <p>MENU UTAMA</p>
          {visibleNavigation.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              className={`pos-nav-item${page === key ? " active" : ""}`}
              onClick={() => changePage(key)}
            >
              <Icon size={18} />
              <span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="pos-sidebar-bottom">
          <div className="pos-user-chip">
            <span className="pos-avatar">{userEmail.slice(0, 1).toUpperCase() || "U"}</span>
            <span className="pos-user-detail">
              <strong>{userEmail}</strong>
              <small>{role}</small>
            </span>
          </div>
          <button className="pos-signout" onClick={onSignOut}>
            <LogOut size={17} /> Keluar
          </button>
          <small className="pos-version">RUANG KASIR · OPERASIONAL</small>
        </div>
      </aside>

      <main className="pos-main">
        <header className="pos-topbar">
          <button
            className="pos-icon-button pos-menu-toggle"
            aria-label="Buka menu"
            onClick={() => setMobileMenuOpen(true)}
          >
            <Menu size={21} />
          </button>
          <div className="pos-page-title">
            <small>RUANG KASIR / {navigation.find((item) => item.key === page)?.label}</small>
            <h1>{navigation.find((item) => item.key === page)?.label}</h1>
          </div>
          <label className="pos-branch-select">
            <Store size={16} />
            <select
              value={branchId}
              onChange={(event) => setBranchId(event.target.value)}
              aria-label="Pilih cabang"
              disabled={!branches.length}
            >
              {branches.map((branch) => (
                <option key={branch.id} value={branch.id}>{branch.name}</option>
              ))}
            </select>
            <ChevronDown size={15} />
          </label>
          <button
            className="pos-theme-toggle"
            type="button"
            onClick={toggleTheme}
            aria-label={theme === "dark" ? "Aktifkan mode terang" : "Aktifkan mode gelap"}
            aria-pressed={theme === "dark"}
            title={theme === "dark" ? "Mode gelap aktif" : "Mode terang aktif"}
          >
            <Sun ref={sunIconRef} className="pos-theme-sun" size={18} aria-hidden="true" />
            <Moon ref={moonIconRef} className="pos-theme-moon" size={18} aria-hidden="true" />
            <span className="sr-only">{theme === "dark" ? "Mode gelap" : "Mode terang"}</span>
          </button>
          <div className="pos-profile-wrap">
            <button className="pos-profile-trigger" type="button" aria-label="Menu akun" aria-expanded={profileMenuOpen} onClick={() => setProfileMenuOpen((open) => !open)}>
              <span className="pos-profile-avatar">{(userEmail.split("@")[0]?.[0] ?? "U").toUpperCase()}</span>
              <span className="pos-profile-email">{userEmail}</span>
              <ChevronDown size={14} />
            </button>
            {profileMenuOpen && <div className="pos-profile-menu">
              <div className="pos-profile-summary"><strong>{userEmail.split("@")[0] || "Pengguna"}</strong><small>{userEmail}</small></div>
              <button type="button" onClick={() => { setProfileMenuOpen(false); setPage("settings"); }}><UserRound size={16}/> Profil</button>
              <button type="button" onClick={() => { setProfileMenuOpen(false); setPage("settings"); }}><Settings size={16}/> Pengaturan</button>
              <button type="button" className="logout" onClick={onSignOut}><LogOut size={16}/> Keluar</button>
            </div>}
          </div>
        </header>

        <div className="pos-content">
          {notice && (
            <div className={`pos-notice ${notice.kind}`} role="status">
              {notice.kind === "success" ? <Check size={17} /> : <AlertTriangle size={17} />}
              <span>{notice.message}</span>
              <button aria-label="Tutup notifikasi" onClick={() => setNotice(null)}>
                <X size={16} />
              </button>
            </div>
          )}

          {!branches.length && !loading ? (
            <EmptyState
              icon={<Store size={26} />}
              title="Belum ada cabang aktif"
              description="Aktifkan atau tambahkan cabang di pengaturan usaha untuk mulai menggunakan kasir."
            />
          ) : loading ? (
            <div className="pos-loading"><span className="pos-spinner" /> Memuat data dari Supabase…</div>
          ) : (
            <>
              {page === "dashboard" && dashboard && (
                <DashboardPage
                  dashboard={dashboard}
                  branchName={selectedBranch?.name ?? ""}
                  onNavigate={changePage}
                  onOpenSale={openSale}
                />
              )}
              {page === "dashboard" && !dashboard && notice?.kind !== "error" && (
                <EmptyState
                  icon={<BarChart3 size={26} />}
                  title="Ringkasan belum tersedia"
                  description="Belum ada data untuk ditampilkan pada cabang ini."
                />
              )}
              {page === "products" && (
                <ProductsPage
                  products={products}
                  categories={categories}
                  query={query}
                  setQuery={setQuery}
                  categoryFilter={categoryFilter}
                  setCategoryFilter={setCategoryFilter}
                  canManage={canManageProducts}
                  onAdd={() => {
                    setProductImage(null);
                    setProductDialog({ ...emptyDraft });
                  }}
                  onEdit={(product) => {
                    setProductImage(null);
                    setProductDialog({
                      id: product.id,
                      name: product.name,
                      sku: product.sku,
                      barcode: product.barcode ?? "",
                      category_id: product.category_id ?? "",
                      cost_price: String(product.cost_price),
                      selling_price: String(product.selling_price),
                      minimum_stock: String(product.minimum_stock),
                      description: product.description,
                      initial_stock: "0",
                    });
                  }}
                  onDelete={deleteProduct}
                  onStock={(product) => setStockProduct(product)}
                />
              )}
              {page === "categories" && (
                <CategoriesPage
                  categories={categories}
                  canManage={canManageProducts}
                  categoryName={categoryName}
                  setCategoryName={setCategoryName}
                  editingCategory={editingCategory}
                  setEditingCategory={setEditingCategory}
                  onSave={saveCategory}
                  onDelete={deleteCategory}
                />
              )}
              {page === "stock" && (
                <StockPage
                  products={products}
                  movements={movements}
                  canManage={canManageInventory}
                  onAdjust={(product) => setStockProduct(product)}
                />
              )}
              {page === "pos" && (
                <PosPage
                  products={visibleProducts}
                  categories={categories}
                  cart={cart}
                  query={query}
                  setQuery={setQuery}
                  categoryFilter={categoryFilter}
                  setCategoryFilter={setCategoryFilter}
                  discountEnabled={discountEnabled}
                  discount={discount}
                  setDiscount={setDiscount}
                  taxRate={taxRate}
                  setTaxRate={setTaxRate}
                  paymentMethod={paymentMethod}
                  setPaymentMethod={setPaymentMethod}
                  amountPaid={amountPaid}
                  setAmountPaid={setAmountPaid}
                  subtotal={cartSubtotal}
                  tax={cartTax}
                  total={cartTotal}
                  discountAmount={discountAmount}
                  busy={busy}
                  canManage={canManageSettings}
                  onAdd={addToCart}
                  onQuantity={updateCartQuantity}
                  onCheckout={checkout}
                  onSaveTaxRate={saveTaxRate}
                />
              )}
              {page === "transactions" && (
                <TransactionsPage
                  transactions={transactions}
                  query={query}
                  setQuery={setQuery}
                  paymentFilter={paymentFilter}
                  setPaymentFilter={setPaymentFilter}
                  startDate={startDate}
                  setStartDate={setStartDate}
                  endDate={endDate}
                  setEndDate={setEndDate}
                  onOpen={openSale}
                />
              )}
              {(
                ["attendance", "employees", "shifts", "expenses", "purchases", "returns", "reports", "settings", "audit"] as PageKey[]
              ).includes(page) && (
                <OperationsPage
                  page={page as OperationsPageKey}
                  supabase={supabase}
                  businessId={businessId}
                  branchId={branchId}
                  businessName={businessName}
                  can={can}
                  onChanged={reload}
                />
              )}
            </>
          )}
        </div>
      </main>

      {productDialog && (
        <Modal title={productDialog.id ? "Edit produk" : "Tambah produk"} onClose={() => setProductDialog(null)}>
          <ProductForm
            draft={productDialog}
            setDraft={setProductDialog}
            categories={categories}
            image={productImage}
            setImage={setProductImage}
            isEditing={Boolean(productDialog.id)}
            busy={busy}
            onSubmit={saveProduct}
          />
        </Modal>
      )}
      {stockProduct && (
        <Modal title={`Kelola stok · ${stockProduct.name}`} onClose={() => setStockProduct(null)}>
          <form className="pos-form" onSubmit={saveStock}>
            <label>
              Jenis perubahan
              <select value={stockType} onChange={(event) => setStockType(event.target.value as typeof stockType)}>
                <option value="in">Stok masuk</option>
                <option value="out">Stok keluar</option>
                <option value="adjustment">Penyesuaian ke jumlah aktual</option>
              </select>
            </label>
            <p className="pos-form-hint">
              Stok saat ini: <strong>{stockProduct.stock}</strong>
              {stockType === "adjustment" ? " · Masukkan jumlah stok aktual." : " · Masukkan jumlah unit."}
            </p>
            <label>
              {stockType === "adjustment" ? "Jumlah stok aktual" : "Jumlah"}
              <input
                type="number"
                min="0.001"
                step="0.001"
                value={stockQuantity}
                onChange={(event) => setStockQuantity(event.target.value)}
                required
              />
            </label>
            <label>
              Alasan perubahan
              <input
                value={stockReason}
                onChange={(event) => setStockReason(event.target.value)}
                maxLength={500}
                required
                placeholder="Contoh: stok opname / barang rusak"
              />
            </label>
            <button className="pos-primary-button" disabled={busy}>
              {busy ? "Menyimpan…" : "Simpan perubahan stok"}
            </button>
          </form>
        </Modal>
      )}
      {selectedSale && (
        <Modal title={`Transaksi ${selectedSale.sale_number}`} onClose={() => setSelectedSale(null)}>
          <SaleDetail
            sale={selectedSale}
            items={saleItems}
            receiptSettings={receiptSettings}
            onPrint={() => {
              document.body.classList.add("pos-print-receipt");
              const cleanUp = () => document.body.classList.remove("pos-print-receipt");
              window.addEventListener("afterprint", cleanUp, { once: true });
              window.print();
              window.setTimeout(cleanUp, 3000);
            }}
          />
        </Modal>
      )}
    </div>
  );
}

function EmptyState({
  icon,
  title,
  description,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
}) {
  return (
    <div className="pos-empty">
      <span>{icon}</span>
      <h2>{title}</h2>
      <p>{description}</p>
    </div>
  );
}

function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      className="pos-modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className="pos-modal" role="dialog" aria-modal="true" aria-label={title}>
        <header>
          <h2>{title}</h2>
          <button className="pos-icon-button" onClick={onClose} aria-label="Tutup">
            <X size={19} />
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}

function ProductForm({
  draft,
  setDraft,
  categories,
  image,
  setImage,
  isEditing,
  busy,
  onSubmit,
}: {
  draft: ProductDraft;
  setDraft: (draft: ProductDraft | null) => void;
  categories: PosCategory[];
  image: File | null;
  setImage: (file: File | null) => void;
  isEditing: boolean;
  busy: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  function update<K extends keyof ProductDraft>(key: K, value: ProductDraft[K]) {
    setDraft({ ...draft, [key]: value });
  }

  return (
    <form className="pos-form" onSubmit={onSubmit}>
      <div className="pos-form-grid">
        <label>
          Nama produk
          <input value={draft.name} onChange={(event) => update("name", event.target.value)} maxLength={160} required />
        </label>
        <label>
          SKU
          <input value={draft.sku} onChange={(event) => update("sku", event.target.value)} maxLength={80} required />
        </label>
        <label>
          Barcode
          <input value={draft.barcode} onChange={(event) => update("barcode", event.target.value)} maxLength={120} />
        </label>
        <label>
          Kategori
          <select value={draft.category_id} onChange={(event) => update("category_id", event.target.value)}>
            <option value="">Tanpa kategori</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>{category.name}</option>
            ))}
          </select>
        </label>
        <label>
          Harga modal (HPP)
          <input type="number" min="0" step="0.01" value={draft.cost_price} onChange={(event) => update("cost_price", event.target.value)} required />
        </label>
        <label>
          Harga jual
          <input type="number" min="0" step="0.01" value={draft.selling_price} onChange={(event) => update("selling_price", event.target.value)} required />
        </label>
        <label>
          Stok minimum
          <input type="number" min="0" step="0.001" value={draft.minimum_stock} onChange={(event) => update("minimum_stock", event.target.value)} required />
        </label>
        {!isEditing && (
          <label>
            Stok awal
            <input type="number" min="0" step="0.001" value={draft.initial_stock} onChange={(event) => update("initial_stock", event.target.value)} required />
          </label>
        )}
      </div>
      <label>
        Deskripsi
        <textarea value={draft.description} onChange={(event) => update("description", event.target.value)} rows={3} />
      </label>
      <label>
        Foto produk
        <input type="file" accept="image/*" onChange={(event) => setImage(event.target.files?.[0] ?? null)} />
        <small className="pos-form-hint">{image ? image.name : "JPG, PNG, atau format gambar lain · Maksimal 5 MB"}</small>
      </label>
      <button className="pos-primary-button" disabled={busy}>
        {busy ? "Menyimpan…" : isEditing ? "Simpan perubahan" : "Tambah produk"}
      </button>
    </form>
  );
}

function DashboardPage({
  dashboard,
  branchName,
  onNavigate,
  onOpenSale,
}: {
  dashboard: PosDashboard;
  branchName: string;
  onNavigate: (page: PageKey) => void;
  onOpenSale: (sale: PosSale) => void;
}) {
  const dashboardRoot = useRef<HTMLDivElement>(null);
  const metrics = [
    { label: "Penjualan hari ini", count: Number(dashboard.summary.today_sales) || 0, kind: "currency", value: money(dashboard.summary.today_sales), icon: CreditCard, tone: "blue" },
    { label: "Transaksi hari ini", count: dashboard.summary.today_transactions, kind: "number", value: dashboard.summary.today_transactions.toLocaleString("id-ID"), icon: FileText, tone: "violet" },
    { label: "Produk aktif", count: dashboard.summary.product_count, kind: "number", value: dashboard.summary.product_count.toLocaleString("id-ID"), icon: Package, tone: "green" },
    { label: "Stok menipis", count: dashboard.summary.low_stock_count, kind: "number", value: dashboard.summary.low_stock_count.toLocaleString("id-ID"), icon: AlertTriangle, tone: "orange" },
  ];

  useEffect(() => {
    const root = dashboardRoot.current;
    if (!root) return;
    gsap.registerPlugin(ScrollTrigger);
    const scope = root.closest(".pos-app") ?? root;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const hoverCleanups: Array<() => void> = [];
    const ctx = gsap.context(() => {
      // Master timeline: sidebar, topbar, KPI cards, then dashboard headings.
      const navItems = gsap.utils.toArray<HTMLElement>(".pos-nav-item");
      const topbarItems = gsap.utils.toArray<HTMLElement>(".pos-page-title, .pos-branch-select, .pos-theme-toggle, .pos-profile-trigger");
      const cards = gsap.utils.toArray<HTMLElement>(".pos-metric-card");
      const headings = gsap.utils.toArray<HTMLElement>(".pos-welcome, .pos-tech-callouts, .pos-revenue-strip");
      if (reduced) {
        gsap.set([...navItems, ...topbarItems, ...cards, ...headings], { clearProps: "all" });
      } else {
        const intro = gsap.timeline({ defaults: { ease: "power2.out" } });
        intro.from(navItems, { x: -14, autoAlpha: 0, duration: .32, stagger: .04 }, 0)
          .from(topbarItems, { y: -10, autoAlpha: 0, duration: .35, stagger: .055 }, .08)
          .from(cards, { y: 22, scale: .96, autoAlpha: 0, duration: .48, stagger: .1 }, .2)
          .from(headings, { y: 12, autoAlpha: 0, duration: .38, stagger: .07 }, .3);

        // Count actual Supabase values while preserving Indonesian formatting.
        scope.querySelectorAll<HTMLElement>("[data-count-value]").forEach((node) => {
          const target = Number(node.dataset.countValue || 0);
          const counter = { value: 0 };
          gsap.to(counter, {
            value: target, duration: 1.2, delay: .35, ease: "power2.out", snap: { value: 1 },
            onUpdate: () => {
              node.textContent = node.dataset.countKind === "currency"
                ? money(Math.round(counter.value))
                : Math.round(counter.value).toLocaleString("id-ID");
            },
          });
        });
      }

      // Scroll reveals: chart panels, mobile workflow, products and transaction rows.
      if (!reduced) {
        gsap.utils.toArray<HTMLElement>(".pos-chart-panel, .pos-mobile-work, .pos-dashboard-bottom .pos-panel").forEach((section) => {
          gsap.from(section, { y: 20, autoAlpha: 0, duration: .55, ease: "power2.out", scrollTrigger: { trigger: section, start: "top 92%", once: true } });
        });
        gsap.from(".pos-top-products li", { x: 16, autoAlpha: 0, duration: .38, stagger: .07, ease: "power2.out", scrollTrigger: { trigger: ".pos-top-products", start: "top 92%", once: true } });
        gsap.from(".pos-dashboard-bottom tbody tr", { y: 10, autoAlpha: 0, duration: .32, stagger: .035, ease: "power2.out", scrollTrigger: { trigger: ".pos-dashboard-bottom tbody", start: "top 92%", once: true } });
        gsap.from(".pos-chart-track i", { scaleY: 0, transformOrigin: "50% 100%", duration: .9, stagger: .075, ease: "power2.out", scrollTrigger: { trigger: ".pos-chart-grid", start: "top 90%", once: true } });
      }

      // Hover micro-interactions animate transforms only.
      if (!reduced) {
        scope.querySelectorAll<HTMLElement>(".pos-metric-card, .pos-primary-button, .pos-secondary-button, .pos-nav-item, .pos-top-products li, .pos-table tbody tr").forEach((node) => {
          const lift = gsap.quickTo(node, "y", { duration: .22, ease: "power2.out" });
          const enter = () => lift(node.matches(".pos-metric-card") ? -4 : node.matches(".pos-top-products li") ? -2 : 0);
          const leave = () => lift(0);
          node.addEventListener("pointerenter", enter);
          node.addEventListener("pointerleave", leave);
          hoverCleanups.push(() => { node.removeEventListener("pointerenter", enter); node.removeEventListener("pointerleave", leave); });
        });
      }
    }, scope);
    return () => { hoverCleanups.forEach((cleanup) => cleanup()); ctx.revert(); };
  }, [dashboard]);

  return (
    <div className="pos-page-stack pos-dashboard-root" ref={dashboardRoot}>
      <div className="pos-welcome">
        <div>
          <p>Ringkasan operasional · {branchName}</p>
          <h2>Selamat datang kembali</h2>
        </div>
        <button className="pos-secondary-button" onClick={() => onNavigate("pos")}>
          <ShoppingCart size={17} /> Buka kasir
        </button>
      </div>
      <div className="pos-tech-callouts" aria-label="Teknologi Ruang Kasir">
        <span><i /> GSAP ScrollTrigger</span>
        <span><i /> Supabase realtime</span>
        <span><i /> Thermal 58/80 mm</span>
      </div>
      <div className="pos-metrics-grid">
        {metrics.map(({ label, value, count, kind, icon: Icon, tone }) => (
          <article className="pos-metric-card" key={label}>
            <span className={`pos-metric-icon ${tone}`}><Icon size={19} /></span>
            <small>{label}</small>
            <strong className="pos-kpi-value" data-count-value={count} data-count-kind={kind}>{value}</strong>
          </article>
        ))}
      </div>
      <div className="pos-revenue-strip">
        <span><BarChart3 size={18} /> Total pendapatan tercatat</span>
        <strong>{money(dashboard.summary.total_revenue)}</strong>
      </div>
      <div className="pos-chart-grid">
        <SalesChart title="Penjualan harian" subtitle="7 hari terakhir" data={dashboard.daily_sales} />
        <SalesChart title="Penjualan bulanan" subtitle="12 bulan terakhir" data={dashboard.monthly_sales} />
      </div>
      <MobileWorkSection dashboard={dashboard} onNavigate={onNavigate} />
      <div className="pos-dashboard-bottom">
        <section className="pos-panel">
          <PanelHeading title="Transaksi terbaru" action="Lihat semua" onAction={() => onNavigate("transactions")} />
          {dashboard.recent_transactions.length ? (
            <div className="pos-table-wrap">
              <table className="pos-table">
                <thead><tr><th>Transaksi</th><th>Waktu</th><th>Metode</th><th>Total</th></tr></thead>
                <tbody>
                  {dashboard.recent_transactions.map((sale) => (
                    <tr key={sale.id} onClick={() => onOpenSale(sale)}>
                      <td><button className="pos-table-link">{sale.sale_number}</button></td>
                      <td>{formatDateTime(sale.created_at)}</td>
                      <td>{paymentMethodLabel(sale.payment_method)}</td>
                      <td className="numeric">{money(sale.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="pos-empty-inline">Belum ada transaksi di cabang ini.</p>}
        </section>
        <section className="pos-panel">
          <PanelHeading title="Produk terlaris" />
          {dashboard.top_products.length ? (
            <ol className="pos-top-products">
              {dashboard.top_products.map((product, index) => (
                <li key={`${product.product_name}-${index}`}>
                  <span className="pos-rank">{index + 1}</span>
                  <span className="pos-top-name">{product.product_name}<small>{product.quantity_sold} terjual</small></span>
                  <strong>{money(product.revenue)}</strong>
                </li>
              ))}
            </ol>
          ) : <p className="pos-empty-inline">Produk terlaris akan muncul setelah ada transaksi.</p>}
          <button className="pos-text-button" onClick={() => onNavigate("stock")}>
            Periksa stok menipis <ArrowLeftRight size={15} />
          </button>
        </section>
      </div>
    </div>
  );
}

function MobileWorkSection({ dashboard, onNavigate }: { dashboard: PosDashboard; onNavigate: (page: PageKey) => void }) {
  return (
    <section className="pos-mobile-work">
      <div className="pos-mobile-work-heading">
        <div><span>RUANG KASIR · MOBILE</span><h3>Operasional dalam genggaman</h3><p>Tampilan ringkas untuk alur kerja yang sama di perangkat HP.</p></div>
      </div>
      <div className="pos-mobile-frames">
        <button type="button" className="pos-mobile-frame-card" onClick={() => onNavigate("pos")}>
          <div className="pos-phone"><div className="pos-phone-camera" /><div className="pos-phone-screen">
            <div className="pos-phone-top"><b>ruangkasir</b><span>POS</span></div>
            <small>PENJUALAN HARI INI</small><strong className="pos-phone-total">{money(dashboard.summary.today_sales)}</strong>
            <div className="pos-phone-mini-stats"><span><b>{dashboard.summary.today_transactions}</b>Transaksi</span><span><b>{dashboard.summary.product_count}</b>Produk</span></div>
            <div className="pos-phone-action">Buka kasir <ShoppingCart size={12}/></div>
          </div></div>
          <span className="pos-mobile-frame-caption"><b>01 · POS mobile</b><small>Produk, keranjang, diskon, pajak, pembayaran.</small></span>
        </button>
        <button type="button" className="pos-mobile-frame-card" onClick={() => onNavigate("attendance")}>
          <div className="pos-phone"><div className="pos-phone-camera" /><div className="pos-phone-screen">
            <div className="pos-phone-top"><b>ruangkasir</b><span>ABSENSI</span></div>
            <div className="pos-phone-selfie"><UserRound size={25}/><span>Foto selfie</span></div>
            <div className="pos-phone-location"><MapPin size={11}/> Lokasi GPS</div>
            <div className="pos-phone-action">Absen masuk <ArrowLeftRight size={12}/></div>
            <div className="pos-phone-leave"><CalendarDays size={12}/> Form izin & cuti</div>
          </div></div>
          <span className="pos-mobile-frame-caption"><b>02 · Absensi & izin</b><small>Selfie, GPS, catatan, dan pengajuan cuti.</small></span>
        </button>
        <button type="button" className="pos-mobile-frame-card" onClick={() => onNavigate("shifts")}>
          <div className="pos-phone"><div className="pos-phone-camera" /><div className="pos-phone-screen">
            <div className="pos-phone-top"><b>ruangkasir</b><span>SHIFT</span></div>
            <small>OPERASIONAL KASIR</small>
            <div className="pos-phone-shift-row"><Wallet size={13}/><span>Modal awal</span><b>••••••</b></div>
            <div className="pos-phone-shift-row"><ArrowLeftRight size={13}/><span>Mutasi kas</span><b>Kelola</b></div>
            <div className="pos-phone-action">Buka / tutup shift <Check size={12}/></div>
          </div></div>
          <span className="pos-mobile-frame-caption"><b>03 · Shift kasir</b><small>Modal awal, kas masuk/keluar, tutup shift.</small></span>
        </button>
      </div>
    </section>
  );
}

function PanelHeading({
  title,
  action,
  onAction,
}: {
  title: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <div className="pos-panel-heading">
      <h3>{title}</h3>
      {action && <button className="pos-text-button" onClick={onAction}>{action}</button>}
    </div>
  );
}

function SalesChart({
  title,
  subtitle,
  data,
}: {
  title: string;
  subtitle: string;
  data: { label: string; total: number }[];
}) {
  const max = Math.max(...data.map((item) => Number(item.total)), 1);
  return (
    <section className="pos-panel pos-chart-panel">
      <div className="pos-panel-heading">
        <div><h3>{title}</h3><small>{subtitle}</small></div>
      </div>
      {data.some((item) => Number(item.total) > 0) ? (
        <div className="pos-chart" role="img" aria-label={`${title}: ${data.map((item) => `${item.label} ${money(item.total)}`).join(", ")}`}>
          {data.map((item, index) => (
            <div className="pos-chart-column" key={`${item.label}-${index}`}>
              <span className="pos-chart-value">{Number(item.total) > 0 ? money(item.total) : ""}</span>
              <div className="pos-chart-track">
                <i style={{ height: `${Math.max(Number(item.total) / max * 100, item.total ? 4 : 0)}%` }} />
              </div>
              <small>{item.label}</small>
            </div>
          ))}
        </div>
      ) : <p className="pos-empty-inline">Belum ada penjualan pada periode ini.</p>}
    </section>
  );
}

function ProductsPage({
  products,
  categories,
  query,
  setQuery,
  categoryFilter,
  setCategoryFilter,
  canManage,
  onAdd,
  onEdit,
  onDelete,
  onStock,
}: {
  products: PosProduct[];
  categories: PosCategory[];
  query: string;
  setQuery: (value: string) => void;
  categoryFilter: string;
  setCategoryFilter: (value: string) => void;
  canManage: boolean;
  onAdd: () => void;
  onEdit: (product: PosProduct) => void;
  onDelete: (product: PosProduct) => void;
  onStock: (product: PosProduct) => void;
}) {
  const visible = products.filter((product) => {
    const term = query.toLowerCase().trim();
    return product.is_active &&
      (!categoryFilter || product.category_id === categoryFilter) &&
      (!term || [product.name, product.sku, product.barcode ?? ""].some((text) => text.toLowerCase().includes(term)));
  });
  return (
    <div className="pos-page-stack">
      <div className="pos-toolbar">
        <label className="pos-search">
          <Search size={17} />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Cari nama, SKU, barcode…" />
        </label>
        <select className="pos-filter" value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}>
          <option value="">Semua kategori</option>
          {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
        </select>
        {canManage && <button className="pos-primary-button compact" onClick={onAdd}><Plus size={17} /> Tambah produk</button>}
      </div>
      {visible.length ? (
        <div className="pos-product-grid">
          {visible.map((product) => (
            <article className="pos-product-card" key={product.id}>
              {product.image_url ? (
                // Signed Supabase image URLs expire; refresh through the normal data loader.
                // eslint-disable-next-line @next/next/no-img-element
                <img src={product.image_url} alt="" />
              ) : <div className="pos-product-image-placeholder"><Package size={25} /></div>}
              <div className="pos-product-card-body">
                <span className="pos-category-caption">{product.category_name ?? "Tanpa kategori"}</span>
                <h3>{product.name}</h3>
                <small>SKU {product.sku}{product.barcode ? ` · ${product.barcode}` : ""}</small>
                <div className="pos-product-price">{money(product.selling_price)}</div>
                <div className={`pos-stock-caption${product.stock <= product.minimum_stock ? " low" : ""}`}>
                  Stok {product.stock} · Min. {product.minimum_stock}
                </div>
                {canManage && (
                  <div className="pos-card-actions">
                    <button onClick={() => onStock(product)}>Atur stok</button>
                    <button onClick={() => onEdit(product)} aria-label={`Edit ${product.name}`}>Edit</button>
                    <button className="danger" onClick={() => onDelete(product)} aria-label={`Hapus ${product.name}`}><Trash2 size={15} /></button>
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<Package size={26} />}
          title={products.length ? "Produk tidak ditemukan" : "Belum ada produk"}
          description={products.length ? "Ubah pencarian atau filter kategori." : "Tambahkan produk untuk mulai mengelola katalog toko."}
        />
      )}
    </div>
  );
}

function CategoriesPage({
  categories,
  canManage,
  categoryName,
  setCategoryName,
  editingCategory,
  setEditingCategory,
  onSave,
  onDelete,
}: {
  categories: PosCategory[];
  canManage: boolean;
  categoryName: string;
  setCategoryName: (value: string) => void;
  editingCategory: PosCategory | null;
  setEditingCategory: (value: PosCategory | null) => void;
  onSave: (event: FormEvent<HTMLFormElement>) => void;
  onDelete: (category: PosCategory) => void;
}) {
  return (
    <div className="pos-page-stack">
      {canManage && (
        <form className="pos-inline-form" onSubmit={onSave}>
          <label>
            {editingCategory ? "Edit nama kategori" : "Nama kategori"}
            <input value={categoryName} onChange={(event) => setCategoryName(event.target.value)} maxLength={80} required placeholder="Contoh: Aksesori" />
          </label>
          <button className="pos-primary-button compact">{editingCategory ? "Simpan" : "Tambah kategori"}</button>
          {editingCategory && <button className="pos-secondary-button" type="button" onClick={() => { setEditingCategory(null); setCategoryName(""); }}>Batal</button>}
        </form>
      )}
      <section className="pos-panel">
        <PanelHeading title="Daftar kategori" />
        {categories.length ? (
          <div className="pos-category-list">
            {categories.map((category) => (
              <div className="pos-category-row" key={category.id}>
                <div className="pos-category-icon"><Boxes size={18} /></div>
                <div className="pos-category-name"><strong>{category.name}</strong><small>{category.product_count} produk</small></div>
                {canManage && (
                  <>
                    <button className="pos-secondary-button compact" onClick={() => { setEditingCategory(category); setCategoryName(category.name); }}>Edit</button>
                    <button className="pos-icon-button danger" onClick={() => onDelete(category)} disabled={category.product_count > 0} title={category.product_count > 0 ? "Kategori masih digunakan produk" : "Hapus kategori"}><Trash2 size={16} /></button>
                  </>
                )}
              </div>
            ))}
          </div>
        ) : <p className="pos-empty-inline">Belum ada kategori.</p>}
      </section>
    </div>
  );
}

function StockPage({
  products,
  movements,
  canManage,
  onAdjust,
}: {
  products: PosProduct[];
  movements: StockMovement[];
  canManage: boolean;
  onAdjust: (product: PosProduct) => void;
}) {
  const lowStock = products.filter((product) => product.is_active && product.stock <= product.minimum_stock);
  return (
    <div className="pos-page-stack">
      {lowStock.length > 0 && (
        <div className="pos-warning-banner"><AlertTriangle size={19} /><span><strong>{lowStock.length} produk perlu diperiksa.</strong> Stok berada pada atau di bawah batas minimum.</span></div>
      )}
      <section className="pos-panel">
        <PanelHeading title="Stok per produk" />
        {products.filter((product) => product.is_active).length ? (
          <div className="pos-table-wrap">
            <table className="pos-table">
              <thead><tr><th>Produk</th><th>SKU</th><th>Stok</th><th>Minimum</th><th>Status</th>{canManage && <th />}</tr></thead>
              <tbody>
                {products.filter((product) => product.is_active).map((product) => (
                  <tr key={product.id}>
                    <td>{product.name}</td><td>{product.sku}</td><td>{product.stock}</td><td>{product.minimum_stock}</td>
                    <td><span className={`pos-stock-pill${product.stock <= product.minimum_stock ? " low" : ""}`}>{product.stock <= product.minimum_stock ? "Menipis" : "Aman"}</span></td>
                    {canManage && <td><button className="pos-secondary-button compact" onClick={() => onAdjust(product)}>Ubah stok</button></td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="pos-empty-inline">Belum ada produk untuk dikelola.</p>}
      </section>
      <section className="pos-panel">
        <PanelHeading title="Riwayat perubahan stok" />
        {movements.length ? (
          <div className="pos-table-wrap">
            <table className="pos-table">
              <thead><tr><th>Waktu</th><th>Produk</th><th>Jenis</th><th>Perubahan</th><th>Alasan</th><th>Pengguna</th></tr></thead>
              <tbody>
                {movements.map((movement) => {
                  const product = products.find((item) => item.id === movement.product_id);
                  return <tr key={movement.id}>
                    <td>{formatDateTime(movement.created_at)}</td>
                    <td>{product?.name ?? "Produk dihapus"}</td>
                    <td>{movement.movement_type}</td>
                    <td className={movement.quantity_delta < 0 ? "negative" : "positive"}>{movement.quantity_delta > 0 ? "+" : ""}{movement.quantity_delta}</td>
                    <td>{movement.reason}</td><td>{movement.changed_by.slice(0, 8)}</td>
                  </tr>;
                })}
              </tbody>
            </table>
          </div>
        ) : <p className="pos-empty-inline">Riwayat mutasi akan muncul setelah stok berubah.</p>}
      </section>
    </div>
  );
}

function PosPage({
  products,
  categories,
  cart,
  discountEnabled,
  query,
  setQuery,
  categoryFilter,
  setCategoryFilter,
  discount,
  setDiscount,
  taxRate,
  setTaxRate,
  paymentMethod,
  setPaymentMethod,
  amountPaid,
  setAmountPaid,
  subtotal,
  tax,
  total,
  discountAmount,
  busy,
  canManage,
  onAdd,
  onQuantity,
  onCheckout,
  onSaveTaxRate,
}: {
  products: PosProduct[];
  categories: PosCategory[];
  cart: CartLine[];
  discountEnabled: boolean;
  query: string;
  setQuery: (value: string) => void;
  categoryFilter: string;
  setCategoryFilter: (value: string) => void;
  discount: string;
  setDiscount: (value: string) => void;
  taxRate: string;
  setTaxRate: (value: string) => void;
  paymentMethod: "cash" | "transfer" | "qris" | "other";
  setPaymentMethod: (value: "cash" | "transfer" | "qris" | "other") => void;
  amountPaid: string;
  setAmountPaid: (value: string) => void;
  subtotal: number;
  tax: number;
  total: number;
  discountAmount: number;
  busy: boolean;
  canManage: boolean;
  onAdd: (product: PosProduct) => void;
  onQuantity: (productId: string, quantity: number) => void;
  onCheckout: () => void;
  onSaveTaxRate: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const [searchText, setSearchText] = useState(query);
  const [category, setCategory] = useState(categoryFilter);
  useEffect(() => { setSearchText(query); }, [query]);
  useEffect(() => { setCategory(categoryFilter); }, [categoryFilter]);

  const filtered = products.filter((product) => {
    const term = searchText.toLowerCase().trim();
    return (!category || product.category_id === category) &&
      (!term || [product.name, product.sku, product.barcode ?? ""].some((value) => value.toLowerCase().includes(term)));
  });
  return (
    <div className="pos-checkout-layout">
      <section className="pos-catalog">
        <div className="pos-toolbar">
          <label className="pos-search"><Search size={17} /><input value={searchText} onChange={(event) => { setSearchText(event.target.value); setQuery(event.target.value); }} placeholder="Cari produk atau scan barcode…" /></label>
          <select className="pos-filter" value={category} onChange={(event) => { setCategory(event.target.value); setCategoryFilter(event.target.value); }}>
            <option value="">Semua kategori</option>
            {categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </div>
        {filtered.length ? (
          <div className="pos-catalog-grid">
            {filtered.map((product) => (
              <button className="pos-catalog-card" key={product.id} onClick={() => onAdd(product)} disabled={product.stock <= 0}>
                {product.image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={product.image_url} alt="" />
                ) : <span className="pos-product-image-placeholder"><Package size={22} /></span>}
                <strong>{product.name}</strong><small>{product.sku}</small>
                <span>{money(product.selling_price)}</span>
                <small className={product.stock <= product.minimum_stock ? "low-text" : ""}>Stok {product.stock}</small>
              </button>
            ))}
          </div>
        ) : <EmptyState icon={<Package size={24} />} title="Produk tidak ditemukan" description="Coba ubah kata kunci atau filter." />}
      </section>
      <div className="pos-cart-panel">
        <div className="pos-cart-heading"><h2><ShoppingCart size={19} /> Keranjang</h2><span>{cart.length} item</span></div>
        <div className="pos-cart-lines">
          {cart.length ? cart.map(({ product, quantity }) => (
            <div className="pos-cart-line" key={product.id}>
              <div className="pos-cart-product"><strong>{product.name}</strong><small>{money(product.selling_price)} / unit</small></div>
              <div className="pos-quantity-control">
                <button type="button" onClick={() => onQuantity(product.id, quantity - 1)} aria-label="Kurangi jumlah"><Minus size={13} /></button>
                <span>{quantity}</span>
                <button type="button" onClick={() => onQuantity(product.id, quantity + 1)} disabled={quantity >= product.stock} aria-label="Tambah jumlah"><Plus size={13} /></button>
              </div>
              <strong className="pos-cart-line-total">{money(product.selling_price * quantity)}</strong>
            </div>
          )) : <p className="pos-cart-empty">Pilih produk untuk memulai transaksi.</p>}
        </div>
        <div className="pos-cart-fields">
          <label>Diskon (Rp)<input type="number" min="0" max={subtotal} step="1" value={discountEnabled ? discount : "0"} onChange={(event) => setDiscount(event.target.value)} disabled={!discountEnabled} /></label>
          <div className="pos-tax-row">
            <span>Pajak</span>
            {canManage ? (
              <form className="pos-tax-form" onSubmit={onSaveTaxRate}>
                <input aria-label="Tarif pajak persen" type="number" min="0" max="100" step="0.001" value={taxRate} onChange={(event) => setTaxRate(event.target.value)} />
                <span>%</span>
                <button type="submit">Simpan</button>
              </form>
            ) : <span>{taxRate}%</span>}
          </div>
        </div>
        <div className="pos-cart-totals">
          <div><span>Subtotal</span><strong>{money(subtotal)}</strong></div>
          <div><span>Diskon</span><strong>− {money(discountAmount)}</strong></div>
          <div><span>Pajak</span><strong>{money(tax)}</strong></div>
          <div className="grand-total"><span>Total</span><strong>{money(total)}</strong></div>
        </div>
        <label className="pos-payment-select">Metode pembayaran
          <select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value as typeof paymentMethod)}>
            <option value="cash">Tunai</option><option value="transfer">Transfer</option><option value="qris">QRIS</option><option value="other">Lainnya</option>
          </select>
        </label>
        <label className="pos-payment-select">Uang diterima
          <input type="number" min={total} step="1" value={paymentMethod === "cash" ? amountPaid : total} onChange={(event) => setAmountPaid(event.target.value)} disabled={paymentMethod !== "cash"} required />
        </label>
        {paymentMethod === "cash" && <div className="pos-change">Kembalian <strong>{money(Math.max(0, (Number(amountPaid) || 0) - total))}</strong></div>}
        <button type="button" className="pos-primary-button pos-pay-button" onClick={onCheckout} disabled={busy || cart.length === 0 || !cart.every((line) => line.quantity <= line.product.stock)}>
          {busy ? "Menyimpan transaksi…" : `Bayar ${money(total)}`}
        </button>
        </div>
    </div>
  );
}

function TransactionsPage({
  transactions,
  query,
  setQuery,
  paymentFilter,
  setPaymentFilter,
  startDate,
  setStartDate,
  endDate,
  setEndDate,
  onOpen,
}: {
  transactions: PosSale[];
  query: string;
  setQuery: (value: string) => void;
  paymentFilter: PaymentFilter;
  setPaymentFilter: (value: PaymentFilter) => void;
  startDate: string;
  setStartDate: (value: string) => void;
  endDate: string;
  setEndDate: (value: string) => void;
  onOpen: (sale: PosSale) => void;
}) {
  return (
    <div className="pos-page-stack">
      <div className="pos-toolbar pos-transaction-filters">
        <label className="pos-search"><Search size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Cari nomor transaksi…" /></label>
        <select className="pos-filter" value={paymentFilter} onChange={(event) => setPaymentFilter(parsePaymentFilter(event.target.value))}>
          <option value="">Semua metode</option><option value="cash">Tunai</option><option value="transfer">Transfer</option><option value="qris">QRIS</option><option value="other">Lainnya</option>
        </select>
        <label className="pos-date-filter">Dari<input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} /></label>
        <label className="pos-date-filter">Sampai<input type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} /></label>
      </div>
      <section className="pos-panel">
        <PanelHeading title="Riwayat transaksi" />
        {transactions.length ? (
          <div className="pos-table-wrap">
            <table className="pos-table">
              <thead><tr><th>Nomor transaksi</th><th>Tanggal</th><th>Metode</th><th>Kasir</th><th>Total</th></tr></thead>
              <tbody>
                {transactions.map((sale) => (
                  <tr key={sale.id} onClick={() => onOpen(sale)}>
                    <td><button className="pos-table-link">{sale.sale_number}</button></td>
                    <td>{formatDateTime(sale.created_at)}</td><td>{paymentMethodLabel(sale.payment_method)}</td><td>{sale.cashier_email || sale.cashier_id.slice(0, 8)}</td><td className="numeric">{money(sale.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="pos-empty-inline">Tidak ada transaksi yang cocok dengan filter.</p>}
      </section>
    </div>
  );
}

function SaleDetail({
  sale,
  items,
  receiptSettings,
  onPrint,
}: {
  sale: PosSale;
  items: PosSaleItem[];
  receiptSettings: { storeName: string; address: string; phone: string; footer: string; width: number };
  onPrint: () => void;
}) {
  return (
    <div className="pos-sale-detail">
      <div className="pos-operation-actions pos-sale-actions">
        <button className="pos-secondary-button compact" onClick={onPrint}><Printer size={15} /> Cetak / cetak ulang struk</button>
      </div>
      <article className="pos-thermal-receipt" data-width={receiptSettings.width}>
        <header><strong>{receiptSettings.storeName}</strong>{receiptSettings.address && <span>{receiptSettings.address}</span>}{receiptSettings.phone && <span>{receiptSettings.phone}</span>}</header>
        <hr />
        <div className="pos-receipt-meta"><span>No. {sale.sale_number}</span><span>{formatDateTime(sale.created_at)}</span><span>{sale.cashier_email || sale.cashier_id}</span></div>
        <hr />
        {items.map((item) => <div className="pos-receipt-line" key={item.id}><span>{item.product_name}<small>{item.quantity} × {money(item.unit_price)}</small></span><strong>{money(item.line_total)}</strong></div>)}
        <hr />
        <div className="pos-receipt-total"><span>Subtotal</span><strong>{money(sale.subtotal ?? items.reduce((sum, item) => sum + item.line_total, 0))}</strong></div>
        <div className="pos-receipt-total"><span>Diskon</span><strong>− {money(sale.discount_amount)}</strong></div>
        <div className="pos-receipt-total"><span>Pajak ({sale.tax_rate ?? 0}%)</span><strong>{money(sale.tax_amount)}</strong></div>
        <div className="pos-receipt-total grand"><span>TOTAL</span><strong>{money(sale.total)}</strong></div>
        <div className="pos-receipt-total"><span>Pembayaran ({paymentMethodLabel(sale.payment_method)})</span><strong>{money(sale.amount_paid ?? sale.total)}</strong></div>
        <div className="pos-receipt-total"><span>Kembalian</span><strong>{money(sale.change_amount)}</strong></div>
        <hr />
        <footer>{receiptSettings.footer}</footer>
      </article>
      <div className="pos-sale-meta"><span>Waktu</span><strong>{formatDateTime(sale.created_at)}</strong><span>Kasir</span><strong>{sale.cashier_email || sale.cashier_id}</strong><span>Pembayaran</span><strong>{paymentMethodLabel(sale.payment_method)}</strong></div>
      <div className="pos-sale-lines">
        {items.length ? items.map((item) => (
          <div key={item.id}><span>{item.product_name}<small>{item.quantity} × {money(item.unit_price)}</small></span><strong>{money(item.line_total)}</strong></div>
        )) : <p>Memuat detail barang…</p>}
      </div>
      <div className="pos-sale-total"><span>Total transaksi</span><strong>{money(sale.total)}</strong></div>
      <div className="pos-sale-profit"><span>Keuntungan transaksi</span><strong>{money(sale.profit)}</strong></div>
    </div>
  );
}
