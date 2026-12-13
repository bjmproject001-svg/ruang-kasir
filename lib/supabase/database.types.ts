import type {
  PosDashboard,
  PosFinancialReport,
} from "@/lib/supabase/pos-types";

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

type Relationship = {
  foreignKeyName: string;
  columns: string[];
  isOneToOne: boolean;
  referencedRelation: string;
  referencedColumns: string[];
};

type Table<
  Row,
  Insert,
  Update = Partial<Insert>,
  Relationships extends Relationship[] = [],
> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: Relationships;
};

type Business = {
  id: string;
  name: string;
  slug: string;
};

type Branch = {
  id: string;
  business_id: string;
  name: string;
  code: string;
  is_active: boolean;
};

type Membership = {
  id: string;
  business_id: string;
  user_id: string;
  role: string;
  status: string;
};

type Category = {
  id: string;
  business_id: string;
  name: string;
  created_at: string;
  updated_at: string;
};

type Product = {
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
  description: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

type Inventory = {
  id: string;
  business_id: string;
  branch_id: string;
  product_id: string;
  quantity: number;
  updated_at: string;
};

type StockMovement = {
  id: string;
  business_id: string;
  branch_id: string;
  product_id: string;
  changed_by: string;
  movement_type: "in" | "out" | "adjustment" | "sale";
  quantity_delta: number;
  reason: string;
  reference_id: string | null;
  created_at: string;
};

type PosSettings = {
  business_id: string;
  tax_rate: number;
  store_name: string;
  logo_path: string | null;
  address: string;
  phone: string;
  currency: string;
  discount_enabled: boolean;
  receipt_width: number;
  receipt_footer: string;
  updated_at: string;
};

type Sale = {
  id: string;
  business_id: string;
  branch_id: string;
  shift_id: string | null;
  cashier_id: string;
  cashier_email: string;
  request_id: string;
  sale_number: string;
  payment_method: "cash" | "transfer" | "qris" | "other";
  subtotal: number;
  discount_amount: number;
  tax_rate: number;
  tax_amount: number;
  total: number;
  amount_paid: number;
  change_amount: number;
  total_cost: number;
  profit: number;
  created_at: string;
};

type SaleItem = {
  id: string;
  business_id: string;
  sale_id: string;
  product_id: string | null;
  product_name: string;
  sku: string;
  quantity: number;
  unit_price: number;
  unit_cost: number;
  line_total: number;
  line_cost: number;
  line_profit: number;
  created_at: string;
};

type CashierShift = {
  id: string;
  business_id: string;
  branch_id: string;
  cashier_id: string;
  opened_by: string;
  opening_cash: number;
  counted_cash: number | null;
  expected_cash: number | null;
  cash_difference: number | null;
  opening_note: string;
  closing_note: string;
  status: "open" | "closed";
  opened_at: string;
  closed_at: string | null;
  created_at: string;
};

type ExpenseCategory = {
  id: string;
  business_id: string;
  name: string;
  created_at: string;
};

type Expense = {
  id: string;
  business_id: string;
  request_id: string;
  branch_id: string;
  category_id: string | null;
  shift_id: string | null;
  created_by: string;
  amount: number;
  payment_method: "cash" | "transfer" | "qris" | "other";
  expense_date: string;
  description: string;
  receipt_path: string | null;
  created_at: string;
};

type Supplier = {
  id: string;
  business_id: string;
  name: string;
  phone: string;
  email: string;
  address: string;
  notes: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

type Purchase = {
  id: string;
  business_id: string;
  request_id: string;
  branch_id: string;
  supplier_id: string;
  created_by: string;
  purchase_number: string;
  status: "received" | "returned" | "partially_returned";
  payment_status: "unpaid" | "partial" | "paid";
  subtotal: number;
  paid_amount: number;
  note: string;
  purchased_at: string;
  created_at: string;
};

type PurchaseItem = {
  id: string;
  business_id: string;
  purchase_id: string;
  product_id: string;
  product_name: string;
  sku: string;
  quantity: number;
  returned_quantity: number;
  unit_cost: number;
  line_total: number;
  created_at: string;
};

type PurchasePayment = {
  id: string;
  business_id: string;
  request_id: string;
  purchase_id: string;
  received_by: string;
  amount: number;
  payment_method: "cash" | "transfer" | "qris" | "other";
  note: string;
  paid_at: string;
};

type BusinessAuditLog = {
  id: string;
  business_id: string;
  actor_id: string | null;
  action: string;
  entity: string;
  entity_id: string | null;
  details: Json;
  created_at: string;
};

type AttendanceRecord = {
  id: string; business_id: string; branch_id: string; user_id: string;
  attendance_date: string; check_in_at: string; check_out_at: string | null;
  note: string; photo_path: string | null; latitude: number | null;
  longitude: number | null; created_at: string; updated_at: string;
};

type LeaveRequest = {
  id: string; business_id: string; user_id: string; start_date: string;
  end_date: string; reason: string; status: "pending" | "approved" | "rejected" | "cancelled";
  reviewed_by: string | null; reviewed_at: string | null; review_note: string;
  created_at: string; updated_at: string;
};

export type Database = {
  public: {
    Tables: {
      businesses: Table<
        Business,
        { id?: string; name: string; slug: string },
        { name?: string; slug?: string }
      >;
      branches: Table<
        Branch,
        {
          id?: string;
          business_id: string;
          name: string;
          code: string;
          is_active?: boolean;
        },
        { name?: string; code?: string; is_active?: boolean }
      >;
      business_members: Table<
        Membership,
        {
          id?: string;
          business_id: string;
          user_id: string;
          role: string;
          status: string;
        },
        { role?: string; status?: string },
        [
          {
            foreignKeyName: "business_members_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
        ]
      >;
      product_categories: Table<
        Category,
        { id?: string; business_id: string; name: string },
        { name?: string }
      >;
      products: Table<
        Product,
        {
          id?: string;
          business_id: string;
          category_id?: string | null;
          name: string;
          sku: string;
          barcode?: string | null;
          cost_price?: number;
          selling_price: number;
          minimum_stock?: number;
          image_path?: string | null;
          description?: string;
          is_active?: boolean;
        },
        {
          category_id?: string | null;
          name?: string;
          sku?: string;
          barcode?: string | null;
          cost_price?: number;
          selling_price?: number;
          minimum_stock?: number;
          image_path?: string | null;
          description?: string;
          is_active?: boolean;
        },
        [
          {
            foreignKeyName: "products_category_id_business_id_fkey";
            columns: ["category_id", "business_id"];
            isOneToOne: false;
            referencedRelation: "product_categories";
            referencedColumns: ["id", "business_id"];
          },
        ]
      >;
      product_inventory: Table<
        Inventory,
        {
          id?: string;
          business_id: string;
          branch_id: string;
          product_id: string;
          quantity?: number;
        },
        { quantity?: number }
      >;
      stock_movements: Table<
        StockMovement,
        {
          id?: string;
          business_id: string;
          branch_id: string;
          product_id: string;
          changed_by: string;
          movement_type: "in" | "out" | "adjustment" | "sale";
          quantity_delta: number;
          reason: string;
          reference_id?: string | null;
        },
        never
      >;
      pos_settings: Table<
        PosSettings,
        {
          business_id: string;
          tax_rate?: number;
          store_name?: string;
          logo_path?: string | null;
          address?: string;
          phone?: string;
          currency?: string;
          discount_enabled?: boolean;
          receipt_width?: number;
          receipt_footer?: string;
        },
        {
          tax_rate?: number;
          store_name?: string;
          logo_path?: string | null;
          address?: string;
          phone?: string;
          currency?: string;
          discount_enabled?: boolean;
          receipt_width?: number;
          receipt_footer?: string;
          updated_at?: string;
        }
      >;
      sales: Table<Sale, never, never>;
      sale_items: Table<SaleItem, never, never>;
      pos_member_permissions: Table<
        { business_id: string; user_id: string; permissions: Json; updated_by: string; updated_at: string },
        never,
        never
      >;
      cashier_shifts: Table<CashierShift, never, never>;
      shift_cash_movements: Table<
        {
          id: string;
          business_id: string;
          shift_id: string;
          actor_id: string;
          movement_type: "cash_in" | "cash_out";
          amount: number;
          reason: string;
          created_at: string;
        },
        never,
        never
      >;
      expense_categories: Table<
        ExpenseCategory,
        { id?: string; business_id: string; name: string },
        { name?: string }
      >;
      expenses: Table<Expense, never, never>;
      suppliers: Table<
        Supplier,
        {
          id?: string;
          business_id: string;
          name: string;
          phone?: string;
          email?: string;
          address?: string;
          notes?: string;
          is_active?: boolean;
        },
        {
          name?: string;
          phone?: string;
          email?: string;
          address?: string;
          notes?: string;
          is_active?: boolean;
        }
      >;
      purchases: Table<Purchase, never, never>;
      purchase_items: Table<PurchaseItem, never, never>;
      purchase_payments: Table<PurchasePayment, never, never>;
      sales_returns: Table<
        {
          id: string;
          business_id: string;
          branch_id: string;
          sale_id: string;
          shift_id: string | null;
          processed_by: string;
          return_number: string;
          reason: string;
          refund_amount: number;
          refund_method: "cash" | "transfer" | "qris" | "other";
          created_at: string;
        },
        never,
        never
      >;
      sales_return_items: Table<
        {
          id: string;
          business_id: string;
          return_id: string;
          sale_item_id: string;
          product_id: string | null;
          product_name: string;
          quantity: number;
          unit_price: number;
          unit_cost: number;
          tax_refund_amount: number;
          restocked: boolean;
          created_at: string;
        },
        never,
        never
      >;
      purchase_returns: Table<
        {
          id: string;
          business_id: string;
          branch_id: string;
          purchase_id: string;
          processed_by: string;
          return_number: string;
          reason: string;
          refund_amount: number;
          refund_method: "cash" | "transfer" | "qris" | "other";
          created_at: string;
        },
        never,
        never
      >;
      purchase_return_items: Table<
        {
          id: string;
          business_id: string;
          return_id: string;
          purchase_item_id: string;
          product_id: string;
          product_name: string;
          quantity: number;
          unit_cost: number;
          created_at: string;
        },
        never,
        never
      >;
      attendance_records: Table<
        AttendanceRecord,
        { id?: string; business_id: string; branch_id: string; user_id: string; attendance_date?: string; check_in_at?: string; check_out_at?: string | null; note?: string; photo_path?: string | null; latitude?: number | null; longitude?: number | null },
        { check_out_at?: string | null; note?: string; updated_at?: string }
      >;
      leave_requests: Table<
        LeaveRequest,
        { id?: string; business_id: string; user_id: string; start_date: string; end_date: string; reason: string; status?: "pending" | "approved" | "rejected" | "cancelled"; reviewed_by?: string | null; reviewed_at?: string | null; review_note?: string },
        { status?: "pending" | "approved" | "rejected" | "cancelled"; reviewed_by?: string | null; reviewed_at?: string | null; review_note?: string; updated_at?: string }
      >;
      business_audit_logs: Table<BusinessAuditLog, never, never>;
    };
    Views: { [_ in never]: never };
    Functions: {
      create_business: {
        Args: {
          p_business_name: string;
          p_business_slug: string;
          p_branch_name: string;
          p_branch_code: string;
        };
        Returns: Json;
      };
      pos_adjust_stock: {
        Args: {
          p_business_id: string;
          p_branch_id: string;
          p_product_id: string;
          p_movement_type: "in" | "out" | "adjustment";
          p_quantity: number;
          p_reason: string;
        };
        Returns: Json;
      };
      pos_create_sale: {
        Args: {
          p_business_id: string;
          p_branch_id: string;
          p_request_id: string;
          p_items: Json;
          p_discount_amount: number;
          p_amount_paid: number;
          p_payment_method: "cash" | "transfer" | "qris" | "other";
        };
        Returns: {
          id: string;
          sale_number: string;
          total: number;
          change_amount: number;
        };
      };
      pos_dashboard: {
        Args: { p_business_id: string; p_branch_id: string };
        Returns: PosDashboard;
      };
      pos_my_permissions: {
        Args: { p_business_id: string };
        Returns: Json;
      };
      pos_list_employees: {
        Args: { p_business_id: string };
        Returns: Json;
      };
      pos_attendance_employee_directory: {
        Args: { p_business_id: string };
        Returns: { user_id: string; email: string; display_name: string }[];
      };
      pos_manage_employee: {
        Args: {
          p_business_id: string;
          p_email: string;
          p_role: string;
          p_active: boolean;
          p_permissions?: Json;
        };
        Returns: Json;
      };
      pos_open_shift: {
        Args: { p_business_id: string; p_branch_id: string; p_opening_cash: number; p_note?: string };
        Returns: Json;
      };
      pos_shift_cash: {
        Args: { p_business_id: string; p_shift_id: string; p_movement_type: "cash_in" | "cash_out"; p_amount: number; p_reason: string };
        Returns: Json;
      };
      pos_close_shift: {
        Args: { p_business_id: string; p_shift_id: string; p_counted_cash: number; p_note?: string };
        Returns: Json;
      };
      pos_shift_snapshot: {
        Args: { p_business_id: string; p_branch_id: string };
        Returns: Json;
      };
      pos_record_expense: {
        Args: {
          p_business_id: string;
          p_request_id: string;
          p_branch_id: string;
          p_category_id: string | null;
          p_amount: number;
          p_payment_method: "cash" | "transfer" | "qris" | "other";
          p_expense_date: string;
          p_description: string;
          p_receipt_path?: string | null;
        };
        Returns: Json;
      };
      pos_record_purchase: {
        Args: {
          p_business_id: string;
          p_request_id: string;
          p_branch_id: string;
          p_supplier_id: string;
          p_items: Json;
          p_paid_amount: number;
          p_payment_method: "cash" | "transfer" | "qris" | "other";
          p_note?: string;
        };
        Returns: Json;
      };
      pos_record_purchase_payment: {
        Args: {
          p_business_id: string;
          p_request_id: string;
          p_purchase_id: string;
          p_amount: number;
          p_payment_method: "cash" | "transfer" | "qris" | "other";
          p_note?: string;
        };
        Returns: Json;
      };
      pos_return_sale: {
        Args: {
          p_business_id: string;
          p_sale_id: string;
          p_items: Json;
          p_reason: string;
          p_refund_method?: "cash" | "transfer" | "qris" | "other";
          p_restock?: boolean;
        };
        Returns: Json;
      };
      pos_return_purchase: {
        Args: {
          p_business_id: string;
          p_purchase_id: string;
          p_items: Json;
          p_reason: string;
          p_refund_method?: "cash" | "transfer" | "qris" | "other";
        };
        Returns: Json;
      };
      pos_financial_report: {
        Args: { p_business_id: string; p_branch_id: string; p_start_date: string; p_end_date: string };
        Returns: PosFinancialReport;
      };
      pos_update_store_settings: {
        Args: {
          p_business_id: string;
          p_store_name: string;
          p_address: string;
          p_phone: string;
          p_currency: string;
          p_tax_rate: number;
          p_discount_enabled: boolean;
          p_receipt_width: number;
          p_receipt_footer: string;
          p_logo_path?: string | null;
        };
        Returns: Json;
      };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
