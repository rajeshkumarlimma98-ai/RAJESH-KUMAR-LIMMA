import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import Database from 'better-sqlite3';
import * as XLSX from 'xlsx';
import {
  BACKUPS_DIR,
  createBackupSnapshot,
  db,
  exportDatabaseAsJson,
  initDatabase,
  listBackups,
  resolveSafeBackupPath,
  restoreFromJsonSnapshot,
} from './server/db.ts';
import {
  computePerformanceAnalytics,
  computeStockAgeing,
  getAllProducts,
  getAllStockists,
  getAvailableMonths,
  getClosingStockReport,
  getDashboardData,
  getLiquidationReport,
  getOrdersReport,
  searchProductAcrossStockists,
} from './server/analytics.ts';
import { extractWithGeminiOcr, parseSpreadsheetBuffer } from './server/ocrImport.ts';
import type { AgeingBucket, ExtractedImportRow, ImportRecordType, OrderStatus } from './src/types/pharma.ts';

initDatabase();

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(express.json({ limit: '25mb' }));

function parseOptionalInt(val: unknown): number | null {
  if (val === undefined || val === null || val === '' || val === 'ALL') return null;
  const n = Number(val);
  return Number.isInteger(n) && n > 0 ? n : null;
}

// Health & Meta
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, offlineReady: true, timestamp: new Date().toISOString() });
});

// Dashboard (Combined or Individual Stockist)
app.get('/api/dashboard', (req, res) => {
  try {
    const stockistId = parseOptionalInt(req.query.stockistId);
    const month = typeof req.query.month === 'string' && req.query.month ? req.query.month : 'ALL';
    res.json(getDashboardData({ stockistId, month }));
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load dashboard' });
  }
});

// Stockists (4 fixed stockists)
app.get('/api/stockists', (_req, res) => {
  res.json(getAllStockists());
});

// Product Master CRUD + Stockist-wise Inventory summary
app.get('/api/products', (_req, res) => {
  try {
    const products = getAllProducts();
    const stockists = getAllStockists();
    const closings = getClosingStockReport({ month: 'ALL' });
    const orders = getOrdersReport({ status: 'ALL' });

    const enriched = products.map((p) => {
      const pClosings = closings.filter((c) => c.product_id === p.id);
      const pOrders = orders.filter((o) => o.product_id === p.id && (o.status === 'Pending' || o.status === 'Partial'));

      const stockist_breakdown = stockists.map((s) => {
        const row = pClosings.find((c) => c.stockist_id === s.id);
        return {
          stockist_id: s.id,
          stockist_name: s.name,
          closing_stock: row?.closing_stock ?? 0,
          stock_value: row?.closing_value ?? 0,
          primary_qty: row?.primary_qty ?? 0,
          secondary_qty: row?.secondary_qty ?? 0,
        };
      });

      const total_opening = pClosings.reduce((s, r) => s + r.opening_stock, 0);
      const total_primary_qty = pClosings.reduce((s, r) => s + r.primary_qty, 0);
      const total_secondary_qty = pClosings.reduce((s, r) => s + r.secondary_qty, 0);
      const total_closing_stock = pClosings.reduce((s, r) => s + r.closing_stock, 0);

      return {
        ...p,
        total_opening,
        total_primary_qty,
        total_primary_amount: Math.round(total_primary_qty * p.ptr * 100) / 100,
        total_secondary_qty,
        total_secondary_amount: Math.round(total_secondary_qty * p.ptr * 100) / 100,
        total_closing_stock,
        total_stock_value: Math.round(total_closing_stock * p.ptr * 100) / 100,
        total_pending_orders: pOrders.reduce((s, o) => s + o.pending_qty, 0),
        stockist_breakdown,
      };
    });

    res.json(enriched);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load products' });
  }
});

app.post('/api/products', (req, res) => {
  try {
    const name = String(req.body.name ?? '').trim().toUpperCase();
    const code = String(req.body.code ?? '').trim().toUpperCase();
    const ptr = Number(req.body.ptr);
    const category = String(req.body.category ?? 'General').trim();
    const unit = String(req.body.unit ?? 'Strips').trim();

    if (!name || !code || !Number.isFinite(ptr) || ptr < 0) {
      return res.status(400).json({ error: 'Valid Product Name, Product Code, and PTR are required.' });
    }

    const info = db
      .prepare('INSERT INTO products (name, code, ptr, category, unit) VALUES (?, ?, ?, ?, ?)')
      .run(name, code, ptr, category, unit);

    const created = db.prepare('SELECT * FROM products WHERE id = ?').get(info.lastInsertRowid);
    res.status(201).json(created);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Could not create product' });
  }
});

app.put('/api/products/:id', (req, res) => {
  try {
    const id = Number(req.params.id);
    const name = String(req.body.name ?? '').trim().toUpperCase();
    const code = String(req.body.code ?? '').trim().toUpperCase();
    const ptr = Number(req.body.ptr);
    const category = String(req.body.category ?? 'General').trim();
    const unit = String(req.body.unit ?? 'Strips').trim();

    if (!Number.isInteger(id) || !name || !code || !Number.isFinite(ptr) || ptr < 0) {
      return res.status(400).json({ error: 'Invalid product details.' });
    }

    db.prepare('UPDATE products SET name = ?, code = ?, ptr = ?, category = ?, unit = ? WHERE id = ?').run(
      name,
      code,
      ptr,
      category,
      unit,
      id
    );
    const updated = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
    res.json(updated);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Could not update product' });
  }
});

app.delete('/api/products/:id', (req, res) => {
  try {
    const id = Number(req.params.id);
    db.prepare('DELETE FROM products WHERE id = ?').run(id);
    res.json({ deleted: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Could not delete product' });
  }
});

// Primary Billing Management
app.get('/api/primary-billing', (req, res) => {
  try {
    const stockistId = parseOptionalInt(req.query.stockistId);
    const productId = parseOptionalInt(req.query.productId);
    const month = typeof req.query.month === 'string' && req.query.month ? req.query.month : 'ALL';

    let sql = `
      SELECT
        pb.*,
        s.name AS stockist_name,
        p.name AS product_name,
        p.code AS product_code,
        p.ptr AS ptr
      FROM primary_billings pb
      JOIN stockists s ON s.id = pb.stockist_id
      JOIN products p ON p.id = pb.product_id
      WHERE 1=1
    `;
    const args: Array<string | number> = [];
    if (stockistId) {
      sql += ' AND pb.stockist_id = ?';
      args.push(stockistId);
    }
    if (productId) {
      sql += ' AND pb.product_id = ?';
      args.push(productId);
    }
    if (month !== 'ALL') {
      if (/^\d{4}$/.test(month)) {
        sql += ' AND pb.billing_month LIKE ?';
        args.push(`${month}-%`);
      } else {
        sql += ' AND pb.billing_month = ?';
        args.push(month);
      }
    }
    sql += ' ORDER BY pb.billing_month DESC, pb.billing_date DESC, pb.id DESC';

    const rows = db.prepare(sql).all(...args) as Array<{
      id: number;
      stockist_id: number;
      stockist_name: string;
      product_id: number;
      product_name: string;
      product_code: string;
      ptr: number;
      billing_month: string;
      billing_date: string | null;
      is_date_estimated: number;
      primary_qty: number;
      primary_amount: number;
      invoice_no: string;
      remarks: string;
      created_at: string;
    }>;

    const closings = getClosingStockReport({ stockistId, productId, month: month === 'ALL' ? 'ALL' : month });
    const closingMap = new Map(closings.map((c) => [`${c.stockist_id}:${c.product_id}`, c]));

    const enriched = rows.map((r) => {
      const c = closingMap.get(`${r.stockist_id}:${r.product_id}`);
      const opening = c?.opening_stock ?? 0;
      return {
        ...r,
        opening_stock: opening,
        total_available_stock: opening + r.primary_qty,
      };
    });

    res.json({
      records: enriched,
      available_months: getAvailableMonths(),
      summary: closings,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load primary billing' });
  }
});

app.post('/api/primary-billing', (req, res) => {
  try {
    const stockist_id = Number(req.body.stockist_id);
    const product_id = Number(req.body.product_id);
    const billing_month = String(req.body.billing_month ?? '').trim();
    const billing_date = req.body.billing_date ? String(req.body.billing_date).trim() : null;
    const is_date_estimated = billing_date ? 0 : 1;
    const opening_stock = req.body.opening_stock !== undefined && req.body.opening_stock !== '' ? Number(req.body.opening_stock) : null;
    const primary_qty = Number(req.body.primary_qty ?? 0);
    const invoice_no = String(req.body.invoice_no ?? '').trim();
    const remarks = String(req.body.remarks ?? '').trim();

    if (!stockist_id || !product_id || !/^\d{4}-\d{2}$/.test(billing_month)) {
      return res.status(400).json({ error: 'Stockist, Product, and Billing Month (YYYY-MM) are required.' });
    }

    const product = db.prepare('SELECT ptr FROM products WHERE id = ?').get(product_id) as { ptr: number } | undefined;
    if (!product) {
      return res.status(404).json({ error: 'Product not found.' });
    }

    const primary_amount =
      req.body.primary_amount !== undefined && req.body.primary_amount !== ''
        ? Number(req.body.primary_amount)
        : Math.round(primary_qty * product.ptr * 100) / 100;

    const tx = db.transaction(() => {
      if (opening_stock !== null && Number.isFinite(opening_stock)) {
        db.prepare(`
          INSERT INTO opening_balances (stockist_id, product_id, month, opening_qty, receipt_date, is_date_estimated, notes)
          VALUES (?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(stockist_id, product_id, month)
          DO UPDATE SET opening_qty = excluded.opening_qty, receipt_date = excluded.receipt_date, is_date_estimated = excluded.is_date_estimated
        `).run(stockist_id, product_id, billing_month, opening_stock, billing_date, is_date_estimated, remarks);
      }

      if (primary_qty > 0 || opening_stock === null) {
        db.prepare(`
          INSERT INTO primary_billings (stockist_id, product_id, billing_month, billing_date, is_date_estimated, primary_qty, primary_amount, invoice_no, remarks)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(stockist_id, product_id, billing_month, billing_date, is_date_estimated, primary_qty, primary_amount, invoice_no, remarks);
      }
    });

    tx();
    res.status(201).json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to save primary billing' });
  }
});

app.delete('/api/primary-billing/:id', (req, res) => {
  try {
    db.prepare('DELETE FROM primary_billings WHERE id = ?').run(Number(req.params.id));
    res.json({ deleted: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to delete billing entry' });
  }
});

// Secondary Sales Management
app.get('/api/secondary-sales', (req, res) => {
  try {
    const stockistId = parseOptionalInt(req.query.stockistId);
    const productId = parseOptionalInt(req.query.productId);
    const month = typeof req.query.month === 'string' && req.query.month ? req.query.month : 'ALL';

    let sql = `
      SELECT
        ss.*,
        s.name AS stockist_name,
        p.name AS product_name,
        p.code AS product_code,
        p.ptr AS ptr
      FROM secondary_sales ss
      JOIN stockists s ON s.id = ss.stockist_id
      JOIN products p ON p.id = ss.product_id
      WHERE 1=1
    `;
    const args: Array<string | number> = [];
    if (stockistId) {
      sql += ' AND ss.stockist_id = ?';
      args.push(stockistId);
    }
    if (productId) {
      sql += ' AND ss.product_id = ?';
      args.push(productId);
    }
    if (month !== 'ALL') {
      if (/^\d{4}$/.test(month)) {
        sql += ' AND ss.sale_month LIKE ?';
        args.push(`${month}-%`);
      } else {
        sql += ' AND ss.sale_month = ?';
        args.push(month);
      }
    }
    sql += ' ORDER BY ss.sale_month DESC, ss.id DESC';

    const records = db.prepare(sql).all(...args);
    res.json({ records, available_months: getAvailableMonths() });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load secondary sales' });
  }
});

app.post('/api/secondary-sales', (req, res) => {
  try {
    const stockist_id = Number(req.body.stockist_id);
    const product_id = Number(req.body.product_id);
    const sale_month = String(req.body.sale_month ?? '').trim();
    const secondary_qty = Number(req.body.secondary_qty);
    const remarks = String(req.body.remarks ?? '').trim();

    if (!stockist_id || !product_id || !/^\d{4}-\d{2}$/.test(sale_month) || !Number.isFinite(secondary_qty) || secondary_qty < 0) {
      return res.status(400).json({ error: 'Valid Stockist, Product, Month (YYYY-MM), and Quantity are required.' });
    }

    const product = db.prepare('SELECT ptr FROM products WHERE id = ?').get(product_id) as { ptr: number } | undefined;
    if (!product) {
      return res.status(404).json({ error: 'Product not found.' });
    }

    const secondary_amount =
      req.body.secondary_amount !== undefined && req.body.secondary_amount !== ''
        ? Number(req.body.secondary_amount)
        : Math.round(secondary_qty * product.ptr * 100) / 100;

    const info = db
      .prepare(`
        INSERT INTO secondary_sales (stockist_id, product_id, sale_month, secondary_qty, secondary_amount, remarks)
        VALUES (?, ?, ?, ?, ?, ?)
      `)
      .run(stockist_id, product_id, sale_month, secondary_qty, secondary_amount, remarks);

    res.status(201).json({ id: info.lastInsertRowid });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to record secondary sale' });
  }
});

app.delete('/api/secondary-sales/:id', (req, res) => {
  try {
    db.prepare('DELETE FROM secondary_sales WHERE id = ?').run(Number(req.params.id));
    res.json({ deleted: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to delete secondary sale' });
  }
});

// Liquidation Management (Zero Double Counting)
app.get('/api/liquidation', (req, res) => {
  try {
    const stockistId = parseOptionalInt(req.query.stockistId);
    const productId = parseOptionalInt(req.query.productId);
    const month = typeof req.query.month === 'string' && req.query.month ? req.query.month : 'ALL';
    const rows = getLiquidationReport({ stockistId, productId, month });
    res.json({ rows, available_months: getAvailableMonths() });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to compute liquidation report' });
  }
});

app.post('/api/liquidation/override', (req, res) => {
  try {
    const stockist_id = Number(req.body.stockist_id);
    const product_id = Number(req.body.product_id);
    const month = String(req.body.month ?? '').trim();
    const mode = req.body.mode === 'SEPARATE' ? 'SEPARATE' : 'FROM_SECONDARY';
    const manual_liquidated_qty = Number(req.body.manual_liquidated_qty ?? 0);
    const remarks = String(req.body.remarks ?? '').trim();

    if (!stockist_id || !product_id || !/^\d{4}-\d{2}$/.test(month)) {
      return res.status(400).json({ error: 'Stockist, Product, and specific Month (YYYY-MM) are required.' });
    }

    db.prepare(`
      INSERT INTO liquidation_entries (stockist_id, product_id, month, mode, manual_liquidated_qty, remarks, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
      ON CONFLICT(stockist_id, product_id, month)
      DO UPDATE SET mode = excluded.mode, manual_liquidated_qty = excluded.manual_liquidated_qty, remarks = excluded.remarks, updated_at = datetime('now')
    `).run(stockist_id, product_id, month, mode, manual_liquidated_qty, remarks);

    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update liquidation mode' });
  }
});

// Closing Stock + Returns & Adjustments
app.get('/api/closing-stock', (req, res) => {
  try {
    const stockistId = parseOptionalInt(req.query.stockistId);
    const productId = parseOptionalInt(req.query.productId);
    const month = typeof req.query.month === 'string' && req.query.month ? req.query.month : 'ALL';

    const rows = getClosingStockReport({ stockistId, productId, month });
    let adjSql = `
      SELECT m.*, s.name AS stockist_name, p.name AS product_name, p.code AS product_code
      FROM stock_movements_extra m
      JOIN stockists s ON s.id = m.stockist_id
      JOIN products p ON p.id = m.product_id
      WHERE 1=1
    `;
    const args: Array<string | number> = [];
    if (stockistId) {
      adjSql += ' AND m.stockist_id = ?';
      args.push(stockistId);
    }
    if (productId) {
      adjSql += ' AND m.product_id = ?';
      args.push(productId);
    }
    if (month !== 'ALL') {
      if (/^\d{4}$/.test(month)) {
        adjSql += ' AND m.month LIKE ?';
        args.push(`${month}-%`);
      } else {
        adjSql += ' AND m.month = ?';
        args.push(month);
      }
    }
    adjSql += ' ORDER BY m.entry_date DESC, m.id DESC';
    const adjustments = db.prepare(adjSql).all(...args);

    res.json({ rows, adjustments, available_months: getAvailableMonths() });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to compute closing stock' });
  }
});

app.post('/api/stock-adjustments', (req, res) => {
  try {
    const stockist_id = Number(req.body.stockist_id);
    const product_id = Number(req.body.product_id);
    const month = String(req.body.month ?? '').trim();
    const movement_type = req.body.movement_type === 'RETURN' ? 'RETURN' : 'ADJUSTMENT';
    const qty = Number(req.body.qty);
    const reason = String(req.body.reason ?? '').trim();
    const entry_date = String(req.body.entry_date ?? new Date().toISOString().slice(0, 10)).trim();

    if (!stockist_id || !product_id || !/^\d{4}-\d{2}$/.test(month) || !Number.isFinite(qty) || qty <= 0) {
      return res.status(400).json({ error: 'Valid Stockist, Product, Month, and positive Quantity are required.' });
    }

    const info = db
      .prepare(`
        INSERT INTO stock_movements_extra (stockist_id, product_id, month, movement_type, qty, reason, entry_date)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `)
      .run(stockist_id, product_id, month, movement_type, qty, reason, entry_date);

    res.status(201).json({ id: info.lastInsertRowid });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to save adjustment' });
  }
});

app.delete('/api/stock-adjustments/:id', (req, res) => {
  try {
    db.prepare('DELETE FROM stock_movements_extra WHERE id = ?').run(Number(req.params.id));
    res.json({ deleted: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to delete adjustment' });
  }
});

// Order Management
app.get('/api/orders', (req, res) => {
  try {
    const stockistId = parseOptionalInt(req.query.stockistId);
    const productId = parseOptionalInt(req.query.productId);
    const status = typeof req.query.status === 'string' && req.query.status ? req.query.status : 'ALL';
    res.json(getOrdersReport({ stockistId, productId, status }));
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load orders' });
  }
});

app.post('/api/orders', (req, res) => {
  try {
    const order_date = String(req.body.order_date ?? new Date().toISOString().slice(0, 10)).trim();
    const stockist_id = Number(req.body.stockist_id);
    const product_id = Number(req.body.product_id);
    const order_qty = Number(req.body.order_qty);
    const supplied_qty = Number(req.body.supplied_qty ?? 0);
    const order_ref = String(req.body.order_ref ?? '').trim();
    const remarks = String(req.body.remarks ?? '').trim();

    if (!stockist_id || !product_id || !Number.isFinite(order_qty) || order_qty <= 0) {
      return res.status(400).json({ error: 'Valid Stockist, Product, and Order Quantity are required.' });
    }

    let status: OrderStatus = 'Pending';
    if (req.body.status === 'Cancelled') status = 'Cancelled';
    else if (supplied_qty >= order_qty) status = 'Supplied';
    else if (supplied_qty > 0) status = 'Partial';

    const info = db
      .prepare(`
        INSERT INTO orders (order_date, stockist_id, product_id, order_qty, supplied_qty, status, order_ref, remarks)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(order_date, stockist_id, product_id, order_qty, Math.max(0, supplied_qty), status, order_ref, remarks);

    res.status(201).json({ id: info.lastInsertRowid });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create order' });
  }
});

app.put('/api/orders/:id', (req, res) => {
  try {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM orders WHERE id = ?').get(id) as
      | { order_qty: number; supplied_qty: number; status: OrderStatus }
      | undefined;
    if (!existing) return res.status(404).json({ error: 'Order not found' });

    const order_qty = req.body.order_qty !== undefined ? Number(req.body.order_qty) : existing.order_qty;
    const supplied_qty = req.body.supplied_qty !== undefined ? Number(req.body.supplied_qty) : existing.supplied_qty;
    const remarks = req.body.remarks !== undefined ? String(req.body.remarks) : '';

    let status: OrderStatus = req.body.status || existing.status;
    if (req.body.status !== 'Cancelled') {
      if (supplied_qty >= order_qty) status = 'Supplied';
      else if (supplied_qty > 0) status = 'Partial';
      else status = 'Pending';
    }

    db.prepare('UPDATE orders SET order_qty = ?, supplied_qty = ?, status = ?, remarks = ? WHERE id = ?').run(
      order_qty,
      Math.max(0, supplied_qty),
      status,
      remarks,
      id
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update order' });
  }
});

app.delete('/api/orders/:id', (req, res) => {
  try {
    db.prepare('DELETE FROM orders WHERE id = ?').run(Number(req.params.id));
    res.json({ deleted: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to delete order' });
  }
});

// Product Stock Ageing Report
app.get('/api/ageing', (req, res) => {
  try {
    const stockistId = parseOptionalInt(req.query.stockistId);
    const productId = parseOptionalInt(req.query.productId);
    const bucket = (typeof req.query.bucket === 'string' && req.query.bucket ? req.query.bucket : 'ALL') as
      | AgeingBucket
      | 'ALL';
    const referenceDate = typeof req.query.referenceDate === 'string' && req.query.referenceDate ? req.query.referenceDate : undefined;

    res.json(computeStockAgeing({ stockistId, productId, bucket, referenceDate }));
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to compute stock ageing' });
  }
});

// Fast & Slow Moving Products Analytics
app.get('/api/performance', (req, res) => {
  try {
    const stockistId = parseOptionalInt(req.query.stockistId);
    const month = typeof req.query.month === 'string' && req.query.month ? req.query.month : 'ALL';
    res.json(computePerformanceAnalytics({ stockistId, month }));
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load performance analytics' });
  }
});

// Powerful Product Search across all 4 stockists
app.get('/api/search', (req, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const month = typeof req.query.month === 'string' && req.query.month ? req.query.month : 'ALL';
    res.json(searchProductAcrossStockists(q, month));
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Search failed' });
  }
});

// Monthly & Yearly Reports + Excel Export
app.get('/api/reports/:type', (req, res) => {
  try {
    const type = req.params.type;
    const stockistId = parseOptionalInt(req.query.stockistId);
    const productId = parseOptionalInt(req.query.productId);
    const month = typeof req.query.month === 'string' && req.query.month ? req.query.month : 'ALL';

    let rows: Array<Record<string, unknown>> = [];

    if (type === 'primary-billing') {
      const closings = getClosingStockReport({ stockistId, productId, month });
      rows = closings.map((r) => ({
        Stockist: r.stockist_name,
        Product: r.product_name,
        Code: r.product_code,
        PTR: r.ptr,
        Opening_Stock: r.opening_stock,
        Primary_Billing_Qty: r.primary_qty,
        Primary_Billing_Amount_INR: Math.round(r.primary_qty * r.ptr * 100) / 100,
        Total_Available_Stock: r.total_available_stock,
      }));
    } else if (type === 'secondary-sales') {
      const closings = getClosingStockReport({ stockistId, productId, month });
      rows = closings.map((r) => ({
        Stockist: r.stockist_name,
        Product: r.product_name,
        Code: r.product_code,
        PTR: r.ptr,
        Secondary_Sales_Qty: r.secondary_qty,
        Secondary_Sales_Amount_INR: Math.round(r.secondary_qty * r.ptr * 100) / 100,
      }));
    } else if (type === 'liquidation') {
      rows = getLiquidationReport({ stockistId, productId, month }).map((l) => ({
        Stockist: l.stockist_name,
        Product: l.product_name,
        Period: l.month,
        Received_Qty: l.total_received_qty,
        Liquidated_Qty: l.liquidated_qty,
        Remaining_Qty: l.remaining_qty,
        Liquidation_Pct: l.liquidation_pct,
        Mode: l.mode === 'SEPARATE' ? 'Manual Separate' : 'From Secondary Sales',
      }));
    } else if (type === 'stockist-wise') {
      const dash = getDashboardData({ month });
      rows = dash.stockist_comparison.map((s) => ({
        Stockist: s.stockist_name,
        Primary_Qty: s.primary_qty,
        Primary_Amount_INR: s.primary_amount,
        Secondary_Qty: s.secondary_qty,
        Secondary_Amount_INR: s.secondary_amount,
        Liquidated_Qty: s.liquidated_qty,
        Liquidation_Pct: s.liquidation_pct,
        Closing_Stock: s.closing_stock,
        Stock_Value_INR: s.stock_value,
        Pending_Orders_Qty: s.pending_order_qty,
        Old_Stock_120_Plus_Qty: s.old_stock_120_plus_qty,
      }));
    } else if (type === 'product-wise') {
      const perf = computePerformanceAnalytics({ stockistId, month });
      rows = perf.all_products.map((p) => ({
        Product: p.product_name,
        Code: p.product_code,
        Category: p.category,
        PTR: p.ptr,
        Primary_Qty: p.primary_qty,
        Secondary_Qty: p.secondary_qty,
        Secondary_Amount_INR: p.secondary_amount,
        Liquidation_Pct: p.liquidation_pct,
        Closing_Stock: p.closing_stock,
        Closing_Value_INR: p.closing_value,
        Classification: p.classification,
      }));
    } else if (type === 'closing-stock') {
      rows = getClosingStockReport({ stockistId, productId, month }).map((c) => ({
        Stockist: c.stockist_name,
        Product: c.product_name,
        Opening_Stock: c.opening_stock,
        Primary_Billing: c.primary_qty,
        Secondary_Sales: c.secondary_qty,
        Returns: c.returns_qty,
        Adjustments: c.adjustments_qty,
        Closing_Stock: c.closing_stock,
        Closing_Value_INR: c.closing_value,
      }));
    } else if (type === 'ageing') {
      rows = computeStockAgeing({ stockistId, productId }).lots.map((l) => ({
        Product: l.product_name,
        Stockist: l.stockist_name,
        Billing_Month: l.billing_month,
        Receipt_Date: l.receipt_date ?? 'Unavailable',
        Qty_Received: l.qty_received,
        Remaining_Stock: l.remaining_stock,
        Remaining_Value_INR: l.remaining_value,
        Age_Days: l.age_days ?? 'Unknown',
        Age_Months: l.age_months ?? 'Unknown',
        Ageing_Category: l.bucket,
        Date_Precision: l.date_precision,
      }));
    } else if (type === 'fast-moving') {
      rows = computePerformanceAnalytics({ stockistId, month }).fast_moving_top10.map((p) => ({
        Product: p.product_name,
        Category: p.category,
        Secondary_Sales_Qty: p.secondary_qty,
        Secondary_Amount_INR: p.secondary_amount,
        MoM_Growth_Pct: p.mom_growth_pct ?? 0,
        Liquidation_Pct: p.liquidation_pct,
        Closing_Stock: p.closing_stock,
      }));
    } else if (type === 'slow-moving') {
      rows = computePerformanceAnalytics({ stockistId, month }).slow_moving.map((p) => ({
        Product: p.product_name,
        Category: p.category,
        Secondary_Sales_Qty: p.secondary_qty,
        Closing_Stock: p.closing_stock,
        Closing_Value_INR: p.closing_value,
        Max_Age_Days: p.max_age_days ?? 'Unknown',
        Reason: p.slow_reasons.join('; '),
      }));
    } else if (type === 'pending-orders') {
      rows = getOrdersReport({ stockistId, productId, status: 'ALL' })
        .filter((o) => o.pending_qty > 0)
        .map((o) => ({
          Order_Date: o.order_date,
          Order_Ref: o.order_ref,
          Stockist: o.stockist_name,
          Product: o.product_name,
          Order_Qty: o.order_qty,
          Supplied_Qty: o.supplied_qty,
          Pending_Qty: o.pending_qty,
          Pending_Value_INR: o.pending_value,
          Status: o.status,
        }));
    } else {
      return res.status(400).json({ error: 'Unknown report type' });
    }

    if (req.query.format === 'xlsx') {
      const ws = XLSX.utils.json_to_sheet(rows.length > 0 ? rows : [{ Message: 'No records for selected filters' }]);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, type.slice(0, 31));
      const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="pharma_${type}_${month}.xlsx"`);
      return res.send(buffer);
    }

    res.json({ type, month, rows, available_months: getAvailableMonths() });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to generate report' });
  }
});

// Physical Data Import: Step 1 (Parse Excel offline or PDF/Photo via Gemini OCR)
app.post('/api/import/parse', async (req, res) => {
  try {
    const fileName = String(req.body.fileName ?? '').toLowerCase();
    const mimeType = String(req.body.mimeType ?? '');
    const base64Data = String(req.body.base64Data ?? '');
    const defaultRecordType = (req.body.defaultRecordType || 'primary_billing') as ImportRecordType;
    const defaultMonth = String(req.body.defaultMonth || new Date().toISOString().slice(0, 7));

    if (!base64Data) {
      return res.status(400).json({ error: 'No file content received.' });
    }

    const cleanBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
    const buffer = Buffer.from(cleanBase64, 'base64');

    const isSpreadsheet =
      fileName.endsWith('.xlsx') ||
      fileName.endsWith('.xls') ||
      fileName.endsWith('.csv') ||
      mimeType.includes('spreadsheet') ||
      mimeType.includes('excel') ||
      mimeType === 'text/csv';

    if (isSpreadsheet) {
      const result = parseSpreadsheetBuffer(buffer, defaultRecordType, defaultMonth);
      return res.json(result);
    }

    const effectiveMime =
      mimeType || (fileName.endsWith('.pdf') ? 'application/pdf' : fileName.endsWith('.png') ? 'image/png' : 'image/jpeg');

    const ocrResult = await extractWithGeminiOcr(cleanBase64, effectiveMime, defaultRecordType, defaultMonth);
    return res.json(ocrResult);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to parse physical record' });
  }
});

// Physical Data Import: Step 2 (User-confirmed commit only!)
app.post('/api/import/commit', (req, res) => {
  try {
    const rows = Array.isArray(req.body.rows) ? (req.body.rows as ExtractedImportRow[]) : [];
    const confirmedRows = rows.filter((r) => r.confirmed === true);

    if (confirmedRows.length === 0) {
      return res.status(400).json({ error: 'No confirmed rows selected for import.' });
    }

    // Never save uncertain quantities without explicit user confirmation and valid mapping
    for (const row of confirmedRows) {
      if (!row.stockist_id || !row.product_id) {
        return res.status(400).json({
          error: `Row "${row.product_name_raw || row.row_id}" is missing a valid Stockist or Product mapping. Please assign both before importing.`,
        });
      }
    }

    createBackupSnapshot('Pre-Import Safety');

    const products = getAllProducts();
    const ptrMap = new Map(products.map((p) => [p.id, p.ptr]));
    let importedCount = 0;

    const tx = db.transaction(() => {
      for (const row of confirmedRows) {
        const sid = Number(row.stockist_id);
        const pid = Number(row.product_id);
        const ptr = ptrMap.get(pid) ?? 0;
        const month = /^\d{4}-\d{2}$/.test(row.billing_month) ? row.billing_month : new Date().toISOString().slice(0, 7);
        const receiptDate = row.receipt_date && /^\d{4}-\d{2}-\d{2}$/.test(row.receipt_date) ? row.receipt_date : null;
        const isEst = receiptDate ? 0 : 1;

        if (row.opening_stock !== null && Number.isFinite(row.opening_stock) && row.opening_stock >= 0) {
          db.prepare(`
            INSERT INTO opening_balances (stockist_id, product_id, month, opening_qty, receipt_date, is_date_estimated, notes)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(stockist_id, product_id, month)
            DO UPDATE SET opening_qty = excluded.opening_qty
          `).run(sid, pid, month, row.opening_stock, receiptDate, isEst, 'Imported physical record');
        }

        if (row.record_type === 'primary_billing') {
          const qty = Number(row.primary_billing_qty ?? row.stock_quantity ?? 0);
          const amt = row.amount !== null && Number.isFinite(row.amount) ? row.amount : Math.round(qty * ptr * 100) / 100;
          if (qty > 0) {
            db.prepare(`
              INSERT INTO primary_billings (stockist_id, product_id, billing_month, billing_date, is_date_estimated, primary_qty, primary_amount, invoice_no, remarks)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            `).run(sid, pid, month, receiptDate, isEst, qty, amt, 'IMP-' + Date.now().toString().slice(-5), row.notes || 'Physical import');
            importedCount += 1;
          }
        } else if (row.record_type === 'secondary_sales') {
          const qty = Number(row.secondary_sales_qty ?? row.stock_quantity ?? 0);
          const amt = row.amount !== null && Number.isFinite(row.amount) ? row.amount : Math.round(qty * ptr * 100) / 100;
          if (qty >= 0) {
            db.prepare(`
              INSERT INTO secondary_sales (stockist_id, product_id, sale_month, secondary_qty, secondary_amount, remarks)
              VALUES (?, ?, ?, ?, ?, ?)
            `).run(sid, pid, month, qty, amt, row.notes || 'Physical import');
            importedCount += 1;
          }
        } else if (row.record_type === 'order') {
          const qty = Number(row.order_qty ?? row.stock_quantity ?? 0);
          if (qty > 0) {
            db.prepare(`
              INSERT INTO orders (order_date, stockist_id, product_id, order_qty, supplied_qty, status, order_ref, remarks)
              VALUES (?, ?, ?, ?, 0, 'Pending', ?, ?)
            `).run(receiptDate || `${month}-01`, sid, pid, qty, 'IMP-PO', row.notes || 'Imported order');
            importedCount += 1;
          }
        } else if (row.record_type === 'closing_stock') {
          const qty = Number(row.closing_stock_qty ?? row.stock_quantity ?? 0);
          db.prepare(`
            INSERT INTO opening_balances (stockist_id, product_id, month, opening_qty, receipt_date, is_date_estimated, notes)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(stockist_id, product_id, month)
            DO UPDATE SET opening_qty = excluded.opening_qty
          `).run(sid, pid, month, qty, receiptDate, isEst, row.notes || 'Imported closing/opening stock');
          importedCount += 1;
        }
      }
    });

    tx();
    res.json({ importedCount });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to commit imported data' });
  }
});

// Backup & Restore Security Center
app.get('/api/backups', (_req, res) => {
  try {
    res.json({ backups: listBackups(), backups_dir: BACKUPS_DIR });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to list backups' });
  }
});

app.post('/api/backups/create', (req, res) => {
  try {
    const reason = String(req.body?.reason || 'Manual Backup');
    const created = createBackupSnapshot(reason);
    res.status(201).json(created);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create backup' });
  }
});

app.get('/api/backups/export-json', (_req, res) => {
  try {
    const snapshot = exportDatabaseAsJson();
    res.setHeader('Content-Type', 'application/json');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="pharma_bi_backup_${new Date().toISOString().slice(0, 10)}.json"`
    );
    res.send(JSON.stringify(snapshot, null, 2));
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to export JSON backup' });
  }
});

app.get('/api/backups/download/:filename', (req, res) => {
  try {
    const safePath = resolveSafeBackupPath(req.params.filename);
    if (!fs.existsSync(safePath)) {
      return res.status(404).json({ error: 'Backup file not found' });
    }
    res.download(safePath);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid backup filename' });
  }
});

app.post('/api/backups/restore', (req, res) => {
  try {
    if (req.body.filename) {
      const safePath = resolveSafeBackupPath(String(req.body.filename));
      if (!fs.existsSync(safePath)) {
        return res.status(404).json({ error: 'Backup snapshot not found' });
      }
      // Read tables safely from SQLite backup file and restore atomically
      const src = new Database(safePath, { readonly: true });
      const payload = {
        stockists: src.prepare('SELECT * FROM stockists').all(),
        products: src.prepare('SELECT * FROM products').all(),
        opening_balances: src.prepare('SELECT * FROM opening_balances').all(),
        primary_billings: src.prepare('SELECT * FROM primary_billings').all(),
        secondary_sales: src.prepare('SELECT * FROM secondary_sales').all(),
        liquidation_entries: src.prepare('SELECT * FROM liquidation_entries').all(),
        stock_movements_extra: src.prepare('SELECT * FROM stock_movements_extra').all(),
        orders: src.prepare('SELECT * FROM orders').all(),
      };
      src.close();
      restoreFromJsonSnapshot(payload);
      return res.json({ restored: true, source: req.body.filename });
    }

    if (req.body.jsonBackup) {
      restoreFromJsonSnapshot(req.body.jsonBackup as Record<string, unknown>);
      return res.json({ restored: true, source: 'Uploaded JSON Backup' });
    }

    return res.status(400).json({ error: 'Provide either a backup filename or jsonBackup payload.' });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to restore backup' });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Pharma Business Intelligence & Stock Manager running on http://localhost:${PORT}`);
  });
}

startServer();
