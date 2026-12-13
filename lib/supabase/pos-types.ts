export type PosBranch = {
  id: string;
  name: string;
  code: string;
};

export type PosCategory = {
  id: string;
  name: string;
  product_count: number;
};

export type PosProduct = {
  id: string;
  business_id: string;
  category_id: string | null;
  name: string;
  sku: string;
  barcode: string | null;
  cost_price: number;
  selling_price: number;
  minimum_stock: number;
  image_path: string | null;
  image_url: string | null;
  description: string;
  is_active: boolean;
  stock: number;
  category_name: string | null;
};

export type PosSale = {
  id: string;
  sale_number: string;
  total: number;
  profit: number;
  subtotal?: number;
  discount_amount?: number;
  tax_rate?: number;
  tax_amount?: number;
  amount_paid?: number;
  change_amount?: number;
  currency?: string;
  payment_method: "cash" | "transfer" | "qris" | "other";
  created_at: string;
  cashier_id: string;
  cashier_email: string;
};

export type PosEmployee = {
  id: string;
  user_id: string;
  email: string;
  role: "owner" | "admin" | "cashier" | string;
  status: "active" | "inactive" | string;
  permissions: Record<string, boolean>;
};

export type PosShift = {
  id: string;
  cashier_id: string;
  cashier_email?: string;
  opening_cash: number;
  counted_cash: number | null;
  expected_cash: number | null;
  cash_difference: number | null;
  opened_at: string;
  closed_at: string | null;
  status: "open" | "closed";
  cash_sales?: number;
  cash_in?: number;
  cash_out?: number;
  calculated_cash?: number;
};

export type PosExpense = {
  id: string;
  category_id: string | null;
  amount: number;
  payment_method: PosSale["payment_method"];
  expense_date: string;
  description: string;
  receipt_path: string | null;
  created_at: string;
};

export type PosSupplier = {
  id: string;
  name: string;
  phone: string;
  email: string;
  address: string;
  notes: string;
  is_active: boolean;
};

export type PosPurchase = {
  id: string;
  purchase_number: string;
  supplier_id: string;
  status: "received" | "returned" | "partially_returned";
  payment_status: "unpaid" | "partial" | "paid";
  subtotal: number;
  paid_amount: number;
  note: string;
  purchased_at: string;
};

export type PosFinancialReport = {
  period: { start: string; end: string };
  summary: {
    sales_total: number;
    refund_total: number;
    gross_profit: number;
    expenses_total: number;
  };
  daily_sales: {
    date: string;
    sales: number;
    expenses: number;
    profit: number;
  }[];
  cashier_performance: {
    cashier_id: string;
    cashier_email: string;
    transaction_count: number;
    sales_total: number;
    gross_profit: number;
  }[];
  top_products: {
    product_name: string;
    quantity_sold: number;
    gross_sales: number;
  }[];
  expense_categories: { category: string; total: number }[];
};

export type PosSaleItem = {
  id: string;
  product_name: string;
  sku: string;
  quantity: number;
  unit_price: number;
  unit_cost: number;
  line_total: number;
  line_cost: number;
  line_profit: number;
};

export type PosDashboard = {
  summary: {
    today_sales: number;
    today_transactions: number;
    total_revenue: number;
    product_count: number;
    low_stock_count: number;
  };
  daily_sales: { label: string; date: string; total: number }[];
  monthly_sales: { label: string; month: string; total: number }[];
  recent_transactions: PosSale[];
  top_products: {
    product_name: string;
    quantity_sold: number;
    revenue: number;
  }[];
};

export const PRODUCT_IMAGE_BUCKET = "ruang-kasir-products";

export function formatRupiah(value: number) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatDateTime(value: string) {
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export function paymentMethodLabel(
  value: PosSale["payment_method"] | string
) {
  return {
    cash: "Tunai",
    transfer: "Transfer",
    qris: "QRIS",
    other: "Lainnya",
  }[value] ?? value;
}
