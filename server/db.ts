import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';

const DEFAULT_DATA_DIR = path.resolve(process.cwd(), 'data');
export const DATA_DIR = process.env.PHARMA_DATA_DIR
  ? path.resolve(process.env.PHARMA_DATA_DIR)
  : DEFAULT_DATA_DIR;

export const DB_PATH = path.join(DATA_DIR, 'pharma_bi.db');
export const BACKUPS_DIR = path.join(DATA_DIR, 'backups');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(BACKUPS_DIR, { recursive: true });

export const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('synchronous = NORMAL');

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS stockists (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      code TEXT NOT NULL UNIQUE,
      city TEXT NOT NULL DEFAULT '',
      contact_person TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      gstin TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      code TEXT NOT NULL UNIQUE,
      ptr REAL NOT NULL DEFAULT 0,
      category TEXT NOT NULL DEFAULT 'General',
      unit TEXT NOT NULL DEFAULT 'Strips',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS opening_balances (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      stockist_id INTEGER NOT NULL REFERENCES stockists(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      month TEXT NOT NULL,
      opening_qty REAL NOT NULL DEFAULT 0,
      receipt_date TEXT,
      is_date_estimated INTEGER NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(stockist_id, product_id, month)
    );

    CREATE TABLE IF NOT EXISTS primary_billings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      stockist_id INTEGER NOT NULL REFERENCES stockists(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      billing_month TEXT NOT NULL,
      billing_date TEXT,
      is_date_estimated INTEGER NOT NULL DEFAULT 0,
      primary_qty REAL NOT NULL DEFAULT 0,
      primary_amount REAL NOT NULL DEFAULT 0,
      invoice_no TEXT NOT NULL DEFAULT '',
      remarks TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS secondary_sales (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      stockist_id INTEGER NOT NULL REFERENCES stockists(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      sale_month TEXT NOT NULL,
      secondary_qty REAL NOT NULL DEFAULT 0,
      secondary_amount REAL NOT NULL DEFAULT 0,
      remarks TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS liquidation_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      stockist_id INTEGER NOT NULL REFERENCES stockists(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      month TEXT NOT NULL,
      mode TEXT NOT NULL DEFAULT 'FROM_SECONDARY' CHECK (mode IN ('FROM_SECONDARY', 'SEPARATE')),
      manual_liquidated_qty REAL NOT NULL DEFAULT 0,
      remarks TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(stockist_id, product_id, month)
    );

    CREATE TABLE IF NOT EXISTS stock_movements_extra (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      stockist_id INTEGER NOT NULL REFERENCES stockists(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      month TEXT NOT NULL,
      movement_type TEXT NOT NULL CHECK (movement_type IN ('RETURN', 'ADJUSTMENT')),
      qty REAL NOT NULL DEFAULT 0,
      reason TEXT NOT NULL DEFAULT '',
      entry_date TEXT NOT NULL DEFAULT (date('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_date TEXT NOT NULL,
      stockist_id INTEGER NOT NULL REFERENCES stockists(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      order_qty REAL NOT NULL DEFAULT 0,
      supplied_qty REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Partial', 'Supplied', 'Cancelled')),
      order_ref TEXT NOT NULL DEFAULT '',
      remarks TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS backup_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      filename TEXT NOT NULL,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      reason TEXT NOT NULL DEFAULT 'Automatic',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_primary_sp ON primary_billings(stockist_id, product_id, billing_month);
    CREATE INDEX IF NOT EXISTS idx_secondary_sp ON secondary_sales(stockist_id, product_id, sale_month);
    CREATE INDEX IF NOT EXISTS idx_orders_sp ON orders(stockist_id, product_id, status);
    CREATE INDEX IF NOT EXISTS idx_extra_sp ON stock_movements_extra(stockist_id, product_id, month);
  `);

  seedInitialDataIfEmpty();
  ensureDailyBackup();
}

function seedInitialDataIfEmpty(): void {
  const stockistCount = (db.prepare('SELECT COUNT(*) as cnt FROM stockists').get() as { cnt: number }).cnt;
  if (stockistCount === 0) {
    const insertStockist = db.prepare(`
      INSERT INTO stockists (id, name, code, city, contact_person, phone, gstin)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    insertStockist.run(1, 'RADHIKA PHARMA', 'STK-RAD', 'Hyderabad', 'Ramesh Sharma', '9848011223', '36AABCR1122K1Z5');
    insertStockist.run(2, 'VBR PHARMA', 'STK-VBR', 'Vijayawada', 'Venkat Rao', '9849022334', '37AABCV2233M1Z9');
    insertStockist.run(3, 'VENKETSWAR PHARMA', 'STK-VKP', 'Visakhapatnam', 'Srinivasulu K', '9848533445', '37AABCV3344N1Z2');
    insertStockist.run(4, 'VENKETSWAR AGENCIES', 'STK-VKA', 'Guntur', 'Prasad Reddy', '9849544556', '37AABCV4455P1Z7');
  }

  const productCount = (db.prepare('SELECT COUNT(*) as cnt FROM products').get() as { cnt: number }).cnt;
  if (productCount > 0) {
    return;
  }

  const seedProducts: Array<[string, string, number, string, string]> = [
    ['PANTIN L', 'PTN-L', 142.50, 'PPI / Gastro', 'Strips'],
    ['PANTIN D', 'PTN-D', 118.00, 'PPI / Gastro', 'Strips'],
    ['PANTIN', 'PTN-40', 96.00, 'PPI / Gastro', 'Strips'],
    ['PANTIN IV', 'PTN-IV', 48.50, 'Injectable', 'Vials'],
    ['AZICURE 500', 'AZC-500', 114.00, 'Antibiotic', 'Strips'],
    ['CLAVUM 625', 'CLV-625', 198.00, 'Antibiotic', 'Strips'],
    ['MONTILUC L', 'MTL-L', 135.00, 'Respiratory', 'Strips'],
    ['TELMIKARD 40', 'TLM-40', 88.00, 'Cardiology', 'Strips'],
    ['CEFOTAX 1G IV', 'CFT-1G', 62.00, 'Injectable', 'Vials'],
    ['RABELOC DSR', 'RBL-DSR', 128.00, 'PPI / Gastro', 'Strips'],
    ['DICLOGESIC GEL', 'DCG-30', 92.00, 'Analgesic', 'Tubes'],
    ['CALCIVIT D3', 'CLV-D3', 154.00, 'Supplement', 'Bottles'],
    ['LEVODAY 500', 'LVD-500', 105.00, 'Antibiotic', 'Strips'],
    ['UROFLUX 0.4', 'URF-04', 176.00, 'Urology', 'Strips'],
  ];

  const insertProd = db.prepare(`
    INSERT INTO products (name, code, ptr, category, unit) VALUES (?, ?, ?, ?, ?)
  `);
  const productIds: Record<string, number> = {};

  const tx = db.transaction(() => {
    for (const [name, code, ptr, category, unit] of seedProducts) {
      const info = insertProd.run(name, code, ptr, category, unit);
      productIds[name] = Number(info.lastInsertRowid);
    }

    const insertOpening = db.prepare(`
      INSERT INTO opening_balances (stockist_id, product_id, month, opening_qty, receipt_date, is_date_estimated, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    const insertPrimary = db.prepare(`
      INSERT INTO primary_billings (stockist_id, product_id, billing_month, billing_date, is_date_estimated, primary_qty, primary_amount, invoice_no, remarks)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertSecondary = db.prepare(`
      INSERT INTO secondary_sales (stockist_id, product_id, sale_month, secondary_qty, secondary_amount, remarks)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    const insertExtra = db.prepare(`
      INSERT INTO stock_movements_extra (stockist_id, product_id, month, movement_type, qty, reason, entry_date)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    const insertLiq = db.prepare(`
      INSERT INTO liquidation_entries (stockist_id, product_id, month, mode, manual_liquidated_qty, remarks)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    const insertOrder = db.prepare(`
      INSERT INTO orders (order_date, stockist_id, product_id, order_qty, supplied_qty, status, order_ref, remarks)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const ptrMap = new Map(seedProducts.map(([n, , ptr]) => [n, ptr]));

    const addPrimary = (
      stockistId: number,
      prodName: string,
      month: string,
      date: string | null,
      estimated: number,
      qty: number,
      inv: string,
      remarks = ''
    ) => {
      const pid = productIds[prodName];
      const ptr = ptrMap.get(prodName) || 100;
      insertPrimary.run(stockistId, pid, month, date, estimated, qty, Math.round(qty * ptr * 100) / 100, inv, remarks);
    };

    const addSecondary = (stockistId: number, prodName: string, month: string, qty: number, remarks = '') => {
      const pid = productIds[prodName];
      const ptr = ptrMap.get(prodName) || 100;
      insertSecondary.run(stockistId, pid, month, qty, Math.round(qty * ptr * 100) / 100, remarks);
    };

    // Initial Opening Balances (2026-07) including some historical unknown/estimated dates for realistic ageing demonstration
    insertOpening.run(1, productIds['PANTIN L'], '2026-07', 60, '2026-06-18', 0, 'Carried from June 2026');
    insertOpening.run(2, productIds['PANTIN L'], '2026-07', 45, '2026-06-22', 0, 'Carried from June 2026');
    insertOpening.run(3, productIds['PANTIN L'], '2026-07', 50, '2026-06-15', 0, 'Carried from June 2026');
    insertOpening.run(4, productIds['PANTIN L'], '2026-07', 40, '2026-06-25', 0, 'Carried from June 2026');

    insertOpening.run(1, productIds['UROFLUX 0.4'], '2026-07', 95, null, 1, 'Legacy opening stock (exact receipt date unavailable)');
    insertOpening.run(2, productIds['DICLOGESIC GEL'], '2026-07', 120, '2026-05-12', 0, 'Old batch carried forward');
    insertOpening.run(3, productIds['LEVODAY 500'], '2026-07', 110, '2026-06-05', 0, 'Old batch carried forward');
    insertOpening.run(4, productIds['CEFOTAX 1G IV'], '2026-07', 140, '2026-06-10', 0, 'Hospital tender stock');

    // 2026-07 Primary & Secondary (Age ~125-150 days from 2026-11-30)
    addPrimary(1, 'PANTIN L', '2026-07', '2026-07-08', 0, 180, 'INV-2607-101');
    addPrimary(2, 'PANTIN L', '2026-07', '2026-07-11', 0, 140, 'INV-2607-102');
    addPrimary(3, 'PANTIN L', '2026-07', '2026-07-14', 0, 160, 'INV-2607-103');
    addPrimary(4, 'PANTIN L', '2026-07', '2026-07-16', 0, 120, 'INV-2607-104');

    addPrimary(1, 'PANTIN D', '2026-07', '2026-07-10', 0, 150, 'INV-2607-105');
    addPrimary(2, 'PANTIN D', '2026-07', '2026-07-12', 0, 130, 'INV-2607-106');
    addPrimary(1, 'PANTIN IV', '2026-07', '2026-07-19', 0, 220, 'INV-2607-107');
    addPrimary(3, 'PANTIN', '2026-07', '2026-07-21', 0, 160, 'INV-2607-108');
    addPrimary(2, 'CALCIVIT D3', '2026-07', '2026-07-15', 0, 90, 'INV-2607-109');
    addPrimary(4, 'CALCIVIT D3', '2026-07', null, 1, 80, 'INV-2607-110', 'Physical register without exact date');

    addSecondary(1, 'PANTIN L', '2026-07', 165);
    addSecondary(2, 'PANTIN L', '2026-07', 120);
    addSecondary(3, 'PANTIN L', '2026-07', 135);
    addSecondary(4, 'PANTIN L', '2026-07', 105);
    addSecondary(1, 'PANTIN D', '2026-07', 125);
    addSecondary(2, 'PANTIN D', '2026-07', 95);
    addSecondary(1, 'PANTIN IV', '2026-07', 190);
    addSecondary(3, 'PANTIN', '2026-07', 110);
    addSecondary(2, 'DICLOGESIC GEL', '2026-07', 12);
    addSecondary(3, 'LEVODAY 500', '2026-07', 0, 'Zero secondary movement');

    // 2026-08 Primary & Secondary (Age ~92-120 days)
    addPrimary(1, 'PANTIN L', '2026-08', '2026-08-06', 0, 220, 'INV-2608-201');
    addPrimary(2, 'PANTIN L', '2026-08', '2026-08-09', 0, 175, 'INV-2608-202');
    addPrimary(3, 'PANTIN L', '2026-08', '2026-08-12', 0, 190, 'INV-2608-203');
    addPrimary(4, 'PANTIN L', '2026-08', '2026-08-18', 0, 150, 'INV-2608-204');

    addPrimary(1, 'AZICURE 500', '2026-08', '2026-08-08', 0, 260, 'INV-2608-205');
    addPrimary(2, 'CLAVUM 625', '2026-08', '2026-08-14', 0, 210, 'INV-2608-206');
    addPrimary(3, 'MONTILUC L', '2026-08', '2026-08-19', 0, 180, 'INV-2608-207');
    addPrimary(4, 'TELMIKARD 40', '2026-08', '2026-08-21', 0, 200, 'INV-2608-208');
    addPrimary(1, 'RABELOC DSR', '2026-08', '2026-08-24', 0, 160, 'INV-2608-209');

    addSecondary(1, 'PANTIN L', '2026-08', 210);
    addSecondary(2, 'PANTIN L', '2026-08', 155);
    addSecondary(3, 'PANTIN L', '2026-08', 165);
    addSecondary(4, 'PANTIN L', '2026-08', 135);
    addSecondary(1, 'AZICURE 500', '2026-08', 230);
    addSecondary(2, 'CLAVUM 625', '2026-08', 190);
    addSecondary(3, 'MONTILUC L', '2026-08', 145);
    addSecondary(4, 'TELMIKARD 40', '2026-08', 170);
    addSecondary(1, 'RABELOC DSR', '2026-08', 120);
    addSecondary(4, 'CEFOTAX 1G IV', '2026-08', 18);

    // 2026-09 Primary & Secondary (Age ~61-90 days)
    addPrimary(1, 'PANTIN L', '2026-09', '2026-09-05', 0, 240, 'INV-2609-301');
    addPrimary(2, 'PANTIN L', '2026-09', '2026-09-10', 0, 190, 'INV-2609-302');
    addPrimary(3, 'PANTIN L', '2026-09', '2026-09-14', 0, 210, 'INV-2609-303');
    addPrimary(4, 'PANTIN L', '2026-09', '2026-09-20', 0, 160, 'INV-2609-304');

    addPrimary(1, 'PANTIN D', '2026-09', '2026-09-07', 0, 200, 'INV-2609-305');
    addPrimary(3, 'PANTIN D', '2026-09', '2026-09-15', 0, 175, 'INV-2609-306');
    addPrimary(4, 'PANTIN D', '2026-09', '2026-09-18', 0, 140, 'INV-2609-307');
    addPrimary(2, 'PANTIN IV', '2026-09', '2026-09-11', 0, 280, 'INV-2609-308');
    addPrimary(3, 'AZICURE 500', '2026-09', '2026-09-17', 0, 220, 'INV-2609-309');
    addPrimary(4, 'CLAVUM 625', '2026-09', '2026-09-22', 0, 185, 'INV-2609-310');

    addSecondary(1, 'PANTIN L', '2026-09', 235);
    addSecondary(2, 'PANTIN L', '2026-09', 180);
    addSecondary(3, 'PANTIN L', '2026-09', 195);
    addSecondary(4, 'PANTIN L', '2026-09', 140);
    addSecondary(1, 'PANTIN D', '2026-09', 185);
    addSecondary(3, 'PANTIN D', '2026-09', 140);
    addSecondary(4, 'PANTIN D', '2026-09', 110);
    addSecondary(2, 'PANTIN IV', '2026-09', 250);
    addSecondary(3, 'AZICURE 500', '2026-09', 205);
    addSecondary(4, 'CLAVUM 625', '2026-09', 165);
    addSecondary(1, 'UROFLUX 0.4', '2026-09', 0, 'Zero secondary movement');

    // 2026-10 Primary & Secondary (Age ~31-60 days)
    addPrimary(1, 'PANTIN L', '2026-10', '2026-10-08', 0, 280, 'INV-2610-401');
    addPrimary(2, 'PANTIN L', '2026-10', '2026-10-12', 0, 210, 'INV-2610-402');
    addPrimary(3, 'PANTIN L', '2026-10', '2026-10-15', 0, 230, 'INV-2610-403');
    addPrimary(4, 'PANTIN L', '2026-10', '2026-10-20', 0, 180, 'INV-2610-404');

    addPrimary(1, 'PANTIN', '2026-10', '2026-10-06', 0, 220, 'INV-2610-405');
    addPrimary(2, 'PANTIN', '2026-10', '2026-10-11', 0, 175, 'INV-2610-406');
    addPrimary(4, 'PANTIN', '2026-10', '2026-10-19', 0, 150, 'INV-2610-407');
    addPrimary(1, 'PANTIN IV', '2026-10', '2026-10-09', 0, 320, 'INV-2610-408');
    addPrimary(3, 'PANTIN IV', '2026-10', '2026-10-14', 0, 260, 'INV-2610-409');
    addPrimary(2, 'MONTILUC L', '2026-10', '2026-10-17', 0, 190, 'INV-2610-410');
    addPrimary(1, 'TELMIKARD 40', '2026-10', '2026-10-22', 0, 240, 'INV-2610-411');

    addSecondary(1, 'PANTIN L', '2026-10', 260);
    addSecondary(2, 'PANTIN L', '2026-10', 195);
    addSecondary(3, 'PANTIN L', '2026-10', 205);
    addSecondary(4, 'PANTIN L', '2026-10', 165);
    addSecondary(1, 'PANTIN', '2026-10', 195);
    addSecondary(2, 'PANTIN', '2026-10', 150);
    addSecondary(4, 'PANTIN', '2026-10', 120);
    addSecondary(1, 'PANTIN IV', '2026-10', 300);
    addSecondary(3, 'PANTIN IV', '2026-10', 235);
    addSecondary(2, 'MONTILUC L', '2026-10', 165);
    addSecondary(1, 'TELMIKARD 40', '2026-10', 215);

    // 2026-11 Primary & Secondary (Age 0-30 days relative to 2026-11-30)
    addPrimary(1, 'PANTIN L', '2026-11', '2026-11-05', 0, 310, 'INV-2611-501');
    addPrimary(2, 'PANTIN L', '2026-11', '2026-11-08', 0, 240, 'INV-2611-502');
    addPrimary(3, 'PANTIN L', '2026-11', '2026-11-12', 0, 250, 'INV-2611-503');
    addPrimary(4, 'PANTIN L', '2026-11', '2026-11-18', 0, 200, 'INV-2611-504');

    addPrimary(1, 'PANTIN D', '2026-11', '2026-11-07', 0, 260, 'INV-2611-505');
    addPrimary(2, 'PANTIN D', '2026-11', '2026-11-11', 0, 210, 'INV-2611-506');
    addPrimary(3, 'PANTIN D', '2026-11', '2026-11-15', 0, 190, 'INV-2611-507');
    addPrimary(4, 'PANTIN IV', '2026-11', '2026-11-10', 0, 290, 'INV-2611-508');
    addPrimary(1, 'AZICURE 500', '2026-11', '2026-11-09', 0, 280, 'INV-2611-509');
    addPrimary(2, 'CLAVUM 625', '2026-11', '2026-11-14', 0, 230, 'INV-2611-510');
    addPrimary(3, 'RABELOC DSR', '2026-11', '2026-11-16', 0, 170, 'INV-2611-511');
    addPrimary(4, 'MONTILUC L', '2026-11', '2026-11-21', 0, 160, 'INV-2611-512');

    addSecondary(1, 'PANTIN L', '2026-11', 295, 'Strong winter gastro prescription demand');
    addSecondary(2, 'PANTIN L', '2026-11', 225);
    addSecondary(3, 'PANTIN L', '2026-11', 220);
    addSecondary(4, 'PANTIN L', '2026-11', 175);
    addSecondary(1, 'PANTIN D', '2026-11', 240);
    addSecondary(2, 'PANTIN D', '2026-11', 185);
    addSecondary(3, 'PANTIN D', '2026-11', 165);
    addSecondary(4, 'PANTIN IV', '2026-11', 260);
    addSecondary(1, 'AZICURE 500', '2026-11', 265);
    addSecondary(2, 'CLAVUM 625', '2026-11', 215);
    addSecondary(3, 'RABELOC DSR', '2026-11', 145);
    addSecondary(4, 'MONTILUC L', '2026-11', 130);

    // Stock Returns & Adjustments
    insertExtra.run(1, productIds['PANTIN L'], '2026-10', 'RETURN', 12, 'Retailer return - undamaged seal', '2026-10-25');
    insertExtra.run(2, productIds['PANTIN D'], '2026-11', 'ADJUSTMENT', 5, 'Transit breakage write-off', '2026-11-14');
    insertExtra.run(3, productIds['PANTIN IV'], '2026-11', 'RETURN', 10, 'Hospital excess return', '2026-11-19');
    insertExtra.run(4, productIds['CEFOTAX 1G IV'], '2026-10', 'ADJUSTMENT', 8, 'Sample allocation', '2026-10-28');

    // One explicit separate liquidation example (avoiding double count with secondary sales)
    insertLiq.run(1, productIds['PANTIN L'], '2026-11', 'SEPARATE', 300, 'Includes 5 free-scheme institutional strips liquidated separately');

    // Orders (Pending, Partial, Supplied)
    insertOrder.run('2026-11-22', 1, productIds['PANTIN L'], 250, 150, 'Partial', 'PO-RAD-881', 'Balance 100 strips scheduled');
    insertOrder.run('2026-11-24', 2, productIds['PANTIN D'], 180, 0, 'Pending', 'PO-VBR-882', 'Urgent monthly indent');
    insertOrder.run('2026-11-25', 3, productIds['PANTIN IV'], 300, 100, 'Partial', 'PO-VKP-883', 'Hospital tender batch');
    insertOrder.run('2026-11-26', 4, productIds['PANTIN L'], 200, 0, 'Pending', 'PO-VKA-884', 'Awaiting dispatch');
    insertOrder.run('2026-11-20', 1, productIds['AZICURE 500'], 200, 200, 'Supplied', 'PO-RAD-879', 'Dispatched via BlueDart');
    insertOrder.run('2026-11-27', 2, productIds['CLAVUM 625'], 150, 0, 'Pending', 'PO-VBR-885', 'New cycle indent');
    insertOrder.run('2026-11-28', 3, productIds['PANTIN'], 140, 0, 'Pending', 'PO-VKP-886', 'Stock replenishment');
  });

  tx();
}

export function createBackupSnapshot(reason = 'Manual'): {
  filename: string;
  size_bytes: number;
  created_at: string;
  reason: string;
} {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = `pharma_bi_backup_${stamp}.db`;
  const destPath = path.resolve(BACKUPS_DIR, filename);

  // Use SQLite online backup API via better-sqlite3's backup() or VACUUM INTO
  // VACUUM INTO creates a clean, compacted standalone SQLite DB file safely even in WAL mode
  const escapedDest = destPath.replace(/'/g, "''");
  db.exec(`VACUUM INTO '${escapedDest}'`);

  const stats = fs.statSync(destPath);
  const createdAt = new Date().toISOString();
  db.prepare(`INSERT INTO backup_logs (filename, size_bytes, reason, created_at) VALUES (?, ?, ?, ?)`).run(
    filename,
    stats.size,
    reason,
    createdAt
  );

  // Retain up to 25 most recent backups automatically
  const files = fs
    .readdirSync(BACKUPS_DIR)
    .filter((f) => f.endsWith('.db'))
    .sort()
    .reverse();
  for (const oldFile of files.slice(25)) {
    const oldPath = path.resolve(BACKUPS_DIR, oldFile);
    if (oldPath.startsWith(BACKUPS_DIR + path.sep) && fs.existsSync(oldPath)) {
      fs.unlinkSync(oldPath);
    }
  }

  return { filename, size_bytes: stats.size, created_at: createdAt, reason };
}

function ensureDailyBackup(): void {
  const todayPrefix = new Date().toISOString().slice(0, 10);
  const existing = fs
    .readdirSync(BACKUPS_DIR)
    .filter((f) => f.startsWith(`pharma_bi_backup_${todayPrefix}`));
  if (existing.length === 0) {
    try {
      createBackupSnapshot('Automatic Daily');
    } catch {
      // Ignore if backup dir not writable
    }
  }
}

export function listBackups() {
  const files = fs
    .readdirSync(BACKUPS_DIR)
    .filter((f) => f.endsWith('.db'))
    .sort()
    .reverse();

  const logs = db.prepare(`SELECT filename, reason, created_at FROM backup_logs`).all() as Array<{
    filename: string;
    reason: string;
    created_at: string;
  }>;
  const logMap = new Map(logs.map((l) => [l.filename, l]));

  return files.map((filename) => {
    const fullPath = path.resolve(BACKUPS_DIR, filename);
    const stat = fs.statSync(fullPath);
    const meta = logMap.get(filename);
    return {
      filename,
      size_bytes: stat.size,
      created_at: meta?.created_at || stat.mtime.toISOString(),
      reason: meta?.reason || 'Snapshot',
    };
  });
}

export function resolveSafeBackupPath(filename: string): string {
  const sanitized = path.basename(filename);
  const resolved = path.resolve(BACKUPS_DIR, sanitized);
  if (!resolved.startsWith(BACKUPS_DIR + path.sep)) {
    throw new Error('Invalid backup path');
  }
  return resolved;
}

export function exportDatabaseAsJson(): Record<string, unknown> {
  return {
    exported_at: new Date().toISOString(),
    app: 'Pharma Business Intelligence & Stock Manager',
    version: 1,
    stockists: db.prepare('SELECT * FROM stockists ORDER BY id').all(),
    products: db.prepare('SELECT * FROM products ORDER BY id').all(),
    opening_balances: db.prepare('SELECT * FROM opening_balances ORDER BY id').all(),
    primary_billings: db.prepare('SELECT * FROM primary_billings ORDER BY id').all(),
    secondary_sales: db.prepare('SELECT * FROM secondary_sales ORDER BY id').all(),
    liquidation_entries: db.prepare('SELECT * FROM liquidation_entries ORDER BY id').all(),
    stock_movements_extra: db.prepare('SELECT * FROM stock_movements_extra ORDER BY id').all(),
    orders: db.prepare('SELECT * FROM orders ORDER BY id').all(),
  };
}

export function restoreFromJsonSnapshot(payload: Record<string, unknown>): void {
  // Always create a safety backup before restoring
  createBackupSnapshot('Pre-Restore Safety');

  const stockists = Array.isArray(payload.stockists) ? payload.stockists : [];
  const products = Array.isArray(payload.products) ? payload.products : [];
  const openings = Array.isArray(payload.opening_balances) ? payload.opening_balances : [];
  const primaries = Array.isArray(payload.primary_billings) ? payload.primary_billings : [];
  const secondaries = Array.isArray(payload.secondary_sales) ? payload.secondary_sales : [];
  const liquidations = Array.isArray(payload.liquidation_entries) ? payload.liquidation_entries : [];
  const extras = Array.isArray(payload.stock_movements_extra) ? payload.stock_movements_extra : [];
  const orders = Array.isArray(payload.orders) ? payload.orders : [];

  if (products.length === 0 && stockists.length === 0) {
    throw new Error('Backup JSON does not contain valid pharma records');
  }

  const tx = db.transaction(() => {
    db.exec(`
      DELETE FROM orders;
      DELETE FROM stock_movements_extra;
      DELETE FROM liquidation_entries;
      DELETE FROM secondary_sales;
      DELETE FROM primary_billings;
      DELETE FROM opening_balances;
      DELETE FROM products;
      DELETE FROM stockists;
    `);

    const insStk = db.prepare(
      `INSERT INTO stockists (id, name, code, city, contact_person, phone, gstin) VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    for (const s of stockists as Array<Record<string, unknown>>) {
      insStk.run(s.id, s.name, s.code, s.city ?? '', s.contact_person ?? '', s.phone ?? '', s.gstin ?? '');
    }

    const insProd = db.prepare(
      `INSERT INTO products (id, name, code, ptr, category, unit, is_active, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const p of products as Array<Record<string, unknown>>) {
      insProd.run(p.id, p.name, p.code, p.ptr ?? 0, p.category ?? 'General', p.unit ?? 'Strips', p.is_active ?? 1, p.created_at ?? new Date().toISOString());
    }

    const insOpen = db.prepare(
      `INSERT INTO opening_balances (id, stockist_id, product_id, month, opening_qty, receipt_date, is_date_estimated, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const o of openings as Array<Record<string, unknown>>) {
      insOpen.run(o.id, o.stockist_id, o.product_id, o.month, o.opening_qty ?? 0, o.receipt_date ?? null, o.is_date_estimated ?? 0, o.notes ?? '', o.created_at ?? new Date().toISOString());
    }

    const insPri = db.prepare(
      `INSERT INTO primary_billings (id, stockist_id, product_id, billing_month, billing_date, is_date_estimated, primary_qty, primary_amount, invoice_no, remarks, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const pr of primaries as Array<Record<string, unknown>>) {
      insPri.run(pr.id, pr.stockist_id, pr.product_id, pr.billing_month, pr.billing_date ?? null, pr.is_date_estimated ?? 0, pr.primary_qty ?? 0, pr.primary_amount ?? 0, pr.invoice_no ?? '', pr.remarks ?? '', pr.created_at ?? new Date().toISOString());
    }

    const insSec = db.prepare(
      `INSERT INTO secondary_sales (id, stockist_id, product_id, sale_month, secondary_qty, secondary_amount, remarks, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const sc of secondaries as Array<Record<string, unknown>>) {
      insSec.run(sc.id, sc.stockist_id, sc.product_id, sc.sale_month, sc.secondary_qty ?? 0, sc.secondary_amount ?? 0, sc.remarks ?? '', sc.created_at ?? new Date().toISOString());
    }

    const insLiq = db.prepare(
      `INSERT INTO liquidation_entries (id, stockist_id, product_id, month, mode, manual_liquidated_qty, remarks, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const l of liquidations as Array<Record<string, unknown>>) {
      insLiq.run(l.id, l.stockist_id, l.product_id, l.month, l.mode ?? 'FROM_SECONDARY', l.manual_liquidated_qty ?? 0, l.remarks ?? '', l.updated_at ?? new Date().toISOString());
    }

    const insExt = db.prepare(
      `INSERT INTO stock_movements_extra (id, stockist_id, product_id, month, movement_type, qty, reason, entry_date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const e of extras as Array<Record<string, unknown>>) {
      insExt.run(e.id, e.stockist_id, e.product_id, e.month, e.movement_type, e.qty ?? 0, e.reason ?? '', e.entry_date ?? new Date().toISOString().slice(0, 10), e.created_at ?? new Date().toISOString());
    }

    const insOrd = db.prepare(
      `INSERT INTO orders (id, order_date, stockist_id, product_id, order_qty, supplied_qty, status, order_ref, remarks, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const ord of orders as Array<Record<string, unknown>>) {
      insOrd.run(ord.id, ord.order_date, ord.stockist_id, ord.product_id, ord.order_qty ?? 0, ord.supplied_qty ?? 0, ord.status ?? 'Pending', ord.order_ref ?? '', ord.remarks ?? '', ord.created_at ?? new Date().toISOString());
    }
  });

  tx();
}
