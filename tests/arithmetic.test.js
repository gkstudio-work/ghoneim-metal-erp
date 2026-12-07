/* Permanent arithmetic gate. Runs the seven failures reported by the outside AI
   plus the cross-company message case, against logic.js, with assertions.
   Run: node tests/arithmetic.test.js   — exit code 1 if anything fails. */
var GM = require('../logic.js');
var pass = 0, fail = 0, lines = [];
function ok(n, name, got, want) {
  var good = (typeof want === 'function') ? want(got) : Math.abs(Number(got) - Number(want)) < 0.005;
  lines.push((good ? 'PASS ' : 'FAIL ') + n + '  ' + name + '  got=' + JSON.stringify(got) + (good ? '' : '  want=' + String(want)));
  good ? pass++ : fail++;
}
function db0() {
  var db = GM.emptyDB('2026-01-01');
  db.items.push({ id: 'i1', code: 'X', name: 'صنف', unit: 'قطعة', price: 50, min: 0, cost: 0, cat: 'product', types: [] });
  db.partners.push({ id: 's1', kind: 'supplier', name: 'مورد' });
  db.partners.push({ id: 'c1', kind: 'customer', name: 'عميل' });
  db.settings = { defaultPayMode: 'credit', autoAccount: 'a1' };
  db.accounts[0].opening = 100000;
  return db;
}
function buy(db, qty, price, factor) {
  var po = GM.createPO(db, { date: '2026-01-02', partnerId: 's1', lines: [{ itemId: 'i1', qty: qty, price: price, factor: factor || 1, unitName: factor ? 'كرتونة' : 'قطعة' }] });
  var r = GM.receivePO(db, po.id, {});
  if (r && r.error) throw new Error('receivePO: ' + r.error);
}
function sell(db, qty, price, factor) {
  return GM.createSO(db, { date: '2026-01-03', partnerId: 'c1', lines: [{ itemId: 'i1', qty: qty, price: price, factor: factor || 1, unitName: factor ? 'كرتونة' : 'قطعة' }] });
}

/* 1 — two partial deliveries from different lot costs */
(function () {
  var db = db0(); buy(db, 10, 18); buy(db, 10, 30);
  var so = sell(db, 15, 50), l = so.lines[0].id;
  var q1 = {}; q1[l] = 10; GM.deliverSO(db, so.id, q1);
  var q2 = {}; q2[l] = 5; GM.deliverSO(db, so.id, q2);
  GM.invoiceSO(db, so.id, {});
  ok(1, 'two partial deliveries: COGS = 10x18 + 5x30', GM.coProfit(db).cogs, 330);
})();

/* 2 — a posted invoice's profit must not move when a later delivery lands */
(function () {
  var db = db0(); buy(db, 5, 18); buy(db, 5, 30);
  var so = sell(db, 10, 100), l = so.lines[0].id;
  var q1 = {}; q1[l] = 5; GM.deliverSO(db, so.id, q1);
  var i1 = {}; i1[l] = 5; GM.invoiceSO(db, so.id, i1);
  var p1 = GM.coProfit(db).profit;
  var q2 = {}; q2[l] = 5; GM.deliverSO(db, so.id, q2);
  var p2 = GM.coProfit(db).profit;
  var i2 = {}; i2[l] = 5; GM.invoiceSO(db, so.id, i2);
  var p3 = GM.coProfit(db).profit;
  ok(2, 'posted invoice profit frozen (before 2nd delivery)', p1, 410);
  ok(3, 'posted invoice profit unchanged after 2nd delivery', p2, 410);
  ok(4, 'profit after invoicing the rest', p3, 760);
})();

/* 3 — unit conversion: buy in cartons, sell in pieces */
(function () {
  var db = db0(); buy(db, 1000, 100, 3);
  var so = sell(db, 3000, 50);
  GM.deliverSO(db, so.id, {}); GM.invoiceSO(db, so.id, {});
  ok(5, 'carton buy, piece sale: COGS = 100,000', GM.coProfit(db).cogs, 100000);
  ok(6, 'carton buy, piece sale: stock value = 100,000', GM.stockValue(db) + GM.coProfit(db).cogs, 100000);
})();

/* 4 — fractional transfer keeps the total */
(function () {
  var db = db0(); db.whs.push({ id: 'w2', name: 'فرع' }); buy(db, 10, 20);
  GM.createTransfer(db, { date: '2026-01-04', fromWh: 'w1', toWh: 'w2', lines: [{ itemId: 'i1', qty: 0.333 }] });
  ok(7, 'fractional transfer: total qty stays 10', GM.physical(db, 'i1'), 10);
  ok(8, 'fractional transfer: stock value stays 200', GM.stockValue(db), 200);
})();

/* 5 — customer return: cost from the line, and netted in profit */
(function () {
  var db = db0(); buy(db, 10, 20);
  var so = sell(db, 10, 50);
  GM.deliverSO(db, so.id, {}); GM.invoiceSO(db, so.id, {});
  var before = GM.coProfit(db).profit;
  GM.createReturn(db, { date: '2026-01-05', partnerId: 'c1', dir: 'in', lines: [{ itemId: 'i1', qty: 4, price: 50 }] });
  var p = GM.coProfit(db);
  ok(9, 'profit before return', before, 300);
  ok(10, 'profit after returning 4 of 10 = 6 x 30', p.profit, 180);
  ok(11, 'returned goods back in stock', GM.physical(db, 'i1'), 4);
})();

/* 6 — reversing a goods receipt whose stock has been sold */
(function () {
  var db = db0(); buy(db, 10, 20);
  var so = sell(db, 10, 50);
  GM.deliverSO(db, so.id, {}); GM.invoiceSO(db, so.id, {});
  var grn = db.docs.filter(function (d) { return d.kind === 'grn'; })[0];
  var r = GM.reverseDoc(db, grn.id, 'test');
  ok(12, 'goods-receipt reversal refused after the goods were sold', !!(r && r.error), true);
  ok(13, 'physical stock not left negative', GM.physical(db, 'i1'), 0);
})();

/* 7 — reversing one side of a cross-company transfer */
(function () {
  var src = db0(), dst = db0();
  dst.docs = []; dst.moves = []; dst.items = [];
  buy(src, 10, 20);
  var r = GM.crossTransfer(src, dst, { qty: 10, itemId: 'i1', fromId: 'A', toId: 'B' });
  if (!r || r.error) { ok(14, 'cross transfer setup', r && r.error, 'ok'); return; }
  var rev = GM.reverseDoc(src, r.ok.out.id, 'test');
  var group = GM.physical(src, 'i1') + GM.physical(dst, r.ok.dstItemId);
  ok(14, 'reversing one side of a cross-company transfer refused', !!(rev && rev.error), true);
  ok(15, 'group stock unchanged', group, 10);
})();

/* 8 — cross-company message names the warehouse */
(function () {
  var src = db0(), dst = db0();
  dst.docs = []; dst.moves = []; dst.items = [];
  src.whs.push({ id: 'w2', name: 'فرع' });
  buy(src, 10, 20);
  GM.createTransfer(src, { date: '2026-01-04', fromWh: 'w1', toWh: 'w2', lines: [{ itemId: 'i1', qty: 10 }] });
  var r = GM.crossTransfer(src, dst, { qty: 1, itemId: 'i1', toId: 'B' });
  var msg = (r && r.error) || '';
  ok(16, 'lot error names the warehouse and where the stock is', msg.indexOf('المخزن الرئيسي') >= 0 && msg.indexOf('فرع') >= 0, true);
})();

/* 17-21: عكس إذن استلام لازم يلغي اللوط اللي عمله هو، مش يصرف من لوط أقدم وأرخص */
(function () {
  var db = db0();
  GM.addMove(db, { itemId: 'i1', whId: 'w1', qty: 10, cost: 100, kind: 'in', docId: 'x1', docNo: 'OLD-1' });
  var po = GM.createPO(db, { date: '2026-01-02', partnerId: 's1', lines: [{ itemId: 'i1', qty: 4, price: 1200 }] });
  var grn = GM.receivePO(db, po.id, {});
  ok(17, 'value after buying 4@1200 on top of 10@100', GM.stockValue(db), 5800);
  var r = GM.reverseDoc(db, grn.id, 'test');
  ok(18, 'reversal of the receipt succeeds', (r && r.error) ? r.error : true, true);
  ok(19, 'stock value back to exactly 1000', GM.stockValue(db), 1000);
  ok(20, 'quantity back to 10', GM.physical(db, 'i1'), 10);
  var lotsS = GM.lots(db, 'i1').map(function (l) { return l.qty + '@' + l.cost; }).join(',');
  ok(21, 'old lot intact, no phantom lot', lotsS, function (v) { return v === '10@100'; });
})();

lines.forEach(function (l) { console.log(l); });
console.log('---');
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
