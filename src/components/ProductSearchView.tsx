import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { apiFetch, formatINR, formatMonthLabel, formatNumber } from '../utils/format.ts';
import type { ProductSearchResult } from '../types/pharma.ts';

interface ProductSearchViewProps {
  initialQuery?: string;
  availableMonths: string[];
}

export function ProductSearchView({ initialQuery = 'PANTIN L', availableMonths }: ProductSearchViewProps) {
  const [query, setQuery] = useState(initialQuery || 'PANTIN L');
  const [month, setMonth] = useState('ALL');
  const [result, setResult] = useState<ProductSearchResult | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (initialQuery) setQuery(initialQuery);
  }, [initialQuery]);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const data = await apiFetch<ProductSearchResult>(
          `/api/search?q=${encodeURIComponent(query)}&month=${encodeURIComponent(month)}`
        );
        if (active) setResult(data);
      } catch {
        // ignore transient search error
      } finally {
        if (active) setLoading(false);
      }
    }, 150);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, month]);

  const quickProducts = ['PANTIN L', 'PANTIN D', 'PANTIN', 'PANTIN IV', 'AZICURE 500', 'UROFLUX 0.4'];

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Instant Product Intelligence Search</h2>
            <p className="text-xs text-slate-500">
              Type any product name or code to inspect Primary Billing, Secondary Sales, Liquidation, Closing Stock, Pending Orders, and Stock Ageing across all four stockists simultaneously.
            </p>
          </div>
          <select
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="text-xs font-medium bg-white border border-slate-300 rounded-md px-3 py-2 text-slate-800"
          >
            <option value="ALL">All Months (Cumulative)</option>
            {availableMonths.map((m) => (
              <option key={m} value={m}>
                {formatMonthLabel(m)}
              </option>
            ))}
          </select>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search product name or code (e.g., PANTIN L, PANTIN D, PANTIN IV)..."
            className="w-full pl-10 pr-4 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:bg-white focus:ring-2 focus:ring-teal-600 font-medium"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500 font-medium">Quick lookup:</span>
          {quickProducts.map((qp) => (
            <button
              key={qp}
              onClick={() => setQuery(qp)}
              className={`px-2.5 py-1 rounded-md border text-xs font-medium transition-colors cursor-pointer ${
                query.toUpperCase() === qp
                  ? 'bg-teal-700 text-white border-teal-700'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {qp}
            </button>
          ))}
        </div>
      </div>

      {loading && !result ? (
        <div className="h-64 bg-white border border-slate-200 rounded-lg animate-pulse" />
      ) : result && result.matches.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-10 text-center">
          <p className="text-sm font-semibold text-slate-800">No products matched &ldquo;{query}&rdquo;</p>
          <p className="text-xs text-slate-500 mt-1">Try searching by product name, code, or therapeutic category.</p>
        </div>
      ) : (
        result?.matches.map((match) => (
          <div key={match.product.id} className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            {/* Product Combined Header */}
            <div className="px-5 py-4 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="flex items-baseline gap-3">
                  <h3 className="text-lg font-bold tracking-tight">{match.product.name}</h3>
                  <span className="text-xs font-mono text-slate-300">
                    {match.product.code} · {match.product.category} · PTR {formatINR(match.product.ptr)} / {match.product.unit}
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-6 text-xs font-mono tabular-nums">
                <div>
                  <div className="text-slate-400">Combined Primary</div>
                  <div className="font-bold text-sm">
                    {formatNumber(match.combined.primary_qty)} ({formatINR(match.combined.primary_amount, 0)})
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Combined Secondary</div>
                  <div className="font-bold text-sm text-teal-300">
                    {formatNumber(match.combined.secondary_qty)} ({formatINR(match.combined.secondary_amount, 0)})
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Combined Liquidation</div>
                  <div className="font-bold text-sm">
                    {formatNumber(match.combined.liquidated_qty)} ({match.combined.liquidation_pct.toFixed(1)}%)
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Combined Closing</div>
                  <div className="font-bold text-sm text-sky-300">
                    {formatNumber(match.combined.closing_stock)} ({formatINR(match.combined.closing_value, 0)})
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Pending Orders</div>
                  <div className="font-bold text-sm text-amber-300">
                    {formatNumber(match.combined.pending_order_qty)} units
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Max Stock Age</div>
                  <div className="font-bold text-sm">
                    {match.combined.max_age_days !== null
                      ? `${match.combined.max_age_days}d (${match.combined.max_age_months}m)`
                      : match.combined.ageing_status}
                  </div>
                </div>
              </div>
            </div>

            {/* 4 Stockists Side-by-Side Breakdown */}
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-slate-200">
              {match.by_stockist.map((stk) => (
                <div key={stk.stockist_id} className="p-4 space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <h4 className="text-xs font-bold text-slate-900 tracking-wide">{stk.stockist_name}</h4>
                    <span
                      className={`text-[11px] font-semibold ${
                        stk.max_age_days !== null && stk.max_age_days > 120
                          ? 'text-red-700'
                          : stk.max_age_days !== null && stk.max_age_days > 60
                            ? 'text-amber-700'
                            : 'text-slate-500'
                      }`}
                    >
                      {stk.age_bucket}
                    </span>
                  </div>

                  <dl className="space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <dt className="text-slate-500">Primary Billing</dt>
                      <dd className="font-mono tabular-nums font-semibold text-slate-900">
                        {formatNumber(stk.primary_qty)} · {formatINR(stk.primary_amount, 0)}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between">
                      <dt className="text-slate-500">Secondary Sales</dt>
                      <dd className="font-mono tabular-nums font-semibold text-teal-700">
                        {formatNumber(stk.secondary_qty)} · {formatINR(stk.secondary_amount, 0)}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between">
                      <dt className="text-slate-500">Liquidation</dt>
                      <dd className="font-mono tabular-nums font-semibold text-slate-900">
                        {formatNumber(stk.liquidated_qty)} ({stk.liquidation_pct.toFixed(1)}%)
                      </dd>
                    </div>
                    <div className="flex items-center justify-between">
                      <dt className="text-slate-500">Closing Stock</dt>
                      <dd className="font-mono tabular-nums font-bold text-slate-900">
                        {formatNumber(stk.closing_stock)} ({formatINR(stk.closing_value, 0)})
                      </dd>
                    </div>
                    <div className="flex items-center justify-between">
                      <dt className="text-slate-500">Pending Order</dt>
                      <dd className="font-mono tabular-nums font-semibold text-amber-700">
                        {stk.pending_order_qty > 0
                          ? `${formatNumber(stk.pending_order_qty)} (${stk.pending_order_status})`
                          : '0'}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between pt-1 border-t border-slate-100">
                      <dt className="text-slate-500">Stock Ageing</dt>
                      <dd className="font-mono tabular-nums text-right">
                        {stk.max_age_days !== null ? (
                          <span className="font-semibold text-slate-900">
                            {stk.max_age_days}d / {stk.max_age_months}m{' '}
                            <span className="text-slate-400 font-normal">({stk.date_precision})</span>
                          </span>
                        ) : (
                          <span className="text-slate-500">
                            {stk.closing_stock > 0 ? 'Unknown Date' : 'Nil Stock'}
                          </span>
                        )}
                      </dd>
                    </div>
                  </dl>
                </div>
              ))}
            </div>
          </div>
        ))
      )}
    </div>
  );
}
