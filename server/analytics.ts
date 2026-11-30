import { db } from './db.ts';
import type {
  AgeingBucket,
  AgeingLotRow,
  AgeingSummary,
  ClosingStockRow,
  DashboardResponse,
  DatePrecision,
  LiquidationMode,
  LiquidationRow,
  MonthlyComparisonPoint,
  OrderRecord,
  PerformanceAnalytics,
  Product,
  ProductPerformanceItem,
  ProductSearchResult,
  Stockist,
} from '../src/types/pharma.ts';

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function getAllStockists(): Stockist[] {
  return db.prepare('SELECT * FROM stockists ORDER BY id ASC').all() as Stockist[];
}

export function getAllProducts(): Product[] {
  return db.prepare('SELECT * FROM products ORDER BY name ASC').all() as Product[];
}

export function getAvailableMonths(): string[] {
  const rows = db
    .prepare(`
      SELECT DISTINCT month FROM (
        SELECT month FROM opening_balances
        UNION
        SELECT billing_month AS month FROM primary_billings
        UNION
        SELECT sale_month AS month FROM secondary_sales
        UNION
        SELECT month FROM stock_movements_extra
        UNION
        SELECT month FROM liquidation_entries
      )
      WHERE month IS NOT NULL AND month != ''
      ORDER BY month ASC
    `)
    .all() as Array<{ month: string }>;

  const currentMonth = getTodayIso().slice(0, 7);
  const set = new Set(rows.map((r) => r.month));
  if (!set.has(currentMonth)) {
    set.add(currentMonth);
  }
  return Array.from(set).sort();
}

interface MonthSlot {
  month: string;
  opening_stock: number;
  primary_qty: number;
  primary_amount: number;
  secondary_qty: number;
  secondary_amount: number;
  returns_qty: number;
  adjustments_qty: number;
  closing_stock: number;
  liquidation_mode: LiquidationMode;
  liquidated_qty: number;
  liquidation_remarks: string;
}

interface PairLedger {
  stockist: Stockist;
  product: Product;
  months: Map<string, MonthSlot>;
  orderedMonths: string[];
}

function buildAllPairLedgers(upToMonth?: string): PairLedger[] {
  const stockists = getAllStockists();
  const products = getAllProducts();
  const allMonths = getAvailableMonths();
  const filteredMonths =
    upToMonth && upToMonth !== 'ALL' && /^\d{4}-\d{2}$/.test(upToMonth)
      ? allMonths.filter((m) => m <= upToMonth)
      : allMonths;

  const openings = db.prepare('SELECT * FROM opening_balances').all() as Array<{
    stockist_id: number;
    product_id: number;
    month: string;
    opening_qty: number;
  }>;
  const primaries = db
    .prepare(`
      SELECT stockist_id, product_id, billing_month, SUM(primary_qty) as qty, SUM(primary_amount) as amt
      FROM primary_billings
      GROUP BY stockist_id, product_id, billing_month
    `)
    .all() as Array<{
    stockist_id: number;
    product_id: number;
    billing_month: string;
    qty: number;
    amt: number;
  }>;
  const secondaries = db
    .prepare(`
      SELECT stockist_id, product_id, sale_month, SUM(secondary_qty) as qty, SUM(secondary_amount) as amt
      FROM secondary_sales
      GROUP BY stockist_id, product_id, sale_month
    `)
    .all() as Array<{
    stockist_id: number;
    product_id: number;
    sale_month: string;
    qty: number;
    amt: number;
  }>;
  const extras = db
    .prepare(`
      SELECT stockist_id, product_id, month, movement_type, SUM(qty) as qty
      FROM stock_movements_extra
      GROUP BY stockist_id, product_id, month, movement_type
    `)
    .all() as Array<{
    stockist_id: number;
    product_id: number;
    month: string;
    movement_type: 'RETURN' | 'ADJUSTMENT';
    qty: number;
  }>;
  const liquidations = db.prepare('SELECT * FROM liquidation_entries').all() as Array<{
    stockist_id: number;
    product_id: number;
    month: string;
    mode: LiquidationMode;
    manual_liquidated_qty: number;
    remarks: string;
  }>;

  const key = (sid: number, pid: number, m: string) => `${sid}:${pid}:${m}`;
  const openMap = new Map(openings.map((o) => [key(o.stockist_id, o.product_id, o.month), o.opening_qty]));
  const priMap = new Map(primaries.map((p) => [key(p.stockist_id, p.product_id, p.billing_month), p]));
  const secMap = new Map(secondaries.map((s) => [key(s.stockist_id, s.product_id, s.sale_month), s]));
  const retMap = new Map<string, number>();
  const adjMap = new Map<string, number>();
  for (const e of extras) {
    const k = key(e.stockist_id, e.product_id, e.month);
    if (e.movement_type === 'RETURN') retMap.set(k, e.qty);
    else adjMap.set(k, e.qty);
  }
  const liqMap = new Map(liquidations.map((l) => [key(l.stockist_id, l.product_id, l.month), l]));

  const ledgers: PairLedger[] = [];

  for (const stockist of stockists) {
    for (const product of products) {
      const monthsMap = new Map<string, MonthSlot>();
      let runningClosing = 0;

      for (const month of filteredMonths) {
        const k = key(stockist.id, product.id, month);
        const explicitOpen = openMap.get(k);
        const opening_stock = explicitOpen !== undefined ? explicitOpen : runningClosing;
        const pri = priMap.get(k);
        const sec = secMap.get(k);
        const returns_qty = retMap.get(k) ?? 0;
        const adjustments_qty = adjMap.get(k) ?? 0;
        const primary_qty = pri?.qty ?? 0;
        const primary_amount = pri?.amt ?? 0;
        const secondary_qty = sec?.qty ?? 0;
        const secondary_amount = sec?.amt ?? 0;

        const closing_stock = opening_stock + primary_qty - secondary_qty + returns_qty - adjustments_qty;

        const liqOverride = liqMap.get(k);
        const liquidation_mode: LiquidationMode = liqOverride?.mode === 'SEPARATE' ? 'SEPARATE' : 'FROM_SECONDARY';
        const liquidated_qty =
          liquidation_mode === 'SEPARATE' ? liqOverride?.manual_liquidated_qty ?? 0 : secondary_qty;

        monthsMap.set(month, {
          month,
          opening_stock,
          primary_qty,
          primary_amount,
          secondary_qty,
          secondary_amount,
          returns_qty,
          adjustments_qty,
          closing_stock,
          liquidation_mode,
          liquidated_qty,
          liquidation_remarks: liqOverride?.remarks ?? '',
        });

        runningClosing = closing_stock;
      }

      ledgers.push({
        stockist,
        product,
        months: monthsMap,
        orderedMonths: filteredMonths,
      });
    }
  }

  return ledgers;
}

function resolveTargetMonths(allMonths: string[], monthFilter?: string): string[] {
  if (!monthFilter || monthFilter === 'ALL') return allMonths;
  if (/^\d{4}$/.test(monthFilter)) {
    return allMonths.filter((m) => m.startsWith(monthFilter + '-'));
  }
  return allMonths.filter((m) => m === monthFilter);
}

export function getClosingStockReport(params: {
  stockistId?: number | null;
  productId?: number | null;
  month?: string;
}): ClosingStockRow[] {
  const monthFilter = params.month || 'ALL';
  const upToMonth = /^\d{4}-\d{2}$/.test(monthFilter) ? monthFilter : undefined;
  const ledgers = buildAllPairLedgers(upToMonth);
  const rows: ClosingStockRow[] = [];

  for (const ledger of ledgers) {
    if (params.stockistId && ledger.stockist.id !== params.stockistId) continue;
    if (params.productId && ledger.product.id !== params.productId) continue;

    const targetMonths = resolveTargetMonths(ledger.orderedMonths, monthFilter);
    if (targetMonths.length === 0) continue;

    if (targetMonths.length === 1) {
      const slot = ledger.months.get(targetMonths[0]);
      if (!slot) continue;
      if (
        slot.opening_stock === 0 &&
        slot.primary_qty === 0 &&
        slot.secondary_qty === 0 &&
        slot.returns_qty === 0 &&
        slot.adjustments_qty === 0 &&
        slot.closing_stock === 0
      ) {
        continue;
      }
      rows.push({
        stockist_id: ledger.stockist.id,
        stockist_name: ledger.stockist.name,
        product_id: ledger.product.id,
        product_name: ledger.product.name,
        product_code: ledger.product.code,
        category: ledger.product.category,
        ptr: ledger.product.ptr,
        opening_stock: slot.opening_stock,
        primary_qty: slot.primary_qty,
        total_available_stock: slot.opening_stock + slot.primary_qty,
        secondary_qty: slot.secondary_qty,
        returns_qty: slot.returns_qty,
        adjustments_qty: slot.adjustments_qty,
        closing_stock: slot.closing_stock,
        closing_value: Math.round(slot.closing_stock * ledger.product.ptr * 100) / 100,
      });
    } else {
      // Multi-month / ALL cumulative position
      const firstSlot = ledger.months.get(targetMonths[0]);
      const lastSlot = ledger.months.get(targetMonths[targetMonths.length - 1]);
      if (!firstSlot || !lastSlot) continue;

      let primary_qty = 0;
      let secondary_qty = 0;
      let returns_qty = 0;
      let adjustments_qty = 0;
      for (const m of targetMonths) {
        const s = ledger.months.get(m);
        if (!s) continue;
        primary_qty += s.primary_qty;
        secondary_qty += s.secondary_qty;
        returns_qty += s.returns_qty;
        adjustments_qty += s.adjustments_qty;
      }
      const opening_stock = firstSlot.opening_stock;
      const closing_stock = lastSlot.closing_stock;
      if (
        opening_stock === 0 &&
        primary_qty === 0 &&
        secondary_qty === 0 &&
        returns_qty === 0 &&
        adjustments_qty === 0 &&
        closing_stock === 0
      ) {
        continue;
      }
      rows.push({
        stockist_id: ledger.stockist.id,
        stockist_name: ledger.stockist.name,
        product_id: ledger.product.id,
        product_name: ledger.product.name,
        product_code: ledger.product.code,
        category: ledger.product.category,
        ptr: ledger.product.ptr,
        opening_stock,
        primary_qty,
        total_available_stock: opening_stock + primary_qty,
        secondary_qty,
        returns_qty,
        adjustments_qty,
        closing_stock,
        closing_value: Math.round(closing_stock * ledger.product.ptr * 100) / 100,
      });
    }
  }

  return rows;
}

export function getLiquidationReport(params: {
  stockistId?: number | null;
  productId?: number | null;
  month?: string;
}): LiquidationRow[] {
  const monthFilter = params.month || 'ALL';
  const upToMonth = /^\d{4}-\d{2}$/.test(monthFilter) ? monthFilter : undefined;
  const ledgers = buildAllPairLedgers(upToMonth);
  const rows: LiquidationRow[] = [];

  for (const ledger of ledgers) {
    if (params.stockistId && ledger.stockist.id !== params.stockistId) continue;
    if (params.productId && ledger.product.id !== params.productId) continue;

    const targetMonths = resolveTargetMonths(ledger.orderedMonths, monthFilter);
    if (targetMonths.length === 0) continue;

    if (targetMonths.length === 1) {
      const slot = ledger.months.get(targetMonths[0]);
      if (!slot) continue;
      const totalReceived = slot.opening_stock + slot.primary_qty;
      if (totalReceived === 0 && slot.liquidated_qty === 0 && slot.secondary_qty === 0) continue;
      const remaining = Math.max(0, totalReceived - slot.liquidated_qty);
      const pct = totalReceived > 0 ? Math.round((slot.liquidated_qty / totalReceived) * 1000) / 10 : 0;
      rows.push({
        stockist_id: ledger.stockist.id,
        stockist_name: ledger.stockist.name,
        product_id: ledger.product.id,
        product_name: ledger.product.name,
        product_code: ledger.product.code,
        month: slot.month,
        opening_stock: slot.opening_stock,
        primary_qty: slot.primary_qty,
        total_received_qty: totalReceived,
        secondary_qty: slot.secondary_qty,
        mode: slot.liquidation_mode,
        liquidated_qty: slot.liquidated_qty,
        remaining_qty: remaining,
        liquidation_pct: pct,
        remarks: slot.liquidation_remarks,
      });
    } else {
      const firstSlot = ledger.months.get(targetMonths[0]);
      if (!firstSlot) continue;
      let primary_qty = 0;
      let secondary_qty = 0;
      let liquidated_qty = 0;
      let hasSeparate = false;
      for (const m of targetMonths) {
        const s = ledger.months.get(m);
        if (!s) continue;
        primary_qty += s.primary_qty;
        secondary_qty += s.secondary_qty;
        liquidated_qty += s.liquidated_qty;
        if (s.liquidation_mode === 'SEPARATE') hasSeparate = true;
      }
      const totalReceived = firstSlot.opening_stock + primary_qty;
      if (totalReceived === 0 && liquidated_qty === 0 && secondary_qty === 0) continue;
      const remaining = Math.max(0, totalReceived - liquidated_qty);
      const pct = totalReceived > 0 ? Math.round((liquidated_qty / totalReceived) * 1000) / 10 : 0;
      rows.push({
        stockist_id: ledger.stockist.id,
        stockist_name: ledger.stockist.name,
        product_id: ledger.product.id,
        product_name: ledger.product.name,
        product_code: ledger.product.code,
        month: monthFilter === 'ALL' ? 'Cumulative' : monthFilter,
        opening_stock: firstSlot.opening_stock,
        primary_qty,
        total_received_qty: totalReceived,
        secondary_qty,
        mode: hasSeparate ? 'SEPARATE' : 'FROM_SECONDARY',
        liquidated_qty,
        remaining_qty: remaining,
        liquidation_pct: pct,
        remarks: hasSeparate ? 'Includes manual separate liquidation' : 'Auto-linked to secondary sales',
      });
    }
  }

  return rows;
}

function classifyAgeBucket(days: number | null): AgeingBucket {
  if (days === null) return 'Unknown Age';
  if (days <= 30) return '0-30 Days';
  if (days <= 60) return '31-60 Days';
  if (days <= 90) return '61-90 Days';
  if (days <= 120) return '91-120 Days';
  return 'More than 120 Days';
}

export function computeStockAgeing(params: {
  stockistId?: number | null;
  productId?: number | null;
  bucket?: AgeingBucket | 'ALL';
  referenceDate?: string;
}): AgeingSummary {
  const refDateStr = params.referenceDate || getTodayIso();
  const refMs = new Date(refDateStr + 'T00:00:00Z').getTime();

  const stockists = getAllStockists();
  const products = getAllProducts();
  const stockistMap = new Map(stockists.map((s) => [s.id, s]));
  const productMap = new Map(products.map((p) => [p.id, p]));

  const openings = db
    .prepare('SELECT * FROM opening_balances ORDER BY month ASC, id ASC')
    .all() as Array<{
    id: number;
    stockist_id: number;
    product_id: number;
    month: string;
    opening_qty: number;
    receipt_date: string | null;
    is_date_estimated: number;
  }>;

  const primaries = db
    .prepare(`SELECT * FROM primary_billings ORDER BY COALESCE(billing_date, billing_month || '-15') ASC, id ASC`)
    .all() as Array<{
    id: number;
    stockist_id: number;
    product_id: number;
    billing_month: string;
    billing_date: string | null;
    is_date_estimated: number;
    primary_qty: number;
    invoice_no: string;
  }>;

  const returns = db
    .prepare(`SELECT * FROM stock_movements_extra WHERE movement_type = 'RETURN' ORDER BY entry_date ASC, id ASC`)
    .all() as Array<{
    id: number;
    stockist_id: number;
    product_id: number;
    month: string;
    qty: number;
    entry_date: string;
  }>;

  const secondaries = db
    .prepare(`
      SELECT stockist_id, product_id, SUM(secondary_qty) as qty
      FROM secondary_sales
      GROUP BY stockist_id, product_id
    `)
    .all() as Array<{ stockist_id: number; product_id: number; qty: number }>;

  const adjustments = db
    .prepare(`
      SELECT stockist_id, product_id, SUM(qty) as qty
      FROM stock_movements_extra
      WHERE movement_type = 'ADJUSTMENT'
      GROUP BY stockist_id, product_id
    `)
    .all() as Array<{ stockist_id: number; product_id: number; qty: number }>;

  const outboundMap = new Map<string, number>();
  for (const s of secondaries) {
    const k = `${s.stockist_id}:${s.product_id}`;
    outboundMap.set(k, (outboundMap.get(k) ?? 0) + s.qty);
  }
  for (const a of adjustments) {
    const k = `${a.stockist_id}:${a.product_id}`;
    outboundMap.set(k, (outboundMap.get(k) ?? 0) + a.qty);
  }

  interface RawLot {
    lot_id: string;
    source_type: 'OPENING' | 'PRIMARY' | 'RETURN';
    stockist_id: number;
    product_id: number;
    qty: number;
    billing_month: string;
    receipt_date: string | null;
    is_date_estimated: number;
    invoice_no: string;
    sort_key: string;
  }

  const pairLots = new Map<string, RawLot[]>();
  const pushLot = (lot: RawLot) => {
    if (lot.qty <= 0) return;
    const k = `${lot.stockist_id}:${lot.product_id}`;
    const arr = pairLots.get(k) || [];
    arr.push(lot);
    pairLots.set(k, arr);
  };

  for (const o of openings) {
    pushLot({
      lot_id: `OPN-${o.id}`,
      source_type: 'OPENING',
      stockist_id: o.stockist_id,
      product_id: o.product_id,
      qty: o.opening_qty,
      billing_month: o.month,
      receipt_date: o.receipt_date,
      is_date_estimated: o.is_date_estimated,
      invoice_no: 'Opening Balance',
      sort_key: o.receipt_date || `${o.month}-01`,
    });
  }

  for (const p of primaries) {
    pushLot({
      lot_id: `PRI-${p.id}`,
      source_type: 'PRIMARY',
      stockist_id: p.stockist_id,
      product_id: p.product_id,
      qty: p.primary_qty,
      billing_month: p.billing_month,
      receipt_date: p.billing_date,
      is_date_estimated: p.is_date_estimated,
      invoice_no: p.invoice_no || `BILL-${p.id}`,
      sort_key: p.billing_date || `${p.billing_month}-15`,
    });
  }

  for (const r of returns) {
    pushLot({
      lot_id: `RET-${r.id}`,
      source_type: 'RETURN',
      stockist_id: r.stockist_id,
      product_id: r.product_id,
      qty: r.qty,
      billing_month: r.month,
      receipt_date: r.entry_date,
      is_date_estimated: 0,
      invoice_no: 'Stock Return',
      sort_key: r.entry_date || `${r.month}-20`,
    });
  }

  const lots: AgeingLotRow[] = [];

  for (const [k, rawLots] of pairLots.entries()) {
    const [sidStr, pidStr] = k.split(':');
    const sid = Number(sidStr);
    const pid = Number(pidStr);
    if (params.stockistId && sid !== params.stockistId) continue;
    if (params.productId && pid !== params.productId) continue;

    const stockist = stockistMap.get(sid);
    const product = productMap.get(pid);
    if (!stockist || !product) continue;

    rawLots.sort((a, b) => a.sort_key.localeCompare(b.sort_key));
    let outboundRemaining = outboundMap.get(k) ?? 0;

    for (const lot of rawLots) {
      let remaining = lot.qty;
      if (outboundRemaining > 0) {
        const consumed = Math.min(remaining, outboundRemaining);
        remaining -= consumed;
        outboundRemaining -= consumed;
      }

      if (remaining <= 0) continue;

      let age_days: number | null = null;
      let age_months: number | null = null;
      let date_precision: DatePrecision = 'Unknown';

      if (lot.receipt_date && lot.is_date_estimated === 0) {
        const lotMs = new Date(lot.receipt_date + 'T00:00:00Z').getTime();
        if (!Number.isNaN(lotMs)) {
          age_days = Math.max(0, Math.floor((refMs - lotMs) / 86400000));
          age_months = Number((age_days / 30.4375).toFixed(1));
          date_precision = 'Exact';
        }
      } else if (lot.billing_month && /^\d{4}-\d{2}$/.test(lot.billing_month) && lot.source_type !== 'OPENING') {
        // Billing month known, exact receipt day unavailable -> estimated age from mid-month
        const estMs = new Date(`${lot.billing_month}-15T00:00:00Z`).getTime();
        if (!Number.isNaN(estMs)) {
          age_days = Math.max(0, Math.floor((refMs - estMs) / 86400000));
          age_months = Number((age_days / 30.4375).toFixed(1));
          date_precision = 'Estimated';
        }
      } else if (lot.source_type === 'OPENING' && lot.is_date_estimated === 1 && !lot.receipt_date) {
        // Legacy opening stock without original historical receipt date -> Unknown
        age_days = null;
        age_months = null;
        date_precision = 'Unknown';
      }

      const bucket = classifyAgeBucket(age_days);
      if (params.bucket && params.bucket !== 'ALL' && bucket !== params.bucket) continue;

      lots.push({
        lot_id: lot.lot_id,
        source_type: lot.source_type,
        product_id: product.id,
        product_name: product.name,
        product_code: product.code,
        category: product.category,
        ptr: product.ptr,
        stockist_id: stockist.id,
        stockist_name: stockist.name,
        qty_received: lot.qty,
        remaining_stock: Math.round(remaining * 100) / 100,
        remaining_value: Math.round(remaining * product.ptr * 100) / 100,
        billing_month: lot.billing_month,
        receipt_date: lot.receipt_date,
        age_days,
        age_months,
        bucket,
        date_precision,
        invoice_no: lot.invoice_no,
      });
    }
  }

  lots.sort((a, b) => (b.age_days ?? 9999) - (a.age_days ?? 9999));

  const orderedBuckets: AgeingBucket[] = [
    '0-30 Days',
    '31-60 Days',
    '61-90 Days',
    '91-120 Days',
    'More than 120 Days',
    'Unknown Age',
  ];

  // Calculate bucket summaries across ALL lots matching stockist/product (even if filtered by bucket)
  const bucketTotals = new Map<AgeingBucket, { lot_count: number; total_qty: number; total_value: number }>();
  for (const b of orderedBuckets) {
    bucketTotals.set(b, { lot_count: 0, total_qty: 0, total_value: 0 });
  }
  for (const l of lots) {
    const cur = bucketTotals.get(l.bucket)!;
    cur.lot_count += 1;
    cur.total_qty += l.remaining_stock;
    cur.total_value = Math.round((cur.total_value + l.remaining_value) * 100) / 100;
  }

  return {
    buckets: orderedBuckets.map((bucket) => ({
      bucket,
      ...bucketTotals.get(bucket)!,
    })),
    lots,
    reference_date: refDateStr,
  };
}

export function computePerformanceAnalytics(params: {
  stockistId?: number | null;
  month?: string;
}): PerformanceAnalytics {
  const allMonths = getAvailableMonths();
  const latestMonth = allMonths[allMonths.length - 1] || getTodayIso().slice(0, 7);
  const previousMonth = allMonths.length >= 2 ? allMonths[allMonths.length - 2] : latestMonth;

  const closingRows = getClosingStockReport({ stockistId: params.stockistId, month: params.month || 'ALL' });
  const liqRows = getLiquidationReport({ stockistId: params.stockistId, month: params.month || 'ALL' });
  const ageing = computeStockAgeing({ stockistId: params.stockistId });
  const products = getAllProducts();

  // Monthly comparison series across all months
  const ledgers = buildAllPairLedgers();
  const monthlySeriesMap = new Map<string, MonthlyComparisonPoint>();
  for (const m of allMonths) {
    monthlySeriesMap.set(m, {
      month: m,
      primary_qty: 0,
      primary_amount: 0,
      secondary_qty: 0,
      secondary_amount: 0,
      liquidated_qty: 0,
    });
  }

  const productMonthSec = new Map<string, number>();

  for (const ledger of ledgers) {
    if (params.stockistId && ledger.stockist.id !== params.stockistId) continue;
    for (const m of allMonths) {
      const slot = ledger.months.get(m);
      if (!slot) continue;
      const point = monthlySeriesMap.get(m)!;
      point.primary_qty += slot.primary_qty;
      point.primary_amount = Math.round((point.primary_amount + slot.primary_amount) * 100) / 100;
      point.secondary_qty += slot.secondary_qty;
      point.secondary_amount = Math.round((point.secondary_amount + slot.secondary_amount) * 100) / 100;
      point.liquidated_qty += slot.liquidated_qty;

      const pmKey = `${ledger.product.id}:${m}`;
      productMonthSec.set(pmKey, (productMonthSec.get(pmKey) ?? 0) + slot.secondary_qty);
    }
  }

  const maxAgeByProd = new Map<number, number>();
  for (const lot of ageing.lots) {
    if (lot.age_days !== null) {
      const prev = maxAgeByProd.get(lot.product_id) ?? 0;
      if (lot.age_days > prev) maxAgeByProd.set(lot.product_id, lot.age_days);
    }
  }

  const items: ProductPerformanceItem[] = products.map((product) => {
    const pClosings = closingRows.filter((r) => r.product_id === product.id);
    const pLiqs = liqRows.filter((r) => r.product_id === product.id);

    const primary_qty = pClosings.reduce((s, r) => s + r.primary_qty, 0);
    const secondary_qty = pClosings.reduce((s, r) => s + r.secondary_qty, 0);
    const secondary_amount = Math.round(secondary_qty * product.ptr * 100) / 100;
    const closing_stock = pClosings.reduce((s, r) => s + r.closing_stock, 0);
    const closing_value = Math.round(closing_stock * product.ptr * 100) / 100;

    const totalReceived = pLiqs.reduce((s, r) => s + r.total_received_qty, 0);
    const totalLiquidated = pLiqs.reduce((s, r) => s + r.liquidated_qty, 0);
    const liquidation_pct = totalReceived > 0 ? Math.round((totalLiquidated / totalReceived) * 1000) / 10 : 0;

    const prev_month_secondary_qty = productMonthSec.get(`${product.id}:${previousMonth}`) ?? 0;
    const latest_month_secondary_qty = productMonthSec.get(`${product.id}:${latestMonth}`) ?? 0;
    const mom_growth_pct =
      prev_month_secondary_qty > 0
        ? Math.round(((latest_month_secondary_qty - prev_month_secondary_qty) / prev_month_secondary_qty) * 1000) / 10
        : latest_month_secondary_qty > 0
          ? 100
          : null;

    const monthsCount = Math.max(1, allMonths.length);
    const avgMonthlySec = secondary_qty / monthsCount;
    const months_of_cover = avgMonthlySec > 0 ? Number((closing_stock / avgMonthlySec).toFixed(1)) : closing_stock > 0 ? 99 : 0;
    const max_age_days = maxAgeByProd.get(product.id) ?? null;

    const slow_reasons: string[] = [];
    if (secondary_qty === 0 && (closing_stock > 0 || primary_qty > 0)) {
      slow_reasons.push('Zero secondary sales');
    } else if (secondary_qty > 0 && secondary_qty < 60) {
      slow_reasons.push('Low secondary sales volume');
    }
    if (max_age_days !== null && max_age_days > 90 && closing_stock > 0) {
      slow_reasons.push(`Stock lying ${max_age_days} days`);
    }
    if (closing_stock > 50 && (months_of_cover === null || months_of_cover >= 3)) {
      slow_reasons.push('High closing stock with low movement');
    }

    let classification: 'Fast Moving' | 'Moderate' | 'Slow Moving' = 'Moderate';
    if (slow_reasons.length > 0 && secondary_qty < 150) {
      classification = 'Slow Moving';
    } else if (secondary_qty >= 200 || (liquidation_pct >= 75 && secondary_qty >= 100)) {
      classification = 'Fast Moving';
    }

    return {
      product_id: product.id,
      product_name: product.name,
      product_code: product.code,
      category: product.category,
      ptr: product.ptr,
      primary_qty,
      secondary_qty,
      secondary_amount,
      prev_month_secondary_qty,
      latest_month_secondary_qty,
      mom_growth_pct,
      closing_stock,
      closing_value,
      liquidation_pct,
      max_age_days,
      months_of_cover,
      classification,
      slow_reasons,
    };
  });

  const fast_moving_top10 = [...items]
    .filter((i) => i.secondary_qty > 0)
    .sort((a, b) => b.secondary_qty - a.secondary_qty)
    .slice(0, 10);

  const zero_secondary_sales = items.filter((i) => i.secondary_qty === 0);
  const slow_moving = items
    .filter((i) => i.classification === 'Slow Moving' || i.slow_reasons.length > 0)
    .sort((a, b) => a.secondary_qty - b.secondary_qty || (b.max_age_days ?? 0) - (a.max_age_days ?? 0));

  return {
    fast_moving_top10,
    slow_moving,
    zero_secondary_sales,
    all_products: items.sort((a, b) => b.secondary_qty - a.secondary_qty),
    monthly_comparison: Array.from(monthlySeriesMap.values()),
    latest_month: latestMonth,
    previous_month: previousMonth,
  };
}

export function getDashboardData(params: {
  stockistId?: number | null;
  month?: string;
}): DashboardResponse {
  const stockists = getAllStockists();
  const available_months = getAvailableMonths();
  const selected_month = params.month || 'ALL';
  const selected_stockist_id = params.stockistId ?? null;

  const closings = getClosingStockReport({ stockistId: selected_stockist_id, month: selected_month });
  const liqs = getLiquidationReport({ stockistId: selected_stockist_id, month: selected_month });
  const ageing = computeStockAgeing({ stockistId: selected_stockist_id });
  const perf = computePerformanceAnalytics({ stockistId: selected_stockist_id, month: selected_month });

  // Orders query
  const ordersQuery = selected_stockist_id
    ? db.prepare(`SELECT o.*, p.ptr FROM orders o JOIN products p ON p.id = o.product_id WHERE o.stockist_id = ?`).all(selected_stockist_id)
    : db.prepare(`SELECT o.*, p.ptr FROM orders o JOIN products p ON p.id = o.product_id`).all();

  const orders = ordersQuery as Array<{
    stockist_id: number;
    order_qty: number;
    supplied_qty: number;
    status: string;
    ptr: number;
  }>;

  const activePendingOrders = orders.filter((o) => o.status === 'Pending' || o.status === 'Partial');
  const pending_order_qty = activePendingOrders.reduce((s, o) => s + Math.max(0, o.order_qty - o.supplied_qty), 0);
  const pending_order_value = activePendingOrders.reduce(
    (s, o) => s + Math.max(0, o.order_qty - o.supplied_qty) * o.ptr,
    0
  );

  // Primary & Secondary exact amounts from tables when filtered
  const total_primary_qty = closings.reduce((s, r) => s + r.primary_qty, 0);
  const total_primary_amount = closings.reduce((s, r) => s + r.primary_qty * r.ptr, 0);
  const total_secondary_qty = closings.reduce((s, r) => s + r.secondary_qty, 0);
  const total_secondary_amount = closings.reduce((s, r) => s + r.secondary_qty * r.ptr, 0);
  const total_closing_stock = closings.reduce((s, r) => s + r.closing_stock, 0);
  const total_stock_value = closings.reduce((s, r) => s + r.closing_value, 0);
  const total_received_qty = liqs.reduce((s, r) => s + r.total_received_qty, 0);
  const total_liquidated_qty = liqs.reduce((s, r) => s + r.liquidated_qty, 0);
  const liquidation_pct = total_received_qty > 0 ? Math.round((total_liquidated_qty / total_received_qty) * 1000) / 10 : 0;

  const oldLots90Plus = ageing.lots.filter((l) => l.age_days !== null && l.age_days > 90);
  const oldLots120Plus = ageing.lots.filter((l) => l.age_days !== null && l.age_days > 120);

  // Stockist comparison across all 4 stockists
  const allClosings = getClosingStockReport({ month: selected_month });
  const allLiqs = getLiquidationReport({ month: selected_month });
  const allAgeing = computeStockAgeing({});
  const allOrders = db.prepare('SELECT * FROM orders').all() as Array<{
    stockist_id: number;
    order_qty: number;
    supplied_qty: number;
    status: string;
  }>;

  const stockist_comparison = stockists.map((stk) => {
    const sc = allClosings.filter((r) => r.stockist_id === stk.id);
    const sl = allLiqs.filter((r) => r.stockist_id === stk.id);
    const sa = allAgeing.lots.filter((l) => l.stockist_id === stk.id && l.age_days !== null && l.age_days > 120);
    const so = allOrders.filter((o) => o.stockist_id === stk.id && (o.status === 'Pending' || o.status === 'Partial'));

    const priQty = sc.reduce((s, r) => s + r.primary_qty, 0);
    const priAmt = sc.reduce((s, r) => s + r.primary_qty * r.ptr, 0);
    const secQty = sc.reduce((s, r) => s + r.secondary_qty, 0);
    const secAmt = sc.reduce((s, r) => s + r.secondary_qty * r.ptr, 0);
    const recQty = sl.reduce((s, r) => s + r.total_received_qty, 0);
    const liqQty = sl.reduce((s, r) => s + r.liquidated_qty, 0);
    const clsQty = sc.reduce((s, r) => s + r.closing_stock, 0);
    const clsVal = sc.reduce((s, r) => s + r.closing_value, 0);
    const pendQty = so.reduce((s, o) => s + Math.max(0, o.order_qty - o.supplied_qty), 0);

    return {
      stockist_id: stk.id,
      stockist_name: stk.name,
      primary_qty: priQty,
      primary_amount: Math.round(priAmt * 100) / 100,
      secondary_qty: secQty,
      secondary_amount: Math.round(secAmt * 100) / 100,
      liquidated_qty: liqQty,
      liquidation_pct: recQty > 0 ? Math.round((liqQty / recQty) * 1000) / 10 : 0,
      closing_stock: clsQty,
      stock_value: Math.round(clsVal * 100) / 100,
      pending_order_qty: pendQty,
      old_stock_120_plus_qty: sa.reduce((s, l) => s + l.remaining_stock, 0),
    };
  });

  return {
    stockists,
    selected_stockist_id,
    selected_month,
    available_months,
    kpis: {
      total_primary_qty,
      total_primary_amount: Math.round(total_primary_amount * 100) / 100,
      total_secondary_qty,
      total_secondary_amount: Math.round(total_secondary_amount * 100) / 100,
      total_liquidated_qty,
      total_received_qty,
      liquidation_pct,
      total_closing_stock,
      total_stock_value: Math.round(total_stock_value * 100) / 100,
      total_orders: orders.length,
      pending_order_count: activePendingOrders.length,
      pending_order_qty,
      pending_order_value: Math.round(pending_order_value * 100) / 100,
      old_stock_90_plus_qty: oldLots90Plus.reduce((s, l) => s + l.remaining_stock, 0),
      old_stock_120_plus_qty: oldLots120Plus.reduce((s, l) => s + l.remaining_stock, 0),
      old_stock_alert_count: oldLots90Plus.length,
    },
    stockist_comparison,
    monthly_trend: perf.monthly_comparison,
    fast_moving_preview: perf.fast_moving_top10.slice(0, 5),
    slow_moving_preview: perf.slow_moving.slice(0, 5),
    old_stock_alerts: ageing.lots.filter((l) => (l.age_days !== null && l.age_days > 60) || l.date_precision === 'Unknown').slice(0, 8),
  };
}

export function searchProductAcrossStockists(query: string, month = 'ALL'): ProductSearchResult {
  const q = query.trim().toLowerCase();
  const products = getAllProducts();
  const matchedProducts = q
    ? products.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.code.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q)
      )
    : products.slice(0, 4);

  const stockists = getAllStockists();
  const closings = getClosingStockReport({ month });
  const liqs = getLiquidationReport({ month });
  const ageing = computeStockAgeing({});
  const orders = db.prepare('SELECT * FROM orders').all() as Array<{
    stockist_id: number;
    product_id: number;
    order_qty: number;
    supplied_qty: number;
    status: string;
  }>;

  const matches = matchedProducts.map((product) => {
    const by_stockist = stockists.map((stk) => {
      const c = closings.find((r) => r.stockist_id === stk.id && r.product_id === product.id);
      const l = liqs.find((r) => r.stockist_id === stk.id && r.product_id === product.id);
      const stkLots = ageing.lots.filter((lot) => lot.stockist_id === stk.id && lot.product_id === product.id);
      const stkOrders = orders.filter(
        (o) => o.stockist_id === stk.id && o.product_id === product.id && (o.status === 'Pending' || o.status === 'Partial')
      );

      const pending_order_qty = stkOrders.reduce((s, o) => s + Math.max(0, o.order_qty - o.supplied_qty), 0);
      const pending_order_status =
        stkOrders.length === 0 ? 'None' : stkOrders.some((o) => o.status === 'Pending') ? 'Pending' : 'Partial';

      const knownLots = stkLots.filter((lot) => lot.age_days !== null);
      const oldestKnown = knownLots.sort((a, b) => (b.age_days ?? 0) - (a.age_days ?? 0))[0];
      const unknownLot = stkLots.find((lot) => lot.date_precision === 'Unknown');
      const oldestLot = oldestKnown || unknownLot;

      const primary_qty = c?.primary_qty ?? 0;
      const secondary_qty = c?.secondary_qty ?? 0;
      const closing_stock = c?.closing_stock ?? 0;

      return {
        stockist_id: stk.id,
        stockist_name: stk.name,
        opening_stock: c?.opening_stock ?? 0,
        primary_qty,
        primary_amount: Math.round(primary_qty * product.ptr * 100) / 100,
        secondary_qty,
        secondary_amount: Math.round(secondary_qty * product.ptr * 100) / 100,
        liquidated_qty: l?.liquidated_qty ?? secondary_qty,
        liquidation_pct: l?.liquidation_pct ?? 0,
        closing_stock,
        closing_value: Math.round(closing_stock * product.ptr * 100) / 100,
        pending_order_qty,
        pending_order_status,
        max_age_days: oldestLot?.age_days ?? null,
        max_age_months: oldestLot?.age_months ?? null,
        age_bucket: oldestLot ? oldestLot.bucket : ('No Stock' as const),
        date_precision: oldestLot ? oldestLot.date_precision : ('N/A' as const),
        oldest_billing_month: oldestLot?.billing_month ?? null,
      };
    });

    const totalPriQty = by_stockist.reduce((s, b) => s + b.primary_qty, 0);
    const totalPriAmt = by_stockist.reduce((s, b) => s + b.primary_amount, 0);
    const totalSecQty = by_stockist.reduce((s, b) => s + b.secondary_qty, 0);
    const totalSecAmt = by_stockist.reduce((s, b) => s + b.secondary_amount, 0);
    const totalLiqQty = by_stockist.reduce((s, b) => s + b.liquidated_qty, 0);
    const totalOpen = by_stockist.reduce((s, b) => s + b.opening_stock, 0);
    const totalAvail = totalOpen + totalPriQty;
    const totalClsQty = by_stockist.reduce((s, b) => s + b.closing_stock, 0);
    const totalClsVal = by_stockist.reduce((s, b) => s + b.closing_value, 0);
    const totalPendQty = by_stockist.reduce((s, b) => s + b.pending_order_qty, 0);
    const maxAgeDays = by_stockist.reduce<number | null>(
      (max, b) => (b.max_age_days !== null && (max === null || b.max_age_days > max) ? b.max_age_days : max),
      null
    );
    const maxAgeMonths = maxAgeDays !== null ? Number((maxAgeDays / 30.4375).toFixed(1)) : null;

    return {
      product,
      combined: {
        primary_qty: totalPriQty,
        primary_amount: Math.round(totalPriAmt * 100) / 100,
        secondary_qty: totalSecQty,
        secondary_amount: Math.round(totalSecAmt * 100) / 100,
        liquidated_qty: totalLiqQty,
        liquidation_pct: totalAvail > 0 ? Math.round((totalLiqQty / totalAvail) * 1000) / 10 : 0,
        closing_stock: totalClsQty,
        closing_value: Math.round(totalClsVal * 100) / 100,
        pending_order_qty: totalPendQty,
        max_age_days: maxAgeDays,
        max_age_months: maxAgeMonths,
        ageing_status: maxAgeDays !== null ? classifyAgeBucket(maxAgeDays) : 'Unknown / No Stock',
      },
      by_stockist,
    };
  });

  return { query, matches };
}

export function getOrdersReport(params: {
  stockistId?: number | null;
  productId?: number | null;
  status?: string;
}): OrderRecord[] {
  let sql = `
    SELECT
      o.*,
      s.name AS stockist_name,
      p.name AS product_name,
      p.code AS product_code,
      p.ptr AS ptr
    FROM orders o
    JOIN stockists s ON s.id = o.stockist_id
    JOIN products p ON p.id = o.product_id
    WHERE 1=1
  `;
  const args: Array<string | number> = [];
  if (params.stockistId) {
    sql += ' AND o.stockist_id = ?';
    args.push(params.stockistId);
  }
  if (params.productId) {
    sql += ' AND o.product_id = ?';
    args.push(params.productId);
  }
  if (params.status && params.status !== 'ALL') {
    sql += ' AND o.status = ?';
    args.push(params.status);
  }
  sql += ' ORDER BY o.order_date DESC, o.id DESC';

  const rows = db.prepare(sql).all(...args) as Array<
    Omit<OrderRecord, 'pending_qty' | 'pending_value'>
  >;
  return rows.map((r) => {
    const pending_qty = r.status === 'Cancelled' ? 0 : Math.max(0, r.order_qty - r.supplied_qty);
    return {
      ...r,
      pending_qty,
      pending_value: Math.round(pending_qty * r.ptr * 100) / 100,
    };
  });
}
