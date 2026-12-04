'use strict';

/* =========================================================
   UI — مكوّنات الواجهة (توست، مودال، نماذج، محرر أصناف)
   ========================================================= */
const UI = (function () {
  let modalCleanup = null;

  function toast(msg, type) {
    const box = document.getElementById('toast');
    const el = document.createElement('div');
    el.className = 'toast ' + (type || '');
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(function () {
      el.style.transition = 'opacity .25s';
      el.style.opacity = '0';
      setTimeout(function () { el.remove(); }, 260);
    }, type === 'bad' ? 4200 : 2600);
  }

  function closeModal() {
    const root = document.getElementById('modal-root');
    root.innerHTML = '';
    document.body.style.overflow = '';
    if (modalCleanup) { try { modalCleanup(); } catch (e) {} modalCleanup = null; }
  }

  /* مودال بنموذج — onSubmit يرجع نص = خطأ، أو يُغلق المودال */
  function formModal(opts) {
    const root = document.getElementById('modal-root');
    root.innerHTML =
      '<div class="overlay" data-overlay>' +
        '<div class="modal" role="dialog" aria-modal="true">' +
          '<div class="modal-head"><h3>' + U.esc(opts.title) + '</h3>' +
            '<button type="button" class="icon-btn dark" data-close>' + I.icon('x') + '</button></div>' +
          '<form class="modal-body" id="modal-form" novalidate>' +
            (opts.body || '') +
            '<div class="form-err" id="modal-err" hidden></div>' +
          '</form>' +
          '<div class="modal-foot">' +
            '<button type="button" class="btn ghost" data-close>إلغاء</button>' +
            '<button type="submit" form="modal-form" class="btn primary" id="modal-submit">' + U.esc(opts.submit || 'حفظ') + '</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    document.body.style.overflow = 'hidden';

    const form = root.querySelector('#modal-form');
    const errBox = root.querySelector('#modal-err');
    const submitBtn = root.querySelector('#modal-submit');

    root.querySelectorAll('[data-close]').forEach(function (b) {
      b.addEventListener('click', closeModal);
    });
    root.querySelector('[data-overlay]').addEventListener('click', function (e) {
      if (e.target === e.currentTarget) closeModal();
    });

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      errBox.hidden = true;
      submitBtn.disabled = true;
      try {
        const data = readForm(form);
        const res = await opts.onSubmit(data, form);
        if (typeof res === 'string' && res) {
          errBox.textContent = res;
          errBox.hidden = false;
          return;
        }
        closeModal();
      } catch (err) {
        errBox.textContent = err && err.message ? err.message : 'حصل خطأ';
        errBox.hidden = false;
      } finally {
        submitBtn.disabled = false;
      }
    });

    if (opts.onMount) opts.onMount(form);
    const first = form.querySelector('input:not([type=hidden]),select,textarea');
    if (first && !('ontouchstart' in window)) first.focus();
  }

  function confirmBox(opts) {
    return new Promise(function (resolve) {
      const root = document.getElementById('modal-root');
      root.innerHTML =
        '<div class="overlay" data-overlay><div class="modal" style="max-width:420px">' +
          '<div class="modal-head"><h3>' + U.esc(opts.title || 'تأكيد') + '</h3></div>' +
          '<div class="modal-body"><p class="muted" style="font-size:14px">' + U.esc(opts.message || '') + '</p></div>' +
          '<div class="modal-foot">' +
            '<button type="button" class="btn ghost" data-no>إلغاء</button>' +
            '<button type="button" class="btn ' + (opts.danger ? 'danger' : 'primary') + '" data-yes>' + U.esc(opts.ok || 'تأكيد') + '</button>' +
          '</div></div></div>';
      document.body.style.overflow = 'hidden';
      root.querySelector('[data-no]').onclick = function () { closeModal(); resolve(false); };
      root.querySelector('[data-yes]').onclick = function () { closeModal(); resolve(true); };
    });
  }

  function readForm(form) {
    const out = {};
    form.querySelectorAll('[name]').forEach(function (el) {
      if (el.type === 'checkbox') out[el.name] = el.checked;
      else out[el.name] = el.value;
    });
    return out;
  }

  /* ---------- حقول ---------- */
  function field(o) {
    const id = 'f_' + (o.name || Math.random().toString(36).slice(2, 7));
    const attrs = [
      'id="' + id + '"',
      'name="' + U.esc(o.name) + '"',
      o.required ? 'required' : '',
      o.disabled ? 'disabled' : '',
      o.min != null ? 'min="' + o.min + '"' : '',
      o.max != null ? 'max="' + o.max + '"' : '',
      o.step ? 'step="' + o.step + '"' : '',
      o.maxlength ? 'maxlength="' + o.maxlength + '"' : '',
      o.inputmode ? 'inputmode="' + o.inputmode + '"' : '',
      o.placeholder ? 'placeholder="' + U.esc(o.placeholder) + '"' : '',
      o.autocomplete ? 'autocomplete="' + U.esc(o.autocomplete) + '"' : 'autocomplete="off"'
    ].filter(Boolean).join(' ');

    let control;
    if (o.options) {
      control = '<select ' + attrs + '>' + o.options.map(function (op) {
        const sel = String(op.value) === String(o.value == null ? '' : o.value) ? ' selected' : '';
        return '<option value="' + U.esc(op.value) + '"' + sel + '>' + U.esc(op.label) + '</option>';
      }).join('') + '</select>';
    } else if (o.type === 'textarea') {
      control = '<textarea ' + attrs + ' rows="' + (o.rows || 2) + '">' + U.esc(o.value == null ? '' : o.value) + '</textarea>';
    } else {
      control = '<input type="' + (o.type || 'text') + '" ' + attrs + ' value="' + U.esc(o.value == null ? '' : o.value) + '">';
    }
    return '<label class="field" for="' + id + '"><span>' + U.esc(o.label) +
      (o.required ? ' <b style="color:#B3261E">*</b>' : '') + '</span>' + control +
      (o.hint ? '<div class="hint">' + U.esc(o.hint) + '</div>' : '') + '</label>';
  }

  function fieldRow(a, b) {
    return '<div class="form-row">' + field(a) + field(b) + '</div>';
  }

  /* ---------- محرر الأصناف ---------- */
  function lineRow(products, line, priceMap) {
    const opts = ['<option value="">اختر الصنف</option>'].concat(products.map(function (p) {
      const sel = line && line.productId === p.id ? ' selected' : '';
      return '<option value="' + U.esc(p.id) + '"' + sel + '>' + U.esc(p.name + (p.code ? ' — ' + p.code : '')) + '</option>';
    })).join('');
    return '<div class="line-row" data-line>' +
      '<select data-f="productId">' + opts + '</select>' +
      '<input data-f="qty" type="number" inputmode="decimal" min="0" step="any" placeholder="كمية" value="' + (line ? U.esc(line.qty) : '1') + '">' +
      '<input data-f="price" type="number" inputmode="decimal" min="0" step="any" placeholder="سعر" value="' + (line ? U.esc(line.price) : '') + '">' +
      '<button type="button" class="del" data-del-line aria-label="حذف">' + I.icon('x') + '</button>' +
    '</div>';
  }

  function linesEditor(o) {
    const rows = (o.lines && o.lines.length ? o.lines : [null]).map(function (l) {
      return lineRow(o.products, l, o.priceMap);
    }).join('');
    return '<div class="lines" data-lines data-price-map=\'' + U.esc(JSON.stringify(o.priceMap || {})) + '\'>' +
      '<div class="lines-head"><span class="small muted">' + U.esc(o.title || 'الأصناف') + '</span>' +
        '<span class="small muted">' + U.esc(o.priceHint || '') + '</span></div>' +
      '<div data-lines-body>' + rows + '</div>' +
      '<button type="button" class="btn ghost sm block" data-add-line>' + I.icon('plus') + ' إضافة صنف</button>' +
      '<div class="lines-total"><span>الإجمالي</span><b data-lines-total>0</b></div>' +
    '</div>';
  }

  function addLine(container) {
    const body = container.querySelector('[data-lines-body]');
    const priceMap = JSON.parse(container.getAttribute('data-price-map') || '{}');
    const products = window.__products || [];
    body.insertAdjacentHTML('beforeend', lineRow(products, null, priceMap));
    recalc(container);
    const rows = body.querySelectorAll('[data-line]');
    const last = rows[rows.length - 1];
    if (last) last.querySelector('select').focus();
  }

  function recalc(container) {
    let total = 0;
    container.querySelectorAll('[data-line]').forEach(function (row) {
      const q = U.num(row.querySelector('[data-f=qty]').value);
      const p = U.num(row.querySelector('[data-f=price]').value);
      total += q * p;
    });
    const out = container.querySelector('[data-lines-total]');
    if (out) out.textContent = U.money(total);
  }

  function readLines(container) {
    const lines = [];
    container.querySelectorAll('[data-line]').forEach(function (row) {
      const productId = row.querySelector('[data-f=productId]').value;
      const qty = U.num(row.querySelector('[data-f=qty]').value);
      const price = U.num(row.querySelector('[data-f=price]').value);
      if (productId && qty > 0) lines.push({ productId: productId, qty: qty, price: price });
    });
    return lines;
  }

  /* ---------- عناصر مساعدة ---------- */
  function empty(iconName, text, actionHtml) {
    return '<div class="empty"><div class="ico">' + I.icon(iconName) + '</div><p>' + U.esc(text) + '</p>' + (actionHtml || '') + '</div>';
  }

  function badge(text, cls) {
    return '<span class="badge ' + (cls || 'gray') + '">' + U.esc(text) + '</span>';
  }

  function statusBadge(status) {
    if (status === 'done') return badge('مكتمل', 'ok');
    if (status === 'partial') return badge('تسليم جزئي', 'warn');
    return badge('مفتوح', 'blue');
  }

  function pageHeader(title, sub, rightHtml) {
    return '<div class="row between" style="margin-bottom:12px">' +
      '<div><h2 style="font-size:20px;font-weight:800">' + U.esc(title) + '</h2>' +
      (sub ? '<div class="small muted">' + U.esc(sub) + '</div>' : '') + '</div>' +
      (rightHtml || '') + '</div>';
  }

  function bindGlobal() {
    document.addEventListener('click', function (e) {
      const add = e.target.closest('[data-add-line]');
      if (add) {
        const container = add.closest('[data-lines]');
        if (container) { addLine(container); return; }
      }
      const delBtn = e.target.closest('[data-del-line]');
      if (delBtn) {
        const row = delBtn.closest('[data-line]');
        const container = delBtn.closest('[data-lines]');
        const rows = container.querySelectorAll('[data-line]');
        if (rows.length > 1) row.remove();
        else {
          row.querySelectorAll('input').forEach(function (i) { i.value = ''; });
          row.querySelector('select').value = '';
        }
        recalc(container);
      }
    });

    function onEdit(e) {
      const t = e.target;
      if (!t.matches || !t.matches('[data-f]')) return;
      const container = t.closest('[data-lines]');
      if (!container) return;
      if (t.getAttribute('data-f') === 'productId') {
        const priceMap = JSON.parse(container.getAttribute('data-price-map') || '{}');
        const price = priceMap[t.value];
        const row = t.closest('[data-line]');
        const priceInput = row.querySelector('[data-f=price]');
        if (price != null && (!priceInput.value || priceInput.value === '0')) {
          priceInput.value = price;
        }
      }
      recalc(container);
    }
    document.addEventListener('input', onEdit);
    document.addEventListener('change', onEdit);
  }

  return {
    toast, closeModal, formModal, confirm: confirmBox, readForm,
    field, fieldRow, linesEditor, addLine, recalc, readLines,
    empty, badge, statusBadge, pageHeader, bindGlobal
  };
})();
