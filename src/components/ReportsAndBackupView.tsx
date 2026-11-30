import { useEffect, useState } from 'react';
import { Database, Download, FileSpreadsheet, HardDrive, Printer, RotateCcw, ShieldCheck, Upload } from 'lucide-react';
import { apiFetch, formatINR, formatMonthLabel, formatNumber } from '../utils/format.ts';
import type { BackupEntry, Product, Stockist } from '../types/pharma.ts';

interface ReportsViewProps {
  stockists: Stockist[];
  products: Product[];
  availableMonths: string[];
}

const REPORT_TYPES = [
  { id: 'primary-billing', label: 'Monthly Primary Billing Report' },
  { id: 'secondary-sales', label: 'Monthly Secondary Sales Report' },
  { id: 'liquidation', label: 'Monthly Liquidation Report' },
  { id: 'stockist-wise', label: 'Stockist-wise Report' },
  { id: 'product-wise', label: 'Product-wise Report' },
  { id: 'closing-stock', label: 'Closing Stock Report' },
  { id: 'ageing', label: 'Ageing Report' },
  { id: 'fast-moving', label: 'Fast Moving Report' },
  { id: 'slow-moving', label: 'Slow Moving Report' },
  { id: 'pending-orders', label: 'Pending Order Report' },
];

export function ReportsView({ stockists, products, availableMonths }: ReportsViewProps) {
  const [reportType, setReportType] = useState('primary-billing');
  const [stockistId, setStockistId] = useState('ALL');
  const [productId, setProductId] = useState('ALL');
  const [month, setMonth] = useState('ALL');
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const qs = new URLSearchParams({ stockistId, productId, month });
        const res = await apiFetch<{ rows: Array<Record<string, unknown>> }>(
          `/api/reports/${reportType}?${qs.toString()}`
        );
        setRows(res.rows);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [reportType, stockistId, productId, month]);

  const columns = rows.length > 0 ? Object.keys(rows[0]) : [];
  const exportUrl = `/api/reports/${reportType}?${new URLSearchParams({
    stockistId,
    productId,
    month,
    format: 'xlsx',
  }).toString()}`;

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 no-print">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Monthly & Yearly Business Reports</h2>
            <p className="text-xs text-slate-500">
              Generate, filter, print, or export any of the 10 operational and BI reports directly to Excel (.xlsx).
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => window.print()}
              className="px-3 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" /> Print Report
            </button>
            <a
              href={exportUrl}
              className="px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" /> Export Excel (.xlsx)
            </a>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Report Type</label>
            <select value={reportType} onChange={(e) => setReportType(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white font-medium">
              {REPORT_TYPES.map((r) => (
                <option key={r.id} value={r.id}>{r.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Stockist Filter</label>
            <select value={stockistId} onChange={(e) => setStockistId(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white">
              <option value="ALL">All 4 Stockists</option>
              {stockists.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Product Filter</label>
            <select value={productId} onChange={(e) => setProductId(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white">
              <option value="ALL">All Products</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Month / Year Period</label>
            <select value={month} onChange={(e) => setMonth(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white">
              <option value="ALL">All Months (Cumulative)</option>
              <option value="2026">Full Year 2026</option>
              {availableMonths.map((m) => (
                <option key={m} value={m}>{formatMonthLabel(m)}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">
            {REPORT_TYPES.find((r) => r.id === reportType)?.label} · {formatMonthLabel(month)}
          </h3>
          <span className="text-xs font-mono text-slate-500">{rows.length} rows</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                {columns.map((col) => (
                  <th key={col} className="py-2.5 px-3 whitespace-nowrap">
                    {col.replace(/_/g, ' ')}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={Math.max(1, columns.length)} className="p-6 text-center text-slate-500">
                    Generating report...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={Math.max(1, columns.length)} className="p-8 text-center text-slate-500">
                    No records found for selected filters.
                  </td>
                </tr>
              ) : (
                rows.map((row, rIdx) => (
                  <tr key={rIdx} className="hover:bg-slate-50">
                    {columns.map((col) => {
                      const val = row[col];
                      const isINR = col.includes('INR') || col === 'PTR';
                      const isNum = typeof val === 'number';
                      return (
                        <td
                          key={col}
                          className={`py-2.5 px-3 whitespace-nowrap ${
                            isNum ? 'font-mono tabular-nums text-right' : 'text-slate-800'
                          }`}
                        >
                          {isINR && isNum ? formatINR(val) : isNum ? formatNumber(val) : String(val ?? '-')}
                        </td>
                      );
                    })}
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

/* ---------------- BACKUP, DATA SECURITY & DESKTOP PACKAGING VIEW ---------------- */
export function BackupSecurityView({ onDataChanged }: { onDataChanged: () => void }) {
  const [backups, setBackups] = useState<BackupEntry[]>([]);
  const [backupsDir, setBackupsDir] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [error, setError] = useState('');
  const [confirmRestoreFile, setConfirmRestoreFile] = useState<string | null>(null);

  const loadBackups = async () => {
    const res = await apiFetch<{ backups: BackupEntry[]; backups_dir: string }>('/api/backups');
    setBackups(res.backups);
    setBackupsDir(res.backups_dir);
  };

  useEffect(() => {
    loadBackups();
  }, []);

  const handleCreateBackup = async () => {
    setError('');
    setStatusMsg('');
    try {
      const created = await apiFetch<BackupEntry>('/api/backups/create', {
        method: 'POST',
        body: JSON.stringify({ reason: 'Manual Snapshot' }),
      });
      setStatusMsg(`Backup snapshot created: ${created.filename}`);
      await loadBackups();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Backup failed');
    }
  };

  const handleRestoreSnapshot = async (filename: string) => {
    setError('');
    setStatusMsg('');
    try {
      await apiFetch('/api/backups/restore', {
        method: 'POST',
        body: JSON.stringify({ filename }),
      });
      setConfirmRestoreFile(null);
      setStatusMsg(`Database successfully restored from ${filename}.`);
      await loadBackups();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Restore failed');
    }
  };

  const handleRestoreJsonFile = async (file: File | null) => {
    if (!file) return;
    setError('');
    setStatusMsg('');
    try {
      const text = await file.text();
      const jsonBackup = JSON.parse(text) as Record<string, unknown>;
      await apiFetch('/api/backups/restore', {
        method: 'POST',
        body: JSON.stringify({ jsonBackup }),
      });
      setStatusMsg(`Database successfully restored from ${file.name}.`);
      await loadBackups();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid JSON backup file');
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">SQLite Data Security, Automatic Backups & Restore</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              All records are stored permanently on disk in a WAL-mode local SQLite database. Automatic daily and pre-import backups protect against accidental edits or Windows restarts.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleCreateBackup}
              className="px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer"
            >
              <Database className="w-3.5 h-3.5" /> Create Backup Now
            </button>
            <a
              href="/api/backups/export-json"
              className="px-3 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-md flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" /> Export JSON Backup
            </a>
            <label className="px-3 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer">
              <Upload className="w-3.5 h-3.5" /> Restore from JSON
              <input
                type="file"
                accept=".json"
                className="hidden"
                onChange={(e) => handleRestoreJsonFile(e.target.files?.[0] ?? null)}
              />
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-slate-100 text-xs">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-slate-900">100% Offline Operational Storage</div>
              <div className="text-slate-500">No internet required for billing, secondary sales, liquidation, closing stock, ageing, or Excel reports.</div>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <HardDrive className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-slate-900">Windows Restart Safe (WAL Mode)</div>
              <div className="text-slate-500 font-mono break-all text-[11px]">{backupsDir}</div>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <RotateCcw className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-slate-900">Pre-Restore Safety Net</div>
              <div className="text-slate-500">Every restore automatically takes a safety snapshot of your current database before applying changes.</div>
            </div>
          </div>
        </div>
      </div>

      {statusMsg && (
        <div className="px-4 py-3 bg-emerald-50 border border-emerald-200 rounded-md text-xs text-emerald-800 font-medium">
          {statusMsg}
        </div>
      )}
      {error && (
        <div className="px-4 py-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-700 font-medium">
          {error}
        </div>
      )}

      {confirmRestoreFile && (
        <div className="p-4 bg-amber-50 border border-amber-300 rounded-lg flex flex-wrap items-center justify-between gap-4 text-xs">
          <div>
            <span className="font-bold text-amber-900">Confirm Database Restore:</span> Replace active records with snapshot{' '}
            <span className="font-mono">{confirmRestoreFile}</span>? A pre-restore safety backup will be saved first.
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setConfirmRestoreFile(null)}
              className="px-3 py-1.5 border border-slate-300 bg-white rounded-md font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              onClick={() => handleRestoreSnapshot(confirmRestoreFile)}
              className="px-3 py-1.5 bg-amber-700 text-white rounded-md font-semibold cursor-pointer"
            >
              Confirm Restore
            </button>
          </div>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">Local SQLite Backup Snapshots ({backups.length})</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <th className="py-2.5 px-4">Snapshot Filename</th>
                <th className="py-2.5 px-3">Trigger / Reason</th>
                <th className="py-2.5 px-3">Created At</th>
                <th className="py-2.5 px-3 text-right">Size</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {backups.map((b) => (
                <tr key={b.filename} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-mono text-slate-900">{b.filename}</td>
                  <td className="py-2.5 px-3 text-slate-700">{b.reason}</td>
                  <td className="py-2.5 px-3 font-mono text-slate-500">{b.created_at.slice(0, 19).replace('T', ' ')}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    {(b.size_bytes / 1024).toFixed(1)} KB
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <div className="inline-flex items-center gap-3">
                      <a
                        href={`/api/backups/download/${encodeURIComponent(b.filename)}`}
                        className="text-teal-700 hover:underline font-medium"
                      >
                        Download .db
                      </a>
                      <button
                        onClick={() => setConfirmRestoreFile(b.filename)}
                        className="text-amber-700 hover:underline font-medium cursor-pointer"
                      >
                        Restore
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Windows EXE Packaging Reference Panel */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-2 text-xs">
        <h3 className="text-sm font-bold text-slate-900">Windows Desktop EXE Installer Build Instructions</h3>
        <p className="text-slate-600">
          This repository includes <span className="font-mono text-slate-900">electron/main.cjs</span>,{' '}
          <span className="font-mono text-slate-900">electron-builder</span> config in{' '}
          <span className="font-mono text-slate-900">package.json</span>, and full documentation in{' '}
          <span className="font-mono text-slate-900">WINDOWS_EXE_BUILD.md</span>.
        </p>
        <div className="bg-slate-900 text-slate-100 font-mono p-3 rounded-md text-[11px] overflow-x-auto">
          npm install &amp;&amp; npm install -D electron electron-builder @electron/rebuild &amp;&amp; npx electron-rebuild -f -w better-sqlite3 &amp;&amp; npm run dist:win
        </div>
      </div>
    </div>
  );
}
