import { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { apiFetch, formatINR, formatMonthLabel, formatNumber } from '../utils/format.ts';
import type { AgeingBucket, AgeingSummary, Product, Stockist } from '../types/pharma.ts';

interface AgeingViewProps {
  stockists: Stockist[];
  products: Product[];
}

export function AgeingView({ stockists, products }: AgeingViewProps) {
  const [data, setData] = useState<AgeingSummary | null>(null);
  const [filterStockist, setFilterStockist] = useState('ALL');
  const [filterProduct, setFilterProduct] = useState('ALL');
  const [filterBucket, setFilterBucket] = useState<AgeingBucket | 'ALL'>('ALL');
  const [refDate, setRefDate] = useState(new Date().toISOString().slice(0, 10));

  useEffect(() => {
    const load = async () => {
      const qs = new URLSearchParams({
        stockistId: filterStockist,
        productId: filterProduct,
        bucket: 'ALL',
        referenceDate: refDate,
      });
      const res = await apiFetch<AgeingSummary>(`/api/ageing?${qs.toString()}`);
      setData(res);
    };
    load();
  }, [filterStockist, filterProduct, refDate]);

  const visibleLots = data
    ? filterBucket === 'ALL'
      ? data.lots
      : data.lots.filter((l) => l.bucket === filterBucket)
    : [];

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Product Stock Ageing Report (FIFO Receipt Analysis)</h2>
            <p className="text-xs text-slate-500">
              Calculates exact holding age from primary billing and stock receipt dates using FIFO depletion against total outbound movement. Does not require secondary sale dates; unavailable historical dates are transparently marked Estimated or Unknown.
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
            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-slate-500">As of:</span>
              <input
                type="date"
                value={refDate}
                onChange={(e) => setRefDate(e.target.value)}
                className="border border-slate-300 rounded-md px-2.5 py-1.5 font-mono text-xs bg-white"
              />
            </div>
          </div>
        </div>

        {/* Interactive Ageing Bucket Cards */}
        {data && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-2">
            {data.buckets.map((b) => {
              const isSelected = filterBucket === b.bucket;
              const isCritical = b.bucket === 'More than 120 Days' || b.bucket === '91-120 Days';
              return (
                <button
                  key={b.bucket}
                  onClick={() => setFilterBucket(isSelected ? 'ALL' : b.bucket)}
                  className={`text-left p-3.5 rounded-lg border transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-900'
                  }`}
                >
                  <div
                    className={`text-xs font-semibold ${
                      isSelected ? 'text-slate-200' : isCritical ? 'text-red-700' : 'text-slate-600'
                    }`}
                  >
                    {b.bucket}
                  </div>
                  <div className="mt-1 text-base font-bold font-mono tabular-nums">
                    {formatNumber(b.total_qty)} units
                  </div>
                  <div className={`text-[11px] font-mono tabular-nums ${isSelected ? 'text-slate-300' : 'text-slate-500'}`}>
                    {formatINR(b.total_value, 0)} · {b.lot_count} lots
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Lots Detail Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-slate-600" />
            <h3 className="text-sm font-bold text-slate-900">
              Remaining Unliquidated Stock Batches ({visibleLots.length})
            </h3>
          </div>
          {filterBucket !== 'ALL' && (
            <button onClick={() => setFilterBucket('ALL')} className="text-xs font-medium text-teal-700 hover:underline cursor-pointer">
              Show All Ageing Buckets
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <th className="py-2.5 px-4">Product Name</th>
                <th className="py-2.5 px-3">Stockist Name</th>
                <th className="py-2.5 px-3">Billing Month</th>
                <th className="py-2.5 px-3">Receipt Date / Precision</th>
                <th className="py-2.5 px-3 text-right">Qty Received</th>
                <th className="py-2.5 px-3 text-right">Remaining Stock</th>
                <th className="py-2.5 px-3 text-right">Value (₹)</th>
                <th className="py-2.5 px-3 text-right">Age (Days)</th>
                <th className="py-2.5 px-3 text-right">Age (Months)</th>
                <th className="py-2.5 px-4">Ageing Category</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleLots.length === 0 ? (
                <tr>
                  <td colSpan={10} className="p-8 text-center text-slate-500">
                    No remaining unliquidated batches match the selected filters.
                  </td>
                </tr>
              ) : (
                visibleLots.map((lot) => {
                  const isOver120 = lot.bucket === 'More than 120 Days';
                  const isOver90 = lot.bucket === '91-120 Days';
                  return (
                    <tr key={lot.lot_id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-semibold text-slate-900">
                        {lot.product_name} <span className="text-slate-400 font-normal">· {lot.invoice_no}</span>
                      </td>
                      <td className="py-2.5 px-3 font-medium text-slate-800">{lot.stockist_name}</td>
                      <td className="py-2.5 px-3 font-mono text-slate-700">{formatMonthLabel(lot.billing_month)}</td>
                      <td className="py-2.5 px-3 font-mono">
                        {lot.date_precision === 'Exact' && lot.receipt_date ? (
                          <span className="text-slate-700">{lot.receipt_date}</span>
                        ) : lot.date_precision === 'Estimated' ? (
                          <span className="text-amber-700 font-sans font-medium">Estimated (Month-only date)</span>
                        ) : (
                          <span className="text-red-700 font-sans font-medium">Unknown (Historical date unavailable)</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatNumber(lot.qty_received)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900">
                        {formatNumber(lot.remaining_stock)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatINR(lot.remaining_value, 0)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">
                        {lot.age_days !== null ? `${lot.age_days} d` : 'Unknown'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {lot.age_months !== null ? `${lot.age_months} m` : 'Unknown'}
                      </td>
                      <td
                        className={`py-2.5 px-4 font-semibold ${
                          isOver120
                            ? 'text-red-700'
                            : isOver90
                              ? 'text-amber-700'
                              : lot.bucket === 'Unknown Age'
                                ? 'text-slate-500'
                                : 'text-slate-800'
                        }`}
                      >
                        {lot.bucket}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
