export type StockistCode = 'STK-RAD' | 'STK-VBR' | 'STK-VKP' | 'STK-VKA';

export interface Stockist {
  id: number;
  name: string;
  code: StockistCode;
  city: string;
  contact_person: string;
  phone: string;
  gstin: string;
}

export interface Product {
  id: number;
  name: string;
  code: string;
  ptr: number;
  category: string;
  unit: string;
  is_active: number;
  created_at: string;
}

export interface ProductWithStockSummary extends Product {
  total_opening: number;
  total_primary_qty: number;
  total_primary_amount: number;
  total_secondary_qty: number;
  total_secondary_amount: number;
  total_closing_stock: number;
  total_stock_value: number;
  total_pending_orders: number;
  stockist_breakdown: Array<{
    stockist_id: number;
    stockist_name: string;
    closing_stock: number;
    stock_value: number;
    primary_qty: number;
    secondary_qty: number;
  }>;
}

export interface PrimaryBillingRecord {
  id: number;
  stockist_id: number;
  stockist_name: string;
  product_id: number;
  product_name: string;
  product_code: string;
  ptr: number;
  billing_month: string;
  billing_date: string | null;
  is_date_estimated: number;
  opening_stock: number;
  primary_qty: number;
  primary_amount: number;
  total_available_stock: number;
  invoice_no: string;
  remarks: string;
  created_at: string;
}

export interface SecondarySaleRecord {
  id: number;
  stockist_id: number;
  stockist_name: string;
  product_id: number;
  product_name: string;
  product_code: string;
  ptr: number;
  sale_month: string;
  secondary_qty: number;
  secondary_amount: number;
  remarks: string;
  created_at: string;
}

export type LiquidationMode = 'FROM_SECONDARY' | 'SEPARATE';

export interface LiquidationRow {
  stockist_id: number;
  stockist_name: string;
  product_id: number;
  product_name: string;
  product_code: string;
  month: string;
  opening_stock: number;
  primary_qty: number;
  total_received_qty: number;
  secondary_qty: number;
  mode: LiquidationMode;
  liquidated_qty: number;
  remaining_qty: number;
  liquidation_pct: number;
  remarks: string;
}

export interface ClosingStockRow {
  stockist_id: number;
  stockist_name: string;
  product_id: number;
  product_name: string;
  product_code: string;
  category: string;
  ptr: number;
  opening_stock: number;
  primary_qty: number;
  total_available_stock: number;
  secondary_qty: number;
  returns_qty: number;
  adjustments_qty: number;
  closing_stock: number;
  closing_value: number;
}

export interface StockAdjustmentRecord {
  id: number;
  stockist_id: number;
  stockist_name: string;
  product_id: number;
  product_name: string;
  product_code: string;
  month: string;
  movement_type: 'RETURN' | 'ADJUSTMENT';
  qty: number;
  reason: string;
  entry_date: string;
  created_at: string;
}

export type OrderStatus = 'Pending' | 'Partial' | 'Supplied' | 'Cancelled';

export interface OrderRecord {
  id: number;
  order_date: string;
  stockist_id: number;
  stockist_name: string;
  product_id: number;
  product_name: string;
  product_code: string;
  ptr: number;
  order_qty: number;
  supplied_qty: number;
  pending_qty: number;
  pending_value: number;
  status: OrderStatus;
  order_ref: string;
  remarks: string;
  created_at: string;
}

export type AgeingBucket =
  | '0-30 Days'
  | '31-60 Days'
  | '61-90 Days'
  | '91-120 Days'
  | 'More than 120 Days'
  | 'Unknown Age';

export type DatePrecision = 'Exact' | 'Estimated' | 'Unknown';

export interface AgeingLotRow {
  lot_id: string;
  source_type: 'OPENING' | 'PRIMARY' | 'RETURN';
  product_id: number;
  product_name: string;
  product_code: string;
  category: string;
  ptr: number;
  stockist_id: number;
  stockist_name: string;
  qty_received: number;
  remaining_stock: number;
  remaining_value: number;
  billing_month: string;
  receipt_date: string | null;
  age_days: number | null;
  age_months: number | null;
  bucket: AgeingBucket;
  date_precision: DatePrecision;
  invoice_no: string;
}

export interface AgeingSummary {
  buckets: Array<{
    bucket: AgeingBucket;
    lot_count: number;
    total_qty: number;
    total_value: number;
  }>;
  lots: AgeingLotRow[];
  reference_date: string;
}

export interface ProductPerformanceItem {
  product_id: number;
  product_name: string;
  product_code: string;
  category: string;
  ptr: number;
  primary_qty: number;
  secondary_qty: number;
  secondary_amount: number;
  prev_month_secondary_qty: number;
  latest_month_secondary_qty: number;
  mom_growth_pct: number | null;
  closing_stock: number;
  closing_value: number;
  liquidation_pct: number;
  max_age_days: number | null;
  months_of_cover: number | null;
  classification: 'Fast Moving' | 'Moderate' | 'Slow Moving';
  slow_reasons: string[];
}

export interface MonthlyComparisonPoint {
  month: string;
  primary_qty: number;
  primary_amount: number;
  secondary_qty: number;
  secondary_amount: number;
  liquidated_qty: number;
}

export interface PerformanceAnalytics {
  fast_moving_top10: ProductPerformanceItem[];
  slow_moving: ProductPerformanceItem[];
  zero_secondary_sales: ProductPerformanceItem[];
  all_products: ProductPerformanceItem[];
  monthly_comparison: MonthlyComparisonPoint[];
  latest_month: string;
  previous_month: string;
}

export interface DashboardResponse {
  stockists: Stockist[];
  selected_stockist_id: number | null;
  selected_month: string;
  available_months: string[];
  kpis: {
    total_primary_qty: number;
    total_primary_amount: number;
    total_secondary_qty: number;
    total_secondary_amount: number;
    total_liquidated_qty: number;
    total_received_qty: number;
    liquidation_pct: number;
    total_closing_stock: number;
    total_stock_value: number;
    total_orders: number;
    pending_order_count: number;
    pending_order_qty: number;
    pending_order_value: number;
    old_stock_90_plus_qty: number;
    old_stock_120_plus_qty: number;
    old_stock_alert_count: number;
  };
  stockist_comparison: Array<{
    stockist_id: number;
    stockist_name: string;
    primary_qty: number;
    primary_amount: number;
    secondary_qty: number;
    secondary_amount: number;
    liquidated_qty: number;
    liquidation_pct: number;
    closing_stock: number;
    stock_value: number;
    pending_order_qty: number;
    old_stock_120_plus_qty: number;
  }>;
  monthly_trend: MonthlyComparisonPoint[];
  fast_moving_preview: ProductPerformanceItem[];
  slow_moving_preview: ProductPerformanceItem[];
  old_stock_alerts: AgeingLotRow[];
}

export interface ProductSearchResult {
  query: string;
  matches: Array<{
    product: Product;
    combined: {
      primary_qty: number;
      primary_amount: number;
      secondary_qty: number;
      secondary_amount: number;
      liquidated_qty: number;
      liquidation_pct: number;
      closing_stock: number;
      closing_value: number;
      pending_order_qty: number;
      max_age_days: number | null;
      max_age_months: number | null;
      ageing_status: string;
    };
    by_stockist: Array<{
      stockist_id: number;
      stockist_name: string;
      opening_stock: number;
      primary_qty: number;
      primary_amount: number;
      secondary_qty: number;
      secondary_amount: number;
      liquidated_qty: number;
      liquidation_pct: number;
      closing_stock: number;
      closing_value: number;
      pending_order_qty: number;
      pending_order_status: string;
      max_age_days: number | null;
      max_age_months: number | null;
      age_bucket: AgeingBucket | 'No Stock';
      date_precision: DatePrecision | 'N/A';
      oldest_billing_month: string | null;
    }>;
  }>;
}

export type ImportRecordType = 'primary_billing' | 'secondary_sales' | 'closing_stock' | 'order';

export interface ExtractedImportRow {
  row_id: string;
  record_type: ImportRecordType;
  stockist_name_raw: string;
  stockist_id: number | null;
  product_name_raw: string;
  product_id: number | null;
  billing_month: string;
  receipt_date: string;
  opening_stock: number | null;
  primary_billing_qty: number | null;
  secondary_sales_qty: number | null;
  closing_stock_qty: number | null;
  order_qty: number | null;
  stock_quantity: number | null;
  amount: number | null;
  confidence: 'high' | 'medium' | 'low';
  uncertain: boolean;
  confirmed: boolean;
  notes: string;
}

export interface BackupEntry {
  filename: string;
  size_bytes: number;
  created_at: string;
  reason: string;
}
