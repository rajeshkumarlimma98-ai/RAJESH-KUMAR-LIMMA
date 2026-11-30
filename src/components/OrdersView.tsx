import { useEffect, useState } from 'react';
import { CheckCircle, Plus, Trash2 } from 'lucide-react';
import { apiFetch, formatINR, formatNumber } from '../utils/format.ts';
import type { OrderRecord, Product, Stockist } from '../types/pharma.ts';

interface OrdersViewProps {
  stockists: Stockist[];
  products: Product[];
  onDataChanged: () => void;
}

export function OrdersView({ stockists, products, onDataChanged }: OrdersViewProps) {
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [filterStockist, setFilterStockist] = useState('ALL');
  const [filterStatus, setFilterStatus] = useState('ALL');

  const [orderDate, setOrderDate] = useState(new Date().toISOString().slice(0, 10));
  const [stockistId, setStockistId] = useState<number>(stockists[0]?.id ?? 1);
  const [productId, setProductId] = useState<number>(products[0]?.id ?? 1);
  const [orderQty, setOrderQty] = useState('');
  const [suppliedQty, setSuppliedQty] = useState('0');
  const [orderRef, setOrderRef] = useState('');
  const [remarks, setRemarks] = useState('');
  const [editingSupplyId, setEditingSupplyId] = useState<number | null>(null);
  const [editingSupplyVal, setEditingSupplyVal] = useState('');

  const load = async () => {
    const qs = new URLSearchParams({ stockistId: filterStockist, status: filterStatus });
    const data = await apiFetch<OrderRecord[]>(`/api/orders?${qs.toString()}`);
    setOrders(data);
  };

  useEffect(() => {
    load();
  }, [filterStockist, filterStatus]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/api/orders', {
      method: 'POST',
      body: JSON.stringify({
        order_date: orderDate,
        stockist_id: Number(stockistId),
        product_id: Number(productId),
        order_qty: Number(orderQty),
        supplied_qty: Number(suppliedQty || 0),
        order_ref: orderRef,
        remarks,
      }),
    });
    setOrderQty('');
    setSuppliedQty('0');
    setOrderRef('');
    setRemarks('');
    await load();
    onDataChanged();
  };

  const handleUpdateSupply = async (order: OrderRecord, newSupplied: number) => {
    await apiFetch(`/api/orders/${order.id}`, {
      method: 'PUT',
      body: JSON.stringify({ supplied_qty: newSupplied, remarks: order.remarks }),
    });
    setEditingSupplyId(null);
    await load();
    onDataChanged();
  };

  const handleDelete = async (id: number) => {
    await apiFetch(`/api/orders/${id}`, { method: 'DELETE' });
    await load();
    onDataChanged();
  };

  const totalOrdered = orders.reduce((s, o) => s + o.order_qty, 0);
  const totalSupplied = orders.reduce((s, o) => s + o.supplied_qty, 0);
  const totalPending = orders.reduce((s, o) => s + o.pending_qty, 0);
  const totalPendingVal = orders.reduce((s, o) => s + o.pending_value, 0);

  return (
    <div className="space-y-6">
      <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="border-b border-slate-200 pb-3">
          <h2 className="text-base font-bold text-slate-900">Create Stockist Order</h2>
          <p className="text-xs text-slate-500">
            Track order quantity, supplied quantity, pending order backlog, and fulfillment status.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Order Date</label>
            <input type="date" required value={orderDate} onChange={(e) => setOrderDate(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md font-mono" />
          </div>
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
            <label className="block text-xs font-semibold text-slate-700 mb-1">Order Qty</label>
            <input type="number" min="1" required value={orderQty} onChange={(e) => setOrderQty(e.target.value)} placeholder="200" className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md font-mono" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Supplied Qty</label>
            <input type="number" min="0" value={suppliedQty} onChange={(e) => setSuppliedQty(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md font-mono" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Order Ref</label>
            <div className="flex gap-2">
              <input value={orderRef} onChange={(e) => setOrderRef(e.target.value)} placeholder="PO-889" className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md font-mono" />
              <button type="submit" className="px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-md flex items-center gap-1 cursor-pointer whitespace-nowrap">
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </div>
          </div>
        </div>
      </form>

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Total Orders Listed</div>
          <div className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900">{orders.length}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Total Ordered Qty</div>
          <div className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900">{formatNumber(totalOrdered)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Total Supplied Qty</div>
          <div className="mt-1 text-lg font-bold font-mono tabular-nums text-emerald-700">{formatNumber(totalSupplied)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Pending Order Qty & Value</div>
          <div className="mt-1 text-lg font-bold font-mono tabular-nums text-amber-700">
            {formatNumber(totalPending)} · {formatINR(totalPendingVal, 0)}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 bg-white border border-slate-200 rounded-lg p-3">
        <select value={filterStockist} onChange={(e) => setFilterStockist(e.target.value)} className="text-xs border border-slate-300 rounded-md px-2.5 py-1.5 bg-white">
          <option value="ALL">All Stockists</option>
          {stockists.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
        <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className="text-xs border border-slate-300 rounded-md px-2.5 py-1.5 bg-white">
          <option value="ALL">All Statuses</option>
          <option value="Pending">Pending</option>
          <option value="Partial">Partial</option>
          <option value="Supplied">Supplied</option>
          <option value="Cancelled">Cancelled</option>
        </select>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <th className="py-2.5 px-4">Order Date</th>
                <th className="py-2.5 px-3">Ref</th>
                <th className="py-2.5 px-3">Stockist</th>
                <th className="py-2.5 px-3">Product</th>
                <th className="py-2.5 px-3 text-right">Order Qty</th>
                <th className="py-2.5 px-3 text-right">Supplied Qty</th>
                <th className="py-2.5 px-3 text-right">Pending Qty</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {orders.map((o) => (
                <tr key={o.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-mono">{o.order_date}</td>
                  <td className="py-2.5 px-3 font-mono text-slate-600">{o.order_ref || `PO-${o.id}`}</td>
                  <td className="py-2.5 px-3 font-semibold text-slate-900">{o.stockist_name}</td>
                  <td className="py-2.5 px-3 text-slate-800">{o.product_name}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatNumber(o.order_qty)}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    {editingSupplyId === o.id ? (
                      <div className="inline-flex items-center gap-1">
                        <input
                          type="number"
                          min="0"
                          value={editingSupplyVal}
                          onChange={(e) => setEditingSupplyVal(e.target.value)}
                          className="w-20 px-2 py-1 border border-teal-600 rounded-sm font-mono text-right"
                        />
                        <button
                          onClick={() => handleUpdateSupply(o, Number(editingSupplyVal))}
                          className="px-2 py-1 bg-teal-700 text-white rounded-sm cursor-pointer"
                        >
                          Save
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => {
                          setEditingSupplyId(o.id);
                          setEditingSupplyVal(String(o.supplied_qty));
                        }}
                        className="hover:underline text-slate-800 cursor-pointer"
                      >
                        {formatNumber(o.supplied_qty)}
                      </button>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-amber-700">
                    {formatNumber(o.pending_qty)}
                  </td>
                  <td className="py-2.5 px-3 font-semibold">
                    <span
                      className={
                        o.status === 'Supplied'
                          ? 'text-emerald-700'
                          : o.status === 'Pending'
                            ? 'text-red-700'
                            : o.status === 'Partial'
                              ? 'text-amber-700'
                              : 'text-slate-400'
                      }
                    >
                      {o.status}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <div className="inline-flex items-center gap-2">
                      {o.pending_qty > 0 && (
                        <button
                          onClick={() => handleUpdateSupply(o, o.order_qty)}
                          title="Mark Fully Supplied"
                          className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
                        >
                          <CheckCircle className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button onClick={() => handleDelete(o.id)} className="text-slate-400 hover:text-red-600 cursor-pointer">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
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
