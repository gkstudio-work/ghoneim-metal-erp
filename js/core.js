'use strict';

/* =========================================================
   U — أدوات مساعدة (نصوص، أرقام، تواريخ، ملفات)
   ========================================================= */
const U = (function () {
  const nf = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function num(v) {
    if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
    const n = parseFloat(String(v == null ? '' : v).replace(/,/g, '').trim());
    return Number.isFinite(n) ? n : 0;
  }

  function fmt(n) {
    const v = Number.isFinite(n) ? n : 0;
    return nf.format(Math.round(v * 100) / 100);
  }

  function money(n) { return fmt(n) + ' ج.م'; }

  function pad(n) { return String(n).padStart(2, '0'); }

  function today() {
    const d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function fmtDate(s) {
    if (!s) return '—';
    const p = String(s).split('-');
    if (p.length < 3) return s;
    return p[2] + '/' + p[1] + '/' + p[0];
  }

  const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

  function monthLabel(ym) {
    const p = String(ym || '').split('-');
    return (MONTHS[parseInt(p[1], 10) - 1] || '') + ' ' + (p[0] || '');
  }

  function monthOptions(count) {
    const out = [];
    const d = new Date();
    for (let i = 0; i < (count || 12); i++) {
      const y = d.getFullYear(), m = d.getMonth() - i;
      const dt = new Date(y, m, 1);
      const key = dt.getFullYear() + '-' + pad(dt.getMonth() + 1);
      out.push({ value: key, label: monthLabel(key) });
    }
    return out;
  }

  function download(filename, content, mime) {
    const blob = content instanceof Blob ? content : new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1200);
  }

  function csvText(rows) {
    const body = rows.map(function (r) {
      return r.map(function (cell) {
        const s = String(cell == null ? '' : cell);
        return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      }).join(',');
    }).join('\r\n');
    return '\ufeff' + body;
  }

  function downloadCsv(filename, rows) {
    download(filename, csvText(rows), 'text/csv;charset=utf-8');
  }

  function debounce(fn, ms) {
    let t = null;
    return function () {
      const args = arguments, ctx = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(ctx, args); }, ms || 200);
    };
  }

  function count(n, one, few) {
    const v = Number(n) || 0;
    if (v === 1) return '1 ' + one;
    if (v >= 2 && v <= 10) return v + ' ' + few;
    return v + ' ' + one;
  }

  function initials(name) {
    const s = String(name || '').trim();
    if (!s) return '؟';
    return s.slice(0, 2);
  }

  return {
    esc, num, fmt, money, today, fmtDate, pad, monthLabel, monthOptions, count,
    download, csvText, downloadCsv, debounce, initials, MONTHS
  };
})();

/* =========================================================
   I — أيقونات SVG
   ========================================================= */
const I = (function () {
  const P = {
    home: '<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>',
    box: '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.3 7 12 12 20.7 7"/><line x1="12" y1="22" x2="12" y2="12"/>',
    layers: '<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/>',
    cart: '<circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.7 13.4a2 2 0 0 0 2 1.6h9.7a2 2 0 0 0 2-1.6L23 6H6"/>',
    truck: '<rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/>',
    users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',
    wallet: '<rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/>',
    chart: '<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9c.14.36.4.66.74.86H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
    plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
    search: '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
    back: '<line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>',
    menu: '<line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/>',
    x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
    alert: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
    check: '<polyline points="20 6 9 17 4 12"/>',
    arrowIn: '<line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/>',
    arrowOut: '<line x1="12" y1="5" x2="12" y2="19"/><polyline points="19 12 12 19 5 12"/>',
    swap: '<polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>',
    scale: '<path d="M12 3v18"/><path d="M5 7h14"/><path d="M5 7l-3 7h6z"/><path d="M19 7l-3 7h6z"/>',
    receipt: '<path d="M4 2v20l3-2 3 2 3-2 3 2 3-2V2l-3 2-3-2-3 2-3-2z"/><line x1="8" y1="8" x2="16" y2="8"/><line x1="8" y1="12" x2="16" y2="12"/>',
    bank: '<line x1="3" y1="21" x2="21" y2="21"/><path d="M5 21V9l7-6 7 6v12"/><line x1="9" y1="21" x2="9" y2="13"/><line x1="15" y1="21" x2="15" y2="13"/>'
  };
  function icon(name, cls) {
    const p = P[name] || P.box;
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"' + (cls ? ' class="' + cls + '"' : '') + '>' + p + '</svg>';
  }
  return { icon, paths: P };
})();

/* =========================================================
   Model — الحسابات المشتقة من الحركات والمستندات
   ========================================================= */
const Model = (function () {
  let cache = null;

  async function load(force) {
    if (cache && !force) return cache;
    const res = await Promise.all([
      DB.all('products'), DB.all('suppliers'), DB.all('customers'),
      DB.all('warehouses'), DB.all('accounts'), DB.all('stockMoves'),
      DB.all('supplierPrices'), DB.all('customerPrices'), DB.all('purchases'),
      DB.all('orders'), DB.all('deliveries'), DB.all('invoices'), DB.all('payments')
    ]);
    const D = {
      products: res[0], suppliers: res[1], customers: res[2],
      warehouses: res[3], accounts: res[4], stockMoves: res[5],
      supplierPrices: res[6], customerPrices: res[7], purchases: res[8],
      orders: res[9], deliveries: res[10], invoices: res[11], payments: res[12]
    };
    const byName = function (a, b) { return String(a.name || '').localeCompare(String(b.name || ''), 'ar'); };
    D.products.sort(byName);
    D.customers.sort(byName);
    D.suppliers.sort(byName);
    D.stock = stockIndex(D);
    D.cost = costIndex(D);
    D.maps = {
      product: byId(D.products),
      supplier: byId(D.suppliers),
      customer: byId(D.customers),
      warehouse: byId(D.warehouses),
      account: byId(D.accounts)
    };
    cache = D;
    return D;
  }

  function invalidate() { cache = null; }

  function byId(arr) {
    const m = new Map();
    arr.forEach(function (x) { m.set(x.id, x); });
    return m;
  }

  function stockIndex(D) {
    const m = new Map();
    D.stockMoves.forEach(function (mv) {
      let r = m.get(mv.productId);
      if (!r) { r = { qty: 0, byWh: new Map() }; m.set(mv.productId, r); }
      r.qty += U.num(mv.qty);
      r.byWh.set(mv.warehouseId, (r.byWh.get(mv.warehouseId) || 0) + U.num(mv.qty));
    });
    return m;
  }

  /* متوسط تكلفة الشراء المرجّح لكل منتج (من حركات الاستلام بسعر) */
  function costIndex(D) {
    const agg = new Map();
    D.stockMoves.forEach(function (mv) {
      if (mv.type !== 'in' || !mv.unitCost) return;
      const a = agg.get(mv.productId) || { q: 0, v: 0 };
      a.q += U.num(mv.qty);
      a.v += U.num(mv.qty) * U.num(mv.unitCost);
      agg.set(mv.productId, a);
    });
    const cost = new Map();
    D.products.forEach(function (p) {
      const a = agg.get(p.id);
      cost.set(p.id, a && a.q > 0 ? a.v / a.q : U.num(p.purchasePrice));
    });
    return cost;
  }

  function stockOf(D, productId, warehouseId) {
    const r = D.stock.get(productId);
    if (!r) return 0;
    return warehouseId ? (r.byWh.get(warehouseId) || 0) : r.qty;
  }

  function costOf(D, productId) {
    return D.cost.get(productId) || 0;
  }

  function linesTotal(lines, discount) {
    let t = 0;
    (lines || []).forEach(function (l) { t += U.num(l.qty) * U.num(l.price); });
    return t - U.num(discount);
  }

  function invoiceTotal(inv) { return linesTotal(inv.lines, inv.discount); }
  function purchaseTotal(pur) { return linesTotal(pur.lines, pur.discount); }
  function deliveryTotal(del) { return linesTotal(del.lines, del.discount); }

  /* ---------- أرصدة الأطراف ---------- */
  function customerSales(D, customerId) {
    return D.invoices.filter(function (i) { return i.customerId === customerId; })
      .reduce(function (s, i) { return s + invoiceTotal(i); }, 0);
  }

  function customerPaid(D, customerId) {
    return D.payments.filter(function (p) {
      return p.type === 'receipt' && p.partyType === 'customer' && p.partyId === customerId;
    }).reduce(function (s, p) { return s + U.num(p.amount); }, 0);
  }

  function customerBalance(D, customerId) {
    return customerSales(D, customerId) - customerPaid(D, customerId);
  }

  function supplierPurchases(D, supplierId) {
    return D.purchases.filter(function (p) {
      return p.supplierId === supplierId && p.status === 'received';
    }).reduce(function (s, p) { return s + purchaseTotal(p); }, 0);
  }

  function supplierPaid(D, supplierId) {
    return D.payments.filter(function (p) {
      return p.type === 'payment' && p.partyType === 'supplier' && p.partyId === supplierId;
    }).reduce(function (s, p) { return s + U.num(p.amount); }, 0);
  }

  function supplierBalance(D, supplierId) {
    return supplierPurchases(D, supplierId) - supplierPaid(D, supplierId);
  }

  function accountBalance(D, accountId) {
    const acc = D.maps.account.get(accountId);
    let bal = acc ? U.num(acc.openingBalance) : 0;
    D.payments.forEach(function (p) {
      if (p.accountId !== accountId) return;
      bal += p.type === 'receipt' ? U.num(p.amount) : -U.num(p.amount);
    });
    return bal;
  }

  function cashTotal(D) {
    return D.accounts.reduce(function (s, a) { return s + accountBalance(D, a.id); }, 0);
  }

  /* ---------- أوامر البيع ---------- */
  function deliveredQty(D, orderId) {
    const m = new Map();
    D.deliveries.filter(function (d) { return d.orderId === orderId; }).forEach(function (d) {
      (d.lines || []).forEach(function (l) {
        m.set(l.productId, (m.get(l.productId) || 0) + U.num(l.qty));
      });
    });
    return m;
  }

  function orderStatus(D, order) {
    const dl = deliveredQty(D, order.id);
    let total = 0, done = 0;
    (order.lines || []).forEach(function (l) {
      total += U.num(l.qty);
      done += Math.min(dl.get(l.productId) || 0, U.num(l.qty));
    });
    if (done <= 0) return 'open';
    if (done >= total - 0.0001) return 'done';
    return 'partial';
  }

  function orderRemaining(D, order) {
    const dl = deliveredQty(D, order.id);
    return (order.lines || []).map(function (l) {
      return {
        productId: l.productId,
        qty: Math.max(0, U.num(l.qty) - (dl.get(l.productId) || 0)),
        price: U.num(l.price)
      };
    }).filter(function (l) { return l.qty > 0; });
  }

  /* ---------- كشوف حساب ---------- */
  function customerLedger(D, customerId) {
    const rows = [];
    D.invoices.filter(function (i) { return i.customerId === customerId; }).forEach(function (i) {
      rows.push({ date: i.date, kind: 'فاتورة', ref: i.number, desc: 'فاتورة بيع', debit: invoiceTotal(i), credit: 0 });
    });
    D.payments.filter(function (p) {
      return p.type === 'receipt' && p.partyType === 'customer' && p.partyId === customerId;
    }).forEach(function (p) {
      rows.push({ date: p.date, kind: 'قبض', ref: p.number, desc: p.note || 'تحصيل من العميل', debit: 0, credit: U.num(p.amount) });
    });
    rows.sort(function (a, b) { return a.date === b.date ? 0 : (a.date < b.date ? -1 : 1); });
    let bal = 0;
    rows.forEach(function (r) { bal += r.debit - r.credit; r.balance = bal; });
    return rows;
  }

  function supplierLedger(D, supplierId) {
    const rows = [];
    D.purchases.filter(function (p) {
      return p.supplierId === supplierId && p.status === 'received';
    }).forEach(function (p) {
      rows.push({ date: p.date, kind: 'فاتورة شراء', ref: p.number, desc: 'فاتورة شراء', debit: 0, credit: purchaseTotal(p) });
    });
    D.payments.filter(function (p) {
      return p.type === 'payment' && p.partyType === 'supplier' && p.partyId === supplierId;
    }).forEach(function (p) {
      rows.push({ date: p.date, kind: 'دفعة', ref: p.number, desc: p.note || 'دفعة للمورد', debit: U.num(p.amount), credit: 0 });
    });
    rows.sort(function (a, b) { return a.date === b.date ? 0 : (a.date < b.date ? -1 : 1); });
    let bal = 0;
    rows.forEach(function (r) { bal += r.credit - r.debit; r.balance = bal; });
    return rows;
  }

  function accountLedger(D, accountId) {
    const acc = D.maps.account.get(accountId);
    const rows = [];
    D.payments.filter(function (p) { return p.accountId === accountId; }).forEach(function (p) {
      const inflow = p.type === 'receipt';
      rows.push({
        date: p.date, kind: inflow ? 'قبض' : 'صرف', ref: p.number,
        desc: p.note || (p.partyName || ''), debit: inflow ? U.num(p.amount) : 0,
        credit: inflow ? 0 : U.num(p.amount)
      });
    });
    rows.sort(function (a, b) { return a.date === b.date ? 0 : (a.date < b.date ? -1 : 1); });
    let bal = acc ? U.num(acc.openingBalance) : 0;
    rows.forEach(function (r) { bal += r.debit - r.credit; r.balance = bal; });
    return rows;
  }

  /* ---------- تقارير ---------- */
  function inPeriod(dateStr, period) {
    if (!period) return true;
    if (period.length === 7) return String(dateStr || '').slice(0, 7) === period;
    return String(dateStr || '').slice(0, 7) === period;
  }

  function profit(D, period) {
    const invs = D.invoices.filter(function (i) { return inPeriod(i.date, period); });
    const sales = invs.reduce(function (s, i) { return s + invoiceTotal(i); }, 0);
    const invIds = new Set(invs.map(function (i) { return i.id; }));
    let cogs = 0;
    D.stockMoves.forEach(function (m) {
      if (m.type === 'out' && m.refType === 'invoice' && invIds.has(m.refId)) {
        cogs += Math.abs(U.num(m.qty)) * U.num(m.unitCost);
      }
    });
    const expenses = D.payments.filter(function (p) {
      return p.type === 'payment' && p.partyType === 'general' && inPeriod(p.date, period);
    }).reduce(function (s, p) { return s + U.num(p.amount); }, 0);
    const receipts = D.payments.filter(function (p) {
      return p.type === 'receipt' && inPeriod(p.date, period);
    }).reduce(function (s, p) { return s + U.num(p.amount); }, 0);
    return {
      sales: sales, cogs: cogs, gross: sales - cogs,
      expenses: expenses, net: sales - cogs - expenses,
      invoices: invs.length, receipts: receipts
    };
  }

  function stockValue(D) {
    let total = 0;
    D.products.forEach(function (p) {
      total += stockOf(D, p.id) * costOf(D, p.id);
    });
    return total;
  }

  function lowStock(D) {
    return D.products.filter(function (p) {
      const min = U.num(p.minStock);
      return min > 0 && stockOf(D, p.id) <= min;
    });
  }

  return {
    load, invalidate, byId,
    stockOf, costOf, linesTotal, invoiceTotal, purchaseTotal, deliveryTotal,
    customerSales, customerPaid, customerBalance,
    supplierPurchases, supplierPaid, supplierBalance,
    accountBalance, cashTotal,
    deliveredQty, orderStatus, orderRemaining,
    customerLedger, supplierLedger, accountLedger,
    profit, stockValue, lowStock, inPeriod
  };
})();

/* =========================================================
   Store — عمليات الحفظ (كل كتابة تمر من هنا)
   ========================================================= */
const Store = (function () {
  async function saveProduct(data, id) {
    const now = new Date().toISOString();
    const existing = id ? await DB.get('products', id) : null;
    const rec = Object.assign({
      id: id || DB.uid(),
      createdAt: existing ? existing.createdAt : now
    }, data, { updatedAt: now });
    if (!rec.name || !String(rec.name).trim()) throw new Error('اسم المنتج مطلوب');
    await DB.put('products', rec);
    Model.invalidate();
    return rec;
  }

  async function saveParty(kind, data, id) {
    const store = kind === 'customer' ? 'customers' : 'suppliers';
    const now = new Date().toISOString();
    const existing = id ? await DB.get(store, id) : null;
    const rec = Object.assign({
      id: id || DB.uid(),
      createdAt: existing ? existing.createdAt : now
    }, data, { updatedAt: now });
    if (!rec.name || !String(rec.name).trim()) throw new Error('الاسم مطلوب');
    await DB.put(store, rec);
    Model.invalidate();
    return rec;
  }

  async function savePrice(kind, data) {
    const store = kind === 'supplier' ? 'supplierPrices' : 'customerPrices';
    const rec = {
      id: DB.uid(),
      productId: data.productId,
      partyId: data.partyId,
      price: U.num(data.price),
      date: data.date || U.today(),
      note: data.note || '',
      createdAt: new Date().toISOString()
    };
    if (!rec.productId || !rec.partyId) throw new Error('المنتج والطرف مطلوبان');
    if (!(rec.price > 0)) throw new Error('السعر لازم يكون أكبر من صفر');
    await DB.put(store, rec);
    Model.invalidate();
    return rec;
  }

  function priceFor(D, kind, productId, partyId) {
    const list = kind === 'supplier' ? D.supplierPrices : D.customerPrices;
    const rows = list.filter(function (p) { return p.productId === productId && p.partyId === partyId; });
    rows.sort(function (a, b) { return a.date === b.date ? 0 : (a.date < b.date ? 1 : -1); });
    return rows.length ? U.num(rows[0].price) : null;
  }

  /* ---------- حركات المخزون ---------- */
  function moveRecord(o) {
    return {
      id: DB.uid(),
      date: o.date || U.today(),
      createdAt: new Date().toISOString(),
      type: o.type,
      productId: o.productId,
      warehouseId: o.warehouseId,
      qty: U.num(o.qty),
      unitCost: U.num(o.unitCost),
      refType: o.refType || 'manual',
      refId: o.refId || '',
      note: o.note || ''
    };
  }

  async function manualMove(data) {
    const D = await Model.load(true);
    const qty = U.num(data.qty);
    if (!data.productId) throw new Error('اختر المنتج');
    if (!data.warehouseId) throw new Error('اختر المخزن');
    if (data.type === 'adjust') {
      if (!U.num(data.signedQty)) throw new Error('اكتب كمية موجبة أو سالبة');
    } else if (!(qty > 0)) {
      throw new Error('الكمية لازم تكون أكبر من صفر');
    }

    if (data.type === 'in') {
      await DB.put('stockMoves', moveRecord({
        type: 'in', productId: data.productId, warehouseId: data.warehouseId,
        qty: qty, unitCost: U.num(data.unitCost), note: data.note, date: data.date
      }));
    } else if (data.type === 'out') {
      const avail = Model.stockOf(D, data.productId, data.warehouseId);
      if (qty > avail) throw new Error('الكمية المتاحة ' + U.fmt(avail) + ' بس — ممنوع رصيد سالب');
      await DB.put('stockMoves', moveRecord({
        type: 'out', productId: data.productId, warehouseId: data.warehouseId,
        qty: -qty, unitCost: Model.costOf(D, data.productId), note: data.note, date: data.date
      }));
    } else if (data.type === 'transfer') {
      if (!data.toWarehouseId) throw new Error('اختر المخزن المستلم');
      if (data.toWarehouseId === data.warehouseId) throw new Error('المخزن المستلم لازم يكون مختلف');
      const avail = Model.stockOf(D, data.productId, data.warehouseId);
      if (qty > avail) throw new Error('الكمية المتاحة ' + U.fmt(avail) + ' بس — ممنوع رصيد سالب');
      const cost = Model.costOf(D, data.productId);
      await DB.put('stockMoves', moveRecord({
        type: 'transfer', productId: data.productId, warehouseId: data.warehouseId,
        qty: -qty, unitCost: cost, note: data.note, date: data.date
      }));
      await DB.put('stockMoves', moveRecord({
        type: 'transfer', productId: data.productId, warehouseId: data.toWarehouseId,
        qty: qty, unitCost: cost, note: data.note, date: data.date
      }));
    } else if (data.type === 'adjust') {
      const signed = U.num(data.signedQty);
      if (!signed) throw new Error('اكتب كمية موجبة أو سالبة');
      const avail = Model.stockOf(D, data.productId, data.warehouseId);
      if (avail + signed < 0) throw new Error('التسوية بتخلي الرصيد سالب — راجع الكمية');
      if (!String(data.note || '').trim()) throw new Error('اكتب سبب التسوية');
      await DB.put('stockMoves', moveRecord({
        type: 'adjust', productId: data.productId, warehouseId: data.warehouseId,
        qty: signed, unitCost: Model.costOf(D, data.productId), note: data.note, date: data.date
      }));
    }
    Model.invalidate();
  }

  /* ---------- المشتريات ---------- */
  async function savePurchase(data, id) {
    const D = await Model.load(true);
    if (!data.supplierId) throw new Error('اختر المورد');
    const lines = (data.lines || []).filter(function (l) { return l.productId && U.num(l.qty) > 0; });
    if (!lines.length) throw new Error('أضف صنف واحد على الأقل');
    const number = id ? (await DB.get('purchases', id)).number : await DB.nextNumber('purchase', 'PUR');
    const rec = {
      id: id || DB.uid(),
      number: number,
      supplierId: data.supplierId,
      date: data.date || U.today(),
      lines: lines.map(function (l) { return { productId: l.productId, qty: U.num(l.qty), price: U.num(l.price) }; }),
      discount: U.num(data.discount),
      notes: data.notes || '',
      status: data.status || 'draft',
      createdAt: new Date().toISOString()
    };
    if (id) {
      const old = await DB.get('purchases', id);
      if (old.status === 'received') throw new Error('الفاتورة مستلمة — مينفعش تتعدل');
      rec.createdAt = old.createdAt;
      rec.status = old.status;
    }
    await DB.put('purchases', rec);
    Model.invalidate();
    return rec;
  }

  async function receivePurchase(id, date) {
    const D = await Model.load(true);
    const pur = await DB.get('purchases', id);
    if (!pur) throw new Error('الفاتورة غير موجودة');
    if (pur.status === 'received') throw new Error('الفاتورة مستلمة بالفعل');
    const wh = defaultWarehouse(D);
    const moves = (pur.lines || []).map(function (l) {
      return moveRecord({
        type: 'in', productId: l.productId, warehouseId: wh.id,
        qty: U.num(l.qty), unitCost: U.num(l.price),
        refType: 'purchase', refId: pur.id,
        note: 'استلام ' + pur.number, date: date || pur.date
      });
    });
    await DB.putMany('stockMoves', moves);
    pur.status = 'received';
    pur.receivedAt = date || U.today();
    await DB.put('purchases', pur);
    Model.invalidate();
    return pur;
  }

  /* ---------- أوامر البيع والتسليم ---------- */
  async function saveOrder(data, id) {
    const D = await Model.load(true);
    if (!data.customerId) throw new Error('اختر العميل');
    const lines = (data.lines || []).filter(function (l) { return l.productId && U.num(l.qty) > 0; });
    if (!lines.length) throw new Error('أضف صنف واحد على الأقل');
    const number = id ? (await DB.get('orders', id)).number : await DB.nextNumber('order', 'SO');
    const rec = {
      id: id || DB.uid(),
      number: number,
      customerId: data.customerId,
      date: data.date || U.today(),
      lines: lines.map(function (l) { return { productId: l.productId, qty: U.num(l.qty), price: U.num(l.price) }; }),
      discount: U.num(data.discount),
      notes: data.notes || '',
      createdAt: new Date().toISOString()
    };
    if (id) {
      const old = await DB.get('orders', id);
      const delivered = Model.deliveredQty(D, id);
      let hasDelivery = false;
      delivered.forEach(function (q) { if (q > 0) hasDelivery = true; });
      if (hasDelivery) throw new Error('الأمر اتسلّم منه — مينفعش يتعدل');
      rec.createdAt = old.createdAt;
    }
    await DB.put('orders', rec);
    Model.invalidate();
    return rec;
  }

  async function deliverOrder(orderId, payload) {
    const D = await Model.load(true);
    const order = await DB.get('orders', orderId);
    if (!order) throw new Error('الأمر غير موجود');
    const whId = payload.warehouseId;
    if (!whId) throw new Error('اختر المخزن');
    const remaining = Model.orderRemaining(D, order);
    const remMap = new Map(remaining.map(function (r) { return [r.productId, r]; }));

    const lines = (payload.lines || []).filter(function (l) { return U.num(l.qty) > 0; });
    if (!lines.length) throw new Error('حدد كمية التسليم');

    for (const l of lines) {
      const rem = remMap.get(l.productId);
      if (!rem) throw new Error('الصنف مش في الأمر أو اتسلّم بالكامل');
      if (U.num(l.qty) > rem.qty + 0.0001) {
        throw new Error('الكمية أكبر من المتبقي في الأمر (' + U.fmt(rem.qty) + ')');
      }
      const avail = Model.stockOf(D, l.productId, whId);
      if (U.num(l.qty) > avail + 0.0001) {
        const p = D.maps.product.get(l.productId);
        throw new Error('المتاح من ' + (p ? p.name : 'الصنف') + ' ' + U.fmt(avail) + ' بس');
      }
    }

    const date = payload.date || U.today();
    const delNo = await DB.nextNumber('delivery', 'DEL');
    const invNo = await DB.nextNumber('invoice', 'INV');
    const deliveryId = DB.uid();
    const invoiceId = DB.uid();

    const delivery = {
      id: deliveryId, number: delNo, orderId: order.id, customerId: order.customerId,
      date: date, warehouseId: whId,
      lines: lines.map(function (l) { return { productId: l.productId, qty: U.num(l.qty), price: U.num(l.price) }; }),
      notes: payload.notes || '', createdAt: new Date().toISOString()
    };
    /* خصم الأمر بيتوزع على التسليمات بنسبة قيمة كل تسليم */
    const orderValue = (order.lines || []).reduce(function (s, l) { return s + U.num(l.qty) * U.num(l.price); }, 0);
    const thisValue = lines.reduce(function (s, l) { return s + U.num(l.qty) * U.num(l.price); }, 0);
    const share = orderValue > 0 ? Math.min(1, thisValue / orderValue) : 0;
    const invDiscount = Math.round(U.num(order.discount) * share * 100) / 100;

    const invoice = {
      id: invoiceId, number: invNo, orderId: order.id, deliveryId: deliveryId,
      customerId: order.customerId, date: date,
      lines: lines.map(function (l) { return { productId: l.productId, qty: U.num(l.qty), price: U.num(l.price) }; }),
      discount: invDiscount, notes: payload.notes || '', createdAt: new Date().toISOString()
    };
    const moves = lines.map(function (l) {
      return moveRecord({
        type: 'out', productId: l.productId, warehouseId: whId,
        qty: -U.num(l.qty), unitCost: Model.costOf(D, l.productId),
        refType: 'invoice', refId: invoiceId, note: 'تسليم ' + delNo, date: date
      });
    });

    await DB.transaction(['deliveries', 'invoices', 'stockMoves'], 'readwrite', async function (tx) {
      await DB.txPut(tx, 'deliveries', delivery);
      await DB.txPut(tx, 'invoices', invoice);
      for (const mv of moves) await DB.txPut(tx, 'stockMoves', mv);
    });
    Model.invalidate();
    return { delivery: delivery, invoice: invoice };
  }

  /* ---------- الدفعات ---------- */
  async function savePayment(data) {
    const D = await Model.load(true);
    const amount = U.num(data.amount);
    if (!(amount > 0)) throw new Error('المبلغ لازم يكون أكبر من صفر');
    if (!data.accountId) throw new Error('اختر الخزنة أو البنك');
    if (data.type === 'receipt' && data.partyType === 'customer' && !data.partyId) throw new Error('اختر العميل');
    if (data.type === 'payment' && data.partyType === 'supplier' && !data.partyId) throw new Error('اختر المورد');
    if (data.type === 'payment' && data.partyType === 'general' && !String(data.note || '').trim()) {
      throw new Error('اكتب بيان المصروف');
    }
    const prefix = data.type === 'receipt' ? 'RCP' : 'PAY';
    const number = await DB.nextNumber('payment' + (data.type === 'receipt' ? 'R' : 'P'), prefix);
    let partyName = '';
    if (data.partyType === 'customer' && data.partyId) partyName = (D.maps.customer.get(data.partyId) || {}).name || '';
    if (data.partyType === 'supplier' && data.partyId) partyName = (D.maps.supplier.get(data.partyId) || {}).name || '';
    const rec = {
      id: DB.uid(), number: number, type: data.type,
      partyType: data.partyType, partyId: data.partyId || '', partyName: partyName,
      amount: amount, date: data.date || U.today(),
      accountId: data.accountId, method: data.method || 'cash',
      note: data.note || '', createdAt: new Date().toISOString()
    };
    await DB.put('payments', rec);
    Model.invalidate();
    return rec;
  }

  /* ---------- أساسيات ---------- */
  function defaultWarehouse(D) {
    if (!D.warehouses.length) throw new Error('مفيش مخزن معرّف');
    const main = D.warehouses.find(function (w) { return w.isDefault; });
    return main || D.warehouses[0];
  }

  async function ensureBasics() {
    const whs = await DB.all('warehouses');
    if (!whs.length) {
      await DB.put('warehouses', { id: DB.uid(), name: 'المخزن الرئيسي', isDefault: true, createdAt: new Date().toISOString() });
    }
    const accs = await DB.all('accounts');
    if (!accs.length) {
      await DB.put('accounts', { id: DB.uid(), name: 'الخزنة الرئيسية', type: 'cash', openingBalance: 0, createdAt: new Date().toISOString() });
    }
    const company = await DB.getMeta('company', null);
    if (!company) {
      await DB.setMeta('company', { name: 'GHONEIM METAL', phone: '', address: '', notes: '' });
    }
  }

  async function exportAll() {
    const out = { app: 'GHONEIM METAL ERP', schema: 1, exportedAt: new Date().toISOString(), data: {} };
    for (const s of DB.STORES) out.data[s] = await DB.all(s);
    return out;
  }

  async function importAll(payload) {
    if (!payload || !payload.data) throw new Error('الملف مش نسخة احتياطية صالحة');
    for (const s of DB.STORES) {
      if (!Array.isArray(payload.data[s])) continue;
      await DB.clear(s);
      await DB.putMany(s, payload.data[s]);
    }
    Model.invalidate();
  }

  async function resetAll() {
    for (const s of DB.STORES) await DB.clear(s);
    Model.invalidate();
    await ensureBasics();
  }

  return {
    saveProduct, saveParty, savePrice, priceFor, manualMove,
    savePurchase, receivePurchase, saveOrder, deliverOrder, savePayment,
    defaultWarehouse, ensureBasics, exportAll, importAll, resetAll
  };
})();
