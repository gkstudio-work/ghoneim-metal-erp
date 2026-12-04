'use strict';

/* =========================================================
   DB — IndexedDB wrapper
   كل البيانات محفوظة على الجهاز، بدون أي سيرفر.
   ========================================================= */
const DB = (function () {
  const NAME = 'ghoneim_metal_erp';
  const VERSION = 2;
  const STORES = [
    'meta', 'products', 'suppliers', 'customers', 'warehouses', 'accounts',
    'stockMoves', 'supplierPrices', 'customerPrices', 'purchases',
    'orders', 'deliveries', 'invoices', 'payments',
    /* stores المرحلة الثانية — المرحلة الأولى زي ما هي */
    'stages', 'workers', 'routes', 'productionOrders', 'prodEntries', 'assignments',
    'labourLogs', 'consumables', 'consumableMoves', 'consumption', 'expenses',
    'assets', 'adjustments', 'payroll', 'audit', 'users'
  ];

  let dbPromise = null;

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      const rq = indexedDB.open(NAME, VERSION);
      rq.onupgradeneeded = function () {
        const db = rq.result;
        STORES.forEach(function (s) {
          if (!db.objectStoreNames.contains(s)) {
            db.createObjectStore(s, { keyPath: 'id' });
          }
        });
      };
      rq.onsuccess = function () { resolve(rq.result); };
      rq.onerror = function () { reject(rq.error); };
    });
    return dbPromise;
  }

  function req(r) {
    return new Promise(function (resolve, reject) {
      r.onsuccess = function () { resolve(r.result); };
      r.onerror = function () { reject(r.error); };
    });
  }

  async function all(store) {
    const db = await open();
    return req(db.transaction(store, 'readonly').objectStore(store).getAll());
  }

  async function get(store, id) {
    const db = await open();
    return req(db.transaction(store, 'readonly').objectStore(store).get(id));
  }

  async function put(store, obj) {
    const db = await open();
    const tx = db.transaction(store, 'readwrite');
    const r = tx.objectStore(store).put(obj);
    await req(r);
    await new Promise(function (res, rej) {
      tx.oncomplete = res;
      tx.onerror = function () { rej(tx.error); };
    });
    return obj;
  }

  async function del(store, id) {
    const db = await open();
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).delete(id);
    await new Promise(function (res, rej) {
      tx.oncomplete = res;
      tx.onerror = function () { rej(tx.error); };
    });
  }

  async function putMany(store, arr) {
    if (!arr.length) return;
    const db = await open();
    const tx = db.transaction(store, 'readwrite');
    const os = tx.objectStore(store);
    arr.forEach(function (o) { os.put(o); });
    await new Promise(function (res, rej) {
      tx.oncomplete = res;
      tx.onerror = function () { rej(tx.error); };
    });
  }

  async function clear(store) {
    const db = await open();
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).clear();
    await new Promise(function (res, rej) {
      tx.oncomplete = res;
      tx.onerror = function () { rej(tx.error); };
    });
  }

  /* معاملة واحدة على أكثر من store — تُستخدم عند إنشاء التسليم والفاتورة معًا */
  async function transaction(stores, mode, fn) {
    const db = await open();
    const tx = db.transaction(stores, mode);
    const done = new Promise(function (res, rej) {
      tx.oncomplete = function () { res(); };
      tx.onerror = function () { rej(tx.error); };
      tx.onabort = function () { rej(tx.error || new Error('tx aborted')); };
    });
    const out = await fn(tx);
    await done;
    return out;
  }

  function txPut(tx, store, obj) {
    return new Promise(function (res, rej) {
      const r = tx.objectStore(store).put(obj);
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
  }

  /* ---------- meta / counters ---------- */
  async function getMeta(key, def) {
    const row = await get('meta', key);
    return row ? row.value : def;
  }

  async function setMeta(key, value) {
    return put('meta', { id: key, value: value });
  }

  async function nextSeq(kind) {
    const db = await open();
    return new Promise(function (resolve, reject) {
      const tx = db.transaction('meta', 'readwrite');
      const os = tx.objectStore('meta');
      const r = os.get('seq:' + kind);
      r.onsuccess = function () {
        const cur = (r.result && r.result.value) || 0;
        const next = cur + 1;
        os.put({ id: 'seq:' + kind, value: next });
        tx.oncomplete = function () { resolve(next); };
      };
      r.onerror = function () { reject(r.error); };
      tx.onerror = function () { reject(tx.error); };
    });
  }

  async function nextNumber(kind, prefix) {
    const n = await nextSeq(kind);
    return prefix + '-' + String(n).padStart(4, '0');
  }

  function uid() {
    return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  }

  return {
    open, all, get, put, del, putMany, clear, transaction, txPut,
    getMeta, setMeta, nextSeq, nextNumber, uid, STORES, NAME
  };
})();
