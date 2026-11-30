import { useState } from 'react';
import { formatINRCompact, formatMonthLabel, formatNumber } from '../utils/format.ts';
import type { MonthlyComparisonPoint } from '../types/pharma.ts';

interface MonthlyTrendChartProps {
  data: MonthlyComparisonPoint[];
}

export function MonthlyTrendChart({ data }: MonthlyTrendChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (!data || data.length === 0) {
    return (
      <div className="h-60 flex items-center justify-center text-sm text-slate-500">
        No monthly movement data recorded yet.
      </div>
    );
  }

  const maxVal = Math.max(
    10,
    ...data.flatMap((d) => [d.primary_qty, d.secondary_qty, d.liquidated_qty])
  );

  const width = 640;
  const height = 220;
  const padLeft = 46;
  const padRight = 16;
  const padTop = 18;
  const padBottom = 34;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const groupW = plotW / data.length;
  const barW = Math.min(20, Math.max(8, groupW * 0.24));

  const yTicks = [0, 0.25, 0.5, 0.75, 1];

  return (
    <div className="relative">
      <div className="flex items-center justify-end gap-5 mb-3 text-xs text-slate-600">
        <div className="flex items-center gap-1.5">
          <span className="inline-block w-2.5 h-2.5 rounded-xs bg-slate-800" />
          <span>Primary Billing</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="inline-block w-2.5 h-2.5 rounded-xs bg-teal-600" />
          <span>Secondary Sales</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="inline-block w-2.5 h-2.5 rounded-xs bg-amber-500" />
          <span>Liquidated</span>
        </div>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-56 overflow-visible">
        {yTicks.map((t) => {
          const y = padTop + plotH * (1 - t);
          const val = Math.round(maxVal * t);
          return (
            <g key={t}>
              <line x1={padLeft} y1={y} x2={width - padRight} y2={y} stroke="#e2e8f0" strokeDasharray={t === 0 ? undefined : '3 3'} />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-slate-400 text-[10px] font-mono tabular-nums"
              >
                {formatNumber(val)}
              </text>
            </g>
          );
        })}

        {data.map((d, i) => {
          const cx = padLeft + groupW * i + groupW / 2;
          const priH = (d.primary_qty / maxVal) * plotH;
          const secH = (d.secondary_qty / maxVal) * plotH;
          const liqH = (d.liquidated_qty / maxVal) * plotH;
          const isHovered = hoverIdx === i;

          return (
            <g
              key={d.month}
              onMouseEnter={() => setHoverIdx(i)}
              onMouseLeave={() => setHoverIdx(null)}
              className="cursor-pointer"
            >
              {isHovered && (
                <rect
                  x={padLeft + groupW * i + 4}
                  y={padTop}
                  width={groupW - 8}
                  height={plotH}
                  fill="#f1f5f9"
                  rx={4}
                />
              )}
              <rect
                x={cx - barW * 1.5 - 2}
                y={padTop + plotH - priH}
                width={barW}
                height={Math.max(0, priH)}
                rx={2}
                fill="#1e293b"
              />
              <rect
                x={cx - barW * 0.5}
                y={padTop + plotH - secH}
                width={barW}
                height={Math.max(0, secH)}
                rx={2}
                fill="#0d9488"
              />
              <rect
                x={cx + barW * 0.5 + 2}
                y={padTop + plotH - liqH}
                width={barW}
                height={Math.max(0, liqH)}
                rx={2}
                fill="#f59e0b"
              />
              <text
                x={cx}
                y={height - 10}
                textAnchor="middle"
                className={`text-[11px] font-medium ${isHovered ? 'fill-slate-900' : 'fill-slate-500'}`}
              >
                {formatMonthLabel(d.month)}
              </text>
            </g>
          );
        })}
      </svg>

      {hoverIdx !== null && data[hoverIdx] && (
        <div className="mt-2 px-3 py-2 bg-slate-900 text-white rounded-md text-xs flex flex-wrap items-center justify-between gap-4">
          <span className="font-semibold">{formatMonthLabel(data[hoverIdx].month)}</span>
          <div className="flex items-center gap-4 tabular-nums font-mono">
            <span>Primary: {formatNumber(data[hoverIdx].primary_qty)} ({formatINRCompact(data[hoverIdx].primary_amount)})</span>
            <span>Secondary: {formatNumber(data[hoverIdx].secondary_qty)} ({formatINRCompact(data[hoverIdx].secondary_amount)})</span>
            <span>Liquidated: {formatNumber(data[hoverIdx].liquidated_qty)}</span>
          </div>
        </div>
      )}
    </div>
  );
}

interface StockistBarRow {
  stockist_id: number;
  stockist_name: string;
  primary_amount: number;
  secondary_amount: number;
  stock_value: number;
  liquidation_pct: number;
}

export function StockistComparisonChart({ data }: { data: StockistBarRow[] }) {
  const maxAmt = Math.max(1000, ...data.flatMap((d) => [d.primary_amount, d.secondary_amount, d.stock_value]));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-end gap-4 text-xs text-slate-600">
        <div className="flex items-center gap-1.5">
          <span className="inline-block w-2.5 h-2.5 rounded-xs bg-slate-800" />
          <span>Primary</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="inline-block w-2.5 h-2.5 rounded-xs bg-teal-600" />
          <span>Secondary</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="inline-block w-2.5 h-2.5 rounded-xs bg-sky-600" />
          <span>Closing Value</span>
        </div>
      </div>

      {data.map((row) => (
        <div key={row.stockist_id} className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-800">{row.stockist_name}</span>
            <span className="text-slate-500 font-mono tabular-nums">
              Liq. {row.liquidation_pct.toFixed(1)}% · Stock {formatINRCompact(row.stock_value)}
            </span>
          </div>
          <div className="space-y-1">
            <div className="h-2 w-full bg-slate-100 rounded-xs overflow-hidden">
              <div
                className="h-full bg-slate-800 transition-all duration-200"
                style={{ width: `${Math.min(100, (row.primary_amount / maxAmt) * 100)}%` }}
              />
            </div>
            <div className="h-2 w-full bg-slate-100 rounded-xs overflow-hidden">
              <div
                className="h-full bg-teal-600 transition-all duration-200"
                style={{ width: `${Math.min(100, (row.secondary_amount / maxAmt) * 100)}%` }}
              />
            </div>
            <div className="h-2 w-full bg-slate-100 rounded-xs overflow-hidden">
              <div
                className="h-full bg-sky-600 transition-all duration-200"
                style={{ width: `${Math.min(100, (row.stock_value / maxAmt) * 100)}%` }}
              />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
