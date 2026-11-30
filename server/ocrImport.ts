import { GoogleGenAI, Type } from '@google/genai';
import * as XLSX from 'xlsx';
import { getAllProducts, getAllStockists } from './analytics.ts';
import type { ExtractedImportRow, ImportRecordType, Product, Stockist } from '../src/types/pharma.ts';

function normalizeText(val: string): string {
  return val.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function matchStockist(rawName: string, stockists: Stockist[]): Stockist | null {
  if (!rawName) return null;
  const norm = normalizeText(rawName);
  if (!norm) return null;

  for (const s of stockists) {
    if (normalizeText(s.name) === norm || normalizeText(s.code) === norm) return s;
  }
  if (norm.includes('radhika')) return stockists.find((s) => s.id === 1) ?? null;
  if (norm.includes('vbr')) return stockists.find((s) => s.id === 2) ?? null;
  if (norm.includes('agenc')) return stockists.find((s) => s.id === 4) ?? null;
  if (norm.includes('venket') || norm.includes('venkat')) return stockists.find((s) => s.id === 3) ?? null;

  for (const s of stockists) {
    const sn = normalizeText(s.name);
    if (sn.includes(norm) || norm.includes(sn)) return s;
  }
  return null;
}

function matchProduct(rawName: string, products: Product[]): Product | null {
  if (!rawName) return null;
  const norm = normalizeText(rawName);
  if (!norm) return null;

  for (const p of products) {
    if (normalizeText(p.name) === norm || normalizeText(p.code) === norm) return p;
  }
  for (const p of products) {
    const pn = normalizeText(p.name);
    if (pn.length >= 4 && (norm.includes(pn) || pn.includes(norm))) {
      return p;
    }
  }
  return null;
}

function toNum(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const cleaned = String(v).replace(/[₹,\s]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function normalizeMonth(raw: unknown): string {
  const s = String(raw ?? '').trim();
  if (/^\d{4}-\d{2}$/.test(s)) return s;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s.slice(0, 7);
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) {
    return d.toISOString().slice(0, 7);
  }
  return new Date().toISOString().slice(0, 7);
}

function detectHeaderValue(row: Record<string, unknown>, candidates: string[]): unknown {
  const entries = Object.entries(row);
  for (const cand of candidates) {
    const candNorm = normalizeText(cand);
    for (const [k, v] of entries) {
      if (normalizeText(k) === candNorm) return v;
    }
  }
  for (const cand of candidates) {
    const candNorm = normalizeText(cand);
    for (const [k, v] of entries) {
      if (normalizeText(k).includes(candNorm)) return v;
    }
  }
  return undefined;
}

export function parseSpreadsheetBuffer(
  buffer: Buffer,
  defaultRecordType: ImportRecordType,
  defaultMonth: string
): { rows: ExtractedImportRow[]; mode: 'offline-spreadsheet' } {
  const workbook = XLSX.read(buffer, { type: 'buffer' });
  const firstSheet = workbook.SheetNames[0];
  if (!firstSheet) {
    return { rows: [], mode: 'offline-spreadsheet' };
  }
  const sheet = workbook.Sheets[firstSheet];
  const rawJson = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });

  const stockists = getAllStockists();
  const products = getAllProducts();
  const rows: ExtractedImportRow[] = [];

  rawJson.forEach((raw, idx) => {
    const stockistRaw = String(
      detectHeaderValue(raw, ['Stockist Name', 'Stockist', 'Distributor', 'Party Name', 'Party']) ?? ''
    ).trim();
    const productRaw = String(
      detectHeaderValue(raw, ['Product Name', 'Product', 'Item Name', 'Medicine', 'Brand']) ?? ''
    ).trim();

    if (!stockistRaw && !productRaw) return;

    const matchedStk = matchStockist(stockistRaw, stockists);
    const matchedProd = matchProduct(productRaw, products);

    const monthRaw = detectHeaderValue(raw, ['Billing Month', 'Month', 'Sale Month', 'Period']);
    const billingMonth = monthRaw ? normalizeMonth(monthRaw) : defaultMonth;
    const dateRaw = String(
      detectHeaderValue(raw, ['Billing Date', 'Order Date', 'Date', 'Receipt Date']) ?? ''
    ).trim();
    const receiptDate = /^\d{4}-\d{2}-\d{2}$/.test(dateRaw) ? dateRaw : '';

    const openingStock = toNum(detectHeaderValue(raw, ['Opening Stock', 'Opening', 'Op Stock']));
    const primaryQty = toNum(detectHeaderValue(raw, ['Primary Billing', 'Primary Qty', 'Primary', 'Billed Qty']));
    const secondaryQty = toNum(detectHeaderValue(raw, ['Secondary Sales', 'Secondary Qty', 'Secondary', 'Sold Qty']));
    const closingQty = toNum(detectHeaderValue(raw, ['Closing Stock', 'Closing', 'Cl Stock']));
    const orderQty = toNum(detectHeaderValue(raw, ['Order Quantity', 'Order Qty', 'Order', 'Indent Qty']));
    const stockQty = toNum(detectHeaderValue(raw, ['Stock Quantity', 'Quantity', 'Qty', 'Stock']));
    const amount = toNum(detectHeaderValue(raw, ['Amount', 'Primary Amount', 'Secondary Amount', 'Value', 'Total']));

    let recordType: ImportRecordType = defaultRecordType;
    if (primaryQty !== null && primaryQty > 0 && secondaryQty === null) recordType = 'primary_billing';
    else if (secondaryQty !== null && secondaryQty > 0 && primaryQty === null) recordType = 'secondary_sales';
    else if (orderQty !== null && orderQty > 0) recordType = 'order';
    else if (closingQty !== null && primaryQty === null && secondaryQty === null) recordType = 'closing_stock';

    const hasNumericQty =
      (primaryQty ?? secondaryQty ?? closingQty ?? orderQty ?? stockQty ?? openingStock) !== null;
    const uncertain = !matchedStk || !matchedProd || !hasNumericQty;

    rows.push({
      row_id: `xls-${idx + 1}`,
      record_type: recordType,
      stockist_name_raw: stockistRaw,
      stockist_id: matchedStk?.id ?? null,
      product_name_raw: productRaw,
      product_id: matchedProd?.id ?? null,
      billing_month: billingMonth,
      receipt_date: receiptDate,
      opening_stock: openingStock,
      primary_billing_qty: primaryQty ?? (recordType === 'primary_billing' ? stockQty : null),
      secondary_sales_qty: secondaryQty ?? (recordType === 'secondary_sales' ? stockQty : null),
      closing_stock_qty: closingQty ?? (recordType === 'closing_stock' ? stockQty : null),
      order_qty: orderQty ?? (recordType === 'order' ? stockQty : null),
      stock_quantity: stockQty,
      amount,
      confidence: uncertain ? 'medium' : 'high',
      uncertain,
      confirmed: !uncertain,
      notes: uncertain
        ? [
            !matchedStk ? 'Stockist not matched' : '',
            !matchedProd ? 'Product not matched' : '',
            !hasNumericQty ? 'Missing numeric quantity' : '',
          ]
            .filter(Boolean)
            .join('; ')
        : 'Matched cleanly from spreadsheet',
    });
  });

  return { rows, mode: 'offline-spreadsheet' };
}

export async function extractWithGeminiOcr(
  base64Data: string,
  mimeType: string,
  defaultRecordType: ImportRecordType,
  defaultMonth: string
): Promise<{ rows: ExtractedImportRow[]; mode: 'gemini-ocr' }> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured for image/PDF OCR. Use Excel/CSV upload for 100% offline import, or configure GEMINI_API_KEY in Settings > Secrets.'
    );
  }

  const stockists = getAllStockists();
  const products = getAllProducts();

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const stockistList = stockists.map((s) => `${s.name} (${s.code})`).join(', ');
  const productList = products.map((p) => `${p.name} (${p.code})`).join(', ');

  const prompt = `You are a pharmaceutical stockist data entry OCR assistant.
Extract all inventory, billing, secondary sales, closing stock, or order line items visible in this physical register photograph or PDF document.

Known Stockists: ${stockistList}
Known Products: ${productList}

Default record type hint: ${defaultRecordType}
Default billing month if missing: ${defaultMonth}

Rules:
- Extract each line item accurately.
- If handwriting or print is blurry, faded, cut off, or ambiguous, mark confidence as "low" or "medium" and explain why in notes.
- Never invent quantities that are not visible; leave missing fields null.
- Format billing_month as YYYY-MM when visible, and receipt_date as YYYY-MM-DD when a full date is visible.`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: {
      parts: [
        {
          inlineData: {
            mimeType,
            data: base64Data,
          },
        },
        { text: prompt },
      ],
    },
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            record_type: {
              type: Type.STRING,
              description: 'One of: primary_billing, secondary_sales, closing_stock, order',
            },
            stockist_name: { type: Type.STRING },
            product_name: { type: Type.STRING },
            billing_month: { type: Type.STRING },
            receipt_date: { type: Type.STRING },
            opening_stock: { type: Type.NUMBER },
            primary_billing_qty: { type: Type.NUMBER },
            secondary_sales_qty: { type: Type.NUMBER },
            closing_stock_qty: { type: Type.NUMBER },
            order_qty: { type: Type.NUMBER },
            stock_quantity: { type: Type.NUMBER },
            amount: { type: Type.NUMBER },
            confidence: { type: Type.STRING, description: 'high, medium, or low' },
            notes: { type: Type.STRING },
          },
        },
      },
    },
  });

  const rawText = (response.text ?? '[]').trim();
  const parsed = JSON.parse(rawText) as Array<Record<string, unknown>>;

  const rows: ExtractedImportRow[] = parsed.map((item, idx) => {
    const stockistRaw = String(item.stockist_name ?? '').trim();
    const productRaw = String(item.product_name ?? '').trim();
    const matchedStk = matchStockist(stockistRaw, stockists);
    const matchedProd = matchProduct(productRaw, products);

    const confRaw = String(item.confidence ?? 'medium').toLowerCase();
    const confidence: 'high' | 'medium' | 'low' =
      confRaw === 'high' ? 'high' : confRaw === 'low' ? 'low' : 'medium';

    const recRaw = String(item.record_type ?? defaultRecordType);
    const record_type: ImportRecordType =
      recRaw === 'primary_billing' || recRaw === 'secondary_sales' || recRaw === 'closing_stock' || recRaw === 'order'
        ? recRaw
        : defaultRecordType;

    const pri = toNum(item.primary_billing_qty);
    const sec = toNum(item.secondary_sales_qty);
    const cls = toNum(item.closing_stock_qty);
    const ord = toNum(item.order_qty);
    const stkQty = toNum(item.stock_quantity);
    const opn = toNum(item.opening_stock);

    const hasQty = (pri ?? sec ?? cls ?? ord ?? stkQty ?? opn) !== null;
    const uncertain = confidence !== 'high' || !matchedStk || !matchedProd || !hasQty;

    return {
      row_id: `ocr-${idx + 1}`,
      record_type,
      stockist_name_raw: stockistRaw,
      stockist_id: matchedStk?.id ?? null,
      product_name_raw: productRaw,
      product_id: matchedProd?.id ?? null,
      billing_month: item.billing_month ? normalizeMonth(item.billing_month) : defaultMonth,
      receipt_date:
        typeof item.receipt_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.receipt_date)
          ? item.receipt_date
          : '',
      opening_stock: opn,
      primary_billing_qty: pri,
      secondary_sales_qty: sec,
      closing_stock_qty: cls,
      order_qty: ord,
      stock_quantity: stkQty,
      amount: toNum(item.amount),
      confidence,
      uncertain,
      // Never auto-confirm uncertain quantities!
      confirmed: !uncertain,
      notes: String(item.notes ?? (uncertain ? 'Please verify extracted values' : 'High confidence OCR')),
    };
  });

  return { rows, mode: 'gemini-ocr' };
}
