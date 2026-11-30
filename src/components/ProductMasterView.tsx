import { useEffect, useState } from 'react';
import { Edit2, Plus, Search, Trash2, X } from 'lucide-react';
import { apiFetch, formatINR, formatNumber } from '../utils/format.ts';
import type { ProductWithStockSummary } from '../types/pharma.ts';

interface ProductMasterViewProps {
  onDataChanged: () => void;
}

export function ProductMasterView({ onDataChanged }: ProductMasterViewProps) {
  const [products, setProducts] = useState<ProductWithStockSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [editing, setEditing] = useState<ProductWithStockSummary | null>(null);
  const [showForm, setShowForm] = useState(false);

  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [ptr, setPtr] = useState('');
  const [category, setCategory] = useState('PPI / Gastro');
  const [unit, setUnit] = useState('Strips');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const loadProducts = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<ProductWithStockSummary[]>('/api/products');
      setProducts(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load products');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProducts();
  }, []);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setCode('');
    setPtr('');
    setCategory('PPI / Gastro');
    setUnit('Strips');
    setError('');
    setShowForm(true);
  };

  const openEdit = (p: ProductWithStockSummary) => {
    setEditing(p);
    setName(p.name);
    setCode(p.code);
    setPtr(String(p.ptr));
    setCategory(p.category);
    setUnit(p.unit);
    setError('');
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      if (editing) {
        await apiFetch(`/api/products/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify({ name, code, ptr: Number(ptr), category, unit }),
        });
      } else {
        await apiFetch('/api/products', {
          method: 'POST',
          body: JSON.stringify({ name, code, ptr: Number(ptr), category, unit }),
        });
      }
      setShowForm(false);
      await loadProducts();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save product');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (p: ProductWithStockSummary) => {
    try {
      await apiFetch(`/api/products/${p.id}`, { method: 'DELETE' });
      await loadProducts();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete product');
    }
  };

  const categories = Array.from(new Set(products.map((p) => p.category))).sort();
  const filtered = products.filter((p) => {
    const matchesSearch =
      !search.trim() ||
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      p.code.toLowerCase().includes(search.toLowerCase());
    const matchesCat = categoryFilter === 'ALL' || p.category === categoryFilter;
    return matchesSearch && matchesCat;
  });

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Product Master & Stockist-wise Inventory</h2>
          <p className="text-xs text-slate-500">
            Manage all pharmaceutical brands, PTR pricing, therapeutic categories, and live stock balances across all 4 stockists.
          </p>
        </div>
        <button
          onClick={openCreate}
          className="px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" /> Add New Product
        </button>
      </div>

      {error && (
        <div className="px-4 py-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-700 font-medium">
          {error}
        </div>
      )}

      {showForm && (
        <form onSubmit={handleSave} className="bg-white border border-slate-300 rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <h3 className="text-sm font-bold text-slate-900">
              {editing ? `Edit Product — ${editing.name}` : 'Add Pharmaceutical Product'}
            </h3>
            <button type="button" onClick={() => setShowForm(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Product Name</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. PANTIN L"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Product Code</label>
              <input
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="e.g. PTN-L"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md font-mono focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">PTR / Price (₹)</label>
              <input
                required
                type="number"
                step="0.01"
                min="0"
                value={ptr}
                onChange={(e) => setPtr(e.target.value)}
                placeholder="142.50"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
              <input
                required
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="PPI / Gastro"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Unit</label>
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="Strips">Strips</option>
                <option value="Vials">Vials</option>
                <option value="Bottles">Bottles</option>
                <option value="Tubes">Tubes</option>
                <option value="Boxes">Boxes</option>
              </select>
            </div>
          </div>
          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Saving...' : editing ? 'Update Product' : 'Save Product'}
            </button>
          </div>
        </form>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter products by name or code..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="text-xs bg-white border border-slate-300 rounded-md px-3 py-2 text-slate-700"
        >
          <option value="ALL">All Categories ({products.length})</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      {/* Product Master Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <th className="py-2.5 px-4">Product Name</th>
                <th className="py-2.5 px-3">Code</th>
                <th className="py-2.5 px-3">Category</th>
                <th className="py-2.5 px-3 text-right">PTR (₹)</th>
                <th className="py-2.5 px-3 text-right">RADHIKA</th>
                <th className="py-2.5 px-3 text-right">VBR</th>
                <th className="py-2.5 px-3 text-right">VENK. PHARMA</th>
                <th className="py-2.5 px-3 text-right">VENK. AGENCIES</th>
                <th className="py-2.5 px-3 text-right">Total Closing</th>
                <th className="py-2.5 px-3 text-right">Stock Value</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={11} className="p-6 text-center text-slate-500">
                    Loading products...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={11} className="p-6 text-center text-slate-500">
                    No products match the current filter.
                  </td>
                </tr>
              ) : (
                filtered.map((p) => {
                  const byId = new Map(p.stockist_breakdown.map((b) => [b.stockist_id, b.closing_stock]));
                  return (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-semibold text-slate-900">
                        {p.name} <span className="text-slate-400 font-normal">· {p.unit}</span>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-600">{p.code}</td>
                      <td className="py-2.5 px-3 text-slate-600">{p.category}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatINR(p.ptr)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatNumber(byId.get(1) ?? 0)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatNumber(byId.get(2) ?? 0)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatNumber(byId.get(3) ?? 0)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatNumber(byId.get(4) ?? 0)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900">
                        {formatNumber(p.total_closing_stock)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-teal-700">
                        {formatINR(p.total_stock_value, 0)}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            onClick={() => openEdit(p)}
                            title="Edit product"
                            className="p-1 text-slate-500 hover:text-teal-700 cursor-pointer"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleDelete(p)}
                            title="Delete product"
                            className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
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
