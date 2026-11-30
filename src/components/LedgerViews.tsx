import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { apiFetch, formatINR, formatMonthLabel, formatNumber } from '../utils/format.ts';
import type {
  ClosingStockRow,
  LiquidationRow,
  PrimaryBillingRecord,
  Product,
  SecondarySaleRecord,
  StockAdjustmentRecord,
  Stockist,
} from '../types/pharma.ts';

interface CommonProps {
  stockists: Stockist[];
  products: Product[];
  availableMonths: string[];
  onDataChanged: () => void;
}

/* ---------------- PRIMARY BILLING VIEW ---------------- */
export function PrimaryBillingView({ stockists, products, availableMonths, onDataChanged }: CommonProps) {
  const [records, setRecords] = useState<PrimaryBillingRecord[]>([]);
  const [summary, setSummary] = useState<ClosingStockRow[]>([]);
  const [filterStockist, setFilterStockist] = useState<string>('ALL');
  const [filterProduct, setFilterProduct] = useState<string>('ALL');
  const [filterMonth, setFilterMonth] = useState<string>('ALL');

  const [stockistId, setStockistId] = useState<number>(stockists[0]?.id ?? 1);
  const [productId, setProductId] = useState<number>(products[0]?.id ?? 1);
  const [billingMonth, setBillingMonth] = useState<string>(new Date().toISOString().slice(0, 7));
  const [billingDate, setBillingDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [dateUnavailable, setDateUnavailable] = useState(false);
  const [openingStock, setOpeningStock] = useState<string>('');
  const [primaryQty, setPrimaryQty] = useState<string>('');
  const [invoiceNo, setInvoiceNo] = useState<string>('');
  const [remarks, setRemarks] = useState<string>('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const load = async () => {
    const qs = new URLSearchParams({
      stockistId: filterStockist,
      productId: filterProduct,
      month: filterMonth,
    });
    const res = await apiFetch<{ records: PrimaryBillingRecord[]; summary: ClosingStockRow[] }>(
      `/api/primary-billing?${qs.toString()}`
    );
    setRecords(res.records);
    setSummary(res.summary);
  };

  useEffect(() => {
    load();
  }, [filterStockist, filterProduct, filterMonth]);

  const selectedProd = products.find((p) => p.id === Number(productId));
  const autoAmount = selectedProd && primaryQty ? Number(primaryQty) * selectedProd.ptr : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await apiFetch('/api/primary-billing', {
        method: 'POST',
        body: JSON.stringify({
          stockist_id: Number(stockistId),
          product_id: Number(productId),
          billing_month: billingMonth,
          billing_date: dateUnavailable ? null : billingDate,
          opening_stock: openingStock === '' ? undefined : Number(openingStock),
          primary_qty: Number(primaryQty || 0),
          invoice_no: invoiceNo,
          remarks,
        }),
      });
      setOpeningStock('');
      setPrimaryQty('');
      setInvoiceNo('');
      setRemarks('');
      await load();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save primary billing');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    await apiFetch(`/api/primary-billing/${id}`, { method: 'DELETE' });
    await load();
    onDataChanged();
  };

  const totalQty = records.reduce((s, r) => s + r.primary_qty, 0);
  const totalAmt = records.reduce((s, r) => s + r.primary_amount, 0);

  return (
    <div className="space-y-6">
      <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">Record Primary Billing & Opening Stock</h2>
            <p className="text-xs text-slate-500">
              Total Available Stock is automatically computed as Opening Stock + Primary Billing Quantity.
            </p>
          </div>
          {autoAmount > 0 && (
            <div className="text-xs font-mono tabular-nums font-semibold text-teal-800">
              Computed Primary Amount: {formatINR(autoAmount)}
            </div>
          )}
        </div>

        {error && <div className="p-2.5 bg-red-50 border border-red-200 rounded-md text-xs text-red-700">{error}</div>}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Stockist</label>
            <select
              value={stockistId}
              onChange={(e) => setStockistId(Number(e.target.value))}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
            >
              {stockists.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Product</label>
            <select
              value={productId}
              onChange={(e) => setProductId(Number(e.target.value))}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({formatINR(p.ptr)})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Billing Month</label>
            <input
              type="month"
              required
              value={billingMonth}
              onChange={(e) => setBillingMonth(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md font-mono"
            />
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-slate-700">Billing / Receipt Date</label>
              <label className="flex items-center gap-1 text-[11px] text-slate-500 cursor-pointer">
                <input
                  type="checkbox"
                  checked={dateUnavailable}
                  onChange={(e) => setDateUnavailable(e.target.checked)}
                />
                Date unavailable
              </label>
            </div>
            <input
              type="date"
              disabled={dateUnavailable}
              value={billingDate}
              onChange={(e) => setBillingDate(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md font-mono disabled:bg-slate-100 disabled:text-slate-400"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Opening Stock (Optional override)</label>
            <input
              type="number"
              min="0"
              value={openingStock}
              onChange={(e) => setOpeningStock(e.target.value)}
              placeholder="Auto-carried from prev month"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Primary Billing Quantity</label>
            <input
              type="number"
              min="0"
              required={openingStock === ''}
              value={primaryQty}
              onChange={(e) => setPrimaryQty(e.target.value)}
              placeholder="e.g. 200"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Invoice Number</label>
            <input
              value={invoiceNo}
              onChange={(e) => setInvoiceNo(e.target.value)}
              placeholder="INV-2611-601"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md font-mono"
            />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={saving}
              className="w-full px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-md flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> {saving ? 'Saving...' : 'Save Billing Entry'}
            </button>
          </div>
        </div>
      </form>

      {/* Filters & Summary */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-lg p-3">
        <div className="flex flex-wrap items-center gap-2">
          <select value={filterStockist} onChange={(e) => setFilterStockist(e.target.value)} className="text-xs border border-slate-300 rounded-md px-2.5 py-1.5 bg-white">
            <option value="ALL">All Stockists</option>
            {stockists.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
          <select value={filterProduct} onChange={(e) => setFilterProduct(e.target.value)} className="text-xs border border-slate-300 rounded-md px-2.5 py-1.5 bg-white">
            <option value="ALL">All Products</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
          <select value={filterMonth} onChange={(e) => setFilterMonth(e.target.value)} className="text-xs border border-slate-300 rounded-md px-2.5 py-1.5 bg-white">
            <option value="ALL">All Months</option>
            {availableMonths.map((m) => (
              <option key={m} value={m}>{formatMonthLabel(m)}</option>
            ))}
          </select>
        </div>
        <div className="text-xs font-mono tabular-nums font-semibold text-slate-800">
          Filtered Primary Total: {formatNumber(totalQty)} units · {formatINR(totalAmt)}
        </div>
      </div>

      {/* Auto-calculated Available Stock Summary */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">Stockist & Product Available Stock Position</h3>
          <span className="text-xs text-slate-500">Total Available = Opening Stock + Primary Billing</span>
        </div>
        <div className="overflow-x-auto max-h-72">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
              <tr>
                <th className="py-2 px-4">Stockist</th>
                <th className="py-2 px-3">Product</th>
                <th className="py-2 px-3 text-right">Opening Stock</th>
                <th className="py-2 px-3 text-right">Primary Billing Qty</th>
                <th className="py-2 px-3 text-right">Primary Amount</th>
                <th className="py-2 px-4 text-right">Total Available Stock</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {summary.map((s) => (
                <tr key={`${s.stockist_id}-${s.product_id}`} className="hover:bg-slate-50">
                  <td className="py-2 px-4 font-semibold text-slate-900">{s.stockist_name}</td>
                  <td className="py-2 px-3 text-slate-800">{s.product_name}</td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums">{formatNumber(s.opening_stock)}</td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums">{formatNumber(s.primary_qty)}</td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums">{formatINR(s.primary_qty * s.ptr)}</td>
                  <td className="py-2 px-4 text-right font-mono tabular-nums font-bold text-teal-700">
                    {formatNumber(s.total_available_stock)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Individual Invoices Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200">
          <h3 className="text-sm font-bold text-slate-900">Primary Billing Register ({records.length} entries)</h3>
        </div>
        <div className="overflow-x-auto max-h-80">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
              <tr>
                <th className="py-2 px-4">Month</th>
                <th className="py-2 px-3">Billing Date</th>
                <th className="py-2 px-3">Invoice</th>
                <th className="py-2 px-3">Stockist</th>
                <th className="py-2 px-3">Product</th>
                <th className="py-2 px-3 text-right">Primary Qty</th>
                <th className="py-2 px-3 text-right">Primary Amount</th>
                <th className="py-2 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {records.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="py-2 px-4 font-mono">{r.billing_month}</td>
                  <td className="py-2 px-3 font-mono text-slate-600">
                    {r.billing_date ? r.billing_date : 'Estimated (No exact date)'}
                  </td>
                  <td className="py-2 px-3 font-mono text-slate-700">{r.invoice_no || '-'}</td>
                  <td className="py-2 px-3 font-semibold text-slate-900">{r.stockist_name}</td>
                  <td className="py-2 px-3 text-slate-800">{r.product_name}</td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold">{formatNumber(r.primary_qty)}</td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums">{formatINR(r.primary_amount)}</td>
                  <td className="py-2 px-4 text-right">
                    <button onClick={() => handleDelete(r.id)} className="text-slate-400 hover:text-red-600 cursor-pointer">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ---------------- SECONDARY SALES VIEW ---------------- */
export function SecondarySalesView({ stockists, products, availableMonths, onDataChanged }: CommonProps) {
  const [records, setRecords] = useState<SecondarySaleRecord[]>([]);
  const [filterStockist, setFilterStockist] = useState('ALL');
  const [filterProduct, setFilterProduct] = useState('ALL');
  const [filterMonth, setFilterMonth] = useState('ALL');

  const [stockistId, setStockistId] = useState<number>(stockists[0]?.id ?? 1);
  const [productId, setProductId] = useState<number>(products[0]?.id ?? 1);
  const [saleMonth, setSaleMonth] = useState<string>(new Date().toISOString().slice(0, 7));
  const [secondaryQty, setSecondaryQty] = useState<string>('');
  const [remarks, setRemarks] = useState<string>('');
  const [error, setError] = useState('');

  const load = async () => {
    const qs = new URLSearchParams({ stockistId: filterStockist, productId: filterProduct, month: filterMonth });
    const res = await apiFetch<{ records: SecondarySaleRecord[] }>(`/api/secondary-sales?${qs.toString()}`);
    setRecords(res.records);
  };

  useEffect(() => {
    load();
  }, [filterStockist, filterProduct, filterMonth]);

  const selectedProd = products.find((p) => p.id === Number(productId));
  const previewAmt = selectedProd && secondaryQty ? Number(secondaryQty) * selectedProd.ptr : 0;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/api/secondary-sales', {
        method: 'POST',
        body: JSON.stringify({
          stockist_id: Number(stockistId),
          product_id: Number(productId),
          sale_month: saleMonth,
          secondary_qty: Number(secondaryQty),
          remarks,
        }),
      });
      setSecondaryQty('');
      setRemarks('');
      await load();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save secondary sale');
    }
  };

  const handleDelete = async (id: number) => {
    await apiFetch(`/api/secondary-sales/${id}`, { method: 'DELETE' });
    await load();
    onDataChanged();
  };

  const totalQty = records.reduce((s, r) => s + r.secondary_qty, 0);
  const totalAmt = records.reduce((s, r) => s + r.secondary_amount, 0);

  return (
    <div className="space-y-6">
      <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">Record Monthly Secondary Sales</h2>
            <p className="text-xs text-slate-500">
              Tracks stockist-wise and product-wise secondary movement. Automatically updates Closing Stock and Liquidation unless overridden separately.
            </p>
          </div>
          {previewAmt > 0 && (
            <div className="text-xs font-mono tabular-nums font-semibold text-teal-700">
              Sales Value: {formatINR(previewAmt)}
            </div>
          )}
        </div>
        {error && <div className="p-2.5 bg-red-50 border border-red-200 rounded-md text-xs text-red-700">{error}</div>}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Stockist Name</label>
            <select value={stockistId} onChange={(e) => setStockistId(Number(e.target.value))} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white">
              {stockists.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Product Name</label>
            <select value={productId} onChange={(e) => setProductId(Number(e.target.value))} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white">
              {products.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Month</label>
            <input type="month" required value={saleMonth} onChange={(e) => setSaleMonth(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md font-mono" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Monthly Secondary Qty</label>
            <input type="number" min="0" required value={secondaryQty} onChange={(e) => setSecondaryQty(e.target.value)} placeholder="e.g. 160" className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md font-mono tabular-nums" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Remarks</label>
            <div className="flex gap-2">
              <input value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Optional notes" className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md" />
              <button type="submit" className="px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap shrink-0">
                Save
              </button>
            </div>
          </div>
        </div>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-lg p-3">
        <div className="flex flex-wrap items-center gap-2">
          <select value={filterStockist} onChange={(e) => setFilterStockist(e.target.value)} className="text-xs border border-slate-300 rounded-md px-2.5 py-1.5 bg-white">
            <option value="ALL">All Stockists</option>
            {stockists.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
          <select value={filterProduct} onChange={(e) => setFilterProduct(e.target.value)} className="text-xs border border-slate-300 rounded-md px-2.5 py-1.5 bg-white">
            <option value="ALL">All Products</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
          <select value={filterMonth} onChange={(e) => setFilterMonth(e.target.value)} className="text-xs border border-slate-300 rounded-md px-2.5 py-1.5 bg-white">
            <option value="ALL">All Months</option>
            {availableMonths.map((m) => (
              <option key={m} value={m}>{formatMonthLabel(m)}</option>
            ))}
          </select>
        </div>
        <div className="text-xs font-mono tabular-nums font-semibold text-teal-800">
          Filtered Secondary Total: {formatNumber(totalQty)} units · {formatINR(totalAmt)}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <th className="py-2.5 px-4">Month</th>
                <th className="py-2.5 px-3">Stockist</th>
                <th className="py-2.5 px-3">Product</th>
                <th className="py-2.5 px-3 text-right">Secondary Qty</th>
                <th className="py-2.5 px-3 text-right">Secondary Amount (₹)</th>
                <th className="py-2.5 px-3">Remarks</th>
                <th className="py-2.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {records.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-mono">{r.sale_month}</td>
                  <td className="py-2.5 px-3 font-semibold text-slate-900">{r.stockist_name}</td>
                  <td className="py-2.5 px-3 text-slate-800">{r.product_name}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-teal-700">
                    {formatNumber(r.secondary_qty)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatINR(r.secondary_amount)}</td>
                  <td className="py-2.5 px-3 text-slate-500">{r.remarks || '-'}</td>
                  <td className="py-2.5 px-4 text-right">
                    <button onClick={() => handleDelete(r.id)} className="text-slate-400 hover:text-red-600 cursor-pointer">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ---------------- LIQUIDATION MANAGEMENT VIEW ---------------- */
export function LiquidationView({ stockists, products, availableMonths, onDataChanged }: CommonProps) {
  const [rows, setRows] = useState<LiquidationRow[]>([]);
  const [filterStockist, setFilterStockist] = useState('ALL');
  const [filterProduct, setFilterProduct] = useState('ALL');
  const [filterMonth, setFilterMonth] = useState(availableMonths[availableMonths.length - 1] || 'ALL');
  const [editingRow, setEditingRow] = useState<LiquidationRow | null>(null);
  const [manualQty, setManualQty] = useState('');
  const [manualMode, setManualMode] = useState<'FROM_SECONDARY' | 'SEPARATE'>('FROM_SECONDARY');
  const [remarks, setRemarks] = useState('');

  const load = async () => {
    const qs = new URLSearchParams({ stockistId: filterStockist, productId: filterProduct, month: filterMonth });
    const res = await apiFetch<{ rows: LiquidationRow[] }>(`/api/liquidation?${qs.toString()}`);
    setRows(res.rows);
  };

  useEffect(() => {
    load();
  }, [filterStockist, filterProduct, filterMonth]);

  const totalReceived = rows.reduce((s, r) => s + r.total_received_qty, 0);
  const totalLiquidated = rows.reduce((s, r) => s + r.liquidated_qty, 0);
  const totalRemaining = rows.reduce((s, r) => s + r.remaining_qty, 0);
  const overallPct = totalReceived > 0 ? (totalLiquidated / totalReceived) * 100 : 0;

  const saveOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRow || !/^\d{4}-\d{2}$/.test(editingRow.month)) return;
    await apiFetch('/api/liquidation/override', {
      method: 'POST',
      body: JSON.stringify({
        stockist_id: editingRow.stockist_id,
        product_id: editingRow.product_id,
        month: editingRow.month,
        mode: manualMode,
        manual_liquidated_qty: Number(manualQty || 0),
        remarks,
      }),
    });
    setEditingRow(null);
    await load();
    onDataChanged();
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Liquidation Management Report</h2>
            <p className="text-xs text-slate-500">
              Defaults to Secondary Sales without double counting. Select a specific month to switch any row to Manual Separate Liquidation when required.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select value={filterStockist} onChange={(e) => setFilterStockist(e.target.value)} className="text-xs border border-slate-300 rounded-md px-2.5 py-1.5 bg-white">
              <option value="ALL">All Stockists</option>
              {stockists.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
            <select value={filterProduct} onChange={(e) => setFilterProduct(e.target.value)} className="text-xs border border-slate-300 rounded-md px-2.5 py-1.5 bg-white">
              <option value="ALL">All Products</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
            <select value={filterMonth} onChange={(e) => setFilterMonth(e.target.value)} className="text-xs border border-slate-300 rounded-md px-2.5 py-1.5 bg-white">
              <option value="ALL">All Months (Cumulative)</option>
              {availableMonths.map((m) => (
                <option key={m} value={m}>{formatMonthLabel(m)}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 pt-2 border-t border-slate-100">
          <div>
            <div className="text-xs text-slate-500">Total Quantity Received</div>
            <div className="text-lg font-bold font-mono tabular-nums text-slate-900">{formatNumber(totalReceived)}</div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Total Quantity Liquidated</div>
            <div className="text-lg font-bold font-mono tabular-nums text-teal-700">{formatNumber(totalLiquidated)}</div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Remaining Quantity</div>
            <div className="text-lg font-bold font-mono tabular-nums text-amber-700">{formatNumber(totalRemaining)}</div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Liquidation Percentage</div>
            <div className="text-lg font-bold font-mono tabular-nums text-slate-900">{overallPct.toFixed(1)}%</div>
          </div>
        </div>
      </div>

      {editingRow && (
        <form onSubmit={saveOverride} className="bg-white border border-teal-600 rounded-lg p-4 space-y-3">
          <div className="text-xs font-bold text-slate-900">
            Configure Liquidation Mode — {editingRow.stockist_name} · {editingRow.product_name} ({editingRow.month})
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Calculation Mode</label>
              <select
                value={manualMode}
                onChange={(e) => setManualMode(e.target.value as 'FROM_SECONDARY' | 'SEPARATE')}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
              >
                <option value="FROM_SECONDARY">Auto from Secondary Sales ({editingRow.secondary_qty})</option>
                <option value="SEPARATE">Enter Separate Liquidation (No Double Count)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Liquidated Quantity</label>
              <input
                type="number"
                min="0"
                disabled={manualMode === 'FROM_SECONDARY'}
                value={manualMode === 'FROM_SECONDARY' ? editingRow.secondary_qty : manualQty}
                onChange={(e) => setManualQty(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md font-mono disabled:bg-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Remarks</label>
              <input value={remarks} onChange={(e) => setRemarks(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md" placeholder="Reason for override" />
            </div>
            <div className="flex gap-2">
              <button type="submit" className="px-4 py-2 bg-teal-700 text-white text-xs font-semibold rounded-md cursor-pointer">Save</button>
              <button type="button" onClick={() => setEditingRow(null)} className="px-3 py-2 border border-slate-300 text-xs rounded-md cursor-pointer">Cancel</button>
            </div>
          </div>
        </form>
      )}

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <th className="py-2.5 px-4">Stockist</th>
                <th className="py-2.5 px-3">Product</th>
                <th className="py-2.5 px-3">Period</th>
                <th className="py-2.5 px-3 text-right">Qty Received</th>
                <th className="py-2.5 px-3 text-right">Secondary Sales</th>
                <th className="py-2.5 px-3 text-right">Qty Liquidated</th>
                <th className="py-2.5 px-3 text-right">Remaining Qty</th>
                <th className="py-2.5 px-3 text-right">Liquidation %</th>
                <th className="py-2.5 px-4">Source Mode</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={`${r.stockist_id}-${r.product_id}-${r.month}`} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-semibold text-slate-900">{r.stockist_name}</td>
                  <td className="py-2.5 px-3 text-slate-800">{r.product_name}</td>
                  <td className="py-2.5 px-3 font-mono text-slate-500">{r.month}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatNumber(r.total_received_qty)}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500">{formatNumber(r.secondary_qty)}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-teal-700">{formatNumber(r.liquidated_qty)}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-amber-700">{formatNumber(r.remaining_qty)}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">{r.liquidation_pct.toFixed(1)}%</td>
                  <td className="py-2.5 px-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className={r.mode === 'SEPARATE' ? 'text-amber-700 font-semibold' : 'text-slate-500'}>
                        {r.mode === 'SEPARATE' ? 'Manual Separate' : 'Secondary Sales'}
                      </span>
                      {/^\d{4}-\d{2}$/.test(r.month) && (
                        <button
                          onClick={() => {
                            setEditingRow(r);
                            setManualMode(r.mode);
                            setManualQty(String(r.liquidated_qty));
                            setRemarks(r.remarks || '');
                          }}
                          className="text-teal-700 hover:underline font-medium cursor-pointer"
                        >
                          Edit
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ---------------- CLOSING STOCK & ADJUSTMENTS VIEW ---------------- */
export function ClosingStockView({ stockists, products, availableMonths, onDataChanged }: CommonProps) {
  const [rows, setRows] = useState<ClosingStockRow[]>([]);
  const [adjustments, setAdjustments] = useState<StockAdjustmentRecord[]>([]);
  const [filterStockist, setFilterStockist] = useState('ALL');
  const [filterProduct, setFilterProduct] = useState('ALL');
  const [filterMonth, setFilterMonth] = useState('ALL');

  const [stockistId, setStockistId] = useState<number>(stockists[0]?.id ?? 1);
  const [productId, setProductId] = useState<number>(products[0]?.id ?? 1);
  const [month, setMonth] = useState<string>(new Date().toISOString().slice(0, 7));
  const [movementType, setMovementType] = useState<'RETURN' | 'ADJUSTMENT'>('RETURN');
  const [qty, setQty] = useState('');
  const [reason, setReason] = useState('');

  const load = async () => {
    const qs = new URLSearchParams({ stockistId: filterStockist, productId: filterProduct, month: filterMonth });
    const res = await apiFetch<{ rows: ClosingStockRow[]; adjustments: StockAdjustmentRecord[] }>(
      `/api/closing-stock?${qs.toString()}`
    );
    setRows(res.rows);
    setAdjustments(res.adjustments);
  };

  useEffect(() => {
    load();
  }, [filterStockist, filterProduct, filterMonth]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/api/stock-adjustments', {
      method: 'POST',
      body: JSON.stringify({
        stockist_id: Number(stockistId),
        product_id: Number(productId),
        month,
        movement_type: movementType,
        qty: Number(qty),
        reason,
        entry_date: new Date().toISOString().slice(0, 10),
      }),
    });
    setQty('');
    setReason('');
    await load();
    onDataChanged();
  };

  const handleDeleteAdj = async (id: number) => {
    await apiFetch(`/api/stock-adjustments/${id}`, { method: 'DELETE' });
    await load();
    onDataChanged();
  };

  const totalClosing = rows.reduce((s, r) => s + r.closing_stock, 0);
  const totalValue = rows.reduce((s, r) => s + r.closing_value, 0);

  return (
    <div className="space-y-6">
      <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="border-b border-slate-200 pb-3">
          <h2 className="text-base font-bold text-slate-900">Closing Stock Ledger, Returns & Adjustments</h2>
          <p className="text-xs text-slate-500">
            Formula: Closing Stock = Opening Stock + Primary Billing - Secondary Sales + Stock Returns - Adjustments
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Stockist</label>
            <select value={stockistId} onChange={(e) => setStockistId(Number(e.target.value))} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white">
              {stockists.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Product</label>
            <select value={productId} onChange={(e) => setProductId(Number(e.target.value))} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white">
              {products.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Month</label>
            <input type="month" required value={month} onChange={(e) => setMonth(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md font-mono" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Type</label>
            <select value={movementType} onChange={(e) => setMovementType(e.target.value as 'RETURN' | 'ADJUSTMENT')} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white">
              <option value="RETURN">Stock Return (+)</option>
              <option value="ADJUSTMENT">Adjustment / Breakage (-)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Quantity</label>
            <input type="number" min="1" required value={qty} onChange={(e) => setQty(e.target.value)} placeholder="Qty" className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md font-mono" />
          </div>
          <div className="flex gap-2">
            <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason" className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md" />
            <button type="submit" className="px-4 py-2 bg-teal-700 text-white text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap">
              Add
            </button>
          </div>
        </div>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-lg p-3">
        <div className="flex flex-wrap items-center gap-2">
          <select value={filterStockist} onChange={(e) => setFilterStockist(e.target.value)} className="text-xs border border-slate-300 rounded-md px-2.5 py-1.5 bg-white">
            <option value="ALL">All Stockists</option>
            {stockists.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
          <select value={filterProduct} onChange={(e) => setFilterProduct(e.target.value)} className="text-xs border border-slate-300 rounded-md px-2.5 py-1.5 bg-white">
            <option value="ALL">All Products</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
          <select value={filterMonth} onChange={(e) => setFilterMonth(e.target.value)} className="text-xs border border-slate-300 rounded-md px-2.5 py-1.5 bg-white">
            <option value="ALL">All Months (Current Closing)</option>
            {availableMonths.map((m) => (
              <option key={m} value={m}>{formatMonthLabel(m)}</option>
            ))}
          </select>
        </div>
        <div className="text-xs font-mono tabular-nums font-bold text-slate-900">
          Total Closing Stock: {formatNumber(totalClosing)} units · Value: {formatINR(totalValue)}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <th className="py-2.5 px-4">Stockist</th>
                <th className="py-2.5 px-3">Product</th>
                <th className="py-2.5 px-3 text-right">Opening</th>
                <th className="py-2.5 px-3 text-right">+ Primary</th>
                <th className="py-2.5 px-3 text-right">- Secondary</th>
                <th className="py-2.5 px-3 text-right">+ Returns</th>
                <th className="py-2.5 px-3 text-right">- Adjustments</th>
                <th className="py-2.5 px-3 text-right">Closing Stock</th>
                <th className="py-2.5 px-4 text-right">Closing Value (₹)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={`${r.stockist_id}-${r.product_id}`} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-semibold text-slate-900">{r.stockist_name}</td>
                  <td className="py-2.5 px-3 text-slate-800">{r.product_name}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatNumber(r.opening_stock)}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatNumber(r.primary_qty)}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-teal-700">{formatNumber(r.secondary_qty)}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-700">{formatNumber(r.returns_qty)}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-red-700">{formatNumber(r.adjustments_qty)}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900">{formatNumber(r.closing_stock)}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">{formatINR(r.closing_value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {adjustments.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200">
            <h3 className="text-sm font-bold text-slate-900">Recorded Stock Returns & Adjustments</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-2 px-4">Date</th>
                  <th className="py-2 px-3">Month</th>
                  <th className="py-2 px-3">Stockist</th>
                  <th className="py-2 px-3">Product</th>
                  <th className="py-2 px-3">Type</th>
                  <th className="py-2 px-3 text-right">Qty</th>
                  <th className="py-2 px-3">Reason</th>
                  <th className="py-2 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {adjustments.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50">
                    <td className="py-2 px-4 font-mono">{a.entry_date}</td>
                    <td className="py-2 px-3 font-mono">{a.month}</td>
                    <td className="py-2 px-3 font-semibold">{a.stockist_name}</td>
                    <td className="py-2 px-3">{a.product_name}</td>
                    <td className={`py-2 px-3 font-semibold ${a.movement_type === 'RETURN' ? 'text-emerald-700' : 'text-red-700'}`}>
                      {a.movement_type === 'RETURN' ? 'Stock Return (+)' : 'Adjustment (-)'}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold">{formatNumber(a.qty)}</td>
                    <td className="py-2 px-3 text-slate-500">{a.reason || '-'}</td>
                    <td className="py-2 px-4 text-right">
                      <button onClick={() => handleDeleteAdj(a.id)} className="text-slate-400 hover:text-red-600 cursor-pointer">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
