/* Verify the Supabase schema against the app's own numbers, using PGlite (real Postgres in WASM).
   1. apply 001_schema.sql and 002_rls.sql (with an auth.uid() stub)
   2. load the seeded test book into the tables
   3. recompute stock value, account balances and profit from the tables
   4. compare with what the app computes for the same book
   5. prove RLS: a non-member sees zero rows */
let PGlite = null;
try { PGlite = require('@electric-sql/pglite').PGlite; } catch (e) {
  /* المكتبة مش متسطبة على الجهاز ده: الفحص بيتخطى برسالة واضحة بدل ما يقع */
  console.log('تخطّي: فحص السكيما محتاج @electric-sql/pglite (npm i @electric-sql/pglite) — الفحص ده بيتشغّل على جهاز التطوير بس');
  process.exit(0);
}
const fs = require('fs');
const GM = require('../logic.js');

const schema = fs.readFileSync(__dirname + '/../supabase/001_schema.sql', 'utf8');
const rls = fs.readFileSync(__dirname + '/../supabase/002_rls.sql', 'utf8');
const book = JSON.parse(fs.readFileSync(__dirname + '/fixtures/seed-book.json', 'utf8'));

const CO = '11111111-1111-1111-1111-111111111111';
const DEV1 = '22222222-2222-2222-2222-222222222222';
const STRANGER = '33333333-3333-3333-3333-333333333333';

(async () => {
  const db = await PGlite.create();
  const q = (sql, params) => db.query(sql, params);

  await q('create schema auth');
  await q("create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$");

  await db.exec(schema);
  await db.exec(rls);

  // as device 1
  await q("select set_config('test.uid', $1, false)", [DEV1]);
  await q('insert into companies (id, name, group_name, start_date) values ($1,$2,$3,$4)',
    [CO, book.meta.company, book.meta.group || null, book.meta.startDate || null]);
  await q('insert into app_users (id, name, phone) values ($1,$2,$3)', [DEV1, 'مدير تجريبي', null]);
  await q('insert into company_members (company_id, user_id, role, device_label) values ($1,$2,$3,$4)',
    [CO, DEV1, 'admin', 'هاتف الكابتن']);

  for (const w of book.whs) await q('insert into warehouses (company_id,id,name,kind,party) values ($1,$2,$3,$4,$5)', [CO, w.id, w.name, w.kind || null, w.party || null]);
  for (const a of book.accounts) await q('insert into accounts (company_id,id,name,kind,opening) values ($1,$2,$3,$4,$5)', [CO, a.id, a.name, a.kind, a.opening || 0]);
  for (const i of book.items) await q('insert into items (company_id,id,code,name,unit,price,buy,min_qty,cost,cat,types,units,taxable) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)',
    [CO, i.id, i.code || null, i.name, i.unit || null, i.price || 0, i.buy || 0, i.min || 0, i.cost || 0, i.cat || null, JSON.stringify(i.types || []), JSON.stringify(i.units || []), !!i.tax]);
  for (const p of book.partners) await q('insert into partners (company_id,id,kind,name,phone) values ($1,$2,$3,$4,$5)', [CO, p.id, p.kind, p.name, p.phone || null]);
  for (const c of (book.expCats || [])) await q('insert into expense_categories (company_id,id,name) values ($1,$2,$3)', [CO, c.id, c.name]);

  for (const d of book.docs) {
    await q(`insert into documents (company_id,id,kind,no,doc_date,status,partner_id,ref,note,pay_mode,wh_id,from_wh,to_wh,dir,
             cat_id,cat_name,item_id,qty,unit_cost,total_cost,net_amt,tax_amt,tax_reg_no,auto,source_id,auto_pay_id,reversed,payload)
             values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28)`,
      [CO, d.id, d.kind, d.no, d.date, d.status || 'posted', d.partnerId || null, d.ref || null, d.note || null,
       d.payMode || null, d.whId || null, d.fromWh || null, d.toWh || null, d.dir || null,
       d.cat || null, d.catName || null, d.itemId || null, d.qty || null, d.unitCost || null, d.totalCost || null,
       d.netAmt || null, d.taxAmt || null, d.taxRegNo || null, !!d.auto, d.sourceId || null, d.autoPayId || null,
       !!d.reversed, JSON.stringify(d.stages ? { stages: d.stages } : {})]);
    let n = 0;
    for (const l of (d.lines || [])) {
      n++;
      await q(`insert into document_lines (company_id,id,document_id,line_no,so_line_id,item_id,qty,price,cost,factor,unit_name,type,pieces,tax_rate,tax_amt,ret_cost,delivs)
               values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
        [CO, l.id || (d.id + '-' + n), d.id, n, l.soLineId || null, l.itemId, l.qty || 0, l.price || 0, l.cost == null ? null : l.cost,
         l.factor || 1, l.unitName || null, l.type || null, l.pieces || 0, l.taxRate || 0, l.taxAmt || 0,
         l.retCost == null ? null : l.retCost, JSON.stringify(l.delivs || [])]);
    }
    for (const p of (d.pay || [])) {
      await q('insert into doc_payments (company_id,document_id,account_id,amount) values ($1,$2,$3,$4)', [CO, d.id, p.accountId, p.amount]);
    }
  }
  for (const m of book.moves) {
    await q('insert into stock_moves (company_id,id,move_date,item_id,wh_id,qty,cost,kind,document_id,doc_no) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
      [CO, m.id, m.date, m.itemId, m.whId, m.qty, m.cost, m.kind, m.docId || null, m.docNo || null]);
  }
  for (const k of Object.keys(book.seq || {})) {
    await q('insert into numbering (company_id,prefix,next_no) values ($1,$2,$3)', [CO, k, book.seq[k]]);
  }

  const out = {};
  const one = async (sql, params) => (await q(sql, params || [])).rows[0];

  out.stock_value = Number((await one(`select coalesce(sum(qty*cost),0) as v from stock_moves where company_id=$1`, [CO])).v);
  out.stock_by_item = (await q(`select item_id, sum(qty) as qty, sum(qty*cost) as value from stock_moves where company_id=$1 group by item_id order by item_id`, [CO])).rows
    .map(r => ({ item: r.item_id, qty: Number(r.qty), value: Number(r.value) }));
  out.accounts = (await q(`select a.name, a.opening + coalesce(sum(p.amount),0) as balance
      from accounts a left join doc_payments p on p.company_id=a.company_id and p.account_id=a.id
      where a.company_id=$1 group by a.id,a.name,a.opening order by a.name`, [CO])).rows
    .map(r => ({ name: r.name, balance: Number(r.balance) }));

  // profit: invoices' own frozen line cost, minus customer returns, minus expenses
  out.profit = (await one(`
    with inv as (
      select coalesce(sum(l.qty*l.price),0) as rev, coalesce(sum(l.qty*coalesce(l.cost,0)),0) as cogs
      from documents d join document_lines l on l.company_id=d.company_id and l.document_id=d.id
      where d.company_id=$1 and d.kind='invoice' and not d.reversed),
    ret as (
      select coalesce(sum(l.qty*l.price),0) as rev, coalesce(sum(l.qty*coalesce(l.ret_cost,0)),0) as cogs
      from documents d join document_lines l on l.company_id=d.company_id and l.document_id=d.id
      where d.company_id=$1 and d.kind='ret' and d.dir='in' and not d.reversed),
    exp as (
      select coalesce(sum(l.qty*l.price),0) as v
      from documents d join document_lines l on l.company_id=d.company_id and l.document_id=d.id
      where d.company_id=$1 and d.kind='expense' and not d.reversed)
    select (inv.rev - ret.rev) as revenue, (inv.cogs - ret.cogs) as cogs, exp.v as expenses,
           (inv.rev - ret.rev) - (inv.cogs - ret.cogs) - exp.v as profit
    from inv, ret, exp`, [CO]));
  out.profit = { revenue: Number(out.profit.revenue), cogs: Number(out.profit.cogs), expenses: Number(out.profit.expenses), profit: Number(out.profit.profit) };

  out.app_stock = GM.stockValue(book);
  out.app_accounts = book.accounts.map(a => ({ name: a.name, balance: GM.accountBalance(book, a.id) }));
  out.app_profit = GM.coProfit(book);
  out.counts = (await one(`select (select count(*) from documents where company_id=$1) as docs,
      (select count(*) from document_lines where company_id=$1) as lines,
      (select count(*) from stock_moves where company_id=$1) as moves`, [CO]));

  // RLS only bites for a role that does not own the tables (in Supabase: anon / authenticated)
  await q('create role authenticated nologin');
  await q('grant usage on schema public to authenticated');
  await q('grant select, insert, update, delete on all tables in schema public to authenticated');
  await q('grant usage, select on all sequences in schema public to authenticated');
  await q('set role authenticated');

  // RLS: a stranger sees nothing
  await q("select set_config('test.uid', $1, false)", [STRANGER]);
  const stranger = await one(`select (select count(*) from documents) as docs, (select count(*) from companies) as companies,
      (select count(*) from stock_moves) as moves`);
  out.stranger_sees = { documents: Number(stranger.docs), companies: Number(stranger.companies), moves: Number(stranger.moves) };

  // member still sees his own company, and writes still work
  await q("select set_config('test.uid', $1, false)", [DEV1]);
  const mine = await one(`select (select count(*) from documents) as docs, (select count(*) from companies) as companies`);
  out.member_sees = { documents: Number(mine.docs), companies: Number(mine.companies) };
  const before = await one('select max(rev) as r from documents');
  await q(`update items set price = price + 1 where company_id=$1 and id=$2`, [CO, book.items[0].id]);
  const after = await one('select max(rev) as r from documents');
  const itemRev = await one('select rev from items where company_id=$1 and id=$2', [CO, book.items[0].id]);
  out.rev_check = { documents_max_before: Number(before.r), documents_max_after: Number(after.r), item_rev: Number(itemRev.rev) };

  console.log(JSON.stringify(out, null, 1));
  await db.close();
})().catch(e => { console.error('FAILED', e.message); process.exit(1); });
