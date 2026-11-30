import { useState } from 'react';
import { AlertCircle, CheckSquare, FileSpreadsheet, FileText, Image as ImageIcon, Upload } from 'lucide-react';
import { apiFetch } from '../utils/format.ts';
import type { ExtractedImportRow, ImportRecordType, Product, Stockist } from '../types/pharma.ts';

interface ImportViewProps {
  stockists: Stockist[];
  products: Product[];
  onDataChanged: () => void;
}

export function ImportView({ stockists, products, onDataChanged }: ImportViewProps) {
  const [defaultRecordType, setDefaultRecordType] = useState<ImportRecordType>('primary_billing');
  const [defaultMonth, setDefaultMonth] = useState(new Date().toISOString().slice(0, 7));
  const [selectedFileName, setSelectedFileName] = useState('');
  const [parsing, setParsing] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [rows, setRows] = useState<ExtractedImportRow[]>([]);
  const [parseMode, setParseMode] = useState('');
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const handleFileSelected = async (file: File | null) => {
    if (!file) return;
    setError('');
    setSuccessMsg('');
    setSelectedFileName(file.name);
    setParsing(true);

    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Could not read file'));
        reader.readAsDataURL(file);
      });

      const res = await apiFetch<{ rows: ExtractedImportRow[]; mode: string }>('/api/import/parse', {
        method: 'POST',
        body: JSON.stringify({
          fileName: file.name,
          mimeType: file.type,
          base64Data,
          defaultRecordType,
          defaultMonth,
        }),
      });

      setRows(res.rows);
      setParseMode(res.mode);
      if (res.rows.length === 0) {
        setError('No tabular line items could be extracted from this file.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Extraction failed');
    } finally {
      setParsing(false);
    }
  };

  const updateRow = (idx: number, patch: Partial<ExtractedImportRow>) => {
    setRows((prev) =>
      prev.map((r, i) => {
        if (i !== idx) return r;
        const next = { ...r, ...patch };
        if (next.stockist_id && next.product_id) {
          next.uncertain = next.confidence !== 'high';
        }
        return next;
      })
    );
  };

  const confirmAllReady = () => {
    setRows((prev) =>
      prev.map((r) => ({
        ...r,
        confirmed: Boolean(r.stockist_id && r.product_id),
      }))
    );
  };

  const handleCommit = async () => {
    setCommitting(true);
    setError('');
    setSuccessMsg('');
    try {
      const confirmedCount = rows.filter((r) => r.confirmed).length;
      if (confirmedCount === 0) {
        setError('Check the Confirm box on at least one verified row before saving.');
        setCommitting(false);
        return;
      }

      const res = await apiFetch<{ importedCount: number }>('/api/import/commit', {
        method: 'POST',
        body: JSON.stringify({ rows }),
      });

      setSuccessMsg(`Imported ${res.importedCount} verified records into local SQLite database (automatic pre-import backup created).`);
      setRows([]);
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed');
    } finally {
      setCommitting(false);
    }
  };

  const uncertainCount = rows.filter((r) => r.uncertain).length;
  const confirmedCount = rows.filter((r) => r.confirmed).length;

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Physical Data Import & OCR Verification</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Upload Excel spreadsheets (.xlsx, .xls, .csv) offline, or upload PDF invoices and photographs of handwritten registers for OCR extraction. Extracted quantities always open in this editable preview table—uncertain rows are never saved without your explicit confirmation.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Default Record Type</label>
            <select
              value={defaultRecordType}
              onChange={(e) => setDefaultRecordType(e.target.value as ImportRecordType)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
            >
              <option value="primary_billing">Primary Billing</option>
              <option value="secondary_sales">Secondary Sales</option>
              <option value="closing_stock">Closing / Opening Stock</option>
              <option value="order">Stockist Orders</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Default Billing Month</label>
            <input
              type="month"
              value={defaultMonth}
              onChange={(e) => setDefaultMonth(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md font-mono"
            />
          </div>
          <div className="flex items-end">
            <label className="w-full flex items-center justify-center gap-2 px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-md cursor-pointer">
              <Upload className="w-4 h-4" />
              <span>{parsing ? 'Extracting Records...' : 'Choose Excel, PDF, or Photo'}</span>
              <input
                type="file"
                accept=".xlsx,.xls,.csv,.pdf,image/*"
                className="hidden"
                onChange={(e) => handleFileSelected(e.target.files?.[0] ?? null)}
              />
            </label>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-6 pt-2 text-xs text-slate-500 border-t border-slate-100">
          <div className="flex items-center gap-1.5">
            <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
            <span>Excel / CSV (100% Offline Parsing)</span>
          </div>
          <div className="flex items-center gap-1.5">
            <FileText className="w-4 h-4 text-sky-700" />
            <span>PDF Statements (OCR Extraction)</span>
          </div>
          <div className="flex items-center gap-1.5">
            <ImageIcon className="w-4 h-4 text-amber-700" />
            <span>Physical Register Photos (JPG / PNG)</span>
          </div>
          {selectedFileName && (
            <span className="font-mono text-slate-700 ml-auto">
              Loaded: {selectedFileName} {parseMode ? `(${parseMode})` : ''}
            </span>
          )}
        </div>
      </div>

      {error && (
        <div className="px-4 py-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-700 font-medium">
          {error}
        </div>
      )}

      {successMsg && (
        <div className="px-4 py-3 bg-emerald-50 border border-emerald-200 rounded-md text-xs text-emerald-800 font-medium">
          {successMsg}
        </div>
      )}

      {rows.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden space-y-0">
          <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50">
            <div className="flex items-center gap-3 text-xs">
              <span className="font-bold text-slate-900">Extracted Preview ({rows.length} rows)</span>
              {uncertainCount > 0 && (
                <span className="flex items-center gap-1 text-amber-800 font-semibold">
                  <AlertCircle className="w-3.5 h-3.5" />
                  {uncertainCount} uncertain rows require manual review
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={confirmAllReady}
                className="px-3 py-1.5 border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium rounded-md flex items-center gap-1 cursor-pointer"
              >
                <CheckSquare className="w-3.5 h-3.5" /> Confirm All Mapped Rows
              </button>
              <button
                type="button"
                disabled={committing || confirmedCount === 0}
                onClick={handleCommit}
                className="px-4 py-1.5 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-md cursor-pointer disabled:opacity-50"
              >
                {committing ? 'Importing...' : `Confirm & Import (${confirmedCount} rows)`}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-2 px-3">Confirm</th>
                  <th className="py-2 px-3">Type</th>
                  <th className="py-2 px-3">Stockist</th>
                  <th className="py-2 px-3">Product</th>
                  <th className="py-2 px-3">Month</th>
                  <th className="py-2 px-3">Opening</th>
                  <th className="py-2 px-3">Primary</th>
                  <th className="py-2 px-3">Secondary</th>
                  <th className="py-2 px-3">Closing</th>
                  <th className="py-2 px-3">Order</th>
                  <th className="py-2 px-3">Confidence / Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r, idx) => (
                  <tr key={r.row_id} className={r.uncertain ? 'bg-amber-50/60' : 'hover:bg-slate-50'}>
                    <td className="py-2 px-3 text-center">
                      <input
                        type="checkbox"
                        checked={r.confirmed}
                        onChange={(e) => updateRow(idx, { confirmed: e.target.checked })}
                        className="w-4 h-4 accent-teal-700 cursor-pointer"
                      />
                    </td>
                    <td className="py-2 px-3">
                      <select
                        value={r.record_type}
                        onChange={(e) => updateRow(idx, { record_type: e.target.value as ImportRecordType })}
                        className="border border-slate-300 rounded-sm px-1.5 py-1 text-xs bg-white"
                      >
                        <option value="primary_billing">Primary</option>
                        <option value="secondary_sales">Secondary</option>
                        <option value="closing_stock">Closing</option>
                        <option value="order">Order</option>
                      </select>
                    </td>
                    <td className="py-2 px-3">
                      <select
                        value={r.stockist_id ?? ''}
                        onChange={(e) => updateRow(idx, { stockist_id: e.target.value ? Number(e.target.value) : null })}
                        className={`border rounded-sm px-1.5 py-1 text-xs bg-white ${
                          !r.stockist_id ? 'border-red-400 bg-red-50' : 'border-slate-300'
                        }`}
                      >
                        <option value="">-- Select ({r.stockist_name_raw || 'Unknown'}) --</option>
                        {stockists.map((s) => (
                          <option key={s.id} value={s.id}>{s.name}</option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2 px-3">
                      <select
                        value={r.product_id ?? ''}
                        onChange={(e) => updateRow(idx, { product_id: e.target.value ? Number(e.target.value) : null })}
                        className={`border rounded-sm px-1.5 py-1 text-xs bg-white ${
                          !r.product_id ? 'border-red-400 bg-red-50' : 'border-slate-300'
                        }`}
                      >
                        <option value="">-- Select ({r.product_name_raw || 'Unknown'}) --</option>
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>{p.name}</option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2 px-3">
                      <input
                        type="month"
                        value={r.billing_month}
                        onChange={(e) => updateRow(idx, { billing_month: e.target.value })}
                        className="border border-slate-300 rounded-sm px-1.5 py-1 text-xs font-mono"
                      />
                    </td>
                    <td className="py-2 px-3">
                      <input
                        type="number"
                        value={r.opening_stock ?? ''}
                        onChange={(e) => updateRow(idx, { opening_stock: e.target.value === '' ? null : Number(e.target.value) })}
                        className="w-16 border border-slate-300 rounded-sm px-1.5 py-1 text-xs font-mono text-right"
                      />
                    </td>
                    <td className="py-2 px-3">
                      <input
                        type="number"
                        value={r.primary_billing_qty ?? ''}
                        onChange={(e) => updateRow(idx, { primary_billing_qty: e.target.value === '' ? null : Number(e.target.value) })}
                        className="w-16 border border-slate-300 rounded-sm px-1.5 py-1 text-xs font-mono text-right"
                      />
                    </td>
                    <td className="py-2 px-3">
                      <input
                        type="number"
                        value={r.secondary_sales_qty ?? ''}
                        onChange={(e) => updateRow(idx, { secondary_sales_qty: e.target.value === '' ? null : Number(e.target.value) })}
                        className="w-16 border border-slate-300 rounded-sm px-1.5 py-1 text-xs font-mono text-right"
                      />
                    </td>
                    <td className="py-2 px-3">
                      <input
                        type="number"
                        value={r.closing_stock_qty ?? ''}
                        onChange={(e) => updateRow(idx, { closing_stock_qty: e.target.value === '' ? null : Number(e.target.value) })}
                        className="w-16 border border-slate-300 rounded-sm px-1.5 py-1 text-xs font-mono text-right"
                      />
                    </td>
                    <td className="py-2 px-3">
                      <input
                        type="number"
                        value={r.order_qty ?? ''}
                        onChange={(e) => updateRow(idx, { order_qty: e.target.value === '' ? null : Number(e.target.value) })}
                        className="w-16 border border-slate-300 rounded-sm px-1.5 py-1 text-xs font-mono text-right"
                      />
                    </td>
                    <td className="py-2 px-3">
                      <div className={`font-semibold ${r.confidence === 'high' && !r.uncertain ? 'text-emerald-700' : 'text-amber-800'}`}>
                        {r.confidence.toUpperCase()}
                      </div>
                      <div className="text-[11px] text-slate-500 max-w-48 truncate" title={r.notes}>
                        {r.notes}
                      </div>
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
