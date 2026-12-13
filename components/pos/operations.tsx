"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import {
  AlertTriangle,
  Download,
  Plus,
  Printer,
  RefreshCw,
  Save,
  ShieldCheck,
} from "lucide-react";
import type { createClient } from "@/lib/supabase/client";
import type { Json } from "@/lib/supabase/database.types";
import AttendancePage from "@/components/pos/attendance";
import {
  formatDateTime,
  formatRupiah,
  paymentMethodLabel,
  type PosEmployee,
  type PosFinancialReport,
  type PosProduct,
  type PosPurchase,
  type PosSale,
  type PosSaleItem,
  type PosShift,
  type PosSupplier,
} from "@/lib/supabase/pos-types";

type SupabaseClient = ReturnType<typeof createClient>;
export type OperationsPageKey =
  | "attendance"
  | "employees"
  | "shifts"
  | "expenses"
  | "purchases"
  | "returns"
  | "reports"
  | "settings"
  | "audit";
type Props = {
  page: OperationsPageKey;
  supabase: SupabaseClient;
  businessId: string;
  branchId: string;
  businessName: string;
  can: (permission: string) => boolean;
  onChanged: () => void;
};
type ExpenseCategory = { id: string; name: string };
type Expense = {
  id: string;
  category_id: string | null;
  amount: number;
  payment_method: PosSale["payment_method"];
  expense_date: string;
  description: string;
  receipt_path: string | null;
  created_at: string;
};
type ShiftSnapshot = { current: PosShift | null; history: PosShift[] };
type SaleReturnLine = PosSaleItem & { returned_quantity: number };
type PurchaseLine = {
  id: string;
  product_id: string;
  product_name: string;
  sku: string;
  quantity: number;
  returned_quantity: number;
  unit_cost: number;
};
type ReturnRecord = {
  id: string;
  return_number: string;
  reason: string;
  refund_amount: number;
  refund_method: PosSale["payment_method"];
  created_at: string;
  sale_id?: string;
  purchase_id?: string;
};
type AuditEntry = {
  id: string;
  actor_id: string | null;
  action: string;
  entity: string;
  entity_id: string | null;
  details: Json;
  created_at: string;
};
type StoreSettings = {
  store_name: string;
  logo_path: string;
  address: string;
  phone: string;
  currency: string;
  tax_rate: string;
  discount_enabled: boolean;
  receipt_width: "58" | "80";
  receipt_footer: string;
};
type PurchaseDraftLine = {
  product_id: string;
  quantity: string;
  unit_cost: string;
};

const PERMISSIONS = [
  ["manage_products", "Kelola produk"],
  ["manage_inventory", "Kelola stok"],
  ["checkout", "Proses transaksi"],
  ["view_transactions", "Lihat transaksi"],
  ["manage_shifts", "Kelola shift"],
  ["view_all_shifts", "Lihat semua shift"],
  ["manage_expenses", "Kelola pengeluaran"],
  ["manage_purchases", "Kelola pembelian"],
  ["process_returns", "Proses retur"],
  ["view_reports", "Lihat laporan"],
  ["manage_settings", "Kelola pengaturan"],
  ["view_audit_logs", "Lihat audit log"],
  ["manage_employees", "Kelola pegawai"],
  ["attendance_self", "Absensi pribadi"],
  ["manage_attendance", "Kelola absensi dan izin"],
] as const;

const PAYMENT_METHODS = ["cash", "transfer", "qris", "other"] as const;
const CASHIER_DEFAULTS = ["checkout", "view_transactions", "manage_shifts"];

function defaultPermissions(role: "admin" | "cashier") {
  return Object.fromEntries(PERMISSIONS.map(([key]) => [
    key,
    role === "admin" || key === "attendance_self" || CASHIER_DEFAULTS.includes(key),
  ]));
}

function money(value: number | string | null | undefined) {
  const parsed = Number(value ?? 0);
  return formatRupiah(Number.isFinite(parsed) ? parsed : 0);
}

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : "Terjadi kesalahan. Coba lagi.";
}

function localDate(value = new Date()) {
  const offset = value.getTimezoneOffset() * 60_000;
  return new Date(value.getTime() - offset).toISOString().slice(0, 10);
}

function exclusiveEndDate(value: string) {
  const date = new Date(`${value}T00:00:00`);
  date.setDate(date.getDate() + 1);
  return localDate(date);
}

function makeRequestId() {
  return crypto.randomUUID();
}

function csvCell(value: unknown) {
  return `"${String(value ?? "").replaceAll('"', '""')}"`;
}

function downloadCsv(filename: string, rows: unknown[][]) {
  const content = `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
  const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function parseArray<T>(data: Json | null): T[] {
  return Array.isArray(data) ? (data as unknown as T[]) : [];
}

function FormField({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return <label>{label}{children}</label>;
}

function Section({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="pos-panel pos-operation-section">
      <header className="pos-operation-heading">
        <div><h2>{title}</h2>{description && <p>{description}</p>}</div>
        {action}
      </header>
      {children}
    </section>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="pos-empty-inline">{children}</p>;
}

export default function OperationsPage({
  page,
  supabase,
  businessId,
  branchId,
  businessName,
  can,
  onChanged,
}: Props) {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const actionLock = useRef(false);

  const [employees, setEmployees] = useState<PosEmployee[]>([]);
  const [employeeEmail, setEmployeeEmail] = useState("");
  const [employeeRole, setEmployeeRole] = useState<"admin" | "cashier">("cashier");
  const [employeePermissions, setEmployeePermissions] = useState<Record<string, boolean>>(
    () => defaultPermissions("cashier")
  );
  const [editingEmployee, setEditingEmployee] = useState<PosEmployee | null>(null);

  const [shiftSnapshot, setShiftSnapshot] = useState<ShiftSnapshot>({ current: null, history: [] });
  const [openingCash, setOpeningCash] = useState("0");
  const [shiftNote, setShiftNote] = useState("");
  const [cashType, setCashType] = useState<"cash_in" | "cash_out">("cash_in");
  const [cashAmount, setCashAmount] = useState("");
  const [cashReason, setCashReason] = useState("");
  const [countedCash, setCountedCash] = useState("");

  const [expenseCategories, setExpenseCategories] = useState<ExpenseCategory[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [expenseCategoryName, setExpenseCategoryName] = useState("");
  const [editingExpenseCategoryId, setEditingExpenseCategoryId] = useState("");
  const [expenseCategoryId, setExpenseCategoryId] = useState("");
  const [expenseAmount, setExpenseAmount] = useState("");
  const [expenseMethod, setExpenseMethod] = useState<PosSale["payment_method"]>("cash");
  const [expenseDate, setExpenseDate] = useState(localDate());
  const [expenseDescription, setExpenseDescription] = useState("");
  const [expenseReceipt, setExpenseReceipt] = useState<File | null>(null);

  const [suppliers, setSuppliers] = useState<PosSupplier[]>([]);
  const [purchases, setPurchases] = useState<PosPurchase[]>([]);
  const [products, setProducts] = useState<PosProduct[]>([]);
  const [supplierDraft, setSupplierDraft] = useState<Partial<PosSupplier>>({});
  const [editingSupplierId, setEditingSupplierId] = useState("");
  const [purchaseSupplier, setPurchaseSupplier] = useState("");
  const [purchaseLines, setPurchaseLines] = useState<PurchaseDraftLine[]>([
    { product_id: "", quantity: "1", unit_cost: "" },
  ]);
  const [purchasePaidAmount, setPurchasePaidAmount] = useState("0");
  const [purchaseMethod, setPurchaseMethod] = useState<PosSale["payment_method"]>("transfer");
  const [purchaseNote, setPurchaseNote] = useState("");
  const [payPurchaseId, setPayPurchaseId] = useState("");
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState<PosSale["payment_method"]>("transfer");

  const [sales, setSales] = useState<PosSale[]>([]);
  const [saleReturns, setSaleReturns] = useState<ReturnRecord[]>([]);
  const [purchaseReturns, setPurchaseReturns] = useState<ReturnRecord[]>([]);
  const [returnSaleId, setReturnSaleId] = useState("");
  const [saleReturnLines, setSaleReturnLines] = useState<SaleReturnLine[]>([]);
  const [saleReturnQuantities, setSaleReturnQuantities] = useState<Record<string, string>>({});
  const [saleReturnReason, setSaleReturnReason] = useState("");
  const [saleRefundMethod, setSaleRefundMethod] = useState<PosSale["payment_method"]>("cash");
  const [saleRestock, setSaleRestock] = useState(true);
  const [returnPurchaseId, setReturnPurchaseId] = useState("");
  const [purchaseReturnLines, setPurchaseReturnLines] = useState<PurchaseLine[]>([]);
  const [purchaseReturnQuantities, setPurchaseReturnQuantities] = useState<Record<string, string>>({});
  const [purchaseReturnReason, setPurchaseReturnReason] = useState("");
  const [purchaseRefundMethod, setPurchaseRefundMethod] = useState<PosSale["payment_method"]>("other");

  const [report, setReport] = useState<PosFinancialReport | null>(null);
  const [reportStart, setReportStart] = useState(() => {
    const date = new Date();
    date.setDate(1);
    return localDate(date);
  });
  const [reportEnd, setReportEnd] = useState(localDate());

  const [settings, setSettings] = useState<StoreSettings>({
    store_name: businessName,
    logo_path: "",
    address: "",
    phone: "",
    currency: "IDR",
    tax_rate: "0",
    discount_enabled: true,
    receipt_width: "58",
    receipt_footer: "Terima kasih telah berbelanja",
  });
  const [storeLogo, setStoreLogo] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState("");
  const [auditLogs, setAuditLogs] = useState<AuditEntry[]>([]);
  const canManagePurchases = can("manage_purchases");

  const notifyChanged = useCallback(() => {
    onChanged();
    setReloadKey((key) => key + 1);
  }, [onChanged]);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError("");
      setNotice("");
      try {
        if (page === "employees") {
          const { data, error: resultError } = await supabase.rpc("pos_list_employees", {
            p_business_id: businessId,
          });
          if (resultError) throw resultError;
          if (active) setEmployees(parseArray<PosEmployee>(data));
        } else if (page === "shifts") {
          const { data, error: resultError } = await supabase.rpc("pos_shift_snapshot", {
            p_business_id: businessId,
            p_branch_id: branchId,
          });
          if (resultError) throw resultError;
          const snapshot = data as unknown as ShiftSnapshot;
          if (active) setShiftSnapshot({
            current: snapshot?.current ?? null,
            history: snapshot?.history ?? [],
          });
        } else if (page === "expenses") {
          const [categoryResult, expenseResult] = await Promise.all([
            supabase.from("expense_categories").select("id,name").eq("business_id", businessId).order("name"),
            supabase.from("expenses").select("id,category_id,amount,payment_method,expense_date,description,receipt_path,created_at").eq("business_id", businessId).eq("branch_id", branchId).order("expense_date", { ascending: false }).limit(100),
          ]);
          if (categoryResult.error) throw categoryResult.error;
          if (expenseResult.error) throw expenseResult.error;
          if (active) {
            setExpenseCategories((categoryResult.data ?? []) as ExpenseCategory[]);
            setExpenses((expenseResult.data ?? []) as Expense[]);
          }
        } else if (page === "purchases") {
          const [supplierResult, purchaseResult, productResult] = await Promise.all([
            supabase.from("suppliers").select("id,name,phone,email,address,notes,is_active").eq("business_id", businessId).order("name"),
            supabase.from("purchases").select("id,purchase_number,supplier_id,status,payment_status,subtotal,paid_amount,note,purchased_at").eq("business_id", businessId).eq("branch_id", branchId).order("purchased_at", { ascending: false }).limit(100),
            supabase.from("products").select("id,business_id,category_id,name,sku,barcode,cost_price,selling_price,minimum_stock,image_path,description,is_active").eq("business_id", businessId).eq("is_active", true).order("name"),
          ]);
          if (supplierResult.error) throw supplierResult.error;
          if (purchaseResult.error) throw purchaseResult.error;
          if (productResult.error) throw productResult.error;
          if (active) {
            setSuppliers((supplierResult.data ?? []) as PosSupplier[]);
            setPurchases((purchaseResult.data ?? []) as PosPurchase[]);
            setProducts((productResult.data ?? []) as PosProduct[]);
          }
        } else if (page === "returns") {
          const [saleResult, salesReturnResult] = await Promise.all([
            supabase.from("sales")
              .select("id,sale_number,total,profit,payment_method,created_at,cashier_id,cashier_email")
              .eq("business_id", businessId).eq("branch_id", branchId)
              .order("created_at", { ascending: false }).limit(100),
            supabase.from("sales_returns")
              .select("id,return_number,reason,refund_amount,refund_method,created_at,sale_id")
              .eq("business_id", businessId).eq("branch_id", branchId)
              .order("created_at", { ascending: false }).limit(100),
          ]);
          if (saleResult.error) throw saleResult.error;
          if (salesReturnResult.error) throw salesReturnResult.error;
          let purchaseRows: PosPurchase[] = [];
          let purchaseReturnRows: ReturnRecord[] = [];
          if (canManagePurchases) {
            const [purchaseResult, purchaseReturnResult] = await Promise.all([
              supabase.from("purchases")
                .select("id,purchase_number,supplier_id,status,payment_status,subtotal,paid_amount,note,purchased_at")
                .eq("business_id", businessId).eq("branch_id", branchId)
                .order("purchased_at", { ascending: false }).limit(100),
              supabase.from("purchase_returns")
                .select("id,return_number,reason,refund_amount,refund_method,created_at,purchase_id")
                .eq("business_id", businessId).eq("branch_id", branchId)
                .order("created_at", { ascending: false }).limit(100),
            ]);
            if (purchaseResult.error) throw purchaseResult.error;
            if (purchaseReturnResult.error) throw purchaseReturnResult.error;
            purchaseRows = (purchaseResult.data ?? []) as PosPurchase[];
            purchaseReturnRows = (purchaseReturnResult.data ?? []) as ReturnRecord[];
          }
          if (active) {
            setSales((saleResult.data ?? []) as PosSale[]);
            setPurchases(purchaseRows);
            setSaleReturns((salesReturnResult.data ?? []) as ReturnRecord[]);
            setPurchaseReturns(purchaseReturnRows);
          }
        } else if (page === "reports") {
          const { data, error: resultError } = await supabase.rpc("pos_financial_report", {
            p_business_id: businessId,
            p_branch_id: branchId,
            p_start_date: reportStart,
            p_end_date: exclusiveEndDate(reportEnd),
          });
          if (resultError) throw resultError;
          if (active) setReport(data as unknown as PosFinancialReport);
        } else if (page === "settings") {
          const [{ data: setting, error: settingError }, { data: business, error: businessError }] = await Promise.all([
            supabase.from("pos_settings").select("store_name,logo_path,address,phone,currency,tax_rate,discount_enabled,receipt_width,receipt_footer").eq("business_id", businessId).maybeSingle(),
            supabase.from("businesses").select("name").eq("id", businessId).single(),
          ]);
          if (settingError) throw settingError;
          if (businessError) throw businessError;
          let preview = "";
          if (setting?.logo_path) {
            const { data: signed, error: signedError } = await supabase.storage
              .from("ruang-kasir-documents")
              .createSignedUrl(setting.logo_path, 3600);
            if (signedError) throw signedError;
            preview = signed.signedUrl;
          }
          if (active) {
            setSettings({
              store_name: setting?.store_name || business.name || businessName,
              logo_path: setting?.logo_path ?? "",
              address: setting?.address ?? "",
              phone: setting?.phone ?? "",
              currency: setting?.currency ?? "IDR",
              tax_rate: String(setting?.tax_rate ?? 0),
              discount_enabled: setting?.discount_enabled ?? true,
              receipt_width: setting?.receipt_width === 80 ? "80" : "58",
              receipt_footer: setting?.receipt_footer ?? "",
            });
            setLogoPreview(preview);
          }
        } else if (page === "audit") {
          const { data, error: resultError } = await supabase.from("business_audit_logs")
            .select("id,actor_id,action,entity,entity_id,details,created_at")
            .eq("business_id", businessId)
            .order("created_at", { ascending: false })
            .limit(200);
          if (resultError) throw resultError;
          if (active) setAuditLogs((data ?? []) as AuditEntry[]);
        }
      } catch (caught) {
        if (active) {
          setError(messageOf(caught));
          if (page === "reports") setReport(null);
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    if (branchId || !["shifts", "expenses", "purchases", "returns", "reports"].includes(page)) {
      void load();
    } else {
      setLoading(false);
    }
    return () => { active = false; };
  }, [businessId, businessName, branchId, canManagePurchases, page, reportEnd, reportStart, reloadKey, supabase]);

  useEffect(() => {
    let active = true;
    async function loadSaleItems() {
      setSaleReturnLines([]);
      setSaleReturnQuantities({});
      if (!returnSaleId) return;
      const { data: itemRows, error: itemError } = await supabase.from("sale_items")
        .select("id,product_name,sku,quantity,unit_price,unit_cost,line_total,line_cost,line_profit")
        .eq("business_id", businessId)
        .eq("sale_id", returnSaleId)
        .order("created_at");
      if (itemError) { if (active) setError(itemError.message); return; }
      const ids = (itemRows ?? []).map((item) => item.id);
      const { data: returnRows, error: returnError } = ids.length
        ? await supabase.from("sales_return_items").select("sale_item_id,quantity").in("sale_item_id", ids)
        : { data: [], error: null };
      if (returnError) { if (active) setError(returnError.message); return; }
      if (active) {
        const already = new Map<string, number>();
        for (const row of returnRows ?? []) {
          already.set(row.sale_item_id, (already.get(row.sale_item_id) ?? 0) + Number(row.quantity));
        }
        setSaleReturnLines((itemRows ?? []).map((item) => ({
          ...(item as PosSaleItem),
          returned_quantity: already.get(item.id) ?? 0,
        })));
      }
    }
    void loadSaleItems();
    return () => { active = false; };
  }, [businessId, reloadKey, returnSaleId, supabase]);

  useEffect(() => {
    let active = true;
    async function loadPurchaseItems() {
      setPurchaseReturnLines([]);
      setPurchaseReturnQuantities({});
      if (!returnPurchaseId) return;
      const { data, error: resultError } = await supabase.from("purchase_items")
        .select("id,product_id,product_name,sku,quantity,returned_quantity,unit_cost")
        .eq("business_id", businessId)
        .eq("purchase_id", returnPurchaseId)
        .order("created_at");
      if (resultError) { if (active) setError(resultError.message); return; }
      if (active) setPurchaseReturnLines((data ?? []) as PurchaseLine[]);
    }
    void loadPurchaseItems();
    return () => { active = false; };
  }, [businessId, reloadKey, returnPurchaseId, supabase]);

  const purchaseTotal = useMemo(() => purchaseLines.reduce((total, line) => {
    return total + Math.max(0, Number(line.quantity) || 0) * Math.max(0, Number(line.unit_cost) || 0);
  }, 0), [purchaseLines]);
  const requiredPermission: Record<OperationsPageKey, string> = {
    attendance: "attendance_self",
    employees: "manage_employees",
    shifts: "manage_shifts",
    expenses: "manage_expenses",
    purchases: "manage_purchases",
    returns: "process_returns",
    reports: "view_reports",
    settings: "manage_settings",
    audit: "view_audit_logs",
  };
  const pageAllowed = can(requiredPermission[page]) ||
    (page === "attendance" && can("manage_attendance")) ||
    (page === "returns" && can("manage_purchases"));

  async function submit(
    event: FormEvent<HTMLFormElement>,
    action: () => Promise<void>,
    successMessage: string,
  ) {
    event.preventDefault();
    if (actionLock.current) return;
    actionLock.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
      setNotice(successMessage);
      notifyChanged();
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      actionLock.current = false;
      setBusy(false);
    }
  }

  async function saveEmployee(event: FormEvent<HTMLFormElement>) {
    await submit(event, async () => {
      if (!employeeEmail.trim() || !employeeEmail.includes("@")) {
        throw new Error("Masukkan email akun Supabase pegawai yang sudah terdaftar dan terkonfirmasi.");
      }
      const { error: resultError } = await supabase.rpc("pos_manage_employee", {
        p_business_id: businessId,
        p_email: employeeEmail.trim(),
        p_role: employeeRole,
        p_active: true,
        p_permissions: employeePermissions as Json,
      });
      if (resultError) throw resultError;
      setEmployeeEmail("");
      setEmployeePermissions(defaultPermissions("cashier"));
      setEditingEmployee(null);
    }, "Pegawai berhasil disimpan.");
  }

  async function deactivateEmployee(employee: PosEmployee) {
    if (!window.confirm(`Nonaktifkan akses ${employee.email}?`)) return;
    setBusy(true);
    setError("");
    const { error: resultError } = await supabase.rpc("pos_manage_employee", {
      p_business_id: businessId,
      p_email: employee.email,
      p_role: employee.role === "admin" ? "admin" : "cashier",
      p_active: false,
      p_permissions: employee.permissions as Json,
    });
    setBusy(false);
    if (resultError) setError(resultError.message);
    else { setNotice("Akses pegawai dinonaktifkan."); notifyChanged(); }
  }

  async function openShift(event: FormEvent<HTMLFormElement>) {
    await submit(event, async () => {
      const { error: resultError } = await supabase.rpc("pos_open_shift", {
        p_business_id: businessId,
        p_branch_id: branchId,
        p_opening_cash: Number(openingCash),
        p_note: shiftNote,
      });
      if (resultError) throw resultError;
      setShiftNote("");
    }, "Shift berhasil dibuka.");
  }

  async function recordShiftCash(event: FormEvent<HTMLFormElement>) {
    await submit(event, async () => {
      if (!shiftSnapshot.current) throw new Error("Buka shift terlebih dahulu.");
      const { error: resultError } = await supabase.rpc("pos_shift_cash", {
        p_business_id: businessId,
        p_shift_id: shiftSnapshot.current.id,
        p_movement_type: cashType,
        p_amount: Number(cashAmount),
        p_reason: cashReason,
      });
      if (resultError) throw resultError;
      setCashAmount("");
      setCashReason("");
    }, "Mutasi kas berhasil dicatat.");
  }

  async function closeShift(event: FormEvent<HTMLFormElement>) {
    await submit(event, async () => {
      if (!shiftSnapshot.current) throw new Error("Tidak ada shift aktif.");
      const { error: resultError } = await supabase.rpc("pos_close_shift", {
        p_business_id: businessId,
        p_shift_id: shiftSnapshot.current.id,
        p_counted_cash: Number(countedCash),
        p_note: shiftNote,
      });
      if (resultError) throw resultError;
      setCountedCash("");
      setShiftNote("");
    }, "Shift berhasil ditutup dan selisih kas telah dihitung.");
  }

  async function saveExpenseCategory(event: FormEvent<HTMLFormElement>) {
    await submit(event, async () => {
      if (!expenseCategoryName.trim()) throw new Error("Nama kategori wajib diisi.");
      const result = editingExpenseCategoryId
        ? await supabase.from("expense_categories").update({ name: expenseCategoryName.trim() })
          .eq("business_id", businessId).eq("id", editingExpenseCategoryId)
        : await supabase.from("expense_categories").insert({
          business_id: businessId,
          name: expenseCategoryName.trim(),
        });
      if (result.error) throw result.error;
      setExpenseCategoryName("");
      setEditingExpenseCategoryId("");
    }, "Kategori pengeluaran ditambahkan.");
  }

  async function deleteExpenseCategory(category: ExpenseCategory) {
    if (!window.confirm(`Hapus kategori "${category.name}"?`)) return;
    const { error: resultError } = await supabase.from("expense_categories")
      .delete().eq("business_id", businessId).eq("id", category.id);
    if (resultError) setError(`Kategori tidak dapat dihapus: ${resultError.message}`);
    else { setNotice("Kategori pengeluaran dihapus."); notifyChanged(); }
  }

  async function saveExpense(event: FormEvent<HTMLFormElement>) {
    await submit(event, async () => {
      if (!branchId) throw new Error("Pilih cabang terlebih dahulu.");
      let receiptPath: string | null = null;
      if (expenseReceipt) {
        if (expenseReceipt.size > 10_000_000) throw new Error("Bukti transaksi maksimal 10 MB.");
        const safeName = expenseReceipt.name.replace(/[^a-zA-Z0-9._-]/g, "-");
        receiptPath = `${businessId}/expenses/${makeRequestId()}-${safeName}`;
        const { error: uploadError } = await supabase.storage.from("ruang-kasir-documents")
          .upload(receiptPath, expenseReceipt, { contentType: expenseReceipt.type, upsert: false });
        if (uploadError) throw uploadError;
      }
      const { error: resultError } = await supabase.rpc("pos_record_expense", {
        p_business_id: businessId,
        p_request_id: makeRequestId(),
        p_branch_id: branchId,
        p_category_id: expenseCategoryId || null,
        p_amount: Number(expenseAmount),
        p_payment_method: expenseMethod,
        p_expense_date: expenseDate,
        p_description: expenseDescription.trim(),
        p_receipt_path: receiptPath,
      });
      if (resultError) {
        if (receiptPath) await supabase.storage.from("ruang-kasir-documents").remove([receiptPath]);
        throw resultError;
      }
      setExpenseAmount("");
      setExpenseDescription("");
      setExpenseReceipt(null);
    }, "Pengeluaran berhasil dicatat.");
  }

  async function saveSupplier(event: FormEvent<HTMLFormElement>) {
    await submit(event, async () => {
      if (!supplierDraft.name?.trim()) throw new Error("Nama supplier wajib diisi.");
      const values = {
        business_id: businessId,
        name: supplierDraft.name.trim(),
        phone: supplierDraft.phone ?? "",
        email: supplierDraft.email ?? "",
        address: supplierDraft.address ?? "",
        notes: supplierDraft.notes ?? "",
        is_active: supplierDraft.is_active ?? true,
      };
      const result = editingSupplierId
        ? await supabase.from("suppliers").update(values).eq("business_id", businessId).eq("id", editingSupplierId)
        : await supabase.from("suppliers").insert(values);
      if (result.error) throw result.error;
      setSupplierDraft({});
      setEditingSupplierId("");
    }, "Supplier berhasil disimpan.");
  }

  async function deactivateSupplier(supplier: PosSupplier) {
    if (!window.confirm(`Nonaktifkan supplier "${supplier.name}"?`)) return;
    const { error: resultError } = await supabase.from("suppliers")
      .update({ is_active: false })
      .eq("business_id", businessId)
      .eq("id", supplier.id);
    if (resultError) setError(resultError.message);
    else { setNotice("Supplier dinonaktifkan; riwayat pembelian tetap disimpan."); notifyChanged(); }
  }

  async function savePurchase(event: FormEvent<HTMLFormElement>) {
    await submit(event, async () => {
      const validLines = purchaseLines.filter((line) => line.product_id && Number(line.quantity) > 0);
      if (!branchId || !purchaseSupplier || validLines.length === 0) {
        throw new Error("Pilih supplier dan tambahkan minimal satu produk.");
      }
      const { error: resultError } = await supabase.rpc("pos_record_purchase", {
        p_business_id: businessId,
        p_request_id: makeRequestId(),
        p_branch_id: branchId,
        p_supplier_id: purchaseSupplier,
        p_items: validLines.map((line) => ({
          product_id: line.product_id,
          quantity: Number(line.quantity),
          unit_cost: Number(line.unit_cost),
        })) as Json,
        p_paid_amount: Number(purchasePaidAmount) || 0,
        p_payment_method: purchaseMethod,
        p_note: purchaseNote,
      });
      if (resultError) throw resultError;
      setPurchaseLines([{ product_id: "", quantity: "1", unit_cost: "" }]);
      setPurchasePaidAmount("0");
      setPurchaseNote("");
    }, "Pembelian dicatat dan stok barang diterima telah ditambahkan.");
  }

  async function payPurchase(event: FormEvent<HTMLFormElement>) {
    await submit(event, async () => {
      if (!payPurchaseId) throw new Error("Pilih pembelian yang akan dibayar.");
      const { error: resultError } = await supabase.rpc("pos_record_purchase_payment", {
        p_business_id: businessId,
        p_request_id: makeRequestId(),
        p_purchase_id: payPurchaseId,
        p_amount: Number(payAmount),
        p_payment_method: payMethod,
        p_note: "Pembayaran supplier",
      });
      if (resultError) throw resultError;
      setPayAmount("");
    }, "Pembayaran supplier berhasil dicatat.");
  }

  async function processSaleReturn(event: FormEvent<HTMLFormElement>) {
    await submit(event, async () => {
      const items = Object.entries(saleReturnQuantities)
        .filter(([, quantity]) => Number(quantity) > 0)
        .map(([sale_item_id, quantity]) => ({ sale_item_id, quantity: Number(quantity) }));
      if (!returnSaleId || items.length === 0) throw new Error("Pilih transaksi dan jumlah barang retur.");
      const { error: resultError } = await supabase.rpc("pos_return_sale", {
        p_business_id: businessId,
        p_sale_id: returnSaleId,
        p_items: items as Json,
        p_reason: saleReturnReason,
        p_refund_method: saleRefundMethod,
        p_restock: saleRestock,
      });
      if (resultError) throw resultError;
      setSaleReturnReason("");
      setSaleReturnQuantities({});
    }, "Retur penjualan berhasil diproses.");
  }

  async function processPurchaseReturn(event: FormEvent<HTMLFormElement>) {
    await submit(event, async () => {
      const items = Object.entries(purchaseReturnQuantities)
        .filter(([, quantity]) => Number(quantity) > 0)
        .map(([purchase_item_id, quantity]) => ({ purchase_item_id, quantity: Number(quantity) }));
      if (!returnPurchaseId || items.length === 0) throw new Error("Pilih pembelian dan jumlah barang retur.");
      const { error: resultError } = await supabase.rpc("pos_return_purchase", {
        p_business_id: businessId,
        p_purchase_id: returnPurchaseId,
        p_items: items as Json,
        p_reason: purchaseReturnReason,
        p_refund_method: purchaseRefundMethod,
      });
      if (resultError) throw resultError;
      setPurchaseReturnReason("");
      setPurchaseReturnQuantities({});
    }, "Retur pembelian berhasil diproses dan stok telah disesuaikan.");
  }

  async function saveSettings(event: FormEvent<HTMLFormElement>) {
    await submit(event, async () => {
      let logoPath = settings.logo_path || null;
      if (storeLogo) {
        if (!storeLogo.type.startsWith("image/") || storeLogo.size > 5_000_000) {
          throw new Error("Logo harus berupa gambar dengan ukuran maksimal 5 MB.");
        }
        logoPath = `${businessId}/settings/${makeRequestId()}-${storeLogo.name.replace(/[^a-zA-Z0-9._-]/g, "-")}`;
        const { error: uploadError } = await supabase.storage.from("ruang-kasir-documents")
          .upload(logoPath, storeLogo, { contentType: storeLogo.type, upsert: false });
        if (uploadError) throw uploadError;
      }
      const { error: resultError } = await supabase.rpc("pos_update_store_settings", {
        p_business_id: businessId,
        p_store_name: settings.store_name.trim(),
        p_address: settings.address,
        p_phone: settings.phone,
        p_currency: settings.currency,
        p_tax_rate: Number(settings.tax_rate),
        p_discount_enabled: settings.discount_enabled,
        p_receipt_width: Number(settings.receipt_width),
        p_receipt_footer: settings.receipt_footer,
        p_logo_path: logoPath,
      });
      if (resultError) {
        if (storeLogo && logoPath) await supabase.storage.from("ruang-kasir-documents").remove([logoPath]);
        throw resultError;
      }
      setStoreLogo(null);
    }, "Pengaturan toko berhasil disimpan.");
  }

  function exportReport() {
    if (!report) return;
    downloadCsv(`ruang-kasir-laporan-${reportStart}-${reportEnd}.csv`, [
      ["Laporan Keuangan", businessName],
      ["Periode", reportStart, reportEnd],
      [],
      ["Ringkasan", "Nominal"],
      ["Penjualan", report.summary.sales_total],
      ["Pengembalian dana", report.summary.refund_total],
      ["Laba kotor", report.summary.gross_profit],
      ["Pengeluaran", report.summary.expenses_total],
      ["Laba bersih", report.summary.gross_profit - report.summary.expenses_total],
      [],
      ["Tanggal", "Penjualan bersih", "Pengeluaran", "Laba"],
      ...report.daily_sales.map((day) => [day.date, day.sales, day.expenses, day.profit]),
      [],
      ["Pegawai kasir", "Transaksi", "Penjualan", "Laba kotor"],
      ...report.cashier_performance.map((row) => [
        row.cashier_email, row.transaction_count, row.sales_total, row.gross_profit,
      ]),
      [],
      ["Produk", "Terjual", "Penjualan kotor"],
      ...report.top_products.map((row) => [row.product_name, row.quantity_sold, row.gross_sales]),
    ]);
  }

  return (
    <div className="pos-page-stack pos-operations">
      {!pageAllowed && <div className="pos-notice error" role="alert"><AlertTriangle size={17} /><span>Akun Anda tidak memiliki izin untuk membuka halaman ini.</span></div>}
      {pageAllowed && error && <div className="pos-notice error" role="alert"><AlertTriangle size={17} /><span>{error}</span></div>}
      {pageAllowed && notice && <div className="pos-notice success" role="status"><ShieldCheck size={17} /><span>{notice}</span></div>}
      {!pageAllowed ? null : loading ? (
        <div className="pos-empty" aria-live="polite"><RefreshCw size={25} className="pos-spin" /><h2>Memuat data</h2><p>Mengambil informasi bisnis dari Supabase…</p></div>
      ) : page === "attendance" ? (
        <AttendancePage supabase={supabase} businessId={businessId} branchId={branchId} canManage={can("manage_attendance")} />
      ) : page === "employees" ? (
        <EmployeesView
          employees={employees}
          email={employeeEmail}
          setEmail={setEmployeeEmail}
          role={employeeRole}
          setRole={(nextRole) => {
            setEmployeeRole(nextRole);
            setEmployeePermissions(defaultPermissions(nextRole));
          }}
          permissions={employeePermissions}
          setPermissions={setEmployeePermissions}
          editing={editingEmployee}
          setEditing={setEditingEmployee}
          busy={busy}
          onSubmit={saveEmployee}
          onDeactivate={deactivateEmployee}
        />
      ) : page === "shifts" ? (
        <ShiftView
          snapshot={shiftSnapshot}
          openingCash={openingCash}
          setOpeningCash={setOpeningCash}
          note={shiftNote}
          setNote={setShiftNote}
          cashType={cashType}
          setCashType={setCashType}
          cashAmount={cashAmount}
          setCashAmount={setCashAmount}
          cashReason={cashReason}
          setCashReason={setCashReason}
          countedCash={countedCash}
          setCountedCash={setCountedCash}
          busy={busy}
          onOpen={openShift}
          onCash={recordShiftCash}
          onClose={closeShift}
        />
      ) : page === "expenses" ? (
        <ExpensesView
          supabase={supabase}
          categories={expenseCategories}
          expenses={expenses}
          categoryName={expenseCategoryName}
          setCategoryName={setExpenseCategoryName}
          editingCategoryId={editingExpenseCategoryId}
          setEditingCategoryId={setEditingExpenseCategoryId}
          categoryId={expenseCategoryId}
          setCategoryId={setExpenseCategoryId}
          amount={expenseAmount}
          setAmount={setExpenseAmount}
          method={expenseMethod}
          setMethod={setExpenseMethod}
          date={expenseDate}
          setDate={setExpenseDate}
          description={expenseDescription}
          setDescription={setExpenseDescription}
          receipt={expenseReceipt}
          setReceipt={setExpenseReceipt}
          busy={busy}
          onSaveCategory={saveExpenseCategory}
          onDeleteCategory={deleteExpenseCategory}
          onSaveExpense={saveExpense}
        />
      ) : page === "purchases" ? (
        <PurchasesView
          suppliers={suppliers}
          purchases={purchases}
          products={products}
          supplierDraft={supplierDraft}
          setSupplierDraft={setSupplierDraft}
          editingSupplierId={editingSupplierId}
          setEditingSupplierId={setEditingSupplierId}
          purchaseSupplier={purchaseSupplier}
          setPurchaseSupplier={setPurchaseSupplier}
          lines={purchaseLines}
          setLines={setPurchaseLines}
          total={purchaseTotal}
          paidAmount={purchasePaidAmount}
          setPaidAmount={setPurchasePaidAmount}
          method={purchaseMethod}
          setMethod={setPurchaseMethod}
          note={purchaseNote}
          setNote={setPurchaseNote}
          payPurchaseId={payPurchaseId}
          setPayPurchaseId={setPayPurchaseId}
          payAmount={payAmount}
          setPayAmount={setPayAmount}
          payMethod={payMethod}
          setPayMethod={setPayMethod}
          busy={busy}
          onSaveSupplier={saveSupplier}
          onDeactivateSupplier={deactivateSupplier}
          onSavePurchase={savePurchase}
          onPay={payPurchase}
        />
      ) : page === "returns" ? (
        <ReturnsView
          sales={sales}
          purchases={purchases}
          saleReturns={saleReturns}
          purchaseReturns={purchaseReturns}
          saleId={returnSaleId}
          canReturnPurchases={canManagePurchases}
          setSaleId={setReturnSaleId}
          saleLines={saleReturnLines}
          saleQuantities={saleReturnQuantities}
          setSaleQuantities={setSaleReturnQuantities}
          saleReason={saleReturnReason}
          setSaleReason={setSaleReturnReason}
          saleMethod={saleRefundMethod}
          setSaleMethod={setSaleRefundMethod}
          restock={saleRestock}
          setRestock={setSaleRestock}
          purchaseId={returnPurchaseId}
          setPurchaseId={setReturnPurchaseId}
          purchaseLines={purchaseReturnLines}
          purchaseQuantities={purchaseReturnQuantities}
          setPurchaseQuantities={setPurchaseReturnQuantities}
          purchaseReason={purchaseReturnReason}
          setPurchaseReason={setPurchaseReturnReason}
          purchaseMethod={purchaseRefundMethod}
          setPurchaseMethod={setPurchaseRefundMethod}
          busy={busy}
          onSaleReturn={processSaleReturn}
          onPurchaseReturn={processPurchaseReturn}
        />
      ) : page === "reports" ? (
        <ReportsView
          report={report}
          businessName={businessName}
          start={reportStart}
          setStart={setReportStart}
          end={reportEnd}
          setEnd={setReportEnd}
          onExport={exportReport}
          onPrint={() => window.print()}
        />
      ) : page === "settings" ? (
        <SettingsView
          settings={settings}
          setSettings={setSettings}
          logo={storeLogo}
          setLogo={setStoreLogo}
          logoPreview={logoPreview}
          busy={busy}
          onSubmit={saveSettings}
        />
      ) : (
        <AuditView logs={auditLogs} onExport={() => downloadCsv(
          `ruang-kasir-audit-${localDate()}.csv`,
          [["Waktu", "Aktor", "Aktivitas", "Entitas", "ID", "Detail"],
            ...auditLogs.map((entry) => [
              entry.created_at, entry.actor_id ?? "", entry.action,
              entry.entity, entry.entity_id ?? "", JSON.stringify(entry.details),
            ])]
        )} />
      )}
    </div>
  );
}

function EmployeesView({
  employees, email, setEmail, role, setRole, permissions, setPermissions,
  editing, setEditing, busy, onSubmit, onDeactivate,
}: {
  employees: PosEmployee[];
  email: string;
  setEmail: (value: string) => void;
  role: "admin" | "cashier";
  setRole: (value: "admin" | "cashier") => void;
  permissions: Record<string, boolean>;
  setPermissions: (value: Record<string, boolean>) => void;
  editing: PosEmployee | null;
  setEditing: (value: PosEmployee | null) => void;
  busy: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onDeactivate: (employee: PosEmployee) => void;
}) {
  function edit(employee: PosEmployee) {
    if (employee.role === "owner") return;
    setEditing(employee);
    setEmail(employee.email);
    const employeeRole = employee.role === "admin" ? "admin" : "cashier";
    setRole(employeeRole);
    setPermissions({ ...defaultPermissions(employeeRole), ...(employee.permissions ?? {}) });
  }
  return (
    <div className="pos-operation-grid">
      <Section title={editing ? "Perbarui pegawai" : "Tambah pegawai"} description="Pegawai harus telah mendaftar dan mengonfirmasi email Supabase.">
        <form className="pos-form" onSubmit={onSubmit}>
          <div className="pos-form-grid">
            <FormField label="Email akun"><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required disabled={Boolean(editing)} /></FormField>
            <FormField label="Peran"><select value={role} onChange={(event) => setRole(event.target.value as "admin" | "cashier")}><option value="cashier">Kasir</option><option value="admin">Admin</option></select></FormField>
          </div>
          <fieldset className="pos-permission-list"><legend>Hak akses tambahan</legend>
            {PERMISSIONS.map(([key, label]) => <label key={key}><input type="checkbox" checked={permissions[key] === true} onChange={(event) => setPermissions({ ...permissions, [key]: event.target.checked })} />{label}</label>)}
          </fieldset>
          <div className="pos-operation-actions">
            <button className="pos-primary-button" disabled={busy}><Save size={15} />{busy ? "Menyimpan…" : editing ? "Simpan akses" : "Tambah pegawai"}</button>
            {editing && <button type="button" className="pos-secondary-button" onClick={() => { setEditing(null); setEmail(""); setPermissions(defaultPermissions("cashier")); }}>Batal</button>}
          </div>
        </form>
      </Section>
      <Section title="Daftar pegawai" description={`${employees.length} akun terhubung`}>
        {employees.length ? <div className="pos-table-wrap"><table className="pos-table"><thead><tr><th>Pegawai</th><th>Peran</th><th>Status</th><th>Akses</th><th /></tr></thead><tbody>
          {employees.map((employee) => <tr key={employee.id}>
            <td>{employee.email || employee.user_id.slice(0, 8)}</td><td>{employee.role}</td><td>{employee.status === "active" ? "Aktif" : "Nonaktif"}</td>
            <td>{Object.values(employee.permissions ?? {}).filter(Boolean).length} izin khusus</td>
            <td>{employee.role !== "owner" && <div className="pos-operation-actions"><button className="pos-text-button" onClick={() => edit(employee)}>Edit</button>{employee.status === "active" && <button className="pos-text-button danger" onClick={() => onDeactivate(employee)}>Nonaktifkan</button>}</div>}</td>
          </tr>)}
        </tbody></table></div> : <Empty>Belum ada pegawai untuk bisnis ini.</Empty>}
      </Section>
    </div>
  );
}

function ShiftView({
  snapshot, openingCash, setOpeningCash, note, setNote, cashType, setCashType,
  cashAmount, setCashAmount, cashReason, setCashReason, countedCash, setCountedCash,
  busy, onOpen, onCash, onClose,
}: {
  snapshot: ShiftSnapshot;
  openingCash: string;
  setOpeningCash: (value: string) => void;
  note: string;
  setNote: (value: string) => void;
  cashType: "cash_in" | "cash_out";
  setCashType: (value: "cash_in" | "cash_out") => void;
  cashAmount: string;
  setCashAmount: (value: string) => void;
  cashReason: string;
  setCashReason: (value: string) => void;
  countedCash: string;
  setCountedCash: (value: string) => void;
  busy: boolean;
  onOpen: (event: FormEvent<HTMLFormElement>) => void;
  onCash: (event: FormEvent<HTMLFormElement>) => void;
  onClose: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const current = snapshot.current;
  return <div className="pos-operation-grid">
    <Section title={current ? "Shift sedang berjalan" : "Buka shift"} description="Kasir harus memiliki shift aktif untuk pembayaran tunai.">
      {current ? <>
        <div className="pos-operation-summary">
          <span>Modal awal<strong>{money(current.opening_cash)}</strong></span>
          <span>Penjualan tunai<strong>{money(current.cash_sales)}</strong></span>
          <span>Kas masuk<strong>{money(current.cash_in)}</strong></span>
          <span>Kas keluar<strong>{money(current.cash_out)}</strong></span>
          <span>Kas seharusnya<strong>{money(current.calculated_cash)}</strong></span>
        </div>
        <form className="pos-form pos-operation-form" onSubmit={onCash}>
          <h3>Mutasi kas</h3><div className="pos-form-grid">
            <FormField label="Jenis"><select value={cashType} onChange={(event) => setCashType(event.target.value as "cash_in" | "cash_out")}><option value="cash_in">Kas masuk</option><option value="cash_out">Kas keluar</option></select></FormField>
            <FormField label="Nominal"><input type="number" min="0.01" step="0.01" value={cashAmount} onChange={(event) => setCashAmount(event.target.value)} required /></FormField>
            <FormField label="Alasan"><input value={cashReason} onChange={(event) => setCashReason(event.target.value)} maxLength={500} required /></FormField>
          </div><button className="pos-secondary-button" disabled={busy}><Plus size={15} /> Catat mutasi</button>
        </form>
        <form className="pos-form pos-operation-form" onSubmit={onClose}>
          <h3>Tutup shift dan hitung kas</h3><div className="pos-form-grid">
            <FormField label="Uang fisik terhitung"><input type="number" min="0" step="0.01" value={countedCash} onChange={(event) => setCountedCash(event.target.value)} required /></FormField>
            <FormField label="Catatan penutupan"><input value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} /></FormField>
          </div><button className="pos-primary-button" disabled={busy}>Tutup shift</button>
        </form>
      </> : <form className="pos-form" onSubmit={onOpen}>
        <FormField label="Modal awal"><input type="number" min="0" step="0.01" value={openingCash} onChange={(event) => setOpeningCash(event.target.value)} required /></FormField>
        <FormField label="Catatan pembukaan"><textarea rows={2} maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} /></FormField>
        <button className="pos-primary-button" disabled={busy}>Buka shift kasir</button>
      </form>}
    </Section>
    <Section title="Riwayat shift">
      {snapshot.history.length ? <div className="pos-table-wrap"><table className="pos-table"><thead><tr><th>Kasir</th><th>Dibuka</th><th>Ditutup</th><th>Modal</th><th>Uang fisik</th><th>Selisih</th><th>Status</th></tr></thead><tbody>
        {snapshot.history.map((shift) => <tr key={shift.id}><td>{shift.cashier_email || shift.cashier_id.slice(0, 8)}</td><td>{formatDateTime(shift.opened_at)}</td><td>{shift.closed_at ? formatDateTime(shift.closed_at) : "—"}</td><td>{money(shift.opening_cash)}</td><td>{shift.counted_cash === null ? "—" : money(shift.counted_cash)}</td><td>{shift.cash_difference === null ? "—" : money(shift.cash_difference)}</td><td>{shift.status === "open" ? "Berjalan" : "Ditutup"}</td></tr>)}
      </tbody></table></div> : <Empty>Belum ada riwayat shift.</Empty>}
    </Section>
  </div>;
}

function ExpensesView({
  supabase,
  categories, expenses, categoryName, setCategoryName, editingCategoryId,
  setEditingCategoryId, categoryId, setCategoryId,
  amount, setAmount, method, setMethod, date, setDate, description, setDescription,
  receipt, setReceipt, busy, onSaveCategory, onSaveExpense,
  onDeleteCategory,
}: {
  supabase: SupabaseClient;
  categories: ExpenseCategory[];
  expenses: Expense[];
  categoryName: string;
  setCategoryName: (value: string) => void;
  editingCategoryId: string;
  setEditingCategoryId: (value: string) => void;
  categoryId: string;
  setCategoryId: (value: string) => void;
  amount: string;
  setAmount: (value: string) => void;
  method: PosSale["payment_method"];
  setMethod: (value: PosSale["payment_method"]) => void;
  date: string;
  setDate: (value: string) => void;
  description: string;
  setDescription: (value: string) => void;
  receipt: File | null;
  setReceipt: (value: File | null) => void;
  busy: boolean;
  onSaveCategory: (event: FormEvent<HTMLFormElement>) => void;
  onDeleteCategory: (category: ExpenseCategory) => void;
  onSaveExpense: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const categoryNameById = new Map(categories.map((category) => [category.id, category.name]));
  const total = expenses.reduce((sum, expense) => sum + Number(expense.amount), 0);
  return <div className="pos-page-stack">
    <div className="pos-operation-grid">
      <Section title="Catat pengeluaran" description="Pengeluaran tunai mengurangi kas shift aktif.">
        <form className="pos-form" onSubmit={onSaveExpense}>
          <div className="pos-form-grid">
            <FormField label="Kategori"><select value={categoryId} onChange={(event) => setCategoryId(event.target.value)}><option value="">Tanpa kategori</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></FormField>
            <FormField label="Nominal"><input type="number" min="0.01" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} required /></FormField>
            <FormField label="Tanggal"><input type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></FormField>
            <FormField label="Metode pembayaran"><select value={method} onChange={(event) => setMethod(event.target.value as PosSale["payment_method"])}>{PAYMENT_METHODS.map((value) => <option key={value} value={value}>{paymentMethodLabel(value)}</option>)}</select></FormField>
          </div>
          <FormField label="Keterangan"><textarea rows={2} maxLength={500} value={description} onChange={(event) => setDescription(event.target.value)} required /></FormField>
          <FormField label="Bukti transaksi"><input type="file" accept="image/*,application/pdf" onChange={(event) => setReceipt(event.target.files?.[0] ?? null)} /><small className="pos-form-hint">{receipt?.name ?? "Opsional · Maksimal 10 MB"}</small></FormField>
          <button className="pos-primary-button" disabled={busy}>Simpan pengeluaran</button>
        </form>
      </Section>
      <Section title="Kategori pengeluaran">
        <form className="pos-inline-form" onSubmit={onSaveCategory}><label>Nama kategori<input value={categoryName} onChange={(event) => setCategoryName(event.target.value)} maxLength={80} required /></label><button className="pos-secondary-button" disabled={busy}><Plus size={15} /> {editingCategoryId ? "Simpan" : "Tambah"}</button>{editingCategoryId && <button type="button" className="pos-text-button" onClick={() => { setEditingCategoryId(""); setCategoryName(""); }}>Batal</button>}</form>
        {categories.length ? <ul className="pos-simple-list">{categories.map((category) => <li className="pos-category-list-item" key={category.id}><span>{category.name}</span><button type="button" className="pos-text-button" onClick={() => { setEditingCategoryId(category.id); setCategoryName(category.name); }}>Edit</button><button type="button" className="pos-text-button danger" onClick={() => onDeleteCategory(category)}>Hapus</button></li>)}</ul> : <Empty>Belum ada kategori.</Empty>}
      </Section>
    </div>
    <Section title="Rekap pengeluaran" description={`Total ${money(total)} · 100 catatan terbaru`}>
      {expenses.length ? <div className="pos-table-wrap"><table className="pos-table"><thead><tr><th>Tanggal</th><th>Kategori</th><th>Keterangan</th><th>Metode</th><th>Nominal</th><th>Bukti</th></tr></thead><tbody>
        {        expenses.map((expense) => <tr key={expense.id}><td>{expense.expense_date}</td><td>{categoryNameById.get(expense.category_id ?? "") ?? "—"}</td><td>{expense.description}</td><td>{paymentMethodLabel(expense.payment_method)}</td><td className="numeric">{money(expense.amount)}</td><td>{expense.receipt_path ? <ReceiptLink path={expense.receipt_path} supabase={supabase} /> : "—"}</td></tr>)}
      </tbody></table></div> : <Empty>Belum ada pengeluaran di cabang ini.</Empty>}
    </Section>
  </div>;
}

function ReceiptLink({ path, supabase }: { path: string; supabase: SupabaseClient }) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    void supabase.storage.from("ruang-kasir-documents").createSignedUrl(path, 300)
      .then(({ data, error: signedError }) => {
        if (!active) return;
        if (signedError) setError(signedError.message);
        else setUrl(data.signedUrl);
      });
    return () => { active = false; };
  }, [path, supabase]);
  if (error) return <span title={error}>Tidak dapat dibuka</span>;
  return url ? <a href={url} target="_blank" rel="noreferrer">Buka bukti</a> : <span>Memuat…</span>;
}

function PurchasesView({
  suppliers, purchases, products, supplierDraft, setSupplierDraft, editingSupplierId,
  setEditingSupplierId, purchaseSupplier, setPurchaseSupplier, lines, setLines, total,
  paidAmount, setPaidAmount, method, setMethod, note, setNote, payPurchaseId,
  setPayPurchaseId, payAmount, setPayAmount, payMethod, setPayMethod, busy,
  onSaveSupplier, onDeactivateSupplier, onSavePurchase, onPay,
}: {
  suppliers: PosSupplier[];
  purchases: PosPurchase[];
  products: PosProduct[];
  supplierDraft: Partial<PosSupplier>;
  setSupplierDraft: (value: Partial<PosSupplier>) => void;
  editingSupplierId: string;
  setEditingSupplierId: (value: string) => void;
  purchaseSupplier: string;
  setPurchaseSupplier: (value: string) => void;
  lines: PurchaseDraftLine[];
  setLines: (value: PurchaseDraftLine[]) => void;
  total: number;
  paidAmount: string;
  setPaidAmount: (value: string) => void;
  method: PosSale["payment_method"];
  setMethod: (value: PosSale["payment_method"]) => void;
  note: string;
  setNote: (value: string) => void;
  payPurchaseId: string;
  setPayPurchaseId: (value: string) => void;
  payAmount: string;
  setPayAmount: (value: string) => void;
  payMethod: PosSale["payment_method"];
  setPayMethod: (value: PosSale["payment_method"]) => void;
  busy: boolean;
  onSaveSupplier: (event: FormEvent<HTMLFormElement>) => void;
  onDeactivateSupplier: (supplier: PosSupplier) => void;
  onSavePurchase: (event: FormEvent<HTMLFormElement>) => void;
  onPay: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const supplierById = new Map(suppliers.map((supplier) => [supplier.id, supplier.name]));
  const outstanding = purchases.filter((purchase) => purchase.paid_amount < purchase.subtotal);
  function updateLine(index: number, patch: Partial<PurchaseDraftLine>) {
    setLines(lines.map((line, lineIndex) => lineIndex === index ? { ...line, ...patch } : line));
  }
  return <div className="pos-page-stack">
    <div className="pos-operation-grid">
      <Section title="Supplier" description="Data supplier dan status aktif">
        <form className="pos-form" onSubmit={onSaveSupplier}>
          <div className="pos-form-grid">
            <FormField label="Nama"><input value={supplierDraft.name ?? ""} onChange={(event) => setSupplierDraft({ ...supplierDraft, name: event.target.value })} maxLength={160} required /></FormField>
            <FormField label="Telepon"><input value={supplierDraft.phone ?? ""} onChange={(event) => setSupplierDraft({ ...supplierDraft, phone: event.target.value })} maxLength={40} /></FormField>
            <FormField label="Email"><input type="email" value={supplierDraft.email ?? ""} onChange={(event) => setSupplierDraft({ ...supplierDraft, email: event.target.value })} /></FormField>
            <FormField label="Alamat"><input value={supplierDraft.address ?? ""} onChange={(event) => setSupplierDraft({ ...supplierDraft, address: event.target.value })} maxLength={300} /></FormField>
          </div>
          <FormField label="Catatan"><textarea rows={2} value={supplierDraft.notes ?? ""} onChange={(event) => setSupplierDraft({ ...supplierDraft, notes: event.target.value })} maxLength={500} /></FormField>
          <div className="pos-operation-actions"><button className="pos-primary-button" disabled={busy}>{editingSupplierId ? "Simpan supplier" : "Tambah supplier"}</button>{editingSupplierId && <button type="button" className="pos-secondary-button" onClick={() => { setSupplierDraft({}); setEditingSupplierId(""); }}>Batal</button>}</div>
        </form>
        {suppliers.length ? <div className="pos-table-wrap"><table className="pos-table"><thead><tr><th>Nama</th><th>Kontak</th><th>Status</th><th /></tr></thead><tbody>{suppliers.map((supplier) => <tr key={supplier.id}><td>{supplier.name}</td><td>{supplier.phone || supplier.email || "—"}</td><td>{supplier.is_active ? "Aktif" : "Nonaktif"}</td><td>{supplier.is_active && <div className="pos-operation-actions"><button className="pos-text-button" onClick={() => { setSupplierDraft(supplier); setEditingSupplierId(supplier.id); }}>Edit</button><button className="pos-text-button danger" onClick={() => onDeactivateSupplier(supplier)}>Nonaktifkan</button></div>}</td></tr>)}</tbody></table></div> : <Empty>Belum ada supplier.</Empty>}
      </Section>
      <Section title="Pembelian barang" description="Barang yang diterima akan menambah stok otomatis.">
        <form className="pos-form" onSubmit={onSavePurchase}>
          <FormField label="Supplier"><select value={purchaseSupplier} onChange={(event) => setPurchaseSupplier(event.target.value)} required><option value="">Pilih supplier aktif</option>{suppliers.filter((supplier) => supplier.is_active).map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}</select></FormField>
          {lines.map((line, index) => <div className="pos-purchase-line" key={index}>
            <FormField label="Produk"><select value={line.product_id} onChange={(event) => {
              const product = products.find((entry) => entry.id === event.target.value);
              updateLine(index, { product_id: event.target.value, unit_cost: String(product?.cost_price ?? "") });
            }} required><option value="">Pilih produk</option>{products.map((product) => <option key={product.id} value={product.id}>{product.name} · {product.sku}</option>)}</select></FormField>
            <FormField label="Jumlah"><input type="number" min="0.001" step="0.001" value={line.quantity} onChange={(event) => updateLine(index, { quantity: event.target.value })} required /></FormField>
            <FormField label="HPP/unit"><input type="number" min="0" step="0.01" value={line.unit_cost} onChange={(event) => updateLine(index, { unit_cost: event.target.value })} required /></FormField>
            {lines.length > 1 && <button type="button" className="pos-text-button danger" onClick={() => setLines(lines.filter((_, lineIndex) => lineIndex !== index))}>Hapus</button>}
          </div>)}
          <button type="button" className="pos-secondary-button compact" onClick={() => setLines([...lines, { product_id: "", quantity: "1", unit_cost: "" }])}><Plus size={15} /> Tambah barang</button>
          <div className="pos-operation-summary"><span>Total pembelian<strong>{money(total)}</strong></span></div>
          <div className="pos-form-grid">
            <FormField label="Dibayar saat ini"><input type="number" min="0" max={total} step="0.01" value={paidAmount} onChange={(event) => setPaidAmount(event.target.value)} required /></FormField>
            <FormField label="Metode pembayaran"><select value={method} onChange={(event) => setMethod(event.target.value as PosSale["payment_method"])}>{PAYMENT_METHODS.map((entry) => <option key={entry} value={entry}>{paymentMethodLabel(entry)}</option>)}</select></FormField>
          </div>
          <FormField label="Catatan"><input value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} /></FormField>
          <button className="pos-primary-button" disabled={busy}>Simpan pembelian</button>
        </form>
      </Section>
    </div>
    <Section title="Pembayaran supplier" description="Catat cicilan untuk pembelian yang belum lunas.">
      <form className="pos-inline-form" onSubmit={onPay}>
        <label>Pembelian<select value={payPurchaseId} onChange={(event) => setPayPurchaseId(event.target.value)} required><option value="">Pilih tagihan</option>{outstanding.map((purchase) => <option key={purchase.id} value={purchase.id}>{purchase.purchase_number} · sisa {money(purchase.subtotal - purchase.paid_amount)}</option>)}</select></label>
        <label>Nominal<input type="number" min="0.01" step="0.01" value={payAmount} onChange={(event) => setPayAmount(event.target.value)} required /></label>
        <label>Metode<select value={payMethod} onChange={(event) => setPayMethod(event.target.value as PosSale["payment_method"])}>{PAYMENT_METHODS.map((entry) => <option key={entry} value={entry}>{paymentMethodLabel(entry)}</option>)}</select></label>
        <button className="pos-secondary-button" disabled={busy}>Catat pembayaran</button>
      </form>
    </Section>
    <Section title="Riwayat pembelian">
      {purchases.length ? <div className="pos-table-wrap"><table className="pos-table"><thead><tr><th>Nomor</th><th>Tanggal</th><th>Supplier</th><th>Status</th><th>Pembayaran</th><th>Total</th><th>Dibayar</th></tr></thead><tbody>{purchases.map((purchase) => <tr key={purchase.id}><td>{purchase.purchase_number}</td><td>{formatDateTime(purchase.purchased_at)}</td><td>{supplierById.get(purchase.supplier_id) ?? "—"}</td><td>{purchase.status}</td><td>{purchase.payment_status}</td><td>{money(purchase.subtotal)}</td><td>{money(purchase.paid_amount)}</td></tr>)}</tbody></table></div> : <Empty>Belum ada pembelian.</Empty>}
    </Section>
  </div>;
}

function ReturnsView({
  sales, purchases, saleReturns, purchaseReturns, saleId, setSaleId, saleLines, saleQuantities, setSaleQuantities,
  canReturnPurchases,
  saleReason, setSaleReason, saleMethod, setSaleMethod, restock, setRestock,
  purchaseId, setPurchaseId, purchaseLines, purchaseQuantities, setPurchaseQuantities,
  purchaseReason, setPurchaseReason, purchaseMethod, setPurchaseMethod, busy,
  onSaleReturn, onPurchaseReturn,
}: {
  sales: PosSale[];
  purchases: PosPurchase[];
  saleReturns: ReturnRecord[];
  purchaseReturns: ReturnRecord[];
  saleId: string;
  canReturnPurchases: boolean;
  setSaleId: (value: string) => void;
  saleLines: SaleReturnLine[];
  saleQuantities: Record<string, string>;
  setSaleQuantities: (value: Record<string, string>) => void;
  saleReason: string;
  setSaleReason: (value: string) => void;
  saleMethod: PosSale["payment_method"];
  setSaleMethod: (value: PosSale["payment_method"]) => void;
  restock: boolean;
  setRestock: (value: boolean) => void;
  purchaseId: string;
  setPurchaseId: (value: string) => void;
  purchaseLines: PurchaseLine[];
  purchaseQuantities: Record<string, string>;
  setPurchaseQuantities: (value: Record<string, string>) => void;
  purchaseReason: string;
  setPurchaseReason: (value: string) => void;
  purchaseMethod: PosSale["payment_method"];
  setPurchaseMethod: (value: PosSale["payment_method"]) => void;
  busy: boolean;
  onSaleReturn: (event: FormEvent<HTMLFormElement>) => void;
  onPurchaseReturn: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const saleNumberById = new Map(sales.map((sale) => [sale.id, sale.sale_number]));
  const purchaseNumberById = new Map(purchases.map((purchase) => [purchase.id, purchase.purchase_number]));
  return <div className="pos-page-stack">
    <div className="pos-operation-grid">
    <Section title="Retur penjualan" description="Jumlah retur dibatasi sisa kuantitas yang belum dikembalikan.">
      <form className="pos-form" onSubmit={onSaleReturn}>
        <FormField label="Transaksi"><select value={saleId} onChange={(event) => setSaleId(event.target.value)} required><option value="">Pilih nomor transaksi</option>{sales.map((sale) => <option key={sale.id} value={sale.id}>{sale.sale_number} · {formatDateTime(sale.created_at)}</option>)}</select></FormField>
        {saleLines.map((line) => {
          const remaining = line.quantity - line.returned_quantity;
          return <div className="pos-return-line" key={line.id}><span>{line.product_name}<small>{remaining} dari {line.quantity} unit tersedia · {money(line.unit_price)}/unit</small></span><input aria-label={`Jumlah retur ${line.product_name}`} type="number" min="0" max={remaining} step="0.001" value={saleQuantities[line.id] ?? ""} onChange={(event) => setSaleQuantities({ ...saleQuantities, [line.id]: event.target.value })} disabled={remaining <= 0} /></div>;
        })}
        <div className="pos-form-grid"><FormField label="Alasan retur"><input value={saleReason} onChange={(event) => setSaleReason(event.target.value)} maxLength={500} required /></FormField><FormField label="Pengembalian dana"><select value={saleMethod} onChange={(event) => setSaleMethod(event.target.value as PosSale["payment_method"])}>{PAYMENT_METHODS.map((value) => <option key={value} value={value}>{paymentMethodLabel(value)}</option>)}</select></FormField></div>
        <label className="pos-checkbox"><input type="checkbox" checked={restock} onChange={(event) => setRestock(event.target.checked)} /> Barang layak dijual kembali, tambahkan ke stok</label>
        <button className="pos-primary-button" disabled={busy || !saleId}>Proses retur penjualan</button>
      </form>
    </Section>
    {canReturnPurchases && <Section title="Retur pembelian" description="Stok dikurangi dan pengembalian supplier tercatat secara atomik.">
      <form className="pos-form" onSubmit={onPurchaseReturn}>
        <FormField label="Pembelian"><select value={purchaseId} onChange={(event) => setPurchaseId(event.target.value)} required><option value="">Pilih pembelian</option>{purchases.map((purchase) => <option key={purchase.id} value={purchase.id}>{purchase.purchase_number} · {money(purchase.subtotal)}</option>)}</select></FormField>
        {purchaseLines.map((line) => {
          const remaining = line.quantity - line.returned_quantity;
          return <div className="pos-return-line" key={line.id}><span>{line.product_name}<small>{remaining} dari {line.quantity} unit belum diretur · {money(line.unit_cost)}/unit</small></span><input aria-label={`Jumlah retur ${line.product_name}`} type="number" min="0" max={remaining} step="0.001" value={purchaseQuantities[line.id] ?? ""} onChange={(event) => setPurchaseQuantities({ ...purchaseQuantities, [line.id]: event.target.value })} disabled={remaining <= 0} /></div>;
        })}
        <div className="pos-form-grid"><FormField label="Alasan retur"><input value={purchaseReason} onChange={(event) => setPurchaseReason(event.target.value)} maxLength={500} required /></FormField><FormField label="Pengembalian supplier"><select value={purchaseMethod} onChange={(event) => setPurchaseMethod(event.target.value as PosSale["payment_method"])}>{PAYMENT_METHODS.map((value) => <option key={value} value={value}>{paymentMethodLabel(value)}</option>)}</select></FormField></div>
        <button className="pos-primary-button" disabled={busy || !purchaseId}>Proses retur pembelian</button>
      </form>
    </Section>}
    </div>
    <div className="pos-operation-grid">
      <Section title="Riwayat retur penjualan">{saleReturns.length ? <div className="pos-table-wrap"><table className="pos-table"><thead><tr><th>Nomor</th><th>Transaksi</th><th>Tanggal</th><th>Alasan</th><th>Metode</th><th>Pengembalian</th></tr></thead><tbody>{saleReturns.map((entry) => <tr key={entry.id}><td>{entry.return_number}</td><td>{saleNumberById.get(entry.sale_id ?? "") ?? "—"}</td><td>{formatDateTime(entry.created_at)}</td><td>{entry.reason}</td><td>{paymentMethodLabel(entry.refund_method)}</td><td>{money(entry.refund_amount)}</td></tr>)}</tbody></table></div> : <Empty>Belum ada retur penjualan.</Empty>}</Section>
      {canReturnPurchases && <Section title="Riwayat retur pembelian">{purchaseReturns.length ? <div className="pos-table-wrap"><table className="pos-table"><thead><tr><th>Nomor</th><th>Pembelian</th><th>Tanggal</th><th>Alasan</th><th>Metode</th><th>Pengembalian</th></tr></thead><tbody>{purchaseReturns.map((entry) => <tr key={entry.id}><td>{entry.return_number}</td><td>{purchaseNumberById.get(entry.purchase_id ?? "") ?? "—"}</td><td>{formatDateTime(entry.created_at)}</td><td>{entry.reason}</td><td>{paymentMethodLabel(entry.refund_method)}</td><td>{money(entry.refund_amount)}</td></tr>)}</tbody></table></div> : <Empty>Belum ada retur pembelian.</Empty>}</Section>}
    </div>
  </div>;
}

function ReportsView({
  report, businessName, start, setStart, end, setEnd, onExport, onPrint,
}: {
  report: PosFinancialReport | null;
  businessName: string;
  start: string;
  setStart: (value: string) => void;
  end: string;
  setEnd: (value: string) => void;
  onExport: () => void;
  onPrint: () => void;
}) {
  const [activeTab, setActiveTab] = useState<"ringkasan" | "laba">("ringkasan");
  return <div className="pos-page-stack pos-report-print">
    <div className="pos-report-controls">
      <Section title="Periode laporan" description="Pilih rentang tanggal; data dihitung dari transaksi bisnis tersimpan.">
        <div className="pos-inline-form"><label>Dari<input type="date" value={start} onChange={(event) => setStart(event.target.value)} /></label><label>Sampai<input type="date" value={end} onChange={(event) => setEnd(event.target.value)} /></label><span className="pos-form-hint">Akhir periode tidak termasuk tanggal berikutnya.</span></div>
      </Section>
    </div>
    {report && <>
      <header className="pos-report-heading">
        <span>LAPORAN KEUANGAN</span>
        <h1>{businessName}</h1>
        <p>Periode {start} sampai {end}</p>
        <small>Dicetak: {new Intl.DateTimeFormat("id-ID", { dateStyle: "long", timeStyle: "short" }).format(new Date())}</small>
      </header>
      <div className="pos-operation-summary pos-report-summary">
        <span>Penjualan bersih<strong>{money(report.summary.sales_total - report.summary.refund_total)}</strong></span>
        <span>Pengembalian<strong>{money(report.summary.refund_total)}</strong></span>
        <span>Laba kotor<strong>{money(report.summary.gross_profit)}</strong></span>
        <span>Pengeluaran<strong>{money(report.summary.expenses_total)}</strong></span>
        <span>Laba bersih<strong>{money(report.summary.gross_profit - report.summary.expenses_total)}</strong></span>
      </div>
      <div className="pos-report-tabs" role="tablist" aria-label="Tampilan laporan">
        <button type="button" role="tab" aria-selected={activeTab === "ringkasan"} onClick={() => setActiveTab("ringkasan")}>Ringkasan</button>
        <button type="button" role="tab" aria-selected={activeTab === "laba"} onClick={() => setActiveTab("laba")}>Laba</button>
      </div>
      <div className="pos-operation-actions pos-report-actions">
        <button className="pos-secondary-button" onClick={onExport}><Download size={15} /> Ekspor CSV</button>
        <button className="pos-secondary-button" onClick={onPrint}><Printer size={15} /> Cetak PDF</button>
      </div>
      {activeTab === "ringkasan" ? <>
      <Section title="Tren harian"><div className="pos-table-wrap"><table className="pos-table"><thead><tr><th>Tanggal</th><th>Penjualan bersih</th><th>Pengeluaran</th><th>Laba</th></tr></thead><tbody>{report.daily_sales.map((day) => <tr key={day.date}><td>{day.date}</td><td>{money(day.sales)}</td><td>{money(day.expenses)}</td><td>{money(day.profit - day.expenses)}</td></tr>)}</tbody></table></div></Section>
      <div className="pos-operation-grid">
        <Section title="Performa kasir"><div className="pos-table-wrap"><table className="pos-table"><thead><tr><th>Kasir</th><th>Transaksi</th><th>Penjualan</th><th>Laba kotor</th></tr></thead><tbody>{report.cashier_performance.map((cashier) => <tr key={cashier.cashier_id}><td>{cashier.cashier_email || cashier.cashier_id}</td><td>{cashier.transaction_count}</td><td>{money(cashier.sales_total)}</td><td>{money(cashier.gross_profit)}</td></tr>)}</tbody></table></div></Section>
        <Section title="Produk terlaris"><div className="pos-table-wrap"><table className="pos-table"><thead><tr><th>Produk</th><th>Terjual</th><th>Penjualan</th></tr></thead><tbody>{report.top_products.map((product) => <tr key={product.product_name}><td>{product.product_name}</td><td>{product.quantity_sold}</td><td>{money(product.gross_sales)}</td></tr>)}</tbody></table></div></Section>
      </div>
      <Section title="Pengeluaran per kategori"><div className="pos-table-wrap"><table className="pos-table"><thead><tr><th>Kategori</th><th>Total</th></tr></thead><tbody>{report.expense_categories.map((entry) => <tr key={entry.category}><td>{entry.category}</td><td>{money(entry.total)}</td></tr>)}</tbody></table></div></Section>
      </> : <>
        <div className="pos-operation-summary pos-profit-summary">
          <span>Laba kotor<strong>{money(report.summary.gross_profit)}</strong></span>
          <span>Pengeluaran<strong>{money(report.summary.expenses_total)}</strong></span>
          <span>Laba bersih<strong>{money(report.summary.gross_profit - report.summary.expenses_total)}</strong></span>
        </div>
        <Section title="Rincian laba per hari" description="Laba dihitung dari keuntungan transaksi dikurangi pengeluaran harian.">
          <div className="pos-table-wrap"><table className="pos-table"><thead><tr><th>Tanggal</th><th>Penjualan</th><th>Pengeluaran</th><th>Laba bersih</th></tr></thead><tbody>
            {report.daily_sales.map((day) => <tr key={day.date}><td>{day.date}</td><td>{money(day.sales)}</td><td>{money(day.expenses)}</td><td className="numeric">{money(day.profit - day.expenses)}</td></tr>)}
          </tbody></table></div>
        </Section>
      </>}
    </>}
    {!report && <Empty>Data laporan belum tersedia untuk periode ini.</Empty>}
  </div>;
}

function SettingsView({
  settings, setSettings, logo, setLogo, logoPreview, busy, onSubmit,
}: {
  settings: StoreSettings;
  setSettings: (value: StoreSettings) => void;
  logo: File | null;
  setLogo: (value: File | null) => void;
  logoPreview: string;
  busy: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  function set<K extends keyof StoreSettings>(key: K, value: StoreSettings[K]) {
    setSettings({ ...settings, [key]: value });
  }
  return <Section title="Identitas toko dan struk" description="Pengaturan disimpan pada bisnis aktif dan dicatat dalam audit log.">
    <form className="pos-form" onSubmit={onSubmit}>
      <div className="pos-form-grid">
        <FormField label="Nama bisnis"><input value={settings.store_name} onChange={(event) => set("store_name", event.target.value)} maxLength={120} required /></FormField>
        <FormField label="Nomor telepon"><input value={settings.phone} onChange={(event) => set("phone", event.target.value)} maxLength={40} /></FormField>
        <FormField label="Mata uang"><select value={settings.currency} onChange={(event) => set("currency", event.target.value)}><option value="IDR">Rupiah (IDR)</option><option value="USD">US Dollar (USD)</option><option value="SGD">Singapore Dollar (SGD)</option><option value="MYR">Ringgit (MYR)</option><option value="EUR">Euro (EUR)</option></select></FormField>
        <FormField label="Pajak (%)"><input type="number" min="0" max="100" step="0.001" value={settings.tax_rate} onChange={(event) => set("tax_rate", event.target.value)} required /></FormField>
        <FormField label="Lebar struk thermal"><select value={settings.receipt_width} onChange={(event) => set("receipt_width", event.target.value as "58" | "80")}><option value="58">58 mm</option><option value="80">80 mm</option></select></FormField>
        <FormField label="Footer struk"><input value={settings.receipt_footer} onChange={(event) => set("receipt_footer", event.target.value)} maxLength={300} /></FormField>
      </div>
      <FormField label="Alamat toko"><textarea rows={2} value={settings.address} onChange={(event) => set("address", event.target.value)} maxLength={300} /></FormField>
      <label className="pos-checkbox"><input type="checkbox" checked={settings.discount_enabled} onChange={(event) => set("discount_enabled", event.target.checked)} /> Izinkan diskon di kasir</label>
      <FormField label="Logo toko"><input type="file" accept="image/*" onChange={(event) => setLogo(event.target.files?.[0] ?? null)} /><small className="pos-form-hint">{logo?.name ?? "Gambar maksimal 5 MB"}</small></FormField>
      {(logoPreview || logo) && <div className="pos-store-logo-preview">{logo && <span>Logo baru siap diunggah</span>}{!logo && logoPreview && <Image src={logoPreview} alt="Logo toko tersimpan" width={150} height={80} unoptimized />}</div>}
      <button className="pos-primary-button" disabled={busy}><Save size={15} />Simpan pengaturan toko</button>
    </form>
    <div className="pos-receipt-preview-wrap">
      <div><h3>Pratinjau struk thermal</h3><p className="pos-form-hint">Lebar mengikuti pengaturan printer yang dipilih.</p></div>
      <article className="pos-settings-receipt" data-width={settings.receipt_width}>
        <header><strong>{settings.store_name || "Nama toko"}</strong>{settings.address && <span>{settings.address}</span>}{settings.phone && <span>{settings.phone}</span>}</header>
        <hr /><p className="receipt-placeholder">Detail barang akan muncul setelah transaksi.</p><hr />
        <div><span>Subtotal</span><b>—</b></div><div><span>Diskon</span><b>—</b></div><div><span>Pajak ({settings.tax_rate || 0}%)</span><b>—</b></div>
        <div className="receipt-grand"><span>TOTAL</span><b>—</b></div><hr /><footer>{settings.receipt_footer || "Terima kasih"}</footer>
        <small>{settings.receipt_width} mm · Pratinjau format</small>
      </article>
    </div>
  </Section>;
}

function AuditView({ logs, onExport }: { logs: AuditEntry[]; onExport: () => void }) {
  return <Section title="Aktivitas bisnis" description="Audit log terbaru pada bisnis aktif." action={<button className="pos-secondary-button compact" onClick={onExport}><Download size={14} /> Ekspor</button>}>
    {logs.length ? <div className="pos-table-wrap"><table className="pos-table"><thead><tr><th>Waktu</th><th>Aktor</th><th>Aksi</th><th>Entitas</th><th>Detail</th></tr></thead><tbody>{logs.map((entry) => <tr key={entry.id}><td>{formatDateTime(entry.created_at)}</td><td>{entry.actor_id?.slice(0, 8) ?? "Sistem"}</td><td>{entry.action}</td><td>{entry.entity} {entry.entity_id ? `· ${entry.entity_id.slice(0, 8)}` : ""}</td><td><details><summary>Lihat</summary><pre className="pos-audit-details">{JSON.stringify(entry.details, null, 2)}</pre></details></td></tr>)}</tbody></table></div> : <Empty>Belum ada aktivitas yang tercatat.</Empty>}
  </Section>;
}
