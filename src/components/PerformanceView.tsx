import { useEffect, useState } from 'react';
import { TrendingDown, TrendingUp } from 'lucide-react';
import { apiFetch, formatINR, formatMonthLabel, formatNumber } from '../utils/format.ts';
import { MonthlyTrendChart } from './Charts.tsx';
import type { PerformanceAnalytics, Stockist } from '../types/pharma.ts';

interface PerformanceViewProps {
  stockists: Stockist[];
  availableMonths: string[];
}

export function PerformanceView({ stockists, availableMonths }: PerformanceViewProps) {
  const [data, setData] = useState<PerformanceAnalytics | null>(null);
  const [filterStockist, setFilterStockist] = useState('ALL');
  const [filterMonth, setFilterMonth] = useState('ALL');

  useEffect(() => {
    const load = async () => {
      const qs = new URLSearchParams({ stockistId: filterStockist, month: filterMonth });
      const res = await apiFetch<PerformanceAnalytics>(`/api/performance?${qs.toString()}`);
      setData(res);
    };
    load();
  }, [filterStockist, filterMonth]);

  if (!data) {
    return <div className="h-64 bg-white border border-slate-200 rounded-lg animate-pulse" />;
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Fast & Slow Moving Product Performance Dashboard</h2>
          <p className="text-xs text-slate-500">
            Top 10 high-velocity products with month-over-month sales growth ({formatMonthLabel(data.previous_month)} vs {formatMonthLabel(data.latest_month)}), alongside zero-movement and stagnant inventory alerts.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select value={filterStockist} onChange={(e) => setFilterStockist(e.target.value)} className="text-xs border border-slate-300 rounded-md px-2.5 py-1.5 bg-white">
            <option value="ALL">All Stockists</option>
            {stockists.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
          <select value={filterMonth} onChange={(e) => setFilterMonth(e.target.value)} className="text-xs border border-slate-300 rounded-md px-2.5 py-1.5 bg-white">
            <option value="ALL">All Months</option>
            {availableMonths.map((m) => (
              <option key={m} value={m}>{formatMonthLabel(m)}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Monthly Comparisons Chart */}
      <div className="bg-white border border-slate-200 rounded-lg p-5">
        <h3 className="text-sm font-bold text-slate-900 mb-1">Monthly Primary vs Secondary Sales Comparison</h3>
        <p className="text-xs text-slate-500 mb-3">Month-by-month volume trajectory across selected stockist scope</p>
        <MonthlyTrendChart data={data.monthly_comparison} />
      </div>

      {/* Fast Moving Top 10 */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center gap-2">
          <TrendingUp className="w-4 h-4 text-emerald-600" />
          <h3 className="text-sm font-bold text-slate-900">Top 10 Fast Moving Products</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <th className="py-2.5 px-4">Rank</th>
                <th className="py-2.5 px-3">Product Name</th>
                <th className="py-2.5 px-3">Category</th>
                <th className="py-2.5 px-3 text-right">Secondary Qty</th>
                <th className="py-2.5 px-3 text-right">Secondary Value (₹)</th>
                <th className="py-2.5 px-3 text-right">{formatMonthLabel(data.previous_month)}</th>
                <th className="py-2.5 px-3 text-right">{formatMonthLabel(data.latest_month)}</th>
                <th className="py-2.5 px-3 text-right">MoM Growth</th>
                <th className="py-2.5 px-3 text-right">Liquidation %</th>
                <th className="py-2.5 px-4 text-right">Closing Stock</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.fast_moving_top10.map((p, idx) => (
                <tr key={p.product_id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-mono text-slate-500">#{idx + 1}</td>
                  <td className="py-2.5 px-3 font-semibold text-slate-900">{p.product_name}</td>
                  <td className="py-2.5 px-3 text-slate-600">{p.category}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-teal-700">
                    {formatNumber(p.secondary_qty)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatINR(p.secondary_amount, 0)}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                    {formatNumber(p.prev_month_secondary_qty)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900 font-semibold">
                    {formatNumber(p.latest_month_secondary_qty)}
                  </td>
                  <td
                    className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold ${
                      (p.mom_growth_pct ?? 0) >= 0 ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {p.mom_growth_pct !== null ? `${p.mom_growth_pct >= 0 ? '+' : ''}${p.mom_growth_pct.toFixed(1)}%` : '-'}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{p.liquidation_pct.toFixed(1)}%</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatNumber(p.closing_stock)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Slow Moving & Zero Secondary Sales */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <TrendingDown className="w-4 h-4 text-red-600" />
            <h3 className="text-sm font-bold text-slate-900">
              Slow Moving & Zero Secondary Sales Products ({data.slow_moving.length})
            </h3>
          </div>
          <span className="text-xs text-slate-500">
            Zero-sales count: {data.zero_secondary_sales.length}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <th className="py-2.5 px-4">Product Name</th>
                <th className="py-2.5 px-3">Category</th>
                <th className="py-2.5 px-3 text-right">Secondary Sales</th>
                <th className="py-2.5 px-3 text-right">Closing Stock</th>
                <th className="py-2.5 px-3 text-right">Blocked Stock Value</th>
                <th className="py-2.5 px-3 text-right">Max Stock Age</th>
                <th className="py-2.5 px-4">Movement Diagnostic</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.slow_moving.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-6 text-center text-slate-500">
                    No slow moving products detected in this scope.
                  </td>
                </tr>
              ) : (
                data.slow_moving.map((p) => (
                  <tr key={p.product_id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-semibold text-slate-900">{p.product_name}</td>
                    <td className="py-2.5 px-3 text-slate-600">{p.category}</td>
                    <td className={`py-2.5 px-3 text-right font-mono tabular-nums font-bold ${p.secondary_qty === 0 ? 'text-red-700' : 'text-amber-700'}`}>
                      {formatNumber(p.secondary_qty)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">{formatNumber(p.closing_stock)}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatINR(p.closing_value, 0)}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {p.max_age_days !== null ? `${p.max_age_days} days` : 'Unknown'}
                    </td>
                    <td className="py-2.5 px-4 text-amber-800 font-medium">{p.slow_reasons.join(' · ')}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
