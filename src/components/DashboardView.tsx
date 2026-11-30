import { AlertTriangle, ArrowRight, Calendar, TrendingDown, TrendingUp } from 'lucide-react';
import { formatINR, formatINRCompact, formatMonthLabel, formatNumber } from '../utils/format.ts';
import { MonthlyTrendChart, StockistComparisonChart } from './Charts.tsx';
import type { DashboardResponse } from '../types/pharma.ts';

interface DashboardViewProps {
  data: DashboardResponse | null;
  loading: boolean;
  selectedStockistId: number | null;
  selectedMonth: string;
  onSelectStockist: (id: number | null) => void;
  onSelectMonth: (month: string) => void;
  onNavigate: (tab: string, payload?: { productQuery?: string }) => void;
}

export function DashboardView({
  data,
  loading,
  selectedStockistId,
  selectedMonth,
  onSelectStockist,
  onSelectMonth,
  onNavigate,
}: DashboardViewProps) {
  if (loading || !data) {
    return (
      <div className="space-y-6">
        <div className="h-12 bg-white border border-slate-200 rounded-lg animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-28 bg-white border border-slate-200 rounded-lg animate-pulse" />
          ))}
        </div>
        <div className="h-72 bg-white border border-slate-200 rounded-lg animate-pulse" />
      </div>
    );
  }

  const activeStockist = data.stockists.find((s) => s.id === selectedStockistId) ?? null;

  return (
    <div className="space-y-6">
      {/* Stockist Dashboard Switcher + Monthly Calendar Filter */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white border border-slate-200 rounded-lg p-3">
        <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-md">
          <button
            onClick={() => onSelectStockist(null)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              selectedStockistId === null
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Combined (All 4 Stockists)
          </button>
          {data.stockists.map((s) => (
            <button
              key={s.id}
              onClick={() => onSelectStockist(s.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedStockistId === s.id
                  ? 'bg-white text-teal-800 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {s.name}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Calendar className="w-4 h-4 text-slate-500" />
          <label htmlFor="dash-month-select" className="text-xs font-medium text-slate-600">
            Period:
          </label>
          <select
            id="dash-month-select"
            value={selectedMonth}
            onChange={(e) => onSelectMonth(e.target.value)}
            className="text-xs font-medium bg-white border border-slate-300 rounded-md px-2.5 py-1.5 text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-600"
          >
            <option value="ALL">All Months (Cumulative)</option>
            <option value="2026">Year 2026</option>
            {data.available_months.map((m) => (
              <option key={m} value={m}>
                {formatMonthLabel(m)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Active Scope Header */}
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            {activeStockist ? `${activeStockist.name} Dashboard` : 'Combined Pharma Network Dashboard'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {activeStockist
              ? `${activeStockist.city} · Contact: ${activeStockist.contact_person} (${activeStockist.phone}) · GSTIN ${activeStockist.gstin}`
              : 'Consolidated business intelligence across Radhika Pharma, VBR Pharma, Venketswar Pharma & Venketswar Agencies'}
            {' · '}
            {formatMonthLabel(selectedMonth)}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => onNavigate('search')}
            className="text-xs font-semibold text-teal-700 hover:text-teal-900 flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            Search Product Across Stockists <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">Total Primary Billing</div>
          <div className="mt-1.5 text-xl font-bold text-slate-900 font-mono tabular-nums">
            {formatINRCompact(data.kpis.total_primary_amount)}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {formatNumber(data.kpis.total_primary_qty)} units billed
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">Total Secondary Sales</div>
          <div className="mt-1.5 text-xl font-bold text-teal-700 font-mono tabular-nums">
            {formatINRCompact(data.kpis.total_secondary_amount)}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {formatNumber(data.kpis.total_secondary_qty)} units sold
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">Total Liquidation</div>
          <div className="mt-1.5 text-xl font-bold text-slate-900 font-mono tabular-nums">
            {data.kpis.liquidation_pct.toFixed(1)}%
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {formatNumber(data.kpis.total_liquidated_qty)} / {formatNumber(data.kpis.total_received_qty)} units
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">Closing Stock & Value</div>
          <div className="mt-1.5 text-xl font-bold text-slate-900 font-mono tabular-nums">
            {formatINRCompact(data.kpis.total_stock_value)}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {formatNumber(data.kpis.total_closing_stock)} units in hand
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">Pending Orders</div>
          <div className="mt-1.5 text-xl font-bold text-amber-700 font-mono tabular-nums">
            {formatNumber(data.kpis.pending_order_qty)} units
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {data.kpis.pending_order_count} active · {formatINRCompact(data.kpis.pending_order_value)}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">Old Stock Alerts (&gt;90d)</div>
          <div className="mt-1.5 text-xl font-bold text-red-700 font-mono tabular-nums">
            {formatNumber(data.kpis.old_stock_90_plus_qty)} units
          </div>
          <div className="mt-1 text-xs text-red-600 font-mono tabular-nums">
            {formatNumber(data.kpis.old_stock_120_plus_qty)} units &gt;120 days
          </div>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between mb-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Monthly Billing, Secondary Sales & Liquidation</h3>
              <p className="text-xs text-slate-500">Unit movement comparison across months</p>
            </div>
            <button
              onClick={() => onNavigate('performance')}
              className="text-xs font-medium text-teal-700 hover:underline cursor-pointer"
            >
              Performance Details
            </button>
          </div>
          <MonthlyTrendChart data={data.monthly_trend} />
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Four-Stockist Comparison</h3>
              <p className="text-xs text-slate-500">Primary, secondary & closing stock value (₹)</p>
            </div>
            <button
              onClick={() => onNavigate('liquidation')}
              className="text-xs font-medium text-teal-700 hover:underline cursor-pointer"
            >
              Liquidation Report
            </button>
          </div>
          <StockistComparisonChart data={data.stockist_comparison} />
        </div>
      </div>

      {/* Stockist Summary Matrix */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Stockist-wise Business Summary</h3>
            <p className="text-xs text-slate-500">Click any stockist row to open its dedicated dashboard</p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <th className="py-2.5 px-4">Stockist Name</th>
                <th className="py-2.5 px-4 text-right">Primary Qty</th>
                <th className="py-2.5 px-4 text-right">Primary Value</th>
                <th className="py-2.5 px-4 text-right">Secondary Qty</th>
                <th className="py-2.5 px-4 text-right">Secondary Value</th>
                <th className="py-2.5 px-4 text-right">Liquidation %</th>
                <th className="py-2.5 px-4 text-right">Closing Stock</th>
                <th className="py-2.5 px-4 text-right">Stock Value</th>
                <th className="py-2.5 px-4 text-right">Pending Orders</th>
                <th className="py-2.5 px-4 text-right">&gt;120d Stock</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.stockist_comparison.map((row) => (
                <tr
                  key={row.stockist_id}
                  onClick={() => onSelectStockist(row.stockist_id)}
                  className={`hover:bg-slate-50 cursor-pointer transition-colors ${
                    selectedStockistId === row.stockist_id ? 'bg-teal-50/50' : ''
                  }`}
                >
                  <td className="py-2.5 px-4 font-semibold text-slate-900">{row.stockist_name}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatNumber(row.primary_qty)}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatINR(row.primary_amount, 0)}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-teal-700 font-medium">
                    {formatNumber(row.secondary_qty)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatINR(row.secondary_amount, 0)}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">
                    {row.liquidation_pct.toFixed(1)}%
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                    {formatNumber(row.closing_stock)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatINR(row.stock_value, 0)}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-amber-700">
                    {formatNumber(row.pending_order_qty)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-red-700 font-medium">
                    {formatNumber(row.old_stock_120_plus_qty)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bottom Intelligence Grid: Fast Moving, Slow Moving, Old Stock Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-600" />
              <h3 className="text-sm font-bold text-slate-900">Fast Moving Products</h3>
            </div>
            <button onClick={() => onNavigate('performance')} className="text-xs font-medium text-teal-700 hover:underline cursor-pointer">
              View All
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {data.fast_moving_preview.map((item) => (
              <div
                key={item.product_id}
                onClick={() => onNavigate('search', { productQuery: item.product_name })}
                className="px-4 py-2.5 flex items-center justify-between hover:bg-slate-50 cursor-pointer text-xs"
              >
                <div>
                  <div className="font-semibold text-slate-900">{item.product_name}</div>
                  <div className="text-slate-500">
                    {item.category} · Liq. {item.liquidation_pct.toFixed(1)}%
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <div className="font-semibold text-emerald-700">{formatNumber(item.secondary_qty)} sold</div>
                  <div className="text-slate-500">{formatINRCompact(item.secondary_amount)}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <TrendingDown className="w-4 h-4 text-amber-600" />
              <h3 className="text-sm font-bold text-slate-900">Slow Moving Products</h3>
            </div>
            <button onClick={() => onNavigate('performance')} className="text-xs font-medium text-teal-700 hover:underline cursor-pointer">
              View All
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {data.slow_moving_preview.length === 0 ? (
              <div className="p-4 text-xs text-slate-500">No slow moving products detected in current scope.</div>
            ) : (
              data.slow_moving_preview.map((item) => (
                <div
                  key={item.product_id}
                  onClick={() => onNavigate('search', { productQuery: item.product_name })}
                  className="px-4 py-2.5 flex items-center justify-between hover:bg-slate-50 cursor-pointer text-xs"
                >
                  <div className="pr-2">
                    <div className="font-semibold text-slate-900">{item.product_name}</div>
                    <div className="text-amber-700 truncate max-w-48">
                      {item.slow_reasons[0] || 'Low secondary velocity'}
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums shrink-0">
                    <div className="font-semibold text-slate-900">{formatNumber(item.closing_stock)} stock</div>
                    <div className="text-slate-500">{formatNumber(item.secondary_qty)} sold</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-red-600" />
              <h3 className="text-sm font-bold text-slate-900">Old Stock Ageing Alerts</h3>
            </div>
            <button onClick={() => onNavigate('ageing')} className="text-xs font-medium text-teal-700 hover:underline cursor-pointer">
              Ageing Report
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {data.old_stock_alerts.length === 0 ? (
              <div className="p-4 text-xs text-slate-500">No stock batches older than 60 days.</div>
            ) : (
              data.old_stock_alerts.map((lot) => (
                <div
                  key={lot.lot_id}
                  onClick={() => onNavigate('ageing')}
                  className="px-4 py-2.5 flex items-center justify-between hover:bg-slate-50 cursor-pointer text-xs"
                >
                  <div>
                    <div className="font-semibold text-slate-900">{lot.product_name}</div>
                    <div className="text-slate-500">
                      {lot.stockist_name} · {formatMonthLabel(lot.billing_month)}
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums shrink-0">
                    <div className={`font-semibold ${lot.age_days !== null && lot.age_days > 120 ? 'text-red-700' : 'text-amber-700'}`}>
                      {lot.age_days !== null ? `${lot.age_days} Days` : 'Unknown Age'}
                    </div>
                    <div className="text-slate-500">{formatNumber(lot.remaining_stock)} left</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
